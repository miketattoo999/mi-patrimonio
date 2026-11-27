// Cálculos puros: no tocan la pantalla ni el almacenamiento.

import { isDebt } from './categories.js';
import { addDays, daysBetween, nextMonthlyDate } from './dates.js';

const MAX_MONTHS = 1200;
export const STALE_DAYS = 30;

const sum = (items, pick) => items.reduce((total, item) => total + pick(item), 0);

/** Valor en euros de una posición. `fx` son unidades de su divisa por cada euro. */
export function positionValueCents({ units, price, fx }) {
  return Math.round(((units * price) / (fx || 1)) * 100);
}

/**
 * Ganancia o pérdida latente en euros. Sin el cambio de compra se usa el de hoy,
 * así que en otras divisas no incluye lo ganado o perdido por el cambio.
 * Devuelve null si no se sabe cuánto costó.
 */
export function itemGain(item) {
  let cost = null;
  if (item.units === null || item.units === undefined) {
    if (item.contributedCents > 0) cost = item.contributedCents;
  } else if (item.avgPrice !== null) {
    cost = Math.round(((item.units * item.avgPrice) / (item.buyFx || item.fx || 1)) * 100);
  }
  if (cost === null) return null;
  const gain = item.valueCents - cost;
  return { cost, gain, ratio: cost > 0 ? gain / cost : null };
}

export function totals(items) {
  const byCategory = {};
  let assets = 0;
  let debts = 0;
  for (const item of items) {
    byCategory[item.category] = (byCategory[item.category] ?? 0) + item.valueCents;
    if (isDebt(item)) debts += item.valueCents;
    else assets += item.valueCents;
  }
  return { assets, debts, net: assets - debts, byCategory };
}

export function indicators(items, monthlyExpensesCents) {
  const { assets, debts, byCategory } = totals(items);
  const debtItems = items.filter(isDebt).filter((item) => item.valueCents > 0);
  const tracked = items
    .filter((item) => item.category === 'invest')
    .map(itemGain)
    .filter(Boolean);
  const contributed = sum(tracked, (entry) => entry.cost);
  const gain = sum(tracked, (entry) => entry.gain);
  const liquidity = (byCategory.bank ?? 0) + (byCategory.cash ?? 0);
  const rated = debtItems.filter((item) => item.ratePct !== null);

  return {
    liquidity,
    invested: byCategory.invest ?? 0,
    investmentGain: tracked.length ? gain : null,
    investmentReturn: contributed > 0 ? gain / contributed : null,
    monthlyPayments: sum(debtItems, (item) => item.paymentCents ?? 0),
    yearlyInterest: rated.length
      ? sum(rated, (item) => Math.round((item.valueCents * item.ratePct) / 100))
      : null,
    debtRatio: assets > 0 ? debts / assets : null,
    emergencyMonths:
      monthlyExpensesCents > 0 ? Math.max(0, liquidity) / monthlyExpensesCents : null,
    highestRate: rated.filter((item) => item.ratePct > 0).sort((a, b) => b.ratePct - a.ratePct)[0] ?? null,
  };
}

/**
 * Estima cuánto queda para terminar una deuda pagando siempre la misma cuota.
 * Devuelve null si no hay cuota, o { never: true } si la cuota no cubre intereses.
 */
export function payoff({ valueCents, ratePct, paymentCents }) {
  if (valueCents <= 0) return { never: false, months: 0, interestCents: 0 };
  if (!(paymentCents > 0)) return null;
  const monthlyRate = (ratePct ?? 0) / 100 / 12;
  let balance = valueCents;
  let interestCents = 0;
  for (let months = 1; months <= MAX_MONTHS; months += 1) {
    const interest = Math.round(balance * monthlyRate);
    if (paymentCents <= interest) return { never: true };
    interestCents += interest;
    balance += interest - paymentCents;
    if (balance <= 0) return { never: false, months, interestCents };
  }
  return { never: true };
}

/** Meses hasta quedar sin deudas. `missing` cuenta las que no se pueden estimar. */
export function debtFree(items) {
  const open = items.filter(isDebt).filter((item) => item.valueCents > 0);
  const results = open.map(payoff);
  const known = results.filter((result) => result && !result.never);
  return {
    total: open.length,
    missing: open.length - known.length,
    months: known.length ? Math.max(...known.map((result) => result.months)) : null,
  };
}

export function upcomingPayments(items, today, limit = 4) {
  return items
    .filter(isDebt)
    .filter((item) => item.valueCents > 0 && item.paymentCents > 0 && item.paymentDay)
    .map((item) => ({ item, date: nextMonthlyDate(item.paymentDay, today) }))
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, limit);
}

export function staleItems(items, today, days = STALE_DAYS) {
  return items.filter((item) => daysBetween(item.updatedAt, today) > days);
}

export function upsertSnapshot(history, snapshot) {
  return [...history.filter((entry) => entry.date !== snapshot.date), snapshot].sort((a, b) =>
    a.date.localeCompare(b.date),
  );
}

/** Cambio del patrimonio frente a hace ~30 días (o frente al primer dato si no hay tanto). */
export function changeSince(history, currentNet, today, days = 30) {
  const past = history.filter((entry) => entry.date < today);
  if (!past.length) return null;
  const limit = addDays(today, -days);
  const base = past.filter((entry) => entry.date <= limit).at(-1) ?? past[0];
  return { deltaCents: currentNet - (base.assets - base.debts), fromDate: base.date };
}

/** Puntos de la gráfica de evolución, incluyendo siempre el valor de hoy. */
export function netSeries(history, items, today, days = null) {
  const { net } = totals(items);
  const points = history
    .filter((entry) => entry.date < today)
    .map((entry) => ({ date: entry.date, value: entry.assets - entry.debts }));
  points.push({ date: today, value: net });
  if (days === null) return points;
  const limit = addDays(today, -days);
  return points.filter((point) => point.date >= limit);
}
