// Dados de EXEMPLO, gerados no navegador, no mesmo formato da Open-Meteo.
// Usados só quando a pessoa pede (sem internet ou API fora do ar) e nos testes.
// A página avisa sempre que está mostrando estes dados.
import { somarDias } from './dados.js';

// Gerador pseudoaleatório com semente: o exemplo é sempre o mesmo para a mesma data
function sorteador(semente) {
  let s = semente >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// Mais chuva entre abril e julho, como no Recife
const PESO_MES = [0.5, 0.7, 1.1, 1.7, 1.9, 2.2, 2.0, 1.2, 0.6, 0.3, 0.25, 0.35];

function chuvaDoDia(sorteio, mes) {
  const peso = PESO_MES[mes - 1];
  if (sorteio() > 0.25 + peso * 0.3) return 0;
  const v = -Math.log(1 - sorteio()) * 6 * peso;
  return Math.round(v * 10) / 10;
}

function horasDoPeriodo(primeiroDia, dias) {
  const horas = [];
  for (let d = 0; d < dias; d++) {
    const data = somarDias(primeiroDia, d);
    for (let h = 0; h < 24; h++) horas.push(`${data}T${String(h).padStart(2, '0')}:00`);
  }
  return horas;
}

export function exemploPrevisao(hoje) {
  const sorteio = sorteador(Number(hoje.replaceAll('-', '')));
  const inicio = somarDias(hoje, -31);
  const time = horasDoPeriodo(inicio, 38);
  const amanha = somarDias(hoje, 1);
  const precipitation = time.map((t) => {
    // um temporal amanhã à tarde, para mostrar a janela de atenção
    if (t.startsWith(amanha)) {
      const h = Number(t.slice(11, 13));
      if (h >= 13 && h <= 16) return [6.5, 11.2, 8.8, 4.1][h - 13];
    }
    const mes = Number(t.slice(5, 7));
    return sorteio() < 0.07 * PESO_MES[mes - 1] ? Math.round(sorteio() * 3.5 * 10) / 10 : 0;
  });
  const precipitation_probability = time.map((t, i) => (precipitation[i] > 0 ? 55 + Math.round(sorteio() * 40) : Math.round(sorteio() * 30)));

  const diasT = [...new Set(time.map((t) => t.slice(0, 10)))];
  const daily = {
    time: diasT,
    precipitation_sum: diasT.map((d) => Math.round(time.reduce((s, t, i) => (t.startsWith(d) ? s + precipitation[i] : s), 0) * 10) / 10),
    precipitation_probability_max: diasT.map((d) => Math.max(...time.map((t, i) => (t.startsWith(d) ? precipitation_probability[i] : 0))))
  };
  return { hourly: { time, precipitation, precipitation_probability }, daily };
}

export function exemploMare(hoje) {
  const time = horasDoPeriodo(hoje, 3);
  // maré semidiurna (período de ~12h25) com leve variação entre sizígia e quadratura
  const sea_level_height_msl = time.map((_, i) => {
    const amplitude = 0.95 + 0.15 * Math.sin((2 * Math.PI * i) / (24 * 14.8));
    return Math.round(amplitude * Math.cos((2 * Math.PI * (i - 15)) / 12.42) * 100) / 100;
  });
  return { hourly: { time, sea_level_height_msl } };
}

export function exemploHistorico(hoje) {
  const sorteio = sorteador(20161);
  const ano = Number(hoje.slice(0, 4));
  const time = [];
  const precipitation_sum = [];
  const fim = somarDias(hoje, -6);
  for (let d = `${ano - 10}-01-01`; d <= fim; d = somarDias(d, 1)) {
    time.push(d);
    precipitation_sum.push(chuvaDoDia(sorteio, Number(d.slice(5, 7))));
  }
  return { daily: { time, precipitation_sum } };
}
