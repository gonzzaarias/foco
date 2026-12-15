import { useEffect, useRef, useState } from 'react';
import './ProjectNotes.css';

const NOTES_INTRO_KEY = 'foco-project-notes-intro-seen-v1';
const introWasSeen = () => { try { return localStorage.getItem(NOTES_INTRO_KEY) === 'true'; } catch { return false; } };

function inlineMarkdown(text, keyPrefix) {
  const pattern = /(\[[^\]]+\]\(https?:\/\/[^)\s]+\)|\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g;
  return text.split(pattern).map((part, index) => {
    const key = `${keyPrefix}-${index}`;
    if (/^\[[^\]]+\]\(https?:\/\/[^)\s]+\)$/.test(part)) {
      const match = part.match(/^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/);
      return <a key={key} href={match[2]} target="_blank" rel="noreferrer">{match[1]}</a>;
    }
    if (part.startsWith('**') && part.endsWith('**')) return <strong key={key}>{part.slice(2, -2)}</strong>;
    if (part.startsWith('*') && part.endsWith('*')) return <em key={key}>{part.slice(1, -1)}</em>;
    if (part.startsWith('`') && part.endsWith('`')) return <code key={key}>{part.slice(1, -1)}</code>;
    return part;
  });
}

function splitTableRow(row) {
  let value = row.trim();
  if (value.startsWith('|')) value = value.slice(1);
  if (value.endsWith('|') && !value.endsWith('\\|')) value = value.slice(0, -1);
  const cells = []; let cell = ''; let escaped = false;
  for (const character of value) {
    if (escaped) { cell += character; escaped = false; }
    else if (character === '\\') escaped = true;
    else if (character === '|') { cells.push(cell.trim()); cell = ''; }
    else cell += character;
  }
  cells.push(cell.trim());
  return cells;
}

export function MarkdownPreview({ value }) {
  const lines = value.split('\n');
  const blocks = [];
  let list = null;
  let code = null;
  const flushList = () => {
    if (!list) return;
    const Tag = list.type === 'ordered' ? 'ol' : 'ul';
    blocks.push(<Tag key={`list-${blocks.length}`}>{list.items.map((item, index) => <li key={index}>{inlineMarkdown(item, `li-${index}`)}</li>)}</Tag>);
    list = null;
  };
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (line.trim().startsWith('```')) {
      flushList();
      if (code) { blocks.push(<pre key={`code-${index}`}><code>{code.join('\n')}</code></pre>); code = null; }
      else code = [];
      continue;
    }
    if (code) { code.push(line); continue; }
    const cells = splitTableRow(line);
    const separator = lines[index + 1] ? splitTableRow(lines[index + 1]) : [];
    const isTable = cells.length > 1 && separator.length === cells.length && separator.every(cell => /^:?-{3,}:?$/.test(cell));
    if (isTable) {
      flushList();
      const alignments = separator.map(cell => cell.startsWith(':') && cell.endsWith(':') ? 'center' : cell.endsWith(':') ? 'right' : cell.startsWith(':') ? 'left' : 'left');
      const rows = [];
      index += 2;
      while (index < lines.length && lines[index].includes('|') && lines[index].trim()) {
        rows.push(splitTableRow(lines[index]));
        index += 1;
      }
      index -= 1;
      blocks.push(<div className="project-note-table-wrap" key={`table-${index}`}><table className="project-note-table"><thead><tr>{cells.map((cell, cellIndex) => <th key={cellIndex} style={{ textAlign: alignments[cellIndex] }}>{inlineMarkdown(cell, `th-${index}-${cellIndex}`)}</th>)}</tr></thead><tbody>{rows.map((row, rowIndex) => <tr key={rowIndex}>{cells.map((_, cellIndex) => <td key={cellIndex} style={{ textAlign: alignments[cellIndex] }}>{inlineMarkdown(row[cellIndex] || '', `td-${index}-${rowIndex}-${cellIndex}`)}</td>)}</tr>)}</tbody></table></div>);
      continue;
    }
    if (!line.trim()) { flushList(); continue; }
    const item = line.match(/^\s*([-*]|\d+\.)\s+(.*)$/);
    if (item) {
      const type = /^\d/.test(item[1]) ? 'ordered' : 'unordered';
      if (!list || list.type !== type) { flushList(); list = { type, items: [] }; }
      list.items.push(item[2]);
      continue;
    }
    flushList();
    const heading = line.match(/^(#{1,3})\s+(.+)$/);
    if (heading) {
      const Tag = `h${heading[1].length}`;
      blocks.push(<Tag key={`heading-${index}`}>{inlineMarkdown(heading[2], `heading-${index}`)}</Tag>);
    } else if (/^>\s?/.test(line)) blocks.push(<blockquote key={`quote-${index}`}>{inlineMarkdown(line.replace(/^>\s?/, ''), `quote-${index}`)}</blockquote>);
    else if (/^\s*([-*_])\s*\1\s*\1\s*$/.test(line)) blocks.push(<hr key={`hr-${index}`} />);
    else blocks.push(<p key={`paragraph-${index}`}>{inlineMarkdown(line, `paragraph-${index}`)}</p>);
  }
  flushList();
  if (code) blocks.push(<pre key="code-open"><code>{code.join('\n')}</code></pre>);
  return <div className="project-note-preview">{blocks.length ? blocks : <p className="muted">La vista previa aparecerá acá.</p>}</div>;
}

function htmlTableToMarkdown(html) {
  if (!html || !window.DOMParser) return '';
  const documentCopy = new DOMParser().parseFromString(html, 'text/html');
  const tables = Array.from(documentCopy.querySelectorAll('table'));
  return tables.map(table => {
    const rows = Array.from(table.querySelectorAll('tr')).map(row => Array.from(row.querySelectorAll('th,td')).map(cell => (cell.innerText || cell.textContent || '').replace(/\s*\n\s*/g, ' ').trim().replace(/\\/g, '\\\\').replace(/\|/g, '\\|'))).filter(row => row.length);
    if (!rows.length) return '';
    const width = Math.max(...rows.map(row => row.length));
    const padded = rows.map(row => Array.from({ length: width }, (_, index) => row[index] || ''));
    return [`| ${padded[0].join(' | ')} |`, `| ${padded[0].map(() => '---').join(' | ')} |`, ...padded.slice(1).map(row => `| ${row.join(' | ')} |`)].join('\n');
  }).filter(Boolean).join('\n\n');
}

function tabSeparatedToMarkdown(text) {
  const rows = text.trim().split(/\r?\n/).map(row => row.split('\t').map(cell => cell.trim().replace(/\\/g, '\\\\').replace(/\|/g, '\\|')));
  if (rows.length < 2 || rows.some(row => row.length < 2)) return '';
  const width = Math.max(...rows.map(row => row.length));
  const padded = rows.map(row => Array.from({ length: width }, (_, index) => row[index] || ''));
  return [`| ${padded[0].join(' | ')} |`, `| ${padded[0].map(() => '---').join(' | ')} |`, ...padded.slice(1).map(row => `| ${row.join(' | ')} |`)].join('\n');
}

function MarkdownGuide() {
  return <div className="project-note-guide"><div><code># Título</code><span>Encabezado</span></div><div><code>- Elemento</code><span>Lista</span></div><div><code>**texto**</code><span><strong>Negrita</strong></span></div><div><code>*texto*</code><span><em>Cursiva</em></span></div><div><code>`código`</code><span>Código</span></div><div><code>[Tramo](https://...)</code><span>Enlace web</span></div><p className="muted">Para un bloque de código, rodealo con tres acentos graves.</p></div>;
}

export default function ProjectNotes({ notes = [], onChange }) {
  const [activeId, setActiveId] = useState(notes[0]?.id || null);
  const [showPreview, setShowPreview] = useState(false);
  const [navPinned, setNavPinned] = useState(false);
  const [dialogMode, setDialogMode] = useState(() => introWasSeen() ? null : 'intro');
  const introDialogRef = useRef(null);
  const guideDialogRef = useRef(null);
  const active = notes.find(note => note.id === activeId) || notes[0] || null;
  useEffect(() => {
    if (!notes.some(note => note.id === activeId)) setActiveId(notes[0]?.id || null);
  }, [notes, activeId]);
  useEffect(() => {
    const dialog = dialogMode === 'intro' ? introDialogRef.current : dialogMode === 'guide' ? guideDialogRef.current : null;
    [introDialogRef.current, guideDialogRef.current].forEach(item => { if (item?.open && item !== dialog) item.close(); });
    if (dialog && !dialog.open) dialog.showModal();
  }, [dialogMode]);

  const updateNote = changes => onChange(notes.map(note => note.id === active.id ? { ...note, ...changes, updatedAt: new Date().toISOString() } : note));
  const addNote = () => {
    const note = { id: window.crypto.randomUUID(), title: `Nota ${notes.length + 1}`, content: '', format: 'md', updatedAt: new Date().toISOString() };
    onChange([...notes, note]);
    setActiveId(note.id);
    setShowPreview(false);
  };
  const closeIntro = () => {
    try { localStorage.setItem(NOTES_INTRO_KEY, 'true'); } catch { /* La bienvenida se limita a esta sesión si el almacenamiento no está disponible. */ }
    setDialogMode(null);
  };
  const handleNotePaste = event => {
    if (active.format !== 'md') return;
    const clipboard = event.clipboardData;
    const plain = clipboard.getData('text/plain');
    const converted = htmlTableToMarkdown(clipboard.getData('text/html')) || tabSeparatedToMarkdown(plain);
    const markdownTable = /^\s*\|.+\|\s*\r?\n\s*\|?\s*:?-{3,}/m.test(plain);
    const pasted = converted || (markdownTable ? plain : '');
    if (!pasted) return;
    event.preventDefault();
    const textarea = event.currentTarget;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const content = active.content || '';
    const prefix = content.slice(0, start);
    const suffix = content.slice(end);
    const separatorBefore = prefix && !prefix.endsWith('\n') ? '\n\n' : '';
    const separatorAfter = suffix && !suffix.startsWith('\n') ? '\n\n' : '';
    updateNote({ content: `${prefix}${separatorBefore}${pasted}${separatorAfter}${suffix}` });
    setShowPreview(true);
  };  const deleteNote = () => {
    if (!active || !window.confirm(`¿Eliminar “${active.title || 'Sin título'}”? Esta acción no se puede deshacer.`)) return;
    const remaining = notes.filter(note => note.id !== active.id);
    onChange(remaining);
    setActiveId(remaining[0]?.id || null);
    setShowPreview(false);
  };

  return <section className="project-notes" aria-label="Notas del proyecto">
    <aside className={`project-notes-nav-sidebar ${navPinned ? 'pinned' : ''}`} aria-label="Navegación de notas">
      <button type="button" className="project-notes-nav-toggle" aria-label={navPinned ? 'Contraer navegación de notas' : 'Expandir navegación de notas'} aria-expanded={navPinned} onClick={() => setNavPinned(value => !value)}><span className="project-notes-nav-icon" aria-hidden="true">≡</span><span className="project-notes-nav-label">Notas</span><span className="project-notes-nav-count">{notes.length}</span></button>
      <div className="project-notes-nav-list">{notes.length ? notes.map(note => <button key={note.id} type="button" title={note.title || 'Sin título'} aria-current={active?.id === note.id ? 'page' : undefined} className={`project-notes-nav-item ${active?.id === note.id ? 'active' : ''}`} onClick={() => { setActiveId(note.id); setShowPreview(false); }}><span className="project-notes-nav-initial">{(note.title || '?').trim().charAt(0).toUpperCase()}</span><span className="project-notes-nav-item-title">{note.title || 'Sin título'}</span><span className="project-notes-nav-format">{note.format === 'md' ? 'MD' : 'TXT'}</span></button>) : <p className="project-notes-nav-empty">Todavía no hay notas.</p>}</div>
      <button type="button" className="project-notes-new-button" aria-label="Nueva nota" onClick={addNote}><span className="project-notes-new-plus">+</span><span className="project-notes-nav-label">Nueva nota</span></button>
    </aside>
    <div className="project-notes-main">    {active ? <div className="project-note-editor">
      <div className="project-note-toolbar"><label className="project-note-title-label"><span className="project-note-sr-only">Título de la nota</span><input aria-label="Título de la nota" maxLength={100} value={active.title || ''} onChange={event => updateNote({ title: event.target.value })} placeholder="Nota sin título" /></label><div className="project-note-toolbar-actions"><div className="project-note-format" role="group" aria-label="Formato de escritura"><button type="button" aria-pressed={active.format === 'md'} className={active.format === 'md' ? 'active' : ''} onClick={() => { updateNote({ format: 'md' }); setShowPreview(false); }}>Markdown</button><button type="button" aria-pressed={active.format === 'txt'} className={active.format === 'txt' ? 'active' : ''} onClick={() => { updateNote({ format: 'txt' }); setShowPreview(false); }}>TXT</button></div>{active.format === 'md' && <button type="button" className="secondary project-note-preview-toggle" aria-pressed={showPreview} onClick={() => setShowPreview(value => !value)}>{showPreview ? 'Editar texto' : 'Vista previa'}</button>}<button type="button" className="secondary project-note-help" onClick={() => setDialogMode('guide')}>Guía</button><button type="button" className="secondary project-note-delete" onClick={deleteNote}>Eliminar</button></div></div>
      {showPreview && active.format === 'md' ? <MarkdownPreview value={active.content || ''} /> : <textarea className="project-note-content" aria-label="Contenido de la nota" maxLength={1000000} value={active.content || ''} onChange={event => updateNote({ content: event.target.value })} onPaste={handleNotePaste} placeholder={active.format === 'md' ? 'Escribí tu nota… Usá # para un título o - para una lista.' : 'Escribí una nota de texto plano…'} spellCheck />}
      <p className="project-note-save-status">Los cambios se guardan en este equipo.</p>
    </div> : <div className="project-note-welcome"><span className="project-note-welcome-mark">✎</span><h3>Un espacio para tus apuntes</h3><p>Creá varias notas y elegí el formato que prefieras.</p></div>}
    </div>
    <dialog ref={introDialogRef} className="project-note-dialog project-note-intro" onCancel={event => { event.preventDefault(); closeIntro(); }} onClick={event => { if (event.target === introDialogRef.current) closeIntro(); }}>
      <div className="project-note-dialog-heading"><div><span className="project-note-dialog-kicker">NOTAS DEL PROYECTO</span><h2>Un lugar para ordenar tus ideas</h2></div><button type="button" className="icon-button" aria-label="Cerrar" onClick={closeIntro}>×</button></div>
      <p className="project-note-intro-copy">Guardá apuntes separados dentro de cada proyecto. Podés crear todas las notas que necesites, cambiar entre Markdown y TXT desde el editor y volver a esta guía cuando quieras.</p>
      <div className="project-note-intro-points"><span>Una nota por tema o avance.</span><span>Elegí el formato desde la nota.</span><span>Se guarda localmente en este equipo.</span></div>
      <div className="project-note-dialog-actions"><button type="button" className="secondary" onClick={() => { closeIntro(); setDialogMode('guide'); }}>Ver guía breve</button><button type="button" className="primary" onClick={closeIntro}>Empezar</button></div>
    </dialog>
    <dialog ref={guideDialogRef} className="project-note-dialog project-note-help-dialog" onCancel={event => { event.preventDefault(); setDialogMode(null); }} onClick={event => { if (event.target === guideDialogRef.current) setDialogMode(null); }}>
      <div className="project-note-dialog-heading"><div><span className="project-note-dialog-kicker">AYUDA</span><h2>Guía breve</h2></div><button type="button" className="icon-button" aria-label="Cerrar" onClick={() => setDialogMode(null)}>×</button></div><MarkdownGuide /><div className="project-note-dialog-actions"><button type="button" className="primary" onClick={() => setDialogMode(null)}>Cerrar</button></div>
    </dialog>
  </section>;
}
