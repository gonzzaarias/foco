import { useMemo, useState } from 'react';

const WEEKDAYS = ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'];
const GOALS_KEY = 'foco-goals-enabled';
const pad = value => String(value).padStart(2, '0');
const keyOf = (year, month, day) => `${year}-${pad(month + 1)}-${pad(day)}`;
const parseKey = key => { const [year, month, day] = key.split('-').map(Number); return new Date(year, month - 1, day, 12); };
const longDay = key => parseKey(key).toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' });
const shortDay = key => parseKey(key).toLocaleDateString('es-AR', { day: 'numeric', month: 'short' });
const daysBetween = (from, to) => Math.round((parseKey(to) - parseKey(from)) / 86400000);
const capitalize = text => text.charAt(0).toUpperCase() + text.slice(1);
const readFlag = () => { try { return localStorage.getItem(GOALS_KEY) === 'yes'; } catch { return false; } };
const writeFlag = value => { try { localStorage.setItem(GOALS_KEY, value ? 'yes' : 'no'); } catch { /* sin almacenamiento: queda solo en esta sesión */ } };

// Calendario mensual conectado a las tareas: lo que tiene fecha aparece en su día,
// y desde acá se puede completar, editar, mover o crear tareas para cualquier fecha.
// Opcional (lo activa la persona): metas o sprints, un rango de fechas con contorno propio.
export default function CalendarView({ tasks, projects, goals = [], goalsFeature = false, today, onToggleTask, onAddTask, onMoveTask, onEditTask, onAddGoal, onUpdateGoalEnd, onDeleteGoal, Icon }) {
  const [cursor, setCursor] = useState(() => { const base = parseKey(today); return new Date(base.getFullYear(), base.getMonth(), 1, 12); });
  const [selectedDate, setSelectedDate] = useState(today);
  const [filter, setFilter] = useState('');
  const [title, setTitle] = useState('');
  const [projectId, setProjectId] = useState('');
  const [goalsEnabled, setGoalsEnabled] = useState(readFlag);
  const goalsOn = goalsFeature && goalsEnabled;
  const [goalName, setGoalName] = useState('');
  const [goalStart, setGoalStart] = useState(today);
  const [goalEnd, setGoalEnd] = useState('');
  const [goalError, setGoalError] = useState('');
  const [goalFormOpen, setGoalFormOpen] = useState(false);

  const visibleTasks = useMemo(() => tasks.filter(task => !filter || (filter === 'none' ? !task.projectId : task.projectId === filter)), [tasks, filter]);
  const byDate = useMemo(() => {
    const map = new Map();
    for (const task of visibleTasks) if (task.date) map.set(task.date, [...(map.get(task.date) || []), task]);
    return map;
  }, [visibleTasks]);

  const year = cursor.getFullYear();
  const month = cursor.getMonth();
  const offset = (new Date(year, month, 1, 12).getDay() + 6) % 7; // semana desde el lunes
  const daysInMonth = new Date(year, month + 1, 0, 12).getDate();
  const weeks = Math.ceil((offset + daysInMonth) / 7);
  const cells = Array.from({ length: weeks * 7 }, (_, index) => {
    const date = new Date(year, month, index - offset + 1, 12);
    return { key: keyOf(date.getFullYear(), date.getMonth(), date.getDate()), day: date.getDate(), outside: date.getMonth() !== month, col: index % 7, row: Math.floor(index / 7) };
  });

  const sortedGoals = useMemo(() => [...goals].sort((a, b) => a.start.localeCompare(b.start)), [goals]);
  const goalAt = key => (goalsOn ? sortedGoals.find(goal => goal.start <= key && key <= goal.end) : undefined);
  // Un contorno por cada semana que toca la meta: abierto donde la meta sigue en la fila siguiente o anterior.
  const outlines = (() => {
    if (!goalsOn) return [];
    const result = [];
    for (const goal of sortedGoals) {
      let tagged = false;
      for (let row = 0; row < weeks; row += 1) {
        const inside = cells.filter(cell => cell.row === row && goal.start <= cell.key && cell.key <= goal.end);
        if (!inside.length) continue;
        const first = inside[0];
        const last = inside[inside.length - 1];
        result.push({ id: `${goal.id}-${row}`, name: goal.name, row, from: first.col, to: last.col, capStart: first.key === goal.start, capEnd: last.key === goal.end, tag: !tagged });
        tagged = true;
      }
    }
    return result;
  })();

  const dayTasks = byDate.get(selectedDate) || [];
  const pendingDay = dayTasks.filter(task => !task.done);
  const doneDay = dayTasks.filter(task => task.done);
  const undated = visibleTasks.filter(task => !task.date && !task.done);
  const projectName = id => projects.find(project => project.id === id)?.name || 'Personal';
  const goTo = delta => setCursor(new Date(year, month + delta, 1, 12));
  const goToday = () => { const base = parseKey(today); setCursor(new Date(base.getFullYear(), base.getMonth(), 1, 12)); setSelectedDate(today); };

  const submit = event => {
    event.preventDefault();
    if (!title.trim()) return;
    if (onAddTask(title, projectId || (filter && filter !== 'none' ? filter : ''), selectedDate)) setTitle('');
  };

  const toggleGoals = checked => { setGoalsEnabled(checked); writeFlag(checked); setGoalError(''); };

  const submitGoal = event => {
    event.preventDefault();
    if (!goalStart || !goalEnd) { setGoalError('Elegí el día de inicio y el de fin.'); return; }
    if (goalStart < today) { setGoalError('El inicio no puede estar en el pasado: se elige desde hoy en adelante.'); return; }
    if (goalEnd < goalStart) { setGoalError('El fin no puede ser anterior al inicio.'); return; }
    if (goals.some(goal => goalStart <= goal.end && goal.start <= goalEnd)) { setGoalError('Ya hay una meta en esas fechas.'); return; }
    onAddGoal({ name: goalName.trim() || 'Meta', start: goalStart, end: goalEnd });
    setGoalName(''); setGoalEnd(''); setGoalError(''); setGoalFormOpen(false);
    setCursor(new Date(parseKey(goalStart).getFullYear(), parseKey(goalStart).getMonth(), 1, 12));
  };

  const goalStatus = goal => {
    if (today > goal.end) return 'Finalizada';
    if (today < goal.start) { const n = daysBetween(today, goal.start); return `Empieza en ${n} día${n === 1 ? '' : 's'}`; }
    const n = daysBetween(today, goal.end) + 1;
    return n === 1 ? 'Último día' : `Quedan ${n} días`;
  };

  const renderRow = task => <li key={task.id} className={`calendar-task ${task.done ? 'is-done' : ''}`}>
    <input type="checkbox" checked={Boolean(task.done)} aria-label={`${task.done ? 'Reactivar' : 'Completar'} ${task.title}`} onChange={() => onToggleTask(task.id)} />
    <button type="button" className="calendar-task-title" aria-label={`Editar ${task.title}`} onClick={() => onEditTask(task)}>
      <span>{task.title}</span><small>{projectName(task.projectId)}</small>
    </button>
    {task.priority && task.priority !== 'none' && <i className={`calendar-dot ${task.priority}`} aria-hidden="true" />}
  </li>;

  const monthLabel = capitalize(cursor.toLocaleDateString('es-AR', { month: 'long', year: 'numeric' }));

  return <section className="calendar" aria-label="Calendario">
    <div className="calendar-main">
      <div className="calendar-toolbar">
        <h2 aria-live="polite">{monthLabel}</h2>
        {goalsFeature && <label className="calendar-goals-toggle" title="Marcá un rango de fechas como meta o sprint"> <input type="checkbox" role="switch" aria-label="Activar metas" checked={goalsOn} onChange={event => toggleGoals(event.target.checked)} /> <span aria-hidden="true" className="calendar-switch" />Metas </label>}
        <div className="calendar-nav">
          <button type="button" className="secondary" aria-label="Mes anterior" onClick={() => goTo(-1)}><Icon name="back" size={16} /></button>
          <button type="button" className="secondary" onClick={goToday}>Hoy</button>
          <button type="button" className="secondary" aria-label="Mes siguiente" onClick={() => goTo(1)}><Icon name="forward" size={16} /></button>
        </div>
        <label className="calendar-filter">Carpeta
          <select aria-label="Filtrar por carpeta" value={filter} onChange={event => setFilter(event.target.value)}>
            <option value="">Todas</option>
            <option value="none">Personal</option>
            {projects.map(project => <option key={project.id} value={project.id}>{project.name}</option>)}
          </select>
        </label>
      </div>
      <div className="calendar-grid" role="grid" aria-label={monthLabel}>
        {WEEKDAYS.map((name, index) => <div key={name} className="calendar-weekday" role="columnheader" style={{ gridRow: 1, gridColumn: index + 1 }}>{name}</div>)}
        {cells.map(cell => {
          const items = byDate.get(cell.key) || [];
          const pending = items.filter(task => !task.done).length;
          const goal = goalAt(cell.key);
          return <button type="button" role="gridcell" key={cell.key} aria-selected={selectedDate === cell.key}
            style={{ gridRow: cell.row + 2, gridColumn: cell.col + 1 }}
            aria-label={`${longDay(cell.key)}: ${items.length ? `${pending} pendiente${pending === 1 ? '' : 's'}, ${items.length - pending} completada${items.length - pending === 1 ? '' : 's'}` : 'sin tareas'}${goal ? `. Meta: ${goal.name}` : ''}`}
            className={`calendar-cell ${cell.outside ? 'is-outside' : ''} ${cell.key === today ? 'is-today' : ''} ${selectedDate === cell.key ? 'is-selected' : ''}`}
            onClick={() => { setSelectedDate(cell.key); if (cell.outside) setCursor(new Date(parseKey(cell.key).getFullYear(), parseKey(cell.key).getMonth(), 1, 12)); }}>
            <span className="calendar-day">{cell.day}</span>
            <span className="calendar-chips" aria-hidden="true">
              {items.slice(0, 2).map(task => <span key={task.id} className={`calendar-chip ${task.priority || 'none'} ${task.done ? 'is-done' : ''}`}>{task.title}</span>)}
              {items.length > 2 && <span className="calendar-more">+{items.length - 2} más</span>}
            </span>
          </button>;
        })}
        {outlines.map(outline => <div key={outline.id} className={`calendar-goal-outline ${outline.capStart ? 'cap-start' : ''} ${outline.capEnd ? 'cap-end' : ''}`} aria-hidden="true" data-testid="goal-outline"
          style={{ gridRow: outline.row + 2, gridColumn: `${outline.from + 1} / ${outline.to + 2}` }}>
          {outline.tag && <span className="calendar-goal-tag">{outline.name}</span>}
        </div>)}
      </div>
    </div>

    <aside className="calendar-side" aria-label="Tareas del día">
      {goalsOn && <section className="calendar-goals" aria-label="Metas">
        <div className="calendar-goals-head"><h4>Metas</h4></div>
        {!goalFormOpen && <button type="button" className="calendar-goal-new" aria-label="Nueva meta" onClick={() => { setGoalFormOpen(true); setGoalError(''); }}>
          <span className="calendar-goal-new-icon" aria-hidden="true"><Icon name="plus" size={20} /></span>
          <span className="calendar-goal-new-copy"><strong>Nueva meta</strong><small>Marcá un rango de fechas, desde hoy en adelante</small></span>
        </button>}
        {goalFormOpen && <form className="calendar-goal-form" onSubmit={submitGoal}>
          <input aria-label="Nombre de la meta" placeholder="Nombre (por ejemplo, Entrega final)" maxLength={60} value={goalName} onChange={event => setGoalName(event.target.value)} />
          <label>Inicio<input type="date" aria-label="Inicio de la meta" min={today} value={goalStart} onChange={event => { setGoalStart(event.target.value); setGoalError(''); if (goalEnd && event.target.value > goalEnd) setGoalEnd(''); }} /></label>
          <label>Fin<input type="date" aria-label="Fin de la meta" min={goalStart || today} value={goalEnd} onChange={event => { setGoalEnd(event.target.value); setGoalError(''); }} /></label>
          <div className="calendar-goal-form-actions">
            <button type="submit" className="primary">Crear meta</button>
            <button type="button" className="secondary" onClick={() => { setGoalFormOpen(false); setGoalError(''); }}>Cancelar</button>
          </div>
        </form>}
        {goalError && <p className="calendar-goal-error" role="alert">{goalError}</p>}
        {sortedGoals.length ? <ul className="calendar-list calendar-goal-list">{sortedGoals.map(goal => {
          const inRange = tasks.filter(task => task.date && goal.start <= task.date && task.date <= goal.end);
          const done = inRange.filter(task => task.done).length;
          return <li key={goal.id} className={`calendar-goal ${today > goal.end ? 'is-over' : ''}`}>
            <div className="calendar-goal-head"><strong>{goal.name}</strong><span>{goalStatus(goal)}</span></div>
            <small>Inicio fijo: {shortDay(goal.start)} · {inRange.length ? `${done} de ${inRange.length} tareas` : 'sin tareas en estas fechas'}</small>
            <div className="calendar-goal-actions">
              <label>Termina<input type="date" aria-label={`Fin de ${goal.name}`} min={goal.start > today ? goal.start : today} value={goal.end} disabled={today > goal.end} onChange={event => event.target.value && onUpdateGoalEnd(goal.id, event.target.value)} /></label>
              <button type="button" className="secondary calendar-move" aria-label={`Eliminar meta ${goal.name}`} onClick={() => onDeleteGoal(goal.id)}>Eliminar</button>
            </div>
          </li>;
        })}</ul> : !goalFormOpen && <p className="muted">Todavía no hay metas.</p>}
      </section>}
      <h3>{capitalize(longDay(selectedDate))}{selectedDate === today && <span className="badge">Hoy</span>}</h3>
      <form className="calendar-add" onSubmit={submit}>
        <input aria-label="Nueva tarea para este día" placeholder="Nueva tarea para este día…" maxLength={200} value={title} onChange={event => setTitle(event.target.value)} />
        <select aria-label="Carpeta de la nueva tarea" value={projectId} onChange={event => setProjectId(event.target.value)}>
          <option value="">Personal</option>
          {projects.map(project => <option key={project.id} value={project.id}>{project.name}</option>)}
        </select>
        <button type="submit" className="primary" disabled={!title.trim()}>Agregar</button>
      </form>
      {pendingDay.length ? <ul className="calendar-list">{pendingDay.map(renderRow)}</ul> : <p className="muted">{doneDay.length ? 'No quedan pendientes para este día.' : 'No hay tareas para este día.'}</p>}
      {doneDay.length > 0 && <><h4>Completadas</h4><ul className="calendar-list">{doneDay.map(renderRow)}</ul></>}
      {undated.length > 0 && <><h4>Sin fecha</h4><ul className="calendar-list">{undated.map(task => <li key={task.id} className="calendar-task">
        <button type="button" className="calendar-task-title" aria-label={`Editar ${task.title}`} onClick={() => onEditTask(task)}><span>{task.title}</span><small>{projectName(task.projectId)}</small></button>
        <button type="button" className="secondary calendar-move" aria-label={`Mover ${task.title} a este día`} onClick={() => onMoveTask(task.id, selectedDate)}>Mover acá</button>
      </li>)}</ul></>}

    </aside>
  </section>;
}
