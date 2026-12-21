import { useEffect, useMemo, useRef, useState } from 'react';
import './Pomodoro.css';

const makeId = () => window.crypto.randomUUID();
const PRIORITIES = [
  ['high', 'Alta'],
  ['medium', 'Media'],
  ['low', 'Baja'],
  ['none', 'Normal'],
];

function Pomodoro({ date, settings, blocks, tasks = [], tasksModeEnabled = false, onSettingsChange, onBlocksChange, onTaskToggle, onUntrackedFocus }) {
  const [phase, setPhase] = useState('focus');
  const [cycleNumber, setCycleNumber] = useState(1);
  const [remaining, setRemaining] = useState(settings.focusMinutes * 60);
  const [running, setRunning] = useState(false);
  const [deadline, setDeadline] = useState(null);
  const [notice, setNotice] = useState('');
  const [undoId, setUndoId] = useState('');
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [priority, setPriority] = useState('none');
  const [selectedTaskId, setSelectedTaskId] = useState('');
  const [miniOpen, setMiniOpen] = useState(false);
  const audioRef = useRef(null);
  const lastMiniState = useRef('');
  const undoTimeout = useRef(null);
  const focusSessionTaskId = useRef('');
  const blocksRef = useRef(blocks);
  const onBlocksChangeRef = useRef(onBlocksChange);
  const onUntrackedFocusRef = useRef(onUntrackedFocus);
  onUntrackedFocusRef.current = onUntrackedFocus;
  blocksRef.current = blocks;
  onBlocksChangeRef.current = onBlocksChange;
  const lastDuration = useRef(phase === 'focus' ? settings.focusMinutes : settings.breakMinutes);

  const todayBlocks = useMemo(() => blocks.filter(block => block.date === date), [blocks, date]);
  const taskBlocks = todayBlocks.filter(block => Boolean(block.taskId));
  const visibleBlocks = settings.mode === 'tasks' ? taskBlocks : todayBlocks;
  const activeBlocks = visibleBlocks.filter(block => !block.done);
  const currentBlock = activeBlocks[0];
  const durationForPhase = phase === 'focus' ? settings.focusMinutes : settings.breakMinutes;
  const linkedTaskIds = useMemo(() => new Set(todayBlocks.map(block => block.taskId).filter(Boolean)), [todayBlocks]);
  const unfinishedTasks = useMemo(() => tasks.filter(task => !task.done && !linkedTaskIds.has(task.id)), [tasks, linkedTaskIds]);

  useEffect(() => {
    const task = settings.showTaskInWidget ? currentBlock?.title || '' : '';
    const theme = document.querySelector('.app')?.dataset.theme || 'default';
    const total = durationForPhase * 60;
    const serialized = JSON.stringify({ phase, remaining, total, running, task, theme });
    if (serialized === lastMiniState.current) return;
    lastMiniState.current = serialized;
    window.nexo?.updatePomodoroMini?.({ phase, remaining, total, running, task, theme });
  }, [phase, remaining, running, currentBlock, settings.showTaskInWidget, durationForPhase]);

  // El botón de pausa/inicio del widget compacto llega como un evento; usa siempre la última versión.
  const toggleFromMini = useRef(() => {});
  useEffect(() => {
    const unsubscribe = window.nexo?.onPomodoroToggle?.(() => toggleFromMini.current());
    return () => unsubscribe?.();
  }, []);

  useEffect(() => {
    const unsubscribe = window.nexo?.onPomodoroMiniClosed?.(() => setMiniOpen(false));
    return () => unsubscribe?.();
  }, []);

  useEffect(() => () => window.clearTimeout(undoTimeout.current), []);

  useEffect(() => {
    if (lastDuration.current === durationForPhase) return;
    lastDuration.current = durationForPhase;
    if (!running) setRemaining(durationForPhase * 60);
  }, [durationForPhase, running]);

  useEffect(() => {
    if (!running || !deadline) return undefined;
    const update = () => {
      const seconds = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setRemaining(seconds);
      if (seconds === 0) {
        const finishedPhase = phase;
        // En Por tareas, la cantidad la define la lista elegida; blockCount solo aplica a Por bloques.
        const finiteCycles = settings.mode === 'blocks';
        const cycleLimit = Math.max(1, Number(settings.blockCount) || 5);
        if (finishedPhase === 'break' && finiteCycles && cycleNumber >= cycleLimit) {
          setRunning(false);
          setDeadline(null);
          setPhase('focus');
          setRemaining(settings.focusMinutes * 60);
          setNotice(`Terminaste los ${cycleLimit} bloques. Reiniciá para empezar desde 1/${cycleLimit}.`);
          try { if (!audioRef.current) audioRef.current = new Audio(`${process.env.PUBLIC_URL || ''}/pomodoro-finish.mp3`); audioRef.current.currentTime = 0; audioRef.current.play().catch(() => {}); } catch {}
          return;
        }
        const nextPhase = finishedPhase === 'focus' ? 'break' : 'focus';
        if (finishedPhase === 'focus' && settings.mode === 'tasks' && focusSessionTaskId.current) {
          const countedTaskId = focusSessionTaskId.current;
          // Si el bloque ya no está en pantalla (su tarea quedó protegida y bloqueada), la sesión se guarda en una cola en memoria.
          if (!blocksRef.current.some(block => block.id === countedTaskId)) onUntrackedFocusRef.current?.(countedTaskId);
          onBlocksChangeRef.current(blocksRef.current.map(block => block.id === countedTaskId
            ? { ...block, concentrationSessions: (Number(block.concentrationSessions) || 0) + 1 }
            : block));
        }
        if (finishedPhase === 'break' && finiteCycles) setCycleNumber(current => Math.min(cycleLimit, current + 1));
        setPhase(nextPhase);
        if (nextPhase === 'focus' && settings.mode === 'tasks') focusSessionTaskId.current = currentBlock?.id || '';
        const nextDuration = (nextPhase === 'focus' ? settings.focusMinutes : settings.breakMinutes) * 60;
        setRemaining(nextDuration);
        setDeadline(Date.now() + nextDuration * 1000);
        setRunning(true);
        setNotice(finishedPhase === 'focus' ? 'Terminó la concentración. Empezó el descanso automáticamente.' : 'Terminó el descanso. Empezó otro bloque automáticamente.');
        try {
          if (!audioRef.current) audioRef.current = new Audio(`${process.env.PUBLIC_URL || ''}/pomodoro-finish.mp3`);
          audioRef.current.currentTime = 0;
          audioRef.current.play().catch(() => {});
        } catch {}
      }
    };
    update();
    const interval = window.setInterval(update, 250);
    return () => window.clearInterval(interval);
  }, [running, deadline, phase, settings.focusMinutes, settings.breakMinutes, settings.mode, settings.blockCount, cycleNumber, currentBlock]);

  const formatTime = seconds => `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
  const start = () => {
    if (['blocks', 'tasks'].includes(settings.mode) && phase === 'focus' && !currentBlock) {
      setNotice(settings.mode === 'tasks' ? 'Elegí una tarea pendiente para iniciar.' : 'Agregá una tarea para iniciar un bloque de concentración.');
      return;
    }
    if (!remaining) setRemaining(durationForPhase * 60);
    const seconds = remaining || durationForPhase * 60;
    if (phase === 'focus' && settings.mode === 'tasks') focusSessionTaskId.current = currentBlock?.id || '';
    setDeadline(Date.now() + seconds * 1000);
    setRunning(true);
    setNotice('');
  };

  const pause = () => {
    if (deadline) setRemaining(Math.max(0, Math.ceil((deadline - Date.now()) / 1000)));
    setRunning(false);
    setDeadline(null);
    setNotice('Temporizador pausado.');
  };

  const reset = () => {
    setRunning(false);
    setDeadline(null);
    setPhase('focus');
    setCycleNumber(1);
    focusSessionTaskId.current = currentBlock?.id || '';
    setRemaining(settings.focusMinutes * 60);
    setNotice('');
  };

  toggleFromMini.current = () => (running ? pause() : start());

  const addBlock = event => {
    event.preventDefault();
    if (!title.trim()) return;
    onBlocksChange([...blocks, { id: makeId(), date, title: title.trim(), note: note.trim(), priority, done: false }]);
    setTitle('');
    setNote('');
    setPriority('none');
    setNotice('');
  };

  const addSavedTask = event => {
    event.preventDefault();
    const task = unfinishedTasks.find(item => String(item.id) === selectedTaskId);
    if (!task) return;
    onBlocksChange([...blocks, { id: makeId(), date, title: task.title, note: '', priority: task.priority || 'none', done: false, taskId: task.id }]);
    setSelectedTaskId('');
    setNotice('La tarea guardada se agregó a los bloques de hoy.');
  };

  const completeBlock = id => {
    const completedBlock = blocks.find(block => block.id === id);
    onBlocksChange(blocks.map(block => block.id === id ? { ...block, done: true } : block));
    if (completedBlock?.taskId) onTaskToggle?.(completedBlock.taskId);
    window.clearTimeout(undoTimeout.current);
    setUndoId(id);
    undoTimeout.current = window.setTimeout(() => setUndoId(''), 6000);
  };

  const undoComplete = () => {
    const restoredBlock = blocks.find(block => block.id === undoId);
    onBlocksChange(blocks.map(block => block.id === undoId ? { ...block, done: false } : block));
    if (restoredBlock?.taskId) onTaskToggle?.(restoredBlock.taskId);
    window.clearTimeout(undoTimeout.current);
    setUndoId('');
    setNotice('La tarea volvió a la lista.');
  };

  const deleteBlock = id => onBlocksChange(blocks.filter(block => block.id !== id));

  return <section className="pomodoro-page" aria-label="Pomodoro">
    <div className="pomodoro-settings">
      <div className="pomodoro-setting-copy">
        <h2>Tu forma de concentrarte</h2>
        <p>Elegí si el reloj trabaja por su cuenta o acompaña una tarea a la vez.</p>
      </div>
      <div className="pomodoro-mode" role="group" aria-label="Modo de Pomodoro">
        {['normal', 'blocks', ...(tasksModeEnabled ? ['tasks'] : [])].map(mode => { const label = { normal: 'Normal', blocks: 'Por bloques', tasks: 'Por tareas' }[mode]; return <button key={mode} type="button" className={settings.mode === mode ? 'active' : ''} aria-pressed={settings.mode === mode} onClick={() => onSettingsChange({ ...settings, mode })}>{label}</button>; })}
      </div>
      <div className="pomodoro-durations">
        {settings.mode === 'blocks' && <label>Bloques<input type="number" min="1" max="20" value={settings.blockCount || 5} aria-label="Bloques" onChange={event => onSettingsChange({ ...settings, blockCount: Math.max(1, Math.min(20, Number(event.target.value) || 1)) })} /></label>}
        <label>Concentración<input type="number" min="1" max="1440" value={settings.focusMinutes} aria-label="Minutos de concentración" onChange={event => onSettingsChange({ ...settings, focusMinutes: Math.max(1, Math.min(1440, Number(event.target.value) || 1)) })} /></label>
        <label>Descanso<input type="number" min="1" max="1440" value={settings.breakMinutes} aria-label="Minutos de descanso" onChange={event => onSettingsChange({ ...settings, breakMinutes: Math.max(1, Math.min(1440, Number(event.target.value) || 1)) })} /></label>
      </div>
      <label className="pomodoro-widget-task-option"><input type="checkbox" checked={Boolean(settings.showTaskInWidget)} onChange={event => onSettingsChange({ ...settings, showTaskInWidget: event.target.checked })} />Mostrar la tarea actual en el widget</label>
    </div>

    <section className={`pomodoro-clock ${running ? 'is-running' : ''}`} aria-label="Temporizador">
      <div className="pomodoro-phase">{phase === 'focus' ? 'Concentración' : 'Descanso'}</div>
      <div className="pomodoro-time" role="timer" aria-live="off">{formatTime(remaining)}</div>
      {settings.mode === 'blocks' && <div className="pomodoro-position" aria-label={`Bloque ${cycleNumber} de ${settings.blockCount || 5}`}>{cycleNumber} / {settings.blockCount || 5}</div>}
      {settings.mode === 'tasks' && <div className="pomodoro-position" aria-label={`${taskBlocks.filter(block => block.done).length} de ${taskBlocks.length} tareas completadas`}>{taskBlocks.filter(block => block.done).length} / {taskBlocks.length} tareas completadas</div>}
      <div className="pomodoro-clock-actions">
        <button type="button" className="pomodoro-control" onClick={running ? pause : start}>{running ? 'Pausar' : remaining < durationForPhase * 60 ? 'Continuar' : 'Iniciar'}</button>
        <button type="button" className="pomodoro-control" onClick={reset}>Reiniciar</button>
      </div>
      <button type="button" className="pomodoro-mini-toggle" onClick={async () => { const result = await window.nexo?.openPomodoroMini?.(); if (result?.ok) setMiniOpen(true); else setNotice(result?.error || 'No se pudo abrir la ventana compacta.'); }}>{miniOpen ? 'Ventana compacta abierta' : 'Abrir ventana compacta'}</button>
      <p className="pomodoro-notice" aria-live="polite">{notice}</p>
      <audio ref={audioRef} src={`${process.env.PUBLIC_URL || ''}/pomodoro-finish.mp3`} preload="auto" />
    </section>

    <section className="pomodoro-blocks">
      <div className="pomodoro-blocks-heading">
        <div><h2>{settings.mode === 'tasks' ? 'Tareas elegidas' : 'Para hoy'}</h2><p>{settings.mode === 'blocks' ? 'Cada nota es un bloque personalizado.' : settings.mode === 'tasks' ? 'Cada tarea tiene un tiempo de concentración. Al terminarla, marcala para pasar a la siguiente; también se completará en Tramo.' : 'Tu lista de hoy queda independiente del temporizador.'}</p></div>
        <span className="pomodoro-block-count">{settings.mode === 'tasks' ? `${taskBlocks.filter(block => block.done).length} / ${taskBlocks.length} completadas` : `${activeBlocks.length} pendiente${activeBlocks.length === 1 ? '' : 's'}`}</span>
      </div>

      {settings.mode === 'blocks' && <form className="pomodoro-add-form" onSubmit={addBlock}>
        <input value={title} onChange={event => setTitle(event.target.value)} maxLength={200} placeholder="¿Qué querés hacer hoy?" aria-label="Nueva tarea de Pomodoro" required />
        <input value={note} onChange={event => setNote(event.target.value)} maxLength={1000} placeholder="Detalle o nota (opcional)" aria-label="Detalle de la tarea" />
        <select value={priority} onChange={event => setPriority(event.target.value)} aria-label="Prioridad del bloque">
          {PRIORITIES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
        <button type="submit" className="pomodoro-add-button">Agregar</button>
      </form>}

      {settings.mode === 'tasks' && unfinishedTasks.length > 0 && <form className="pomodoro-saved-task-form" onSubmit={addSavedTask}>
        <label htmlFor="pomodoro-saved-task">Usar una tarea guardada</label>
        <select id="pomodoro-saved-task" value={selectedTaskId} onChange={event => setSelectedTaskId(event.target.value)}>
          <option value="">Elegí una tarea…</option>
          {unfinishedTasks.map(task => <option key={task.id} value={task.id}>{task.title}</option>)}
        </select>
        <button type="submit" className="pomodoro-add-button" disabled={!selectedTaskId}>Agregar a Pomodoro</button>
      </form>}

      {visibleBlocks.length ? <div className="pomodoro-block-list">{visibleBlocks.map((block, index) => block.done ? null : <article className={`pomodoro-block ${settings.mode === 'tasks' && block.id === currentBlock?.id ? 'is-current-task' : ''}`} key={block.id}>
        <button type="button" className="pomodoro-complete" aria-label={`Completar ${block.title}`} title="Marcar como cumplida" onClick={() => completeBlock(block.id)}><span className={`pomodoro-priority-dot ${block.priority || 'none'}`} /></button>
        <span className="pomodoro-block-number">{index + 1}</span>
        <div className="pomodoro-block-copy"><strong>{block.title}</strong>{settings.mode === 'tasks' && <p>Concentración: {Number(block.concentrationSessions) || 0} {Number(block.concentrationSessions) === 1 ? 'sesión' : 'sesiones'}</p>}{block.note && <p>{block.note}</p>}</div>
        <button type="button" className="pomodoro-delete" aria-label={`Eliminar ${block.title}`} title="Eliminar tarea" onClick={() => deleteBlock(block.id)}>×</button>
      </article>)}</div> : <div className="pomodoro-empty">{settings.mode === 'tasks' ? 'Todavía no elegiste tareas.' : 'Todavía no hay tareas para hoy.'}<span>{settings.mode === 'tasks' ? 'Agregá tareas guardadas para armar tu recorrido.' : 'Agregá una y armá tu lista de bloques.'}</span></div>}

      {undoId && <div className="pomodoro-undo" role="status"><span>Tarea completada y retirada de la lista.</span><button type="button" onClick={undoComplete}>Deshacer</button></div>}
    </section>
  </section>;
}

export default Pomodoro;
