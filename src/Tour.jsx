import { useEffect, useLayoutEffect, useRef, useState } from 'react';

// Recorrido interactivo: oscurece y desenfoca todo menos el elemento explicado.
// Los elementos se buscan por `data-tour`; si un elemento no está visible (por ejemplo, el menú lateral en
// el celular), se usa su equivalente o se omite el paso. No cambia de pantalla ni modifica datos.
const STEPS = [
  { id: 'today', title: 'Hoy', text: 'Acá ves lo que tenés para hacer hoy, de a un paso por vez.', targets: ['[data-tour="nav-today"]', '[data-tour="mobile-today"]'] },
  { id: 'create', title: 'Crear', text: 'Escribí una tarea o pegá una lista, y elegí dónde guardarla.', targets: ['[data-tour="nav-create"]', '[data-tour="mobile-create"]'] },
  { id: 'projects', title: 'Proyectos', text: 'Carpetas con tareas, notas, enlaces y archivos.', targets: ['[data-tour="nav-projects"]', '[data-tour="mobile-projects"]'] },
  { id: 'calendar', title: 'Calendario', text: 'Mirá tus tareas por fecha y, si querés, marcá metas.', targets: ['[data-tour="nav-calendar"]', '[data-tour="mobile-calendar"]'] },
  { id: 'profile', title: 'Tu perfil', text: 'Tu nombre, la apariencia y las copias de seguridad. Podés repetir este recorrido desde Configuración, en Acerca de Tramo.', targets: ['[data-tour="account"]', '[data-tour="mobile-settings"]'] },
];

const PAD = 6;
const MARGIN = 12;

function findTarget(targets) {
  for (const selector of targets) {
    const element = document.querySelector(selector);
    if (!element) continue;
    const rect = element.getBoundingClientRect();
    const visible = rect.width > 0 && rect.height > 0 && rect.right > 1 && rect.left < window.innerWidth - 1 && rect.bottom > 1 && rect.top < window.innerHeight - 1;
    if (visible) return rect;
  }
  return null;
}

export function Tour({ onClose }) {
  const [index, setIndex] = useState(0);
  const [, setVersion] = useState(0);
  // Los elementos del recorrido se buscan recién después de montar, cuando la pantalla ya existe.
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);
  const [cardHeight, setCardHeight] = useState(170);
  const cardRef = useRef(null);
  const nextRef = useRef(null);

  const steps = !mounted ? [] : STEPS.map(step => ({ ...step, rect: findTarget(step.targets) })).filter(step => step.rect);
  const current = steps[Math.min(index, steps.length - 1)];
  const last = index >= steps.length - 1;

  useEffect(() => {
    const refresh = () => setVersion(version => version + 1);
    window.addEventListener('resize', refresh);
    return () => window.removeEventListener('resize', refresh);
  }, []);
  useEffect(() => { if (mounted && !steps.length) onClose(true); });
  useEffect(() => {
    const previous = document.activeElement;
    return () => previous?.focus?.();
  }, []);
  useEffect(() => { nextRef.current?.focus(); }, [index]);
  useLayoutEffect(() => { if (cardRef.current) setCardHeight(cardRef.current.offsetHeight); }, [index, steps.length]);

  const next = () => { if (last) onClose(true); else setIndex(index + 1); };
  const back = () => setIndex(Math.max(0, index - 1));
  useEffect(() => {
    const onKey = event => {
      if (event.key === 'Escape') { event.preventDefault(); onClose(false); }
      else if (event.key === 'ArrowRight') { event.preventDefault(); next(); }
      else if (event.key === 'ArrowLeft') { event.preventDefault(); back(); }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });

  if (!current) return null;
  const { rect } = current;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const hole = { top: Math.max(0, rect.top - PAD), left: Math.max(0, rect.left - PAD), right: Math.min(vw, rect.right + PAD), bottom: Math.min(vh, rect.bottom + PAD) };
  const cardWidth = Math.min(320, vw - MARGIN * 2);
  const below = vh - hole.bottom >= cardHeight + MARGIN * 2;
  const top = below ? hole.bottom + MARGIN : Math.max(MARGIN, hole.top - cardHeight - MARGIN);
  const left = Math.min(Math.max(MARGIN, (hole.left + hole.right) / 2 - cardWidth / 2), vw - cardWidth - MARGIN);

  return <div className="tour-layer" role="dialog" aria-modal="true" aria-label="Recorrido por Tramo">
    <div className="tour-shade" style={{ top: 0, left: 0, right: 0, height: hole.top }} />
    <div className="tour-shade" style={{ top: hole.bottom, left: 0, right: 0, bottom: 0 }} />
    <div className="tour-shade" style={{ top: hole.top, left: 0, width: hole.left, height: hole.bottom - hole.top }} />
    <div className="tour-shade" style={{ top: hole.top, left: hole.right, right: 0, height: hole.bottom - hole.top }} />
    <div className="tour-hole" style={{ top: hole.top, left: hole.left, width: hole.right - hole.left, height: hole.bottom - hole.top }} />
    <div className="tour-card" ref={cardRef} style={{ top, left, width: cardWidth }}>
      <p className="tour-count">{index + 1} de {steps.length}</p>
      <h2>{current.title}</h2>
      <p className="tour-text" aria-live="polite">{current.text}</p>
      <div className="tour-actions">
        <button type="button" className="text-button" onClick={() => onClose(false)}>Saltar recorrido</button>
        <span>
          {index > 0 && <button type="button" className="secondary" onClick={back}>Atrás</button>}
          <button type="button" className="primary" ref={nextRef} onClick={next}>{last ? 'Listo' : 'Siguiente'}</button>
        </span>
      </div>
    </div>
  </div>;
}
