import assert from 'node:assert/strict';
import { test } from 'node:test';

import { indicators, itemGain } from '../js/calc.js';
import { numberForInput, parseNumber } from '../js/money.js';
import { refreshPrices } from '../js/prices.js';
import { fxRates, isSymbol, lastClose, normalizeCurrency, requestsLeft, searchInstruments } from '../js/quotes.js';
import { createStore, memoryStorage, parseBackup, STORAGE_KEY } from '../js/store.js';

const reply = (body, status = 200) => ({
  status,
  ok: status < 400,
  text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
});

/** Servicio simulado: apunta cada petición para contar consultas. */
function fakeService({ prices = {}, status = 200, rates = { USD: 1.1, GBP: 0.8 } } = {}) {
  const calls = [];
  const fetchImpl = async (url) => {
    const parsed = new URL(url);
    calls.push(parsed);
    if (parsed.host === 'api.frankfurter.dev') return reply({ base: 'EUR', rates });
    const symbol = decodeURIComponent(parsed.pathname.split('/').pop());
    if (status !== 200) return reply('error', status);
    return symbol in prices ? reply([{ date: '2026-11-26', close: prices[symbol] }]) : reply('nada', 404);
  };
  const quoteCalls = () => calls.filter((url) => url.host === 'api.leeway.tech').length;
  return { fetchImpl, calls, quoteCalls };
}

test('participaciones y precios admiten muchos decimales', () => {
  const cases = {
    '12,345': 12.345, '1.234': 1234, '127.31': 127.31, '0,00012345': 0.00012345,
    '1.234,5678': 1234.5678, '1,234.5': 1234.5, '1.000.000': 1000000, '0.500': 0.5, '7': 7, ' 12,5 €': 12.5,
  };
  for (const [text, value] of Object.entries(cases)) assert.equal(parseNumber(text), value, text);
  for (const text of ['', 'abc', '-1', '1,2,3', '12.34,5', '1,123456789']) assert.equal(parseNumber(text), null, text);
  for (const value of [0, 100, 12.345, 0.00012345, 1234.5, 10.666667]) {
    assert.equal(parseNumber(numberForInput(value)), value, String(value));
  }
});

test('distingue libras de peniques', () => {
  assert.equal(normalizeCurrency('GBp'), 'GBX');
  assert.equal(normalizeCurrency('gbx'), 'GBX');
  assert.equal(normalizeCurrency('GBP'), 'GBP');
  assert.equal(normalizeCurrency('eur'), 'EUR');
  assert.equal(normalizeCurrency('€'), '');
});

test('el buscador ordena la coincidencia exacta y las bolsas cercanas primero', async () => {
  let asked;
  const found = await searchInstruments('san', 'CLAVE', async (url) => {
    asked = new URL(url);
    return reply([
      { Code: 'SANX', Exchange: 'MC', Name: 'Otra', ISIN: 'XX0000000001' },
      { Code: 'SAN', Exchange: 'LSE', Name: 'Santander Londres' },
      { code: 'SAN', exchange: 'MC', name: 'Banco Santander', currency: 'EUR', isin: 'ES0113900J37' },
      { Code: '', Exchange: '' },
      null,
    ]);
  });
  assert.equal(asked.pathname, '/api/v1/public/general/isin/san');
  assert.equal(asked.searchParams.get('apitoken'), 'CLAVE');
  assert.deepEqual(found.map((item) => item.symbol), ['SAN.MC', 'SAN.LSE', 'SANX.MC']);
  assert.equal(found[0].currencyGuessed, false);
  assert.equal(found[1].currency, 'GBX');
  assert.equal(found[1].currencyGuessed, true);
  assert.ok(found.every((item) => isSymbol(item.symbol)));
});

test('errores del servicio con mensajes sin la clave', async () => {
  const failing = (status) => async () => reply('x', status);
  await assert.rejects(searchInstruments('a', 'SECRETA', failing(401)), { kind: 'token' });
  await assert.rejects(searchInstruments('a', 'SECRETA', failing(429)), { kind: 'limit' });
  await assert.rejects(searchInstruments('a', 'SECRETA', failing(500)), { kind: 'server' });
  assert.deepEqual(await searchInstruments('a', 'SECRETA', failing(404)), []);
  await assert.rejects(
    lastClose('SAN.MC', 'SECRETA', '2026-11-27', async (url) => { throw new Error(url); }),
    (error) => error.kind === 'network' && !error.message.includes('SECRETA') && !error.cause,
  );
});

test('toma el último cierre disponible', async () => {
  let asked;
  const quote = await lastClose('IWDA.AS', 'k', '2026-11-27', async (url) => {
    asked = new URL(url);
    return reply([
      { date: '2026-11-26', close: 127.3 },
      { date: '2026-11-24', close: 120 },
      { date: '2026-12-01', close: 999 },
      { date: '2026-11-27', close: 0 },
    ]);
  });
  assert.deepEqual(quote, { date: '2026-11-26', price: 127.3 });
  assert.equal(asked.searchParams.get('from'), '2026-10-28');
  assert.equal(asked.searchParams.get('to'), '2026-11-27');
  await assert.rejects(lastClose('X.MC', 'k', '2026-11-27', async () => reply([])), { kind: 'notfound' });
});

test('cambios de divisa, también en peniques', async () => {
  const service = fakeService();
  assert.deepEqual(await fxRates(['EUR'], service.fetchImpl), {});
  assert.equal(service.calls.length, 0);
  assert.deepEqual(await fxRates(['USD', 'GBX', 'EUR'], service.fetchImpl), { USD: 1.1, GBX: 80 });
});

test('una divisa que el BCE no publica no repite consultas ni da error', async () => {
  const store = createStore(memoryStorage());
  store.setSetting('quotesToken', 'k');
  store.saveItem({ category: 'invest', symbol: 'X.TW', units: 1, price: 10, currency: 'TWD', fx: 35 });
  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(url);
    return url.includes('frankfurter') ? reply({ message: 'not found' }, 404) : reply([{ date: '2026-11-26', close: 20 }]);
  };
  const result = await refreshPrices(store, { today: '2026-11-27', fetchImpl });
  assert.equal(result.error, null);
  assert.equal(store.state.items[0].price, 20);
  assert.equal(store.state.items[0].fx, 35);
  await refreshPrices(store, { today: '2026-11-27', fetchImpl });
  assert.equal(calls.length, 2);
});

test('consultas restantes', async () => {
  assert.equal(await requestsLeft('k', async () => reply('37')), 37);
  assert.equal(await requestsLeft('k', async () => reply({ requestsLeft: 12 })), 12);
  assert.equal(await requestsLeft('k', async () => reply('ok')), null);
});

test('valor y ganancia latente de una posición', () => {
  const store = createStore(memoryStorage());
  const base = { category: 'invest', units: 10, avgPrice: 200, price: 220, currency: 'USD', fx: 1.1 };
  const sameRate = store.saveItem(base);
  assert.equal(sameRate.valueCents, 200000);
  assert.deepEqual([itemGain(sameRate).cost, itemGain(sameRate).gain], [181818, 18182]);
  // Con el cambio de compra, la ganancia incluye el movimiento de la divisa.
  const withBuyRate = store.saveItem({ ...base, buyFx: 1.25 });
  assert.equal(itemGain(withBuyRate).gain, 40000);
  const noCost = store.saveItem({ ...base, avgPrice: null });
  assert.equal(itemGain(noCost), null);
  assert.equal(itemGain(store.saveItem({ ...base, avgPrice: 0 })).ratio, null);
  assert.equal(indicators([sameRate, noCost], null).investmentGain, 18182);
  // El valor siempre sale de participaciones × precio, aunque venga otro escrito.
  assert.equal(store.saveItem({ ...base, valueCents: 1 }).valueCents, 200000);
  assert.throws(() => store.saveItem({ ...base, price: null }), /precio actual/);
  assert.throws(() => store.saveItem({ ...base, fx: null }), /cambio/);
  assert.throws(() => store.saveItem({ ...base, units: 0 }));
});

function portfolio() {
  let day = '2026-11-27';
  const store = createStore(memoryStorage(), { today: () => day });
  store.setSetting('quotesToken', 'CLAVE');
  const add = (data) => store.saveItem({ category: 'invest', avgPrice: 100, price: 100, fx: 1, currency: 'EUR', units: 10, ...data });
  add({ name: 'Europea', symbol: 'IWDA.AS' });
  add({ name: 'Americana', symbol: 'AAPL.US', currency: 'USD', fx: 1 });
  add({ name: 'A mano', currency: 'USD', fx: 1 });
  store.saveItem({ category: 'cash', valueCents: 5000 });
  return { store, setDay: (next) => (day = next) };
}

test('actualiza precios una vez al día', async () => {
  const { store, setDay } = portfolio();
  const service = fakeService({ prices: { 'IWDA.AS': 127, 'AAPL.US': 330 } });
  const options = { today: '2026-11-27', fetchImpl: service.fetchImpl };

  const first = await refreshPrices(store, options);
  assert.equal(first.updated, 2);
  assert.equal(first.error, null);
  assert.deepEqual(store.state.items.map((item) => item.valueCents), [127000, 300000, 90909, 5000]);
  assert.equal(store.state.history.at(-1).assets, 522909);
  assert.equal(service.quoteCalls(), 2);

  await refreshPrices(store, options);
  assert.equal(service.calls.length, 3, 'el mismo día no vuelve a preguntar');

  await refreshPrices(store, { ...options, force: true });
  assert.equal(service.quoteCalls(), 4);

  setDay('2026-11-28');
  await refreshPrices(store, { ...options, today: '2026-11-28' });
  assert.equal(service.quoteCalls(), 6);
  assert.equal(store.state.history.length, 2);
});

test('si se agotan las consultas, se reintenta más tarde y se deja de insistir', async () => {
  const { store } = portfolio();
  const service = fakeService({ status: 429 });
  const result = await refreshPrices(store, { today: '2026-11-27', fetchImpl: service.fetchImpl });
  assert.equal(result.error.kind, 'limit');
  assert.equal(service.quoteCalls(), 1);
  const [european, american, manual] = store.state.items;
  assert.equal(european.priceCheckedAt, null);
  assert.equal(american.priceCheckedAt, null);
  assert.equal(american.price, 100);
  assert.equal(american.fx, 1.1, 'el cambio sí se actualiza');
  assert.equal(manual.priceCheckedAt, '2026-11-27');
});

test('un activo sin precio no bloquea a los demás ni gasta consultas cada vez', async () => {
  const { store } = portfolio();
  const service = fakeService({ prices: { 'AAPL.US': 330 } });
  const result = await refreshPrices(store, { today: '2026-11-27', fetchImpl: service.fetchImpl });
  assert.deepEqual(result.missing, ['Europea']);
  assert.equal(result.updated, 1);
  assert.equal(store.state.items[0].priceCheckedAt, '2026-11-27');
  assert.equal(store.state.items[0].price, 100);
});

test('sin clave solo se actualizan las divisas', async () => {
  const { store } = portfolio();
  store.setSetting('quotesToken', '');
  const service = fakeService({ prices: { 'AAPL.US': 330 } });
  await refreshPrices(store, { today: '2026-11-27', fetchImpl: service.fetchImpl });
  assert.equal(service.quoteCalls(), 0);
  assert.equal(store.state.items[1].fx, 1.1);
  assert.equal(store.state.items[1].priceCheckedAt, null, 'al poner la clave se pedirá hoy mismo');
});

test('no pisa un activo cambiado mientras llegaba el precio', async () => {
  const { store } = portfolio();
  const service = fakeService({ prices: { 'IWDA.AS': 127, 'AAPL.US': 330 } });
  const slow = async (url) => {
    const response = await service.fetchImpl(url);
    const [first] = store.state.items;
    if (first.symbol === 'IWDA.AS') store.saveItem({ ...first, symbol: 'SWDA.LSE' });
    return response;
  };
  await refreshPrices(store, { today: '2026-11-27', fetchImpl: slow });
  assert.equal(store.state.items[0].price, 100);
  assert.equal(store.state.items[1].price, 330);
});

test('actualización rápida de una posición manual cambia el precio', () => {
  const { store, setDay } = portfolio();
  setDay('2026-12-01');
  const manual = store.state.items[2];
  store.updateValues([{ id: manual.id, price: 120 }]);
  assert.equal(store.state.items[2].valueCents, 120000);
  assert.equal(store.state.items[2].priceDate, '2026-12-01');
});

test('los datos guardados con la versión anterior se conservan', () => {
  const old = {
    version: 1,
    items: [
      { id: 'a', category: 'invest', name: 'Fondo', entity: '', valueCents: 120000, contributedCents: 100000, updatedAt: '2026-11-27' },
      { id: 'b', category: 'bank', name: 'Cuenta', valueCents: -100, updatedAt: '2026-11-27' },
    ],
    history: [{ date: '2026-11-27', assets: 119900, debts: 0 }],
    settings: { monthlyExpensesCents: 150000, hideAmounts: false, lastBackupAt: null },
  };
  const storage = memoryStorage();
  storage.setItem(STORAGE_KEY, JSON.stringify(old));
  const store = createStore(storage);
  assert.equal(store.loadError, false);
  assert.equal(store.state.version, 2);
  assert.equal(store.state.items[0].valueCents, 120000);
  assert.equal(store.state.items[0].units, null);
  assert.equal(itemGain(store.state.items[0]).gain, 20000);
  assert.equal(store.state.settings.monthlyExpensesCents, 150000);
  assert.equal(parseBackup(JSON.stringify({ app: 'patrimonio', data: old })).items.length, 2);
});

test('la clave no viaja en las copias ni se pierde al recuperarlas', () => {
  const { store } = portfolio();
  const backup = store.exportBackup();
  assert.ok(!backup.includes('CLAVE'));
  store.replace(parseBackup(backup));
  assert.equal(store.state.settings.quotesToken, 'CLAVE');
});
