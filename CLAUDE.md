# Tramo — guía para Claude

Tramo es un gestor de tareas y proyectos ("Tu día, en orden.") para personas que quieren ordenarse con poco ruido. Funciona sin cuenta y sin internet. El idioma de la interfaz y del código visible es **español rioplatense** (voseo: "Escribí", "Elegí").

## Un solo repo, tres productos

- **Tramo de escritorio** (Electron, Windows): la app de siempre. Guarda `workspace.json` en `%APPDATA%\Nexo Offline` (ese nombre no se cambia: los datos de los usuarios viven ahí).
- **Tramo Web / PWA**: la misma interfaz React corriendo en el navegador, publicada en `/web/`. Guarda en `localStorage` (`tramo-web-workspace-v1`) y los archivos en IndexedDB. **No se sincroniza con la de escritorio.**
- **Versión móvil**: la misma interfaz React, adaptada para pantallas chicas (ver "Móvil" abajo). Es la PWA vista desde el celular.
- **Sitio institucional**: está en la raíz (`index.html`, `styles.css`, `descargar/`, `novedades/`).

La interfaz vive en `src/` (React 19 + Create React App). Electron es solo el contenedor: `electron/preload.cjs` expone `window.nexo`, y en el navegador `src/webBridge.js` lo reemplaza si no existe. **Todo cambio de interfaz tiene que funcionar en los dos entornos.**

## Ciclo de vida: Tramo dev → Tramo web → Tramo móvil

Tramo se trabaja en tres etapas que comparten casi todo el código (`src/`):

1. **Tramo dev (primero).** Acá se hace toda mejora o implementación general: funciones nuevas, cambios de diseño, arreglos. Es la app de escritorio, **tiene versiones** y se corre desde la terminal con `npm run dev`. Al final de todo, Gonza genera el instalador (`npm run dist`) desde esta etapa; por eso las versiones (`package.json`, `src/release.js`) y el instalador viven acá.
2. **Tramo web y Tramo móvil (después).** Todo lo que pasa en Tramo dev se vuelca a web y móvil, así los tres códigos quedan casi iguales. Ahí se hace el **preview**: son cambios en commits que se revisan antes de publicar (la web en `/web/`, el móvil como PWA).
3. **Un solo sentido:** el flujo va de dev hacia web/móvil. Lo que es propio de web o de móvil (PWA, service worker, barra inferior móvil, estilos de pantallas chicas) se hace en esa etapa y no vuelve a dev.

Reglas para Claude:
- **Antes de empezar, identificá la etapa del pedido.** Mejora o implementación general → primero Tramo dev. Ajuste propio de web o móvil → esa etapa. Si el pedido no lo aclara, **preguntá**.
- **Mantené el código casi igual entre etapas.** No hagas dos versiones de la misma función. Si algo es solo de web o de móvil, aislalo (con `isMobileViewport`, `src/webBridge.js` o CSS dentro de `@media`) para que lo común se pueda volcar sin conflictos.
- **No cambies versiones ni armes instaladores** (`npm run dist`) sin que Gonza lo pida.
- **Dónde vive cada etapa:** este repo, en la rama `codex/tramo-1.10-mobile-preview`, es el **preview de web/móvil**. **Tramo dev** es una aplicación independiente de este repo: `C:\Users\Usuario\Documents\ChatGPT\FOCO 💡\nexo-desktop` (se corre con `npm run dev`). Tiene su propio repo git (rama `publicar`, remoto `foco-app`), pero con muchos cambios viejos sin commit: no hagas un commit general ahí; hacelo solo cuando Gonza lo pida y con los archivos que corresponden. Los cambios se vuelcan a este repo con un parche o copiando los archivos. Antes de cambiar de carpeta, avisá cuál estás tocando.

## Comandos

| Comando | Para qué |
|---|---|
| `npm run dev:web` | Interfaz en el navegador (la usás para web y móvil) |
| `npm run dev` | React + Electron para escritorio |
| `npm test` | Tests de la interfaz (Jest + Testing Library, `src/App.test.js`) |
| `npm run test:storage` | Tests del almacenamiento y la política de Electron |
| `npx electron electron/smoke.cjs` | Prueba de humo de la app empaquetada (perfil descartable) |
| `npm run build` | Compila la app compartida |
| `npm run build:web` | Compila y arma `dist/` (portada, novedades, descargas y la PWA en `dist/web/`) |
| `npm run dist` | Instalador de Windows (tarda; solo cuando se pida) |

Antes de dar algo por terminado: `npm test`, `npm run test:storage` y la prueba de humo. Si cambiás el aspecto, corré también `npx electron scripts/audit-contrast.cjs`.

## Publicación (Cloudflare Pages)

Rama de producción: `main`. Build: `npm run build:web`. Salida: `dist`. Directorio raíz: vacío. **Un push a `main` publica el sitio.**

**Cómo se reparte el trabajo (sprint del jueves):**
- **Claude trabaja solo en la rama de preview (web/móvil), `codex/tramo-1.10-mobile-preview`; las mejoras generales empiezan en Tramo dev (ver "Ciclo de vida").** No cambia de rama ni crea otras sin que se pida, y no toca `main`.
- **Gonza maneja todos los push y el pase a `main`.** Claude no hace `git push`, no abre pull requests ni mergea. Cuando termina un cambio, lo commitea y avisa qué tocó para que Gonza lo revise y lo suba.
- **Commits: los hace Claude**, en la rama de preview, con mensajes claros en español. Cada cambio terminado se commitea (nada de mezclar temas en un mismo commit). **El push lo hace siempre Gonza.**

`WEB.md` describe un flujo viejo (carpeta `site/`, `copy-web-to-site.cjs`). **Está desactualizado**: hoy se usa `build:web` y `copy-web-to-root.cjs`. Si se toca ese flujo, actualizá también `WEB.md`.

## Estructura de `src/`

- `App.jsx` (grande): estado, navegación, vistas de Hoy/Crear/Próximo/Completadas/Configuración y la barra móvil.
- Vistas cargadas con `lazy`: `ProjectsView`, `CalendarView`, `VideosView`, `IdeasView`, `Learning`, `Guide`, `Onboarding`.
- `Pomodoro.jsx/.css` y `public/pomodoro-mini.html`: reloj y widget compacto (el widget solo existe en escritorio: en el navegador `webBridge.js` responde "disponible en Tramo Offline").
- `TramoMark.jsx`: isotipo (la T con punto cuadrado), logotipo con punto y animación de intro.
- `webBridge.js`: adaptador del modo navegador.
- `release.js`: versión, etapa (Beta) y novedades.

Datos: `normalizeWorkspace` en `App.jsx` completa los campos que falten. Si agregás un campo nuevo al espacio de trabajo, **también hay que validarlo en `electron/store.cjs`** (`validateWorkspace`) y sumar un test en `electron/store.test.cjs`; si no, la app de escritorio lo rechaza al guardar.

## Móvil / PWA

- La interfaz considera móvil a `window.innerWidth <= 700` (`isMobileViewport`) y fuerza el zoom al 100 %. Los cortes de CSS están en `src/App.css` (`max-width: 700px` y `760px`).
- En móvil hay una barra inferior (`.mobile-bottom-nav`, ítems `.mobile-nav-item`, definida en `mobileNavItems` de `App.jsx`) con cinco ítems: **Inicio, Proyectos, + Crear (central), Calendario y Perfil** (Perfil abre Configuración). Próximo cuenta como Inicio para marcar el ítem activo.
- PWA: `public/manifest.webmanifest` (`display: standalone`, `orientation: portrait`), `public/service-worker.js` (caché `tramo-app-shell-v1`) e íconos 192/512 en `public/`. **Si cambiás los archivos que se cachean, subí la versión de `CACHE_NAME`** para que los celulares no queden con la versión vieja.
- Al diseñar para móvil: áreas táctiles de al menos 44 px, nada de scroll horizontal, nada que dependa de hover, y probá en 375 px de ancho.

### Prototipo de referencia móvil

`tramo_gestor_de_tareas_y_proyectos (6).html` (en Descargas de Gonza; no está en el repo) es un **prototipo de una sola página** (Tailwind por CDN, Lucide, JavaScript puro). Es solo una guía de diseño: **no es el código de producción** y no se copia tal cual. Lo que define:

- **Navegación móvil:** encabezado fijo con "volver", logotipo "Tramo." y botón "Tu ritmo"; abajo un dock oscuro en forma de píldora con Inicio, Proyectos, **+ Crear** (central, verde `#688B73`), Agenda (Calendario) y Tu ritmo. Solo el ítem activo muestra su etiqueta. **La app real tiene los mismos cinco lugares pero con otros nombres** (Calendario en vez de Agenda, Perfil en vez de Tu ritmo); el prototipo marca hacia dónde ir, no lo que ya está.
- **Escritorio del prototipo:** barra lateral fija de 256 px (Hoy, Crear, Próximo, Completadas, Proyectos, Calendario, Ideas) y contenido en una columna de ancho máximo `max-w-2xl`.
- **Interfaz "emergente":** niveles *Esencial → En ritmo → Expandido* según el uso real (puntaje = completadas×3 + tareas + proyectos×4 + ideas×2; 4 y 14 son los cortes). Hay un modo manual: `auto`, `calm` o `expanded`. Es una idea de diseño pendiente; no está confirmado que ya exista en producción.
- **Paleta del prototipo:** fondo `#F3F4F1`, tarjeta `#F9FAF8`, tinta `#171C19`, bosque `#1A3426`, salvia `#98A89E`. Tipografías: Inter (texto) y Plus Jakarta Sans (títulos). Sombras suaves, esquinas muy redondeadas.
- **Calendario del prototipo:** mes con filtro por carpeta y alta rápida de tareas por día.

Si algo del prototipo choca con la app real (por ejemplo, la tipografía de texto, que en producción es Plus Jakarta Sans), **manda la app real y se pregunta antes de cambiarla.**

## Marca (guía vigente)

- **Isotipo:** una T de tres piezas (barra superior 44×14, pilar 14×22) y un punto cuadrado 13×13. Lleva un punto cuadrado final en el logotipo: "Tramo." con el punto de 0,205 em separado 0,055 em.
- **Tipografía:** Plus Jakarta Sans (incluida en `src/assets/fonts`, licencia OFL; nada se carga de internet). Títulos en 800 con tracking ajustado. Hay una opción de fuente JetBrains Mono (`tramo-font-family`).
- **Aspectos:** el selector ofrece hoy **Natural (por defecto), Cálido, Océano y Oscuro**, con tokens `--ui-*` en `src/App.css` y `data-theme` en el elemento `.app`. **Cielo** (`data-theme="default"`, fondo crepuscular con texto blanco) sigue definido en el CSS pero ya no se ofrece: si alguien tenía guardado `default`, se lo pasa a Natural. La transición de colores a la guía de Tramo está pendiente. En los aspectos oscuros el texto es blanco y se verifica con la auditoría de contraste.
- **Eslogan:** "Tu día, en orden." (en la PWA, el manifest dice "Un tramo a la vez").

## Reglas del proyecto

- **Sin red por defecto:** la app de escritorio bloquea conexiones externas (`electron/policy.cjs`). No agregues llamadas a internet ni fuentes por CDN sin avisar.
- **Claves de almacenamiento:** las claves `foco-*` y `nexo-theme`, y la carpeta `Nexo Offline`, mantienen el nombre viejo a propósito para no perder los datos de nadie. No las renombres.
- **Los datos locales no están cifrados.** `DISENO_OFFLINE_ONLINE.md` describe el diseño futuro de cuentas y sincronización cifrada; **todavía no está implementado**, no lo des por hecho.
- **Contraste:** el texto debe cumplir 4,5:1 en cada aspecto. Corré la auditoría después de tocar colores.
- **No subas instaladores:** `release*/`, `build/`, `dist/` y `node_modules/` están ignorados; un push con instaladores falla por tamaño.
- **Tests:** si agregás una función, agregá su test. Los tests de vistas con `lazy` necesitan `findBy…` con un `timeout` mayor a 1 s.
- **Cambios que afectan a otros:** el push, el pase a `main` y publicar son siempre de Gonza. Los commits los hace Claude; el borrado de archivos solo cuando se pide.
