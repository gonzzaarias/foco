import { useEffect, useMemo, useState } from 'react';
import { MarkdownPreview } from './ProjectNotes';
import './ProjectOverview.css';

// Vista de proyecto en 3 columnas con interfaz emergente:
//   izquierda = estructura (subcarpetas, notas) · centro = ejecución (tareas) · derecha = contexto y estado.
// Una tarjeta solo aparece cuando tiene contenido; con el proyecto vacío, el centro queda solo y centrado.

const BANNER_KEY = 'tramo-project-banner-dismissed';
const COMPACT_KEY = 'tramo-project-compact';
const PAGE_SIZE = 15; // tareas que se ven de entrada; el resto, con «Mostrar más»
const GROUP_SIZE = 8;
const LONG_LIST = 8; // desde acá aparece la barra de búsqueda y vista
const keyOf = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const shift = (key, days) => { const date = new Date(`${key}T12:00:00`); date.setDate(date.getDate() + days); return keyOf(date); };
const domainOf = url => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return url; } };
const sizeOf = bytes => (bytes < 1024 * 1024 ? `${Math.max(1, Math.ceil(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);
const treeIds = (projects, rootId) => {
  const ids = new Set([rootId]);
  let added = true;
  while (added) {
    added = false;
    for (const item of projects) if (item.parentId && ids.has(item.parentId) && !ids.has(item.id)) { ids.add(item.id); added = true; }
  }
  return ids;
};
const parseLines = text => text.split(/\r?\n/).map(line => line.replace(/^\s*(?:[-*•]\s+|\d+\s*[.)]\s+)/, '').trim()).filter(Boolean);

function SubfoldersCard({ subfolders, countFor, filterId, onFilter, openSubfolder, onAdd }) {
  return <section className="po-card po-fade" aria-label="Subcarpetas">
    <div className="po-card-head">
      <div><h3>Subcarpetas</h3><span className="po-count">{subfolders.length}</span></div>
      <button type="button" className="po-icon-button" aria-label="Nueva subcarpeta" title="Nueva subcarpeta" onClick={onAdd}>+</button>
    </div>
    <ul className="po-subfolders">{subfolders.map(sub => <li key={sub.id}>
      <button type="button" className={`po-subfolder ${filterId === sub.id ? 'is-active' : ''}`} aria-pressed={filterId === sub.id} title="Filtrar las tareas por esta subcarpeta" onClick={() => onFilter(filterId === sub.id ? null : sub.id)}>
        <i className={`po-dot ${sub.color || 'sage'}`} aria-hidden="true" /><span>{sub.name}</span><small>{countFor(sub.id)}</small>
      </button>
      <button type="button" className="po-open" aria-label={`Abrir ${sub.name}`} title="Abrir como carpeta" onClick={() => openSubfolder(sub.id)}>→</button>
    </li>)}</ul>
  </section>;
}

function NotesCard({ notes, onChange }) {
  const [activeId, setActiveId] = useState(notes[0]?.id || null);
  const [preview, setPreview] = useState(false);
  const active = notes.find(note => note.id === activeId) || notes[0] || null;
  useEffect(() => { if (!notes.some(note => note.id === activeId)) setActiveId(notes[0]?.id || null); }, [notes, activeId]);
  const update = changes => onChange(notes.map(note => (note.id === active.id ? { ...note, ...changes, updatedAt: new Date().toISOString() } : note)));
  const add = () => {
    const note = { id: window.crypto.randomUUID(), title: `Nota ${notes.length + 1}`, content: '', format: 'md', updatedAt: new Date().toISOString() };
    onChange([...notes, note]); setActiveId(note.id); setPreview(false);
  };
  const remove = () => {
    if (!active || !window.confirm(`¿Eliminar “${active.title || 'Sin título'}”? Esta acción no se puede deshacer.`)) return;
    const rest = notes.filter(note => note.id !== active.id);
    onChange(rest); setActiveId(rest[0]?.id || null); setPreview(false);
  };
  return <section className="po-card po-notes po-fade" aria-label="Notas del proyecto">
    <div className="po-note-tabs-bar">
      <div className="po-note-tabs" role="tablist" aria-label="Notas">{notes.map(note => <button key={note.id} type="button" role="tab" aria-selected={active?.id === note.id} className={`po-note-tab ${active?.id === note.id ? 'is-active' : ''}`} onClick={() => { setActiveId(note.id); setPreview(false); }}>
        <i className={`po-ext ${note.format === 'txt' ? 'txt' : 'md'}`} aria-hidden="true" /><span>{note.title || 'Sin título'}</span><small>.{note.format === 'txt' ? 'txt' : 'md'}</small>
      </button>)}</div>
      <button type="button" className="po-icon-button" aria-label="Nueva nota" title="Nueva nota" onClick={add}>+</button>
    </div>
    {active && <div className="po-note-body">
      <div className="po-note-meta">
        <input className="po-note-title" aria-label="Título de la nota" maxLength={100} value={active.title || ''} onChange={event => update({ title: event.target.value })} />
        <select aria-label="Formato de la nota" value={active.format === 'txt' ? 'txt' : 'md'} onChange={event => { update({ format: event.target.value }); setPreview(false); }}><option value="md">.md</option><option value="txt">.txt</option></select>
        {active.format !== 'txt' && <button type="button" className="po-text-button" aria-pressed={preview} onClick={() => setPreview(value => !value)}>{preview ? 'Editar' : 'Vista previa'}</button>}
        <button type="button" className="po-text-button po-danger" onClick={remove}>Eliminar</button>
      </div>
      {preview && active.format !== 'txt'
        ? <MarkdownPreview value={active.content || ''} />
        : <textarea className="po-note-editor" aria-label="Contenido de la nota" rows={7} maxLength={1000000} value={active.content || ''} placeholder="Escribí ideas rápidas, especificaciones o apuntes…" onChange={event => update({ content: event.target.value })} />}
      <p className="po-saved"><i aria-hidden="true" /> Guardado en este equipo</p>
    </div>}
  </section>;
}

function ContextCard({ links, files, busy, message, onAddLink, onAddFile, onExport, onAddVideo }) {
  const [adding, setAdding] = useState(false);
  const openLink = url => { if (window.nexo?.openExternal) window.nexo.openExternal(url); else window.open(url, '_blank', 'noopener,noreferrer'); };
  const copyLink = url => window.nexo?.copyLink?.(url);
  const total = links.length + files.length;
  return <section className="po-card po-fade" aria-label="Contexto">
    <div className="po-card-head">
      <div><h3>Contexto</h3><span className="po-count">{total}</span></div>
      <button type="button" className="po-text-button po-accent" aria-expanded={adding} onClick={() => setAdding(value => !value)}>+ Agregar</button>
    </div>
    <p className="po-hint">Archivos base y enlaces de referencia del proyecto.</p>
    {adding && <div className="po-add-menu" role="group" aria-label="Qué querés agregar">
      <button type="button" className="po-chip" onClick={() => { setAdding(false); onAddLink(); }}>Enlace web</button>
      <button type="button" className="po-chip" disabled={busy} onClick={() => { setAdding(false); onAddFile(); }}>Archivo del equipo</button>
    </div>}
    {message && <p className="po-hint" role="status">{message}</p>}
    <ul className="po-context">
      {links.map(link => <li key={link.id} className="po-context-item">
        <span className="po-context-icon is-link" aria-hidden="true">🔗</span>
        <span className="po-context-copy"><strong>{link.title}</strong><small>{domainOf(link.url)}</small></span>
        <span className="po-context-actions"><button type="button" aria-label={`Abrir ${link.title}`} onClick={() => openLink(link.url)}>Abrir</button><button type="button" aria-label={`Copiar el enlace de ${link.title}`} onClick={() => copyLink(link.url)}>Copiar</button></span>
      </li>)}
      {files.map(file => <li key={file.id} className="po-context-item">
        <span className="po-context-icon is-file" aria-hidden="true">📄</span>
        <span className="po-context-copy"><strong>{file.name}</strong><small>{(file.name.split('.').pop() || '').toUpperCase()} · {sizeOf(file.size)}</small></span>
        <span className="po-context-actions">
          {onAddVideo && /\.(mp4|m4v|webm|mov|ogv)$/i.test(file.name) && <button type="button" disabled={busy} onClick={() => onAddVideo(file)}>A Videos</button>}
          <button type="button" disabled={busy} aria-label={`Guardar una copia de ${file.name}`} onClick={() => onExport(file.id)}>Guardar copia</button>
        </span>
      </li>)}
    </ul>
  </section>;
}

function ProgressCard({ done, total }) {
  const percent = total ? Math.round(done / total * 100) : 0;
  const circumference = 163.36;
  return <section className="po-card po-fade" aria-label="Progreso">
    <h3>Progreso</h3>
    <div className="po-progress">
      <div className="po-ring" role="img" aria-label={`${percent} % completado`}>
        <svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="26" className="po-ring-track" /><circle cx="32" cy="32" r="26" className="po-ring-fill" strokeDasharray={circumference} strokeDashoffset={circumference * (1 - percent / 100)} /></svg>
        <span>{percent}%</span>
      </div>
      <div><strong>{done} de {total}</strong><small>tareas completadas</small></div>
    </div>
    <div className="po-bar" aria-hidden="true"><i style={{ width: `${percent}%` }} /></div>
  </section>;
}

export default function ProjectOverview({ project, projects, tasks, today, filterId, onFilter, openSubfolder, onPatchProject, onAddSubfolder, onAddLink, onAddTask, renderTasks, onAddVideo }) {
  const [section, setSection] = useState('overview');
  const [bannerHidden, setBannerHidden] = useState(() => { try { return localStorage.getItem(BANNER_KEY) === 'yes'; } catch { return false; } });
  const [files, setFiles] = useState([]);
  const [busy, setBusy] = useState(false);
  const [fileMessage, setFileMessage] = useState('');
  const [mode, setMode] = useState('single');
  const [text, setText] = useState('');
  const [when, setWhen] = useState('none');
  const [pickedDate, setPickedDate] = useState('');
  const [targetId, setTargetId] = useState(filterId || project.id);
  const [query, setQuery] = useState('');
  const [grouping, setGrouping] = useState(null); // null = automático: por subcarpeta si hay muchas tareas
  // Compacta: lo que elija la persona; si nunca eligió, se activa sola con listas largas (más de 15 pendientes).
  const [compactPref, setCompactPref] = useState(() => { try { const saved = localStorage.getItem(COMPACT_KEY); return saved === 'yes' ? true : saved === 'no' ? false : null; } catch { return null; } });
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [collapsed, setCollapsed] = useState({});
  const [groupLimit, setGroupLimit] = useState({});
  const [doneLimit, setDoneLimit] = useState(PAGE_SIZE);
  useEffect(() => { setLimit(PAGE_SIZE); setGroupLimit({}); }, [query, filterId, project.id]);

  useEffect(() => { setTargetId(filterId || project.id); }, [filterId, project.id]);
  useEffect(() => {
    let active = true;
    Promise.resolve(window.nexo?.listFiles?.(project.id)).then(result => { if (active && result?.ok) setFiles(result.value); }).catch(() => {});
    return () => { active = false; };
  }, [project.id]);

  const subfolders = useMemo(() => projects.filter(item => item.parentId === project.id), [projects, project.id]);
  const projectIds = useMemo(() => treeIds(projects, project.id), [projects, project.id]);
  const scopeIds = useMemo(() => (filterId ? treeIds(projects, filterId) : projectIds), [projects, projectIds, filterId]);
  const countFor = id => { const ids = treeIds(projects, id); return tasks.filter(task => ids.has(task.projectId) && !task.done).length; };
  const scoped = tasks.filter(task => scopeIds.has(task.projectId));
  const pending = scoped.filter(task => !task.done);
  const completed = scoped.filter(task => task.done);
  const notes = project.notesList || [];
  const links = project.links || [];
  const hasSubfolders = subfolders.length > 0;
  const hasNotes = notes.length > 0;
  const hasContext = links.length + files.length > 0;
  const hasLeft = hasSubfolders || hasNotes;
  const hasRight = hasContext || scoped.length > 0;
  const layout = hasLeft && hasRight ? 'both' : hasLeft ? 'left' : hasRight ? 'right' : 'none';
  const activeFilter = filterId ? projects.find(item => item.id === filterId) : null;
  const scheduledDate = when === 'today' ? today : when === 'tomorrow' ? shift(today, 1) : when === 'date' ? pickedDate : '';

  const importFile = async () => {
    setBusy(true); setFileMessage('');
    try {
      const result = await window.nexo.importFiles(project.id);
      if (result?.ok && result.value) { setFiles(result.value); setFileMessage('Archivo guardado en Tramo.'); }
      else if (result && !result.ok) setFileMessage(result.error || 'No se pudo guardar el archivo.');
    } catch { setFileMessage('No se pudo guardar el archivo.'); }
    finally { setBusy(false); }
  };
  const exportFile = async id => {
    setBusy(true); setFileMessage('');
    try { const result = await window.nexo.exportFile(id); if (result?.ok && result.value) setFileMessage('Copia del archivo guardada.'); else if (result && !result.ok) setFileMessage(result.error || 'No se pudo guardar la copia.'); }
    catch { setFileMessage('No se pudo guardar la copia.'); }
    finally { setBusy(false); }
  };
  const createFirstNote = () => onPatchProject({ notesList: [...notes, { id: window.crypto.randomUUID(), title: `Nota ${notes.length + 1}`, content: '', format: 'md', updatedAt: new Date().toISOString() }] });
  const dismissBanner = () => { setBannerHidden(true); try { localStorage.setItem(BANNER_KEY, 'yes'); } catch { /* sin almacenamiento: se oculta solo en esta sesión */ } };

  const submit = event => {
    event.preventDefault();
    const titles = mode === 'batch' ? parseLines(text) : [text.trim()].filter(Boolean);
    if (!titles.length) return;
    if (when === 'date' && !pickedDate) return;
    titles.forEach(title => onAddTask(title.slice(0, 200), targetId, scheduledDate));
    setText('');
  };
  const batchCount = mode === 'batch' ? parseLines(text).length : 0;

  const groups = [
    ['Atrasadas', pending.filter(task => task.date && task.date < today)],
    ['Hoy', pending.filter(task => task.date === today)],
    ['Mañana', pending.filter(task => task.date === shift(today, 1))],
    ['Más adelante', pending.filter(task => task.date && task.date > shift(today, 1)).sort((a, b) => a.date.localeCompare(b.date))],
    ['Sin fecha', pending.filter(task => !task.date)],
  ];

  const compact = compactPref ?? pending.length > 15;
  const query_ = query.trim().toLowerCase();
  const visible = query_ ? pending.filter(task => task.title.toLowerCase().includes(query_)) : pending;
  const parentOf = new Map(projects.map(item => [item.id, item.parentId]));
  const topOf = id => { let current = id; while (current && current !== project.id && parentOf.get(current) !== project.id) current = parentOf.get(current); return current && current !== project.id ? current : project.id; };
  const groupedMode = hasSubfolders && !filterId && (grouping ?? (pending.length > 10 ? 'folder' : 'list')) === 'folder';
  const folderGroups = [project, ...subfolders].map(item => [item.id, item.id === project.id ? 'General' : item.name, visible.filter(task => topOf(task.projectId) === item.id)]).filter(([, , list]) => list.length);
  const toggleCompact = () => { const next = !compact; setCompactPref(next); try { localStorage.setItem(COMPACT_KEY, next ? 'yes' : 'no'); } catch { /* se recuerda solo en esta sesión */ } };
  const moreButton = (hidden, onClick) => <button type="button" className="po-more" onClick={onClick}>Mostrar {Math.min(PAGE_SIZE, hidden)} más <span>· quedan {hidden}</span></button>;
  const toolbar = (pending.length > LONG_LIST || query) ? <div className="po-toolbar">
    <input type="search" className="po-search" aria-label="Buscar tareas del proyecto" placeholder="Buscar tareas…" value={query} onChange={event => setQuery(event.target.value)} />
    {hasSubfolders && !filterId && <div className="po-mode" role="group" aria-label="Cómo ver las tareas">
      <button type="button" aria-pressed={!groupedMode} className={!groupedMode ? 'is-active' : ''} onClick={() => setGrouping('list')}>Lista</button>
      <button type="button" aria-pressed={groupedMode} className={groupedMode ? 'is-active' : ''} onClick={() => setGrouping('folder')}>Por subcarpeta</button>
    </div>}
    <button type="button" className={`po-chip ${compact ? 'is-active' : ''}`} aria-pressed={compact} onClick={toggleCompact}>Compacta</button>
    <span className="po-result" role="status">{query ? `${visible.length} de ${pending.length}` : `${pending.length} pendientes`}</span>
  </div> : null;
  const emptyList = query
    ? <div className="po-empty"><strong>Nada coincide con «{query.trim()}».</strong><span>Probá con otra palabra.</span></div>
    : <div className="po-empty"><strong>Todo despejado por acá.</strong><span>Agregá una tarea cuando la necesites.</span></div>;
  const overviewList = !visible.length ? emptyList
    : groupedMode ? <div className="po-groups">{folderGroups.map(([id, label, list]) => {
      const open = !collapsed[id]; const shown = groupLimit[id] || GROUP_SIZE;
      return <section key={id} className="po-group" aria-label={label}>
        <button type="button" className="po-group-head" aria-expanded={open} onClick={() => setCollapsed(current => ({ ...current, [id]: open }))}><span className="po-group-chevron" aria-hidden="true">{open ? '▾' : '▸'}</span>{label}<span className="po-count">{list.length}</span></button>
        {open && <>{renderTasks(list.slice(0, shown))}{list.length > shown && moreButton(list.length - shown, () => setGroupLimit(current => ({ ...current, [id]: shown + PAGE_SIZE })))}</>}
      </section>;
    })}</div>
    : <>{renderTasks(visible.slice(0, limit))}{visible.length > limit && moreButton(visible.length - limit, () => setLimit(current => current + PAGE_SIZE))}</>;

  const taskArea = <div className={`po-tasklist ${compact ? 'is-compact' : ''}`}>
    {section === 'overview' && toolbar}
    {section === 'overview' ? overviewList
      : <div className="po-schedule">{groups.map(([label, list]) => <section key={label} className="po-card" aria-label={label}><h3>{label} <span className="po-count">{list.length}</span></h3>{list.length ? renderTasks(list) : <p className="po-hint">Nada por acá.</p>}</section>)}</div>}
    {section === 'overview' && completed.length > 0 && <details className="po-completed"><summary>Completadas <span className="po-count">{completed.length}</span></summary>{renderTasks(completed.slice(0, doneLimit))}{completed.length > doneLimit && moreButton(completed.length - doneLimit, () => setDoneLimit(current => current + PAGE_SIZE))}</details>}
  </div>;

  return <section className="project-overview" aria-label="Vista general del proyecto">
    <div className="po-tabs" role="tablist" aria-label="Secciones del proyecto">
      <button type="button" role="tab" aria-selected={section === 'overview'} className={section === 'overview' ? 'is-active' : ''} onClick={() => setSection('overview')}>Vista general</button>
      <button type="button" role="tab" aria-selected={section === 'schedule'} className={section === 'schedule' ? 'is-active' : ''} onClick={() => setSection('schedule')}>Cronograma</button>
    </div>

    {section === 'overview' && !bannerHidden && !hasLeft && !hasContext && <div className="po-banner po-fade" role="note">
      <div><strong>Un espacio que crece con tu proyecto</strong><p>Empezá anotando una tarea. Si necesitás orden, sumá subcarpetas, notas <code>.md</code> o archivos de contexto.</p></div>
      <button type="button" className="po-icon-button" aria-label="Ocultar sugerencia" title="Ocultar sugerencia" onClick={dismissBanner}>✕</button>
    </div>}

    <div className={`po-grid is-${layout} ${section === 'schedule' ? 'is-schedule' : ''}`}>
      {section === 'overview' && hasLeft && <div className="po-left">
        {hasSubfolders && <SubfoldersCard subfolders={subfolders} countFor={countFor} filterId={filterId} onFilter={onFilter} openSubfolder={openSubfolder} onAdd={onAddSubfolder} />}
        {hasNotes && <NotesCard notes={notes} onChange={notesList => onPatchProject({ notesList })} />}
      </div>}

      <div className="po-center">
        <div className="po-center-head">
          <div><h2>Un paso a la vez</h2><span className="po-count is-accent">{pending.length}</span>{activeFilter && <span className="po-filter-pill">{activeFilter.name}</span>}</div>
          <div className="po-mode" role="group" aria-label="Modo de creación de tareas del proyecto">
            <button type="button" aria-pressed={mode === 'single'} className={mode === 'single' ? 'is-active' : ''} onClick={() => setMode('single')}>Una tarea</button>
            <button type="button" aria-pressed={mode === 'batch'} className={mode === 'batch' ? 'is-active' : ''} onClick={() => setMode('batch')}>Varias tareas</button>
          </div>
        </div>

        <form className="po-composer" onSubmit={submit}>
          <div className="po-composer-row">
            {mode === 'single'
              ? <input aria-label="Nueva tarea del proyecto" placeholder="¿Qué querés avanzar?…" maxLength={200} value={text} onChange={event => setText(event.target.value)} />
              : <textarea aria-label="Lista de tareas del proyecto" placeholder="Pegá una lista: una tarea por renglón…" rows={4} value={text} onChange={event => setText(event.target.value)} />}
            <button type="submit" className="po-submit" aria-label={mode === 'batch' && batchCount ? `Crear ${batchCount} tareas` : 'Crear tarea'} title="Crear" disabled={mode === 'single' ? !text.trim() : !batchCount}>→</button>
          </div>
          <div className="po-composer-meta">
            <div className="po-schedule-chips" role="group" aria-label="Planificar">
              <span>Planificar:</span>
              <button type="button" aria-pressed={when === 'today'} className={when === 'today' ? 'is-active' : ''} onClick={() => setWhen('today')}>Hoy</button>
              <button type="button" aria-pressed={when === 'tomorrow'} className={when === 'tomorrow' ? 'is-active' : ''} onClick={() => setWhen('tomorrow')}>Mañana</button>
              <input type="date" className={`po-date-input ${when === 'date' ? 'is-active' : ''}`} aria-label="Elegir una fecha" title="Elegir una fecha" min={today} value={pickedDate} onChange={event => { setPickedDate(event.target.value); setWhen(event.target.value ? 'date' : 'none'); }} />
              <button type="button" aria-pressed={when === 'none'} className={when === 'none' ? 'is-active' : ''} onClick={() => setWhen('none')}>Sin fecha</button>
            </div>
            {hasSubfolders && <select aria-label="Subcarpeta de la tarea" value={targetId} onChange={event => setTargetId(event.target.value)}><option value={project.id}>General</option>{subfolders.map(sub => <option key={sub.id} value={sub.id}>{sub.name}</option>)}</select>}
          </div>
        </form>

        {section === 'overview' && (!hasSubfolders || !hasNotes || !hasContext) && <div className="po-discover po-fade" aria-label="Estructurar el proyecto">
          <span>¿Necesitás estructurar más este espacio?</span>
          <div>
            {!hasSubfolders && <button type="button" className="po-chip" onClick={onAddSubfolder}>+ Crear subcarpeta</button>}
            {!hasNotes && <button type="button" className="po-chip" onClick={createFirstNote}>+ Nueva nota .md</button>}
            {!hasContext && <button type="button" className="po-chip" onClick={() => onAddLink()}>+ Archivo o enlace</button>}
          </div>
        </div>}

        {taskArea}
      </div>

      {section === 'overview' && hasRight && <div className="po-right">
        {hasContext && <ContextCard links={links} files={files} busy={busy} message={fileMessage} onAddLink={onAddLink} onAddFile={importFile} onExport={exportFile} onAddVideo={onAddVideo ? file => { const linked = onAddVideo(project.id, file); setFileMessage(linked ? `“${file.name}” quedó vinculado a Videos.` : `“${file.name}” ya está en Videos.`); } : null} />}
        {scoped.length > 0 && <ProgressCard done={completed.length} total={scoped.length} />}
        <details className="po-card po-details">
          <summary>Detalles del proyecto</summary>
          <dl>
            {project.createdAt && <div><dt>Creado el</dt><dd>{new Date(`${project.createdAt}T12:00:00`).toLocaleDateString('es-AR', { day: 'numeric', month: 'short', year: 'numeric' })}</dd></div>}
            <div><dt>Almacenamiento</dt><dd>En este equipo</dd></div>
            <div><dt>Subcarpetas</dt><dd>{subfolders.length}</dd></div>
            <div><dt>Objetivo</dt><dd>{project.description || 'Sin descripción'}</dd></div>
          </dl>
        </details>
      </div>}
    </div>
  </section>;
}
