import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import './webBridge';
import './App.css';
import BackupControls from './BackupControls';
import ProfilePhoto from './ProfilePhoto';
import { profileInitial, readProfile, writeProfile } from './profile';
import { workspaceStorage } from './storage';
import { protectedFiles, protectedSpace } from './protection';
import { normalizeCollections } from './protection/domains';
import { CoverOverlay, LockBanner, PendingLockDialog, ProtectedGate, ProtectionRuntime, ProtectionSettings, UnlockDialog, useProtectionPhase } from './protection/ProtectionUI';
import { isFromNewerVersion, migrateWorkspace } from './storage/schema';
import Pomodoro from './Pomodoro';
import { APP_STAGE, APP_VERSION } from './release';
import { TramoMark, Wordmark, TramoIntro } from './TramoMark';
import { fetchVideoMeta, isYouTubeUrl } from './videoMeta';
import VideoStage from './VideoStage';
import { formatTime } from './videoTime';

// Las vistas secundarias se descargan al abrirse. Pomodoro queda fuera de esta
// lista porque su temporizador debe continuar activo al navegar por Tramo.
const Guide = lazy(() => import('./Guide'));
const Learning = lazy(() => import('./Learning'));
const SavedLink = lazy(() => import('./SavedLink'));
const ProjectOverview = lazy(() => import('./ProjectOverview'));
const Tour = lazy(() => import('./Tour').then(module => ({ default: module.Tour })));
const Welcome = lazy(() => import('./Onboarding').then(module => ({ default: module.Welcome })));
const WhatsNew = lazy(() => import('./Onboarding').then(module => ({ default: module.WhatsNew })));
const IdeasView = lazy(() => import('./IdeasView'));
const VideosView = lazy(() => import('./VideosView'));
const MarkdownPreview = lazy(() => import('./ProjectNotes').then(module => ({ default: module.MarkdownPreview })));
const ProjectsView = lazy(() => import('./ProjectsView'));
const CalendarView = lazy(() => import('./CalendarView'));

const today = () => { const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const uid = () => window.crypto.randomUUID();
const parseTaskList = text => {
  const lines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const heading = /^(mis\s+tareas?|lista(?:\s+de)?\s+tareas?|tareas|pendientes|mis\s+pendientes):?$/i;
  if (lines.length > 1 && heading.test(lines[0])) lines.shift();
  return lines.map(line => line.replace(/^(?:[-*•]\s+|\d+\s*[.)]\s+)/, '').trim()).filter(Boolean);
};
const IDEA_COLORS = [['sage', 'Verde suave'], ['peach', 'Durazno'], ['lavender', 'Lavanda'], ['sky', 'Celeste'], ['sand', 'Arena'], ['rose', 'Rosa']];
const CREATE_ART_PALETTES = [
  ['#cbd5c2', '#ead2bf', '#d5cfdd', '#d1dedb'],
  ['#c5d8d1', '#e8cbc1', '#e3d9bd', '#d0d2df'],
  ['#d2d8c1', '#ead4c2', '#d8c9d9', '#c9d9d8'],
  ['#c7d6c9', '#e6c9c2', '#cdd7e2', '#e5d9c4'],
  ['#d0d9bd', '#e8d0c7', '#cbd9df', '#d9d1df'],
  ['#c8d7db', '#e7cbc3', '#d8cfe0', '#e1dcc4'],
  ['#d3d8bf', '#e8cfb8', '#c6d9d1', '#d8d1de'],
  ['#c5d5ca', '#e7cdc1', '#cbd5e1', '#e3d8c7'],
  ['#c7d9bd', '#efe0a9', '#b9d5ca', '#e8cbb6'],
  ['#bcd6c1', '#f0dfaa', '#d4dfbd', '#e4c7c9'],
  ['#d0dcb5', '#ead894', '#b8d8d0', '#d8c9e0'],
  ['#c2d8bc', '#f1dda0', '#c2d9e3', '#e8c9b1'],
];
const CREATE_ART_COMPOSITIONS = [
  {
    forms: [['M0 0h318c-27 27-34 43-81 58s-79 42-105 71C91 158 45 157 0 146Z', 'd'], ['M0 163c66-14 104-53 167-48s87 38 150 23 72-45 117-36 50 66 29 118H0Z', 'b'], ['M526 220c13-41 53-59 71-91s11-74 59-91 108 0 139-38c-4 52-45 75-50 113s20 58-17 107Z', 'c'], ['M806 0h194v220H812c38-41 83-68 67-105s-92-54-73-115Z', 'd']],
    lines: ['M704-8c-41 31-60 56-109 71s-86 9-136 31-68 56-122 72-88 18-123 57', 'M0 115c88-29 120-4 177-11s105-62 169-52 91 47 143 42 85-47 138-39', 'M782 220c-32-26-44-50-31-74s45-29 64-48'],
    dots: [[130, 57, 5, 'a'], [820, 51, 5, 'b'], [670, 184, 6, 'd'], [940, 165, 4, 'b']],
  },
  {
    forms: [['M0 0h410c-38 33-116 26-156 64s-25 65-94 91S61 171 0 220Z', 'a'], ['M278 0c82 20 118 42 177 35s97-40 176-28 76 54 145 62 146-17 224-69v107c-91 21-142 9-214-3s-119 8-189-12-135-2-203 31-118 28-198 13Z', 'd'], ['M0 180c112-59 178-50 251-21s131 7 198 61H0Z', 'b'], ['M755 220c-14-58 5-86 73-98s95 9 172-33v131Z', 'c']],
    lines: ['M0 88c142 37 197-51 315-37s153 76 269 41 214-64 416-11', 'M185 220c79-49 114-93 195-88s119 56 209 34 150-60 237-54', 'M20 28c82 46 142 30 208 9s125-24 167 5'],
    dots: [[84, 175, 6, 'c'], [520, 39, 5, 'b'], [875, 164, 7, 'a']],
  },
  {
    forms: [['M0 0h220c24 46 10 64-37 82s-57 31-46 64-27 56-88 74H0Z', 'c'], ['M335 0c-10 40 28 65 4 96s-87 15-94 55 39 39 25 69H99c55-58 9-84 58-123s108-45 90-97Z', 'b'], ['M612 0h184c-34 31-12 61-51 83s-76 18-61 57 44 43 13 80H470c51-36 34-70 75-95s71-47 67-125Z', 'd'], ['M900 0h100v220H748c48-43 90-40 108-79s-16-76 44-141Z', 'a']],
    lines: ['M-10 151c91-59 140-34 197-13s102 3 142-49 83-74 135-63', 'M570 230c7-63 56-84 118-83s120-56 152-112', 'M245 0c31 38 49 64 39 91s-41 43-66 51'],
    dots: [[265, 44, 7, 'd'], [469, 174, 5, 'a'], [840, 47, 6, 'b'], [940, 191, 5, 'c']],
  },
  {
    forms: [['M0 0h495c-28 26-68 30-94 64s-24 73-91 82-119-7-156 23S89 199 0 220Z', 'b'], ['M375 0c31 37 95 34 123 62s10 53-43 74-62 45-39 84H249c-1-52 24-79 94-104s85-44 32-116Z', 'd'], ['M670 0c-35 42-21 76 24 89s98-1 109 42-28 61-50 89H527c35-41 58-79 105-104s65-55 17-116Z', 'a'], ['M955 0h45v220H721c57-39 84-61 104-98s95-60 130-122Z', 'c']],
    lines: ['M0 47c106 41 136 5 241 27s120 79 208 70 128-56 222-33 164 72 339 12', 'M83 220c61-34 87-84 156-94s104 5 160 42', 'M615 8c34 29 66 37 104 23s73-25 113-17'],
    dots: [[133, 37, 5, 'd'], [558, 174, 7, 'c'], [861, 61, 5, 'b']],
  },
  {
    forms: [['M0 0h275c-21 52-20 91-73 119s-92 20-122 54S44 204 0 220Z', 'd'], ['M295 0c66 15 111 9 171-8s111 8 133 47-11 58-58 78-55 48-34 103H340c-31-42-1-72 56-94s78-47 32-72-81-10-133-54Z', 'a'], ['M660 0h160c-43 51-5 76-53 107s-72 39-53 73 54 27 36 67H523c52-50 38-77 86-114s83-75 51-133Z', 'c'], ['M1000 0v220H774c60-31 94-57 105-99s-16-70 38-121Z', 'b']],
    lines: ['M0 119c87-41 130-45 199-14s99 68 172 41 67-78 145-81 134 40 207 26 116-58 188-73', 'M484 0c-13 46 31 60 30 95s-39 57-27 125', 'M804 220c-27-29-19-57 6-81s52-38 76-72'],
    dots: [[233, 187, 6, 'b'], [472, 24, 5, 'c'], [700, 162, 7, 'd'], [934, 43, 5, 'a']],
  },
];
const dailyCreateArt = () => {
  const key = today();
  let seed = 0;
  for (const char of key) seed = (seed * 31 + char.charCodeAt(0)) >>> 0;
  const palette = CREATE_ART_PALETTES[(seed + 1) % CREATE_ART_PALETTES.length];
  return { palette, shape: (seed >>> 4) % 4, composition: (seed >>> 8) % CREATE_ART_COMPOSITIONS.length };
};
const MAX_THUMBNAIL_BYTES = 512 * 1024;
const INTRO_KEY = 'foco-intro-last-seen-date';
const WELCOME_KEY = 'foco-welcome-seen';
const TOUR_KEY = 'tramo-tour-seen';
const WHATSNEW_KEY = 'foco-whatsnew-seen-version';
const safeStorage = { get: key => { try { return localStorage.getItem(key); } catch { return null; } }, set: (key, value) => { try { localStorage.setItem(key, value); } catch {} } };
const previewIntro = process.env.NODE_ENV === 'development' && process.env.REACT_APP_PREVIEW_INTRO === 'true';
const getProjectTreeIds = (projects, rootId) => {
  const ids = new Set([rootId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const project of projects) {
      if (project.parentId && ids.has(project.parentId) && !ids.has(project.id)) { ids.add(project.id); changed = true; }
    }
  }
  return ids;
};

const initial = {
  name: '',
  projects: [],
  tasks: [],
  ideas: [],
  learningEntries: [],
  videoFolders: [],
  videos: [],
  pomodoroSettings: { mode: 'normal', blockCount: 5, focusMinutes: 25, breakMinutes: 5, showTaskInWidget: false },
  focusBlocks: [],
  goals: [],
};
const priorities = {
  high: {
    label: 'Alta',
    className:'high',
    order: 0,
  },
  medium: {
    label: 'Media',
    className: 'medium',
    order: 1,
  },
  low: {
    label: 'Baja',
    className: 'low',
    order: 2,
  },
  none: {
    label: '-',
    className: 'none',
    order: 3,
  }
}
// Normaliza un espacio (y, en web y móvil, lo migra de versión) y lo toma como referencia para detectar cambios.
function adoptWorkspace(raw, { adopt = true } = {}) {
  const normalized = normalizeWorkspace(raw);
  if (!workspaceStorage.tracking()) return normalized;
  const data = migrateWorkspace(normalized);
  if (adopt) workspaceStorage.rebase(data);
  return data;
}
// Carga el espacio desde la capa de almacenamiento. Si no se puede leer, la vista queda en solo lectura
// y no se escribe nada, para no pisar los datos que haya guardados.
async function loadWorkspace() {
  try {
    const result = await workspaceStorage.load();
    const unreadable = !result.data || typeof result.data !== 'object';
    // En web y móvil los datos llevan versión de formato: si vienen de una versión más nueva no se editan.
    const newer = workspaceStorage.tracking() && !unreadable && isFromNewerVersion(result.data);
    const data = adoptWorkspace(unreadable ? {} : result.data, { adopt: !result.readOnly && !unreadable && !newer });
    return {
      ...result,
      data,
      readOnly: Boolean(result.readOnly) || unreadable || newer,
      error: result.error || (unreadable ? 'No se pudieron leer los datos guardados.' : newer ? 'Estos datos se guardaron con una versión más nueva de Tramo. Actualizá la aplicación para poder editarlos; mientras tanto se muestran sin cambios.' : '')
    };
  } catch {
    return {
      data: initial, error: 'Abrí Tramo desde la aplicación de escritorio para guardar tus datos.', readOnly: true
    };
  }
}
function normalizeWorkspace(workspace = {}) {
  const projects = (Array.isArray(workspace.projects) ? workspace.projects : []).map(project => {
    const notesList = Array.isArray(project.notesList) ? project.notesList : (typeof project.notes === 'string' && project.notes.trim() ? [{ id: `legacy-${project.id}`, title: 'Apuntes', content: project.notes, format: 'txt' }] : []);
    return { ...project, notesList: notesList.map((note, index) => ({ id: note.id || `note-${project.id}-${index}`, title: note.title || `Nota ${index + 1}`, content: typeof note.content === 'string' ? note.content : '', format: note.format === 'md' ? 'md' : 'txt', updatedAt: note.updatedAt || '' })) };
  });
  return { ...initial, ...workspace, projects, pomodoroSettings: { ...initial.pomodoroSettings, ...(workspace.pomodoroSettings || {}) }, focusBlocks: Array.isArray(workspace.focusBlocks) ? workspace.focusBlocks : [], goals: Array.isArray(workspace.goals) ? workspace.goals : [] };
}
function Icon({ name, size = 20 }) {
  const paths = {
    edit: 'M12 20h9M16.5 3.5a2.12 2.12 0 0 1 3 3L8 18l-4 1 1-4 11.5-11.5Z',
    folder: 'M3 7V5a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z',
    sun: 'M12 3V1m0 22v-2M3 12H1m22 0h-2M4.2 4.2l1.4 1.4m12.8 12.8 1.4 1.4m0-15.6-1.4 1.4M5.6 18.4l-1.4 1.4M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0',
    clock: 'M12 7v5l3 2M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0',
    calendar: 'M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z',
    idea: 'M9 21h6M9 17h6v-2a7 7 0 1 0-6 0v2Z',
    plus: 'M12 5v14M5 12h14', arrow: 'M5 12h14m-5-5 5 5-5 5', back: 'm14 6-6 6 6 6',
    forward: 'm10 6 6 6-6 6', home: 'm3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1V10Z',
    search: 'm21 21-5-5M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0',
    video: 'm15 10 5-3v10l-5-3M4 6h11v12H4z',
    more: 'M12 5a.8.8 0 1 0 0 .01M12 12a.8.8 0 1 0 0 .01M12 19a.8.8 0 1 0 0 .01',
    settings: 'M4 6h16M4 12h16M4 18h16M8 4v4m8 2v4m-5 2v4',
    user: 'M20 21a8 8 0 0 0-16 0m8-10a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z',
    check: 'm5 12 4 4L19 6', close: 'm6 6 12 12M18 6 6 18',
  };
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name] || paths.folder} /></svg>;
}
// Completa el título, el canal y la miniatura sin pisar lo que la persona ya escribió (salvo que se pida).
function mergeVideoMeta(current, meta, force = false) {
  const hostname = (() => { try { return new URL(current.url).hostname.replace(/^www\./, ''); } catch { return ''; } })();
  const titleIsPlaceholder = !current.title || current.title === hostname;
  return {
    ...current,
    title: (force || titleIsPlaceholder) && meta.title ? meta.title : current.title,
    channel: (force || !current.channel) && meta.channel ? meta.channel : current.channel,
    thumbnail: (force || !current.thumbnail) && meta.thumbnail ? meta.thumbnail : current.thumbnail,
  };
}
function Modal({ title, close, children, className = '', onCancel }) {
  const ref = useRef(null);
  useEffect(() => { const dialog = ref.current; dialog.showModal(); return () => dialog.close(); }, []);
  return <dialog ref={ref} className={className} onCancel={event => onCancel ? onCancel(event) : close()} onClick={e => { if (e.target === ref.current) close(); }} aria-labelledby="modal-title"><div className="modal-heading"><h2 id="modal-title">{title}</h2><button className="icon-button" onClick={close} aria-label="Cerrar"><Icon name="close" /></button></div>{children}</dialog>;
}
function ViewLoading() {
  return <div className="view-loading" role="status">Abriendo apartado…</div>;
}
// Clases está en pausa mientras se rediseña: con `false` no se ofrece el apartado, el ajuste ni el destino en Crear.
const CLASES_DISPONIBLES = false;

function App() {
  const [initialLoaded, setInitialLoaded] = useState(null);
  useEffect(() => {
    let alive = true;
    loadWorkspace().then(result => { if (alive) setInitialLoaded(result); });
    return () => { alive = false; };
  }, []);
  // Hasta leer el espacio no se muestra la aplicación: así nunca se guarda un espacio vacío por error.
  if (!initialLoaded) return <div className="app-loading" role="status" aria-label="Cargando Tramo" />;
  return <AppContent initialLoaded={initialLoaded} />;
}

function AppContent({ initialLoaded }) {
  const initialView = window.innerWidth <= 700 ? 'today' : 'create';
  const [loaded, setLoaded] = useState(initialLoaded);
  const [data, setData] = useState(loaded.data);
  // Secciones protegidas: estado de la bóveda y qué se muestra mientras está bloqueada.
  const protectionPhase = useProtectionPhase(protectedSpace);
  const dataRef = useRef(data);
  dataRef.current = data;
  const [covered, setCovered] = useState(false);
  const [unlockOpen, setUnlockOpen] = useState(false);
  const protectionCollections = protectionPhase === 'plain' || protectionPhase === 'loading' ? [] : normalizeCollections(data.protection?.collections);
  const protectedLocked = protectionPhase === 'locked';
  const [profilePhoto, setProfilePhoto] = useState(() => readProfile().photo);
  const [storageError, setStorageError] = useState(loaded.error);
  const [view, setView] = useState(initialView);
  const [clockNow, setClockNow] = useState(() => new Date());
  const createArtEnabled = false;
  const navigationRef = useRef([{ view: initialView, selected: null }]);
  const navigationIndexRef = useRef(0);
  const [selected, setSelected] = useState(null);
  const [selectedClassTasks, setSelectedClassTasks] = useState([]);
  const [search, setSearch] = useState('');
  const [menuAbierto, setMenuAbierto] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const menuButtonRef = useRef(null);
  const menuRef = useRef(null);
  const accountMenuRef = useRef(null);
  const menuWasOpenRef = useRef(false);
  const [modal, setModal] = useState(null);
  const [pendingModalOpen, setPendingModalOpen] = useState(false);
  const [introOpen, setIntroOpen] = useState(() => previewIntro || localStorage.getItem(INTRO_KEY) !== today());
  const [draft, setDraft] = useState({});
  const [quick, setQuick] = useState('');
  const [subfolderFilter, setSubfolderFilter] = useState(null);
  const [createMode, setCreateMode] = useState('single');
  const [bulkText, setBulkText] = useState('');
  const [bulkPreview, setBulkPreview] = useState([]);
  const [bulkPrepared, setBulkPrepared] = useState(false);
  const [bulkError, setBulkError] = useState('');
  const [bulkTasksEnabled, setBulkTasksEnabled] = useState(() => localStorage.getItem('foco-bulk-tasks-enabled') === 'true');
  const [quickTarget, setQuickTarget] = useState('today');
  const [quickDate, setQuickDate] = useState(() => today());
  const [quickProjectId, setQuickProjectId] = useState('');
  const [quickComposerExpanded, setQuickComposerExpanded] = useState(false);
  const [thumbnailError, setThumbnailError] = useState('');
  const [thumbnailMode, setThumbnailMode] = useState('file');
  const [metaState, setMetaState] = useState({ status: '', message: '' });
  const videoPositionRef = useRef(0);
  const thumbnailPickerOpenRef = useRef(false);
  const thumbnailPickerFocusTimerRef = useRef(null);
  const captureInteractionRef = useRef(null);
  const [videoOpenError, setVideoOpenError] = useState('');
  const [welcomeOpen, setWelcomeOpen] = useState(() => !safeStorage.get(WELCOME_KEY));
  const [whatsNewOpen, setWhatsNewOpen] = useState(() => Boolean(safeStorage.get(WELCOME_KEY)) && safeStorage.get(WHATSNEW_KEY) !== APP_VERSION);
  const [manualError, setManualError] = useState('');
  const openManual = async () => {
    setManualError('');
    try { const result = await window.nexo.openManual(); if (!result.ok) setManualError(result.error || 'No se pudo abrir el manual.'); }
    catch { setManualError('No se pudo abrir el manual.'); }
  };
  const [tourOpen, setTourOpen] = useState(false);
  const closeTour = () => { safeStorage.set(TOUR_KEY, 'yes'); setTourOpen(false); };
  // Al terminar la bienvenida se ofrece el recorrido una sola vez; saltarla no lo abre.
  const completeWelcome = () => { finishWelcome(); if (!safeStorage.get(TOUR_KEY)) setTourOpen(true); };
  const finishWelcome = () => { safeStorage.set(WELCOME_KEY, 'yes'); safeStorage.set(WHATSNEW_KEY, APP_VERSION); setWelcomeOpen(false); setManualError(''); };
  const closeWhatsNew = () => { safeStorage.set(WHATSNEW_KEY, APP_VERSION); setWhatsNewOpen(false); setManualError(''); };
  const [videoMessage, setVideoMessage] = useState('');
  const [videoDropId, setVideoDropId] = useState('');
  const [playingVideo, setPlayingVideo] = useState(null);
  const [captureSources, setCaptureSources] = useState([]);
  const [capturedScreen, setCapturedScreen] = useState(null);
  const [captureCrop, setCaptureCrop] = useState(null);
  const [captureBusy, setCaptureBusy] = useState(false);
  const [captureError, setCaptureError] = useState('');
  const captureImageRef = useRef(null);
  const captureStageRef = useRef(null);
  const captureReturnModalRef = useRef(null);
  const [videoFolderError, setVideoFolderError] = useState('');
  const [selectedVideoFolder, setSelectedVideoFolder] = useState('__home__');
  const [learningEnabled, setLearningEnabled] = useState(() => localStorage.getItem('nexo-learning-enabled') === 'true');
  const [pomodoroEnabled, setPomodoroEnabled] = useState(() => localStorage.getItem('nexo-pomodoro-enabled') === 'true');
  const [pomodoroTasksModeEnabled, setPomodoroTasksModeEnabled] = useState(() => localStorage.getItem('foco-pomodoro-tasks-mode') === 'true');
  const [classesEnabled, setClassesEnabled] = useState(() => CLASES_DISPONIBLES && localStorage.getItem('nexo-classes-enabled') === 'true');
  const [quickClassCount, setQuickClassCount] = useState(1);
  useEffect(() => {
    const interval = window.setInterval(() => setClockNow(new Date()), 30_000);
    return () => window.clearInterval(interval);
  }, []);
  useEffect(() => {
    if (!accountMenuOpen) return undefined;
    const closeOnOutsideClick = event => { if (!accountMenuRef.current?.contains(event.target)) setAccountMenuOpen(false); };
    const closeOnEscape = event => { if (event.key === 'Escape') setAccountMenuOpen(false); };
    document.addEventListener('pointerdown', closeOnOutsideClick);
    document.addEventListener('keydown', closeOnEscape);
    return () => { document.removeEventListener('pointerdown', closeOnOutsideClick); document.removeEventListener('keydown', closeOnEscape); };
  }, [accountMenuOpen]);
  useEffect(() => {
    const resetPickerAfterClose = () => {
      window.clearTimeout(thumbnailPickerFocusTimerRef.current);
      thumbnailPickerFocusTimerRef.current = window.setTimeout(() => { thumbnailPickerOpenRef.current = false; }, 1200);
    };
    window.addEventListener('focus', resetPickerAfterClose);
    return () => { window.removeEventListener('focus', resetPickerAfterClose); window.clearTimeout(thumbnailPickerFocusTimerRef.current); };
  }, []);
  useEffect(() => {
    if (!introOpen) return undefined;
    localStorage.setItem(INTRO_KEY, today());
    const timeout = window.setTimeout(() => setIntroOpen(false), 2800);
    return () => window.clearTimeout(timeout);
  }, [introOpen]);
  const [tab, setTab] = useState('tasks');
  const [editingTaskId, setEditingTaskId] = useState(null);
  const [editingTaskTitle, setEditingTaskTitle] = useState('');
  const inlineTaskCancelRef = useRef(null);
  const draggedTodayTaskRef = useRef(null);
  const todayPointerDragRef = useRef(null);
  const lastTodayDropTargetRef = useRef(null);
  const [draggedTodayTaskId, setDraggedTodayTaskId] = useState(null);
  const [dragOverTodayTaskId, setDragOverTodayTaskId] = useState(null);
  const projectTaskPointerDragRef = useRef(null);
  const lastProjectTaskTargetRef = useRef(null);
  const [draggedProjectTaskId, setDraggedProjectTaskId] = useState(null);
  const [dragOverProjectTaskId, setDragOverProjectTaskId] = useState(null);
  const todayFolderPointerDragRef = useRef(null);
  const lastTodayFolderTargetRef = useRef(null);
  const ignoreFolderClickRef = useRef(false);
  const [draggedTodayFolderId, setDraggedTodayFolderId] = useState(null);
  const [dragOverTodayFolderId, setDragOverTodayFolderId] = useState(null);

  const [zoom, setZoom] = useState(() => Number(localStorage.getItem('nexo-zoom')) || 100);
  const [isMobileViewport, setIsMobileViewport] = useState(() => window.innerWidth <= 700);
  useEffect(() => {
    const updateViewport = () => setIsMobileViewport(window.innerWidth <= 700);
    window.addEventListener('resize', updateViewport);
    return () => window.removeEventListener('resize', updateViewport);
  }, []);
  const effectiveZoom = isMobileViewport ? 100 : zoom;
  // Instalar Tramo como app (PWA): el navegador avisa cuándo se puede (beforeinstallprompt); en iPhone se explica a mano.
  const [installPrompt, setInstallPrompt] = useState(null);
  const [appInstalled, setAppInstalled] = useState(false);
  useEffect(() => {
    const onPrompt = event => { event.preventDefault(); setInstallPrompt(event); };
    const onInstalled = () => { setInstallPrompt(null); setAppInstalled(true); };
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => { window.removeEventListener('beforeinstallprompt', onPrompt); window.removeEventListener('appinstalled', onInstalled); };
  }, []);
  const [theme, setTheme] = useState(() => { const savedTheme = localStorage.getItem('nexo-theme'); return savedTheme === 'default' ? 'natural' : (['dark', 'warm', 'ocean', 'natural'].includes(savedTheme) ? savedTheme : 'natural'); });
  const [fontFamily, setFontFamily] = useState(() => localStorage.getItem('tramo-font-family') === 'jetbrains' ? 'jetbrains' : 'default');
  const [customAccent, setCustomAccent] = useState(() => localStorage.getItem('foco-custom-accent') || '');
  const [visibleSections, setVisibleSections] = useState(() => {
    try { return JSON.parse(localStorage.getItem('foco-visible-sections') || '{}'); }
    catch { return {}; }
  });

  useEffect(() => {
    if (!menuAbierto) return;
    const cerrarConEscape = evento => {
      if (evento.key === 'Escape') {
        evento.preventDefault();
        setMenuAbierto(false);
      }
    };
    window.addEventListener('keydown', cerrarConEscape);
    return () => window.removeEventListener('keydown', cerrarConEscape);
  }, [menuAbierto]);

  useEffect(() => {
    if (menuAbierto) {
      menuWasOpenRef.current = true;
      menuRef.current?.querySelector('nav button')?.focus();
    } else if (menuWasOpenRef.current) {
      menuWasOpenRef.current = false;
      menuButtonRef.current?.focus();
    }
  }, [menuAbierto]);

  useEffect(() => {
    const handleZoomWheel = evento => {
      if (window.innerWidth <= 700 || !evento.ctrlKey) return;
      evento.preventDefault();
      setZoom(zoomActual => {
        const cambio = evento.deltaY < 0 ? 10 : -10;
        return Math.min(150, Math.max(80, zoomActual + cambio));
      });
    };
    window.addEventListener('wheel', handleZoomWheel, { passive: false });
    return () => window.removeEventListener('wheel', handleZoomWheel);
  }, []);
  // El nombre y la foto también se guardan aparte del espacio, solo en este dispositivo, igual que en Tramo de escritorio.
  const profileHydrated = useRef(false);
  useEffect(() => {
    if (loaded.vaultStatus || loaded.error) return;
    if (!profileHydrated.current) {
      profileHydrated.current = true;
      const stored = readProfile().name;
      if (!data.name && stored) { setData(d => ({ ...d, name: stored })); return; }
    }
    writeProfile({ name: data.name });
  }, [data.name, loaded.vaultStatus, loaded.error]);
  useEffect(() => { if (!loaded.vaultStatus) writeProfile({ photo: profilePhoto }); }, [profilePhoto, loaded.vaultStatus]);
  useEffect(() => { localStorage.setItem('nexo-zoom', String(zoom)); }, [zoom]);
  useEffect(() => { localStorage.setItem('nexo-theme', theme); }, [theme]);
  useEffect(() => { if (customAccent) localStorage.setItem('foco-custom-accent', customAccent); else localStorage.removeItem('foco-custom-accent'); }, [customAccent]);
  useEffect(() => { localStorage.setItem('foco-visible-sections', JSON.stringify(visibleSections)); }, [visibleSections]);
  useEffect(() => { localStorage.setItem('nexo-learning-enabled', String(learningEnabled)); }, [learningEnabled]);
  useEffect(() => { localStorage.setItem('nexo-pomodoro-enabled', String(pomodoroEnabled)); }, [pomodoroEnabled]);
  useEffect(() => { localStorage.setItem('nexo-classes-enabled', String(classesEnabled)); }, [classesEnabled]);
  useEffect(() => { localStorage.setItem('foco-bulk-tasks-enabled', String(bulkTasksEnabled)); }, [bulkTasksEnabled]);
  useEffect(() => { setSubfolderFilter(null); }, [selected]);
  useEffect(() => {
    if (loaded.readOnly) return undefined;
    let current = true;
    workspaceStorage.save(data).then(result => {
      if (current) setStorageError(result.ok ? loaded.error || '' : result.error);
    });
    return () => { current = false; };
  }, [data, loaded.error, loaded.readOnly]);
  // --- Secciones protegidas ---
  useEffect(() => { protectedSpace.setWorkspaceProvider(() => dataRef.current); }, []);
  useEffect(() => { protectedSpace.clock.configure({ graceMs: data.protection?.graceMs, inactivityMs: data.protection?.inactivityMs }); }, [data.protection?.graceMs, data.protection?.inactivityMs]);
  // Al bloquear: se quita de la pantalla todo lo protegido (datos, selección, historial, búsqueda y formularios abiertos).
  useEffect(() => {
    protectedSpace.setLockHandler(() => {
      const view_ = protectedSpace.lockedView(dataRef.current);
      workspaceStorage.rebase(view_);
      flushSync(() => {
        setData(view_); setSelected(null); setSubfolderFilter(null); setSearch(''); setModal(null); setDraft({}); setUnlockOpen(false);
        navigationRef.current = navigationRef.current.map(location => ({ ...location, selected: null })).filter((location, index, list) => index === 0 || location.view !== list[index - 1].view);
        navigationIndexRef.current = Math.min(navigationIndexRef.current, navigationRef.current.length - 1);
      });
    });
    return () => protectedSpace.setLockHandler(null);
  }, []);
  // Al desbloquear: se suma lo protegido a lo que hay en pantalla y se aplican los bloques de Pomodoro que quedaron en cola.
  const handleUnlocked = useCallback(protectedPart => {
    const merged = protectedSpace.mergeUnlocked(dataRef.current, protectedPart);
    const queued = protectedSpace.drainPomodoro();
    const counts = queued.reduce((map, item) => map.set(item.taskId, (map.get(item.taskId) || 0) + 1), new Map());
    const withQueue = counts.size ? { ...merged, focusBlocks: (merged.focusBlocks || []).map(block => counts.has(block.id) ? { ...block, concentrationSessions: (Number(block.concentrationSessions) || 0) + counts.get(block.id) } : block) } : merged;
    workspaceStorage.rebase(withQueue);
    flushSync(() => setData(withQueue));
    setUnlockOpen(false);
  }, []);
  const gatedKey = { projects: 'projects', ideas: 'ideas', videos: 'videos', learning: 'learning' }[view];
  const sectionGated = protectedLocked && Boolean(gatedKey) && protectionCollections.includes(gatedKey);
  const project = data.projects.find(p => p.id === selected);
  const overdueTasks = data.tasks.filter(t => !t.done && t.date && t.date < today());
  const todayTasks = data.tasks.filter(t => !t.done && t.date === today());
  const datedTodayTasks = data.tasks.filter(t => t.date === today());
  const completedTodayTasks = datedTodayTasks.filter(t => t.done).length;
  const todayPriorityRank = { high: 0, medium: 1, low: 2, none: 3 };
  const orderedTodayTasks = [...todayTasks].sort((a, b) => {
    const aHasManualOrder = Number.isFinite(a.todayOrder);
    const bHasManualOrder = Number.isFinite(b.todayOrder);
    if (aHasManualOrder || bHasManualOrder) return (aHasManualOrder ? a.todayOrder : Number.MAX_SAFE_INTEGER) - (bHasManualOrder ? b.todayOrder : Number.MAX_SAFE_INTEGER);
    return (todayPriorityRank[a.priority || 'none'] ?? 3) - (todayPriorityRank[b.priority || 'none'] ?? 3);
  });
  const currentTask = orderedTodayTasks[0] || null;
  const followingTodayTasks = orderedTodayTasks.slice(1);
  const videoFolders = data.videoFolders || [];
  const videos = data.videos || [];
  const watchedVideoCount = videos.filter(video => video.watched).length;
  const filteredVideos = videos.filter(video => selectedVideoFolder === '__watched__' ? video.watched : !selectedVideoFolder ? true : selectedVideoFolder === '__unfiled__' ? !video.folderId : video.folderId === selectedVideoFolder);
  const nextTasks = data.tasks.filter(t => !t.done && (!t.date || t.date > today()) && (!classesEnabled || !t.classSeriesId || Boolean(t.date)));
  const completedTasks = data.tasks.filter(t => t.done);
  const focusBlocks = data.focusBlocks || [];
  const classGroups = Array.from(data.tasks.filter(task => task.classSeriesId).reduce((groups, task) => {
    const id = task.classSeriesId;
    const group = groups.get(id) || { id, name: task.classSeriesName || 'Clases', tasks: [] };
    group.tasks.push(task);
    groups.set(id, group);
    return groups;
  }, new Map()).values()).sort((a, b) => a.name.localeCompare(b.name, 'es'));
  const applyLocation = location => { setView(location.view); setSelected(location.selected || null); setSearch(''); setMenuAbierto(false); if (location.view !== 'videos') setSelectedVideoFolder('__home__'); };
  const navigate = target => {
    const location = { view: target, selected: null };
    const history = navigationRef.current.slice(0, navigationIndexRef.current + 1);
    if (history.at(-1)?.view !== location.view || history.at(-1)?.selected !== location.selected) history.push(location);
    navigationRef.current = history;
    navigationIndexRef.current = history.length - 1;
    applyLocation(location);
  };
  const openProject = id => {
    const location = { view: 'projects', selected: id };
    const history = navigationRef.current.slice(0, navigationIndexRef.current + 1);
    if (history.at(-1)?.view !== location.view || history.at(-1)?.selected !== location.selected) history.push(location);
    navigationRef.current = history;
    navigationIndexRef.current = history.length - 1;
    setTab('tasks');
    applyLocation(location);
  };
  const stepNavigation = direction => {
    const nextIndex = navigationIndexRef.current + direction;
    if (nextIndex < 0 || nextIndex >= navigationRef.current.length) return;
    const currentLocation = navigationRef.current[navigationIndexRef.current];
    const nextLocation = navigationRef.current[nextIndex];
    const currentProject = currentLocation?.selected && data.projects.find(item => item.id === currentLocation.selected);
    // Al volver desde una subcarpeta a su carpeta padre, mostrar el nivel
    // de subcarpetas para que el retroceso conserve el contexto del árbol.
    if (currentProject?.parentId && nextLocation?.selected === currentProject.parentId) setTab('folders');
    navigationIndexRef.current = nextIndex;
    applyLocation(navigationRef.current[nextIndex]);
  };
  const backToParentProject = project => {
    if (!project?.parentId) return navigate('projects');
    setTab('folders');
    openProject(project.parentId);
  };
  const openModal = (type, values = {}) => { if (type === 'video' || type === 'editVideo') { setThumbnailMode('file'); setThumbnailError(''); } setDraft(values); setModal(type); setMenuAbierto(false); };
  const startInlineTaskEdit = task => {
    inlineTaskCancelRef.current = null;
    setEditingTaskId(task.id);
    setEditingTaskTitle(task.title);
  };
  const saveInlineTaskTitle = (task, value) => {
    if (inlineTaskCancelRef.current === task.id) {
      inlineTaskCancelRef.current = null;
      return;
    }
    const title = value.trim();
    if (title && title !== task.title) {
      setData(current => ({ ...current, tasks: current.tasks.map(item => item.id === task.id ? { ...item, title } : item) }));
    }
    setEditingTaskId(current => current === task.id ? null : current);
  };

  const closeCaptureFlow = () => {
    setCaptureBusy(false); setCaptureSources([]); setCapturedScreen(null); setCaptureCrop(null); setCaptureError('');
    setModal(captureReturnModalRef.current || 'video');
  };
  const beginScreenCapture = async () => {
    captureReturnModalRef.current = modal;
    setCaptureError(''); setCaptureBusy(true); setModal('screenPicker');
    try {
      const result = await window.nexo.listCaptureSources();
      if (!result.ok) throw new Error(result.error);
      setCaptureSources(result.value);
      if (!result.value.length) setCaptureError('No se encontraron pantallas ni ventanas disponibles.');
    } catch (error) { setCaptureError(error.message || 'No se pudieron buscar las pantallas.'); }
    finally { setCaptureBusy(false); }
  };
  const selectCaptureSource = async source => {
    setCaptureBusy(true); setCaptureError('');
    try {
      const result = await window.nexo.captureScreenSource(source.id);
      if (!result.ok) throw new Error(result.error);
      setCapturedScreen(result.value); setCaptureCrop(null); setModal('screenCrop');
    } catch (error) { setCaptureError(error.message || 'No se pudo capturar esa pantalla.'); }
    finally { setCaptureBusy(false); }
  };
  const updateCaptureCrop = event => {
    const stageBounds = captureStageRef.current?.getBoundingClientRect();
    const imageBounds = captureImageRef.current?.getBoundingClientRect();
    const interaction = captureInteractionRef.current;
    if (!interaction || !stageBounds || !imageBounds) return;
    const minX = imageBounds.left - stageBounds.left;
    const minY = imageBounds.top - stageBounds.top;
    const maxX = minX + imageBounds.width;
    const maxY = minY + imageBounds.height;
    const x = Math.max(minX, Math.min(maxX, event.clientX - stageBounds.left));
    const y = Math.max(minY, Math.min(maxY, event.clientY - stageBounds.top));
    const original = interaction.crop;
    if (interaction.mode === 'draw') {
      setCaptureCrop({ x: Math.min(interaction.x, x), y: Math.min(interaction.y, y), width: Math.abs(x - interaction.x), height: Math.abs(y - interaction.y) });
      return;
    }
    if (interaction.mode === 'move') {
      const nextX = Math.max(minX, Math.min(maxX - original.width, original.x + x - interaction.x));
      const nextY = Math.max(minY, Math.min(maxY - original.height, original.y + y - interaction.y));
      setCaptureCrop({ ...original, x: nextX, y: nextY });
      return;
    }
    let left = original.x; let top = original.y;
    let right = original.x + original.width; let bottom = original.y + original.height;
    if (interaction.handle.includes('w')) left = Math.max(minX, Math.min(right - 8, original.x + x - interaction.x));
    if (interaction.handle.includes('e')) right = Math.min(maxX, Math.max(left + 8, original.x + original.width + x - interaction.x));
    if (interaction.handle.includes('n')) top = Math.max(minY, Math.min(bottom - 8, original.y + y - interaction.y));
    if (interaction.handle.includes('s')) bottom = Math.min(maxY, Math.max(top + 8, original.y + original.height + y - interaction.y));
    setCaptureCrop({ x: left, y: top, width: right - left, height: bottom - top });
  };
  const finishScreenCapture = () => {
    const image = captureImageRef.current;
    const stageBounds = captureStageRef.current?.getBoundingClientRect();
    const imageBounds = image?.getBoundingClientRect();
    if (!image || !stageBounds || !imageBounds || !captureCrop || captureCrop.width < 8 || captureCrop.height < 8) {
      setCaptureError('Arrastrá para seleccionar una zona de la captura.'); return;
    }
    const imageOffsetX = imageBounds.left - stageBounds.left;
    const imageOffsetY = imageBounds.top - stageBounds.top;
    const cropLeft = Math.max(captureCrop.x, imageOffsetX);
    const cropTop = Math.max(captureCrop.y, imageOffsetY);
    const cropRight = Math.min(captureCrop.x + captureCrop.width, imageOffsetX + imageBounds.width);
    const cropBottom = Math.min(captureCrop.y + captureCrop.height, imageOffsetY + imageBounds.height);
    if (cropRight - cropLeft < 8 || cropBottom - cropTop < 8) {
      setCaptureError('El recuadro tiene que quedar sobre la imagen.'); return;
    }
    const scaleX = image.naturalWidth / imageBounds.width;
    const scaleY = image.naturalHeight / imageBounds.height;
    const sourceX = Math.round((cropLeft - imageOffsetX) * scaleX);
    const sourceY = Math.round((cropTop - imageOffsetY) * scaleY);
    const sourceWidth = Math.max(1, Math.round((cropRight - cropLeft) * scaleX));
    const sourceHeight = Math.max(1, Math.round((cropBottom - cropTop) * scaleY));
    const canvas = document.createElement('canvas');
    const shrink = Math.min(1, 1280 / Math.max(sourceWidth, sourceHeight));
    canvas.width = Math.max(1, Math.round(sourceWidth * shrink));
    canvas.height = Math.max(1, Math.round(sourceHeight * shrink));
    const context = canvas.getContext('2d');
    if (!context) { setCaptureError('No se pudo preparar la miniatura.'); return; }
    context.drawImage(image, sourceX, sourceY, sourceWidth, sourceHeight, 0, 0, canvas.width, canvas.height);
    let quality = 0.88;
    let thumbnail = canvas.toDataURL('image/jpeg', quality);
    while (thumbnail.length * 0.75 > MAX_THUMBNAIL_BYTES && quality > 0.48) {
      quality -= 0.08;
      thumbnail = canvas.toDataURL('image/jpeg', quality);
    }
    if (thumbnail.length * 0.75 > MAX_THUMBNAIL_BYTES) { setCaptureError('La selección sigue siendo demasiado pesada; marcá una zona más pequeña.'); return; }
    setDraft(current => ({ ...current, thumbnail }));
    setThumbnailError(''); setCaptureError('');
    setCaptureSources([]); setCapturedScreen(null); setCaptureCrop(null);
    setModal(captureReturnModalRef.current || 'video');
  };
  const chooseThumbnail = event => {
    thumbnailPickerOpenRef.current = false;
    const file = event.target.files?.[0];
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setThumbnailError('Elegí una imagen JPG, PNG o WebP.');
      event.target.value = '';
      return;
    }
    if (file.size > MAX_THUMBNAIL_BYTES) {
      setThumbnailError('La imagen debe pesar como máximo 512 KB.');
      event.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') {
        setThumbnailError('No se pudo leer esa imagen.');
        return;
      }
      setDraft(current => ({ ...current, thumbnail: reader.result }));
      setThumbnailError('');
    };
    reader.onerror = () => setThumbnailError('No se pudo leer esa imagen.');
    reader.readAsDataURL(file);
    event.target.value = '';
  };

  const videoMime = name => ({ mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', ogv: 'video/ogg' }[name.split('.').pop()?.toLowerCase()] || 'application/octet-stream');
  useEffect(() => () => { if (playingVideo?.url) URL.revokeObjectURL(playingVideo.url); }, [playingVideo]);
  // Tramo Web completa título, canal y miniatura al pegar un enlace de YouTube. Offline no sale a internet.
  useEffect(() => {
    setMetaState({ status: '', message: '' });
    if (modal !== 'video' || !window.nexo.isWeb || draft.localFileId || draft.pendingFile || !isYouTubeUrl(draft.url)) return undefined;
    const url = draft.url;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setMetaState({ status: 'loading', message: 'Buscando los datos del video…' });
      try {
        const meta = await fetchVideoMeta(url, { signal: controller.signal });
        setDraft(current => current.url === url ? mergeVideoMeta(current, meta) : current);
        setMetaState({ status: 'done', message: 'Completamos los datos desde YouTube. Podés cambiarlos.' });
      } catch (error) { if (error.name !== 'AbortError') setMetaState({ status: 'error', message: error.message }); }
    }, 400);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [modal, draft.url, draft.localFileId, draft.pendingFile]);
  // Detalle del video: guarda al escribir y permite pasar al video anterior o siguiente de la lista.
  const updateVideoDetail = patch => {
    setDraft(current => ({ ...current, ...patch }));
    const stored = {};
    if ('title' in patch) { if (!patch.title.trim()) return; stored.title = patch.title.trim(); }
    if ('channel' in patch) stored.channel = patch.channel.trim() || undefined;
    if ('note' in patch) stored.note = patch.note;
    const videoId = draft.videoId;
    setData(d => ({ ...d, videos: d.videos.map(video => video.id === videoId ? { ...video, ...stored } : video) }));
  };
  const goToVideo = step => {
    const ids = draft.siblings || [];
    if (ids.length < 2) return;
    const index = (draft.index + step + ids.length) % ids.length;
    const next = (data.videos || []).find(video => video.id === ids[index]);
    if (!next) return;
    setDraft({ videoId: next.id, title: next.title, channel: next.channel || '', note: next.note || '', url: next.url || '', localFileId: next.localFileId || '', thumbnail: next.thumbnail || '', duration: next.duration || 0, siblings: ids, index });
  };
  // La duración se conoce al cargar el reproductor; se guarda para mostrar la línea de tiempo la próxima vez.
  const rememberVideoDuration = seconds => {
    const id = draft.videoId;
    const stored = (data.videos || []).find(video => video.id === id);
    if (!stored || stored.duration === seconds) return;
    setDraft(current => current.videoId === id ? { ...current, duration: seconds } : current);
    setData(d => ({ ...d, videos: d.videos.map(video => video.id === id ? { ...video, duration: seconds } : video) }));
  };
  const insertVideoTimestamp = () => {
    const current = draft.note || '';
    const knownTime = Boolean(draft.duration) && videoPositionRef.current >= 0;
    const stamp = knownTime ? `[${formatTime(videoPositionRef.current)}] ` : '[00:00] ';
    const note = `${current}${current && !current.endsWith('\n') ? '\n' : ''}${stamp}`;
    updateVideoDetail({ note, preview: false });
    window.setTimeout(() => {
      const field = document.getElementById('video-detail-comment');
      if (!field) return;
      field.focus();
      if (knownTime) field.setSelectionRange(field.value.length, field.value.length);
      else field.setSelectionRange(field.value.length - 7, field.value.length - 2);
    }, 0);
  };
  const lookupVideoMeta = async () => {
    setMetaState({ status: 'loading', message: 'Buscando los datos del video…' });
    try {
      const meta = await fetchVideoMeta(draft.url);
      setDraft(current => mergeVideoMeta(current, meta, true));
      setMetaState({ status: 'done', message: 'Datos actualizados desde YouTube.' });
    } catch (error) { setMetaState({ status: 'error', message: error.message }); }
  };
  const openVideo = async url => {
    setVideoOpenError('');
    try {
      const result = await window.nexo.openExternal(url);
      if (!result.ok) setVideoOpenError(result.error || 'No se pudo abrir el enlace en el navegador.');
    } catch {
      setVideoOpenError('No se pudo abrir el enlace en el navegador.');
    }
  };

  const addProjectVideo = (projectId, file) => {
    if (data.videos.some(video => video.localFileId === file.id)) return false;
    const project = data.projects.find(item => item.id === projectId);
    const title = file.name.replace(/\.[^.]+$/, '') || file.name;
    setData(current => ({ ...current, videos: [...(current.videos || []), { id: uid(), title: title.slice(0, 100), localFileId: file.id, fileName: file.name, projectId, folderId: videoFolders.some(folder => folder.id === selectedVideoFolder) ? selectedVideoFolder : '' }] }));
    setVideoMessage(`“${title}” quedó vinculado desde ${project?.name || 'el proyecto'}.`);
    navigate('videos');
    return true;
  };
  const openLocalVideo = async video => {
    setVideoOpenError('');
    try {
      const result = await window.nexo.readFile(video.localFileId);
      if (!result.ok) throw new Error(result.error);
      const blob = new Blob([result.value], { type: videoMime(video.fileName || video.title) });
      setPlayingVideo({ url: URL.createObjectURL(blob), title: video.title });
      setModal('playVideo');
    } catch (error) { setVideoOpenError(error.message || 'No se pudo abrir el video local.'); }
  };
  const setVideoThumbnailFromFile = (video, file) => {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) { setVideoOpenError('Usá una imagen JPG, PNG o WebP para la miniatura.'); return; }
    if (file.size > MAX_THUMBNAIL_BYTES) { setVideoOpenError('La miniatura puede pesar hasta 512 KB.'); return; }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') { setVideoOpenError('No se pudo leer esa imagen.'); return; }
      setData(current => ({ ...current, videos: current.videos.map(item => item.id === video.id ? { ...item, thumbnail: reader.result } : item) }));
      setVideoOpenError(''); setVideoMessage(`Miniatura actualizada para “${video.title}”.`);
    };
    reader.onerror = () => setVideoOpenError('No se pudo leer esa imagen.');
    reader.readAsDataURL(file);
  };
  const openDroppedVideoLink = raw => {
    const candidate = String(raw || '').split(/\r?\n/).map(line => line.trim()).find(line => line && !line.startsWith('#'));
    try {
      const url = new URL(candidate);
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return false;
      setVideoOpenError(''); setVideoMessage('');
      openModal('video', { title: url.hostname.replace(/^www\./, '').slice(0, 100), url: url.href, thumbnail: '', folderId: videoFolders.some(folder => folder.id === selectedVideoFolder) ? selectedVideoFolder : '' });
      return true;
    } catch { return false; }
  };
  const pasteVideoLink = async () => {
    const result = await window.nexo.readClipboardText();
    if (!result.ok || !openDroppedVideoLink(result.value)) setVideoOpenError('El portapapeles no contiene un enlace http o https válido.');
  };  const handleVideosDrop = event => {
    event.preventDefault();
    const dropped = Array.from(event.dataTransfer?.files || []);
    const videoFile = dropped.find(file => file.type.startsWith('video/') || /\.(mp4|m4v|webm|mov|ogv)$/i.test(file.name));
    if (videoFile) {
      setVideoOpenError(''); setVideoMessage('');
      openModal('video', { title: (videoFile.name.replace(/\.[^.]+$/, '') || videoFile.name).slice(0, 100), url: '', thumbnail: '', pendingFile: videoFile, projectId: selected || '', folderId: videoFolders.some(folder => folder.id === selectedVideoFolder) ? selectedVideoFolder : '' });
      return;
    }
    if (dropped.length) return;
    const droppedUrl = event.dataTransfer?.getData('text/uri-list') || event.dataTransfer?.getData('text/plain');
    if (!openDroppedVideoLink(droppedUrl)) setVideoOpenError('Soltá un enlace http o https para agregar un video.');
  };
  const handleVideosPaste = event => {
    if (event.target.closest('input, textarea, [contenteditable="true"]')) return;
    const pasted = event.clipboardData?.getData('text/uri-list') || event.clipboardData?.getData('text/plain');
    if (openDroppedVideoLink(pasted)) event.preventDefault();
  };
  const patchProject = changes => setData(d => ({ ...d, projects: d.projects.map(p => p.id === selected ? { ...p, ...changes } : p) }));

  const addTask = (
  title,
  projectId = '',
  date = today(),
  durationMinutes = 0,
  priority = 'none'
  ) => {
    setData(dataActual => ({
  ...dataActual,
  tasks: [
    ...dataActual.tasks,
    {
      id: uid(),
      title: title.trim(),
      projectId,
      date,
      durationMinutes,
      priority,
      done: false,
    },
  ],
    }));
    return true;
  };

  const addClassSeries = (title, count, projectId = '') => {
    const name = title.trim();
    const total = Number(count);
    if (!name || !Number.isInteger(total) || total < 1 || total > 50 || (projectId && !data.projects.some(item => item.id === projectId))) return false;
    const classSeriesId = uid();
    const newTasks = Array.from({ length: total }, (_, index) => ({
      id: uid(),
      title: `${name}: clase ${index + 1}`,
      projectId,
      date: '',
      durationMinutes: 0,
      priority: 'none',
      done: false,
      classSeriesId,
      classSeriesName: name,
      classNumber: index + 1,
    }));
    setData(current => ({ ...current, tasks: [...current.tasks, ...newTasks] }));
    return true;
  };

  const newTask = () => openModal('task',{
      title: '',
      projectId: selected || '',
      date: view === 'next' ? '' : today(),
      priority : 'none',
  });

  useEffect(() => {
    const handleKeyboard = event => {
      const key = event.key.toLowerCase();
      const command = event.ctrlKey || event.metaKey;
      if (command && ['+', '=', '-', '0'].includes(key)) {
        event.preventDefault();
        if (window.innerWidth <= 700) return;
        setZoom(current => key === '0' ? 100 : Math.min(150, Math.max(80, current + (key === '-' ? -10 : 10))));
        return;
      }
      if (!command || event.altKey) return;
      if (key === 'n') { event.preventDefault(); newTask(); }
      if (key === 'k') {
        event.preventDefault();
        navigate('projects');
        window.setTimeout(() => document.querySelector('[aria-label="Buscar carpeta"]')?.focus(), 0);
      }
      if (key === ',') { event.preventDefault(); navigate('settings'); }
      const destinations = { '1': 'today', '2': 'next', '3': 'completed', '4': 'projects', '5': 'ideas', '6': 'videos', '7': 'settings', '8': 'guide', ...(learningEnabled ? { '9': 'learning' } : {}) };
      if (destinations[key]) { event.preventDefault(); navigate(destinations[key]); }
    };
    window.addEventListener('keydown', handleKeyboard);
    return () => window.removeEventListener('keydown', handleKeyboard);
  });
  const submit = async e => {
    e.preventDefault();
    if (modal === 'project' || modal === 'edit') {
      if (!draft.name.trim()) return;
      if (modal === 'edit') patchProject({ ...draft, name: draft.name.trim() });
      else { const id = uid(); setData(d => ({ ...d, projects: [...d.projects, { ...draft, parentId: selected || null, name: draft.name.trim(), id, notes: '', notesList: [], links: [], createdAt: today() }] })); openProject(id); }
    } else if (modal === 'task') {
      if (!draft.title.trim()) return;
      if (!addTask(draft.title, draft.projectId, draft.date, 0, draft.priority || 'none')) return;
    }
    else if (modal === 'editTask') {
      const existingTask = data.tasks.find(task => task.id === draft.taskId);
      if (!existingTask || !draft.title.trim()) return;
      if (draft.projectId && !data.projects.some(item => item.id === draft.projectId)) return;
      setData(current => ({ ...current, tasks: current.tasks.map(task => task.id === draft.taskId ? { ...task, title: draft.title.trim(), date: draft.date || '', projectId: draft.projectId || '', priority: draft.priority || 'none' } : task) }));
    }
    else if (modal === 'moveTask') {
      const destination = draft.destination || 'today';
      setData(current => ({
        ...current,
        tasks: current.tasks.map(task => {
          if (task.id !== draft.taskId) return task;
          if (destination === 'today') return { ...task, projectId: '', date: today() };
          const projectId = destination.replace('project:', '');
          return current.projects.some(item => item.id === projectId) ? { ...task, projectId, date: '' } : task;
        }),
      }));
    }
    else if (modal === 'idea') { if (!draft.text.trim()) return; setData(d => ({ ...d, ideas: [...d.ideas, { id: uid(), text: draft.text.trim(), color: draft.color || 'sage' }] })); }
    else if (modal === 'editIdea') { if (!draft.text.trim()) return; setData(d => ({ ...d, ideas: d.ideas.map(idea => idea.id === draft.ideaId ? { ...idea, text: draft.text.trim(), color: draft.color || 'sage' } : idea) })); }
    else if (modal === 'link') {
      let url; try { url = new URL(draft.url); } catch { return; }
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || !draft.title.trim()) return;
      patchProject({ links: [...project.links, { id: uid(), title: draft.title.trim(), url: url.href }] });
    }
    else if (modal === 'video' && draft.pendingFile) {
      if (!draft.title.trim() || !draft.projectId) { setThumbnailError('Elegí el proyecto donde se guardará el video.'); return; }
      try {
        const file = draft.pendingFile;
        if (file.size > 50 * 1024 * 1024) throw new Error('Cada archivo puede pesar hasta 50 MB.');
        const result = await window.nexo.importDroppedFiles(draft.projectId, [{ name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) }]);
        if (!result.ok) throw new Error(result.error);
        const saved = [...result.value].reverse().find(item => item.name === file.name);
        if (!saved) throw new Error('No se pudo guardar el video.');
        setData(d => ({ ...d, videos: [...(d.videos || []), { id: uid(), title: draft.title.trim(), localFileId: saved.id, fileName: saved.name, projectId: draft.projectId, folderId: draft.folderId || '', ...(draft.channel?.trim() ? { channel: draft.channel.trim() } : {}), ...(draft.thumbnail ? { thumbnail: draft.thumbnail } : {}) }] }));
      } catch (error) { setThumbnailError(error.message || 'No se pudo guardar el video.'); return; }
    }
    else if (modal === 'video') {
      let url; try { url = new URL(draft.url); } catch { return; }
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || !draft.title.trim()) return;
      setData(d => ({ ...d, videos: [...(d.videos || []), { id: uid(), title: draft.title.trim(), url: url.href, folderId: draft.folderId || '', ...(draft.channel?.trim() ? { channel: draft.channel.trim() } : {}), ...(draft.thumbnail ? { thumbnail: draft.thumbnail } : {}) }] }));
    }
    else if (modal === 'editVideo') {
      if (!draft.title.trim()) return;
      if (draft.localFileId) {
        setData(d => ({ ...d, videos: d.videos.map(video => video.id === draft.videoId ? { ...video, title: draft.title.trim(), channel: draft.channel?.trim() || undefined, folderId: draft.folderId || '', thumbnail: draft.thumbnail || undefined } : video) }));
      } else {
        let url; try { url = new URL(draft.url); } catch { return; }
        if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return;
        setData(d => ({ ...d, videos: d.videos.map(video => video.id === draft.videoId ? { ...video, title: draft.title.trim(), channel: draft.channel?.trim() || undefined, url: url.href, folderId: draft.folderId || '', thumbnail: draft.thumbnail || undefined } : video) }));
      }
    }
    else if (modal === 'videoDetail') {
      // El detalle guarda mientras se escribe; Enter solo lo cierra.
    }
    else if (modal === 'deleteVideo') {
      setData(d => ({ ...d, videos: d.videos.filter(video => video.id !== draft.videoId) }));
    }
    else if (modal === 'deleteTask') {
      setData(d => ({ ...d, tasks: d.tasks.filter(task => task.id !== draft.taskId) }));
    }
    else if (modal === 'deleteClassTasks') {
      const selectedIds = new Set(draft.taskIds || []);
      setData(d => ({ ...d, tasks: d.tasks.filter(task => !selectedIds.has(task.id)) }));
      setSelectedClassTasks(current => current.filter(id => !selectedIds.has(id)));
    }
    else if (modal === 'deleteIdea') {
      setData(d => ({ ...d, ideas: d.ideas.filter(idea => idea.id !== draft.ideaId) }));
    }
    else if (modal === 'videoFolder') {
      const name = draft.name.trim();
      if (!name) return;
      if (videoFolders.some(folder => folder.name.toLocaleLowerCase() === name.toLocaleLowerCase())) { setVideoFolderError('Ya existe una carpeta con ese nombre.'); return; }
      setData(d => ({ ...d, videoFolders: [...(d.videoFolders || []), { id: uid(), name }] }));
    }
    else if (modal === 'editVideoFolder') {
      const name = draft.name.trim();
      if (!name) return;
      if (videoFolders.some(folder => folder.id !== draft.folderId && folder.name.toLocaleLowerCase() === name.toLocaleLowerCase())) { setVideoFolderError('Ya existe una carpeta con ese nombre.'); return; }
      setData(d => ({ ...d, videoFolders: (d.videoFolders || []).map(folder => folder.id === draft.folderId ? { ...folder, name } : folder) }));
    }
    else if (modal === 'deleteVideoFolder') {
      setData(d => ({ ...d, videoFolders: (d.videoFolders || []).filter(folder => folder.id !== draft.folderId), videos: (d.videos || []).map(video => video.folderId === draft.folderId ? { ...video, folderId: '' } : video) }));
      setSelectedVideoFolder('__home__');
    }
    else if (modal === 'deleteProject') {
      try {
        const result = await window.nexo.deleteProject(draft.projectId);
        if (!result.ok) throw new Error(result.error);
        setData(result.value.workspace);
        setSelected(null);
        setView('projects');
        setStorageError('');
      } catch (error) {
        setStorageError(error.message || 'No se pudo eliminar la carpeta.');
        return;
      }
    }
    setModal(null);
  };
  const reorderTodayTask = (draggedId, targetId) => {
    if (!draggedId || !targetId || draggedId === targetId) return;
    setData(d => {
      const rank = { high: 0, medium: 1, low: 2, none: 3 };
      const todayItems = d.tasks.filter(task => !task.done && task.date === today()).sort((a, b) => {
        const aManual = Number.isFinite(a.todayOrder); const bManual = Number.isFinite(b.todayOrder);
        if (aManual || bManual) return (aManual ? a.todayOrder : Number.MAX_SAFE_INTEGER) - (bManual ? b.todayOrder : Number.MAX_SAFE_INTEGER);
        return (rank[a.priority || 'none'] ?? 3) - (rank[b.priority || 'none'] ?? 3);
      });
      const from = todayItems.findIndex(task => task.id === draggedId);
      const to = todayItems.findIndex(task => task.id === targetId);
      if (from < 0 || to < 0) return d;
      const [moved] = todayItems.splice(from, 1);
      todayItems.splice(to, 0, moved);
      const orderById = new Map(todayItems.map((task, index) => [task.id, index]));
      return { ...d, tasks: d.tasks.map(task => orderById.has(task.id) ? { ...task, todayOrder: orderById.get(task.id) } : task) };
    });
  };
  const reorderProjectTask = (draggedId, targetId, projectId) => {
    if (!draggedId || !targetId || draggedId === targetId || !projectId) return;
    setData(current => {
      const rank = { high: 0, medium: 1, low: 2, none: 3 };
      const pendingIds = current.tasks.filter(task => !task.done && task.projectId === projectId)
        .sort((a, b) => (rank[a.priority || 'none'] ?? 3) - (rank[b.priority || 'none'] ?? 3)).map(task => task.id);
      const stored = current.projectTaskOrders?.[projectId];
      const order = [...new Set([...(Array.isArray(stored) ? stored.filter(id => pendingIds.includes(id)) : []), ...pendingIds])];
      const from = order.indexOf(draggedId);
      const to = order.indexOf(targetId);
      if (from < 0 || to < 0) return current;
      const [moved] = order.splice(from, 1);
      order.splice(to, 0, moved);
      return { ...current, projectTaskOrders: { ...(current.projectTaskOrders || {}), [projectId]: order } };
    });
  };
  useEffect(() => {
    const finishProjectTaskDrag = event => {
      const drag = projectTaskPointerDragRef.current;
      if (!drag || (event?.pointerId != null && event.pointerId !== drag.pointerId)) return;
      projectTaskPointerDragRef.current = null;
      lastProjectTaskTargetRef.current = null;
      setDraggedProjectTaskId(null);
      setDragOverProjectTaskId(null);
    };
    const moveProjectTaskDrag = event => {
      const drag = projectTaskPointerDragRef.current;
      if (!drag || event.pointerId !== drag.pointerId) return;
      if (!drag.active && Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 6) return;
      if (!drag.active) { drag.active = true; setDraggedProjectTaskId(drag.taskId); }
      event.preventDefault();
      const target = document.elementFromPoint(event.clientX, event.clientY)?.closest('.project-task-reorder .task-project-draggable');
      const targetId = target?.dataset.taskId;
      if (!targetId || targetId === drag.taskId || lastProjectTaskTargetRef.current === targetId) return;
      const rows = [...document.querySelectorAll('.project-task-reorder .task-project-draggable')];
      const from = rows.findIndex(row => row.dataset.taskId === drag.taskId);
      const to = rows.findIndex(row => row.dataset.taskId === targetId);
      const rect = target.getBoundingClientRect();
      if (from < 0 || to < 0) return;
      if ((to > from && event.clientY < rect.top + rect.height * .56) || (to < from && event.clientY > rect.top + rect.height * .44)) return;
      const before = new Map(rows.map(row => [row.dataset.taskId, row.getBoundingClientRect().top]));
      lastProjectTaskTargetRef.current = targetId;
      setDragOverProjectTaskId(targetId);
      reorderProjectTask(drag.taskId, targetId, drag.projectId);
      requestAnimationFrame(() => requestAnimationFrame(() => {
        document.querySelectorAll('.project-task-reorder .task-project-draggable').forEach(row => {
          const delta = (before.get(row.dataset.taskId) ?? row.getBoundingClientRect().top) - row.getBoundingClientRect().top;
          if (delta) row.animate([{ transform: `translateY(${delta}px)` }, { transform: 'translateY(0)' }], { duration: 390, easing: 'cubic-bezier(.25,.75,.25,1)' });
        });
      }));
    };
    window.addEventListener('pointermove', moveProjectTaskDrag, { passive: false });
    window.addEventListener('pointerup', finishProjectTaskDrag);
    window.addEventListener('pointercancel', finishProjectTaskDrag);
    window.addEventListener('blur', finishProjectTaskDrag);
    return () => {
      window.removeEventListener('pointermove', moveProjectTaskDrag);
      window.removeEventListener('pointerup', finishProjectTaskDrag);
      window.removeEventListener('pointercancel', finishProjectTaskDrag);
      window.removeEventListener('blur', finishProjectTaskDrag);
    };
  }, []);
  useEffect(() => {
    const finishPointerDrag = event => {
      const drag = todayPointerDragRef.current;
      if (!drag || (event?.pointerId != null && event.pointerId !== drag.pointerId)) return;
      todayPointerDragRef.current = null;
      draggedTodayTaskRef.current = null;
      lastTodayDropTargetRef.current = null;
      setDraggedTodayTaskId(null);
      setDragOverTodayTaskId(null);
      document.body.classList.remove('today-task-dragging');
    };
    const movePointerDrag = event => {
      const drag = todayPointerDragRef.current;
      if (!drag || event.pointerId !== drag.pointerId) return;
      const distance = Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY);
      if (!drag.active && distance < 6) return;
      if (!drag.active) {
        drag.active = true;
        draggedTodayTaskRef.current = drag.taskId;
        setDraggedTodayTaskId(drag.taskId);
        document.body.classList.add('today-task-dragging');
      }
      event.preventDefault();
      const target = document.elementFromPoint(event.clientX, event.clientY)?.closest('.today-workspace .task-draggable');
      const targetId = target?.dataset.taskId;
      if (!targetId || targetId === drag.taskId || lastTodayDropTargetRef.current === targetId) return;
      const rows = [...document.querySelectorAll('.today-workspace .task-draggable')];
      const dragIndex = rows.findIndex(row => row.dataset.taskId === drag.taskId);
      const targetIndex = rows.findIndex(row => row.dataset.taskId === targetId);
      const targetRect = target.getBoundingClientRect();
      if (targetIndex > dragIndex && event.clientY < targetRect.top + targetRect.height * .56) return;
      if (targetIndex < dragIndex && event.clientY > targetRect.top + targetRect.height * .44) return;
      const before = new Map(rows.map(row => [row.dataset.taskId, row.getBoundingClientRect().top]));
      lastTodayDropTargetRef.current = targetId;
      setDragOverTodayTaskId(targetId);
      reorderTodayTask(drag.taskId, targetId);
      requestAnimationFrame(() => requestAnimationFrame(() => {
        document.querySelectorAll('.today-workspace .task-draggable').forEach(row => {
          const delta = (before.get(row.dataset.taskId) ?? row.getBoundingClientRect().top) - row.getBoundingClientRect().top;
          if (delta) row.animate([{ transform: `translateY(${delta}px)` }, { transform: 'translateY(0)' }], { duration: 390, easing: 'cubic-bezier(.25,.75,.25,1)' });
        });
      }));
    };
    window.addEventListener('pointermove', movePointerDrag, { passive: false });
    window.addEventListener('pointerup', finishPointerDrag);
    window.addEventListener('pointercancel', finishPointerDrag);
    window.addEventListener('blur', finishPointerDrag);
    return () => {
      window.removeEventListener('pointermove', movePointerDrag);
      window.removeEventListener('pointerup', finishPointerDrag);
      window.removeEventListener('pointercancel', finishPointerDrag);
      window.removeEventListener('blur', finishPointerDrag);
      document.body.classList.remove('today-task-dragging');
    };
  }, []);
  useEffect(() => {
    const finishFolderDrag = event => {
      const drag = todayFolderPointerDragRef.current;
      if (!drag || (event?.pointerId != null && event.pointerId !== drag.pointerId)) return;
      if (drag.active) {
        ignoreFolderClickRef.current = true;
        window.setTimeout(() => { ignoreFolderClickRef.current = false; }, 0);
      }
      todayFolderPointerDragRef.current = null;
      lastTodayFolderTargetRef.current = null;
      setDraggedTodayFolderId(null);
      setDragOverTodayFolderId(null);
    };
    const moveFolderDrag = event => {
      const drag = todayFolderPointerDragRef.current;
      if (!drag || event.pointerId !== drag.pointerId) return;
      if (!drag.active && Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 7) return;
      if (!drag.active) { drag.active = true; setDraggedTodayFolderId(drag.projectId); }
      event.preventDefault();
      const target = document.elementFromPoint(event.clientX, event.clientY)?.closest('.folder-reorder-grid .folder-draggable');
      const targetId = target?.dataset.projectId;
      if (!targetId || target.dataset.folderScope !== drag.scopeKey || targetId === drag.projectId || lastTodayFolderTargetRef.current === targetId) return;
      const grid = [...document.querySelectorAll('.folder-reorder-grid')].find(item => item.dataset.folderScope === drag.scopeKey);
      if (!grid) return;
      const cards = [...grid.querySelectorAll('.folder-draggable')];
      const from = cards.findIndex(card => card.dataset.projectId === drag.projectId);
      const to = cards.findIndex(card => card.dataset.projectId === targetId);
      const sourceRect = cards[from]?.getBoundingClientRect();
      const targetRect = target.getBoundingClientRect();
      if (from < 0 || to < 0 || !sourceRect) return;
      const horizontal = Math.abs((targetRect.left + targetRect.width / 2) - (sourceRect.left + sourceRect.width / 2)) > Math.abs((targetRect.top + targetRect.height / 2) - (sourceRect.top + sourceRect.height / 2));
      const pointer = horizontal ? event.clientX : event.clientY;
      const center = horizontal ? targetRect.left + targetRect.width / 2 : targetRect.top + targetRect.height / 2;
      if ((to > from && pointer < center) || (to < from && pointer > center)) return;
      const before = new Map(cards.map(card => [card.dataset.projectId, card.getBoundingClientRect()]));
      lastTodayFolderTargetRef.current = targetId;
      setDragOverTodayFolderId(targetId);
      setData(current => {
        const validIds = current.projects.filter(item => (item.parentId || '__root__') === drag.scopeKey).map(item => item.id);
        const savedOrder = drag.scopeKey === '__root__' ? current.todayProjectOrder : current.folderOrdersByParent?.[drag.scopeKey];
        const stored = Array.isArray(savedOrder) ? savedOrder.filter(id => validIds.includes(id)) : [];
        const order = [...new Set([...stored, ...validIds])];
        const sourceIndex = order.indexOf(drag.projectId);
        const targetIndex = order.indexOf(targetId);
        if (sourceIndex < 0 || targetIndex < 0) return current;
        const [moved] = order.splice(sourceIndex, 1);
        order.splice(targetIndex, 0, moved);
        return drag.scopeKey === '__root__'
          ? { ...current, todayProjectOrder: order }
          : { ...current, folderOrdersByParent: { ...(current.folderOrdersByParent || {}), [drag.scopeKey]: order } };
      });
      requestAnimationFrame(() => requestAnimationFrame(() => {
        grid.querySelectorAll('.folder-draggable').forEach(card => {
          const previous = before.get(card.dataset.projectId);
          if (!previous) return;
          const rect = card.getBoundingClientRect();
          const dx = previous.left - rect.left; const dy = previous.top - rect.top;
          if (dx || dy) card.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'translate(0, 0)' }], { duration: 390, easing: 'cubic-bezier(.25,.75,.25,1)' });
        });
      }));
    };
    window.addEventListener('pointermove', moveFolderDrag, { passive: false });
    window.addEventListener('pointerup', finishFolderDrag);
    window.addEventListener('pointercancel', finishFolderDrag);
    window.addEventListener('blur', finishFolderDrag);
    return () => {
      window.removeEventListener('pointermove', moveFolderDrag);
      window.removeEventListener('pointerup', finishFolderDrag);
      window.removeEventListener('pointercancel', finishFolderDrag);
      window.removeEventListener('blur', finishFolderDrag);
    };
  }, []);
  // Reprograma con un clic: Hoy → Mañana → Sin fecha → Hoy.
  const cycleTaskDate = task => {
    const tomorrowDate = new Date(); tomorrowDate.setDate(tomorrowDate.getDate() + 1);
    const tomorrow = `${tomorrowDate.getFullYear()}-${String(tomorrowDate.getMonth() + 1).padStart(2, '0')}-${String(tomorrowDate.getDate()).padStart(2, '0')}`;
    const next = task.date === today() ? tomorrow : task.date === tomorrow ? '' : today();
    setData(d => ({ ...d, tasks: d.tasks.map(item => item.id === task.id ? { ...item, date: next } : item) }));
  };
  const taskList = (tasks, selectableIds = null, focusTaskId = null, draggableToday = false, draggableProjectId = null) => {
    if (!tasks.length) return <div className="empty small-empty">Todo despejado por acá.<span>Agregá una tarea cuando la necesites.</span></div>;

    const sortedTasks = [...tasks].sort((a, b) => {
      if (draggableToday) {
        const aManual = Number.isFinite(a.todayOrder); const bManual = Number.isFinite(b.todayOrder);
        if (aManual || bManual) return (aManual ? a.todayOrder : Number.MAX_SAFE_INTEGER) - (bManual ? b.todayOrder : Number.MAX_SAFE_INTEGER);
      }
      if (draggableProjectId) {
        const order = data.projectTaskOrders?.[draggableProjectId];
        if (Array.isArray(order) && order.length) {
          const positions = new Map(order.map((id, index) => [id, index]));
          const aPosition = positions.get(a.id); const bPosition = positions.get(b.id);
          if (aPosition !== undefined || bPosition !== undefined) return (aPosition ?? Number.MAX_SAFE_INTEGER) - (bPosition ?? Number.MAX_SAFE_INTEGER);
        }
      }
      if (a.classSeriesId && a.classSeriesId === b.classSeriesId) return (a.classNumber || 0) - (b.classNumber || 0);
      const completedDifference = Number(a.done) - Number(b.done);
      if (completedDifference !== 0) return completedDifference;
      const priorityA = priorities[a.priority || 'none'] || priorities.none;
      const priorityB = priorities[b.priority || 'none'] || priorities.none;
      return priorityA.order - priorityB.order;
    });

    return <div className={`tasks ${draggableProjectId ? 'project-task-reorder' : ''}`}>{sortedTasks.map(t => {
      const priority = priorities[t.priority || 'none'] || priorities.none;
      const draggable = draggableToday || Boolean(draggableProjectId);
      return <div data-task-id={draggable ? t.id : undefined} className={`task ${t.done ? 'completed' : ''} ${focusTaskId === t.id ? 'task-current' : ''} ${draggableToday ? 'task-draggable' : ''} ${draggableProjectId ? 'task-draggable task-project-draggable' : ''} ${draggedTodayTaskId === t.id || draggedProjectTaskId === t.id ? 'is-dragging' : ''} ${(dragOverTodayTaskId === t.id && draggedTodayTaskId !== t.id) || (dragOverProjectTaskId === t.id && draggedProjectTaskId !== t.id) ? 'is-drop-target' : ''}`} key={t.id}
        onPointerDown={draggable ? event => {
          if (event.button !== 0 || event.target.closest('.task-actions, input, textarea, select')) return;
          if (event.pointerType === 'touch' && !event.target.closest('.task-drag-handle')) return;
          if (draggableToday) { lastTodayDropTargetRef.current = null; todayPointerDragRef.current = { taskId: t.id, pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, active: false }; }
          else { lastProjectTaskTargetRef.current = null; projectTaskPointerDragRef.current = { taskId: t.id, projectId: draggableProjectId, pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, active: false }; }
        } : undefined}
        >
        {selectableIds && <input className="class-bulk-checkbox" type="checkbox" checked={selectedClassTasks.includes(t.id)} aria-label={`Seleccionar ${t.title}`} onChange={event => setSelectedClassTasks(current => event.target.checked ? [...new Set([...current, t.id])] : current.filter(id => id !== t.id))} />}
        <input type="checkbox" checked={t.done} aria-label={`${t.done ? 'Reactivar' : 'Completar'} ${t.title}`} onChange={() => setData(d => ({ ...d, tasks: d.tasks.map(item => item.id === t.id ? { ...item, done: !item.done } : item) }))} />
        <div className="task-copy">
          {focusTaskId === t.id && <span className="mobile-current-status">En progreso</span>}
          <div className="task-heading-line">
            {draggable && <span className="task-drag-handle" aria-hidden="true" title="Arrastrá para cambiar el orden">⠿</span>}
            {editingTaskId === t.id
              ? <textarea className="task-title-editor" aria-label={`Editar nombre de ${t.title}`} autoFocus rows={2} maxLength={200} value={editingTaskTitle} onChange={event => setEditingTaskTitle(event.target.value)} onBlur={event => saveInlineTaskTitle(t, event.currentTarget.value)} onKeyDown={event => {
                if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); event.currentTarget.blur(); }
                if (event.key === 'Escape') { event.preventDefault(); inlineTaskCancelRef.current = t.id; setEditingTaskId(null); }
              }} />
              : <button type="button" className="task-title" aria-label={`Editar nombre: ${t.title}`} title="Hacé clic para editar el nombre" onDoubleClick={() => startInlineTaskEdit(t)}>{t.title}</button>}
            {focusTaskId === t.id && <span className="focus-task-label">En foco</span>}
            {focusTaskId === t.id && <p className="mobile-current-hint">Enfocate solo en este paso antes de pasar al siguiente.</p>}
          </div>
          <small><span className={`task-category-dot ${data.projects.find(p => p.id === t.projectId)?.color || 'personal'}`} aria-hidden="true" /><span className="task-project-name">{draggableProjectId && t.projectId === draggableProjectId ? 'General' : (data.projects.find(p => p.id === t.projectId)?.name || 'Personal')}</span><span className="separator">·</span>{draggableProjectId && !t.done ? <button type="button" className="task-date-chip" title="Cambiar la fecha: Hoy, Mañana o Sin fecha" aria-label={`Cambiar la fecha de ${t.title}`} onClick={() => cycleTaskDate(t)}>{t.date ? t.date === today() ? 'Hoy' : new Date(`${t.date}T12:00:00`).toLocaleDateString('es-AR', { day: 'numeric', month: 'short' }) : 'Sin fecha'}</button> : t.date ? t.date === today() ? 'Hoy' : new Date(`${t.date}T12:00:00`).toLocaleDateString('es-AR', { day: 'numeric', month: 'short' }) : 'Sin fecha'}{t.durationMinutes > 0 && <><span className="separator">·</span>{t.durationMinutes} min</>}{priority.className !== 'none' && <><span className="separator">·</span><span className={`priority-badge priority-${priority.className}`}><span className="priority-dot" />{priority.label}</span></>}</small>
        </div>
        {focusTaskId === t.id && (() => {
          const dayTasks = data.tasks.filter(item => item.date === today()).sort((a, b) => Number(b.done) - Number(a.done));
          const doneCount = dayTasks.filter(item => item.done).length;
          return <div className="mobile-leg-extra">
            <div className="mobile-leg-progress" role="img" aria-label={`${doneCount} de ${dayTasks.length} tramos`}>
              <span className="mobile-leg-count">{doneCount}/{dayTasks.length} tramos</span>
              <span className="mobile-leg-segments" aria-hidden="true">{dayTasks.slice(0, 6).map(item => <i key={item.id} className={item.done ? 'done' : item.id === t.id ? 'current' : ''} />)}</span>
            </div>
          </div>;
        })()}
        <div className="task-actions">
          {draggableToday && view === 'today' && focusTaskId !== t.id && currentTask && <button className="task-make-current" type="button" aria-label={`Pasar ${t.title} a tramo actual`} onClick={() => reorderTodayTask(t.id, currentTask.id)}>↑ <span>Pasar a actual</span></button>}
          <button className="task-edit" aria-label={`Editar ${t.title}`} title="Editar fecha, carpeta y prioridad" onClick={() => openModal('editTask', { taskId: t.id, title: t.title, projectId: t.projectId || '', date: t.date || '', priority: t.priority || 'none' })}>Detalles</button>
          {!t.done && <button className="task-move" aria-label={`Mover ${t.title}`} title="Mover tarea" onClick={() => openModal('moveTask', { taskId: t.id, destination: t.projectId ? `project:${t.projectId}` : 'today' })}><Icon name="folder" size={16} /></button>}
          <button className="task-delete" aria-label={`Eliminar ${t.title}`} title="Eliminar tarea" onClick={() => openModal('deleteTask', { taskId: t.id, title: t.title })}><Icon name="close" size={16} /></button>
        </div>
      </div>;
    })}</div>;
  };
  const folders = () => {
    const base = data.projects.filter(p => (p.parentId || null) === (selected || null));
    const filtered = base.filter(p => p.name.toLocaleLowerCase().includes(search.toLocaleLowerCase()));
    if (view === 'today' && !selected && data.todayProjectOrder?.length) {
      const order = new Map(data.todayProjectOrder.map((id, index) => [id, index]));
      filtered.sort((a, b) => (order.get(a.id) ?? Number.MAX_SAFE_INTEGER) - (order.get(b.id) ?? Number.MAX_SAFE_INTEGER) || base.indexOf(a) - base.indexOf(b));
    }
    const reorderRootFolders = view === 'today' && !selected && !search;
    const reorderSubfolders = view === 'projects' && Boolean(selected) && tab === 'folders' && !search;
    const draggableFolders = reorderRootFolders || reorderSubfolders;
    const folderScopeKey = selected || '__root__';
    if (reorderSubfolders && data.folderOrdersByParent?.[folderScopeKey]) {
      const order = new Map(data.folderOrdersByParent[folderScopeKey].map((id, index) => [id, index]));
      filtered.sort((a, b) => (order.get(a.id) ?? Number.MAX_SAFE_INTEGER) - (order.get(b.id) ?? Number.MAX_SAFE_INTEGER) || base.indexOf(a) - base.indexOf(b));
    }
    return <><div className={`project-grid ${draggableFolders ? 'folder-reorder-grid' : ''} ${reorderRootFolders ? 'today-folder-grid' : ''} ${reorderSubfolders ? 'project-subfolder-grid' : ''}`} data-folder-scope={draggableFolders ? folderScopeKey : undefined}>{filtered.map(p => {
      const tasks = data.tasks.filter(t => t.projectId === p.id); const done = tasks.filter(t => t.done).length;
      return <button data-project-id={draggableFolders ? p.id : undefined} data-folder-scope={draggableFolders ? folderScopeKey : undefined} className={`folder-card ${p.color} ${draggableFolders ? 'folder-draggable' : ''} ${reorderRootFolders ? 'today-folder-draggable' : ''} ${reorderSubfolders ? 'project-subfolder-draggable' : ''} ${draggedTodayFolderId === p.id ? 'is-dragging' : ''} ${dragOverTodayFolderId === p.id && draggedTodayFolderId !== p.id ? 'is-drop-target' : ''}`} key={p.id} onClick={event => { if (ignoreFolderClickRef.current) { ignoreFolderClickRef.current = false; event.preventDefault(); event.stopPropagation(); return; } openProject(p.id); }} onPointerDown={draggableFolders ? event => { if (event.button !== 0 || event.target.closest('a, input, textarea, select')) return; lastTodayFolderTargetRef.current = null; todayFolderPointerDragRef.current = { projectId: p.id, scopeKey: folderScopeKey, pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, active: false }; } : undefined}><div className="folder-top"><Icon name="folder" size={29} /><span className="folder-arrow"><Icon name="arrow" size={18} /></span>{draggableFolders && <span className="today-folder-drag-handle" aria-hidden="true" title="Arrastrá para ordenar las carpetas">⠿</span>}</div><h3>{p.name}</h3><p>{p.description || 'Un espacio para tus próximos pasos.'}</p><div className="folder-meta"><span>{tasks.length - done} pendientes</span><span>{tasks.length ? Math.round(done / tasks.length * 100) : 0}%</span></div><div className="progress"><div style={{ width: `${tasks.length ? done / tasks.length * 100 : 0}%` }} /></div></button>;
    })}<button className="new-folder" onClick={() => openModal('project', { name: '', description: '', color: 'sage' })}><span className="new-circle"><Icon name="plus" /></span><strong>{selected ? 'Nueva subcarpeta' : 'Nuevo proyecto'}</strong><span>Dale un lugar a tu próxima idea</span></button></div>{!filtered.length && search && <p className="muted">No hay carpetas que coincidan con “{search}”.</p>}</>;
  };
  const allNavItems = [['today', 'sun', 'Hoy'], ['create', 'plus', 'Crear'], ['next', 'clock', 'Próximo'], ['completed', 'check', 'Completadas'], ['projects', 'folder', 'Proyectos'], ['calendar', 'calendar', 'Calendario'], ['ideas', 'idea', 'Ideas'], ['videos', 'video', 'Videos'], ['settings', 'folder', 'Configuración'], ['guide', 'idea', 'Guía de uso']];
  const navItems = allNavItems.filter(([id]) => ['today', 'create', 'settings'].includes(id) || visibleSections[id] !== false);
  if (learningEnabled && visibleSections.learning !== false) navItems.push(['learning', 'check', 'Aprendizaje']);
  if (pomodoroEnabled && visibleSections.pomodoro !== false) navItems.push(['pomodoro', 'clock', 'Pomodoro']);
  if (classesEnabled && visibleSections.classes !== false) navItems.splice(4, 0, ['classes', 'check', 'Clases']);
  // El calendario (en el menú y dentro de Proyectos) comparte estas acciones sobre las tareas.
  const calendarProps = {
    tasks: data.tasks, projects: data.projects, today: today(), Icon,
    onToggleTask: id => setData(d => ({ ...d, tasks: d.tasks.map(item => item.id === id ? { ...item, done: !item.done } : item) })),
    onAddTask: (title, projectId, date) => addTask(title, projectId, date),
    onMoveTask: (id, date) => setData(d => ({ ...d, tasks: d.tasks.map(item => item.id === id ? { ...item, date } : item) })),
    onEditTask: t => openModal('editTask', { taskId: t.id, title: t.title, projectId: t.projectId || '', date: t.date || '', priority: t.priority || 'none' }),
    // Metas (sprints): el inicio no puede quedar en el pasado ni cambiarse después; el fin solo se corre hacia adelante.
    goals: data.goals || [],
    onAddGoal: goal => { if (!goal.start || !goal.end || goal.start < today() || goal.end < goal.start) return; setData(d => ({ ...d, goals: [...(d.goals || []), { id: uid(), name: (goal.name || 'Meta').trim().slice(0, 60) || 'Meta', start: goal.start, end: goal.end }] })); },
    onUpdateGoalEnd: (id, end) => setData(d => ({ ...d, goals: (d.goals || []).map(goal => goal.id === id && end >= goal.start && end >= today() ? { ...goal, end } : goal) })),
    onDeleteGoal: id => setData(d => ({ ...d, goals: (d.goals || []).filter(goal => goal.id !== id) })),
  };
  const title = project ? project.name : ({ today: 'Elegí tu próximo paso.', create: '¿Qué querés crear?', next: 'Lo que viene.', completed: 'Lo que ya lograste.', projects: 'Tus proyectos.', calendar: 'Tu mes, a la vista.', classes: 'Clases para avanzar.', ideas: 'Todo empieza con una idea.', videos: 'Tus videos guardados.', settings: 'Tu espacio.', guide: 'Una guía para empezar.', learning: 'Un espacio para aprender.', pomodoro: 'Tiempo para enfocarte.' })[view];

  const prepareBulkTasks = () => {
    const parsed = parseTaskList(bulkText);
    setBulkPreview(parsed.map(title => ({ id: uid(), title })));
    setBulkPrepared(true);
    setBulkError(parsed.length ? '' : 'No encontré tareas. Escribí una por renglón y volvé a preparar la lista.');
  };
  const createFromComposer = event => {
    event.preventDefault();
    if (createMode === 'multiple' && !bulkPrepared) { prepareBulkTasks(); return; }
    if (createMode === 'multiple' && !bulkTasksEnabled) return;
    if (createMode === 'multiple') {
      const tasksToCreate = bulkPreview.map(item => item.title.trim()).filter(Boolean);
      if (!bulkPrepared || !tasksToCreate.length) return;
      if (tasksToCreate.some(title => title.length > 200)) { setBulkError('Cada tarea puede tener hasta 200 caracteres. Acortá las que superen ese límite en la vista previa.'); return; }
      if (quickTarget === 'project' && !data.projects.some(item => item.id === quickProjectId)) { setBulkError('Elegí una carpeta para guardar estas tareas.'); return; }
      const projectId = quickTarget === 'project' ? quickProjectId : '';
      const date = isMobileViewport ? (quickTarget === 'today' ? quickDate || today() : quickTarget === 'next' ? quickDate : '') : (quickTarget === 'today' ? today() : '');
      const created = tasksToCreate.map(title => ({ id: uid(), title, projectId, date, durationMinutes: 0, priority: 'none', done: false }));
      setData(current => ({ ...current, tasks: [...current.tasks, ...created] }));
      setBulkText(''); setBulkPreview([]); setBulkPrepared(false); setBulkError('');
      return;
    }
    if (!quick.trim()) return;
    if (quickTarget === 'classes') {
      if (!classesEnabled || !addClassSeries(quick, quickClassCount, quickProjectId)) return;
      setQuick(''); setQuickClassCount(1); setQuickProjectId(''); return;
    }
    if (quickTarget === 'project' && !quickProjectId) return;
    const date = isMobileViewport ? (quickTarget === 'today' ? quickDate || today() : quickTarget === 'next' ? quickDate : '') : (quickTarget === 'today' ? today() : '');
    const created = addTask(quick, quickTarget === 'project' ? quickProjectId : '', date);
    if (created) { setQuick(''); setQuickDate(today()); }
  };

  const createArt = dailyCreateArt();
  const createArtStyle = { '--create-art-a': createArt.palette[0], '--create-art-b': createArt.palette[1], '--create-art-c': createArt.palette[2], '--create-art-d': createArt.palette[3] };
  const mobileHorizon = <div className="mobile-day-switch" role="group" aria-label="Tareas por fecha"><button type="button" aria-label="Mostrar tareas de hoy" aria-pressed={view === 'today'} className={view === 'today' ? 'active' : ''} onClick={() => { setQuickTarget('today'); setQuickDate(today()); navigate('today'); }}>Hoy</button><button type="button" aria-label="Mostrar tareas próximas" aria-pressed={view === 'next'} className={view === 'next' ? 'active' : ''} onClick={() => { setQuickTarget('next'); setQuickDate(''); navigate('next'); }}>Próximo</button><button type="button" aria-label="Mostrar tareas completadas" aria-pressed={view === 'completed'} className={view === 'completed' ? 'active' : ''} onClick={() => navigate('completed')}>Completadas</button></div>;
  const mobileNavShort = { calendar: 'Agenda' };
  const installApp = async () => { if (!installPrompt) return; installPrompt.prompt(); try { await installPrompt.userChoice; } catch { /* el usuario cerró el aviso */ } setInstallPrompt(null); };
  const runsInstalled = Boolean(window.matchMedia?.('(display-mode: standalone)').matches) || window.navigator.standalone === true;
  const isElectronApp = /Electron/i.test(window.navigator.userAgent);
  const isIosBrowser = /iphone|ipad|ipod/i.test(window.navigator.userAgent);
  const installSection = !isElectronApp && !runsInstalled && !appInstalled && (installPrompt || isIosBrowser)
    ? <div className="preference-section install-preference"><h2>Instalar Tramo</h2>{installPrompt
      ? <><p>Agregá Tramo a tu pantalla de inicio: se abre como una app, sin la barra del navegador, y funciona sin conexión.</p><button type="button" className="primary" onClick={installApp}>Instalar Tramo</button></>
      : <p>En Safari tocá el botón Compartir y elegí «Agregar a inicio» para tener Tramo como app y usarlo sin conexión.</p>}</div>
    : null;
  const mobileNavItems = [['today', 'home', 'Inicio'], ['projects', 'folder', 'Proyectos'], ['create', 'plus', 'Crear'], ['calendar', 'calendar', 'Calendario'], ['settings', 'user', 'Perfil']];
  const mobileNavActive = ({ today: 'today', next: 'today', completed: 'today', projects: 'projects', create: 'create', calendar: 'calendar', settings: 'settings' })[view];
  const mobileCanGoBack = Boolean(project) || view !== 'today' || navigationIndexRef.current > 0;
  return <div className="app" data-font-family={fontFamily} data-theme={theme} data-zoom={effectiveZoom} data-view={view} style={{ zoom: `${effectiveZoom}%`, '--app-zoom-viewport': `${10000 / effectiveZoom}vh`, '--create-max-width': `${102500 / effectiveZoom}px`, ...(customAccent ? { '--ui-accent': customAccent } : {}) }}>
    <aside id="main-navigation" ref={menuRef} aria-label="Menú principal" className={`sidebar ${menuAbierto ? 'sidebar-open' : ''}`}>
      <div className="sidebar-header">
        <button className="menu-close" type="button" aria-label="Cerrar menú" onClick={() => setMenuAbierto(false)}>×</button>
        <button className="brand" onClick={() => navigate('today')}><span className="brand-mark"><TramoMark size={21} /></span><Wordmark /></button>
      </div>
      <div className="workspace-label">ESPACIO PERSONAL</div>
      <nav aria-label="Navegación principal">
        {navItems.map(([id, icon, label]) => <button key={id} data-tour={`nav-${id}`} className={`nav-item ${view === id ? 'active' : ''}`} onClick={() => navigate(id)}><Icon name={icon} />{label}{id === 'today' && <span className="nav-count">{todayTasks.filter(t => !t.done).length}</span>}</button>)}
      </nav>
      <div className="sidebar-projects">
        <div className="workspace-label">MIS PROYECTOS<button className="icon-button" aria-label="Crear proyecto" onClick={() => openModal('project', { name: '', description: '', color: 'sage' })}><Icon name="plus" size={16} /></button></div>
        {data.projects.map(p => <button key={p.id} className={`project-shortcut ${selected === p.id ? 'selected' : ''}`} onClick={() => openProject(p.id)}><span className={`color-dot ${p.color}`} />{p.name}</button>)}
      </div>
      <div className="sidebar-bottom">
        <div className="account-menu-wrap" ref={accountMenuRef}>
          {accountMenuOpen && <div className="account-popover" role="menu" aria-label="Opciones de cuenta"><button type="button" role="menuitem" onClick={() => { setAccountMenuOpen(false); setMenuAbierto(false); navigate('settings'); }}>Configuración</button><button type="button" role="menuitem" className="account-quit" onClick={() => { setAccountMenuOpen(false); window.nexo?.quitApp?.(); }}>Cerrar Tramo</button></div>}
          <button className="account" data-tour="account" type="button" aria-haspopup="menu" aria-expanded={accountMenuOpen} onClick={() => setAccountMenuOpen(open => !open)}><span className="avatar">{profilePhoto ? <img src={profilePhoto} alt="" /> : profileInitial(data.name)}</span><span className="account-name">{data.name.trim() || 'Personalizar perfil'}</span><span className="account-chevron" aria-hidden="true">⌄</span></button>
        </div>
      </div>
    </aside>
    {menuAbierto && <button type="button" className="menu-overlay" aria-label="Cerrar menú" onClick={() => setMenuAbierto(false)} />}
    <main className="main">
      <div className="topline">
        <button ref={menuButtonRef} className="menu-toggle" type="button" aria-label={menuAbierto ? 'Cerrar menú' : 'Abrir menú'} aria-expanded={menuAbierto} aria-controls="main-navigation" onClick={() => setMenuAbierto(abierto => !abierto)}>
          <span /><span /><span />
        </button>
        <div className="top-navigation">
          <button type="button" className="top-brand top-brand-wordmark" aria-label="Tramo" title="Tramo" onClick={() => navigate('today')}><strong><Wordmark /></strong></button>
          <div className="top-history" aria-label="Historial de navegación">
            <button type="button" className="top-history-button" aria-label="Atrás" title="Atrás" disabled={navigationIndexRef.current <= 0} onClick={() => stepNavigation(-1)}><Icon name="back" size={16} /></button>
            <button type="button" className="top-history-button" aria-label="Adelante" title="Adelante" disabled={navigationIndexRef.current >= navigationRef.current.length - 1} onClick={() => stepNavigation(1)}><Icon name="forward" size={16} /></button>
            <button type="button" className="top-history-button" aria-label="Inicio" title="Inicio" onClick={() => navigate('today')}><Icon name="home" size={16} /></button>
          </div>
          <span className="top-breadcrumb"><span className="separator">/</span> {project ? project.name : view === 'create' ? 'Crear' : navItems.find(n => n[0] === view)?.[2] || 'Configuración'}{project && subfolderFilter && data.projects.find(p => p.id === subfolderFilter) && <><span className="separator">/</span> <span className="breadcrumb-filter">{data.projects.find(p => p.id === subfolderFilter).name}<button type="button" aria-label="Quitar el filtro de subcarpeta" title="Volver a la vista general del proyecto" onClick={() => setSubfolderFilter(null)}>✕</button></span></>}</span>
        </div>
        <span className="storage-status"><span />{window.nexo.isWeb ? 'Guardado en este navegador' : 'Sin conexión · Guardado local'}</span>
        <div className="mobile-appbar">
          {mobileCanGoBack && <button type="button" className="mobile-appbar-button" aria-label="Atrás" onClick={() => project ? backToParentProject(project) : view === 'today' ? stepNavigation(-1) : navigate('today')}><Icon name="back" size={20} /></button>}
          {!mobileCanGoBack && <span className="mobile-appbar-spacer" aria-hidden="true" />}
          <button type="button" className="mobile-wordmark" aria-label="Tramo, inicio" onClick={() => navigate('today')}>Tramo.</button>
          <button type="button" className="mobile-appbar-button" aria-label="Abrir perfil" onClick={() => navigate('settings')}><Icon name="settings" size={19} /></button>
        </div>
      </div>{protectedLocked && protectionCollections.length > 0 && <LockBanner collections={protectionCollections} onUnlock={() => setUnlockOpen(true)} />}{storageError && <p role="alert" className="warning">{storageError}</p>}{(!isMobileViewport || view !== 'today' || project) && <header className={view === 'today' && !project ? 'today-header' : undefined}>{project && <button className="back-button" onClick={() => backToParentProject(project)}><Icon name="back" size={16} />{project.parentId ? data.projects.find(p => p.id === project.parentId)?.name || 'Volver' : 'Todos los proyectos'}</button>}<div className="header-row"><div><span className="date">{new Date().toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' })}{view === 'today' && !project && <span className="today-slogan-inline"> · UN TRAMO A LA VEZ</span>}</span><h1>{title}</h1><p>{project ? project.description : ({ today: 'No hace falta resolver todo ahora.', next: 'Organizá tus próximos pasos, sin apuro.', completed: 'Tus tareas terminadas siguen disponibles para revisar.', projects: 'Cada idea tiene su lugar. Abrí una carpeta y empezá.', calendar: 'Tus tareas con fecha, todas en un solo lugar.', classes: 'Organizá tus cursos y avanzá clase por clase.', ideas: 'Guardá eso que se te ocurrió. Después le damos forma.', videos: 'Reuní clases, tutoriales y otros recursos en un solo lugar.', settings: 'Hacé que Tramo se sienta tuyo.', guide: 'Todo lo que necesitás para organizarte sin conexión.', learning: 'Registrá lo que querés aprender y celebrá cada avance.', pomodoro: 'Ajustá el reloj y avanzá una tarea por vez.' })[view]}</p></div>{project ? <button className="secondary" onClick={() => openModal('edit', { name: project.name, description: project.description, color: project.color })}>Editar carpeta</button> : view === 'today' ? <div className="today-header-tools"><div className="today-progress-compact" aria-label={`${completedTodayTasks} tareas completadas de ${datedTodayTasks.length} para hoy`}><strong>{datedTodayTasks.length ? `${completedTodayTasks} / ${datedTodayTasks.length} tramos hoy` : '0 tramos hoy'}</strong><span className="today-progress-track"><i style={{ width: `${datedTodayTasks.length ? completedTodayTasks / datedTodayTasks.length * 100 : 0}%` }} /></span></div><button className="today-theme-toggle" type="button" aria-label={theme === 'dark' ? 'Cambiar al aspecto natural' : 'Cambiar al aspecto oscuro'} title={theme === 'dark' ? 'Aspecto natural' : 'Aspecto oscuro'} onClick={() => setTheme(theme === 'dark' ? 'natural' : 'dark')}><Icon name="sun" size={23} /></button></div> : <span className="header-symbol"><Icon name={navItems.find(n => n[0] === view)?.[1] || 'sun'} size={32} /></span>}</div></header>}{project && <div className="project-delete-row"><button className="danger-button" onClick={() => { const ids = getProjectTreeIds(data.projects, selected); openModal('deleteProject', { projectId: selected, name: project.name, folderCount: ids.size, taskCount: data.tasks.filter(task => ids.has(task.projectId)).length }); }}>Eliminar carpeta</button></div>}
    {view === 'create' && <section className="create-screen" aria-label="Crear tarea"><div className="create-mobile-intro"><span>✧ Espacio de descarga mental</span><h2>¿Qué tenés en mente?</h2><p>{bulkTasksEnabled ? 'Anotá una tarea pendiente o escribí algo grande y dividilo en tramos pequeños para avanzar sin abrumarte.' : 'Anotá la tarea que querés empezar a mover hoy.'}</p></div><div className={`create-art-stage ${createArtEnabled ? `create-artwork-${createArt.shape}` : 'create-art-stage-plain'}`} style={createArtStyle}>
      {createArtEnabled && <svg className="create-art-stage-background" viewBox="0 0 1000 220" preserveAspectRatio="none" aria-hidden="true">
        <defs><linearGradient id="create-art-base" x1="0" x2="1" y1="0" y2="1"><stop stopColor="var(--create-art-a)" /><stop offset=".52" stopColor="var(--create-art-b)" /><stop offset="1" stopColor="var(--create-art-c)" /></linearGradient></defs>
        <rect width="1000" height="220" fill="url(#create-art-base)" />
        <g>{CREATE_ART_COMPOSITIONS[createArt.composition].forms.map(([path, color], index) => <path key={`form-${index}`} d={path} fill={`var(--create-art-${color})`} />)}</g>
        <g>{CREATE_ART_COMPOSITIONS[createArt.composition].lines.map((path, index) => <path key={`line-${index}`} className={`create-art-line ${index ? 'create-art-line-soft' : ''}`} d={path} fill="none" strokeWidth={index ? 1.2 : 2.4} vectorEffect="non-scaling-stroke" />)}</g>
        <g>{CREATE_ART_COMPOSITIONS[createArt.composition].dots.map(([x, y, radius, color], index) => <circle key={`dot-${index}`} cx={x} cy={y} r={radius} fill={`var(--create-art-${color})`} />)}</g>
      </svg>}<div className="create-art-content">
      <time className="create-side-info create-side-date" dateTime={today()}>{clockNow.toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric' })}<br />de {clockNow.toLocaleDateString('es-AR', { month: 'long' })}</time>
      <time className="create-side-info create-side-time" dateTime={clockNow.toISOString()}>{clockNow.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false })}</time>
      <div className="create-art-main">
      <div className="create-intro"><h2>¿Qué querés hacer?</h2><p>Escribí una tarea y elegí dónde guardarla.</p></div>
      {bulkTasksEnabled && <div className="create-mode-switch" role="group" aria-label="Modo de creación"><button type="button" className={createMode === 'single' ? 'active' : ''} aria-pressed={createMode === 'single'} onClick={() => { setCreateMode('single'); setBulkError(''); }}>Una tarea</button><button type="button" className={createMode === 'multiple' ? 'active' : ''} aria-pressed={createMode === 'multiple'} onClick={() => { setCreateMode('multiple'); if (quickTarget === 'classes') { setQuickTarget('today'); setQuickProjectId(''); } setBulkError(''); }}>Varias tareas</button></div>}
      <form className="create-composer" onSubmit={createFromComposer}>
        <div className="create-artwork">
            {createMode === 'single' ? <div className="create-inputbar"><input autoFocus aria-label="Nueva tarea" placeholder="Escribí tu nueva tarea…" value={quick} onChange={event => setQuick(event.target.value)} maxLength={200} /><button className="create-submit" aria-label="Crear" title="Crear tarea" type="submit" disabled={!quick.trim() || (quickTarget === 'project' && !quickProjectId) || (quickTarget === 'classes' && (!Number.isInteger(Number(quickClassCount)) || Number(quickClassCount) < 1 || Number(quickClassCount) > 50))}><Icon name="arrow" /><span className="mobile-create-submit-label">Guardar</span></button></div> : <div className="create-inputbar create-inputbar-bulk"><textarea autoFocus aria-label="Lista de tareas" placeholder="Pegá una lista: una tarea por renglón…" value={bulkText} onChange={event => { setBulkText(event.target.value); setBulkPrepared(false); setBulkPreview([]); setBulkError(''); }} onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); if (bulkPrepared) event.currentTarget.form?.requestSubmit(); else prepareBulkTasks(); } }} rows={5} maxLength={100000} /><button className="create-submit" aria-label={bulkPrepared ? `Crear ${bulkPreview.filter(item => item.title.trim()).length} tareas` : 'Preparar vista previa'} title={bulkPrepared ? 'Crear tareas' : 'Preparar vista previa'} type="submit" disabled={bulkPrepared ? (!bulkPreview.some(item => item.title.trim()) || (quickTarget === 'project' && !quickProjectId)) : !bulkText.trim()}><Icon name="arrow" /><span className="mobile-create-submit-label">{bulkPrepared ? 'Guardar tareas' : 'Dividir en tramos'}</span></button></div>}
        </div>
        {createMode === 'multiple' && bulkPrepared && <div className="bulk-task-review"><div className="bulk-task-review-heading"><strong>{bulkPreview.filter(item => item.title.trim()).length} tareas detectadas</strong><button type="button" className="secondary" onClick={() => { setBulkPrepared(false); setBulkError(''); }}>Editar lista original</button></div>{bulkPreview.length ? <ul>{bulkPreview.map(item => <li key={item.id}><input aria-label="Editar tarea detectada" maxLength={200} value={item.title} onChange={event => { const title = event.target.value; setBulkPreview(current => current.map(row => row.id === item.id ? { ...row, title } : row)); setBulkError(''); }} /><button type="button" aria-label={`Quitar ${item.title || 'tarea'}`} title="Quitar tarea" onClick={() => { setBulkPreview(current => current.filter(row => row.id !== item.id)); setBulkError(''); }}>×</button></li>)}</ul> : <p className="create-limit">No quedan tareas en la vista previa. Volvé a editar la lista o pegá otra.</p>}</div>}
        <div className="create-options" role="group" aria-label="Destino de las tareas"><button type="button" className={`create-option ${quickTarget === 'today' ? 'active' : ''}`} aria-pressed={quickTarget === 'today'} onClick={() => { setQuickTarget('today'); setQuickDate(today()); setQuickProjectId(''); setBulkError(''); }}>Hoy</button><button type="button" className={`create-option create-option-next ${quickTarget === 'next' ? 'active' : ''}`} aria-pressed={quickTarget === 'next'} onClick={() => { setQuickTarget('next'); setQuickDate(''); setQuickProjectId(''); setBulkError(''); }}>Próximo</button><button type="button" className={`create-option ${quickTarget === 'project' ? 'active' : ''}`} aria-pressed={quickTarget === 'project'} disabled={!data.projects.length} onClick={() => { setQuickTarget('project'); setQuickDate(''); if (!quickProjectId) setQuickProjectId(data.projects[0]?.id || ''); setBulkError(''); }}>En carpeta</button>{createMode === 'single' && classesEnabled && <button type="button" className={`create-option ${quickTarget === 'classes' ? 'active' : ''}`} aria-pressed={quickTarget === 'classes'} onClick={() => { setQuickTarget('classes'); setQuickDate(''); setQuickProjectId(''); }}>Clases</button>}{quickTarget === 'project' && <div className="create-reveal create-folder-select"><label htmlFor="create-project">Elegí una carpeta</label><select id="create-project" autoFocus value={quickProjectId} onChange={event => { setQuickProjectId(event.target.value); setBulkError(''); }} required><option value="">Elegí carpeta…</option>{data.projects.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></div>}</div>
        <div className="mobile-create-ideas"><span>IDEAS PARA EMPEZAR</span><div>{['Preparar presentación de trabajo', 'Organizar finanzas del mes', 'Revisar pendientes importantes'].map(idea => <button type="button" key={idea} onClick={() => { setQuick(idea); setCreateMode('single'); setQuickTarget('today'); setQuickProjectId(''); setBulkError(''); }}>{idea}</button>)}</div></div>
        {createMode === 'single' && quickTarget !== 'project' && quickTarget !== 'classes' && <label className="create-date-picker"><Icon name="calendar" size={17} /><span>Fecha</span><input aria-label="Fecha de la tarea" type="date" value={quickDate || (quickTarget === 'today' ? today() : '')} onChange={event => { const selectedDate = event.target.value; setQuickDate(selectedDate); setQuickTarget(selectedDate && selectedDate > today() ? 'next' : 'today'); }} /></label>}
        {createMode === 'single' && quickTarget === 'classes' && <div className="create-reveal create-class-fields"><label>Cantidad de clases<input type="number" aria-label="Cantidad de clases" min="1" max="50" step="1" value={quickClassCount} onChange={event => setQuickClassCount(event.target.value)} /></label><label>Carpeta (opcional)<select value={quickProjectId} onChange={event => setQuickProjectId(event.target.value)}><option value="">Personal · sin carpeta</option>{data.projects.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><p>Se crearán tareas editables: {quick.trim() || 'Nombre'}: clase 1, clase 2…</p></div>}
        {bulkError && <p className="create-limit" role="alert">{bulkError}</p>}
      </form></div></div>
    </div></section>}
    {(view === 'today' || view === 'next') && <div className={`today-composer-row ${view === 'next' ? 'next-create-composer' : ''}`}>
        <form className="create-composer today-create-composer" onSubmit={e => {
          e.preventDefault();
          if (createMode === 'multiple' && bulkTasksEnabled) {
            if (!bulkPrepared) { prepareBulkTasks(); return; }
            const tasksToCreate = bulkPreview.map(item => item.title.trim()).filter(Boolean);
            if (!tasksToCreate.length) { setBulkError('Agregá al menos una tarea antes de crear la lista.'); return; }
            if (tasksToCreate.some(title => title.length > 200)) { setBulkError('Cada tarea puede tener hasta 200 caracteres. Acortá las que superen ese límite.'); return; }
            if (quickTarget === 'project' && !data.projects.some(item => item.id === quickProjectId)) { setBulkError('Elegí una carpeta para guardar estas tareas.'); return; }
            const projectId = quickTarget === 'project' ? quickProjectId : '';
            const date = quickTarget === 'today' ? quickDate || today() : quickTarget === 'next' ? quickDate : '';
            setData(current => ({ ...current, tasks: [...current.tasks, ...tasksToCreate.map(title => ({ id: uid(), title, projectId, date, durationMinutes: 0, priority: 'none', done: false }))] }));
            setBulkText(''); setBulkPreview([]); setBulkPrepared(false); setBulkError(''); setQuickComposerExpanded(false);
            if (quickTarget === 'next' && window.innerWidth <= 700) navigate('next');
            return;
          }
          if (!quick.trim()) return;
          if (quickTarget === 'classes') {
            if (!classesEnabled || !addClassSeries(quick, quickClassCount, quickProjectId)) return;
            setQuick(''); setQuickClassCount(1); setQuickProjectId('');
            return;
          }
          if (quickTarget === 'project' && !quickProjectId) return;
          if (addTask(quick, quickTarget === 'project' ? quickProjectId : '', quickTarget === 'today' ? quickDate || today() : quickTarget === 'next' ? quickDate : '')) { setQuick(''); setQuickDate(quickTarget === 'today' ? today() : ''); setQuickComposerExpanded(false); if (quickTarget === 'next' && window.innerWidth <= 700) navigate('next'); }
        }}>
          <div className={`create-art-content today-create-content ${quickComposerExpanded ? 'is-expanded' : ''}`}>
            <div className="create-artwork">
              <div className={`create-inputbar today-inputbar ${createMode === 'multiple' && bulkTasksEnabled ? 'today-inputbar-bulk' : ''}`}>
                <Icon name="plus" />
                {createMode === 'multiple' && bulkTasksEnabled
                  ? <textarea aria-label="Lista de tareas" placeholder="Pegá una lista: una tarea por renglón…" value={bulkText} onChange={event => { setBulkText(event.target.value); setBulkPrepared(false); setBulkPreview([]); setBulkError(''); }} onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); if (bulkPrepared) event.currentTarget.form?.requestSubmit(); else prepareBulkTasks(); } }} rows={4} maxLength={100000} />
                  : <input aria-label={quickTarget === 'classes' ? 'Nombre de la serie de clases' : 'Nueva tarea'} placeholder={quickTarget === 'classes' ? 'Nombre, por ejemplo APEX…' : view === 'next' ? 'Escribí una tarea para después…' : 'Escribí una tarea para hoy…'} value={quick} onChange={e => setQuick(e.target.value)} maxLength={200} />}
                {quickTarget !== 'classes' && <label className="today-date-picker" title="Elegir fecha"><Icon name="calendar" size={17} /><input type="date" aria-label="Fecha de la tarea" value={quickDate} onChange={event => { const selectedDate = event.target.value; setQuickDate(selectedDate); if (quickTarget !== 'project') setQuickTarget(selectedDate && selectedDate > today() ? 'next' : 'today'); }} /></label>}
                <button type="button" className="today-options-trigger" aria-label={quickComposerExpanded ? 'Ocultar opciones de tarea' : 'Mostrar opciones de tarea'} aria-expanded={quickComposerExpanded} onClick={() => setQuickComposerExpanded(open => !open)}><Icon name="calendar" size={17} /></button>
                <button className="create-submit" aria-label={createMode === 'multiple' && bulkTasksEnabled ? (bulkPrepared ? 'Crear tareas' : 'Preparar vista previa') : quickTarget === 'classes' ? 'Crear clases' : 'Sumar tarea'} title={createMode === 'multiple' && bulkTasksEnabled ? (bulkPrepared ? 'Crear tareas' : 'Preparar vista previa') : 'Sumar tarea'} type="submit" disabled={createMode === 'multiple' && bulkTasksEnabled ? (bulkPrepared ? !bulkPreview.some(item => item.title.trim()) : !bulkText.trim()) : !quick.trim() || (quickTarget === 'project' && !quickProjectId) || (quickTarget === 'classes' && (!Number.isInteger(Number(quickClassCount)) || Number(quickClassCount) < 1 || Number(quickClassCount) > 50))}><Icon name="arrow" /></button>
              </div>
            </div>
            <div className="create-options today-create-options" role="group" aria-label="Configuración de la tarea">
              {bulkTasksEnabled && quickTarget !== 'classes' && <div className="create-mode-switch today-create-mode-switch" role="group" aria-label="Modo de creación"><button type="button" className={createMode === 'single' ? 'active' : ''} aria-pressed={createMode === 'single'} onClick={() => { setCreateMode('single'); setBulkError(''); }}>Una tarea</button><button type="button" className={createMode === 'multiple' ? 'active' : ''} aria-pressed={createMode === 'multiple'} onClick={() => { setCreateMode('multiple'); setBulkError(''); }}>Varias tareas</button></div>}
              <button type="button" className={`create-option today-option-today ${quickTarget === 'today' || quickTarget === 'next' ? 'active' : ''}`} aria-pressed={quickTarget === 'today' || quickTarget === 'next'} onClick={() => { setQuickDate(quickTarget === 'next' ? '' : today()); setQuickProjectId(''); }}>{quickTarget === 'next' ? 'Próximo' : 'Hoy'}</button>
              <button type="button" className={`create-option today-option-project ${quickTarget === 'project' ? 'active' : ''}`} aria-pressed={quickTarget === 'project'} disabled={!data.projects.length} onClick={() => { setQuickTarget('project'); setQuickDate(''); if (!quickProjectId) setQuickProjectId(data.projects[0]?.id || ''); }}>En carpeta</button>
              {classesEnabled && <button type="button" className={`create-option today-option-classes ${quickTarget === 'classes' ? 'active' : ''}`} aria-pressed={quickTarget === 'classes'} onClick={() => { setQuickTarget('classes'); setQuickDate(''); setQuickProjectId(''); setCreateMode('single'); setBulkError(''); }}>Clases</button>}
              {quickTarget === 'project' && <select className="today-project-select" aria-label="Carpeta de la tarea" value={quickProjectId} onChange={e => setQuickProjectId(e.target.value)} required><option value="">Elegí una carpeta</option>{data.projects.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select>}
              {quickTarget === 'classes' && <><label className="quick-class-count">Cantidad<input type="number" aria-label="Cantidad de clases" min="1" max="50" step="1" value={quickClassCount} onChange={e => setQuickClassCount(e.target.value)} /></label><select className="today-project-select" aria-label="Carpeta opcional para las clases" value={quickProjectId} onChange={e => setQuickProjectId(e.target.value)}><option value="">Personal · sin carpeta</option>{data.projects.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></>}
            </div>
            {createMode === 'multiple' && bulkTasksEnabled && bulkPrepared && <div className="bulk-task-review today-bulk-review"><div className="bulk-task-review-heading"><strong>{bulkPreview.filter(item => item.title.trim()).length} tareas detectadas</strong><button type="button" className="secondary" onClick={() => { setBulkPrepared(false); setBulkError(''); }}>Editar lista original</button></div><ul>{bulkPreview.map(item => <li key={item.id}><input aria-label="Editar tarea detectada" maxLength={200} value={item.title} onChange={event => { const title = event.target.value; setBulkPreview(current => current.map(row => row.id === item.id ? { ...row, title } : row)); setBulkError(''); }} /><button type="button" aria-label={`Quitar ${item.title || 'tarea'}`} title="Quitar tarea" onClick={() => { setBulkPreview(current => current.filter(row => row.id !== item.id)); setBulkError(''); }}>×</button></li>)}</ul></div>}
            {bulkError && createMode === 'multiple' && bulkTasksEnabled && <p className="create-limit" role="alert">{bulkError}</p>}
          </div>
        </form>
        {quickTarget === 'classes' && <p className="class-series-hint">Se crearán {quickClassCount || 0} tareas editables en el apartado Clases. Podés asignarlas a una carpeta para verlas también en ese proyecto.</p>}
      </div>}
    {view === 'next' && mobileHorizon}
    {view === 'today' && <>{mobileHorizon}
      <section className="today-workspace" aria-label="Un tramo a la vez">
        {currentTask ? <section className="current-leg" aria-label="Tramo actual">
          <div className="section-header"><h2>TRAMO ACTUAL</h2><time className="mobile-section-date" dateTime={today()}>{new Date().toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' })}</time></div>
          {taskList([currentTask], null, currentTask.id, true)}
        </section> : <section className="current-leg current-leg-empty-section" aria-label="Tramo actual">
          <div className="section-header"><h2>TRAMO ACTUAL</h2><time className="mobile-section-date" dateTime={today()}>{new Date().toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' })}</time></div>
          <div className="current-leg-empty"><span className="current-leg-check" aria-hidden="true">✓</span><div><strong>Todo despejado por acá.</strong><span>Elegí un tramo cuando quieras empezar.</span></div></div>
        </section>}
        {followingTodayTasks.length > 0 && <section className="next-legs" aria-label="Siguientes tareas">
          <div className="section-header"><h2><span className="today-next-label-desktop">SIGUIENTES</span><span className="today-next-label-mobile">OTROS TRAMOS</span> <span className="badge">{followingTodayTasks.length}</span></h2></div>
          {taskList(followingTodayTasks, null, null, true)}
        </section>}
      </section>
      <aside className="horizon-hover-zone" tabIndex={0} aria-label="En el horizonte"><section className="horizon-panel" aria-label="En el horizonte"><div className="horizon-panel-head"><div><span className="horizon-kicker">TUS PRÓXIMOS PASOS</span><h2>En el horizonte <span className="badge">{nextTasks.length}</span></h2><p>Fechas futuras y tareas sin fecha.</p></div><button className="text-button" onClick={() => navigate('next')}>Ver todo <Icon name="arrow" size={14} /></button></div>{taskList(nextTasks.slice(0, 3))}</section></aside>
      {overdueTasks.length > 0 && <section className="projects pending-preview"><div className="section-header"><h2>Lo que quedó pendiente <span className="badge">{overdueTasks.length}</span></h2><button className="text-button" onClick={() => setPendingModalOpen(true)}>Ver pendientes <Icon name="arrow" size={14} /></button></div>{taskList(overdueTasks.slice(0, 3))}</section>}
      <section className="projects today-folders"><div className="section-header"><h2>Tus carpetas</h2><button className="text-button" onClick={() => navigate('projects')}>Ver todas <Icon name="arrow" size={14} /></button></div>{folders()}</section>
    </>}
    {sectionGated && <ProtectedGate space={protectedSpace} sectionLabel={{ projects: 'Proyectos', ideas: 'Ideas', videos: 'Videos', learning: 'Aprendizaje' }[gatedKey]} onUnlocked={handleUnlocked} />}
    {view === 'projects' && !sectionGated && !project && <Suspense fallback={<ViewLoading />}><ProjectsView projects={data.projects} tasks={data.tasks} selected={selected} search={search} setSearch={setSearch} openProject={openProject} openModal={openModal} {...calendarProps} /></Suspense>}
    {view === 'calendar' && !project && <Suspense fallback={<ViewLoading />}><CalendarView {...calendarProps} /></Suspense>}
     {project && <Suspense fallback={<ViewLoading />}><ProjectOverview key={project.id} project={project} projects={data.projects} tasks={data.tasks} today={today()} filterId={subfolderFilter} onFilter={setSubfolderFilter} openSubfolder={openProject} onPatchProject={patchProject} onAddSubfolder={() => openModal('project', { name: '', description: '', color: 'sage' })} onAddLink={() => openModal('link', { title: '', url: '' })} onAddTask={(title, projectId, date) => addTask(title, projectId, date)} renderTasks={list => taskList(list, null, null, false, project.id)} onAddVideo={addProjectVideo} /></Suspense>}
    {view === 'next' && <section className="projects mobile-next-view"><div className="section-header"><h2>Otros tramos <span className="badge">{overdueTasks.length + nextTasks.length}</span></h2><button className="primary" onClick={newTask}><Icon name="plus" size={16} />Nueva tarea</button></div>{taskList([...overdueTasks, ...nextTasks].sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999')))}</section>}
    {view === 'completed' && <section className="projects">{mobileHorizon}<div className="section-header"><div><h2>Tareas completadas <span className="badge">{completedTasks.length}</span></h2><p className="muted">Este espacio guarda tus avances. Podés reactivar una tarea para devolverla a Hoy, Próximo o su proyecto.</p></div></div>{taskList(completedTasks)}</section>}
    {view === 'classes' && classesEnabled && <section className="projects class-series-list">
      <div className="section-header"><div><h2>Tus series de clases</h2><p className="muted">Cada clase es una tarea independiente. Podés editarla acá o desde su proyecto.</p></div><span className="muted">{classGroups.length} serie{classGroups.length === 1 ? '' : 's'}</span></div>
      {selectedClassTasks.length > 0 && <div className="class-bulk-toolbar"><strong>{selectedClassTasks.length} seleccionadas</strong><button type="button" className="secondary" onClick={() => { const ids = new Set(selectedClassTasks); setData(current => ({ ...current, tasks: current.tasks.map(task => ids.has(task.id) ? { ...task, done: true } : task) })); setSelectedClassTasks([]); }}>Completar seleccionadas</button><button type="button" className="danger-button" onClick={() => openModal('deleteClassTasks', { taskIds: selectedClassTasks })}>Eliminar seleccionadas</button><button type="button" className="text-button" onClick={() => setSelectedClassTasks([])}>Cancelar</button></div>}
      {classGroups.length ? classGroups.map(group => { const done = group.tasks.filter(task => task.done).length; const orderedTasks = [...group.tasks].sort((a, b) => (a.classNumber || 0) - (b.classNumber || 0)); const groupIds = orderedTasks.map(task => task.id); const allSelected = groupIds.length > 0 && groupIds.every(id => selectedClassTasks.includes(id)); return <section className="class-series-group" key={group.id}><div className="class-series-heading"><div><h3>{group.name}</h3><p>{done} de {group.tasks.length} clases completadas</p></div><div className="class-series-heading-actions"><label className="class-select-all"><input type="checkbox" checked={allSelected} aria-label={`Seleccionar todas las clases de ${group.name}`} onChange={event => setSelectedClassTasks(current => event.target.checked ? [...new Set([...current, ...groupIds])] : current.filter(id => !groupIds.includes(id)))} />Seleccionar serie</label><div className="class-series-progress" role="progressbar" aria-label={`Avance de ${group.name}`} aria-valuenow={done} aria-valuemin="0" aria-valuemax={group.tasks.length}><span style={{ width: `${group.tasks.length ? done / group.tasks.length * 100 : 0}%` }} /></div></div></div>{taskList(orderedTasks, groupIds)}</section>; }) : <div className="empty">Todavía no hay series de clases.<span>En Hoy, elegí CLASES para crear una.</span></div>}
    </section>}
    {view === 'ideas' && !sectionGated && <Suspense fallback={<ViewLoading />}><IdeasView ideas={data.ideas} Icon={Icon} openModal={openModal} /></Suspense>}
    {view === 'learning' && !sectionGated && <Suspense fallback={<ViewLoading />}><Learning entries={data.learningEntries || []} onChange={learningEntries => setData(current => ({ ...current, learningEntries }))} /></Suspense>}{view === 'videos' && !sectionGated && <Suspense fallback={<ViewLoading />}><VideosView data={data} videoFolders={videoFolders} videos={videos} watchedVideoCount={watchedVideoCount} filteredVideos={filteredVideos} selectedVideoFolder={selectedVideoFolder} setSelectedVideoFolder={setSelectedVideoFolder} setVideoFolderError={setVideoFolderError} openModal={openModal} pasteVideoLink={pasteVideoLink} setThumbnailError={setThumbnailError} setVideoOpenError={setVideoOpenError} videoOpenError={videoOpenError} videoMessage={videoMessage} videoDropId={videoDropId} setVideoDropId={setVideoDropId} setVideoThumbnailFromFile={setVideoThumbnailFromFile} openLocalVideo={openLocalVideo} openVideo={openVideo} setData={setData} openProject={openProject} setTab={setTab} videoFolderError={videoFolderError} handleVideosDrop={handleVideosDrop} handleVideosPaste={handleVideosPaste} SavedLink={SavedLink} Icon={Icon} /></Suspense>}
    {(pomodoroEnabled || view === 'pomodoro') && <div className="pomodoro-host" hidden={view !== 'pomodoro'}><Pomodoro date={today()} onUntrackedFocus={blockId => protectedSpace.queuePomodoro({ taskId: blockId, minutes: data.pomodoroSettings?.focusMinutes })} tasksModeEnabled={pomodoroTasksModeEnabled} settings={data.pomodoroSettings} blocks={focusBlocks} tasks={data.tasks} onTaskToggle={taskId => setData(current => ({ ...current, tasks: current.tasks.map(task => task.id === taskId ? { ...task, done: !task.done } : task) }))} onSettingsChange={pomodoroSettings => setData(current => ({ ...current, pomodoroSettings }))} onBlocksChange={focusBlocksNext => setData(current => ({ ...current, focusBlocks: focusBlocksNext }))} /></div>}
    {view === 'settings' && <section className="settings projects">{installSection}<div className="profile-photo-settings"><ProfilePhoto name={data.name} photo={profilePhoto} onChange={setProfilePhoto} size={72} /></div><label>Tu nombre<input placeholder="Escribí tu nombre (opcional)" maxLength={40} value={data.name} onChange={e => setData(d => ({ ...d, name: e.target.value }))} /></label><div className="preference-section"><h2>Apariencia</h2><p>Elegí la tonalidad que te resulte más cómoda. La preferencia queda guardada en este equipo.</p><div className="theme-options" role="group" aria-label="Aspecto de Tramo">{[['natural', 'Natural'], ['warm', 'Cálido'], ['ocean', 'Océano'], ['dark', 'Oscuro']].map(([id, label]) => <button key={id} className={`theme-option ${theme === id ? 'selected' : ''}`} aria-pressed={theme === id} onClick={() => setTheme(id)}><span className={`theme-preview ${id}`} />{label}</button>)}</div><label className="font-family-setting">Tipografía de la aplicación<select aria-label="Tipografía de la aplicación" value={fontFamily} onChange={event => { const value = event.target.value; setFontFamily(value); localStorage.setItem('tramo-font-family', value); }}><option value="default">Predeterminada · Plus Jakarta Sans</option><option value="jetbrains">JetBrains Mono · prueba</option></select></label></div><div className="preference-section custom-accent-setting"><h2>Color de acento personalizado</h2><p>Elegí un tono para botones, selecciones e indicadores. Se aplica junto con la tonalidad que elijas arriba.</p><label className="accent-picker-label">Elegir color<input type="color" aria-label="Elegir color de acento personalizado" value={customAccent || '#193d35'} onChange={event => setCustomAccent(event.target.value)} /></label><button className="secondary" type="button" disabled={!customAccent} onClick={() => setCustomAccent('')}>Volver al color de la tonalidad</button></div><div className="preference-section section-visibility-setting"><h2>Apartados del menú</h2><p>Elegí qué apartados querés ver en la navegación. Podés volver a activarlos desde acá.</p><div className="section-visibility-grid">{[['next', 'Próximo'], ['completed', 'Completadas'], ['projects', 'Proyectos'], ['calendar', 'Calendario'], ['ideas', 'Ideas'], ['videos', 'Videos'], ['guide', 'Guía de uso'], ...(classesEnabled ? [['classes', 'Clases']] : []), ...(learningEnabled ? [['learning', 'Aprendizaje']] : []), ...(pomodoroEnabled ? [['pomodoro', 'Pomodoro']] : [])].map(([id, label]) => <label key={id}><input type="checkbox" checked={visibleSections[id] !== false} onChange={event => { const isVisible = event.target.checked; setVisibleSections(current => ({ ...current, [id]: isVisible })); if (!isVisible && view === id) navigate('settings'); }} /><span>{label}</span></label>)}</div></div>{!isMobileViewport && <div className="preference-section zoom-preference"><div className="setting-heading"><div><h2>Zoom</h2><p>Usá Ctrl y la rueda del mouse, o los botones, para ajustar el tamaño.</p></div><strong aria-live="polite">{effectiveZoom}%</strong></div><div className="zoom-controls"><button className="secondary" aria-label="Reducir zoom" onClick={() => setZoom(current => Math.max(80, current - 10))}>−</button><button className="secondary" onClick={() => setZoom(100)}>Restablecer</button><button className="secondary" aria-label="Aumentar zoom" onClick={() => setZoom(current => Math.min(150, current + 10))}>+</button></div></div>}<div className="preference-section"><h2>Atajos de teclado</h2><div className="shortcut-grid"><span><kbd>Ctrl</kbd> <kbd>N</kbd><small>Nueva tarea</small></span><span><kbd>Ctrl</kbd> <kbd>K</kbd><small>Buscar proyectos</small></span><span><kbd>Ctrl</kbd> <kbd>1–8</kbd><small>Cambiar sección</small></span><span><kbd>Ctrl</kbd> <kbd>0</kbd><small>Restablecer zoom</small></span>{learningEnabled && <span><kbd>Ctrl</kbd> <kbd>9</kbd><small>Aprendizaje</small></span>}</div></div><div className="preference-section pomodoro-preference"><div className="setting-heading"><div><h2>Pomodoro</h2><p>Activá el temporizador y elegí cómo querés organizar cada sesión. Las tareas se guardan en este equipo.</p></div><label className="learning-feature-toggle"><input type="checkbox" checked={pomodoroEnabled} onChange={event => { const enabled = event.target.checked; setPomodoroEnabled(enabled); if (!enabled && view === 'pomodoro') navigate('settings'); }} />Activar apartado</label></div><label className="learning-feature-toggle"><input type="checkbox" checked={pomodoroTasksModeEnabled} onChange={event => { const enabled = event.target.checked; setPomodoroTasksModeEnabled(enabled); localStorage.setItem('foco-pomodoro-tasks-mode', String(enabled)); if (!enabled && data.pomodoroSettings.mode === 'tasks') setData(current => ({ ...current, pomodoroSettings: { ...current.pomodoroSettings, mode: 'normal' } })); }} />Habilitar modo Por tareas</label><label className="learning-feature-toggle"><input type="checkbox" checked={Boolean(data.pomodoroSettings.showTaskInWidget)} onChange={event => setData(current => ({ ...current, pomodoroSettings: { ...current.pomodoroSettings, showTaskInWidget: event.target.checked } }))} />Mostrar el título de la tarea en el widget</label></div><div className="preference-section bulk-tasks-preference"><div className="setting-heading"><div><h2>Varias tareas en Crear</h2><p>Activá esta opción para pegar una lista y convertir cada renglón en una tarea independiente.</p></div><label className="learning-feature-toggle"><input type="checkbox" aria-label="Activar varias tareas en Crear" checked={bulkTasksEnabled} onChange={event => { const enabled = event.target.checked; setBulkTasksEnabled(enabled); if (!enabled) { setCreateMode('single'); setBulkText(''); setBulkPreview([]); setBulkPrepared(false); setBulkError(''); } }} />Activar</label></div></div>{CLASES_DISPONIBLES && <div className="preference-section classes-preference"><div className="setting-heading"><div><h2>Clases</h2><p>Activá CLASES en Hoy para generar series de tareas editables. Podés asignarlas a una carpeta y verlas también en ese proyecto.</p></div><label className="learning-feature-toggle"><input type="checkbox" aria-label="Activar apartado Clases" checked={classesEnabled} onChange={event => { const enabled = event.target.checked; setClassesEnabled(enabled); if (!enabled && view === 'classes') navigate('settings'); if (!enabled && quickTarget === 'classes') setQuickTarget('today'); }} />Activar apartado</label></div></div>}<div className="preference-section learning-preference"><div className="setting-heading"><div><h2>Aprendizaje</h2><p>Activá el apartado para que aparezca en el menú. Si lo ocultás, tus notas se conservan. Se guardan en este equipo y no están cifradas.</p></div><label className="learning-feature-toggle"><input type="checkbox" checked={learningEnabled} onChange={event => { const enabled = event.target.checked; setLearningEnabled(enabled); if (!enabled && view === 'learning') navigate('settings'); }} />Activar apartado</label></div></div><h2>Acerca de Tramo</h2><p>Tramo {APP_VERSION} · {APP_STAGE}. Es una versión de prueba y todavía no tiene firma de editor.</p><div className="settings-about-actions"><button type="button" className="secondary" onClick={() => setWhatsNewOpen(true)}>Novedades</button><button type="button" className="secondary" onClick={() => setWelcomeOpen(true)}>Ver la bienvenida</button><button type="button" className="secondary" onClick={() => setTourOpen(true)}>Repetir el recorrido</button><button type="button" className="secondary" onClick={openManual}>Abrir el manual (PDF)</button></div>{manualError && <p role="alert" className="warning">{manualError}</p>}<h2>Guardado local</h2><p>{window.nexo.isWeb ? 'Las tareas, carpetas, notas, ideas, videos y enlaces quedan guardados en este navegador. No se sincronizan con otros dispositivos.' : 'Las carpetas, tareas, notas, ideas, videos y archivos se guardan en este equipo. Tramo funciona sin internet.'}</p><ProtectionSettings space={protectedSpace} phase={protectionPhase} data={data} setData={setData} files={protectedFiles} onUnlocked={handleUnlocked} /><BackupControls onRestore={restored => { const normalized = adoptWorkspace(restored); setLoaded({ data: normalized, error: '', readOnly: false }); setData(normalized); setStorageError(''); setSelected(null); }} /></section>}
    {view === 'guide' && <Suspense fallback={<ViewLoading />}><Guide /></Suspense>}<footer className={view === 'today' && !project ? 'today-footer' : undefined}>{view === 'today' && !project && <aside className="rhythm-toast" role="note"><span className="rhythm-sticker" aria-hidden="true">✓</span><span className="rhythm-copy"><strong>Tu ritmo cuenta.</strong><small>Sin apuro, sin ruido.</small></span></aside>}<span className="footer-save-status">{window.nexo.isWeb ? 'Guardado en este navegador' : 'Guardado en este equipo'}</span><span>Tramo</span></footer></main>
    <nav className="mobile-bottom-nav" aria-label="Navegación móvil">{mobileNavItems.map(([id, icon, label]) => <button key={id} type="button" data-tour={`mobile-${id}`} aria-label={label} aria-current={mobileNavActive === id ? 'page' : undefined} className={`mobile-nav-item ${id === 'create' ? 'mobile-nav-create' : ''} ${mobileNavActive === id ? 'active' : ''}`} onClick={() => navigate(id)}><span className="mobile-nav-icon"><Icon name={icon} size={id === 'create' ? 24 : 19} /></span>{mobileNavActive === id && <span className="mobile-nav-label">{mobileNavShort[id] || label}</span>}</button>)}</nav>
    {welcomeOpen && <Suspense fallback={null}><Welcome name={data.name} setName={name => setData(d => ({ ...d, name }))} onFinish={completeWelcome} onSkip={finishWelcome} openManual={openManual} manualError={manualError} /></Suspense>}
    <ProtectionRuntime space={protectedSpace} phase={protectionPhase} onCover={setCovered} />
    {unlockOpen && protectedLocked && <UnlockDialog space={protectedSpace} onClose={() => setUnlockOpen(false)} onUnlocked={handleUnlocked} />}
    {protectionPhase === 'pending-lock' && <PendingLockDialog space={protectedSpace} />}
    <CoverOverlay visible={covered || protectionPhase === 'pending-lock'} />
    {tourOpen && !welcomeOpen && <Suspense fallback={null}><Tour onClose={closeTour} /></Suspense>}
    {!welcomeOpen && !tourOpen && whatsNewOpen && <Suspense fallback={null}><WhatsNew onClose={closeWhatsNew} openManual={openManual} manualError={manualError} /></Suspense>}
    {introOpen && <TramoIntro />}
    {pendingModalOpen && <Modal title="Lo que quedó pendiente" close={() => setPendingModalOpen(false)} className="pending-tasks-modal"><p className="pending-modal-description">Estas tareas todavía están pendientes. Podés completarlas o editarlas acá.</p>{taskList(overdueTasks)}</Modal>}
    {modal === 'screenPicker' && <Modal title="Elegí qué capturar" close={closeCaptureFlow} className="screen-capture-modal"><p className="move-help">Elegí una pantalla o una ventana y después recortá la zona. Al capturar una pantalla, Tramo se oculta un instante para no tapar la imagen.</p>{captureError && <p role="alert" className="warning">{captureError}</p>}{captureBusy && <p className="muted" role="status">Buscando fuentes…</p>}<div className="capture-source-list">{captureSources.map(source => <button key={source.id} type="button" className="capture-source-option" disabled={captureBusy} onClick={() => selectCaptureSource(source)}><span className="capture-source-icon"><Icon name={source.type === 'Pantalla' ? 'sun' : 'video'} size={21} /></span><span><strong>{source.name}</strong><small>{source.type}</small></span><Icon name="arrow" size={17} /></button>)}</div>{modal === 'deleteClassTasks' && <div className="confirm-copy"><p>¿Querés eliminar las {draft.taskIds?.length || 0} clases seleccionadas?</p><p>Esta acción las quitará de Tramo.</p></div>}<div className="modal-actions"><button type="button" className="secondary" onClick={closeCaptureFlow}>Cancelar</button></div></Modal>}
    {modal === 'screenCrop' && capturedScreen && <Modal title="Seleccioná la miniatura" close={closeCaptureFlow} className="screen-capture-modal"><p className="move-help">Dibujá el recorte y ajustalo antes de aplicarlo.</p>{captureError && <p role="alert" className="warning">{captureError}</p>}<div className="capture-crop-viewport"><div className="capture-crop-stage" ref={captureStageRef} onPointerDown={event => { event.preventDefault(); const bounds = captureStageRef.current.getBoundingClientRect(); const imageBounds = captureImageRef.current?.getBoundingClientRect(); if (!imageBounds || event.clientX < imageBounds.left || event.clientX > imageBounds.right || event.clientY < imageBounds.top || event.clientY > imageBounds.bottom) return; const point = { x: event.clientX - bounds.left, y: event.clientY - bounds.top }; const handle = event.target.closest('[data-capture-handle]')?.dataset.captureHandle; const inside = captureCrop && point.x >= captureCrop.x && point.x <= captureCrop.x + captureCrop.width && point.y >= captureCrop.y && point.y <= captureCrop.y + captureCrop.height; if (captureCrop && handle) captureInteractionRef.current = { mode: 'resize', handle, crop: { ...captureCrop }, ...point }; else if (inside) captureInteractionRef.current = { mode: 'move', crop: { ...captureCrop }, ...point }; else { captureInteractionRef.current = { mode: 'draw', ...point }; setCaptureCrop({ ...point, width: 0, height: 0 }); } event.currentTarget.setPointerCapture(event.pointerId); }} onPointerMove={updateCaptureCrop} onPointerUp={event => { updateCaptureCrop(event); captureInteractionRef.current = null; }} onPointerCancel={() => { captureInteractionRef.current = null; }}><img ref={captureImageRef} src={capturedScreen.image} alt="Captura de pantalla seleccionada" draggable="false" />{captureCrop && <div className="capture-selection" style={{ left: captureCrop.x / (effectiveZoom / 100), top: captureCrop.y / (effectiveZoom / 100), width: captureCrop.width / (effectiveZoom / 100), height: captureCrop.height / (effectiveZoom / 100) }}><span className="capture-handle handle-nw" data-capture-handle="nw" /><span className="capture-handle handle-ne" data-capture-handle="ne" /><span className="capture-handle handle-sw" data-capture-handle="sw" /><span className="capture-handle handle-se" data-capture-handle="se" /></div>}</div></div><p className="capture-adjust-hint">Arrastrá el recuadro para moverlo o sus esquinas para cambiar el tamaño. Cuando te guste, aplicá el recorte.</p>{modal === 'deleteClassTasks' && <div className="confirm-copy"><p>¿Querés eliminar las {draft.taskIds?.length || 0} clases seleccionadas?</p><p>Esta acción las quitará de Tramo.</p></div>}<div className="modal-actions"><button type="button" className="secondary" onClick={() => { setCaptureCrop(null); captureInteractionRef.current = null; setCaptureError('Arrastrá sobre la captura para iniciar un nuevo recorte.'); }}>Volver a dibujar</button><button type="button" className="secondary" onClick={closeCaptureFlow}>Cancelar</button><button type="button" className="primary" onClick={finishScreenCapture} disabled={!captureCrop || captureCrop.width < 8 || captureCrop.height < 8}>Aplicar recorte</button></div></Modal>}    {modal === 'playVideo' && playingVideo && <Modal title={playingVideo.title} close={() => { setModal(null); setPlayingVideo(null); }} className="local-video-modal"><video className="local-video-player" src={playingVideo.url} controls autoPlay /></Modal>}
    {modal && !['playVideo', 'screenPicker', 'screenCrop'].includes(modal) && <Modal title={{ project: selected ? 'Una nueva subcarpeta' : 'Una nueva carpeta', edit: 'Editar carpeta', task: 'Tu próximo paso', editTask: 'Editar tarea', moveTask: 'Mover tarea', idea: 'Guardá esa idea', link: 'Un recurso para tu proyecto', video: 'Guardar un video', editVideo: 'Editar video', videoFolder: 'Nueva carpeta de videos', editVideoFolder: 'Editar carpeta de videos', deleteVideoFolder: 'Eliminar carpeta de videos', deleteVideo: 'Eliminar video', deleteProject: 'Eliminar carpeta', deleteTask: 'Eliminar tarea', deleteClassTasks: 'Eliminar clases seleccionadas', deleteIdea: 'Eliminar idea', editIdea: 'Editar idea', playVideo: 'Reproducir video', videoDetail: <span className="video-detail-heading"><span className="video-detail-meta"><span className="video-detail-chip">{draft.localFileId ? 'Archivo local' : isYouTubeUrl(draft.url || '') ? 'YouTube guardado' : 'Enlace guardado'}</span>{draft.siblings?.length > 1 && <span className="video-detail-counter">{draft.index + 1} de {draft.siblings.length}</span>}</span><span className="video-detail-title">{draft.title || 'Sin título'}</span>{draft.channel && <span className="video-detail-channel">{draft.channel}</span>}</span> }[modal]} className={modal === 'videoDetail' ? 'video-detail-modal' : ''} close={() => setModal(null)} onCancel={event => { if ((modal === 'video' || modal === 'editVideo') && thumbnailPickerOpenRef.current) { event.preventDefault(); thumbnailPickerOpenRef.current = false; return; } setModal(null); }}><form onSubmit={submit} className="modal-form">{(modal === 'project' || modal === 'edit') && <><label>Nombre<input autoFocus required maxLength={60} value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })} placeholder="Por ejemplo, Mi próximo proyecto" /></label><label>Descripción<input maxLength={150} value={draft.description} onChange={e => setDraft({ ...draft, description: e.target.value })} placeholder="¿Qué te gustaría lograr?" /></label><fieldset><legend>Color de la carpeta</legend><div className="color-options">{[['sage', 'Verde'], ['peach', 'Durazno'], ['lavender', 'Lavanda'], ['sand', 'Arena']].map(([color, label]) => <label key={color} className={`color-option ${color}`}><input type="radio" name="color" checked={draft.color === color} onChange={() => setDraft({ ...draft, color })} />{label}</label>)}</div></fieldset></>}

    {['task', 'editTask'].includes(modal) && <><label>Tarea<input autoFocus required maxLength={200} value={draft.title} onChange={e => setDraft({ ...draft, title: e.target.value })} placeholder="Algo que quieras hacer" /></label><label>Carpeta<select value={draft.projectId} onChange={e => setDraft({ ...draft, projectId: e.target.value })}><option value="">Personal · sin carpeta</option>{data.projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label><label>Fecha<input type="date" value={draft.date} onChange={e => setDraft({ ...draft, date: e.target.value })} /></label><fieldset><legend>Prioridad</legend><div className="priority-options">{[['high', 'Alta'], ['medium', 'Media'], ['low', 'Baja'], ['none', 'Sin prioridad']].map(([value, label]) => <label key={value} className={`priority-option priority-${value}`}><input type="radio" name="priority" value={value} checked={draft.priority === value} onChange={() => setDraft({ ...draft, priority: value })} /><span className="priority-dot" />{label}</label>)}</div></fieldset></>}{modal === 'moveTask' && <><p className="move-help">Elegí si esta tarea debe quedar en Hoy o pasar al horizonte de una carpeta.</p><label>Destino<select autoFocus aria-label="Nuevo destino" value={draft.destination} onChange={e => setDraft({ ...draft, destination: e.target.value })}><option value="today">Hoy · sin carpeta</option>{data.projects.map(item => <option key={item.id} value={`project:${item.id}`}>{item.name} · horizonte</option>)}</select></label></>}{['idea', 'editIdea'].includes(modal) && <><label>Tu idea<textarea autoFocus required maxLength={4000} rows={6} value={draft.text} onChange={e => setDraft({ ...draft, text: e.target.value })} /></label><fieldset><legend>Color de la nota</legend><div className="idea-color-options">{IDEA_COLORS.map(([value, label]) => <label key={value} className={`idea-color-option idea-tone-${value}`}><input type="radio" name="ideaColor" value={value} checked={(draft.color || 'sage') === value} onChange={() => setDraft({ ...draft, color: value })} /><span>{label}</span></label>)}</div></fieldset></>}{(modal === 'link' || modal === 'video' || modal === 'editVideo') && <><label>Título<input autoFocus required maxLength={100} value={draft.title} onChange={e => setDraft({ ...draft, title: e.target.value })} placeholder={modal === 'video' ? 'Por ejemplo, Clase de química' : ''} /></label>{!draft.localFileId && !draft.pendingFile && <label>Dirección web<input type="url" pattern="https?://.*" title="Usá una dirección que empiece con https:// o http://" required value={draft.url} onChange={e => setDraft({ ...draft, url: e.target.value })} placeholder="https://…" /></label>}{(modal === 'video' || modal === 'editVideo') && <><label>Canal (opcional)<input maxLength={100} value={draft.channel || ''} onChange={e => setDraft({ ...draft, channel: e.target.value })} placeholder="Por ejemplo, Khan Academy" /></label>{window.nexo.isWeb && metaState.message && <p role={metaState.status === 'error' ? 'alert' : 'status'} className={metaState.status === 'error' ? 'warning' : 'muted'}>{metaState.message}</p>}{window.nexo.isWeb && modal === 'editVideo' && !draft.localFileId && isYouTubeUrl(draft.url) && <button type="button" className="secondary" disabled={metaState.status === 'loading'} onClick={lookupVideoMeta}>Completar desde YouTube</button>}<fieldset><legend>Carpeta</legend><div className="choice-cards">{[{ id: '', name: 'Sin carpeta' }, ...videoFolders].map(folder => <button type="button" key={folder.id || 'none'} className={`choice-card ${(draft.folderId || '') === folder.id ? 'active' : ''}`} aria-pressed={(draft.folderId || '') === folder.id} onClick={() => setDraft({ ...draft, folderId: folder.id })}>{folder.name}</button>)}</div></fieldset>{draft.pendingFile && <fieldset><legend>Guardar el archivo en el proyecto</legend><div className="choice-cards">{data.projects.map(project => <button type="button" key={project.id} className={`choice-card ${draft.projectId === project.id ? 'active' : ''}`} aria-pressed={draft.projectId === project.id} onClick={() => setDraft({ ...draft, projectId: project.id })}>{project.name}</button>)}</div>{!data.projects.length && <p className="move-help">Creá primero una carpeta de proyecto para guardar el video.</p>}</fieldset>}<div className="thumbnail-source-switch" role="group" aria-label="Origen de la miniatura"><button type="button" className={thumbnailMode === 'file' ? 'active' : ''} aria-pressed={thumbnailMode === 'file'} onClick={() => setThumbnailMode('file')}>Seleccionar archivo</button><button type="button" className={thumbnailMode === 'screen' ? 'active' : ''} aria-pressed={thumbnailMode === 'screen'} onClick={() => { setThumbnailMode('screen'); beginScreenCapture(); }}>Capturar pantalla</button></div>{thumbnailMode === 'file' && <label>Miniatura opcional (JPG, PNG o WebP · hasta 512 KB)<input type="file" accept="image/jpeg,image/png,image/webp" onClick={() => { thumbnailPickerOpenRef.current = true; window.clearTimeout(thumbnailPickerFocusTimerRef.current); }} onChange={chooseThumbnail} /></label>}{draft.thumbnail && <><img className="thumbnail-preview" src={draft.thumbnail} alt="Vista previa de la miniatura" /><button type="button" className="secondary" onClick={() => setDraft({ ...draft, thumbnail: '' })}>Quitar miniatura</button></>}{thumbnailError && <p role="alert" className="warning">{thumbnailError}</p>}<p className="move-help">La miniatura se guarda en este equipo. {draft.localFileId ? 'El video se reproduce desde los archivos del proyecto.' : 'Al pulsarla, el enlace se abre en tu navegador predeterminado.'}</p></>}</>}{modal === 'videoDetail' && <><div className="video-detail"><div className="video-detail-media"><VideoStage key={draft.videoId} url={draft.url || ''} thumbnail={draft.thumbnail} duration={draft.duration || 0} note={draft.note || ''} positionRef={videoPositionRef} onDuration={rememberVideoDuration} onPlayExternal={() => { if (draft.localFileId) { const video = (data.videos || []).find(item => item.id === draft.videoId); if (video) openLocalVideo(video); } else openVideo(draft.url); }} onMark={insertVideoTimestamp} playerEnabled={Boolean(window.nexo.isWeb) && !draft.localFileId} Icon={Icon} /><div className="video-detail-fields"><label>Título<input required maxLength={100} value={draft.title} onChange={e => updateVideoDetail({ title: e.target.value })} /></label><label>Canal<input maxLength={100} value={draft.channel || ''} onChange={e => updateVideoDetail({ channel: e.target.value })} placeholder="Sin canal" /></label></div></div><section className="video-detail-comment" aria-label="Comentario"><div className="video-detail-comment-head"><label htmlFor="video-detail-comment">Comentario (Markdown)</label><span className="video-detail-saved"><span aria-hidden="true" />{window.nexo.isWeb ? 'Guardado en este navegador' : 'Guardado local'}</span></div>{draft.preview ? <div className="video-detail-preview" aria-label="Vista previa del comentario">{draft.note?.trim() ? <Suspense fallback={null}><MarkdownPreview value={draft.note} /></Suspense> : <p className="muted">Todavía no escribiste nada.</p>}</div> : <textarea id="video-detail-comment" maxLength={4000} value={draft.note || ''} onChange={e => updateVideoDetail({ note: e.target.value })} placeholder="Escribí por qué guardaste este video, ideas clave o qué querés aplicar…" spellCheck />}<div className="video-detail-comment-foot"><span>Tip: marcá tiempos como 04:20</span><span className="video-detail-comment-actions"><button type="button" className="text-button" aria-pressed={Boolean(draft.preview)} onClick={() => setDraft({ ...draft, preview: !draft.preview })}>{draft.preview ? 'Editar' : 'Vista previa'}</button><button type="button" className="text-button" onClick={insertVideoTimestamp}>+ Insertar tiempo</button></span></div></section></div><div className="video-detail-nav"><button type="button" className="secondary" disabled={!(draft.siblings?.length > 1)} onClick={() => goToVideo(-1)}><span aria-hidden="true">←</span> Anterior</button><button type="button" className="primary" disabled={!(draft.siblings?.length > 1)} onClick={() => goToVideo(1)}>Siguiente <span aria-hidden="true">→</span></button></div></>}{['videoFolder', 'editVideoFolder'].includes(modal) && <label>Nombre de la carpeta<input autoFocus required maxLength={60} value={draft.name} onChange={e => { setDraft({ ...draft, name: e.target.value }); setVideoFolderError(''); }} placeholder="Por ejemplo, Clases de matemática" /></label>}{['videoFolder', 'editVideoFolder'].includes(modal) && videoFolderError && <p role="alert" className="warning">{videoFolderError}</p>}{modal === 'deleteVideoFolder' && <div className="confirm-copy"><p>¿Querés eliminar la carpeta <strong>{draft.name}</strong>?</p><p>{draft.videoCount > 0 ? `${draft.videoCount} videos pasarán a “Sin carpeta”.` : 'La carpeta está vacía.'} Los videos se conservarán en tu biblioteca.</p></div>}{modal === 'deleteVideo' && <div className="confirm-copy"><p>¿Querés quitar <strong>{draft.title}</strong> de tu biblioteca de videos?</p><p>Se eliminarán el enlace y la miniatura guardados.</p></div>}{modal === 'deleteProject' && <div className="confirm-copy"><p>Se eliminará <strong>{draft.name}</strong> y todo su contenido de Tramo.</p><p>Incluye {draft.folderCount} carpeta(s), {draft.taskCount} tarea(s), notas, enlaces y archivos asociados, además de sus subcarpetas.</p><p>Tramo guardará una copia de recuperación completa antes de eliminarla.</p></div>}{modal === 'deleteTask' && <div className="confirm-copy"><p>¿Querés eliminar la tarea <strong>{draft.title}</strong>?</p><p>Esta acción la quitará de Tramo.</p></div>}{modal === 'deleteIdea' && <div className="confirm-copy"><p>¿Querés eliminar esta idea?</p><p className="delete-preview">{draft.text}</p></div>}{modal === 'deleteClassTasks' && <div className="confirm-copy"><p>¿Querés eliminar las {draft.taskIds?.length || 0} clases seleccionadas?</p><p>Esta acción las quitará de Tramo.</p></div>}{modal !== 'videoDetail' && <div className="modal-actions"><button type="button" className="secondary" onClick={() => setModal(null)}>Cancelar</button><button className={['deleteVideo', 'deleteProject', 'deleteTask', 'deleteClassTasks', 'deleteIdea', 'deleteVideoFolder'].includes(modal) ? 'danger-button' : 'primary'} type="submit">{modal === 'deleteClassTasks' ? 'Eliminar clases' : modal === 'project' ? 'Crear carpeta' : modal === 'moveTask' ? 'Mover' : modal === 'video' ? 'Guardar video' : modal === 'editTask' || modal === 'editVideo' ? 'Guardar cambios' : modal === 'videoFolder' ? 'Crear carpeta' : modal === 'editVideoFolder' || modal === 'editIdea' ? 'Guardar cambios' : ['deleteVideo', 'deleteProject', 'deleteTask', 'deleteClassTasks', 'deleteIdea', 'deleteVideoFolder'].includes(modal) ? 'Eliminar' : 'Guardar'}</button></div>}</form></Modal>}
  </div>;
}
export default App;
