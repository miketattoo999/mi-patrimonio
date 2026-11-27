# Mi Patrimonio

App para ver en un solo sitio cuentas, efectivo, inversiones, bienes y deudas.
Se instala en el iPhone desde Safari. **Los datos se guardan solo en el móvil.**

## Qué tiene

- **Resumen**: patrimonio neto, cambio del último mes, quesitos de lo que tienes y
  lo que debes, evolución y datos clave (dinero disponible, cuotas, intereses,
  meses de colchón, fecha estimada sin deudas, próximos pagos).
- **Inversiones**: buscador por nombre, ticker o ISIN, precio medio de compra,
  precio de cierre diario y ganancia o pérdida latente.
- **Dinero** y **Deudas**: cada cuenta o deuda, con su detalle.
- **Actualizar saldos**: repasar todo en una sola pantalla.
- **Ajustes**: gasto mensual, copia de seguridad, borrado.
- Botón del ojo para ocultar las cantidades.

## Probarla en el ordenador

```powershell
npm start
```

Abrir <http://localhost:4321>. Pruebas de los cálculos:

```powershell
npm test
```

## Instalarla en el iPhone

1. Abrir <https://miketattoo999.github.io/mi-patrimonio/> en **Safari**.
2. Botón **Compartir** → **Añadir a pantalla de inicio**.
3. Abrirla desde el icono y **meter los datos ahí** (Safari y la app instalada
   guardan por separado).
4. De vez en cuando: **Ajustes → Guardar copia → Guardar en Archivos**.

Para publicar cambios basta con subirlos a la rama `main`.

## Precios automáticos

1. Crear una cuenta gratis en <https://leeway.tech/account> y confirmar el correo.
2. Copiar el «API-Token» de la cuenta.
3. En la app: **Ajustes → Precios automáticos**, pegarlo y guardar.

- Los precios son **de cierre** y se piden al abrir la app (una vez al día).
- Plan gratuito: 50 consultas al día (1 por activo y 1 por búsqueda).
- **Solo para uso particular.** Antes de lanzar la app al público hace falta
  una licencia comercial u otra fuente de datos.
- Los cambios de divisa vienen del BCE a través de <https://frankfurter.dev>.

## Límites actuales

- Los saldos de cuentas y deudas se escriben a mano: no se conecta con los bancos.
- Los totales se muestran en euros; las inversiones pueden estar en otra divisa.
- No registra compra a compra ni ventas: se apunta el total y su precio medio.
- La copia de seguridad es un archivo sin cifrar.
- Sin bloqueo propio: protege el móvil con Face ID.
