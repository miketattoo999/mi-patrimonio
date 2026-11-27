// Actualización diaria de los precios de las inversiones.

import { todayISO } from './dates.js';
import { fxRates, lastClose } from './quotes.js';

/** Posiciones cuyo precio se actualiza solo. */
export const isAutoPriced = (item, token) =>
  item.units !== null && Boolean(item.symbol) && Boolean(token);

/**
 * Refresca precios y cambios. Sin `force`, cada activo se consulta como mucho una vez al día
 * para no gastar las consultas gratuitas.
 */
export async function refreshPrices(store, { force = false, today = todayISO(), fetchImpl } = {}) {
  const token = store.state.settings.quotesToken;
  const due = store.state.items.filter(
    (item) =>
      item.units !== null &&
      (isAutoPriced(item, token) || item.currency !== 'EUR') &&
      (force || item.priceCheckedAt !== today),
  );
  const summary = { updated: 0, missing: [], error: null };
  if (!due.length) return summary;

  let rates = {};
  let ratesAnswered = true;
  try {
    rates = await fxRates(due.map((item) => item.currency), fetchImpl);
  } catch (error) {
    ratesAnswered = false;
    summary.error = error;
  }

  // null significa "no hay precio"; ausente, "no se ha podido preguntar".
  const quotes = new Map();
  const symbols = new Set(due.filter((item) => isAutoPriced(item, token)).map((item) => item.symbol));
  for (const symbol of symbols) {
    try {
      quotes.set(symbol, await lastClose(symbol, token, today, fetchImpl));
    } catch (error) {
      if (error.kind === 'notfound') {
        quotes.set(symbol, null);
        continue;
      }
      // Clave mala, límite o sin conexión: insistir solo gastaría consultas.
      summary.error = error;
      break;
    }
  }

  const updates = due.map((item) => {
    const quote = item.symbol ? quotes.get(item.symbol) : undefined;
    const foreign = item.currency !== 'EUR';
    const fx = foreign ? rates[item.currency] : undefined;
    const answered = !item.symbol || quotes.has(item.symbol);
    if (quote === null) summary.missing.push(item.name);
    if (quote) summary.updated += 1;
    return {
      id: item.id,
      symbol: item.symbol,
      currency: item.currency,
      price: quote?.price,
      priceDate: quote?.date,
      fx,
      // Si el BCE no publica una divisa, sigue valiendo el cambio escrito a mano
      // y no tiene sentido volver a preguntar hoy.
      checked: answered && (!foreign || ratesAnswered) ? today : undefined,
    };
  });

  store.applyQuotes(updates.filter((update) => update.price || update.fx || update.checked));
  return summary;
}
