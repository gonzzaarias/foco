// Pantallas de las secciones protegidas: desbloqueo, cubierta, avisos y ajustes.
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { COLLECTIONS, COLLECTION_LABELS, describeChange, normalizeCollections, summarizeProtection } from './domains';
import { DEFAULT_GRACE_MS, DEFAULT_INACTIVITY_MS, GRACE_OPTIONS_MS, INACTIVITY_OPTIONS_MS, WARNING_MS } from './lockClock';
import { isWebCryptoSupported } from '../crypto/webCrypto';
import './ProtectionUI.css';

const formatTime = ms => (ms === 0 ? 'Al instante' : ms < 60000 ? `${ms / 1000} segundos` : ms === 60000 ? '1 minuto' : `${ms / 60000} minutos`);
const errorText = (error, fallback) => (error && typeof error.message === 'string' && error.message ? error.message : fallback);
const lockLabelOf = collections => normalizeCollections(collections).map(name => COLLECTION_LABELS[name]).join(', ');

// El estado observado incluye el mensaje de error: así los avisos (por ejemplo el del bloqueo pendiente) se actualizan sin cambiar de fase.
export function useProtectionPhase(space) {
  const snapshot = useSyncExternalStore(space.subscribe, () => `${space.phase}|${space.error}`);
  return snapshot.slice(0, snapshot.indexOf('|'));
}

function LockIcon({ size = 18 }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>;
}

function Dialog({ title, children, onClose, locked = false }) {
  const ref = useRef(null);
  useEffect(() => { const dialog = ref.current; if (dialog && !dialog.open) dialog.showModal(); return () => { if (dialog && dialog.open) dialog.close(); }; }, []);
  return <dialog ref={ref} className="protection-dialog" aria-labelledby="protection-dialog-title" onCancel={event => { if (locked) event.preventDefault(); else onClose?.(); }}>
    <div className="protection-dialog-body"><h2 id="protection-dialog-title">{title}</h2>{children}</div>
  </dialog>;
}

// Cubierta opaca: tapa toda la pantalla de inmediato (segundo plano, bloqueo en curso).
export function CoverOverlay({ visible }) {
  if (!visible) return null;
  return <div className="protection-cover" role="presentation" data-testid="protection-cover"><LockIcon size={28} /><strong>Tramo</strong></div>;
}

// Formulario de desbloqueo (contraseña o código de recuperación).
export function LockPanel({ space, onUnlocked, title = 'Contenido protegido', hint }) {
  const [useCode, setUseCode] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [secret, setSecret] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async event => {
    event.preventDefault();
    if (busy || !secret) return;
    setBusy(true); setError('');
    try {
      const result = await space.unlock(useCode ? { recoveryCode: secret } : { password: secret });
      setSecret('');
      onUnlocked?.(result.protectedPart);
    } catch (cause) {
      setError(errorText(cause, 'No se pudo desbloquear.'));
    } finally { setBusy(false); }
  };
  if (resetting) return <ResetPasswordForm space={space} onUnlocked={onUnlocked} onCancel={() => setResetting(false)} title={title} />;
  return <form className="lock-panel" onSubmit={submit} aria-label="Desbloquear contenido protegido">
    <span className="lock-panel-icon"><LockIcon size={22} /></span>
    <h2>{title}</h2>
    {hint && <p className="muted">{hint}</p>}
    <label>{useCode ? 'Código de recuperación' : 'Contraseña'}<input type={useCode ? 'text' : 'password'} autoComplete={useCode ? 'off' : 'current-password'} autoCapitalize="off" spellCheck="false" value={secret} onChange={event => setSecret(event.target.value)} disabled={busy} /></label>
    {error && <p role="alert" className="warning">{error}</p>}
    <div className="lock-panel-actions"><button type="submit" className="primary" disabled={busy || !secret}>{busy ? 'Desbloqueando…' : 'Desbloquear'}</button><button type="button" className="secondary" onClick={() => { setUseCode(value => !value); setSecret(''); setError(''); }}>{useCode ? 'Usar mi contraseña' : 'Usar código de recuperación'}</button>{!useCode && <button type="button" className="secondary" onClick={() => { setResetting(true); setSecret(''); setError(''); }}>Olvidé mi contraseña</button>}</div>
  </form>;
}

// «Olvidé mi contraseña»: con el código de recuperación se elige una contraseña nueva (con confirmación) y se desbloquea con ella.
// El código de recuperación sigue siendo el mismo.
function ResetPasswordForm({ space, onUnlocked, onCancel, title }) {
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async event => {
    event.preventDefault();
    if (busy || !code.trim() || !password) return;
    if (password !== repeat) { setError('Las contraseñas no coinciden.'); return; }
    setBusy(true); setError('');
    try {
      const result = await space.resetAndUnlock(code, password);
      setCode(''); setPassword(''); setRepeat('');
      onUnlocked?.(result.protectedPart);
    } catch (cause) {
      setError(errorText(cause, 'No se pudo restablecer la contraseña.'));
    } finally { setBusy(false); }
  };
  return <form className="lock-panel" onSubmit={submit} aria-label="Restablecer contraseña">
    <span className="lock-panel-icon"><LockIcon size={22} /></span>
    <h2>{title}</h2>
    <p className="muted">Ingresá tu código de recuperación y elegí una contraseña nueva. El código de recuperación sigue siendo el mismo.</p>
    <label>Código de recuperación<input type="text" autoComplete="off" autoCapitalize="off" spellCheck="false" value={code} onChange={event => setCode(event.target.value)} disabled={busy} /></label>
    <label>Contraseña nueva (mínimo 8 caracteres)<input type="password" autoComplete="new-password" value={password} onChange={event => setPassword(event.target.value)} disabled={busy} /></label>
    <label>Repetir contraseña<input type="password" autoComplete="new-password" value={repeat} onChange={event => setRepeat(event.target.value)} disabled={busy} /></label>
    {error && <p role="alert" className="warning">{error}</p>}
    <div className="lock-panel-actions"><button type="submit" className="primary" disabled={busy || !code.trim() || !password || !repeat}>{busy ? 'Restableciendo…' : 'Restablecer y desbloquear'}</button><button type="button" className="secondary" disabled={busy} onClick={onCancel}>Volver</button></div>
  </form>;
}

// Reemplaza la vista de una sección protegida mientras está bloqueada.
export function ProtectedGate({ space, sectionLabel, onUnlocked }) {
  return <section className="projects protected-gate"><LockPanel space={space} onUnlocked={onUnlocked} title={`${sectionLabel} está protegido`} hint="Ingresá tu contraseña para ver esta sección. Mientras tanto, el resto de Tramo sigue disponible." /></section>;
}

// Aviso permanente (sin cantidades ni nombres) cuando hay contenido protegido bloqueado.
export function LockBanner({ collections, onUnlock }) {
  return <div className="lock-banner" role="status"><LockIcon /><span>Contenido protegido bloqueado · {lockLabelOf(collections)}</span><button type="button" className="secondary" onClick={onUnlock}>Desbloquear</button></div>;
}

export function UnlockDialog({ space, onClose, onUnlocked }) {
  return <Dialog title="Desbloquear" onClose={onClose}><LockPanel space={space} title="Contenido protegido" onUnlocked={part => { onUnlocked?.(part); onClose?.(); }} /><button type="button" className="secondary protection-dialog-close" onClick={onClose}>Cerrar</button></Dialog>;
}

// Bloqueo pendiente: no se pudo guardar. La pantalla ya está cubierta; se reintenta o se descarta por decisión de la persona.
export function PendingLockDialog({ space }) {
  const [busy, setBusy] = useState(false);
  return <Dialog title="No se pudo bloquear todavía" locked>
    <p>{space.error || 'No se pudieron guardar los últimos cambios.'}</p>
    <p className="muted">Tus datos siguen en la pantalla y no se descartó nada. Podés reintentar, o bloquear descartando lo que no se guardó.</p>
    <div className="lock-panel-actions">
      <button type="button" className="primary" disabled={busy} onClick={async () => { setBusy(true); try { await space.retryLock(); } finally { setBusy(false); } }}>Reintentar</button>
      <button type="button" className="secondary danger" disabled={busy} onClick={() => space.discardAndLock()}>Descartar cambios no guardados y bloquear</button>
    </div>
  </Dialog>;
}

// Escucha actividad, segundo plano y suspensión mientras el espacio está desbloqueado. No dibuja nada propio salvo el aviso previo.
export function ProtectionRuntime({ space, phase, onCover }) {
  const [warning, setWarning] = useState(false);
  const unlocked = phase === 'unlocked';
  useEffect(() => {
    if (!unlocked) { onCover(false); setWarning(false); return undefined; }
    const clock = space.clock;
    const lockIfNeeded = decision => { if (decision.lock) { onCover(true); space.lock(decision.reason); } };
    const activity = () => { clock.activity(); setWarning(false); };
    const hidden = () => { const result = clock.hide(); onCover(true); if (result.lockNow) space.lock('background'); };
    const shown = () => { const decision = clock.show(); lockIfNeeded(decision); if (!decision.lock) onCover(false); };
    const onVisibility = () => (document.visibilityState === 'hidden' ? hidden() : shown());
    const onPageShow = () => shown();
    const events = ['pointerdown', 'keydown', 'touchstart', 'wheel'];
    events.forEach(name => window.addEventListener(name, activity, { passive: true, capture: true }));
    window.addEventListener('scroll', activity, { passive: true, capture: true });
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', hidden); window.addEventListener('pageshow', onPageShow);
    // El temporizador solo avisa a tiempo: la decisión de bloquear se toma siempre comparando la hora real.
    const timer = window.setInterval(() => {
      if (clock.isHidden()) return;
      lockIfNeeded(clock.check());
      setWarning(clock.msUntilLock() <= WARNING_MS && clock.msUntilLock() > 0);
    }, 1000);
    return () => {
      events.forEach(name => window.removeEventListener(name, activity, { capture: true }));
      window.removeEventListener('scroll', activity, { capture: true });
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', hidden); window.removeEventListener('pageshow', onPageShow);
      window.clearInterval(timer);
    };
  }, [unlocked, space, onCover]);
  if (!warning) return null;
  return <div className="lock-warning" role="status"><LockIcon /><span>Se bloqueará por inactividad en unos segundos.</span><button type="button" className="secondary" onClick={() => { space.clock.activity(); setWarning(false); }}>Seguir</button></div>;
}

function SummaryText({ summary }) {
  const parts = [[summary.projects, 'proyecto', 'proyectos'], [summary.tasks, 'tarea', 'tareas'], [summary.notes, 'nota', 'notas'], [summary.links, 'enlace', 'enlaces'], [summary.files, 'archivo', 'archivos'], [summary.focusBlocks, 'bloque de Pomodoro', 'bloques de Pomodoro'], [summary.ideas, 'idea', 'ideas'], [summary.videos, 'video', 'videos'], [summary.learningEntries, 'registro de aprendizaje', 'registros de aprendizaje']]
    .filter(([count]) => count > 0).map(([count, one, many]) => `${count} ${count === 1 ? one : many}`);
  return <p className="protection-summary">{parts.length ? `Quedarían protegidos: ${parts.join(', ')}. Los datos relacionados se protegen junto con la sección.` : 'Todavía no hay datos en estas secciones.'}</p>;
}

function CollectionChecks({ value, onChange, disabled }) {
  return <fieldset className="protection-collections" disabled={disabled}><legend>Secciones a proteger</legend>
    {COLLECTIONS.map(name => <label key={name} className="protection-check"><input type="checkbox" checked={value.includes(name)} onChange={event => onChange(event.target.checked ? [...value, name] : value.filter(item => item !== name))} />{COLLECTION_LABELS[name]}</label>)}
  </fieldset>;
}

// Ajustes: activar, configurar y administrar la protección.
export function ProtectionSettings({ space, phase, data, setData, files, onActivated, onUnlocked }) {
  const supported = typeof window !== 'undefined' && isWebCryptoSupported() && typeof indexedDB !== 'undefined';
  const config = data.protection || {};
  const active = phase !== 'plain' && phase !== 'loading';
  const current = normalizeCollections(config.collections);
  const [draft, setDraft] = useState(current);
  const [records, setRecords] = useState([]);
  useEffect(() => { let alive = true; files.listMeta().then(list => { if (alive) setRecords(list); }).catch(() => {}); return () => { alive = false; }; }, [files, phase]);
  const currentKey = current.join('|');
  // Cuando cambia lo que está guardado, el borrador de la lista vuelve a coincidir con eso.
  useEffect(() => { if (active) setDraft(currentKey ? currentKey.split('|') : []); }, [active, currentKey]);
  const summary = useMemo(() => summarizeProtection(data, draft, records), [data, draft, records]);
  const change = useMemo(() => describeChange(data, current, draft, records), [data, current, draft, records]);

  const [password, setPassword] = useState(''); const [confirm, setConfirm] = useState('');
  const [step, setStep] = useState('form'); const [code, setCode] = useState(''); const [saved, setSaved] = useState(false);
  const [message, setMessage] = useState(''); const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const [currentPassword, setCurrentPassword] = useState(''); const [newPassword, setNewPassword] = useState(''); const [repeatPassword, setRepeatPassword] = useState('');
  const run = async (action, done) => { setBusy(true); setError(''); setMessage(''); try { const result = await action(); if (done) done(result); } catch (cause) { setError(errorText(cause, 'No se pudo completar la acción.')); } finally { setBusy(false); } };

  if (!supported) return <div className="preference-section protection-settings"><h2>Proteger secciones</h2><p className="muted">Este navegador no ofrece el cifrado o el almacenamiento que hacen falta para proteger secciones.</p></div>;

  if (!active) {
    const prepare = event => {
      event.preventDefault();
      if (!draft.length) { setError('Elegí al menos una sección para proteger.'); return; }
      if (password !== confirm) { setError('Las contraseñas no coinciden.'); return; }
      run(() => space.prepareActivation({ password }), result => { setCode(result.recoveryCode); setStep('code'); });
    };
    const activate = () => run(async () => {
      const cfg = { collections: draft, inactivityMs: DEFAULT_INACTIVITY_MS, graceMs: DEFAULT_GRACE_MS };
      const result = await space.commitActivation({ ...data, protection: cfg });
      return { result, cfg };
    }, ({ result, cfg }) => { setData(d => ({ ...d, protection: { ...cfg, session: result.token } })); setPassword(''); setConfirm(''); setCode(''); setStep('form'); setSaved(false); onActivated?.(result); setMessage(result.warning ? `Protección activada. ${result.warning}` : 'Protección activada.'); });
    return <div className="preference-section protection-settings"><h2>Proteger secciones</h2>
      <p>Elegí qué secciones querés proteger con una contraseña. Lo protegido se guarda cifrado en este navegador; lo demás sigue como siempre. Es opcional.</p>
      {step === 'form' && <form onSubmit={prepare}>
        <CollectionChecks value={draft} onChange={setDraft} disabled={busy} />
        <SummaryText summary={summary} />
        <label>Contraseña (mínimo 8 caracteres)<input type="password" autoComplete="new-password" value={password} onChange={event => setPassword(event.target.value)} disabled={busy} /></label>
        <label>Repetir contraseña<input type="password" autoComplete="new-password" value={confirm} onChange={event => setConfirm(event.target.value)} disabled={busy} /></label>
        <ul className="protection-notes">
          <li>Si perdés la contraseña y el código de recuperación, lo protegido no se puede recuperar. Nadie, tampoco Tramo, puede abrirlo.</li>
          <li>Mientras la protección esté activa, las copias de seguridad .tramo quedan deshabilitadas (todavía no se cifran) y se elimina la copia para deshacer una restauración.</li>
          <li>Al bloquear, Tramo suelta las claves y quita los datos protegidos de la pantalla. Un navegador no permite garantizar el borrado físico de la memoria.</li>
        </ul>
        {error && <p role="alert" className="warning">{error}</p>}{message && <p role="status" className="muted">{message}</p>}
        <button type="submit" className="primary" disabled={busy || !password}>{busy ? 'Preparando…' : 'Continuar'}</button>
      </form>}
      {step === 'code' && <div className="protection-code">
        <p><strong>Este es tu código de recuperación.</strong> Es la única forma de entrar si olvidás la contraseña. No se vuelve a mostrar.</p>
        <code aria-label="Código de recuperación" data-testid="recovery-code">{code}</code>
        <label className="protection-check"><input type="checkbox" checked={saved} onChange={event => setSaved(event.target.checked)} />Guardé el código en un lugar seguro</label>
        {error && <p role="alert" className="warning">{error}</p>}
        <div className="lock-panel-actions"><button type="button" className="primary" disabled={!saved || busy} onClick={activate}>{busy ? 'Activando…' : 'Activar protección'}</button><button type="button" className="secondary" disabled={busy} onClick={() => { space.discardActivation(); setCode(''); setStep('form'); setSaved(false); }}>Cancelar</button></div>
      </div>}
    </div>;
  }

  if (phase === 'locked') return <div className="preference-section protection-settings"><h2>Proteger secciones</h2><p>La protección está activa y el contenido está bloqueado. Desbloquealo para cambiar la configuración.</p><LockPanel space={space} onUnlocked={onUnlocked} title="Desbloquear" /></div>;

  const apply = () => run(async () => { setData(d => ({ ...d, protection: { ...(d.protection || {}), collections: draft } })); return true; }, () => setMessage('Cambios aplicados.'));
  const set = patch => setData(d => ({ ...d, protection: { ...(d.protection || {}), ...patch } }));
  const dirty = draft.join('|') !== current.join('|');
  return <div className="preference-section protection-settings"><h2>Proteger secciones</h2>
    <p role="status">Protección activa · {lockLabelOf(current) || 'ninguna sección elegida'}.</p>
    <CollectionChecks value={draft} onChange={setDraft} disabled={busy} />
    {dirty && <>
      {change.addsAny && <SummaryText summary={summary} />}
      {change.releasesAny && <p className="protection-summary">Las secciones que dejes de proteger vuelven a guardarse sin cifrar.</p>}
      <button type="button" className="primary" onClick={apply} disabled={busy}>Aplicar cambios</button>
    </>}
    <div className="protection-timers">
      <label>Bloquear por inactividad<select value={config.inactivityMs || DEFAULT_INACTIVITY_MS} onChange={event => set({ inactivityMs: Number(event.target.value) })}>{INACTIVITY_OPTIONS_MS.map(ms => <option key={ms} value={ms}>{formatTime(ms)}</option>)}</select></label>
      <label>Al volver de segundo plano<select value={config.graceMs ?? DEFAULT_GRACE_MS} onChange={event => set({ graceMs: Number(event.target.value) })}>{GRACE_OPTIONS_MS.map(ms => <option key={ms} value={ms}>{ms === 0 ? 'Bloquear al instante' : `Tolerar ${formatTime(ms)}`}</option>)}</select></label>
    </div>
    <p className="muted">Un Pomodoro en marcha no cuenta como actividad: solo tus clics, teclas, toques y desplazamientos.</p>
    <div className="lock-panel-actions"><button type="button" className="secondary" onClick={() => space.lock('manual')}>Bloquear ahora</button></div>
    <details className="protection-advanced"><summary>Contraseña y código de recuperación</summary>
      <label>Contraseña actual<input type="password" autoComplete="current-password" value={currentPassword} onChange={event => setCurrentPassword(event.target.value)} disabled={busy} /></label>
      <label>Contraseña nueva<input type="password" autoComplete="new-password" value={newPassword} onChange={event => setNewPassword(event.target.value)} disabled={busy} /></label>
      <label>Repetir contraseña<input type="password" autoComplete="new-password" value={repeatPassword} onChange={event => setRepeatPassword(event.target.value)} disabled={busy} /></label>
      <div className="lock-panel-actions">
        <button type="button" className="secondary" disabled={busy || !currentPassword || !newPassword || !repeatPassword} onClick={() => { if (newPassword !== repeatPassword) { setMessage(''); setError('Las contraseñas no coinciden.'); return; } run(() => space.changePassword(currentPassword, newPassword), () => { setCurrentPassword(''); setNewPassword(''); setRepeatPassword(''); setMessage('Contraseña cambiada.'); }); }}>Cambiar contraseña</button>
        <button type="button" className="secondary" disabled={busy || !currentPassword} onClick={() => run(() => space.regenerateRecoveryCode(currentPassword), result => { setCode(result.recoveryCode); setCurrentPassword(''); setMessage('Código nuevo generado. El anterior dejó de servir.'); })}>Generar código nuevo</button>
      </div>
      {code && <p><code aria-label="Código de recuperación nuevo">{code}</code></p>}
    </details>
    {error && <p role="alert" className="warning">{error}</p>}{message && <p role="status" className="muted">{message}</p>}
  </div>;
}
