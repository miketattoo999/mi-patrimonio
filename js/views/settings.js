import { formatDate, todayISO } from '../dates.js';
import { formatForInput, parseAmount } from '../money.js';
import { parseBackup } from '../store.js';
import { amountInput, confirmDialog, field, h, toast, trySave } from '../ui.js';
import { button, card, page } from './common.js';

export function renderSettings(ctx) {
  return page(
    ctx,
    'Ajustes',
    expensesCard(ctx),
    ctx.isDemo
      ? card('Datos', h('p', { class: 'muted' }, 'Sal de los datos de ejemplo para hacer copias o borrar tus datos.'))
      : [backupCard(ctx), dangerCard(ctx)],
    ctx.isInstallable && installCard(),
    card(
      'Privacidad',
      h('p', { class: 'muted' }, 'Todo se guarda solo en este dispositivo. La app no envía tus datos a ningún sitio. Si borras la app o los datos de Safari, se pierden: guarda copias de seguridad.'),
    ),
  );
}

function expensesCard(ctx) {
  const current = ctx.store.state.settings.monthlyExpensesCents;
  const expenses = field({
    label: 'Gasto mensual aproximado (€)',
    hint: 'Sirve para calcular cuántos meses aguantarías con tu dinero disponible.',
    input: amountInput({ value: formatForInput(current) }),
  });
  return card(
    'Tus gastos',
    h(
      'form',
      {
        novalidate: true,
        onsubmit: (event) => {
          event.preventDefault();
          const raw = expenses.input.value.trim();
          const value = raw ? parseAmount(raw) : null;
          if (raw && (value === null || value < 0)) {
            expenses.setError('Escribe una cantidad, por ejemplo 1500');
            return;
          }
          if (trySave(() => ctx.store.setSetting('monthlyExpensesCents', value))) toast('Guardado');
        },
      },
      expenses.element,
      h('button', { type: 'submit', class: 'btn btn-soft' }, 'Guardar'),
    ),
  );
}

async function exportBackup(ctx) {
  const name = `patrimonio-copia-${todayISO()}.json`;
  const file = new File([ctx.store.exportBackup()], name, { type: 'application/json' });
  const touch = matchMedia('(pointer: coarse)').matches;

  if (touch && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
    } catch (error) {
      if (error.name !== 'AbortError') toast('No se ha podido compartir la copia');
      return;
    }
  } else {
    const url = URL.createObjectURL(file);
    h('a', { href: url, download: name }).click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }
  if (trySave(() => ctx.store.setSetting('lastBackupAt', todayISO()))) toast('Copia creada');
}

async function importBackup(ctx, file) {
  let data;
  try {
    data = parseBackup(await file.text());
  } catch (error) {
    toast(error.message);
    return;
  }
  const accepted = await confirmDialog({
    title: 'Recuperar copia',
    message: `Se sustituirá lo que hay ahora (${ctx.store.state.items.length} elementos) por la copia (${data.items.length} elementos).`,
    confirmLabel: 'Sustituir',
    danger: true,
  });
  if (accepted && trySave(() => ctx.store.replace(data))) toast('Copia recuperada');
}

function backupCard(ctx) {
  const { lastBackupAt } = ctx.store.state.settings;
  const picker = h('input', {
    type: 'file',
    accept: '.json,application/json',
    hidden: true,
    onchange: (event) => {
      const [file] = event.target.files;
      event.target.value = '';
      if (file) importBackup(ctx, file);
    },
  });
  return card(
    'Copia de seguridad',
    h('p', { class: 'muted' }, lastBackupAt ? `Última copia: ${formatDate(lastBackupAt)}` : 'Aún no has hecho ninguna copia.'),
    button('Guardar copia', () => exportBackup(ctx)),
    button('Recuperar una copia', () => picker.click(), 'soft'),
    picker,
    h('p', { class: 'footnote' }, 'En el iPhone elige «Guardar en Archivos». El archivo contiene tus datos sin cifrar: guárdalo en un sitio tuyo.'),
  );
}

function dangerCard(ctx) {
  const run = async (options, action, done) => {
    if ((await confirmDialog({ ...options, danger: true })) && trySave(action)) toast(done);
  };
  return card(
    'Borrar',
    button(
      'Reiniciar la gráfica de evolución',
      () =>
        run(
          { title: 'Reiniciar evolución', message: 'Se borra el historial de la gráfica. Tus cuentas y deudas no se tocan.', confirmLabel: 'Reiniciar' },
          () => ctx.store.resetHistory(),
          'Historial reiniciado',
        ),
      'soft',
    ),
    button(
      'Borrar todos mis datos',
      () =>
        run(
          { title: 'Borrar todo', message: 'Se borran todas tus cuentas, deudas e historial de este dispositivo. No se puede deshacer.', confirmLabel: 'Borrar todo' },
          () => ctx.store.clear(),
          'Datos borrados',
        ),
      'danger',
    ),
  );
}

function installCard() {
  return card(
    'Instalar en el iPhone',
    h(
      'ol',
      { class: 'steps' },
      h('li', null, 'Abre esta dirección en Safari.'),
      h('li', null, 'Pulsa el botón Compartir.'),
      h('li', null, 'Elige «Añadir a pantalla de inicio».'),
      h('li', null, 'Ábrela desde el icono y mete allí tus datos.'),
    ),
  );
}
