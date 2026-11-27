// Las fechas se guardan como "AAAA-MM-DD" en hora local.

const DAY_MS = 86_400_000;

const pad = (value) => String(value).padStart(2, '0');

export function todayISO(now = new Date()) {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function toUTC(iso) {
  const [year, month, day] = iso.split('-').map(Number);
  return Date.UTC(year, month - 1, day);
}

function fromUTC(time) {
  return new Date(time).toISOString().slice(0, 10);
}

export function isISODate(value) {
  return (
    typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(toUTC(value)) &&
    fromUTC(toUTC(value)) === value
  );
}

export function daysBetween(from, to) {
  return Math.round((toUTC(to) - toUTC(from)) / DAY_MS);
}

export function addDays(iso, days) {
  return fromUTC(toUTC(iso) + days * DAY_MS);
}

function dateInMonth(year, monthIndex, day) {
  const lastDay = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  return fromUTC(Date.UTC(year, monthIndex, Math.min(day, lastDay)));
}

export function addMonths(iso, months) {
  const [year, month, day] = iso.split('-').map(Number);
  return dateInMonth(year, month - 1 + months, day);
}

/** Próxima vez (hoy incluido) que cae un cobro mensual el día indicado. */
export function nextMonthlyDate(day, today) {
  const [year, month] = today.split('-').map(Number);
  const thisMonth = dateInMonth(year, month - 1, day);
  return thisMonth >= today ? thisMonth : dateInMonth(year, month, day);
}

function format(iso, options) {
  return new Intl.DateTimeFormat('es-ES', { timeZone: 'UTC', ...options }).format(toUTC(iso));
}

export function formatDate(iso, { year = true } = {}) {
  return format(iso, { day: 'numeric', month: 'short', ...(year && { year: 'numeric' }) });
}

export function formatMonthYear(iso) {
  return format(iso, { month: 'short', year: 'numeric' });
}

export function relativeDays(iso, today) {
  const days = daysBetween(iso, today);
  if (days <= 0) return 'hoy';
  if (days === 1) return 'ayer';
  if (days < 60) return `hace ${days} días`;
  return `hace ${Math.floor(days / 30)} meses`;
}
