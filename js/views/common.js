// Piezas que comparten las pantallas.

import { itemGain } from '../calc.js';
import { getCategory } from '../categories.js';
import { formatDate, relativeDays } from '../dates.js';
import { formatMoney, formatPercent, formatPrice, formatUnits } from '../money.js';
import { isAutoPriced } from '../prices.js';
import { confirmDialog, h, svg, toast, trySave } from '../ui.js';

export function eyeButton(ctx) {
  const hidden = ctx.store.state.settings.hideAmounts;
  return h(
    'button',
    {
      type: 'button',
      class: 'icon-btn',
      'aria-label': hidden ? 'Mostrar cantidades' : 'Ocultar cantidades',
      'aria-pressed': String(hidden),
      onclick: () => trySave(() => ctx.store.setSetting('hideAmounts', !hidden)),
    },
    svg(
      'svg',
      { viewBox: '0 0 24 24', class: 'icon' },
      svg('path', { d: 'M2 12s3.600-6.500 10-6.500S22 12 22 12s-3.600 6.500-10 6.500S2 12 2 12Z' }),
      svg('circle', { cx: 12, cy: 12, r: 3 }),
      hidden && svg('path', { d: 'M4 4l16 16' }),
    ),
  );
}

export function page(ctx, title, ...children) {
  return h(
    'div',
    { class: 'page' },
    h('header', { class: 'page-header' }, h('h1', null, title), eyeButton(ctx)),
    children,
  );
}

export const card = (title, ...children) =>
  h('section', { class: 'card' }, title && h('h2', null, title), children);

export const button = (label, onclick, variant = 'primary') =>
  h('button', { type: 'button', class: `btn btn-${variant}`, onclick }, label);

export function tile({ label, value, detail, tone }) {
  return h(
    'div',
    { class: `tile${tone ? ` tile-${tone}` : ''}` },
    h('span', { class: 'tile-label' }, label),
    h('strong', { class: 'tile-value' }, value),
    detail && h('span', { class: 'tile-detail' }, detail),
  );
}

/** Botón para pedir precios nuevos; solo aparece si hay activos con precio automático. */
export function refreshButton(ctx) {
  const { items, settings } = ctx.store.state;
  const auto = !ctx.isDemo && items.some((item) => isAutoPriced(item, settings.quotesToken));
  if (!auto) return null;
  return h(
    'button',
    {
      type: 'button',
      class: 'btn btn-soft',
      disabled: ctx.pricesRunning,
      onclick: () => ctx.updatePrices({ force: true, notify: true }),
    },
    ctx.pricesRunning ? 'Actualizando precios…' : 'Actualizar precios',
  );
}

/** Texto de ganancia o pérdida con flecha, para no depender solo del color. */
export function gainText(gainCents, ratio) {
  const arrow = gainCents > 0 ? '▲ ' : gainCents < 0 ? '▼ ' : '';
  const percent = ratio === null ? '' : ` (${formatPercent(ratio, { signed: true })})`;
  return h(
    'span',
    { class: gainCents < 0 ? 'negative' : 'positive' },
    `${arrow}${formatMoney(gainCents, { signed: true })}${percent}`,
  );
}

export function removeButton(ctx, item, close) {
  async function remove() {
    const accepted = await confirmDialog({
      title: 'Eliminar',
      message: `¿Eliminar «${item.name}»? No se puede deshacer.`,
      confirmLabel: 'Eliminar',
      danger: true,
    });
    if (accepted && trySave(() => ctx.store.deleteItem(item.id))) {
      close();
      toast('Eliminado');
    }
  }
  return h('button', { type: 'button', class: 'btn btn-link negative', onclick: remove }, 'Eliminar');
}

export function itemRow(ctx, item) {
  const category = getCategory(item.category);
  const byUnits = item.units !== null;
  const when =
    byUnits && item.priceDate
      ? `precio del ${formatDate(item.priceDate, { year: false })}`
      : relativeDays(item.updatedAt, ctx.today);
  const result = item.category === 'invest' ? itemGain(item) : null;
  return h(
    'button',
    { type: 'button', class: 'item-row', onclick: () => ctx.editItem(item) },
    h('span', { class: 'badge', vars: { '--dot': category.color }, 'aria-hidden': 'true' }, category.icon),
    h(
      'span',
      { class: 'item-main' },
      h('span', { class: 'item-name' }, item.name),
      byUnits &&
        h('span', { class: 'item-sub' }, `${formatUnits(item.units)} × ${formatPrice(item.price, item.currency)}`),
      h('span', { class: 'item-sub' }, [item.entity, when].filter(Boolean).join(' · ')),
    ),
    h(
      'span',
      { class: 'item-side' },
      h('span', { class: `item-value${item.valueCents < 0 ? ' negative' : ''}` }, formatMoney(item.valueCents)),
      result && h('span', { class: 'item-sub' }, gainText(result.gain, result.ratio)),
    ),
  );
}
