import { ASSET_CATEGORIES } from '../categories.js';
import { totals } from '../calc.js';
import { formatMoney } from '../money.js';
import { h } from '../ui.js';
import { button, card, itemRow, page, refreshButton } from './common.js';

export function renderAssets(ctx) {
  const { items } = ctx.store.state;
  const sums = totals(items);
  const groups = ASSET_CATEGORIES.map((category) => ({
    category,
    items: items
      .filter((item) => item.category === category.id)
      .sort((a, b) => b.valueCents - a.valueCents),
  })).filter((group) => group.items.length);

  if (!groups.length) {
    return page(
      ctx,
      'Mi dinero',
      card(
        null,
        h('p', null, 'Aún no has apuntado nada de lo que tienes: cuentas, efectivo, fondos, bienes…'),
        button('Añadir', () => ctx.addItem('asset')),
      ),
    );
  }

  return page(
    ctx,
    'Mi dinero',
    h('p', { class: 'page-total' }, 'Total ', h('strong', null, formatMoney(sums.assets))),
    h(
      'div',
      { class: 'button-row' },
      button('Actualizar saldos', ctx.openQuickUpdate),
      button('Añadir', () => ctx.addItem('asset'), 'soft'),
    ),
    refreshButton(ctx),
    groups.map((group) =>
      h(
        'section',
        { class: 'card' },
        h(
          'div',
          { class: 'group-header' },
          h('h2', null, group.category.label),
          h('strong', null, formatMoney(sums.byCategory[group.category.id])),
        ),
        group.items.map((item) => itemRow(ctx, item)),
      ),
    ),
  );
}
