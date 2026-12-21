// Cola de guardado: de a una escritura por vez y en orden. Si llegan cambios mientras se guarda,
// se conserva solo el más reciente (el espacio se guarda completo, así que el último contiene todo).
// Una escritura que falla nunca bloquea las siguientes ni pierde el dato pendiente.
export function createSaveQueue(saveFn, { fallbackError = 'No se pudieron guardar los cambios.' } = {}) {
  let active = false;
  let idle = Promise.resolve();
  let pending = null;
  let waiters = [];
  let lastResult = { ok: true };
  // Último espacio que no se pudo guardar. Cada guardado lleva el espacio completo, así que uno posterior exitoso lo reemplaza.
  let failedData = null;

  async function pump(data, resolvers) {
    active = true;
    let current = { data, resolvers };
    while (current) {
      let result;
      try {
        result = await saveFn(current.data);
        if (!result || typeof result !== 'object') result = { ok: false, error: fallbackError };
      } catch (error) {
        result = { ok: false, error: fallbackError };
      }
      lastResult = result;
      failedData = result.ok === false ? { data: current.data } : null;
      current.resolvers.forEach(resolve => resolve(result));
      if (pending) { current = { data: pending.data, resolvers: waiters }; pending = null; waiters = []; }
      else current = null;
    }
    active = false;
  }

  return {
    // Resuelve con { ok, error? } cuando ese cambio (o uno posterior que lo incluye) se terminó de guardar.
    save(data) {
      return new Promise(resolve => {
        if (!active) { idle = pump(data, [resolve]); return; }
        pending = { data };
        waiters.push(resolve);
      });
    },
    // Resuelve cuando no queda nada por guardar, con el resultado del último guardado ({ ok, error? }).
    flush() { return idle.then(() => lastResult); },
    // Como flush(), pero si el último guardado falló vuelve a ejecutarlo con los mismos datos (nunca los descarta).
    async retry() {
      await idle;
      if (!failedData) return lastResult;
      return this.save(failedData.data);
    }
  };
}
