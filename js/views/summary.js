import { ASSET_CATEGORIES, DEBT_CATEGORIES, isDebt } from '../categories.js';
import { changeSince, debtFree, indicators, netSeries, staleItems, totals, upcomingPayments, STALE_DAYS } from '../calc.js';
import { compareBars, donut, lineChart } from '../charts.js';
import { addMonths, daysBetween, formatDate, formatMonthYear } from '../dates.js';
import { formatMoney, formatPercent } from '../money.js';
import { h } from '../ui.js';
import { button, card, gainText, itemRow, page, refreshButton, tile } from './common.js';

const RANGES = [
  { label: '3 meses', days: 92 },
  { label: '1 año', days: 366 },
  { label: 'Todo', days: null },
];
let range = RANGES[1];

export function renderSummary(ctx) {
  const { items, history, settings } = ctx.store.state;
  if (!items.length) return page(ctx, 'Mi patrimonio', welcome(ctx));

  const sums = totals(items);
  const info = indicators(items, settings.monthlyExpensesCents);

  return page(
    ctx,
    'Mi patrimonio',
    hero(ctx, sums, changeSince(history, sums.net, ctx.today)),
    alerts(ctx),
    button('Actualizar saldos', ctx.openQuickUpdate),
    categoryCard('Lo que tienes', ASSET_CATEGORIES, sums.byCategory, 'Total'),
    sums.debts > 0 && categoryCard('Lo que debes', DEBT_CATEGORIES, sums.byCategory, 'Deuda'),
    investmentsCard(ctx, info),
    sums.debts > 0 && balanceCard(sums, info),
    evolutionCard(ctx),
    h('h2', { class: 'section-title' }, 'Datos clave'),
    indicatorGrid(ctx, info),
    paymentsCard(ctx),
  );
}

function welcome(ctx) {
  return card(
    null,
    h('div', { class: 'welcome-art', 'aria-hidden': 'true' }),
    h('h2', null, 'Todo tu dinero en un solo sitio'),
    h('p', null, 'Apunta tus cuentas, efectivo, fondos y deudas. La app calcula tu patrimonio y dibuja las gráficas.'),
    h('p', { class: 'muted' }, 'Tus cifras se quedan en este dispositivo. Sin publicidad ni servidor propio.'),
    ctx.isInstallable &&
      h('p', { class: 'notice' }, 'En el iPhone, instálala antes de meter datos: botón Compartir → «Añadir a pantalla de inicio». Lo que apuntes en Safari no pasa a la app instalada.'),
    button('Añadir mi primera cuenta', () => ctx.addItem()),
    button('Ver con datos de ejemplo', ctx.startDemo, 'soft'),
    button('Recuperar una copia de seguridad', () => ctx.navigate('ajustes'), 'link'),
  );
}

function hero(ctx, sums, change) {
  return h(
    'section',
    { class: `hero${sums.net < 0 ? ' hero-negative' : ''}` },
    h('span', { class: 'hero-label' }, 'Patrimonio neto'),
    h('strong', { class: 'hero-value' }, formatMoney(sums.net, { decimals: 0 })),
    change &&
      h(
        'span',
        { class: 'hero-change' },
        `${change.deltaCents > 0 ? '▲' : change.deltaCents < 0 ? '▼' : '='} ${formatMoney(change.deltaCents, { decimals: 0, signed: true })} desde el ${formatDate(change.fromDate, { year: false })}`,
      ),
    sums.net < 0 && h('span', { class: 'hero-change' }, 'Ahora mismo debes más de lo que tienes'),
    h(
      'div',
      { class: 'hero-split' },
      h('div', null, h('span', null, 'Tienes'), h('strong', null, formatMoney(sums.assets, { decimals: 0 }))),
      h('div', null, h('span', null, 'Debes'), h('strong', null, formatMoney(sums.debts, { decimals: 0 }))),
    ),
  );
}

function alerts(ctx) {
  if (ctx.isDemo) return null;
  const { items, settings } = ctx.store.state;
  const stale = staleItems(items, ctx.today).length;
  const backupDue =
    !settings.lastBackupAt || daysBetween(settings.lastBackupAt, ctx.today) > STALE_DAYS;
  return [
    stale > 0 &&
      h(
        'button',
        { type: 'button', class: 'alert', onclick: ctx.openQuickUpdate },
        h('span', { 'aria-hidden': 'true' }, '⏰'),
        h('span', null, `${stale === 1 ? '1 saldo lleva' : `${stale} saldos llevan`} más de ${STALE_DAYS} días sin revisar`),
        h('span', { 'aria-hidden': 'true' }, '›'),
      ),
    backupDue &&
      h(
        'button',
        { type: 'button', class: 'alert', onclick: () => ctx.navigate('ajustes') },
        h('span', { 'aria-hidden': 'true' }, '💾'),
        h('span', null, settings.lastBackupAt ? 'Hace más de un mes de tu última copia de seguridad' : 'Todavía no tienes copia de seguridad'),
        h('span', { 'aria-hidden': 'true' }, '›'),
      ),
  ];
}

function categoryCard(title, categories, byCategory, totalLabel) {
  const segments = categories.map((category) => ({
    id: category.id,
    label: category.label,
    color: category.color,
    value: Math.max(byCategory[category.id] ?? 0, 0),
  }));
  if (!segments.some((segment) => segment.value > 0)) return null;
  return card(
    title,
    donut({ segments, title, totalLabel }),
    (byCategory.bank ?? 0) < 0 &&
      totalLabel === 'Total' &&
      h('p', { class: 'muted' }, `Las cuentas suman en negativo (${formatMoney(byCategory.bank)}) y no aparecen en el gráfico.`),
  );
}

function investmentsCard(ctx, info) {
  const positions = ctx.store.state.items
    .filter((item) => item.category === 'invest')
    .sort((a, b) => b.valueCents - a.valueCents);
  if (!positions.length) return null;
  return card(
    'Mis inversiones',
    info.investmentGain === null
      ? h('p', { class: 'muted' }, 'Pon el precio medio de compra para ver cuánto ganas o pierdes.')
      : h(
          'div',
          { class: 'pnl' },
          h('span', { class: 'muted' }, 'Ganancia o pérdida latente'),
          h('strong', null, gainText(info.investmentGain, info.investmentReturn)),
        ),
    positions.map((item) => itemRow(ctx, item)),
    refreshButton(ctx),
  );
}

function balanceCard(sums, info) {
  return card(
    'Tienes frente a debes',
    compareBars([
      { label: 'Tienes', value: sums.assets, color: 'var(--c-bank)' },
      { label: 'Debes', value: sums.debts, color: 'var(--c-mortgage)' },
    ]),
    info.debtRatio !== null &&
      h('p', { class: 'muted' }, `Tus deudas equivalen al ${formatPercent(info.debtRatio, { decimals: 0 })} de lo que tienes.`),
  );
}

function evolutionCard(ctx) {
  const { items, history } = ctx.store.state;
  const all = netSeries(history, items, ctx.today);
  if (all.length < 2) {
    return card(
      'Evolución',
      h('p', { class: 'muted' }, 'La gráfica se dibuja sola: cuando actualices tus saldos otro día, verás cómo cambia tu patrimonio.'),
    );
  }
  const inRange = netSeries(history, items, ctx.today, range.days);
  const points = inRange.length >= 2 ? inRange : all;
  return card(
    'Evolución',
    h(
      'div',
      { class: 'chips', role: 'group', 'aria-label': 'Periodo' },
      RANGES.map((option) =>
        h(
          'button',
          {
            type: 'button',
            class: 'chip',
            'aria-pressed': String(option === range),
            onclick: () => {
              range = option;
              ctx.render();
            },
          },
          option.label,
        ),
      ),
    ),
    lineChart({ points, title: 'Evolución del patrimonio neto' }),
  );
}

function indicatorGrid(ctx, info) {
  const free = debtFree(ctx.store.state.items);
  let freeValue = '—';
  let freeDetail = 'Añade las cuotas de tus deudas';
  if (free.total === 0) {
    freeValue = '🎉';
    freeDetail = 'No tienes deudas';
  } else if (free.months !== null) {
    freeValue = formatMonthYear(addMonths(ctx.today, free.months));
    freeDetail = free.missing
      ? `Sin contar ${free.missing} sin cuota válida`
      : `Estimado: ${free.months} meses`;
  }

  return h(
    'div',
    { class: 'tiles' },
    tile({
      label: 'Dinero disponible',
      value: formatMoney(info.liquidity, { decimals: 0 }),
      detail: 'Cuentas y efectivo',
    }),
    tile({
      label: 'Invertido',
      value: formatMoney(info.invested, { decimals: 0 }),
      detail:
        info.investmentGain === null
          ? 'Fondos e inversiones'
          : gainText(info.investmentGain, info.investmentReturn),
    }),
    tile({
      label: 'Cuotas al mes',
      value: formatMoney(info.monthlyPayments, { decimals: 0 }),
      detail: 'Pagos de deudas',
    }),
    tile({
      label: 'Intereses al año',
      value: info.yearlyInterest === null ? '—' : formatMoney(info.yearlyInterest, { decimals: 0 }),
      detail: info.yearlyInterest === null ? 'Añade el interés (TIN)' : 'Estimado con la deuda actual',
    }),
    info.emergencyMonths === null
      ? h(
          'button',
          { type: 'button', class: 'tile tile-action', onclick: () => ctx.navigate('ajustes') },
          h('span', { class: 'tile-label' }, 'Colchón'),
          h('strong', { class: 'tile-value' }, '—'),
          h('span', { class: 'tile-detail' }, 'Pon tu gasto mensual ›'),
        )
      : tile({
          label: 'Colchón',
          value: `${new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 }).format(info.emergencyMonths)} meses`,
          detail: 'De gastos cubiertos con tu dinero disponible',
        }),
    tile({ label: 'Libre de deudas', value: freeValue, detail: freeDetail }),
  );
}

function paymentsCard(ctx) {
  const payments = upcomingPayments(ctx.store.state.items.filter(isDebt), ctx.today);
  if (!payments.length) return null;
  return card(
    'Próximos pagos',
    h(
      'ul',
      { class: 'payments' },
      payments.map(({ item, date }) =>
        h(
          'li',
          null,
          h('span', { class: 'payment-date' }, formatDate(date, { year: false })),
          h('span', { class: 'item-name' }, item.name),
          h('strong', null, formatMoney(item.paymentCents)),
        ),
      ),
    ),
  );
}
