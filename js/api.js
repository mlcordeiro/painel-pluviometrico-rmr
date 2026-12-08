// Busca na Open-Meteo (gratuita, sem chave). Cada resposta fica guardada no navegador
// por um tempo: recarregar a página não repete a chamada, e sem internet o painel
// mostra os últimos dados que conseguiu, com a hora em que foram buscados.
import { FUSO, somarDias } from './dados.js';

// A chuva usa o centro da cidade escolhida. A maré usa um ponto no mar em frente ao porto
// do Recife: o horário da maré é praticamente o mesmo em toda a costa da região.
export const LOCAL_MAR = { latitude: -8.06, longitude: -34.84 };

const MINUTO = 60 * 1000;

function url(base, parametros) {
  return `${base}?${new URLSearchParams(parametros)}`;
}

const ponto = (cidade) => ({ latitude: cidade.latitude, longitude: cidade.longitude });

export function urlPrevisao(cidade) {
  return url('https://api.open-meteo.com/v1/forecast', {
    ...ponto(cidade),
    hourly: 'precipitation,precipitation_probability',
    daily: 'precipitation_sum,precipitation_probability_max',
    timezone: FUSO,
    past_days: 31,
    forecast_days: 7
  });
}

export function urlMare() {
  return url('https://marine-api.open-meteo.com/v1/marine', {
    ...LOCAL_MAR,
    hourly: 'sea_level_height_msl',
    timezone: FUSO,
    forecast_days: 3
  });
}

// Histórico diário dos últimos 10 anos completos até alguns dias atrás (o arquivo tem atraso)
export function urlHistorico(hoje, cidade) {
  const ano = Number(hoje.slice(0, 4));
  return url('https://archive-api.open-meteo.com/v1/archive', {
    ...ponto(cidade),
    daily: 'precipitation_sum',
    timezone: FUSO,
    start_date: `${ano - 10}-01-01`,
    end_date: somarDias(hoje, -6)
  });
}

function lerCache(chave) {
  try {
    const salvo = JSON.parse(localStorage.getItem(chave));
    return salvo && salvo.dados ? salvo : null;
  } catch {
    return null;
  }
}

function gravarCache(chave, dados) {
  try {
    localStorage.setItem(chave, JSON.stringify({ quando: Date.now(), dados }));
  } catch {
    // navegador sem espaço ou em modo privado: segue sem cache
  }
}

// Retorna { dados, quando, doCache, desatualizado }
export async function buscar(endereco, { validadeMin = 30, forcar = false, espera = 15000 } = {}) {
  const chave = `chuva-recife:${endereco}`;
  const cache = lerCache(chave);
  if (!forcar && cache && Date.now() - cache.quando < validadeMin * MINUTO) {
    return { dados: cache.dados, quando: cache.quando, doCache: true, desatualizado: false };
  }

  try {
    const resposta = await fetch(endereco, { signal: AbortSignal.timeout(espera) });
    const corpo = await resposta.json().catch(() => null);
    if (!resposta.ok || !corpo || corpo.error) {
      throw new Error(corpo?.reason || `A Open-Meteo respondeu com erro ${resposta.status}.`);
    }
    gravarCache(chave, corpo);
    return { dados: corpo, quando: Date.now(), doCache: false, desatualizado: false };
  } catch (erro) {
    if (cache) return { dados: cache.dados, quando: cache.quando, doCache: true, desatualizado: true };
    throw erro;
  }
}
