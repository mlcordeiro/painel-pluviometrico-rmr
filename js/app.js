import * as D from './dados.js';
import { buscar, urlPrevisao, urlMare, urlHistorico } from './api.js';
import { exemploPrevisao, exemploMare, exemploHistorico } from './exemplo.js';
import { grafico48h, graficoDias, graficoAno, tabela, apagar } from './graficos.js';

const $ = (id) => document.getElementById(id);
const SECOES = ['secao-hoje', 'secao-48h', 'secao-7d', 'secao-30d', 'secao-ano', 'secao-calendario', 'secao-recordes'];
const horaMinuto = (ms) => new Date(ms).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: D.FUSO });

let estado = null;

// Cria elementos com textContent (nada vindo de fora vira HTML)
function el(tag, atributos = {}, ...filhos) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(atributos)) e.setAttribute(k, v);
  e.append(...filhos.filter((f) => f != null));
  return e;
}

// ---------- Busca ----------
// ---------- Cidade ----------
const parametros = () => new URLSearchParams(location.search);
let cidade = D.cidadePorId(parametros().get('cidade'));

function prepararCidades() {
  const select = $('cidade');
  select.replaceChildren(...D.CIDADES.map((c) => el('option', { value: c.id }, c.nome)));
  select.value = cidade.id;
  select.addEventListener('change', () => {
    cidade = D.cidadePorId(select.value);
    // a cidade fica no endereço: dá para compartilhar o link já na cidade certa
    const p = parametros();
    if (cidade.id === 'recife') p.delete('cidade'); else p.set('cidade', cidade.id);
    history.replaceState(null, '', `${location.pathname}${p.size ? `?${p}` : ''}`);
    carregar();
  });
}

function mostrarCidade() {
  const titulo = `Chuva ${cidade.em} ${cidade.nome}`;
  $('titulo').textContent = titulo;
  document.title = `${titulo}: previsão de chuva e maré`;
}

async function carregar({ forcar = false } = {}) {
  const exemplo = parametros().has('exemplo');
  const agora = D.agoraNoRecife();
  mostrarCidade();
  SECOES.forEach((id) => $(id).classList.add('carregando'));
  $('btn-atualizar').disabled = true;
  $('atualizado').textContent = 'Buscando dados…';

  if (exemplo) {
    estado = {
      agora, exemplo: true, quando: Date.now(),
      previsao: exemploPrevisao(agora.data), mare: exemploMare(agora.data), historico: exemploHistorico(agora.data)
    };
  } else {
    const [previsao, mare, historico] = await Promise.allSettled([
      buscar(urlPrevisao(cidade), { forcar }),
      buscar(urlMare(), { forcar, validadeMin: 60 }),
      buscar(urlHistorico(agora.data, cidade), { forcar, validadeMin: 12 * 60, espera: 30000 })
    ]);
    if (previsao.status === 'rejected') {
      mostrarFalha(previsao.reason);
      $('btn-atualizar').disabled = false;
      return;
    }
    estado = {
      agora,
      exemplo: false,
      quando: previsao.value.quando,
      desatualizado: previsao.value.desatualizado,
      previsao: previsao.value.dados,
      mare: mare.status === 'fulfilled' ? mare.value.dados : null,
      historico: historico.status === 'fulfilled' ? historico.value.dados : null
    };
  }

  desenharTudo();
  SECOES.forEach((id) => $(id).classList.remove('carregando'));
  $('btn-atualizar').disabled = false;
}

function mostrarFalha(erro) {
  // sem nenhum dado, os cartões vazios só confundiriam: fica só o aviso
  if (!estado) SECOES.forEach((id) => { $(id).hidden = true; });
  const faixa = $('faixa');
  faixa.className = 'faixa';
  const botao = el('button', { type: 'button', class: 'botao' }, el('span', {}, 'Ver com dados de exemplo'));
  botao.addEventListener('click', () => { const p = parametros(); p.set('exemplo', ''); location.search = p.toString(); });
  faixa.replaceChildren(
    el('strong', {}, 'Não foi possível buscar a previsão agora. '),
    `${erro?.name === 'TimeoutError' ? 'A Open-Meteo demorou para responder.' : 'Verifique a conexão e tente atualizar.'}`,
    botao
  );
  faixa.hidden = false;
  $('atualizado').textContent = 'Sem dados';
  $('hoje-faixa').textContent = 'Sem previsão no momento.';
}

// ---------- Desenho ----------
function desenharTudo() {
  SECOES.forEach((id) => { $(id).hidden = false; });
  const { agora, previsao, mare, historico } = estado;
  const hoje = agora.data;

  avisos();

  // Maré: altura em cada hora das próximas 48h, e marés altas do período todo
  const horas = D.proximasHoras(previsao.hourly, agora.hora, 48);
  let alturas = null;
  let altas = [];
  if (mare?.hourly?.sea_level_height_msl) {
    const porHora = new Map(mare.hourly.time.map((t, i) => [t, mare.hourly.sea_level_height_msl[i]]));
    alturas = horas.map((h) => porHora.get(h.hora) ?? null);
    altas = D.picosDeMare(mare.hourly.time, mare.hourly.sea_level_height_msl).altas;
  }
  const janelas = alturas ? D.janelasDeAtencao(horas, altas) : [];

  desenharHoje(hoje, altas, janelas, Boolean(alturas));

  const temMare = grafico48h({ horas, mare: alturas, maresAltas: altas, janelas, hoje });
  $('mare-indisponivel').hidden = temMare;
  $('g-mare-48h').parentElement.hidden = !temMare;
  $('g-mare-48h').parentElement.previousElementSibling.hidden = !temMare;
  tabela($('t-48h'), [['Hora'], ['Chuva (mm)', true], ['Chance', true], ['Mar (m)', true]],
    horas.map((h, i) => [
      `${D.nomeDoDia(h.hora.slice(0, 10), hoje)}, ${D.formatarHora(h.hora)}`,
      h.chuva == null ? '—' : String(h.chuva).replace('.', ','),
      h.prob == null ? '—' : `${h.prob}%`,
      alturas?.[i] == null ? '—' : alturas[i].toFixed(2).replace('.', ',')
    ]));

  // Próximos 7 dias
  const semana = D.diasEntre(previsao.daily, hoje, D.somarDias(hoje, 6));
  graficoDias('g-7d', semana, { hoje, futuro: true });
  tabela($('t-7d'), [['Dia'], ['Chuva (mm)', true], ['Chance', true], ['Faixa']],
    semana.map((d) => [
      `${D.nomeDoDia(d.data, hoje)}, ${D.dataCurta(d.data)}`,
      d.chuva == null ? '—' : String(d.chuva).replace('.', ','),
      d.prob == null ? '—' : `${d.prob}%`,
      D.classificarDia(d.chuva)?.rotulo ?? '—'
    ]));

  // Últimos 30 dias
  const mes = D.diasEntre(previsao.daily, D.somarDias(hoje, -30), D.somarDias(hoje, -1));
  const r = D.resumoPeriodo(mes);
  $('numeros-30d').replaceChildren(
    el('div', {}, el('dt', {}, 'Total'), el('dd', {}, D.formatarMm(r.total))),
    el('div', {}, el('dt', {}, 'Dias com chuva'), el('dd', {}, `${r.diasComChuva}`, el('small', {}, `de ${r.diasComDados}`))),
    el('div', {}, el('dt', {}, 'Maior chuva'),
      el('dd', {}, r.maior ? D.formatarMm(r.maior.chuva) : '—', r.maior ? el('small', {}, D.dataCurta(r.maior.data)) : null))
  );
  graficoDias('g-30d', mes, { hoje, futuro: false });
  tabela($('t-30d'), [['Dia'], ['Chuva (mm)', true]],
    mes.map((d) => [D.dataCurta(d.data), d.chuva == null ? '—' : String(d.chuva).replace('.', ',')]));

  // Ano contra a média, calendário e recordes: todos usam o histórico
  const ano = Number(hoje.slice(0, 4));
  const semHistorico = !historico?.daily;
  ['g-ano', 'calendario', 'ranking'].forEach((id) => { $(id).closest('.grafico, .calendario-rolagem, .recordes').hidden = semHistorico; });
  ['ano-indisponivel', 'cal-indisponivel', 'rec-indisponivel'].forEach((id) => { $(id).hidden = !semHistorico; });
  ['cal-leitura', 'rec-destaque', 'cal-legenda'].forEach((id) => { $(id).hidden = semHistorico; });
  if (!semHistorico) {
    const diario = D.mesclarDiario(historico.daily, previsao.daily, D.somarDias(hoje, -1));
    desenharCalendario(D.calendarioDoAno(diario, hoje), hoje);
    desenharRecordes(diario, hoje);
    const meses = D.anoContraMedia(diario, hoje);
    $('ano-indisponivel').hidden = true;
    $('g-ano').parentElement.hidden = false;
    $('leg-ano').textContent = String(ano);
    $('ano-sub').textContent = `Chuva de cada mês de ${ano} comparada à média de ${ano - 10} a ${ano - 1}. O mês atual vai até ontem e aparece mais claro.`;
    graficoAno(meses);
    tabela($('t-ano'), [['Mês'], [String(ano), true], ['Média (mm)', true]],
      meses.map((m) => [
        D.NOMES_MES_LONGO[m.mes - 1] + (m.parcial ? ' (até ontem)' : ''),
        m.atual == null ? '—' : String(m.atual).replace('.', ','),
        m.media == null ? '—' : String(m.media).replace('.', ',')
      ]));
  } else {
    apagar('g-ano');
    $('t-ano').replaceChildren();
  }
}

// ---------- Calendário ----------
const DIA_CURTO = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const NIVEL_ROTULO = [
  ['sem-chuva', 'menos de 1 mm'], ['fraca', '1 a 10'], ['moderada', '10 a 30'], ['forte', '30 a 50'], ['muito-forte', '50 ou mais']
];
let calendario = { dias: [], ativo: -1 };

function desenharCalendario(dias, hoje) {
  const grade = $('calendario');
  calendario = { dias, ativo: dias.length - 1 };
  const ano = hoje.slice(0, 4);
  $('cal-sub').textContent = `Um quadrado por dia de ${ano}, até ontem. Quanto mais choveu, mais forte a cor. Passe o mouse, toque ou use as setas do teclado para ver cada dia.`;
  $('h-cal').textContent = `Cada dia de ${ano}`;

  $('cal-legenda').replaceChildren(...NIVEL_ROTULO.map(([nivel, texto]) =>
    el('li', {}, el('span', { class: 'chave cal-dia', 'data-nivel': nivel }), `${texto}${nivel === 'sem-chuva' ? '' : ' mm'}`)));

  const celulas = dias.map((d, i) => {
    const c = el('div', { class: `cal-dia${d.chuva == null ? ' sem-valor' : ''}`, 'data-i': String(i) });
    if (d.nivel) c.dataset.nivel = d.nivel;
    c.style.gridColumn = String(d.semana + 1);
    c.style.gridRow = String(d.diaSemana + 2);
    return c;
  });
  // nome do mês acima da semana em que ele começa
  const meses = dias.filter((d) => d.data.endsWith('-01')).map((d) => {
    const m = el('span', { class: 'cal-mes' }, D.nomeDoMes(Number(d.data.slice(5, 7))));
    m.style.gridColumn = `${d.semana + 1} / span 4`;
    return m;
  });
  grade.replaceChildren(...meses, ...celulas);
  grade.setAttribute('aria-label', `Chuva de cada dia de ${ano}. Use as setas para mudar de dia.`);
  marcarDia(calendario.ativo);
  // em tela estreita, começa mostrando os dias mais recentes
  const rolagem = grade.parentElement;
  rolagem.scrollLeft = rolagem.scrollWidth;
}

function marcarDia(i) {
  const { dias } = calendario;
  if (!dias.length) { $('cal-leitura').textContent = ''; return; }
  calendario.ativo = Math.max(0, Math.min(dias.length - 1, i));
  const d = dias[calendario.ativo];
  $('calendario').querySelector('.cal-dia.ativo')?.classList.remove('ativo');
  $('calendario').querySelector(`[data-i="${calendario.ativo}"]`)?.classList.add('ativo');
  const semana = DIA_CURTO[new Date(`${d.data}T12:00:00Z`).getUTCDay()];
  const faixa = D.classificarDia(d.chuva);
  $('cal-leitura').textContent = d.chuva == null
    ? `${semana}, ${D.dataCurta(d.data)}: sem dado`
    : `${semana}, ${D.dataCurta(d.data)}: ${D.formatarMm(d.chuva)}, ${faixa.rotulo.toLowerCase()}`;
}

$('calendario').addEventListener('pointerover', (e) => {
  const i = e.target.dataset?.i;
  if (i != null) marcarDia(Number(i));
});
$('calendario').addEventListener('keydown', (e) => {
  const passos = { ArrowLeft: -7, ArrowRight: 7, ArrowUp: -1, ArrowDown: 1 };
  if (e.key in passos) marcarDia(calendario.ativo + passos[e.key]);
  else if (e.key === 'Home') marcarDia(0);
  else if (e.key === 'End') marcarDia(calendario.dias.length - 1);
  else return;
  e.preventDefault();
});

// ---------- Recordes ----------
function desenharRecordes(diario, hoje) {
  const ano = hoje.slice(0, 4);
  const desde = diario.time[0]?.slice(0, 4);
  const top = D.diasMaisChuvosos(diario, 10);
  const maximo = top[0]?.chuva || 1;
  $('leg-rec-ano').textContent = ano;
  $('h-top').textContent = `Os 10 dias mais chuvosos desde ${desde}`;

  $('ranking').replaceChildren(...top.map((d, i) => {
    const barra = el('span', { class: 'barra' });
    barra.style.width = `${(d.chuva / maximo) * 100}%`;
    return el('li', { class: d.data.startsWith(ano) ? 'deste-ano' : '' },
      el('span', { class: 'pos' }, `${i + 1}º`),
      el('span', {}, `${D.dataCurta(d.data)} ${d.data.slice(0, 4)}`),
      el('span', { class: 'barra-linha' }, el('span', { class: 'trilho' }, barra), el('span', { class: 'valor' }, D.formatarMm(d.chuva))));
  }));

  // Frase de contexto: a maior chuva deste ano, e onde ela fica no ranking
  const doAno = D.diasMaisChuvosos({
    time: diario.time.filter((d) => d.startsWith(ano)),
    precipitation_sum: diario.precipitation_sum.filter((_, i) => diario.time[i].startsWith(ano))
  }, 1)[0];
  const destaque = $('rec-destaque');
  if (doAno && doAno.chuva >= 1) {
    const pos = D.posicaoNoRanking(diario, doAno.data);
    destaque.replaceChildren(
      `A maior chuva de ${ano} até agora foi em ${D.dataCurta(doAno.data)}: `,
      el('strong', {}, D.formatarMm(doAno.chuva)), '. ',
      pos <= 10 ? `Está entre os 10 dias mais chuvosos desde ${desde}, em ${pos}º lugar.` : `É o ${pos}º dia mais chuvoso desde ${desde}.`
    );
  } else {
    destaque.textContent = `Ainda não choveu 1 mm em nenhum dia de ${ano}.`;
  }

  // Mês mais chuvoso de cada ano
  const linhas = D.mesMaisChuvosoPorAno(diario).map((m) => [
    String(m.ano),
    D.NOMES_MES_LONGO[m.mes - 1] + (String(m.ano) === ano && m.mes === Number(hoje.slice(5, 7)) ? ' (até ontem)' : ''),
    D.formatarMm(m.total)
  ]);
  tabela($('meses-recorde'), [['Ano'], ['Mês'], ['Chuva', true]], linhas);
}

function avisos() {
  const faixa = $('faixa');
  if (estado.exemplo) {
    faixa.className = 'faixa exemplo';
    faixa.replaceChildren(el('strong', {}, 'Dados de exemplo. '), 'Estes números foram gerados para demonstração e não são a previsão real. ',
      el('a', { href: location.pathname }, 'Voltar para os dados reais'));
    faixa.hidden = false;
    $('atualizado').textContent = 'Dados de exemplo';
    return;
  }
  if (estado.desatualizado) {
    faixa.className = 'faixa';
    faixa.replaceChildren(el('strong', {}, 'Sem conexão. '), `Mostrando os dados buscados às ${horaMinuto(estado.quando)}.`);
    faixa.hidden = false;
  } else {
    faixa.hidden = true;
  }
  $('atualizado').textContent = `Atualizado às ${horaMinuto(estado.quando)}`;
}

function desenharHoje(hoje, altas, janelas, temMare) {
  const daily = estado.previsao.daily;
  const i = daily.time.indexOf(hoje);
  const mm = i >= 0 ? daily.precipitation_sum[i] : null;
  const prob = i >= 0 ? daily.precipitation_probability_max?.[i] : null;
  const faixa = D.classificarDia(mm);

  $('pluviometro').replaceChildren(pluviometro(mm));
  const valor = $('hoje-valor');
  valor.replaceChildren(mm == null ? '—' : new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 }).format(mm), el('small', {}, 'mm'));
  $('hoje-faixa').textContent = faixa ? faixa.rotulo : 'Sem previsão para hoje';

  const amanha = D.somarDias(hoje, 1);
  const j = daily.time.indexOf(amanha);
  const mmAmanha = j >= 0 ? daily.precipitation_sum[j] : null;
  const altasHoje = altas.filter((m) => m.hora.startsWith(hoje)).map((m) => D.formatarHoraMin(m.hora));

  $('hoje-detalhes').replaceChildren(
    el('div', {}, el('dt', {}, 'Chance de chuva'), el('dd', {}, prob == null ? '—' : `até ${prob}%`)),
    el('div', {}, el('dt', {}, 'Amanhã'), el('dd', {}, mmAmanha == null ? '—' : `${D.classificarDia(mmAmanha).rotulo.replace('Chuva ', 'chuva ')}, ${D.formatarMm(mmAmanha)}`)),
    el('div', {}, el('dt', {}, 'Maré alta hoje'), el('dd', {}, !temMare ? 'indisponível' : altasHoje.length ? altasHoje.join(' e ') : 'nenhuma até o fim do dia'))
  );

  // Alerta de chuva forte perto da maré alta
  const alerta = $('alerta');
  if (!temMare) {
    alerta.className = 'alerta neutro';
    alerta.replaceChildren(
      icone('info'),
      el('strong', {}, 'Não foi possível verificar a maré agora'),
      el('p', {}, 'Sem a previsão de maré, o painel não consegue avisar quando a chuva forte coincide com a maré alta. Tente atualizar em alguns minutos.')
    );
    alerta.hidden = false;
    return;
  }
  if (janelas.length) {
    alerta.className = 'alerta atencao';
    const itens = janelas.map((jn) => {
      const dia = D.nomeDoDia(jn.inicio.slice(0, 10), hoje);
      const fimHora = D.formatarHora(D.somarHoras(jn.fim, 1));
      return el('li', {}, `${dia[0].toUpperCase()}${dia.slice(1)}, das ${D.formatarHora(jn.inicio)} às ${fimHora}: ${D.formatarMm(jn.chuva)}, maré alta às ${D.formatarHoraMin(jn.mare.hora)}`);
    });
    alerta.replaceChildren(
      icone('atencao'),
      el('strong', {}, janelas.length === 1 ? 'Atenção: chuva forte perto da maré alta' : `Atenção: ${janelas.length} períodos de chuva forte perto da maré alta`),
      el('p', {}, 'Com a maré alta, a água da chuva escoa mais devagar e as áreas baixas podem alagar.'),
      el('ul', {}, ...itens)
    );
  } else {
    alerta.className = 'alerta';
    alerta.replaceChildren(
      icone('ok'),
      el('strong', {}, 'Sem chuva forte perto da maré alta nas próximas 48 horas'),
      el('p', {}, 'O painel avisa quando houver hora com 5 mm ou mais até 2 horas de uma maré alta.')
    );
  }
  alerta.hidden = false;
}

function icone(tipo) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  const caminhos = {
    atencao: ['M12 3 2.5 20h19L12 3Z', 'M12 10v4.5', 'M12 17.5h.01'],
    ok: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z', 'm8 12.5 2.8 2.8L16.5 9.5'],
    info: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z', 'M12 11v5', 'M12 7.5h.01']
  }[tipo];
  for (const d of caminhos) {
    const p = document.createElementNS(ns, 'path');
    p.setAttribute('d', d);
    svg.appendChild(p);
  }
  return svg;
}

// Pluviômetro: funil, tubo com escala de 0 a 60 mm e marcas no começo de cada faixa
function pluviometro(mm) {
  const ns = 'http://www.w3.org/2000/svg';
  const s = (tag, attrs, texto) => {
    const e = document.createElementNS(ns, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    if (texto != null) e.textContent = texto;
    return e;
  };
  const topo = 34, fundo = 250, max = 60;
  const y = (v) => fundo - (Math.min(v, max) / max) * (fundo - topo);
  const svg = s('svg', { viewBox: '0 0 160 262' });
  const corte = s('clipPath', { id: 'tubo-corte' });
  corte.appendChild(s('path', { d: `M18 ${topo} V${fundo - 12} a12 12 0 0 0 12 12 H42 a12 12 0 0 0 12 -12 V${topo} Z` }));
  svg.appendChild(s('defs', {})).appendChild(corte);

  svg.appendChild(s('path', { class: 'agua-fundo', d: `M18 ${topo} V${fundo - 12} a12 12 0 0 0 12 12 H42 a12 12 0 0 0 12 -12 V${topo} Z` }));
  if (mm != null && mm > 0) {
    const g = s('g', { 'clip-path': 'url(#tubo-corte)' });
    g.appendChild(s('rect', { class: 'agua', x: 18, y: y(mm), width: 36, height: fundo - y(mm) + 1 }));
    svg.appendChild(g);
  }
  // escala: um traço a cada 10 mm; as faixas ganham traço maior e nome
  const faixas = { 10: 'moderada', 30: 'forte', 50: 'muito forte' };
  for (let v = 10; v <= max; v += 10) {
    const yy = y(v);
    if (faixas[v]) {
      svg.appendChild(s('line', { class: 'marca-faixa', x1: 54, x2: 66, y1: yy, y2: yy }));
      svg.appendChild(s('text', { class: 'marca-faixa-texto', x: 71, y: yy + 4 }, `${v} ${faixas[v]}`));
    } else {
      svg.appendChild(s('line', { class: 'marca', x1: 54, x2: 61, y1: yy, y2: yy }));
    }
  }
  // funil e tubo
  svg.appendChild(s('path', { class: 'tubo', d: `M4 6 H68 L54 ${topo} M4 6 L18 ${topo}` }));
  svg.appendChild(s('path', { class: 'tubo', d: `M18 ${topo} V${fundo - 12} a12 12 0 0 0 12 12 H42 a12 12 0 0 0 12 -12 V${topo}` }));
  if (mm != null && mm > max) svg.appendChild(s('text', { class: 'transborda', x: 71, y: topo + 4 }, `passa de ${max} mm`));
  return svg;
}

// ---------- Início ----------
prepararCidades();
$('btn-atualizar').addEventListener('click', () => carregar({ forcar: true }));
// Modo claro/escuro mudou: redesenha com as cores do outro modo
window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => estado && desenharTudo());
carregar();
