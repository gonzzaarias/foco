# Tramo 1.9 · Manual de usuario (beta)

## Abrir la aplicación

1. Descargá el archivo `.zip` de Tramo desde focoo.pages.dev/descargar.
2. Hacé clic derecho sobre el archivo y elegí **Extraer todo…**. Elegí una carpeta que no sea temporal, por ejemplo Documentos.
3. Abrí la carpeta extraída y ejecutá **Tramo.exe**.

No necesitás internet, una cuenta, una clave ni un servidor. Si Windows muestra “SmartScreen”, elegí **Más información → Ejecutar de todas formas**: Tramo es una versión de prueba y todavía no tiene firma de editor.

La primera vez aparece una bienvenida de cuatro pasos. Podés completarla, saltarla o volver a verla desde **Configuración → Acerca de Tramo**. Tramo conserva los datos creados con Nexo y las preferencias guardadas en este equipo, en `%APPDATA%\Nexo Offline\data`, para que actualizar no empiece con un espacio vacío.

## Organizar tu contenido

- En **Hoy**, escribí las tareas que necesites, elegí **Hoy** o **Carpeta** y presioná Enter. No hay un límite de cantidad de tareas; el indicador muestra cuántas completaste. Con el botón **+** también podés elegir carpeta, fecha y prioridad. Podés usar prioridad alta, media, baja o dejarla sin prioridad. Marcá el círculo para completar la tarea; aparecerá en **Completadas** para mantener despejada la lista principal.
- En el menú lateral, abrí **Crear** para usar la pantalla de composición. Elegí **Hoy** o **En carpeta**. Para habilitar la carga por lotes, entrá en **Configuración → Varias tareas en Crear**. Luego elegí **Varias tareas**, pegá o escribí una por renglón y presioná Enter o el botón de enviar para revisar la vista previa. Podés editar o quitar tareas antes de confirmarlas. Tramo conserva el orden de la lista, así que poné primero las más importantes. Podés incluir tantas tareas como necesites. Si usás Shift+Enter, agregás otro renglón.
- **Clases** está en pausa mientras la rediseñamos y vuelve pronto. Si ya tenías tareas de clases, se conservan como tareas comunes.
- En **Hoy**, **Próximo**, **Completadas** y las tareas de una carpeta, elegí **Editar** para cambiar el título, carpeta, fecha o prioridad.
- **Completadas** es la carpeta predeterminada para tus avances. Si desmarcás una tarea desde allí, vuelve a la lista activa según su fecha y carpeta originales.
- El botón con forma de carpeta junto a cada tarea permite moverla. Elegí **Hoy** para dejarla como tarea personal de la fecha actual o seleccioná una carpeta para enviarla a su horizonte.
- En **Proyectos → Nuevo proyecto**, creá una carpeta con nombre, descripción opcional y color. Abrila para agregar tareas, notas, enlaces, archivos y subcarpetas. **Editar carpeta** cambia su nombre, descripción y color.
- **Vista de un proyecto:** al abrir una carpeta ves **Vista general** y **Cronograma**. En la vista general, la columna izquierda reúne las **subcarpetas** y las **notas**; la del medio, la barra para crear tareas y la lista; y la derecha, el **Contexto**, el **Progreso** y los **Detalles**. Las tarjetas vacías no se muestran: usá los botones **+ Crear subcarpeta**, **+ Nueva nota .md** y **+ Archivo o enlace** para sumarlas, y se abren cuando creás el primer elemento. La sugerencia de arriba se puede ocultar con la **X**.
- **Subcarpetas como filtro:** al tocar una subcarpeta, la lista muestra solo sus tareas y las nuevas que escribas quedan ahí. El camino de arriba muestra la subcarpeta con una **X** para volver a la vista general. La flecha **→** de cada fila la abre como carpeta.
- **Notas de proyecto:** cada nota es una pestaña, de formato `.md` o `.txt`. Escribís en la caja de texto, se guarda sola y, en las `.md`, podés usar **Vista previa**. El botón **+** crea una nota nueva.
- **Contexto:** reúne los enlaces y los archivos del proyecto. **+ Agregar** permite sumar un enlace web o un archivo de tu equipo. Los enlaces muestran su dominio y se pueden abrir o copiar.
- **Planificar tareas en un proyecto:** al crear una tarea elegí **Hoy**, **Mañana**, una fecha o **Sin fecha**. Con **Varias tareas** podés pegar una lista y crearlas de una vez. Tocá la fecha de una tarea para pasarla entre **Hoy**, **Mañana** y **Sin fecha**. **Cronograma** agrupa las tareas en Atrasadas, Hoy, Mañana, Más adelante y Sin fecha.
- **Calendario:** el apartado **Calendario** del menú muestra el mes completo, con hasta dos tareas por día y un “+N más” si hay otras. Tocá un día para ver sus tareas en el panel de la derecha, donde podés crear una tarea para esa fecha, completarla, editarla o moverla. Las tareas sin fecha aparecen aparte, con **Mover acá** para asignarles el día elegido. El filtro permite ver todas las carpetas, Personal o un proyecto.
- **Metas:** dentro de **Proyectos → Calendario** activá el interruptor **Metas** y creá una con **Nueva meta**: nombre opcional, inicio y fin. El inicio no puede ser anterior a hoy y no se puede cambiar después; el fin solo se puede mover hacia adelante. Los días de la meta se rodean con un contorno y la lista muestra cuántos días faltan y cuántas tareas con fecha en ese período están hechas. No se pueden superponer dos metas.
- **Próximo** muestra las tareas futuras y las que no tienen fecha. **Hoy** incluye las tareas pendientes con fecha actual o anterior.
- **Ideas** permite guardar anotaciones breves. Usá la **X** en una tarjeta para eliminar una idea después de revisar el texto y confirmar.
- **Aprendizaje** se activa desde **Configuración**. Creá notas sobre lo que querés aprender, editalas o elimínalas; marcá el checklist verde al completarlas. El gráfico cuenta los aprendizajes completados por semana, mes o año, y podés recorrer períodos anteriores con las flechas. Las notas en proceso siguen visibles; la sección de aprendidos y el gráfico muestran el período elegido. Desactivar el apartado solo lo oculta: las notas se conservan. No tiene contraseña ni cifrado propio.
- **Pomodoro** se activa desde **Configuración**. Elegí **Normal** para usar el temporizador por separado de tus notas, o **Por bloques** para avanzar una tarea a la vez. Configurá los minutos de concentración y descanso. Al pausar, el reloj conserva el tiempo restante; al continuar, sigue desde ahí. Al terminar una fase, suena el aviso y comienza automáticamente la siguiente. En **Por bloques**, al completar la tarea actual, el indicador avanza (por ejemplo, de **1 de 6** a **2 de 6**). También podés sumar tareas guardadas; al completar el bloque vinculado, la tarea se marca como completada. El reloj sigue funcionando al cambiar de sección; las tareas se guardan localmente con su fecha.
- **Abrir ventana compacta** muestra un widget flotante con el reloj. En la configuración de Pomodoro podés activar **Mostrar la tarea actual en el widget**; por defecto muestra solo el reloj. El widget queda siempre encima y visible al minimizar Tramo.
- En la barra superior, el logo vuelve a Hoy; las flechas recorren las vistas y carpetas abiertas, y el botón de inicio también lleva a Hoy.
- En **Hoy**, **Próximo**, **Completadas** y las tareas de cada carpeta, usá el botón **X** al final de la fila para eliminar una tarea. Tramo pide confirmación antes de quitarla.
- En **Configuración → Apariencia**, elegí **Oscuro** para cambiar toda la interfaz a una paleta oscura. La elección queda guardada en este equipo.
- **Videos** abre en tarjetas de carpetas: **Todos los videos**, tus carpetas, **Sin carpeta** y **Vistos**. Entrá a una con un clic y volvé con el botón **Carpetas**. Cada video guarda un título y un enlace web; al agregarlo podés elegir una miniatura JPG, PNG o WebP de hasta 512 KB. Al pulsar la miniatura, el enlace se abre en el navegador predeterminado. El botón **Copiar enlace** también queda disponible.
- **Soltar para guardar:** arrastrá un enlace desde el navegador, o un archivo de video (mp4, m4v, webm, mov u ogv, hasta 50 MB), sobre **Videos**. Se abre una tarjeta con el título ya cargado: elegí la carpeta con un clic y guardá. Los archivos de video se guardan dentro de un proyecto, así que también elegís cuál.
- En **Videos**, usá **Nueva carpeta** para organizar la biblioteca y elegí una carpeta al crear o editar un video. El botón de tres puntos de cada video permite editar título, enlace, carpeta o miniatura. La **X** lo elimina después de pedir confirmación.
- Al seleccionar una carpeta en **Videos**, aparecen **Editar carpeta** y **Eliminar carpeta**. Si la eliminás, Tramo conserva sus videos y los mueve a **Sin carpeta**.
- Marcá **Visto** en un video para encontrarlo en la sección **Vistos**. Allí podés escribir o editar una nota; se guarda automáticamente. Usala para anotar qué querías aprender o si el video terminó siendo bait.
- Para borrar una carpeta de **Proyectos**, abrila y elegí **Eliminar carpeta**. Tramo muestra cuántas subcarpetas y tareas incluye, crea una copia completa de recuperación y luego elimina la carpeta, sus tareas, notas, enlaces y archivos asociados.
- **Configuración** permite cambiar tu nombre, elegir una tonalidad, ajustar el zoom y administrar copias de seguridad.
- **Guía de uso** explica estas funciones dentro de la aplicación. En **Configuración → Acerca de Tramo** también encontrás las **Novedades** de cada versión y este manual en PDF.

## Archivos y enlaces

**Agregar archivos** abre el selector de Windows y guarda copias dentro de Tramo. El original queda intacto. El límite es 50 MB por archivo y hasta 100 archivos por selección. **Guardar copia** exporta un archivo al destino que elijas; Tramo comprueba que su contenido no esté dañado.

Los enlaces de carpetas y videos se guardan como referencias y se pueden copiar al portapapeles. Tramo no navega sitios dentro de su ventana. Solo al pulsar una miniatura en Videos abre el enlace HTTP(S) en el navegador predeterminado.

## Guardado y recuperación

Los cambios se guardan automáticamente en `%APPDATA%\Nexo Offline\data`. Las notas y tareas se escriben primero en un archivo temporal y luego se reemplaza el archivo principal. Se conserva una versión anterior válida. Si el archivo principal está dañado y se puede leer la versión anterior, Tramo la recupera y avisa; algún cambio reciente podría faltar.

Si ambas versiones están dañadas o no se puede acceder al disco, Tramo muestra un aviso y no sobrescribe tus datos. Restaurá una copia desde Configuración. Los avisos de error de guardado indican que los últimos cambios podrían no estar guardados: no cierres la aplicación hasta resolverlos.

## Copias de seguridad

1. Entrá en **Configuración → Crear copia de seguridad**.
2. Elegí una carpeta, preferentemente en otra unidad. Tramo crea una subcarpeta con fecha que contiene tareas, carpetas, notas, ideas, videos, carpetas de videos, enlaces y archivos.
3. Para recuperar una copia, elegí **Restaurar copia**, seleccioná esa subcarpeta y confirmá. Tramo valida el contenido y guarda un respaldo del espacio actual antes de reemplazarlo, siempre que se pueda leer.

Las copias anteriores a una restauración quedan en `%APPDATA%\Nexo Offline\data\before-restore` y se pueden restaurar de la misma manera. No cambies los nombres ni el contenido interno de una copia de seguridad.

## Privacidad y alcance

Esta versión no usa sincronización ni actualizaciones automáticas. Tramo guarda las miniaturas en este equipo. Los sitios de video solo se abren en el navegador cuando pulsás la miniatura; cargar una página puede requerir internet. Los datos de la página web anterior no se importan automáticamente.

Las personas que comparten una cuenta de Windows también comparten el espacio de Tramo. Los datos y las copias no están cifrados por la aplicación: protegé la cuenta de Windows y las unidades donde los guardás. Estar offline no protege por sí solo contra fallas del disco o acceso físico al equipo.

Es una versión de prueba: todavía no incluye movimiento de carpetas ni recordatorios. El ejecutable de prueba no tiene firma de editor.

## Cómo ayudar a probar Tramo

Tramo está en beta: tu mirada lo mejora. Si lo probás, contame qué te sirvió, qué te confundió, qué extrañaste y si algo falló. Al reportar un problema, incluí la versión que ves en **Configuración → Acerca de Tramo** y los pasos que hiciste. Antes de probar cambios grandes, creá una copia de seguridad.
