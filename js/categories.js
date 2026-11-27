// El orden importa: cada categoría tiene siempre el mismo color y el orden de
// los colores está validado para que se distingan (también con daltonismo).

export const ASSET_CATEGORIES = [
  {
    id: 'bank', kind: 'asset', icon: '🏦', color: 'var(--c-bank)',
    label: 'Cuentas bancarias', singular: 'Cuenta bancaria',
    valueLabel: 'Saldo actual', entityLabel: 'Banco',
    namePlaceholder: 'Cuenta nómina',
  },
  {
    id: 'invest', kind: 'asset', icon: '📈', color: 'var(--c-invest)',
    label: 'Fondos e inversiones', singular: 'Fondo o inversión',
    valueLabel: 'Valor actual', entityLabel: 'Entidad o bróker',
    namePlaceholder: 'Fondo indexado',
  },
  {
    id: 'cash', kind: 'asset', icon: '💶', color: 'var(--c-cash)',
    label: 'Efectivo', singular: 'Efectivo',
    valueLabel: 'Cantidad', entityLabel: 'Dónde está',
    namePlaceholder: 'Efectivo en casa',
  },
  {
    id: 'property', kind: 'asset', icon: '🏠', color: 'var(--c-property)',
    label: 'Propiedades y bienes', singular: 'Propiedad o bien',
    valueLabel: 'Valor estimado', entityLabel: 'Detalle',
    namePlaceholder: 'Coche',
  },
  {
    id: 'owed', kind: 'asset', icon: '🤝', color: 'var(--c-owed)',
    label: 'Me deben', singular: 'Me deben dinero',
    valueLabel: 'Pendiente de cobrar', entityLabel: 'Quién (alias)',
    namePlaceholder: 'Préstamo a un amigo',
  },
];

export const DEBT_CATEGORIES = [
  {
    id: 'mortgage', kind: 'debt', icon: '🏡', color: 'var(--c-mortgage)',
    label: 'Hipoteca', singular: 'Hipoteca',
    entityLabel: 'Banco', namePlaceholder: 'Hipoteca piso',
  },
  {
    id: 'loan', kind: 'debt', icon: '🏛️', color: 'var(--c-loan)',
    label: 'Préstamos', singular: 'Préstamo',
    entityLabel: 'Banco o financiera', namePlaceholder: 'Préstamo coche',
  },
  {
    id: 'card', kind: 'debt', icon: '💳', color: 'var(--c-card)',
    label: 'Tarjetas de crédito', singular: 'Tarjeta de crédito',
    entityLabel: 'Banco', namePlaceholder: 'Tarjeta de crédito',
  },
  {
    id: 'otherDebt', kind: 'debt', icon: '🧾', color: 'var(--c-other-debt)',
    label: 'Otras deudas', singular: 'Otra deuda',
    entityLabel: 'A quién (alias)', namePlaceholder: 'Aplazamiento Hacienda',
  },
];

export const CATEGORIES = [...ASSET_CATEGORIES, ...DEBT_CATEGORIES];

const byId = new Map(CATEGORIES.map((category) => [category.id, category]));

export function getCategory(id) {
  return byId.get(id) ?? null;
}

export function isDebt(item) {
  return getCategory(item.category)?.kind === 'debt';
}
