# Mi Patrimonio

App para ver en un solo sitio cuentas, efectivo, inversiones, bienes y deudas.
Se instala en el iPhone desde Safari. **Los datos se guardan solo en el móvil.**

## Qué tiene

- **Resumen**: patrimonio neto, cambio del último mes, quesitos de lo que tienes y
  lo que debes, evolución y datos clave (dinero disponible, cuotas, intereses,
  meses de colchón, fecha estimada sin deudas, próximos pagos).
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

## Límites actuales

- Los saldos se escriben a mano: no se conecta con los bancos.
- Solo euros.
- La copia de seguridad es un archivo sin cifrar.
- Sin bloqueo propio: protege el móvil con Face ID.
