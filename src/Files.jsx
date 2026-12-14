import { useEffect, useState } from 'react';
const MAX_FILE_BYTES = 50 * 1024 * 1024;
const MAX_BATCH_BYTES = 100 * 1024 * 1024;

export default function Files({ projectId, onAddVideo }) {
  const [files, setFiles] = useState([]);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  useEffect(() => {
    let active = true;
    window.nexo.listFiles(projectId).then(result => {
      if (!active) return;
      if (result.ok) setFiles(result.value); else setError(result.error);
    }).catch(() => { if (active) setError('No se pudieron leer los archivos.'); });
    return () => { active = false; };
  }, [projectId]);
  const importFiles = async () => {
    setBusy(true); setError(''); setMessage('');
    try {
      const result = await window.nexo.importFiles(projectId);
      if (!result.ok) throw new Error(result.error);
      if (result.value) { setFiles(result.value); setMessage('Archivos guardados en Tramo.'); }
    } catch (err) { setError(err.message || 'No se pudieron importar los archivos.'); }
    finally { setBusy(false); }
  };
  const importContents = async incoming => {
    const selected = Array.from(incoming || []);
    if (!selected.length || busy) return;
    setBusy(true); setError(''); setMessage('');
    try {
      const total = selected.reduce((sum, file) => sum + file.size, 0);
      if (selected.length > 100) throw new Error('Podés agregar hasta 100 archivos por vez.');
      if (selected.some(file => file.size > MAX_FILE_BYTES)) throw new Error('Cada archivo puede pesar hasta 50 MB.');
      if (total > MAX_BATCH_BYTES) throw new Error('El total de la selección no puede superar los 100 MB.');
      const entries = await Promise.all(selected.map(async file => ({ name: file.name || 'Imagen pegada', bytes: new Uint8Array(await file.arrayBuffer()) })));
      const result = await window.nexo.importDroppedFiles(projectId, entries);
      if (!result.ok) throw new Error(result.error);
      setFiles(result.value);
      setMessage(`${selected.length === 1 ? 'Archivo guardado' : `${selected.length} archivos guardados`} en Tramo.`);
    } catch (err) { setError(err.message || 'No se pudieron guardar los archivos.'); }
    finally { setBusy(false); }
  };
  const onDrop = event => {
    event.preventDefault(); setDragging(false);
    importContents(event.dataTransfer?.files);
  };
  const onPaste = event => {
    const images = Array.from(event.clipboardData?.items || [])
      .filter(item => item.kind === 'file' && item.type.startsWith('image/'))
      .map(item => item.getAsFile()).filter(Boolean);
    if (!images.length) return;
    event.preventDefault();
    importContents(images);
  };
  const exportFile = async id => {
    setBusy(true); setError(''); setMessage('');
    try {
      const result = await window.nexo.exportFile(id);
      if (!result.ok) throw new Error(result.error);
      if (result.value) setMessage('Copia del archivo guardada.');
    } catch (err) { setError(err.message || 'No se pudo guardar la copia.'); }
    finally { setBusy(false); }
  };
  return <section className={`project-files ${dragging ? 'is-dragging' : ''}`} onDragEnter={event => { event.preventDefault(); setDragging(true); }} onDragOver={event => event.preventDefault()} onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget)) setDragging(false); }} onDrop={onDrop} onPaste={onPaste} aria-label="Archivos del proyecto">
    <div className="section-header"><h2>Archivos del proyecto</h2><button className="primary" onClick={importFiles} disabled={busy}>{busy ? 'Procesando…' : '+ Agregar archivos'}</button></div>
    <p className="muted">Soltá archivos acá o pegá una imagen copiada. Tramo guarda una copia local. Hasta 50 MB por archivo.</p>
    {dragging && <div className="file-drop-overlay" aria-live="polite">Soltá para agregar al proyecto</div>}
    {error && <p className="warning" role="alert">{error}</p>}{message && <p className="muted" role="status">{message}</p>}
    {files.length ? files.map(row => <div className="saved-link" key={row.id}><span>{row.name}<small>{row.size < 1024 * 1024 ? `${Math.ceil(row.size / 1024)} KB` : `${(row.size / 1024 / 1024).toFixed(1)} MB`}</small></span><div className="project-file-actions">{onAddVideo && /\.(mp4|m4v|webm|mov|ogv)$/i.test(row.name) && <button className="secondary" disabled={busy} onClick={() => { const linked = onAddVideo(projectId, row); setMessage(linked ? `“${row.name}” quedó vinculado a Videos.` : `“${row.name}” ya está en Videos.`); }}>Agregar a Videos</button>}<button className="secondary" disabled={busy} onClick={() => exportFile(row.id)}>Guardar copia</button></div></div>) : <div className="empty">Todo lo que necesitás, a mano.<span>Agregá documentos, imágenes o material del proyecto.</span></div>}
  </section>;
}
