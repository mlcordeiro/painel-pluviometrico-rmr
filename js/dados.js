// Regras do painel: funções puras, sem acesso à rede nem à página.
// Datas e horas chegam da API como texto local do Recife: "2026-12-08" e "2026-12-08T14:00".

export const FUSO = 'America/Recife';

// Faixas de chuva por dia usadas neste painel (não são os alertas oficiais da APAC)
export const FAIXAS_DIA = [
  { nivel: 'sem-chuva', rotulo: 'Sem chuva', ate: 1 },
  { nivel: 'fraca', rotulo: 'Chuva fraca', ate: 10 },
  { nivel: 'moderada', rotulo: 'Chuva moderada', ate: 30 },
  { nivel: 'forte', rotulo: 'Chuva forte', ate: 50 },
  { nivel: 'muito-forte', rotulo: 'Chuva muito forte', ate: Infinity }
];

// Janela de atenção: hora com pelo menos LIMITE_HORA mm de chuva, até MARGEM_HORAS de uma maré alta
export const LIMITE_HORA = 5;
export const MARGEM_HORAS = 2;

export function classificarDia(mm) {
  if (mm == null || Number.isNaN(mm)) return null;
  return FAIXAS_DIA.find((f) => mm < f.ate);
}

// "Agora" no Recife, no mesmo formato da API: { data: "2026-12-08", hora: "2026-12-08T14:00" }
export function agoraNoRecife(instante = new Date()) {
  const partes = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: FUSO, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23'
    }).formatToParts(instante).map((p) => [p.type, p.value])
  );
  const data = `${partes.year}-${partes.month}-${partes.day}`;
  return { data, hora: `${data}T${partes.hour}:00` };
}

export function somarDias(data, n) {
  const d = new Date(`${data}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// Soma horas a "AAAA-MM-DDTHH:00", atravessando o dia se precisar
export function somarHoras(hora, n) {
  const d = new Date(`${hora}:00Z`);
  d.setUTCHours(d.getUTCHours() + n);
  return d.toISOString().slice(0, 13) + ':00';
}

const horasEntre = (a, b) => (Date.parse(`${b}:00Z`) - Date.parse(`${a}:00Z`)) / 3600000;

// Série horária a partir da hora atual: [{ hora, chuva, prob }]
export function proximasHoras(horario, horaAtual, quantidade = 48) {
  const inicio = horario.time.findIndex((t) => t >= horaAtual);
  if (inicio < 0) return [];
  return horario.time.slice(inicio, inicio + quantidade).map((hora, i) => ({
    hora,
    chuva: horario.precipitation?.[inicio + i] ?? null,
    prob: horario.precipitation_probability?.[inicio + i] ?? null
  }));
}

// Marés altas e baixas: máximos e mínimos locais da altura do mar (valores nulos são ignorados)
export function picosDeMare(tempos, alturas) {
  const pontos = tempos.map((hora, i) => ({ hora, altura: alturas[i] })).filter((p) => p.altura != null);
  const altas = [];
  const baixas = [];
  for (let i = 1; i < pontos.length - 1; i++) {
    const [a, b, c] = [pontos[i - 1].altura, pontos[i].altura, pontos[i + 1].altura];
    if (b >= a && b > c) altas.push(pontos[i]);
    if (b <= a && b < c) baixas.push(pontos[i]);
  }
  return { altas, baixas };
}

// Agrupa horas seguidas de chuva forte perto de uma maré alta
export function janelasDeAtencao(horas, maresAltas, { limite = LIMITE_HORA, margem = MARGEM_HORAS } = {}) {
  const janelas = [];
  for (const h of horas) {
    if (h.chuva == null || h.chuva < limite) continue;
    const mare = maresAltas.find((m) => Math.abs(horasEntre(m.hora, h.hora)) <= margem);
    if (!mare) continue;
    const ultima = janelas[janelas.length - 1];
    if (ultima && horasEntre(ultima.fim, h.hora) === 1) {
      ultima.fim = h.hora;
      ultima.chuva += h.chuva;
      if (mare.altura > ultima.mare.altura) ultima.mare = mare;
    } else {
      janelas.push({ inicio: h.hora, fim: h.hora, chuva: h.chuva, mare });
    }
  }
  return janelas.map((j) => ({ ...j, chuva: Math.round(j.chuva * 10) / 10 }));
}

// Dias de uma série diária entre duas datas (inclusive): [{ data, chuva, prob }]
export function diasEntre(diario, de, ate) {
  return diario.time
    .map((data, i) => ({
      data,
      chuva: diario.precipitation_sum?.[i] ?? null,
      prob: diario.precipitation_probability_max?.[i] ?? null
    }))
    .filter((d) => d.data >= de && d.data <= ate);
}

export function resumoPeriodo(dias) {
  const validos = dias.filter((d) => d.chuva != null);
  const total = validos.reduce((s, d) => s + d.chuva, 0);
  const maior = validos.reduce((m, d) => (!m || d.chuva > m.chuva ? d : m), null);
  return {
    total: Math.round(total * 10) / 10,
    diasComChuva: validos.filter((d) => d.chuva >= 1).length,
    diasComDados: validos.length,
    maior
  };
}

// Junta o histórico (que chega com ~5 dias de atraso) com os dias recentes da previsão.
// O histórico tem prioridade; a previsão só preenche datas que faltam até "ate".
export function mesclarDiario(historico, recente, ate) {
  const mapa = new Map();
  recente.time.forEach((d, i) => {
    if (d <= ate && recente.precipitation_sum[i] != null) mapa.set(d, recente.precipitation_sum[i]);
  });
  historico.time.forEach((d, i) => {
    if (historico.precipitation_sum[i] != null) mapa.set(d, historico.precipitation_sum[i]);
  });
  const datas = [...mapa.keys()].sort();
  return { time: datas, precipitation_sum: datas.map((d) => mapa.get(d)) };
}

const diasNoMes = (ano, mes) => new Date(Date.UTC(ano, mes, 0)).getUTCDate();

// Total de cada mês: { "2026-03": { total, dias } }
export function totaisMensais(diario) {
  const meses = {};
  diario.time.forEach((data, i) => {
    const v = diario.precipitation_sum[i];
    if (v == null) return;
    const chave = data.slice(0, 7);
    meses[chave] ??= { total: 0, dias: 0 };
    meses[chave].total += v;
    meses[chave].dias += 1;
  });
  return meses;
}

// Ano atual mês a mês e média dos N anos completos anteriores.
// Um mês só entra na média se tiver todos os dias; o mês corrente é marcado como parcial.
export function anoContraMedia(diario, hoje, anos = 10) {
  const ano = Number(hoje.slice(0, 4));
  const mesAtual = Number(hoje.slice(5, 7));
  const totais = totaisMensais(diario);
  const chave = (a, m) => `${a}-${String(m).padStart(2, '0')}`;
  return Array.from({ length: 12 }, (_, i) => {
    const mes = i + 1;
    const completos = [];
    for (let a = ano - anos; a < ano; a++) {
      const t = totais[chave(a, mes)];
      if (t && t.dias === diasNoMes(a, mes)) completos.push(t.total);
    }
    const media = completos.length ? completos.reduce((s, v) => s + v, 0) / completos.length : null;
    const atual = mes <= mesAtual ? totais[chave(ano, mes)]?.total ?? null : null;
    return {
      mes,
      atual: atual == null ? null : Math.round(atual * 10) / 10,
      media: media == null ? null : Math.round(media * 10) / 10,
      anosNaMedia: completos.length,
      parcial: mes === mesAtual
    };
  });
}

// ---------- Formatação em português ----------
const numero = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });
export const formatarMm = (v) => (v == null ? 'sem dado' : `${numero.format(v)} mm`);
export const formatarHora = (hora) => `${Number(hora.slice(11, 13))}h`;
export const formatarHoraMin = (hora) => hora.slice(11, 16);

const NOMES_DIA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const NOMES_MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
export const NOMES_MES_LONGO = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

export function nomeDoDia(data, hoje) {
  if (data === hoje) return 'hoje';
  if (data === somarDias(hoje, 1)) return 'amanhã';
  return NOMES_DIA[new Date(`${data}T12:00:00Z`).getUTCDay()];
}
export const dataCurta = (data) => `${Number(data.slice(8, 10))} ${NOMES_MES[Number(data.slice(5, 7)) - 1]}`;
export const nomeDoMes = (mes) => NOMES_MES[mes - 1];

// ---------- Cidades da Região Metropolitana ----------
// Coordenadas do centro de cada cidade; "em" é a preposição usada no título ("Chuva em Olinda")
export const CIDADES = [
  { id: 'recife', nome: 'Recife', em: 'no', latitude: -8.0539, longitude: -34.8811 },
  { id: 'olinda', nome: 'Olinda', em: 'em', latitude: -8.0089, longitude: -34.8553 },
  { id: 'jaboatao', nome: 'Jaboatão dos Guararapes', em: 'em', latitude: -8.1128, longitude: -35.0147 },
  { id: 'paulista', nome: 'Paulista', em: 'em', latitude: -7.9408, longitude: -34.8728 },
  { id: 'camaragibe', nome: 'Camaragibe', em: 'em', latitude: -8.0235, longitude: -34.9782 },
  { id: 'cabo', nome: 'Cabo de Santo Agostinho', em: 'no', latitude: -8.2867, longitude: -35.035 }
];

export function cidadePorId(id) {
  return CIDADES.find((c) => c.id === id) ?? CIDADES[0];
}

// ---------- Calendário do ano: um quadrado por dia ----------
// Colunas são semanas (domingo a sábado); a primeira semana começa no domingo antes de 1º de janeiro
export function calendarioDoAno(diario, hoje) {
  const ano = hoje.slice(0, 4);
  const porData = new Map(diario.time.map((d, i) => [d, diario.precipitation_sum[i]]));
  const primeiro = `${ano}-01-01`;
  const recuo = new Date(`${primeiro}T12:00:00Z`).getUTCDay();
  const dias = [];
  for (let data = primeiro; data < hoje && data.startsWith(ano); data = somarDias(data, 1)) {
    const indice = recuo + dias.length;
    const chuva = porData.has(data) ? porData.get(data) : null;
    dias.push({ data, chuva, nivel: classificarDia(chuva)?.nivel ?? null, semana: Math.floor(indice / 7), diaSemana: indice % 7 });
  }
  return dias;
}

// ---------- Recordes ----------
export function diasMaisChuvosos(diario, quantidade = 10) {
  return diario.time
    .map((data, i) => ({ data, chuva: diario.precipitation_sum[i] }))
    .filter((d) => d.chuva != null)
    .sort((a, b) => b.chuva - a.chuva || a.data.localeCompare(b.data))
    .slice(0, quantidade);
}

// Posição de um dia no ranking de todos os dias (1 = o mais chuvoso)
export function posicaoNoRanking(diario, data) {
  const i = diario.time.indexOf(data);
  if (i < 0 || diario.precipitation_sum[i] == null) return null;
  const valor = diario.precipitation_sum[i];
  return 1 + diario.precipitation_sum.filter((v) => v != null && v > valor).length;
}

// Mês mais chuvoso de cada ano, do mais recente para o mais antigo
export function mesMaisChuvosoPorAno(diario) {
  const porAno = {};
  for (const [chave, { total }] of Object.entries(totaisMensais(diario))) {
    const ano = chave.slice(0, 4);
    if (!porAno[ano] || total > porAno[ano].total) porAno[ano] = { ano: Number(ano), mes: Number(chave.slice(5, 7)), total: Math.round(total * 10) / 10 };
  }
  return Object.values(porAno).sort((a, b) => b.ano - a.ano);
}
