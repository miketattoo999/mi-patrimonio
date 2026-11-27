// Todo el dinero se guarda en céntimos (enteros) para no arrastrar errores.

const MAX_CENTS = 100_000_000_000_000;

let masked = false;

/** Modo privado: oculta todas las cantidades en pantalla. */
export function setMasked(value) {
  masked = Boolean(value);
}

/** Convierte "1.234,56", "1234.5" o "-20 €" en céntimos. Devuelve null si no se entiende. */
export function parseAmount(input) {
  if (typeof input !== 'string') return null;
  let text = input.replace(/[\s€']/g, '').replace(/−/g, '-');
  let sign = 1;
  if (text.startsWith('-') || text.startsWith('+')) {
    if (text.startsWith('-')) sign = -1;
    text = text.slice(1);
  }
  if (!/^[\d.,]+$/.test(text) || !/\d/.test(text)) return null;

  const parts = splitNumber(text);
  if (!parts) return null;

  const [whole, decimals] = parts;
  const cents = Number(whole || '0') * 100 + Number(decimals.padEnd(2, '0'));
  if (!Number.isSafeInteger(cents) || cents > MAX_CENTS) return null;
  return cents === 0 ? 0 : sign * cents;
}

/**
 * Participaciones, precios y cambios: hasta 8 decimales y nunca negativos.
 * "12,345" son doce con 345 milésimas; "1.234" sigue siendo mil doscientos treinta y cuatro.
 */
export function parseNumber(input) {
  if (typeof input !== 'string') return null;
  const text = input.replace(/[\s€$£']/g, '');
  if (!/^[\d.,]+$/.test(text) || !/\d/.test(text)) return null;

  const lastComma = text.lastIndexOf(',');
  const lastDot = text.lastIndexOf('.');
  let whole = text;
  let decimals = '';
  if (lastComma !== -1 || lastDot !== -1) {
    const mark = lastComma > lastDot ? ',' : '.';
    const other = mark === ',' ? '.' : ',';
    const pieces = text.split(mark);
    const mixed = text.includes(other);
    const onlyGroups = !mixed && (pieces.length > 2 || (mark === '.' && isGrouped(text, '.')));
    if (onlyGroups) {
      if (!isGrouped(text, mark)) return null;
      whole = pieces.join('');
    } else {
      if (pieces.length !== 2) return null;
      [whole, decimals] = pieces;
      if (mixed) {
        if (!isGrouped(whole, other)) return null;
        whole = whole.split(other).join('');
      }
    }
  }
  if (!/^\d*$/.test(decimals) || decimals.length > 8) return null;
  const value = Number(`${whole || '0'}.${decimals || '0'}`);
  return value <= 1_000_000_000_000 ? value : null;
}

/** Número para rellenar un campo editable: "12,3456". */
export function numberForInput(value) {
  if (value === null || value === undefined) return '';
  return value.toFixed(8).replace(/\.?0+$/, '').replace('.', ',');
}

export function formatUnits(value) {
  if (masked) return '••';
  return new Intl.NumberFormat('es-ES', { maximumFractionDigits: 8, useGrouping: 'always' }).format(value);
}

/** Precio de una participación: es público, no se oculta en modo privado. */
export function formatPrice(value, currency = 'EUR') {
  const options = { minimumFractionDigits: 2, maximumFractionDigits: value < 1 ? 6 : 4, useGrouping: 'always' };
  const number = new Intl.NumberFormat('es-ES', options).format(value);
  if (currency === 'GBX') return `${number} peniques`;
  const symbol = { EUR: '€', USD: '$', GBP: '£' }[currency] ?? currency;
  return `${number} ${symbol}`;
}

function splitNumber(text) {
  const lastComma = text.lastIndexOf(',');
  const lastDot = text.lastIndexOf('.');
  if (lastComma === -1 && lastDot === -1) return [text, ''];

  if (lastComma !== -1 && lastDot !== -1) {
    const decimalMark = lastComma > lastDot ? ',' : '.';
    const groupMark = decimalMark === ',' ? '.' : ',';
    const pieces = text.split(decimalMark);
    if (pieces.length !== 2) return null;
    const [whole, decimals] = pieces;
    if (!isGrouped(whole, groupMark) || decimals.length > 2 || decimals.includes(groupMark)) {
      return null;
    }
    return [whole.split(groupMark).join(''), decimals];
  }

  const mark = lastComma !== -1 ? ',' : '.';
  const pieces = text.split(mark);
  if (pieces.length > 2) return isGrouped(text, mark) ? [pieces.join(''), ''] : null;

  const [whole, decimals] = pieces;
  // En España "1.234" son mil doscientos treinta y cuatro.
  if (mark === '.' && decimals.length === 3 && isGrouped(text, '.')) return [whole + decimals, ''];
  if (decimals.length > 2) return null;
  return [whole, decimals];
}

function isGrouped(text, mark) {
  const [first, ...rest] = text.split(mark);
  return /^[1-9]\d{0,2}$/.test(first) && rest.every((group) => /^\d{3}$/.test(group));
}

export function formatMoney(cents, { decimals = 2, signed = false } = {}) {
  if (masked) return '•••• €';
  return new Intl.NumberFormat('es-ES', {
    style: 'currency',
    currency: 'EUR',
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
    useGrouping: 'always',
    signDisplay: signed ? 'exceptZero' : 'negative',
  }).format(cents / 100);
}

/** Versión corta para los ejes de las gráficas: "12,5 k€". */
export function formatCompact(cents) {
  if (masked) return '••';
  const euros = cents / 100;
  const size = Math.abs(euros);
  const number = (value) =>
    new Intl.NumberFormat('es-ES', {
      maximumFractionDigits: 1,
      useGrouping: 'always',
      signDisplay: 'negative',
    }).format(value);
  if (size >= 1_000_000) return `${number(euros / 1_000_000)} M€`;
  if (size >= 10_000) return `${number(euros / 1000)} k€`;
  return `${number(Math.round(euros))} €`;
}

/** Texto para rellenar un campo editable: "1234,50". */
export function formatForInput(cents) {
  if (cents === null || cents === undefined) return '';
  const size = Math.abs(cents);
  const whole = Math.trunc(size / 100);
  const decimals = size % 100;
  const sign = cents < 0 ? '-' : '';
  return decimals ? `${sign}${whole},${String(decimals).padStart(2, '0')}` : `${sign}${whole}`;
}

export function formatPercent(ratio, { decimals = 1, signed = false } = {}) {
  return new Intl.NumberFormat('es-ES', {
    style: 'percent',
    maximumFractionDigits: decimals,
    signDisplay: signed ? 'exceptZero' : 'negative',
  }).format(ratio);
}
