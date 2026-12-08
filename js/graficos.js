// Gráficos com Chart.js (carregado como window.Chart). As cores vêm das variáveis do CSS,
// então o modo escuro usa as mesmas regras com os tons próprios dele.
import { formatarMm, formatarHora, nomeDoDia, dataCurta, nomeDoMes, NOMES_MES_LONGO } from './dados.js';

const Chart = window.Chart;
const ativos = new Map();

function cores() {
  const css = getComputedStyle(document.documentElement);
  const v = (nome) => css.getPropertyValue(nome).trim();
  return {
    tinta: v('--tinta'), tinta2: v('--tinta-2'), grade: v('--grade'), linha: v('--linha'), cartao: v('--cartao'),
    chuva: v('--chuva'), mare: v('--mare'), media: v('--media'), janela: v('--janela')
  };
}

function desenhar(canvas, config) {
  ativos.get(canvas.id)?.destroy();
  const grafico = new Chart(canvas, config);
  ativos.set(canvas.id, grafico);
  return grafico;
}

export function apagar(id) {
  ativos.get(id)?.destroy();
  ativos.delete(id);
}

// Barras finas: topo arredondado de 4px, base reta, no máximo 24px de largura
const BARRA = {
  borderRadius: { topLeft: 4, topRight: 4, bottomLeft: 0, bottomRight: 0 },
  borderSkipped: false,
  maxBarThickness: 24,
  categoryPercentage: 0.82,
  barPercentage: 0.9
};

function base(c, { eixoY, ticksX, mostrarX = true }) {
  Chart.defaults.font.family = '"Atkinson Hyperlegible Next", system-ui, sans-serif';
  Chart.defaults.font.size = 12;
  Chart.defaults.color = c.tinta2;
  return {
    responsive: true,
    maintainAspectRatio: false,
    animation: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? false : { duration: 500 },
    interaction: { mode: 'index', intersect: false },
    layout: { padding: { top: 18, right: 4 } },
    plugins: {
      legend: { display: false },
      tooltip: {
        backgroundColor: c.cartao,
        titleColor: c.tinta2,
        bodyColor: c.tinta,
        borderColor: c.linha,
        borderWidth: 1,
        padding: 10,
        cornerRadius: 8,
        displayColors: false,
        titleFont: { weight: '400' },
        bodyFont: { weight: '700', size: 13 }
      }
    },
    scales: {
      x: {
        display: mostrarX,
        grid: { display: false },
        border: { color: c.linha },
        ticks: { autoSkip: false, maxRotation: 0, ...ticksX }
      },
      y: {
        beginAtZero: true,
        grid: { color: c.grade, drawTicks: false },
        border: { display: false },
        ticks: { padding: 6, maxTicksLimit: 5, ...eixoY?.ticks },
        // largura fixa: gráficos empilhados ficam alinhados
        afterFit: (escala) => { escala.width = 44; },
        ...eixoY
      }
    }
  };
}

// Faixas das janelas de atenção (atrás das marcas)
const pluginJanelas = {
  id: 'janelas',
  beforeDatasetsDraw(grafico, _args, op) {
    if (!op.faixas?.length) return;
    const { ctx, chartArea, scales } = grafico;
    const passo = scales.x.getPixelForValue(1) - scales.x.getPixelForValue(0);
    ctx.save();
    ctx.fillStyle = op.cor;
    for (const [i, f] of op.faixas) {
      const x0 = scales.x.getPixelForValue(i) - passo / 2;
      const x1 = scales.x.getPixelForValue(f) + passo / 2;
      ctx.fillRect(x0, chartArea.top - 12, x1 - x0, chartArea.bottom - chartArea.top + 12);
    }
    ctx.restore();
  }
};

// Linha vertical fina que acompanha o ponteiro
const pluginMira = {
  id: 'mira',
  afterDatasetsDraw(grafico, _args, op) {
    const ativo = grafico.tooltip?.getActiveElements?.()[0];
    if (!ativo || !op.cor) return;
    const { ctx, chartArea } = grafico;
    ctx.save();
    ctx.strokeStyle = op.cor;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(Math.round(ativo.element.x) + 0.5, chartArea.top);
    ctx.lineTo(Math.round(ativo.element.x) + 0.5, chartArea.bottom);
    ctx.stroke();
    ctx.restore();
  }
};

// Linhas de referência das faixas de chuva (30 e 50 mm), só quando cabem na escala
const pluginLimiares = {
  id: 'limiares',
  afterDraw(grafico, _args, op) {
    if (!op.linhas) return;
    const { ctx, chartArea, scales } = grafico;
    ctx.save();
    for (const { valor, rotulo } of op.linhas) {
      if (valor > scales.y.max) continue;
      const y = Math.round(scales.y.getPixelForValue(valor)) + 0.5;
      ctx.strokeStyle = op.cor;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(chartArea.left, y);
      ctx.lineTo(chartArea.right, y);
      ctx.stroke();
      ctx.fillStyle = op.texto;
      ctx.font = '700 11px "Atkinson Hyperlegible Next", system-ui';
      ctx.textAlign = 'right';
      ctx.fillText(rotulo, chartArea.right, y - 4);
    }
    ctx.restore();
  }
};

// Rótulos seletivos: um texto acima de alguns pontos escolhidos
const pluginRotulos = {
  id: 'rotulos',
  afterDatasetsDraw(grafico, _args, op) {
    if (!op.itens?.length) return;
    const { ctx } = grafico;
    const meta = grafico.getDatasetMeta(op.conjunto ?? 0);
    ctx.save();
    ctx.fillStyle = op.cor;
    ctx.font = '700 11px "Atkinson Hyperlegible Next", system-ui';
    ctx.textAlign = 'center';
    for (const { indice, texto } of op.itens) {
      const el = meta.data[indice];
      if (!el) continue;
      ctx.fillText(texto, el.x, el.y - 8);
    }
    ctx.restore();
  }
};

// ---------- Próximas 48 horas: chuva (colunas) e maré (linha), mesmo eixo de tempo ----------
export function grafico48h({ horas, mare, maresAltas, janelas, hoje }) {
  const c = cores();
  const rotulos = horas.map((h) => h.hora);
  const indice = new Map(rotulos.map((h, i) => [h, i]));
  const faixas = janelas
    .filter((j) => indice.has(j.inicio))
    .map((j) => [indice.get(j.inicio), indice.get(j.fim) ?? rotulos.length - 1]);

  // Marcas de tempo: meia-noite mostra o dia; 6h, 12h e 18h mostram a hora
  const ticksX = {
    callback(_v, i) {
      const hora = rotulos[i];
      if (!hora) return '';
      const h = Number(hora.slice(11, 13));
      if (h === 0) return nomeDoDia(hora.slice(0, 10), hoje);
      return h % 6 === 0 ? formatarHora(hora) : '';
    }
  };
  const tituloHora = (itens) => {
    const hora = rotulos[itens[0].dataIndex];
    return `${nomeDoDia(hora.slice(0, 10), hoje)}, ${formatarHora(hora)}`;
  };

  const temMare = mare && mare.some((v) => v != null);
  const opChuva = base(c, { ticksX, mostrarX: true, eixoY: { suggestedMax: 4, ticks: { callback: (v) => `${v}` } } });
  opChuva.plugins.janelas = { faixas, cor: c.janela };
  opChuva.plugins.mira = { cor: c.tinta2 };
  opChuva.plugins.tooltip.callbacks = {
    title: tituloHora,
    label: (it) => {
      const h = horas[it.dataIndex];
      const prob = h.prob == null ? '' : `, chance de ${h.prob}%`;
      const nivelMare = temMare && mare[it.dataIndex] != null ? `; maré ${mare[it.dataIndex].toFixed(2).replace('.', ',')} m` : '';
      return `${formatarMm(h.chuva)}${prob}${nivelMare}`;
    }
  };

  desenhar(document.getElementById('g-chuva-48h'), {
    type: 'bar',
    data: { labels: rotulos, datasets: [{ data: horas.map((h) => h.chuva), backgroundColor: c.chuva, hoverBackgroundColor: c.tinta, ...BARRA, maxBarThickness: 10 }] },
    options: opChuva,
    plugins: [pluginJanelas, pluginMira]
  });

  const canvasMare = document.getElementById('g-mare-48h');
  if (!temMare) {
    apagar('g-mare-48h');
    return false;
  }
  const altasNoPeriodo = maresAltas
    .filter((m) => indice.has(m.hora))
    .map((m) => ({ indice: indice.get(m.hora), texto: `alta ${formatarHora(m.hora)}` }));
  const marcadores = rotulos.map((_, i) => (altasNoPeriodo.some((a) => a.indice === i) ? 4 : 0));

  const opMare = base(c, {
    ticksX,
    eixoY: { beginAtZero: false, grace: '25%', ticks: { maxTicksLimit: 4, callback: (v) => `${Number(v).toFixed(1).replace('.', ',')}` } }
  });
  opMare.plugins.janelas = { faixas, cor: c.janela };
  opMare.plugins.mira = { cor: c.tinta2 };
  opMare.plugins.rotulos = { itens: altasNoPeriodo, cor: c.tinta };
  opMare.plugins.tooltip.callbacks = {
    title: tituloHora,
    label: (it) => `Mar a ${it.raw.toFixed(2).replace('.', ',')} m; chuva ${formatarMm(horas[it.dataIndex].chuva)}`
  };
  desenhar(canvasMare, {
    type: 'line',
    data: {
      labels: rotulos,
      datasets: [{
        data: mare,
        borderColor: c.mare,
        borderWidth: 2,
        tension: 0.35,
        fill: { target: 'origin', above: hexComAlfa(c.mare, 0.1), below: hexComAlfa(c.mare, 0.1) },
        pointRadius: marcadores,
        pointBackgroundColor: c.mare,
        pointBorderColor: c.cartao,
        pointBorderWidth: 2,
        pointHoverRadius: 5,
        pointHitRadius: 12,
        spanGaps: true
      }]
    },
    options: opMare,
    plugins: [pluginJanelas, pluginMira, pluginRotulos]
  });
  return true;
}

function hexComAlfa(hex, alfa) {
  const n = parseInt(hex.replace('#', ''), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alfa})`;
}

// ---------- Colunas por dia (7 dias e 30 dias) ----------
export function graficoDias(id, dias, { hoje, futuro }) {
  const c = cores();
  const maior = dias.reduce((m, d, i) => (d.chuva != null && (m < 0 || d.chuva > dias[m].chuva) ? i : m), -1);
  const ticksX = futuro
    ? { callback: (_v, i) => { const n = nomeDoDia(dias[i].data, hoje); return n.length > 6 ? n.slice(0, 3) : n; } }
    : { callback: (_v, i) => ((dias.length - 1 - i) % 7 === 0 ? dataCurta(dias[i].data) : '') };

  const op = base(c, { ticksX, eixoY: { suggestedMax: 10 } });
  op.plugins.tooltip.callbacks = {
    title: (it) => {
      const d = dias[it[0].dataIndex];
      return futuro ? `${nomeDoDia(d.data, hoje)}, ${dataCurta(d.data)}` : dataCurta(d.data);
    },
    label: (it) => {
      const d = dias[it.dataIndex];
      return futuro && d.prob != null ? `${formatarMm(d.chuva)}, chance de ${d.prob}%` : formatarMm(d.chuva);
    }
  };
  op.plugins.limiares = { cor: c.tinta2, texto: c.tinta2, linhas: [{ valor: 30, rotulo: 'forte' }, { valor: 50, rotulo: 'muito forte' }] };
  // só o maior valor ganha rótulo; o resto fica na dica e na tabela
  op.plugins.rotulos = { cor: c.tinta, itens: maior >= 0 && dias[maior].chuva >= 1 ? [{ indice: maior, texto: formatarMm(dias[maior].chuva) }] : [] };

  desenhar(document.getElementById(id), {
    type: 'bar',
    data: { labels: dias.map((d) => d.data), datasets: [{ data: dias.map((d) => d.chuva), backgroundColor: c.chuva, hoverBackgroundColor: c.tinta, ...BARRA }] },
    options: op,
    plugins: [pluginLimiares, pluginRotulos]
  });
}

// ---------- Este ano contra a média ----------
export function graficoAno(meses) {
  const c = cores();
  const op = base(c, { ticksX: { callback: (_v, i) => nomeDoMes(meses[i].mes) } });
  op.plugins.tooltip.callbacks = {
    title: (it) => NOMES_MES_LONGO[meses[it[0].dataIndex].mes - 1],
    label: (it) => {
      const m = meses[it.dataIndex];
      if (it.datasetIndex === 0) {
        if (m.atual == null) return 'Este ano: ainda não chegou';
        return `Este ano: ${formatarMm(m.atual)}${m.parcial ? ' (até ontem)' : ''}`;
      }
      return m.media == null ? 'Média: sem dado' : `Média: ${formatarMm(m.media)}`;
    }
  };
  const corBarra = meses.map((m) => (m.parcial ? hexComAlfa(c.chuva, 0.45) : c.chuva));
  desenhar(document.getElementById('g-ano'), {
    data: {
      labels: meses.map((m) => nomeDoMes(m.mes)),
      datasets: [
        { type: 'bar', data: meses.map((m) => m.atual), backgroundColor: corBarra, hoverBackgroundColor: c.tinta, ...BARRA, order: 2 },
        // média: um traço horizontal sobre cada mês
        {
          type: 'line', data: meses.map((m) => m.media), showLine: false, order: 1,
          pointStyle: 'line', pointRadius: 11, pointHoverRadius: 13, pointBorderWidth: 3, pointHoverBorderWidth: 3,
          borderColor: c.tinta2, pointBorderColor: c.tinta2, pointHitRadius: 14
        }
      ]
    },
    options: op
  });
}

// ---------- Tabelas (o mesmo conteúdo dos gráficos, em texto) ----------
export function tabela(container, cabecalhos, linhas) {
  const t = document.createElement('table');
  const thead = t.createTHead().insertRow();
  cabecalhos.forEach(([texto, num]) => {
    const th = document.createElement('th');
    th.scope = 'col';
    th.textContent = texto;
    if (num) th.className = 'num';
    thead.appendChild(th);
  });
  const tbody = t.createTBody();
  linhas.forEach((linha) => {
    const tr = tbody.insertRow();
    linha.forEach((valor, i) => {
      const td = tr.insertCell();
      td.textContent = valor;
      if (cabecalhos[i][1]) td.className = 'num';
    });
  });
  container.replaceChildren(t);
}
