import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as D from '../js/dados.js';

test('classifica a chuva do dia nas faixas do painel', () => {
  assert.equal(D.classificarDia(0).nivel, 'sem-chuva');
  assert.equal(D.classificarDia(0.9).nivel, 'sem-chuva');
  assert.equal(D.classificarDia(1).nivel, 'fraca');
  assert.equal(D.classificarDia(10).nivel, 'moderada');
  assert.equal(D.classificarDia(30).nivel, 'forte');
  assert.equal(D.classificarDia(50).nivel, 'muito-forte');
  assert.equal(D.classificarDia(null), null);
});

test('"agora" usa o horário do Recife, mesmo perto da meia-noite UTC', () => {
  // 02:30 UTC de 8/12 ainda é 23:30 de 7/12 no Recife (UTC-3)
  assert.deepEqual(D.agoraNoRecife(new Date('2026-12-08T02:30:00Z')), { data: '2026-12-07', hora: '2026-12-07T23:00' });
});

test('soma dias atravessando mês e ano', () => {
  assert.equal(D.somarDias('2026-12-31', 1), '2027-01-01');
  assert.equal(D.somarDias('2026-03-01', -1), '2026-02-28');
});

test('próximas horas começam na hora atual', () => {
  const horario = {
    time: ['2026-12-08T10:00', '2026-12-08T11:00', '2026-12-08T12:00', '2026-12-08T13:00'],
    precipitation: [1, 2, 3, 4],
    precipitation_probability: [10, 20, 30, 40]
  };
  const r = D.proximasHoras(horario, '2026-12-08T11:00', 2);
  assert.deepEqual(r, [
    { hora: '2026-12-08T11:00', chuva: 2, prob: 20 },
    { hora: '2026-12-08T12:00', chuva: 3, prob: 30 }
  ]);
  assert.deepEqual(D.proximasHoras(horario, '2026-12-09T00:00'), []);
});

test('encontra marés altas e baixas, ignorando horas sem dado', () => {
  const tempos = ['T0', 'T1', 'T2', 'T3', 'T4', 'T5', 'T6'].map((t, i) => `2026-12-08T0${i}:00`);
  const alturas = [0.1, 0.8, 0.3, null, -0.6, -0.2, 0.4];
  const { altas, baixas } = D.picosDeMare(tempos, alturas);
  assert.deepEqual(altas.map((p) => p.hora), ['2026-12-08T01:00']);
  assert.deepEqual(baixas.map((p) => p.hora), ['2026-12-08T04:00']);
});

test('janela de atenção: chuva forte até 2h da maré alta, horas seguidas viram uma janela', () => {
  const mare = { hora: '2026-12-08T14:00', altura: 0.9 };
  const horas = [
    { hora: '2026-12-08T10:00', chuva: 20 }, // chuva forte, mas 4h antes da maré
    { hora: '2026-12-08T12:00', chuva: 6 },
    { hora: '2026-12-08T13:00', chuva: 8.4 },
    { hora: '2026-12-08T14:00', chuva: 2 }, // maré alta, mas chuva fraca: interrompe
    { hora: '2026-12-08T15:00', chuva: 5 },
    { hora: '2026-12-08T17:00', chuva: 30 } // 3h depois: fora da margem
  ];
  const j = D.janelasDeAtencao(horas, [mare]);
  assert.equal(j.length, 2);
  assert.deepEqual([j[0].inicio, j[0].fim, j[0].chuva], ['2026-12-08T12:00', '2026-12-08T13:00', 14.4]);
  assert.deepEqual([j[1].inicio, j[1].fim, j[1].chuva], ['2026-12-08T15:00', '2026-12-08T15:00', 5]);
  assert.equal(D.janelasDeAtencao(horas, []).length, 0);
});

test('janela que atravessa a meia-noite continua sendo uma só', () => {
  const mare = { hora: '2026-12-09T00:00', altura: 0.7 };
  const horas = [{ hora: '2026-12-08T23:00', chuva: 6 }, { hora: '2026-12-09T00:00', chuva: 7 }];
  const j = D.janelasDeAtencao(horas, [mare]);
  assert.equal(j.length, 1);
  assert.equal(j[0].fim, '2026-12-09T00:00');
});

test('resumo do período: total, dias com chuva e maior chuva', () => {
  const r = D.resumoPeriodo([
    { data: '2026-11-01', chuva: 0.4 },
    { data: '2026-11-02', chuva: 12.25 },
    { data: '2026-11-03', chuva: null },
    { data: '2026-11-04', chuva: 3 }
  ]);
  assert.equal(r.total, 15.7);
  assert.equal(r.diasComChuva, 2);
  assert.equal(r.diasComDados, 3);
  assert.equal(r.maior.data, '2026-11-02');
});

test('histórico tem prioridade; a previsão só preenche os dias que faltam', () => {
  const historico = { time: ['2026-12-01', '2026-12-02'], precipitation_sum: [5, null] };
  const recente = { time: ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04'], precipitation_sum: [99, 7, 8, 9] };
  const m = D.mesclarDiario(historico, recente, '2026-12-03');
  assert.deepEqual(m.time, ['2026-12-01', '2026-12-02', '2026-12-03']);
  assert.deepEqual(m.precipitation_sum, [5, 7, 8]);
});

test('ano contra a média: só meses completos entram na média', () => {
  const time = [];
  const precipitation_sum = [];
  // 2024 e 2025: março completo com 2 mm/dia; 2025 sem o último dia de abril
  for (const ano of [2024, 2025]) {
    for (let d = 1; d <= 31; d++) { time.push(`${ano}-03-${String(d).padStart(2, '0')}`); precipitation_sum.push(2); }
    const diasAbril = ano === 2025 ? 29 : 30;
    for (let d = 1; d <= diasAbril; d++) { time.push(`${ano}-04-${String(d).padStart(2, '0')}`); precipitation_sum.push(ano === 2024 ? 1 : 3); }
  }
  // 2026 até 10 de abril
  for (let d = 1; d <= 31; d++) { time.push(`2026-03-${String(d).padStart(2, '0')}`); precipitation_sum.push(4); }
  for (let d = 1; d <= 10; d++) { time.push(`2026-04-${String(d).padStart(2, '0')}`); precipitation_sum.push(1); }

  const r = D.anoContraMedia({ time, precipitation_sum }, '2026-04-10', 2);
  const marco = r[2];
  const abril = r[3];
  assert.deepEqual([marco.atual, marco.media, marco.anosNaMedia, marco.parcial], [124, 62, 2, false]);
  // abril de 2025 está incompleto: a média usa só 2024
  assert.deepEqual([abril.atual, abril.media, abril.anosNaMedia, abril.parcial], [10, 30, 1, true]);
  // meses futuros não têm valor do ano atual
  assert.equal(r[4].atual, null);
  assert.equal(r[0].media, null);
});

test('formata números e datas em português', () => {
  assert.equal(D.formatarMm(12.35), '12,4 mm');
  assert.equal(D.formatarMm(null), 'sem dado');
  assert.equal(D.formatarHora('2026-12-08T07:00'), '7h');
  assert.equal(D.nomeDoDia('2026-12-08', '2026-12-08'), 'hoje');
  assert.equal(D.nomeDoDia('2026-12-09', '2026-12-08'), 'amanhã');
  assert.equal(D.nomeDoDia('2026-12-10', '2026-12-08'), 'quinta');
  assert.equal(D.dataCurta('2026-12-08'), '8 dez');
});

test('soma horas atravessando o dia', () => {
  assert.equal(D.somarHoras('2026-12-08T23:00', 1), '2026-12-09T00:00');
  assert.equal(D.somarHoras('2026-12-08T10:00', -2), '2026-12-08T08:00');
});

test('cidade desconhecida na URL cai no Recife', () => {
  assert.equal(D.cidadePorId('olinda').nome, 'Olinda');
  assert.equal(D.cidadePorId('xyz').id, 'recife');
  assert.equal(D.cidadePorId(null).id, 'recife');
});

test('calendário: semanas começam no domingo e vai até ontem', () => {
  // 1º de janeiro de 2026 é quinta-feira (dia 4 da semana)
  const diario = { time: ['2026-01-01', '2026-01-04', '2026-01-05'], precipitation_sum: [0.2, 35, 12] };
  const c = D.calendarioDoAno(diario, '2026-01-06');
  assert.equal(c.length, 5); // 1 a 5 de janeiro
  assert.deepEqual([c[0].semana, c[0].diaSemana, c[0].nivel], [0, 4, 'sem-chuva']);
  assert.deepEqual([c[3].data, c[3].semana, c[3].diaSemana, c[3].nivel], ['2026-01-04', 1, 0, 'forte']);
  assert.equal(c[1].chuva, null); // 2 de janeiro sem dado
  assert.equal(c[1].nivel, null);
});

test('recordes: dias mais chuvosos, posição no ranking e mês mais chuvoso de cada ano', () => {
  const diario = {
    time: ['2025-04-10', '2025-06-02', '2025-06-03', '2026-03-01', '2026-05-20'],
    precipitation_sum: [80, 40, 41, null, 95]
  };
  assert.deepEqual(D.diasMaisChuvosos(diario, 2).map((d) => d.data), ['2026-05-20', '2025-04-10']);
  assert.equal(D.posicaoNoRanking(diario, '2026-05-20'), 1);
  assert.equal(D.posicaoNoRanking(diario, '2025-06-02'), 4);
  assert.equal(D.posicaoNoRanking(diario, '2026-03-01'), null);
  assert.deepEqual(D.mesMaisChuvosoPorAno(diario), [
    { ano: 2026, mes: 5, total: 95 },
    { ano: 2025, mes: 6, total: 81 }
  ]);
});
