// Alta, edición y actualización rápida de saldos.

import { ASSET_CATEGORIES, CATEGORIES, DEBT_CATEGORIES, getCategory } from '../categories.js';
import { formatForInput, parseAmount } from '../money.js';
import { amountInput, confirmDialog, field, h, openSheet, toast, trySave } from '../ui.js';

export function openAddItem(ctx, kind) {
  const sheet = openSheet({
    title: '¿Qué quieres añadir?',
    // Un toque fuera no debe tirar lo que ya se ha escrito.
    dismissable: false,
    body: categoryPicker(kind, (category) => {
      sheet.update(category.singular, itemForm(ctx, category, null, () => sheet.close()));
      sheet.overlay.querySelector('input')?.focus();
    }),
  });
}

export function openEditItem(ctx, item) {
  const category = getCategory(item.category);
  const sheet = openSheet({
    title: category.singular,
    dismissable: false,
    body: itemForm(ctx, category, item, () => sheet.close()),
  });
}

function categoryPicker(kind, onPick) {
  const group = (title, categories) =>
    h(
      'div',
      null,
      h('h3', null, title),
      h(
        'div',
        { class: 'picker' },
        categories.map((category) =>
          h(
            'button',
            { type: 'button', class: 'picker-option', vars: { '--dot': category.color }, onclick: () => onPick(category) },
            h('span', { class: 'badge', 'aria-hidden': 'true' }, category.icon),
            h('span', null, category.singular),
          ),
        ),
      ),
    );
  return h(
    'div',
    null,
    kind !== 'debt' && group('Lo que tengo', ASSET_CATEGORIES),
    kind !== 'asset' && group('Lo que debo', DEBT_CATEGORIES),
  );
}

function itemForm(ctx, category, item, close) {
  const debt = category.kind === 'debt';
  const known = [...new Set(ctx.store.state.items.map((other) => other.entity).filter(Boolean))];

  const text = (props) => h('input', { type: 'text', autocomplete: 'off', maxlength: 80, ...props });
  const money = (cents) => amountInput({ value: formatForInput(cents) });

  const value = field({
    label: debt ? 'Cuánto te queda por pagar (€)' : `${category.valueLabel} (€)`,
    input: money(item ? Math.abs(item.valueCents) : null),
  });
  const name = field({
    label: 'Nombre',
    input: text({ value: item?.name ?? '', placeholder: category.namePlaceholder }),
  });
  const entity = field({
    label: `${category.entityLabel} (opcional)`,
    input: text({ value: item?.entity ?? '', list: 'entities' }),
  });

  const negative =
    category.id === 'bank' &&
    h('input', { type: 'checkbox', checked: (item?.valueCents ?? 0) < 0 });

  const contributed =
    category.id === 'invest' &&
    field({
      label: 'Cuánto has metido en total (opcional)',
      hint: 'Para ver cuánto ganas o pierdes.',
      input: money(item?.contributedCents),
    });

  const payment = debt && field({ label: 'Cuota mensual (€, opcional)', input: money(item?.paymentCents) });
  const rate =
    debt &&
    field({
      label: 'Interés anual TIN (%, opcional)',
      hint: 'Lo pone el contrato o el extracto.',
      input: amountInput({
        placeholder: '6,5',
        value: item?.ratePct != null ? String(item.ratePct).replace('.', ',') : '',
      }),
    });
  const day =
    debt &&
    field({
      label: 'Día del mes en que se paga (opcional)',
      input: h('input', { type: 'text', inputmode: 'numeric', maxlength: 2, placeholder: '5', value: item?.paymentDay ?? '' }),
    });
  const initial =
    debt &&
    field({
      label: 'Importe inicial (€, opcional)',
      hint: 'Para ver cuánto llevas pagado.',
      input: money(item?.initialCents),
    });

  const notes = field({
    label: 'Notas (opcional)',
    hint: 'No escribas contraseñas ni números de cuenta o tarjeta.',
    input: h('textarea', { rows: 2, maxlength: 500, value: item?.notes ?? '' }),
  });

  /** Lee un importe; marca el error en su campo y devuelve undefined si no vale. */
  function read(target, { required = false, max = Infinity } = {}) {
    const raw = target.input.value.trim();
    target.setError();
    if (!raw) {
      if (!required) return null;
      target.setError('Falta la cantidad');
      return undefined;
    }
    const parsed = parseAmount(raw);
    if (parsed === null || parsed < 0 || parsed > max) {
      target.setError(max === Infinity ? 'No entiendo la cantidad. Ejemplo: 1250,50' : 'Debe estar entre 0 y 100');
      return undefined;
    }
    return parsed;
  }

  function readDay() {
    const raw = day.input.value.trim();
    day.setError();
    if (!raw) return null;
    const number = Number(raw);
    if (!/^\d{1,2}$/.test(raw) || number < 1 || number > 31) {
      day.setError('Un número del 1 al 31');
      return undefined;
    }
    return number;
  }

  function submit(event) {
    event.preventDefault();
    // Un signo menos escrito a mano equivale a marcar la casilla de números rojos.
    if (negative && /^\s*[-−]/.test(value.input.value)) {
      negative.checked = true;
      value.input.value = value.input.value.replace(/^\s*[-−]/, '');
    }
    const amount = read(value, { required: true });
    const data = {
      id: item?.id,
      category: category.id,
      name: name.input.value,
      entity: entity.input.value,
      notes: notes.input.value,
      valueCents: negative && negative.checked && amount ? -amount : amount,
    };
    if (contributed) data.contributedCents = read(contributed);
    if (debt) {
      data.paymentCents = read(payment);
      data.initialCents = read(initial);
      const percent = read(rate, { max: 10_000 });
      data.ratePct = typeof percent === 'number' ? percent / 100 : percent;
      data.paymentDay = readDay();
    }
    // undefined marca un campo con error (el id falta a propósito al crear).
    if (Object.entries(data).some(([key, entry]) => key !== 'id' && entry === undefined)) {
      form.querySelector('[aria-invalid="true"]')?.focus();
      return;
    }
    if (trySave(() => ctx.store.saveItem(data))) {
      close();
      toast(item ? 'Cambios guardados' : 'Añadido');
    }
  }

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

  const form = h(
    'form',
    { novalidate: true, onsubmit: submit },
    value.element,
    negative && h('label', { class: 'check' }, negative, 'Está en números rojos (saldo negativo)'),
    name.element,
    entity.element,
    h('datalist', { id: 'entities' }, known.map((option) => h('option', { value: option }))),
    contributed && contributed.element,
    debt && [payment.element, rate.element, day.element, initial.element],
    notes.element,
    h('button', { type: 'submit', class: 'btn btn-primary' }, 'Guardar'),
    item && h('button', { type: 'button', class: 'btn btn-link negative', onclick: remove }, 'Eliminar'),
  );
  return form;
}

export function openQuickUpdate(ctx) {
  const { items } = ctx.store.state;
  const rows = CATEGORIES.flatMap((category) =>
    items
      .filter((item) => item.category === category.id)
      .map((item) => ({
        item,
        category,
        control: field({
          label: [`${category.icon} ${item.name}`, item.entity].filter(Boolean).join(' · '),
          input: amountInput({ value: formatForInput(item.valueCents), enterkeyhint: 'next' }),
        }),
      })),
  );

  function submit(event) {
    event.preventDefault();
    const changes = [];
    let firstError = null;
    for (const { item, category, control } of rows) {
      const parsed = parseAmount(control.input.value.trim());
      const valid = parsed !== null && (parsed >= 0 || category.id === 'bank');
      control.setError(valid ? '' : 'Cantidad no válida');
      if (valid) changes.push({ id: item.id, valueCents: parsed });
      else firstError ??= control.input;
    }
    if (firstError) {
      firstError.focus();
      return;
    }
    if (trySave(() => ctx.store.updateValues(changes))) {
      sheet.close();
      toast('Saldos actualizados');
    }
  }

  const section = (title, kind) => {
    const matching = rows.filter((row) => row.category.kind === kind);
    return matching.length > 0 && [h('h3', null, title), matching.map((row) => row.control.element)];
  };

  const sheet = openSheet({
    title: 'Actualizar saldos',
    dismissable: false,
    body: h(
      'form',
      { novalidate: true, onsubmit: submit },
      h('p', { class: 'muted' }, 'Cambia solo lo que haya variado. Al guardar, todo queda como revisado hoy.'),
      section('Lo que tengo', 'asset'),
      section('Lo que debo (pendiente)', 'debt'),
      h('div', { class: 'sticky-actions' }, h('button', { type: 'submit', class: 'btn btn-primary' }, 'Guardar')),
    ),
  });
}
