import { todayISO } from './dates.js';
import { demoState } from './demo.js';
import { setMasked } from './money.js';
import { refreshPrices } from './prices.js';
import { createStore, memoryStorage, STORAGE_KEY } from './store.js';
import { h, svg, toast } from './ui.js';
import { renderAssets } from './views/assets.js';
import { renderDebts } from './views/debts.js';
import { openAddItem, openEditItem, openQuickUpdate } from './views/forms.js';
import { renderSettings } from './views/settings.js';
import { renderSummary } from './views/summary.js';

const TABS = [
  { id: 'resumen', label: 'Resumen', render: renderSummary, icon: ['M12 3a9 9 0 1 0 9 9h-9Z', 'M15.500 2.800a9 9 0 0 1 5.700 5.700h-5.700Z'] },
  { id: 'dinero', label: 'Dinero', render: renderAssets, icon: ['M3 7.500A2.500 2.500 0 0 1 5.500 5H18v3', 'M3 7.500V17a2 2 0 0 0 2 2h15V8H5.500A2.500 2.500 0 0 1 3 7.500Z', 'M16 13.500h.5'] },
  { id: 'deudas', label: 'Deudas', render: renderDebts, icon: ['M3 9l9-5 9 5Z', 'M5 12v6M10 12v6M14 12v6M19 12v6M3 21h18'] },
  { id: 'ajustes', label: 'Ajustes', render: renderSettings, icon: ['M4 7h9M17 7h3M4 17h3M11 17h9', 'M15 5v4M9 15v4'] },
];

function deviceStorage() {
  try {
    const storage = window.localStorage;
    storage.getItem(STORAGE_KEY);
    return { storage, persistent: true };
  } catch {
    return { storage: memoryStorage(), persistent: false };
  }
}

const device = deviceStorage();
let realStore;
let demoStore = null;
let unsubscribe = () => {};

const view = document.getElementById('view');
const banner = document.getElementById('banner');
const tabbar = document.getElementById('tabbar');

const standalone =
  window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

const ctx = {
  get store() {
    return demoStore ?? realStore;
  },
  get isDemo() {
    return demoStore !== null;
  },
  get today() {
    return todayISO();
  },
  isInstallable: !standalone,
  get pricesRunning() {
    return pricesRunning;
  },
  updatePrices,
  render,
  navigate(id) {
    location.hash = id;
  },
  addItem: (kind) => openAddItem(ctx, kind),
  editItem: (item) => openEditItem(ctx, item),
  openQuickUpdate: () => openQuickUpdate(ctx),
  startDemo() {
    demoStore = createStore(memoryStorage());
    demoStore.replace(demoState(todayISO()));
    watch();
    window.scrollTo(0, 0);
  },
  exitDemo() {
    demoStore = null;
    watch();
    ctx.navigate('resumen');
    window.scrollTo(0, 0);
  },
};

let pricesRunning = false;
let lastPriceError = '';

/**
 * Pide los precios que falten hoy. `force` los vuelve a pedir todos y `notify`
 * cuenta el resultado (cuando lo pide la persona).
 */
async function updatePrices({ force = false, notify = false } = {}) {
  if (pricesRunning || ctx.isDemo) return;
  pricesRunning = true;
  if (force) render();
  try {
    // Siempre sobre el almacén vigente: otra pestaña puede recargarlo mientras esperamos.
    const current = {
      get state() {
        return realStore.state;
      },
      applyQuotes: (updates) => realStore.applyQuotes(updates),
    };
    const { updated, missing, error } = await refreshPrices(current, { force });
    // Sin pedirlo, cada fallo se avisa una sola vez.
    if (error && (notify || error.message !== lastPriceError)) toast(error.message);
    else if (missing.length && notify) toast(`Sin precio para: ${missing.join(', ')}`);
    else if (notify) toast(updated ? 'Precios actualizados' : 'No había precios que actualizar');
    lastPriceError = error?.message ?? '';
  } catch (error) {
    console.warn(error.name);
    toast('No se han podido actualizar los precios');
  } finally {
    pricesRunning = false;
    if (force) render();
  }
}

function currentTab() {
  return TABS.find((tab) => `#${tab.id}` === location.hash) ?? TABS[0];
}

function tabButton(tab, active) {
  return h(
    'a',
    { href: `#${tab.id}`, class: 'tab', 'aria-current': tab === active ? 'page' : null },
    svg('svg', { viewBox: '0 0 24 24', class: 'icon', 'aria-hidden': 'true' }, tab.icon.map((d) => svg('path', { d }))),
    h('span', null, tab.label),
  );
}

function render() {
  setMasked(ctx.store.state.settings.hideAmounts);
  const active = currentTab();
  view.replaceChildren(active.render(ctx));
  banner.replaceChildren();
  if (ctx.isDemo) {
    banner.append(
      h(
        'div',
        { class: 'demo-banner' },
        h('span', null, 'Datos de ejemplo: no se guardan'),
        h('button', { type: 'button', onclick: ctx.exitDemo }, 'Salir'),
      ),
    );
  }
  const links = TABS.map((tab) => tabButton(tab, active));
  const add = h(
    'button',
    {
      type: 'button',
      class: 'add-button',
      'aria-label': 'Añadir cuenta o deuda',
      onclick: () => ctx.addItem(active.id === 'deudas' ? 'debt' : undefined),
    },
    '+',
  );
  tabbar.replaceChildren(links[0], links[1], add, links[2], links[3]);
}

function watch() {
  unsubscribe();
  unsubscribe = ctx.store.subscribe(() => {
    render();
    askToPersist();
  });
  render();
}

let persistAsked = false;

/** Pide al navegador que no borre los datos para liberar espacio. */
function askToPersist() {
  if (persistAsked || ctx.isDemo || !ctx.store.state.items.length) return;
  persistAsked = true;
  navigator.storage?.persist?.().catch(() => {});
}

function loadRealStore() {
  realStore = createStore(device.storage);
}

window.addEventListener('hashchange', () => {
  render();
  window.scrollTo(0, 0);
});

// Si la app está abierta en dos pestañas, manda siempre lo último guardado.
window.addEventListener('storage', (event) => {
  if (event.key !== STORAGE_KEY) return;
  loadRealStore();
  watch();
});

// Al volver a la app, se recalculan las fechas y se piden los precios del día.
let renderedDay = todayISO();
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  if (renderedDay !== todayISO()) {
    renderedDay = todayISO();
    render();
  }
  updatePrices();
});
window.addEventListener('online', () => updatePrices());

loadRealStore();
watch();
askToPersist();
updatePrices();

if (!device.persistent) {
  toast('Este navegador no deja guardar datos (¿modo privado?). Lo que apuntes se perderá.');
} else if (realStore.loadError) {
  toast('No se han podido leer tus datos. Se han apartado sin borrarlos.');
}

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch((error) => console.warn(error));
}
