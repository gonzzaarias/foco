# Tramo Web

La carpeta estática de la web vive en `site/`. La aplicación compilada se publica dentro de `site/web/`, por lo que queda accesible en `/web/` junto a la presentación y `/descargar/`.

## Actualizar la aplicación web

1. Ejecutar `npm run build`.
2. Ejecutar `node scripts/copy-web-to-site.cjs`.
3. Revisar los cambios y hacer commit/push al repo conectado con Cloudflare Pages.

Cloudflare puede seguir publicando la carpeta `site` con la configuración actual. La integración de GitHub hace el despliegue después del push.

En la beta web, los datos quedan en el almacenamiento local del navegador. Todavía no hay cuentas ni sincronización entre dispositivos.
