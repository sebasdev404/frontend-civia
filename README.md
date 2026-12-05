# Orden para Neiva · Demostración

La rama `testeo` es una copia de presentación con datos ficticios. La página de acceso ofrece el botón **Entrar a la demo**. Funciona en el navegador con registros de ejemplo; las acciones de prueba se guardan en el almacenamiento local.

## Desarrollo local

Usa Node.js 24.

```bash
npm ci
npm run dev
```

## Compilación y presentación

```bash
npm run build -- --webpack
```

Para alojar la demo en Vercel, selecciona `testeo` como rama de producción de un proyecto destinado a la demostración. Esta copia solo usa los valores predeterminados del frontend. La cartografía de fondo del mapa se consulta en OpenStreetMap.

La demo reúne Inicio, gestión de casos, publicaciones, noticias, opinión, mapa, indicadores, ciudadanos, cuentas, auditoría y configuración. Los filtros y reportes se calculan sobre el conjunto de muestra.
