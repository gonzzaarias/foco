# Diseño de Foco offline y online

Estado: diseño aprobado para orientar la próxima etapa; todavía no implementado.

## Decisión de privacidad

Foco usará cifrado de extremo a extremo para los datos personales sincronizados. Los datos se cifran en el dispositivo antes de salir de él; el servidor almacena y transporta el contenido cifrado, pero no tiene las claves para leerlo. Iniciar sesión con Google u otro proveedor identifica la cuenta, pero no descifra los datos.

La cuenta y la clave de cifrado son cosas distintas. Foco generará una clave de recuperación que la persona deberá guardar fuera del dispositivo. Si pierde todos sus dispositivos y esa clave, el equipo de Foco no podrá recuperar el contenido. La interfaz debe explicar y probar la recuperación antes de activar la sincronización.

No se diseñarán algoritmos criptográficos propios. Antes de implementar se seleccionarán protocolos y bibliotecas mantenidas, y se revisarán generación, derivación, almacenamiento, recuperación y rotación de claves.

El cifrado de contenido no oculta necesariamente metadatos como el tamaño de archivos, el momento de sincronización o la actividad de la cuenta. Hay que comunicar ese límite con claridad.

## Formas de uso

- **Escritorio offline:** conserva la experiencia actual y permite usar Foco sin cuenta ni conexión. Las actualizaciones del programa son independientes de los datos.
- **Web y aplicaciones con cuenta:** usan la misma cuenta y pueden sincronizar el espacio cifrado entre dispositivos autorizados.
- **Sincronización opcional:** si el usuario decide conectar un dispositivo offline a su cuenta, se sincronizan los cambios al recuperar la conexión. Sin iniciar sesión, los datos permanecen solo en el equipo.

Una versión antigua del programa no debe corromper datos nuevos. El protocolo de sincronización tendrá versiones compatibles; si una versión ya no puede sincronizar de forma segura, debe avisar y dejar los datos locales intactos.

## Flujo de datos propuesto

1. Cada dispositivo guarda una copia de trabajo local y una cola de cambios pendientes.
2. El cliente cifra el contenido en el dispositivo, incluyendo notas, tareas, nombres de carpetas y adjuntos, antes de enviarlo.
3. La API recibe únicamente contenido cifrado y lo asocia a la cuenta autenticada. Cada operación comprueba que la cuenta sea dueña del espacio.
4. Al sincronizar, los dispositivos descargan cambios cifrados y los descifran localmente.
5. Cada registro tendrá identificador estable, versión y marca de borrado sincronizable. Los cambios simultáneos deben conservar ambas versiones o pedir resolución; no se deben descartar silenciosamente.

El servicio usará HTTPS. Los tokens de acceso se guardarán en el almacén seguro del sistema operativo y nunca se usarán como claves de descifrado. La aplicación no incluirá secretos administrativos del servidor.

## Consecuencias de extremo a extremo

- El restablecimiento de una cuenta recupera el acceso a la cuenta, pero no descifra los datos. Para eso hace falta la clave de recuperación.
- Buscar, previsualizar o procesar el contenido en el servidor no estará disponible sin diseñar mecanismos que preserven el cifrado.
- Los adjuntos también se cifran antes de subirlos. La miniatura o el nombre de un archivo no se deben dejar en claro si revelan su contenido.
- Copias de seguridad y exportaciones en la nube deben conservar el cifrado. La recuperación se prueba en otro dispositivo antes de lanzar la función.
- El cliente web y el de escritorio deben compartir formatos, cifrado y reglas de sincronización, sin compartir secretos del servidor.

## Etapas de trabajo

1. Diseñar el formato cifrado, el manejo de claves, la clave de recuperación y el flujo de pérdida de dispositivos.
2. Separar la persistencia actual de la interfaz para conservarla como almacenamiento local y poder probar migraciones sin modificar los datos existentes.
3. Añadir cambios versionados y una cola de sincronización, con pruebas de desconexión, duplicados y conflictos.
4. Crear el servicio de cuentas y almacenamiento de ciphertext con autorización por cuenta, límites, borrado y exportación.
5. Integrar inicio de sesión con OAuth mediante navegador externo y PKCE; mantener autenticación separada del descifrado.
6. Crear primero un prototipo de recuperación y sincronización entre dos dispositivos de prueba; luego decidir el lanzamiento y los planes.

## Estado actual y límites conocidos

La aplicación de escritorio actual guarda `workspace.json` y adjuntos localmente, con validación, snapshots de recuperación y respaldos, pero el contenido no está cifrado en reposo. La política de Electron bloquea conexiones externas. Por eso este diseño requiere una capa nueva de cifrado, cuentas y sincronización; no alcanza con añadir un botón de Google o subir el archivo actual al servidor.

Antes de migrar datos reales, se deberán conservar intactos los archivos actuales y probar una copia de migración. No se habilitará una subida de contenido hasta que el cifrado, la recuperación, los conflictos y la eliminación de cuenta estén probados.

## Referencias técnicas

- [Seguridad en Electron](https://www.electronjs.org/docs/latest/tutorial/security)
- [OAuth 2.0 para aplicaciones nativas (RFC 8252)](https://datatracker.ietf.org/doc/html/rfc8252)
- [Almacenamiento criptográfico (OWASP)](https://cheatsheetseries.owasp.org/cheatsheets/Cryptographic_Storage_Cheat_Sheet.html)
- [Gestión de claves (OWASP)](https://cheatsheetseries.owasp.org/cheatsheets/Key_Management_Cheat_Sheet.html)
