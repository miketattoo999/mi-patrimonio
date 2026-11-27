// Precios y búsqueda de activos. Es el único archivo que habla con internet.
//
// - Leeway (https://leeway.tech): búsqueda y precios de cierre. Necesita la clave
//   gratuita del usuario y su plan gratuito es solo para uso particular.
// - Frankfurter (https://frankfurter.dev): cambios de divisa del BCE, sin clave.
//
// A estos servicios solo viajan códigos de activos, divisas y la clave: nunca cantidades.

import { addDays, isISODate } from './dates.js';

const LEEWAY = 'https://api.leeway.tech/api/v1/public';
const FRANKFURTER = 'https://api.frankfurter.dev/v1';
const TIMEOUT_MS = 15_000;
const LOOKBACK_DAYS = 30;

const MESSAGES = {
  token: 'La clave de precios no es válida. Revísala en Ajustes.',
  limit: 'No quedan consultas de precios por ahora. Prueba más tarde o mañana.',
  notfound: 'No hay precios para este activo.',
  network: 'No hay conexión con el servicio de precios.',
  server: 'El servicio de precios está fallando. Inténtalo más tarde.',
};

export class QuoteError extends Error {
  constructor(kind) {
    super(MESSAGES[kind]);
    this.name = 'QuoteError';
    this.kind = kind;
  }
}

const browserFetch = (...args) => fetch(...args);

async function getText(url, fetchImpl) {
  let response;
  let body;
  try {
    response = await fetchImpl(url, {
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      cache: 'no-store',
      signal: AbortSignal.timeout?.(TIMEOUT_MS),
    });
    body = await response.text();
  } catch {
    // El error original puede incluir la dirección con la clave: no se propaga.
    throw new QuoteError('network');
  }
  if (response.status === 401 || response.status === 403) throw new QuoteError('token');
  if (response.status === 429) throw new QuoteError('limit');
  if (response.status === 400 || response.status === 404) throw new QuoteError('notfound');
  if (!response.ok) throw new QuoteError('server');
  return body;
}

async function getJSON(url, fetchImpl) {
  const body = await getText(url, fetchImpl);
  try {
    return JSON.parse(body);
  } catch {
    throw new QuoteError('server');
  }
}

function leewayURL(path, token, params = {}) {
  const url = new URL(LEEWAY + path);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  if (token) url.searchParams.set('apitoken', token);
  return url.href;
}

/** Códigos tipo "SAN.MC", "IWDA.AS" o "ES0000000000.EUFUND". */
export function isSymbol(value) {
  return typeof value === 'string' && /^[A-Za-z0-9^_&=.-]{1,30}\.[A-Za-z]{1,10}$/.test(value);
}

export function normalizeCurrency(value) {
  if (typeof value !== 'string') return '';
  const text = value.trim();
  // "GBp" son peniques y "GBP" libras: hay que mirar las mayúsculas antes de tocar nada.
  if (text === 'GBp' || text.toUpperCase() === 'GBX') return 'GBX';
  return /^[A-Za-z]{3}$/.test(text) ? text.toUpperCase() : '';
}

const EXCHANGES = {
  EUFUND: ['Fondo europeo', 'EUR'],
  MC: ['Madrid', 'EUR'],
  XETRA: ['Xetra (Alemania)', 'EUR'],
  AS: ['Ámsterdam', 'EUR'],
  PA: ['París', 'EUR'],
  MI: ['Milán', 'EUR'],
  BR: ['Bruselas', 'EUR'],
  LS: ['Lisboa', 'EUR'],
  VI: ['Viena', 'EUR'],
  HE: ['Helsinki', 'EUR'],
  US: ['EE. UU.', 'USD'],
  NASDAQ: ['Nasdaq', 'USD'],
  NYSE: ['Nueva York', 'USD'],
  LSE: ['Londres', 'GBX'],
  SW: ['Suiza', 'CHF'],
  CC: ['Criptomoneda', 'USD'],
  F: ['Fráncfort', 'EUR'],
  DU: ['Düsseldorf', 'EUR'],
  HM: ['Hamburgo', 'EUR'],
  MU: ['Múnich', 'EUR'],
  TO: ['Toronto', 'CAD'],
  ST: ['Estocolmo', 'SEK'],
  OL: ['Oslo', 'NOK'],
  CO: ['Copenhague', 'DKK'],
  HK: ['Hong Kong', 'HKD'],
  TSE: ['Tokio', 'JPY'],
  AU: ['Australia', 'AUD'],
  COMM: ['Materia prima', 'USD'],
  INDX: ['Índice', ''],
  FOREX: ['Divisa', ''],
};

const PREFERENCE = Object.keys(EXCHANGES);

export const CURRENCIES = ['EUR', 'USD', 'GBP', 'GBX', 'CHF', 'JPY', 'CAD', 'AUD', 'SEK', 'NOK', 'DKK', 'HKD'];

export const exchangeLabel = (code) => EXCHANGES[code]?.[0] ?? code;

function guessCurrency(code, exchange) {
  // Las criptomonedas suelen llevar la divisa en el código: BTC-EUR.
  const pair = exchange === 'CC' && code.match(/-([A-Z]{3})$/);
  return pair ? pair[1] : EXCHANGES[exchange]?.[1] || 'EUR';
}

function pick(record, ...names) {
  const entries = Object.entries(record);
  for (const name of names) {
    const found = entries.find(([key]) => key.toLowerCase() === name.toLowerCase());
    if (found && found[1] !== null && found[1] !== undefined) return String(found[1]).trim();
  }
  return '';
}

function toInstrument(record) {
  let code = pick(record, 'Code', 'symbol', 'ticker');
  let exchange = pick(record, 'Exchange', 'exchangeCode');
  if (exchange && code.endsWith(`.${exchange}`)) code = code.slice(0, -exchange.length - 1);
  if (!exchange && code.includes('.')) {
    exchange = code.slice(code.lastIndexOf('.') + 1);
    code = code.slice(0, code.lastIndexOf('.'));
  }
  const currency = normalizeCurrency(pick(record, 'Currency', 'CurrencyCode', 'currency_code'));
  return {
    symbol: `${code}.${exchange}`,
    code,
    exchange,
    name: pick(record, 'Name', 'longName', 'companyName') || code,
    isin: pick(record, 'ISIN'),
    currency: currency || guessCurrency(code, exchange),
    currencyGuessed: !currency,
  };
}

/** Busca por nombre, ticker o ISIN. Primero las coincidencias exactas y las bolsas cercanas. */
export async function searchInstruments(query, token, fetchImpl = browserFetch) {
  const clean = query.replace(/[/\\?#%]/g, ' ').trim();
  if (!clean) return [];
  let data;
  try {
    data = await getJSON(leewayURL(`/general/isin/${encodeURIComponent(clean)}`, token), fetchImpl);
  } catch (error) {
    if (error.kind === 'notfound') return [];
    throw error;
  }
  const list = Array.isArray(data)
    ? data
    : (Object.values(data ?? {}).find(Array.isArray) ?? [data]);

  const wanted = clean.toUpperCase();
  const score = (item) => {
    const exact = item.code.toUpperCase() === wanted || item.isin.toUpperCase() === wanted;
    const place = PREFERENCE.indexOf(item.exchange);
    return (exact ? 0 : 1000) + (place === -1 ? PREFERENCE.length : place);
  };
  const unique = new Map();
  for (const record of list) {
    if (!record || typeof record !== 'object') continue;
    const instrument = toInstrument(record);
    if (isSymbol(instrument.symbol)) unique.set(instrument.symbol, instrument);
  }
  return [...unique.values()].sort((a, b) => score(a) - score(b)).slice(0, 25);
}

/** Último precio de cierre disponible y su fecha. */
export async function lastClose(symbol, token, today, fetchImpl = browserFetch) {
  const url = leewayURL(`/historicalquotes/${encodeURIComponent(symbol)}`, token, {
    from: addDays(today, -LOOKBACK_DAYS),
    to: today,
  });
  const data = await getJSON(url, fetchImpl);
  let latest = null;
  for (const row of Array.isArray(data) ? data : []) {
    const date = String(row?.date ?? '').slice(0, 10);
    const price = Number(row?.close);
    if (!isISODate(date) || date > today || !(price > 0)) continue;
    if (!latest || date > latest.date) latest = { price, date };
  }
  if (!latest) throw new QuoteError('notfound');
  return latest;
}

/** Cuántas unidades de cada divisa vale 1 euro. */
export async function fxRates(currencies, fetchImpl = browserFetch) {
  const wanted = [...new Set(currencies)].filter((code) => code !== 'EUR');
  if (!wanted.length) return {};
  const symbols = [...new Set(wanted.map((code) => (code === 'GBX' ? 'GBP' : code)))];
  let data;
  try {
    data = await getJSON(
      `${FRANKFURTER}/latest?base=EUR&symbols=${encodeURIComponent(symbols.join(','))}`,
      fetchImpl,
    );
  } catch (error) {
    // Responde "no encontrado" si no publica ninguna de las divisas pedidas.
    if (error.kind === 'notfound') return {};
    throw error;
  }
  const result = {};
  for (const code of wanted) {
    const rate = data?.rates?.[code === 'GBX' ? 'GBP' : code];
    if (rate > 0) result[code] = code === 'GBX' ? rate * 100 : rate;
  }
  return result;
}

/** Comprueba la clave sin gastar consultas. Devuelve las que quedan hoy, si se sabe. */
export async function requestsLeft(token, fetchImpl = browserFetch) {
  const body = (await getText(leewayURL('/general/dailyrequestsleft', token), fetchImpl)).trim();
  let data;
  try {
    data = JSON.parse(body);
  } catch {
    return null;
  }
  if (typeof data === 'number') return data;
  const value = Object.values(data ?? {}).find((entry) => typeof entry === 'number');
  return value ?? null;
}
