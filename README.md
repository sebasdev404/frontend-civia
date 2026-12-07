# Orden para Neiva · Demostración

La rama `testeo` muestra un corte estático de los datos guardados en Orden para Neiva. El acceso **Entrar a la demo** carga el corte y las acciones de prueba quedan en el navegador. El archivo público conserva las fechas, métricas y clasificaciones guardadas, con identidades, datos de contacto, radicados y textos personales reservados.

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

La demo reúne Inicio, gestión de casos, publicaciones, noticias, opinión, mapa, indicadores, ciudadanos, cuentas, auditoría y configuración. Los filtros se calculan sobre el corte y los resultados ya analizados se conservan.

## Actualizar el corte

Desde este repositorio, ejecuta `scripts/export_demo_snapshot.py` con el Python del backend. Lee la base PostgreSQL configurada por el backend mediante una transacción de solo lectura y deja `demo-snapshot.review.json` en la carpeta común de ambos repositorios. Revisa el corte local y ejecuta `node scripts/package_demo_snapshot.mjs` para validar los campos reservados y empaquetarlo como `public/demo/snapshot.json.gz`. Solo el archivo empaquetado se incluye en el despliegue.
