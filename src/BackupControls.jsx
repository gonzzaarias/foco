import { useState } from 'react';

export default function BackupControls({ onRestore }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  async function run(action) {
    setBusy(true); setMessage(''); setError('');
    try {
      const result = await (action === 'create' ? window.nexo.createBackup() : window.nexo.restoreBackup());
      if (!result.ok) throw new Error(result.error);
      if (result.value) {
        if (action === 'restore') { onRestore(result.value.data); setMessage('Copia restaurada.'); }
        else setMessage(`Copia completa guardada en: ${result.value}`);
      }
    } catch (err) { setError(err.message || 'No se pudo completar la operación.'); }
    finally { setBusy(false); }
  }
  return <section className="backup-controls"><h2>Copias de seguridad</h2><p>Incluyen tus carpetas, tareas, notas, enlaces, ideas y archivos. Guardá una copia en otra unidad para protegerte ante una falla del equipo.</p><div className="backup-actions"><button className="primary" disabled={busy} onClick={() => run('create')}>Crear copia de seguridad</button><button className="secondary" disabled={busy} onClick={() => run('restore')}>Restaurar copia</button></div>{busy && <p role="status">Procesando…</p>}{message && <p className="muted" role="status">{message}</p>}{error && <p className="warning" role="alert">{error}</p>}</section>;
}
