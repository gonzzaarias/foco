import { useEffect, useRef, useState } from 'react';
import { APP_STAGE, APP_VERSION, FEEDBACK_URL, RELEASE_NOTES } from './release';
import { TramoMark } from './TramoMark';

function Overlay({ label, onClose, children }) {
  const ref = useRef(null);
  useEffect(() => {
    const previous = document.activeElement;
    ref.current?.querySelector('input, button')?.focus();
    const onKey = event => { if (event.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); previous?.focus?.(); };
  }, [onClose]);
  return <div className="onboarding-backdrop" role="presentation">
    <div className="onboarding" role="dialog" aria-modal="true" aria-label={label} ref={ref}>{children}</div>
  </div>;
}

const AREAS = [
  ['Hoy', 'Tareas sin límite. Elegí un paso y empezá.'],
  ['Proyectos', 'Carpetas con tareas, notas, enlaces y archivos.'],
  ['Videos', 'Guardá lo que querés ver, en carpetas, y anotá qué aprendiste.'],
  ['Ideas', 'Un lugar para lo que todavía no es una tarea.'],
];

// En web y móvil los datos viven en el navegador del dispositivo y la bienvenida lo explica con sus propias palabras.
const isWebApp = () => Boolean(window.nexo && window.nexo.isWeb);

function WebStorageStep() {
  return <div className="onboarding-step">
    <h2>¿Dónde guardamos tus datos?</h2>
    <div className="onboarding-modes" role="radiogroup" aria-label="Dónde se guardan tus datos">
      <button type="button" role="radio" aria-checked="true" className="onboarding-mode is-selected">
        <strong>En este dispositivo</strong>
        <span>Sin cuenta ni registro. Lo que escribas queda en este navegador y funciona sin conexión.</span>
        <em>Elegida</em>
      </button>
      <button type="button" role="radio" aria-checked="false" aria-disabled="true" className="onboarding-mode is-disabled" onClick={event => event.preventDefault()}>
        <strong>Con una cuenta Tramo</strong>
        <span>Para ver los mismos datos en el celular y en la computadora. Todavía no está disponible.</span>
        <em>Próximamente</em>
      </button>
    </div>
    <ul className="onboarding-list">
      <li>Si borrás los datos del navegador, se pierden. Creá copias de seguridad desde Configuración.</li>
      <li>Los datos de este dispositivo no se envían a ningún servidor.</li>
    </ul>
  </div>;
}

export function Welcome({ name, setName, onFinish, onSkip = onFinish, openManual, manualError }) {
  const web = isWebApp();
  const [step, setStep] = useState(0);
  const [copied, setCopied] = useState(false);
  const steps = 4;
  const next = () => setStep(current => Math.min(steps - 1, current + 1));
  const copyReport = async () => {
    try {
      await navigator.clipboard.writeText(`Tramo ${APP_VERSION}${APP_STAGE ? ` (${APP_STAGE})` : ''} · ${web ? 'Web' : 'Windows'}`);
      setCopied(true);
    } catch { setCopied(false); }
  };
  return <Overlay label="Bienvenida a Tramo" onClose={onSkip}>
    <div className="onboarding-progress" aria-label={`Paso ${step + 1} de ${steps}`}>
      {Array.from({ length: steps }, (_, index) => <span key={index} className={index <= step ? 'on' : ''} />)}
    </div>
    {step === 0 && <div className="onboarding-step">
      <TramoMark size={46} className="onboarding-mark" />
      <p className="onboarding-eyebrow">TRAMO · {APP_STAGE ? `${APP_STAGE.toUpperCase()} ` : ''}{APP_VERSION}</p>
      <h2>Tu día,<br />en orden.</h2>
      <p>Un espacio tranquilo para tus tareas, proyectos, ideas y videos. Funciona sin conexión y sin cuenta.</p>
      <label>¿Cómo te llamás? <small>(opcional)</small>
        <input value={name} maxLength={40} placeholder="Tu nombre" onChange={event => setName(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') next(); }} />
      </label>
    </div>}
    {step === 1 && <div className="onboarding-step">
      <h2>Así está armado</h2>
      <div className="onboarding-areas">{AREAS.map(([title, text]) => <div key={title}><strong>{title}</strong><span>{text}</span></div>)}</div>
      <p className="onboarding-hint">Ctrl + N crea una tarea. Ctrl + K busca proyectos.</p>
    </div>}
    {step === 2 && web && <WebStorageStep />}
    {step === 2 && !web && <div className="onboarding-step">
      <h2>Lo tuyo queda tuyo</h2>
      <ul className="onboarding-list">
        <li>Todo se guarda en esta computadora. No hay cuenta ni sincronización.</li>
        <li>Creá una copia de seguridad desde Configuración, preferentemente en otra unidad.</li>
        <li>Los datos no están cifrados: protegé tu cuenta de Windows.</li>
      </ul>
    </div>}
    {step === 3 && <div className="onboarding-step">
      <h2>Estás probando una beta</h2>
      <p>{web ? 'Tramo todavía está en desarrollo.' : 'Tramo todavía está en desarrollo y todavía no tiene firma de editor, por eso Windows puede avisarte al abrirlo.'} Tu opinión lo mejora: contame qué te sirve, qué te confunde y qué falta.</p>
      <div className="onboarding-actions-inline">
        <button type="button" className="secondary" onClick={openManual}>Abrir el manual (PDF)</button>
        {FEEDBACK_URL && <button type="button" className="secondary" onClick={() => window.nexo.openExternal(FEEDBACK_URL)}>Enviar comentarios</button>}
        <button type="button" className="secondary" onClick={copyReport}>{copied ? 'Copiado' : 'Copiar datos para reportar'}</button>
      </div>
      {manualError && <p role="alert" className="warning">{manualError}</p>}
    </div>}
    <div className="onboarding-footer">
      {step > 0 ? <button type="button" className="text-button" onClick={() => setStep(step - 1)}>Atrás</button> : <button type="button" className="text-button" onClick={onSkip}>Saltar</button>}
      {step < steps - 1 ? <button type="button" className="primary" onClick={next}>Siguiente</button> : <button type="button" className="primary" onClick={onFinish}>Entrar a Tramo</button>}
    </div>
  </Overlay>;
}

export function WhatsNew({ onClose, openManual, manualError }) {
  return <Overlay label={`Novedades de Tramo ${APP_VERSION}`} onClose={onClose}>
    <p className="onboarding-eyebrow">NOVEDADES · {APP_VERSION}</p>
    <h2>Tramo {APP_VERSION} está lista</h2>
    <ul className="onboarding-notes">{RELEASE_NOTES.map(note => <li key={note.title}><strong>{note.title}</strong><span>{note.text}</span></li>)}</ul>
    {manualError && <p role="alert" className="warning">{manualError}</p>}
    <div className="onboarding-footer">
      <button type="button" className="text-button" onClick={openManual}>Abrir el manual (PDF)</button>
      <button type="button" className="primary" onClick={onClose}>Entendido</button>
    </div>
  </Overlay>;
}
