// Datos inventados para enseñar la app. Nunca se guardan en el dispositivo.

import { totals } from './calc.js';
import { addDays } from './dates.js';
import { emptyState, normalizeItem } from './store.js';

export function demoState(today) {
  const euros = (value) => Math.round(value * 100);
  const item = (data, daysAgo = 2) =>
    normalizeItem({ ...data, updatedAt: addDays(today, -daysAgo) });

  const items = [
    item({ category: 'bank', name: 'Cuenta nómina', entity: 'Banco Azul', valueCents: euros(4820.35) }),
    item({ category: 'bank', name: 'Cuenta de gastos', entity: 'Banco Verde', valueCents: euros(2615.8) }),
    item({ category: 'bank', name: 'Cuenta ahorro', entity: 'Banco Azul', valueCents: euros(6000) }, 45),
    item({ category: 'invest', name: 'Fondo indexado mundial', entity: 'Gestora Norte', units: 100, avgPrice: 110, price: 124.8, priceDate: addDays(today, -2) }),
    item({ category: 'invest', name: 'Fondo de renta fija', entity: 'Banco Verde', units: 300, avgPrice: 10.666667, price: 10.5, priceDate: addDays(today, -2) }),
    item({ category: 'cash', name: 'Efectivo en casa', valueCents: euros(1850) }),
    item({ category: 'property', name: 'Coche', valueCents: euros(9500) }),
    item({ category: 'owed', name: 'Préstamo a un amigo', valueCents: euros(600) }),
    item({ category: 'loan', name: 'Préstamo coche', entity: 'Banco Azul', valueCents: euros(7240), initialCents: euros(14000), paymentCents: euros(265), ratePct: 6.95, paymentDay: 5 }),
    item({ category: 'loan', name: 'Préstamo reforma', entity: 'Banco Verde', valueCents: euros(11800), initialCents: euros(15000), paymentCents: euros(310), ratePct: 8.2, paymentDay: 12 }),
    item({ category: 'card', name: 'Tarjeta de crédito', entity: 'Banco Azul', valueCents: euros(1340.5), paymentCents: euros(120), ratePct: 19.9, paymentDay: 28 }),
  ];

  const { assets, debts } = totals(items);
  // Ocho meses de evolución hasta llegar a los totales de hoy.
  const shape = [0.86, 0.88, 0.87, 0.91, 0.9, 0.94, 0.97, 0.98];
  const history = shape.map((factor, index) => {
    const monthsBack = shape.length - index;
    return {
      date: addDays(today, -30 * monthsBack),
      assets: Math.round(assets * factor),
      debts: Math.round(debts * (1 + 0.028 * monthsBack)),
    };
  });
  history.push({ date: today, assets, debts });

  const state = emptyState();
  return {
    ...state,
    items,
    history,
    settings: { ...state.settings, monthlyExpensesCents: euros(2100) },
  };
}
