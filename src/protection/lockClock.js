// Reloj de bloqueo del espacio protegido. Decide por hora real, no por temporizadores:
// en el celular los temporizadores de JavaScript se pausan cuando la app pasa a segundo plano o el equipo se suspende,
// así que el tiempo transcurrido se compara siempre contra la hora guardada. El temporizador solo sirve para avisar a tiempo.
//
// Solo la actividad del usuario reinicia la inactividad. Un Pomodoro corriendo NO cuenta como actividad.
//
// Si el reloj del sistema retrocede, el tiempo transcurrido sería negativo: se toma como vencido (se bloquea), nunca como válido.
export const GRACE_OPTIONS_MS = [0, 30000, 60000, 120000, 300000, 900000];
export const INACTIVITY_OPTIONS_MS = [60000, 120000, 300000, 600000, 900000, 1800000];
export const DEFAULT_GRACE_MS = 120000;
export const DEFAULT_INACTIVITY_MS = 300000;
export const WARNING_MS = 30000;

export const closestOption = (value, options, fallback) => (options.includes(value) ? value : fallback);

export function createLockClock({ now = () => Date.now(), graceMs = DEFAULT_GRACE_MS, inactivityMs = DEFAULT_INACTIVITY_MS } = {}) {
  let grace = closestOption(graceMs, GRACE_OPTIONS_MS, DEFAULT_GRACE_MS);
  let inactivity = closestOption(inactivityMs, INACTIVITY_OPTIONS_MS, DEFAULT_INACTIVITY_MS);
  let lastActivityAt = now();
  let hiddenAt = null;
  const expired = elapsed => elapsed < 0 || elapsed > inactivity;

  return {
    configure(next = {}) {
      if (next.graceMs !== undefined) grace = closestOption(next.graceMs, GRACE_OPTIONS_MS, DEFAULT_GRACE_MS);
      if (next.inactivityMs !== undefined) inactivity = closestOption(next.inactivityMs, INACTIVITY_OPTIONS_MS, DEFAULT_INACTIVITY_MS);
    },
    // Reinicia el reloj al desbloquear.
    start() { lastActivityAt = now(); hiddenAt = null; },
    // Clic, tecla, toque o desplazamiento del usuario. Mientras la app está oculta no cuenta.
    activity() { if (hiddenAt === null) lastActivityAt = now(); },
    // La app pasó a segundo plano. Con 0 segundos de gracia se bloquea en ese mismo momento.
    hide() {
      if (hiddenAt === null) hiddenAt = now();
      return { cover: true, lockNow: grace === 0 };
    },
    // La app volvió a primer plano: compara el tiempo real transcurrido. Siempre devuelve una decisión.
    show() {
      if (hiddenAt === null) return this.check();
      const hiddenFor = now() - hiddenAt;
      const idleFor = now() - lastActivityAt; // incluye el tiempo en segundo plano
      hiddenAt = null;
      if (hiddenFor < 0 || idleFor < 0 || hiddenFor > grace || idleFor > inactivity) return { lock: true, reason: hiddenFor > grace || hiddenFor < 0 ? 'background' : 'inactivity' };
      lastActivityAt = now(); // volver a la app indica que la persona está presente
      return { lock: false, reason: '' };
    },
    // Comprobación con la app visible (la llama un temporizador y también cada evento relevante).
    check() {
      if (hiddenAt !== null) return { lock: false, reason: '' }; // la decisión se toma al volver
      const idleFor = now() - lastActivityAt;
      return expired(idleFor) ? { lock: true, reason: 'inactivity' } : { lock: false, reason: '' };
    },
    // Milisegundos que faltan para bloquear por inactividad (para el aviso previo).
    msUntilLock() { return Math.max(0, inactivity - (now() - lastActivityAt)); },
    isHidden: () => hiddenAt !== null,
    get graceMs() { return grace; },
    get inactivityMs() { return inactivity; }
  };
}
