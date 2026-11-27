import { getCategory, isDebt } from '../categories.js';
import { indicators, payoff, totals } from '../calc.js';
import { progress } from '../charts.js';
import { addMonths, formatMonthYear, relativeDays } from '../dates.js';
import { formatMoney, formatPercent } from '../money.js';
import { h } from '../ui.js';
import { button, card, page, tile } from './common.js';

export function renderDebts(ctx) {
  const { items, settings } = ctx.store.state;
  const debts = items.filter(isDebt).sort((a, b) => b.valueCents - a.valueCents);

  if (!debts.length) {
    return page(
      ctx,
      'Mis deudas',
      card(
        null,
        h('p', null, 'No tienes deudas apuntadas: préstamos, hipoteca, tarjetas…'),
        button('Añadir deuda', () => ctx.addItem('debt')),
      ),
    );
  }

  const info = indicators(items, settings.monthlyExpensesCents);
  return page(
    ctx,
    'Mis deudas',
    h('p', { class: 'page-total' }, 'Pendiente ', h('strong', null, formatMoney(totals(items).debts))),
    h(
      'div',
      { class: 'tiles' },
      tile({ label: 'Cuotas al mes', value: formatMoney(info.monthlyPayments, { decimals: 0 }) }),
      tile({
        label: 'Intereses al año',
        value: info.yearlyInterest === null ? '—' : formatMoney(info.yearlyInterest, { decimals: 0 }),
      }),
    ),
    button('Añadir deuda', () => ctx.addItem('debt'), 'soft'),
    debts.map((item) => debtCard(ctx, item, info.highestRate?.id === item.id && debts.length > 1)),
    h('p', { class: 'footnote' }, 'Las fechas e intereses son estimaciones suponiendo cuota e interés fijos. Manda siempre lo que diga tu banco.'),
  );
}

function debtCard(ctx, item, isHighest) {
  const category = getCategory(item.category);
  const paid =
    item.initialCents > 0 ? 1 - Math.min(item.valueCents / item.initialCents, 1) : null;
  const result = payoff(item);

  const facts = [
    item.paymentCents > 0 && ['Cuota', `${formatMoney(item.paymentCents)} al mes`],
    item.ratePct !== null && ['Interés (TIN)', formatPercent(item.ratePct / 100, { decimals: 2 })],
    item.paymentDay && ['Se paga', `el día ${item.paymentDay}`],
  ].filter(Boolean);

  let forecast;
  if (item.valueCents === 0) forecast = h('p', { class: 'positive' }, '✓ Pagada');
  else if (!result) forecast = h('p', { class: 'muted' }, 'Añade la cuota para saber cuándo terminas.');
  else if (result.never) {
    forecast = h('p', { class: 'warning' }, '⚠ Con esta cuota la deuda no se llega a pagar. Revisa los datos.');
  } else {
    forecast = h(
      'p',
      { class: 'muted' },
      `Terminas hacia ${formatMonthYear(addMonths(ctx.today, result.months))} (${result.months} ${result.months === 1 ? 'mes' : 'meses'})`,
      result.interestCents > 0 && ` · intereses que quedan: ${formatMoney(result.interestCents, { decimals: 0 })}`,
    );
  }

  return h(
    'section',
    { class: 'card debt' },
    h(
      'button',
      { type: 'button', class: 'item-row', onclick: () => ctx.editItem(item) },
      h('span', { class: 'badge', vars: { '--dot': category.color }, 'aria-hidden': 'true' }, category.icon),
      h(
        'span',
        { class: 'item-main' },
        h('span', { class: 'item-name' }, item.name),
        h('span', { class: 'item-sub' }, [item.entity, relativeDays(item.updatedAt, ctx.today)].filter(Boolean).join(' · ')),
      ),
      h('span', { class: 'item-side' }, h('span', { class: 'item-value' }, formatMoney(item.valueCents))),
    ),
    isHighest && h('span', { class: 'tag' }, 'Tu interés más alto'),
    paid !== null && [
      progress(paid, category.color, `Pagado ${formatPercent(paid, { decimals: 0 })}`),
      h('p', { class: 'muted' }, `Pagado ${formatPercent(paid, { decimals: 0 })} de ${formatMoney(item.initialCents, { decimals: 0 })}`),
    ],
    facts.length > 0 &&
      h('dl', { class: 'facts' }, facts.map(([term, value]) => h('div', null, h('dt', null, term), h('dd', null, value)))),
    forecast,
  );
}
