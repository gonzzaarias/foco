import { useEffect, useMemo, useRef, useState } from 'react';
import './App.css';

const today = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};

const fromKey = key => {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year, month - 1, day, 12);
};

const toKey = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const displayDate = key => fromKey(key).toLocaleDateString('es-AR', { day: 'numeric', month: 'short', year: 'numeric' });

function periodData(period, offset) {
  const now = fromKey(today());
  if (period === 'week') {
    const monday = new Date(now);
    monday.setDate(now.getDate() - ((now.getDay() + 6) % 7) + offset * 7);
    const buckets = Array.from({ length: 7 }, (_, index) => {
      const date = new Date(monday);
      date.setDate(monday.getDate() + index);
      return { key: toKey(date), label: date.toLocaleDateString('es-AR', { weekday: 'short' }) };
    });
    const end = new Date(monday);
    end.setDate(monday.getDate() + 6);
    return { start: toKey(monday), end: toKey(end), label: `${displayDate(toKey(monday))} – ${displayDate(toKey(end))}`, buckets };
  }

  if (period === 'month') {
    const first = new Date(now.getFullYear(), now.getMonth() + offset, 1, 12);
    const last = new Date(first.getFullYear(), first.getMonth() + 1, 0, 12);
    const firstMonday = new Date(first);
    firstMonday.setDate(first.getDate() - ((first.getDay() + 6) % 7));
    const weekCount = Math.ceil((last.getDate() + ((first.getDay() + 6) % 7)) / 7);
    const buckets = Array.from({ length: weekCount }, (_, index) => {
      const weekStart = new Date(firstMonday);
      weekStart.setDate(firstMonday.getDate() + index * 7);
      const weekEnd = new Date(weekStart);
      weekEnd.setDate(weekStart.getDate() + 6);
      const start = weekStart < first ? first : weekStart;
      const end = weekEnd > last ? last : weekEnd;
      return { start: toKey(start), end: toKey(end), label: `Sem ${index + 1}` };
    });
    return { start: toKey(first), end: toKey(last), label: first.toLocaleDateString('es-AR', { month: 'long', year: 'numeric' }), buckets };
  }

  const first = new Date(now.getFullYear() + offset, 0, 1, 12);
  const last = new Date(first.getFullYear(), 11, 31, 12);
  const buckets = Array.from({ length: 12 }, (_, index) => {
    const start = new Date(first.getFullYear(), index, 1, 12);
    const end = new Date(first.getFullYear(), index + 1, 0, 12);
    return { start: toKey(start), end: toKey(end), label: start.toLocaleDateString('es-AR', { month: 'short' }) };
  });
  return { start: toKey(first), end: toKey(last), label: String(first.getFullYear()), buckets };
}

function LearningDialog({ title, onClose, children }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => { if (dialog.open) dialog.close(); };
  }, []);
  return <dialog ref={ref} onCancel={onClose} onClick={event => { if (event.target === ref.current) onClose(); }} aria-labelledby="learning-dialog-title">
    <div className="modal-heading"><h2 id="learning-dialog-title">{title}</h2><button type="button" className="icon-button" onClick={onClose} aria-label="Cerrar">×</button></div>
    {children}
  </dialog>;
}

export default function Learning({ entries, onChange }) {
  const [period, setPeriod] = useState('week');
  const [offset, setOffset] = useState(0);
  const [editor, setEditor] = useState(null);
  const [deleteEntry, setDeleteEntry] = useState(null);
  const selectedPeriod = useMemo(() => periodData(period, offset), [period, offset]);
  const completedInPeriod = useMemo(() => entries
    .filter(entry => entry.completed && entry.completedAt >= selectedPeriod.start && entry.completedAt <= selectedPeriod.end)
    .sort((a, b) => b.completedAt.localeCompare(a.completedAt) || b.createdAt.localeCompare(a.createdAt)), [entries, selectedPeriod]);
  const pending = useMemo(() => entries.filter(entry => !entry.completed).sort((a, b) => b.createdAt.localeCompare(a.createdAt)), [entries]);
  const chartBuckets = selectedPeriod.buckets.map(bucket => ({
    ...bucket,
    count: completedInPeriod.filter(entry => entry.completedAt >= (bucket.start || bucket.key) && entry.completedAt <= (bucket.end || bucket.key)).length,
  }));
  const maxCount = Math.max(1, ...chartBuckets.map(bucket => bucket.count));
  const completedTotal = entries.filter(entry => entry.completed).length;

  const saveEntry = event => {
    event.preventDefault();
    const text = editor.text.trim();
    if (!text) return;
    if (editor.id) {
      onChange(entries.map(entry => entry.id === editor.id ? { ...entry, text } : entry));
    } else {
      onChange([...entries, { id: window.crypto.randomUUID(), text, createdAt: today(), completed: false, completedAt: '' }]);
    }
    setEditor(null);
  };

  const toggleComplete = entry => {
    const completed = !entry.completed;
    onChange(entries.map(item => item.id === entry.id ? { ...item, completed, completedAt: completed ? today() : '' } : item));
  };

  const confirmDelete = () => {
    onChange(entries.filter(entry => entry.id !== deleteEntry.id));
    setDeleteEntry(null);
  };

  const renderEntry = entry => <article className={`learning-entry ${entry.completed ? 'completed' : ''}`} key={entry.id}>
    <label className="learning-check"><input type="checkbox" checked={entry.completed} aria-label={`Marcar aprendizaje como ${entry.completed ? 'pendiente' : 'completado'}`} onChange={() => toggleComplete(entry)} /><span className="learning-check-label">{entry.completed ? 'Aprendido' : 'En proceso'}</span></label>
    <div className="learning-entry-copy"><p>{entry.text}</p><small>{entry.completed ? `Completado el ${displayDate(entry.completedAt)}` : `Agregado el ${displayDate(entry.createdAt)}`}</small></div>
    <div className="learning-entry-actions"><button className="text-button" onClick={() => setEditor({ id: entry.id, text: entry.text })}>Editar</button><button className="learning-remove" aria-label="Eliminar aprendizaje" title="Eliminar aprendizaje" onClick={() => setDeleteEntry(entry)}>×</button></div>
  </article>;

  return <section className="learning-page projects">
    <div className="section-header learning-header"><div><h2>Lo que quiero aprender</h2><p className="muted">Anotá tu próximo aprendizaje y marcá el casillero verde cuando lo logres.</p></div><button className="primary" onClick={() => setEditor({ id: null, text: '' })}>＋ Nuevo aprendizaje</button></div>
    <div className="learning-summary"><span><strong>{completedTotal}</strong> aprendizajes logrados</span><span><strong>{pending.length}</strong> en proceso</span></div>
    <section className="learning-progress" aria-labelledby="learning-progress-title">
      <div className="learning-progress-heading"><div><h3 id="learning-progress-title">Tu recorrido</h3><p>{completedInPeriod.length} aprendizajes completados en este período</p></div><div className="learning-periods" role="group" aria-label="Filtrar gráfico por período">{[['week', 'Semana'], ['month', 'Mes'], ['year', 'Año']].map(([value, label]) => <button key={value} className={period === value ? 'active' : ''} aria-pressed={period === value} onClick={() => { setPeriod(value); setOffset(0); }}>{label}</button>)}</div></div>
      <div className="learning-period-nav"><button className="secondary" aria-label="Período anterior" onClick={() => setOffset(value => value - 1)}>‹</button><strong>{selectedPeriod.label}</strong><button className="secondary" aria-label="Período siguiente" disabled={offset === 0} onClick={() => setOffset(value => Math.min(0, value + 1))}>›</button></div>
      <div className="learning-chart" role="img" aria-label={`Gráfico de aprendizajes completados por ${period === 'week' ? 'día' : period === 'month' ? 'semana' : 'mes'} para ${selectedPeriod.label}`}>
        {chartBuckets.map((bucket, index) => <div className="learning-chart-column" key={`${bucket.label}-${index}`} title={`${bucket.label}: ${bucket.count} completados`}><span>{bucket.count || ''}</span><div className="learning-chart-track"><div className="learning-chart-bar" style={{ height: `${bucket.count ? Math.max(8, bucket.count / maxCount * 100) : 0}%` }} /></div><small>{bucket.label}</small></div>)}
      </div>
    </section>
    {pending.length > 0 && <section className="learning-list"><div className="section-header"><h3>En proceso <span className="badge">{pending.length}</span></h3></div><div className="learning-entries">{pending.map(renderEntry)}</div></section>}
    <section className="learning-list"><div className="section-header"><h3>Aprendido en este período <span className="badge">{completedInPeriod.length}</span></h3></div>{completedInPeriod.length ? <div className="learning-entries">{completedInPeriod.map(renderEntry)}</div> : <div className="empty">Todavía no hay aprendizajes completados en este período.<span>Cuando completes uno, aparecerá acá y en el gráfico.</span></div>}</section>
    {editor && <LearningDialog title={editor.id ? 'Editar aprendizaje' : 'Nuevo aprendizaje'} onClose={() => setEditor(null)}><form className="modal-form" onSubmit={saveEntry}><label>¿Qué querés aprender?<textarea autoFocus required maxLength={4000} rows={6} value={editor.text} onChange={event => setEditor(current => ({ ...current, text: event.target.value }))} placeholder="Escribí un tema, habilidad o algo que quieras entender…" /></label><div className="modal-actions"><button type="button" className="secondary" onClick={() => setEditor(null)}>Cancelar</button><button className="primary" type="submit">{editor.id ? 'Guardar cambios' : 'Agregar'}</button></div></form></LearningDialog>}
    {deleteEntry && <LearningDialog title="Eliminar aprendizaje" onClose={() => setDeleteEntry(null)}><div className="confirm-copy"><p>¿Querés eliminar este aprendizaje?</p><p className="delete-preview">{deleteEntry.text}</p></div><div className="modal-actions"><button className="secondary" onClick={() => setDeleteEntry(null)}>Cancelar</button><button className="danger-button" onClick={confirmDelete}>Eliminar</button></div></LearningDialog>}
  </section>;
}
