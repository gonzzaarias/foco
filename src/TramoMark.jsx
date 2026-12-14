// Isotipo y logotipo de Tramo, según la guía de marca: una T de geometría positiva
// (tramo superior 44×14, pilar 14×22) y un punto cuadrado final 13×13.
// El encuadre recortado "10 12 44 40" evita márgenes vacíos; el punto toma --brand-dot.
export function TramoMark({ size = 32, className = '' }) {
  return <svg className={`tramo-mark ${className}`.trim()} width={size} height={Math.round(size * 40 / 44)} viewBox="10 12 44 40" fill="none" aria-hidden="true">
    <rect x="10" y="12" width="44" height="14" rx="4" fill="currentColor" />
    <rect x="21" y="30" width="14" height="22" rx="4" fill="currentColor" />
    <rect className="tramo-mark-dot" x="41" y="39" width="13" height="13" rx="3.5" fill="var(--brand-dot, currentColor)" />
  </svg>;
}

// "Tramo" + punto cuadrado final (0.205em, separado 0.055em).
export function Wordmark({ className = '' }) {
  return <span className={`tramo-wordmark ${className}`.trim()}>Tramo<span className="tramo-dot" aria-hidden="true" /></span>;
}

// Intro: la T se traza (tramo superior y pilar), el punto cuadrado sale de detrás del pilar
// y se revela "Tramo.". Todo con CSS; con movimiento reducido se muestra el estado final.
export function TramoIntro() {
  return <div className="welcome-splash" role="status" aria-label="Tramo">
    <div className="intro-lockup">
      <svg className="intro-mark" viewBox="10 12 44 40" fill="none" aria-hidden="true">
        <rect className="intro-top" x="10" y="12" width="44" height="14" rx="4" fill="currentColor" />
        <rect className="intro-dot" x="21.5" y="39" width="13" height="13" rx="3.5" fill="var(--brand-dot, currentColor)" />
        <rect className="intro-pillar" x="21" y="30" width="14" height="22" rx="4" fill="currentColor" />
      </svg>
      <span className="intro-word">Tramo<span className="intro-word-dot" aria-hidden="true" /></span>
    </div>
  </div>;
}
