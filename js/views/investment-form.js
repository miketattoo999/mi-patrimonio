// Alta y edición de una inversión: buscador, participaciones, precio medio y ganancia.

import { itemGain, positionValueCents } from '../calc.js';
import { formatDate } from '../dates.js';
import { formatForInput, formatMoney, formatPrice, numberForInput, parseAmount, parseNumber } from '../money.js';
import { CURRENCIES, exchangeLabel, fxRates, lastClose, searchInstruments } from '../quotes.js';
import { amountInput, field, h, toast, trySave } from '../ui.js';
import { gainText, removeButton } from './common.js';

const MODES = [
  { id: 'units', label: 'Por participaciones' },
  { id: 'total', label: 'Solo el importe' },
];

export function investmentForm(ctx, category, item, close) {
  const token = ctx.isDemo ? '' : ctx.store.state.settings.quotesToken;
  let mode = item && item.units === null ? 'total' : 'units';
  let asset = item?.symbol ? { symbol: item.symbol, isin: item.isin, name: item.name } : null;
  // Último precio que vino del servicio (o el ya guardado), con sus fechas.
  let quoted = { price: item?.price ?? null, date: item?.priceDate ?? null, checked: item?.priceCheckedAt ?? null };
  let request = 0;
  let autoName = '';

  const text = (props) => h('input', { type: 'text', autocomplete: 'off', maxlength: 80, ...props });
  const number = (value, props) => amountInput({ value: numberForInput(value), ...props });

  // ---------- Buscador ----------
  const query = text({
    placeholder: 'Nombre, ticker o ISIN',
    enterkeyhint: 'search',
    autocapitalize: 'none',
    spellcheck: 'false',
    'aria-label': 'Buscar activo',
    onkeydown: (event) => {
      if (event.key !== 'Enter') return;
      event.preventDefault();
      search();
    },
  });
  const searchStatus = h('p', { class: 'muted', role: 'status' });
  const results = h('ul', { class: 'results' });
  const chosen = h('div', { class: 'chosen' });
  const searchBox = h(
    'div',
    { class: 'search-box' },
    h('span', { class: 'field-label' }, 'Buscar activo'),
    token
      ? [
          h('div', { class: 'search-row' }, query, h('button', { type: 'button', class: 'btn btn-soft btn-small', onclick: () => search() }, 'Buscar')),
          searchStatus,
          results,
        ]
      : h(
          'p',
          { class: 'notice' },
          ctx.isDemo
            ? 'El buscador no funciona con los datos de ejemplo.'
            : 'Para buscar activos y actualizar precios solos, pon tu clave gratuita en Ajustes. Mientras tanto puedes escribirlo a mano.',
        ),
    !token &&
      !ctx.isDemo &&
      h(
        'button',
        {
          type: 'button',
          class: 'btn btn-soft',
          onclick: () => {
            close();
            ctx.navigate('ajustes');
          },
        },
        'Ir a Ajustes',
      ),
    chosen,
  );

  function showChosen() {
    chosen.replaceChildren();
    if (!asset) return;
    chosen.append(
      h(
        'div',
        { class: 'asset' },
        h(
          'span',
          { class: 'item-main' },
          h('strong', null, asset.symbol),
          h('span', { class: 'item-sub' }, [asset.isin, 'precio diario automático'].filter(Boolean).join(' · ')),
        ),
        h(
          'button',
          {
            type: 'button',
            class: 'btn btn-link btn-small',
            onclick: () => {
              asset = null;
              request += 1;
              showChosen();
            },
          },
          'Quitar',
        ),
      ),
    );
  }

  async function search() {
    const term = query.value.trim();
    results.replaceChildren();
    if (term.length < 2) {
      searchStatus.textContent = 'Escribe al menos dos letras.';
      return;
    }
    const current = ++request;
    searchStatus.textContent = 'Buscando…';
    try {
      const found = await searchInstruments(term, token);
      if (current !== request) return;
      searchStatus.textContent = found.length
        ? 'Toca el tuyo. Fíjate en la bolsa y la divisa.'
        : 'Sin resultados. Prueba con el ISIN o escríbelo a mano.';
      results.replaceChildren(
        ...found.map((result) =>
          h(
            'li',
            null,
            h(
              'button',
              { type: 'button', class: 'result', onclick: () => choose(result) },
              h('strong', null, result.name),
              h('span', { class: 'item-sub' }, [result.code, exchangeLabel(result.exchange), result.currency, result.isin].filter(Boolean).join(' · ')),
            ),
          ),
        ),
      );
    } catch (error) {
      if (current === request) searchStatus.textContent = error.message;
    }
  }

  async function choose(result) {
    asset = result;
    results.replaceChildren();
    query.value = '';
    searchStatus.textContent = 'Consultando el precio…';
    if (!name.input.value.trim() || name.input.value === autoName) {
      autoName = result.name.slice(0, 80);
      name.input.value = autoName;
    }
    setMode('units');
    price.input.value = '';
    quoted = { price: null, date: null, checked: null };
    setCurrency(result.currency);
    showChosen();

    const current = ++request;
    try {
      const quote = await lastClose(result.symbol, token, ctx.today);
      if (current !== request) return;
      quoted = { price: quote.price, date: quote.date, checked: ctx.today };
      price.input.value = numberForInput(quote.price);
      searchStatus.textContent = `Último precio: ${formatPrice(quote.price, currency.input.value)} (${formatDate(quote.date)})${result.currencyGuessed ? '. Comprueba la divisa.' : ''}`;
    } catch (error) {
      if (current !== request) return;
      searchStatus.textContent = `${error.message} Puedes escribir el precio a mano.`;
    }
    preview();
  }

  // ---------- Campos ----------
  const units = field({ label: 'Participaciones o acciones', input: number(item?.units, { placeholder: '0' }) });
  const average = field({
    label: 'Precio medio de compra',
    hint: 'Lo que te costó de media cada una. Sirve para ver cuánto ganas o pierdes.',
    input: number(item?.avgPrice),
  });
  const price = field({ label: 'Precio actual', input: number(item?.price) });
  const currencyCodes = [...new Set([...CURRENCIES, item?.currency ?? 'EUR'])];
  const currency = field({
    label: 'Divisa del precio',
    input: h(
      'select',
      { onchange: () => setCurrency(currency.input.value) },
      currencyCodes.map((code) => h('option', { value: code }, code === 'GBX' ? 'GBX (peniques)' : code)),
    ),
  });
  currency.input.value = item?.currency ?? 'EUR';
  const rate = field({ label: 'Cambio de hoy', input: number(item?.fx === 1 ? null : item?.fx) });
  const buyRate = field({
    label: 'Cambio medio al comprar (opcional)',
    hint: 'Si lo pones, la ganancia incluye lo que ha movido la divisa.',
    input: number(item?.buyFx),
  });

  const total = field({
    label: 'Valor actual (€)',
    input: amountInput({ value: formatForInput(item && item.units === null ? item.valueCents : null) }),
  });
  const contributed = field({
    label: 'Cuánto has metido en total (€, opcional)',
    hint: 'Para ver cuánto ganas o pierdes.',
    input: amountInput({ value: formatForInput(item?.contributedCents) }),
  });

  const known = [...new Set(ctx.store.state.items.map((other) => other.entity).filter(Boolean))];
  const name = field({
    label: 'Nombre',
    input: text({ value: item?.name ?? '', placeholder: category.namePlaceholder }),
  });
  const entity = field({
    label: `${category.entityLabel} (opcional)`,
    input: text({ value: item?.entity ?? '', list: 'entities' }),
  });
  const notes = field({
    label: 'Notas (opcional)',
    hint: 'No escribas contraseñas ni números de cuenta o tarjeta.',
    input: h('textarea', { rows: 2, maxlength: 500, value: item?.notes ?? '' }),
  });

  const summary = h('div', { class: 'preview', 'aria-live': 'polite' });
  const unitFields = h('div', { class: 'stack' }, units.element, average.element, price.element, currency.element, rate.element, buyRate.element, summary);
  const totalFields = h('div', { class: 'stack' }, total.element, contributed.element);

  const modeButtons = MODES.map((option) =>
    h('button', { type: 'button', class: 'chip', onclick: () => setMode(option.id) }, option.label),
  );

  function setMode(next) {
    mode = next;
    modeButtons.forEach((element, index) => element.setAttribute('aria-pressed', String(MODES[index].id === mode)));
    unitFields.hidden = mode !== 'units';
    totalFields.hidden = mode !== 'total';
  }

  function labelFields(code) {
    const label = (target, content) => {
      target.element.querySelector('.field-label').textContent = content;
    };
    label(average, `Precio medio de compra (${code})`);
    label(price, `Precio actual (${code})`);
    label(rate, `Cambio de hoy (1 € = ? ${code})`);
    rate.element.hidden = code === 'EUR';
    buyRate.element.hidden = code === 'EUR';
  }

  let shownCurrency = currency.input.value;

  async function setCurrency(code) {
    if (![...currency.input.options].some((option) => option.value === code)) {
      currency.input.append(h('option', { value: code }, code));
    }
    currency.input.value = code;
    const changed = code !== shownCurrency;
    shownCurrency = code;
    labelFields(code);
    if (changed) {
      rate.input.value = '';
      buyRate.input.value = '';
    }
    preview();
    if (code === 'EUR' || rate.input.value) return;
    try {
      const rates = await fxRates([code]);
      if (shownCurrency !== code || rate.input.value) return;
      if (rates[code]) rate.input.value = numberForInput(Number(rates[code].toFixed(6)));
      else rate.setError('No tengo el cambio de esta divisa: escríbelo.');
    } catch {
      rate.setError('No he podido consultar el cambio: escríbelo.');
    }
    preview();
  }

  function preview() {
    const holding = {
      units: parseNumber(units.input.value),
      price: parseNumber(price.input.value),
      avgPrice: parseNumber(average.input.value),
      fx: currency.input.value === 'EUR' ? 1 : parseNumber(rate.input.value),
      buyFx: currency.input.value === 'EUR' ? null : parseNumber(buyRate.input.value),
    };
    summary.replaceChildren();
    if (!(holding.units > 0) || holding.price === null || !(holding.fx > 0)) return;
    const valueCents = positionValueCents(holding);
    const result = itemGain({ ...holding, valueCents });
    summary.append(h('span', null, 'Valor: ', h('strong', null, formatMoney(valueCents))));
    if (result) summary.append(h('span', null, 'Ganancia o pérdida: ', gainText(result.gain, result.ratio)));
  }

  // ---------- Guardar ----------
  /** Lee un campo con `parse`; marca el error y devuelve undefined si no vale. */
  function read(target, parse, { required = false, positive = false } = {}) {
    const raw = target.input.value.trim();
    target.setError();
    if (!raw) {
      if (!required) return null;
      target.setError('Falta este dato');
      return undefined;
    }
    const value = parse(raw);
    if (value === null || value < 0 || (positive && value === 0)) {
      target.setError('No entiendo la cantidad. Ejemplo: 12,5');
      return undefined;
    }
    return value;
  }

  function submit(event) {
    event.preventDefault();
    const data = {
      id: item?.id,
      category: category.id,
      name: name.input.value,
      entity: entity.input.value,
      notes: notes.input.value,
    };
    if (mode === 'total') {
      data.valueCents = read(total, parseAmount, { required: true });
      data.contributedCents = read(contributed, parseAmount);
    } else {
      const code = currency.input.value;
      data.units = read(units, parseNumber, { required: true, positive: true });
      data.avgPrice = read(average, parseNumber);
      data.price = read(price, parseNumber, { required: true });
      data.currency = code;
      data.fx = code === 'EUR' ? 1 : read(rate, parseNumber, { required: true, positive: true });
      data.buyFx = code === 'EUR' ? null : read(buyRate, parseNumber, { positive: true });
      data.symbol = asset?.symbol ?? null;
      data.isin = asset?.isin ?? '';
      // Un precio escrito a mano queda fechado hoy y el automático podrá sustituirlo.
      const fromService = data.price === quoted.price;
      data.priceDate = fromService ? quoted.date : ctx.today;
      data.priceCheckedAt = fromService ? quoted.checked : null;
    }
    if (Object.entries(data).some(([key, value]) => key !== 'id' && value === undefined)) {
      form.querySelector('[aria-invalid="true"]')?.focus();
      return;
    }
    if (trySave(() => ctx.store.saveItem(data))) {
      close();
      toast(item ? 'Cambios guardados' : 'Añadido');
      ctx.updatePrices();
    }
  }

  const form = h(
    'form',
    { novalidate: true, onsubmit: submit, oninput: () => preview() },
    searchBox,
    h('div', { class: 'chips', role: 'group', 'aria-label': 'Cómo apuntarlo' }, modeButtons),
    unitFields,
    totalFields,
    name.element,
    entity.element,
    h('datalist', { id: 'entities' }, known.map((option) => h('option', { value: option }))),
    notes.element,
    h('button', { type: 'submit', class: 'btn btn-primary' }, 'Guardar'),
    item && removeButton(ctx, item, close),
  );

  setMode(mode);
  showChosen();
  labelFields(currency.input.value);
  preview();
  return form;
}
