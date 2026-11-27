import assert from 'node:assert/strict';
import { test } from 'node:test';

import { changeSince, debtFree, indicators, netSeries, payoff, staleItems, totals, upcomingPayments } from '../js/calc.js';
import { addMonths, isISODate, nextMonthlyDate } from '../js/dates.js';
import { demoState } from '../js/demo.js';
import { formatForInput, formatMoney, parseAmount, setMasked } from '../js/money.js';
import { createStore, memoryStorage, parseBackup, STORAGE_KEY } from '../js/store.js';

test('entiende cantidades escritas a la española y a la inglesa', () => {
  const cases = {
    '1.234,56': 123456,
    '1,234.56': 123456,
    '1.234': 123400,
    '1.234.567': 123456700,
    '1234,5': 123450,
    '1234.56': 123456,
    ' 2 500 € ': 250000,
    ',5': 50,
    '12,': 1200,
    '-20': -2000,
    '0': 0,
    '-0': 0,
    '0,07': 7,
  };
  for (const [text, cents] of Object.entries(cases)) assert.equal(parseAmount(text), cents, text);
});

test('rechaza cantidades ambiguas o inválidas', () => {
  for (const text of ['', 'abc', '1,234', '0.500', '12.34,5', '1,2,3', '.', '5-', '1e3', '99999999999999999']) {
    assert.equal(parseAmount(text), null, text);
  }
});

test('formatea y vuelve a leer sin perder céntimos', () => {
  for (const cents of [0, 5, 99, 100, 123456, -2050]) {
    assert.equal(parseAmount(formatForInput(cents)), cents);
  }
  assert.match(formatMoney(123456), /^1\.234,56\s€$/);
});

test('el modo privado oculta las cantidades', () => {
  setMasked(true);
  assert.equal(formatMoney(123456), '•••• €');
  setMasked(false);
});

test('fechas mensuales respetan el final de mes', () => {
  assert.equal(addMonths('2026-01-31', 1), '2026-02-28');
  assert.equal(addMonths('2026-11-27', 3), '2027-02-27');
  assert.equal(nextMonthlyDate(31, '2027-02-10'), '2027-02-28');
  assert.equal(nextMonthlyDate(5, '2026-11-27'), '2026-12-05');
  assert.equal(nextMonthlyDate(27, '2026-11-27'), '2026-11-27');
  assert.equal(nextMonthlyDate(5, '2026-12-20'), '2027-01-05');
  assert.equal(isISODate('2026-02-30'), false);
});

const sample = () => demoState('2026-11-27');

test('patrimonio = lo que tienes menos lo que debes', () => {
  const { assets, debts, net } = totals(sample().items);
  assert.equal(assets, 4101615);
  assert.equal(debts, 2038050);
  assert.equal(net, assets - debts);
});

test('indicadores', () => {
  const info = indicators(sample().items, 210000);
  assert.equal(info.liquidity, 1528615);
  assert.equal(info.monthlyPayments, 69500);
  assert.equal(info.investmentGain, 143000);
  assert.equal(info.highestRate.name, 'Tarjeta de crédito');
  assert.ok(Math.abs(info.emergencyMonths - 7.279) < 0.001);
  assert.equal(indicators([], null).debtRatio, null);
  assert.equal(indicators([], null).investmentGain, null);
});

test('estimación de pago de deudas', () => {
  assert.deepEqual(payoff({ valueCents: 100000, ratePct: 0, paymentCents: 30000 }), { never: false, months: 4, interestCents: 0 });
  // 1.000 € al 12 % pagando 100 €/mes: 11 meses y unos 59 € de intereses.
  const result = payoff({ valueCents: 100000, ratePct: 12, paymentCents: 10000 });
  assert.equal(result.months, 11);
  assert.ok(result.interestCents > 5500 && result.interestCents < 6200);
  assert.deepEqual(payoff({ valueCents: 100000, ratePct: 24, paymentCents: 2000 }), { never: true });
  assert.equal(payoff({ valueCents: 100000, ratePct: 5, paymentCents: null }), null);
  assert.equal(payoff({ valueCents: 0, ratePct: 5, paymentCents: null }).months, 0);
});

test('libre de deudas cuenta las que no se pueden estimar', () => {
  const debt = (extra) => ({ category: 'loan', valueCents: 100000, ratePct: 0, paymentCents: 10000, ...extra });
  assert.deepEqual(debtFree([debt(), debt({ paymentCents: null })]), { total: 2, missing: 1, months: 10 });
  assert.deepEqual(debtFree([]), { total: 0, missing: 0, months: null });
});

test('próximos cobros ordenados por fecha', () => {
  const dates = upcomingPayments(sample().items, '2026-11-27').map((entry) => entry.date);
  assert.deepEqual(dates, ['2026-11-28', '2026-12-05', '2026-12-12']);
});

test('saldos sin revisar y evolución', () => {
  const state = sample();
  assert.equal(staleItems(state.items, '2026-11-27').length, 1);
  const { net } = totals(state.items);
  const change = changeSince(state.history, net, '2026-11-27');
  assert.equal(change.fromDate, '2026-10-28');
  assert.ok(change.deltaCents > 0);
  assert.equal(changeSince([{ date: '2026-11-27', assets: 1, debts: 0 }], 1, '2026-11-27'), null);
  assert.equal(netSeries(state.history, state.items, '2026-11-27', 92).length, 4);
  assert.equal(netSeries(state.history, state.items, '2026-11-27').at(-1).value, net);
});

test('guardar, actualizar y borrar mantiene una foto por día', () => {
  const storage = memoryStorage();
  let day = '2026-11-01';
  const store = createStore(storage, { today: () => day });
  const account = store.saveItem({ category: 'bank', name: 'Cuenta', valueCents: 100000 });
  store.saveItem({ category: 'loan', name: 'Préstamo', valueCents: 40000 });
  assert.deepEqual(store.state.history, [{ date: '2026-11-01', assets: 100000, debts: 40000 }]);

  day = '2026-11-15';
  store.updateValues([{ id: account.id, valueCents: 150000 }]);
  assert.equal(store.state.history.length, 2);
  assert.equal(store.state.items[0].updatedAt, '2026-11-15');
  assert.equal(store.state.items[1].updatedAt, '2026-11-01');

  store.deleteItem(account.id);
  assert.deepEqual(store.state.history.at(-1), { date: '2026-11-15', assets: 0, debts: 40000 });

  const reopened = createStore(storage);
  assert.deepEqual(reopened.state, store.state);
});

test('no acepta datos imposibles', () => {
  const store = createStore(memoryStorage());
  assert.throws(() => store.saveItem({ category: 'cash', valueCents: -1 }));
  assert.throws(() => store.saveItem({ category: 'cash', valueCents: 10.5 }));
  assert.throws(() => store.saveItem({ category: 'nada', valueCents: 1 }));
  assert.throws(() => store.saveItem({ category: 'loan', valueCents: 1, ratePct: 200 }));
  assert.throws(() => store.saveItem({ category: 'loan', valueCents: 1, paymentDay: 40 }));
  assert.equal(store.state.items.length, 0);
  assert.equal(store.saveItem({ category: 'bank', valueCents: -500 }).name, 'Cuenta bancaria');
});

test('si el dispositivo no deja guardar, no se da por guardado', () => {
  const storage = { ...memoryStorage(), setItem: () => { throw new Error('lleno'); } };
  const store = createStore(storage);
  assert.throws(() => store.saveItem({ category: 'cash', valueCents: 100 }));
  assert.equal(store.state.items.length, 0);
});

test('los datos ilegibles se apartan, no se borran', () => {
  const written = new Map([[STORAGE_KEY, '{roto']]);
  const storage = {
    getItem: (key) => written.get(key) ?? null,
    setItem: (key, value) => written.set(key, value),
  };
  const store = createStore(storage);
  assert.equal(store.loadError, true);
  assert.ok([...written].some(([key, value]) => key.includes('ilegible') && value === '{roto'));
});

test('copia de seguridad ida y vuelta', () => {
  const source = createStore(memoryStorage());
  source.replace(sample());
  const target = createStore(memoryStorage());
  target.replace(parseBackup(source.exportBackup()));
  assert.deepEqual(target.state, source.state);
  assert.throws(() => parseBackup('no es json'), /copia válida/);
  assert.throws(() => parseBackup('{"app":"otra"}'), /esta app/);
  assert.throws(() => parseBackup('{"app":"patrimonio","data":{"version":99}}'), /versión/);
});
