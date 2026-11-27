// Guarda los datos en el propio dispositivo. Nada sale a internet.

import { getCategory } from './categories.js';
import { positionValueCents, totals, upsertSnapshot } from './calc.js';
import { isISODate, todayISO } from './dates.js';
import { isSymbol, normalizeCurrency } from './quotes.js';

// El nombre de la clave no cambia nunca: ahí están los datos del usuario.
export const STORAGE_KEY = 'patrimonio:v1';
// 2: inversiones por participaciones, cotizaciones y clave de precios.
export const SCHEMA_VERSION = 2;
const READABLE_VERSIONS = [1, 2];
const MAX_NUMBER = 1_000_000_000_000;

export function emptyState() {
  return {
    version: SCHEMA_VERSION,
    items: [],
    history: [],
    settings: {
      monthlyExpensesCents: null,
      hideAmounts: false,
      lastBackupAt: null,
      quotesToken: '',
    },
  };
}

export function memoryStorage() {
  const data = new Map();
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: (key) => data.delete(key),
  };
}

function newId() {
  return (
    globalThis.crypto?.randomUUID?.() ??
    `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
  );
}

const fail = (message) => {
  throw new Error(message);
};

function text(value, max) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function cents(value, field, { optional = false, negative = false } = {}) {
  if (optional && (value === null || value === undefined)) return null;
  if (!Number.isSafeInteger(value) || (!negative && value < 0)) fail(`${field} no es válido`);
  return value;
}

function decimal(value, field, { positive = false } = {}) {
  if (value === null || value === undefined) return null;
  const valid =
    typeof value === 'number' && value <= MAX_NUMBER && (positive ? value > 0 : value >= 0);
  if (!valid) fail(`${field} no es válido`);
  return value;
}

/** Datos de una inversión apuntada por participaciones. */
function position(raw, invest) {
  const units = invest ? decimal(raw.units, 'El número de participaciones', { positive: true }) : null;
  if (units === null) {
    return {
      symbol: null, isin: '', units: null, avgPrice: null, price: null, priceDate: null,
      currency: 'EUR', fx: null, buyFx: null, priceCheckedAt: null,
    };
  }
  const currency = normalizeCurrency(raw.currency ?? 'EUR') || fail('La divisa no es válida');
  const foreign = currency !== 'EUR';
  return {
    symbol: isSymbol(raw.symbol) ? raw.symbol : null,
    isin: text(raw.isin, 12),
    units,
    avgPrice: decimal(raw.avgPrice, 'El precio medio'),
    price: decimal(raw.price, 'El precio actual') ?? fail('Falta el precio actual'),
    priceDate: isISODate(raw.priceDate) ? raw.priceDate : null,
    currency,
    fx: foreign
      ? (decimal(raw.fx, 'El cambio de divisa', { positive: true }) ?? fail('Falta el cambio de divisa'))
      : 1,
    buyFx: foreign ? decimal(raw.buyFx, 'El cambio de compra', { positive: true }) : null,
    priceCheckedAt: isISODate(raw.priceCheckedAt) ? raw.priceCheckedAt : null,
  };
}

export function normalizeItem(raw) {
  const category = getCategory(raw?.category) ?? fail('Categoría desconocida');
  const debt = category.kind === 'debt';
  const invest = category.id === 'invest';
  const holding = position(raw, invest);
  const byUnits = holding.units !== null;
  const item = {
    id: text(raw.id, 80) || newId(),
    category: category.id,
    name: text(raw.name, 80) || category.singular,
    entity: text(raw.entity, 80),
    // En las posiciones por participaciones el valor siempre se calcula.
    valueCents: cents(byUnits ? positionValueCents(holding) : raw.valueCents, 'La cantidad', {
      negative: category.id === 'bank',
    }),
    contributedCents:
      invest && !byUnits ? cents(raw.contributedCents, 'Lo aportado', { optional: true }) : null,
    ...holding,
    paymentCents: debt ? cents(raw.paymentCents, 'La cuota', { optional: true }) : null,
    initialCents: debt ? cents(raw.initialCents, 'El importe inicial', { optional: true }) : null,
    ratePct: null,
    paymentDay: null,
    notes: text(raw.notes, 500),
    updatedAt: isISODate(raw.updatedAt) ? raw.updatedAt : todayISO(),
  };
  if (debt && raw.ratePct !== null && raw.ratePct !== undefined) {
    if (typeof raw.ratePct !== 'number' || !(raw.ratePct >= 0 && raw.ratePct <= 100)) {
      fail('El interés debe estar entre 0 y 100');
    }
    item.ratePct = raw.ratePct;
  }
  if (debt && raw.paymentDay !== null && raw.paymentDay !== undefined) {
    if (!Number.isInteger(raw.paymentDay) || raw.paymentDay < 1 || raw.paymentDay > 31) {
      fail('El día de pago debe estar entre 1 y 31');
    }
    item.paymentDay = raw.paymentDay;
  }
  return item;
}

export function normalizeState(raw) {
  if (!raw || typeof raw !== 'object') fail('El archivo no contiene datos');
  // La versión 1 se lee tal cual: los campos nuevos toman su valor por defecto.
  if (!READABLE_VERSIONS.includes(raw.version)) fail('La copia es de una versión no compatible');
  if (!Array.isArray(raw.items) || !Array.isArray(raw.history)) fail('Faltan datos en la copia');

  const items = raw.items.map(normalizeItem);
  if (new Set(items.map((item) => item.id)).size !== items.length) fail('Hay elementos repetidos');

  let history = [];
  for (const entry of raw.history) {
    if (!isISODate(entry?.date)) fail('El historial tiene una fecha no válida');
    history = upsertSnapshot(history, {
      date: entry.date,
      assets: cents(entry.assets, 'El historial', { negative: true }),
      debts: cents(entry.debts, 'El historial'),
    });
  }

  const settings = raw.settings ?? {};
  return {
    version: SCHEMA_VERSION,
    items,
    history,
    settings: {
      monthlyExpensesCents: cents(settings.monthlyExpensesCents, 'El gasto mensual', {
        optional: true,
      }),
      hideAmounts: settings.hideAmounts === true,
      lastBackupAt: isISODate(settings.lastBackupAt) ? settings.lastBackupAt : null,
      quotesToken: text(settings.quotesToken, 200),
    },
  };
}

export function parseBackup(json) {
  let parsed;
  try {
    parsed = JSON.parse(json);
  } catch {
    fail('El archivo no es una copia válida');
  }
  if (parsed?.app !== 'patrimonio') fail('El archivo no es una copia de esta app');
  return normalizeState(parsed.data);
}

export function createStore(storage, { today = todayISO } = {}) {
  let loadError = false;
  let state = load();
  const listeners = new Set();

  function load() {
    const raw = storage.getItem(STORAGE_KEY);
    if (raw === null) return emptyState();
    try {
      return normalizeState(JSON.parse(raw));
    } catch {
      // Nunca pisar datos ilegibles: se apartan antes de empezar de cero.
      storage.setItem(`${STORAGE_KEY}:ilegible:${Date.now()}`, raw);
      loadError = true;
      return emptyState();
    }
  }

  // Si el guardado falla, el estado en pantalla no cambia y el error sube a la interfaz.
  function commit(next) {
    storage.setItem(STORAGE_KEY, JSON.stringify(next));
    state = next;
    listeners.forEach((listener) => listener());
  }

  function commitItems(items) {
    const { assets, debts } = totals(items);
    const history =
      items.length || state.history.length
        ? upsertSnapshot(state.history, { date: today(), assets, debts })
        : state.history;
    commit({ ...state, items, history });
  }

  return {
    get state() {
      return state;
    },
    get loadError() {
      return loadError;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    saveItem(data) {
      const item = normalizeItem({ ...data, updatedAt: today() });
      const exists = state.items.some((other) => other.id === item.id);
      commitItems(
        exists
          ? state.items.map((other) => (other.id === item.id ? item : other))
          : [...state.items, item],
      );
      return item;
    },
    deleteItem(id) {
      commitItems(state.items.filter((item) => item.id !== id));
    },
    /**
     * Actualización rápida: todo lo incluido queda marcado como revisado hoy.
     * Cada cambio trae `valueCents` o, en posiciones por participaciones, `price`.
     */
    updateValues(changes) {
      const byId = new Map(changes.map((change) => [change.id, change]));
      commitItems(
        state.items.map((item) => {
          const change = byId.get(item.id);
          if (!change) return item;
          const next = { ...item, updatedAt: today() };
          if (item.units === null) next.valueCents = change.valueCents;
          else if (change.price !== item.price) {
            next.price = change.price;
            next.priceDate = today();
          }
          return normalizeItem(next);
        }),
      );
    },
    /** Aplica precios recién consultados, salvo que el activo haya cambiado entretanto. */
    applyQuotes(updates) {
      const byId = new Map(updates.map((update) => [update.id, update]));
      let touched = false;
      const items = state.items.map((item) => {
        const update = byId.get(item.id);
        const stale =
          !update || item.units === null || item.symbol !== update.symbol || item.currency !== update.currency;
        if (stale) return item;
        touched = true;
        return normalizeItem({
          ...item,
          price: update.price ?? item.price,
          priceDate: update.priceDate ?? item.priceDate,
          fx: update.fx ?? item.fx,
          priceCheckedAt: update.checked ?? item.priceCheckedAt,
          updatedAt: update.price ? today() : item.updatedAt,
        });
      });
      if (touched) commitItems(items);
    },
    setSetting(key, value) {
      commit(normalizeState({ ...state, settings: { ...state.settings, [key]: value } }));
    },
    resetHistory() {
      const { assets, debts } = totals(state.items);
      commit({
        ...state,
        history: state.items.length ? [{ date: today(), assets, debts }] : [],
      });
    },
    replace(next) {
      const incoming = normalizeState(next);
      // Las copias no llevan la clave: se conserva la de este dispositivo.
      incoming.settings.quotesToken ||= state.settings.quotesToken;
      commit(incoming);
    },
    clear() {
      commit(emptyState());
    },
    exportBackup() {
      // La clave de precios es secreta y el archivo de copia no va cifrado.
      const data = { ...state, settings: { ...state.settings, quotesToken: '' } };
      return JSON.stringify({ app: 'patrimonio', exportedAt: today(), data }, null, 2);
    },
  };
}
