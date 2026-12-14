# Tramo

Repositorio único para Tramo Web/PWA y Tramo de escritorio. La interfaz React vive en `src/`; Electron es solo el contenedor de escritorio. La web institucional permanece en la raíz y la app se publica en `/web/`.

## Desarrollo

- `npm run dev:web`: abre la app React en el navegador.
- `npm run dev`: inicia React y Electron para desarrollo de escritorio.
- `npm run build`: compila la app compartida.
- `npm run build:web`: compila la app y arma `dist/` con portada, novedades, descargas y la PWA en `dist/web/`.

## Cloudflare Pages

- Production branch: `main`
- Build command: `npm run build:web`
- Build output directory: `dist`
- Root directory: vacío

Los datos de la PWA se guardan en el almacenamiento local del navegador; no se sincronizan con la aplicación de escritorio.
