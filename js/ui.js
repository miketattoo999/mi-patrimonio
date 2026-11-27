// Utilidades de interfaz. El texto del usuario entra siempre como texto, nunca como HTML.

const SVG_NS = 'http://www.w3.org/2000/svg';

function build(element, props, children) {
  for (const [key, value] of Object.entries(props ?? {})) {
    if (value === null || value === undefined || value === false) continue;
    if (key === 'vars') {
      for (const [name, v] of Object.entries(value)) element.style.setProperty(name, v);
    } else if (key.startsWith('on')) {
      element.addEventListener(key.slice(2).toLowerCase(), value);
    } else if (key === 'value' || key === 'checked') {
      element[key] = value;
    } else {
      element.setAttribute(key, value === true ? '' : value);
    }
  }
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false) continue;
    element.append(child);
  }
  return element;
}

export const h = (tag, props, ...children) =>
  build(document.createElement(tag), props, children);

export const svg = (tag, props, ...children) =>
  build(document.createElementNS(SVG_NS, tag), props, children);

const stack = [];

function syncModalState() {
  document.body.classList.toggle('locked', stack.length > 0);
  const app = document.getElementById('app');
  app.inert = stack.length > 0;
  stack.forEach((layer, index) => {
    layer.overlay.inert = index !== stack.length - 1;
  });
}

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') stack.at(-1)?.close();
});

/** Panel que sube desde abajo, como en iOS. */
export function openSheet({ title, body, dismissable = true, onClose, variant = 'sheet' }) {
  const previousFocus = document.activeElement;
  const heading = h('h2', null, title);
  const content = h('div', { class: 'sheet-body' }, body);
  const closeButton = h(
    'button',
    { class: 'icon-btn', type: 'button', 'aria-label': 'Cerrar', onclick: () => layer.close() },
    '✕',
  );
  const panel = h(
    'div',
    { class: variant, role: 'dialog', 'aria-modal': 'true', 'aria-label': title, tabindex: '-1' },
    h('div', { class: 'sheet-header' }, heading, closeButton),
    content,
  );
  const overlay = h(
    'div',
    {
      class: `overlay overlay-${variant}`,
      onclick: (event) => {
        if (dismissable && event.target === overlay) layer.close();
      },
    },
    panel,
  );

  const layer = {
    overlay,
    close() {
      const index = stack.indexOf(layer);
      if (index === -1) return;
      stack.splice(index, 1);
      overlay.remove();
      syncModalState();
      previousFocus?.focus?.({ preventScroll: true });
      onClose?.();
    },
    update(newTitle, newBody) {
      heading.textContent = newTitle;
      panel.setAttribute('aria-label', newTitle);
      content.replaceChildren(newBody);
      content.scrollTop = 0;
    },
  };

  stack.push(layer);
  document.body.append(overlay);
  syncModalState();
  panel.focus({ preventScroll: true });
  return layer;
}

export function confirmDialog({ title, message, confirmLabel = 'Aceptar', danger = false }) {
  return new Promise((resolve) => {
    let answer = false;
    const body = h(
      'div',
      null,
      h('p', { class: 'dialog-text' }, message),
      h(
        'div',
        { class: 'button-row' },
        h('button', { type: 'button', class: 'btn btn-soft', onclick: () => dialog.close() }, 'Cancelar'),
        h(
          'button',
          {
            type: 'button',
            class: `btn ${danger ? 'btn-danger' : 'btn-primary'}`,
            onclick: () => {
              answer = true;
              dialog.close();
            },
          },
          confirmLabel,
        ),
      ),
    );
    const dialog = openSheet({ title, body, variant: 'dialog', onClose: () => resolve(answer) });
  });
}

let toastTimer;

export function toast(message) {
  const region = document.getElementById('toast');
  region.textContent = message;
  region.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => region.classList.remove('visible'), 3000);
}

/** Ejecuta una acción de guardado y avisa si el dispositivo no deja escribir. */
export function trySave(action) {
  try {
    action();
    return true;
  } catch (error) {
    console.error(error);
    toast('No se ha podido guardar. Revisa el espacio libre o el modo privado de Safari.');
    return false;
  }
}

export function field({ label, hint, input }) {
  const error = h('span', { class: 'field-error', role: 'alert' });
  const element = h(
    'label',
    { class: 'field' },
    h('span', { class: 'field-label' }, label),
    input,
    hint && h('span', { class: 'field-hint' }, hint),
    error,
  );
  return {
    element,
    input,
    setError(message) {
      error.textContent = message ?? '';
      input.setAttribute('aria-invalid', message ? 'true' : 'false');
    },
  };
}

export const amountInput = (props = {}) =>
  h('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off', placeholder: '0,00', ...props });
