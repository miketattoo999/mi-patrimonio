// Piezas que comparten las pantallas.

import { getCategory } from '../categories.js';
import { relativeDays } from '../dates.js';
import { formatMoney, formatPercent } from '../money.js';
import { h, svg, trySave } from '../ui.js';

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

export function itemRow(ctx, item) {
  const category = getCategory(item.category);
  const when = relativeDays(item.updatedAt, ctx.today);
  const gain = item.contributedCents > 0 ? item.valueCents - item.contributedCents : null;
  return h(
    'button',
    { type: 'button', class: 'item-row', onclick: () => ctx.editItem(item) },
    h('span', { class: 'badge', vars: { '--dot': category.color }, 'aria-hidden': 'true' }, category.icon),
    h(
      'span',
      { class: 'item-main' },
      h('span', { class: 'item-name' }, item.name),
      h('span', { class: 'item-sub' }, [item.entity, when].filter(Boolean).join(' · ')),
    ),
    h(
      'span',
      { class: 'item-side' },
      h('span', { class: `item-value${item.valueCents < 0 ? ' negative' : ''}` }, formatMoney(item.valueCents)),
      gain !== null && h('span', { class: 'item-sub' }, gainText(gain, gain / item.contributedCents)),
    ),
  );
}
