import { useEffect, useState } from 'react';

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const describe = s => [plural(s.projects, 'carpeta', 'carpetas'), plural(s.tasks, 'tarea', 'tareas'), plural(s.notes, 'nota', 'notas'), plural(s.ideas, 'idea', 'ideas'), plural(s.files, 'archivo', 'archivos')].join(', ');
const formatDate = iso => { const date = new Date(iso); return Number.isNaN(date.getTime()) ? 'fecha desconocida' : date.toLocaleString('es-AR', { dateStyle: 'medium', timeStyle: 'short' }); };
const formatSize = bytes => bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;

export default function BackupControls({ onRestore, reload = () => window.location.reload() }) {
  const isWeb = Boolean(window.nexo?.isWeb);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [plan, setPlan] = useState(null);
  const [safetyCopy, setSafetyCopy] = useState(true);
  const [undoInfo, setUndoInfo] = useState(null);
  const [confirmUndo, setConfirmUndo] = useState(false);

  useEffect(() => {
    if (!isWeb || typeof window.nexo.restoreUndoInfo !== 'function') return undefined;
    let alive = true;
    window.nexo.restoreUndoInfo().then(result => { if (alive) setUndoInfo(result?.ok ? result.value : null); });
    return () => { alive = false; };
  }, [isWeb]);

  async function guard(task) {
    setBusy(true); setMessage(''); setError('');
    try { await task(); }
    catch (err) { setError(err.message || 'No se pudo completar la operación.'); }
    finally { setBusy(false); }
  }
  const unwrap = result => { if (!result.ok) throw new Error(result.error); return result.value; };
  const finishAndReload = text => { setMessage(text); window.setTimeout(reload, 1200); };

  async function run(action) {
    await guard(async () => {
      const result = await (action === 'create' ? window.nexo.createBackup() : window.nexo.restoreBackup());
      if (!result.ok) throw new Error(result.error);
      if (result.value) {
        if (action === 'restore') { onRestore(result.value.data); setMessage('Copia restaurada.'); }
        else setMessage(`Copia completa guardada en: ${result.value}`);
      }
    });
  }
  const webCreate = () => guard(async () => { const name = unwrap(await window.nexo.createBackup()); setMessage(`Copia descargada: ${name}. Guardala en otra unidad o en la nube.`); });
  const webChoose = () => guard(async () => { const summary = unwrap(await window.nexo.inspectBackup()); if (summary) setPlan(summary); });
  const webCancel = () => { window.nexo.discardBackup(); setPlan(null); setError(''); };
  const webApply = () => guard(async () => {
    if (safetyCopy) {
      const saved = await window.nexo.createBackup();
      if (!saved.ok) throw new Error(`No se pudo guardar la copia previa, así que no se restauró nada. ${saved.error || ''}`.trim());
    }
    const restored = unwrap(await window.nexo.applyBackup());
    onRestore?.(restored.data);
    setPlan(null); setUndoInfo({ createdAt: new Date().toISOString() });
    finishAndReload('Copia restaurada. Reiniciando Tramo para aplicar todo…');
  });
  const webUndo = () => guard(async () => {
    const undone = unwrap(await window.nexo.undoRestore());
    if (undone.data) onRestore?.(undone.data);
    setConfirmUndo(false); setUndoInfo(null);
    finishAndReload('Se volvió al espacio de antes. Reiniciando Tramo…');
  });

  return <section className="backup-controls"><h2>Copias de seguridad</h2><p>Incluyen tus carpetas, tareas, notas, enlaces, ideas y archivos. Guardá una copia en otra unidad para protegerte ante una falla del equipo.</p>
    <div className="backup-actions"><button className="primary" disabled={busy} onClick={() => (isWeb ? webCreate() : run('create'))}>Crear copia de seguridad</button><button className="secondary" disabled={busy || Boolean(plan)} onClick={() => (isWeb ? webChoose() : run('restore'))}>Restaurar copia</button></div>
    {isWeb && plan && <div className="backup-plan" role="group" aria-label="Revisá la copia antes de restaurar">
      <h3>Copia del {formatDate(plan.createdAt)}</h3>
      <p>La copia está completa y verificada. Tiene {describe(plan.backup)}{plan.backup.files > 0 ? ` (${formatSize(plan.backup.bytes)})` : ''}.</p>
      <p>Tu espacio actual tiene {describe(plan.current)}.</p>
      <p className="muted">Al restaurar, tu espacio actual se reemplaza por el de la copia. Tus archivos actuales no se borran y podés deshacerlo después.</p>
      <label className="backup-check"><input type="checkbox" checked={safetyCopy} onChange={event => setSafetyCopy(event.target.checked)} />Descargar antes una copia de mi espacio actual</label>
      <div className="backup-actions"><button className="primary" disabled={busy} onClick={webApply}>Restaurar esta copia</button><button className="secondary" disabled={busy} onClick={webCancel}>Cancelar</button></div>
    </div>}
    {isWeb && undoInfo && !plan && <div className="backup-undo">
      {!confirmUndo
        ? <button className="text-button" disabled={busy} onClick={() => setConfirmUndo(true)}>Deshacer la última restauración ({formatDate(undoInfo.createdAt)})</button>
        : <div role="group" aria-label="Confirmar que se deshace la restauración"><p className="warning">Vas a volver al espacio de antes de restaurar. Los cambios hechos desde entonces se pierden.</p><div className="backup-actions"><button className="primary" disabled={busy} onClick={webUndo}>Sí, deshacer</button><button className="secondary" disabled={busy} onClick={() => setConfirmUndo(false)}>No, dejarlo así</button></div></div>}
    </div>}
    {busy && <p role="status">Procesando…</p>}{message && <p className="muted" role="status">{message}</p>}{error && <p className="warning" role="alert">{error}</p>}</section>;
}
