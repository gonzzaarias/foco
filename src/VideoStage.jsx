import { useEffect, useRef, useState } from 'react';
import { youTubeId } from './videoMeta';
import { findTimestamps, formatTime } from './videoTime';

// Reproductor de YouTube dentro del detalle (solo Tramo Web). Se comunica por postMessage con el
// iframe de youtube-nocookie.com para conocer la duración y la posición, sin cargar scripts externos.
const PLAYER_ORIGIN = 'https://www.youtube-nocookie.com';

export default function VideoStage({ url, thumbnail, duration, note, positionRef, onDuration, onPlayExternal, onMark, playerEnabled, Icon }) {
  const videoId = playerEnabled ? youTubeId(url) : '';
  const frameRef = useRef(null);
  const trackRef = useRef(null);
  const draggingRef = useRef(false);
  const callbacks = useRef({ onDuration });
  callbacks.current = { onDuration };
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [knownDuration, setKnownDuration] = useState(duration || 0);
  const durationRef = useRef(duration || 0);
  const playingRef = useRef(false);
  const probeRef = useRef(false);
  const [blocked, setBlocked] = useState(false);
  const [gaveUp, setGaveUp] = useState(false);
  useEffect(() => { positionRef.current = 0; }, [positionRef]);
  playingRef.current = playing;

  const post = (func, args = []) => frameRef.current?.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args }), PLAYER_ORIGIN);
  const move = seconds => { positionRef.current = seconds; setPosition(seconds); };

  useEffect(() => {
    if (!videoId) return undefined;
    const onMessage = event => {
      if (event.origin !== PLAYER_ORIGIN || event.source !== frameRef.current?.contentWindow) return;
      let data;
      try { data = typeof event.data === 'string' ? JSON.parse(event.data) : event.data; } catch { return; }
      if (data?.event === 'onError') { probeRef.current = false; setBlocked(true); return; }
      // YouTube solo informa la duración cuando el video empieza: se arranca en silencio y se frena apenas llega.
      if (data?.event === 'onReady' && !durationRef.current && !playingRef.current) { probeRef.current = true; post('mute'); post('playVideo'); }
      const info = data?.info;
      if (!info || typeof info !== 'object') return;
      if (Number.isFinite(info.duration) && info.duration > 0) {
        const seconds = Math.round(info.duration);
        durationRef.current = seconds;
        setKnownDuration(seconds);
        callbacks.current.onDuration(seconds);
        if (probeRef.current) { probeRef.current = false; post('pauseVideo'); post('seekTo', [0, true]); post('unMute'); }
      }
      if (Number.isFinite(info.currentTime) && !draggingRef.current && playingRef.current) move(info.currentTime);
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videoId]);

  // El reproductor empieza a informar recién cuando se le avisa que alguien escucha; se reintenta hasta que responda.
  const [listening, setListening] = useState(false);
  useEffect(() => {
    if (!videoId || !listening) return undefined;
    const ask = () => frameRef.current?.contentWindow?.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), PLAYER_ORIGIN);
    ask();
    const timer = window.setInterval(ask, 1500);
    return () => window.clearInterval(timer);
  }, [videoId, listening]);

  useEffect(() => {
    if (!videoId || knownDuration) return undefined;
    const timer = window.setTimeout(() => setGaveUp(true), 9000);
    return () => window.clearTimeout(timer);
  }, [videoId, knownDuration]);

  const total = knownDuration || 0;
  const pct = total ? Math.min(100, (position / total) * 100) : 0;
  const marks = total ? findTimestamps(note).filter(mark => mark.seconds <= total) : [];

  const seek = seconds => {
    const clamped = Math.max(0, Math.min(total, seconds));
    move(clamped);
    if (playingRef.current) post('seekTo', [clamped, true]);
  };
  const fromPointer = event => {
    const rect = trackRef.current.getBoundingClientRect();
    if (!rect.width) return;
    seek(((event.clientX - rect.left) / rect.width) * total);
  };
  const startPlaying = () => {
    if (probeRef.current) { probeRef.current = false; post('unMute'); }
    setPlaying(true);
    post('seekTo', [position, true]);
    post('playVideo');
  };

  return <>
    <div className="video-detail-thumb-wrap">
      {videoId && !blocked && <iframe ref={frameRef} className="video-stage-player" title="Reproductor de YouTube" onLoad={() => setListening(true)} src={`${PLAYER_ORIGIN}/embed/${videoId}?enablejsapi=1&rel=0&playsinline=1&origin=${encodeURIComponent(window.location.origin)}`} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" style={{ visibility: playing ? 'visible' : 'hidden' }} />}
      {!playing && <>
        {thumbnail ? <img className="video-detail-thumb" src={thumbnail} alt="" /> : <div className="video-detail-thumb video-detail-thumb-empty" aria-hidden="true"><Icon name="video" size={44} /></div>}
        <button type="button" className="video-detail-play" aria-label={videoId && !blocked ? 'Reproducir acá' : 'Abrir video'} title={videoId && !blocked ? 'Reproducir acá' : 'Abrir video'} onClick={videoId && !blocked ? startPlaying : onPlayExternal}><Icon name="arrow" size={26} /></button>
      </>}
    </div>
    {videoId && <div className="video-timeline">
      <div className="video-timeline-head"><strong>Línea de tiempo</strong><button type="button" className="text-button" disabled={!total} onClick={onMark}>+ Marcar acá</button></div>
      <div ref={trackRef} className={`video-timeline-track ${total ? '' : 'is-disabled'}`} role="slider" tabIndex={total ? 0 : -1} aria-label="Posición en el video" aria-disabled={!total} aria-valuemin={0} aria-valuemax={total} aria-valuenow={Math.floor(position)} aria-valuetext={total ? `${formatTime(position)} de ${formatTime(total)}` : 'Duración no disponible'}
        onPointerDown={event => { if (!total || event.target.closest('button')) return; draggingRef.current = true; event.currentTarget.setPointerCapture?.(event.pointerId); fromPointer(event); }}
        onPointerMove={event => { if (draggingRef.current) fromPointer(event); }}
        onPointerUp={event => { draggingRef.current = false; event.currentTarget.releasePointerCapture?.(event.pointerId); }}
        onPointerCancel={() => { draggingRef.current = false; }}
        onKeyDown={event => {
          if (!total) return;
          const step = event.shiftKey ? 30 : 5;
          if (event.key === 'ArrowRight') { event.preventDefault(); seek(position + step); }
          else if (event.key === 'ArrowLeft') { event.preventDefault(); seek(position - step); }
          else if (event.key === 'Home') { event.preventDefault(); seek(0); }
          else if (event.key === 'End') { event.preventDefault(); seek(total); }
        }}>
        <div className="video-timeline-rail"><div className="video-timeline-fill" style={{ width: `${pct}%` }} /><div className="video-timeline-knob" style={{ left: `${pct}%` }} />
          {marks.map((mark, index) => <button type="button" key={`${mark.seconds}-${index}`} className="video-timeline-mark" style={{ left: `${(mark.seconds / total) * 100}%` }} title={`${formatTime(mark.seconds)}${mark.label ? ` · ${mark.label}` : ''}`} aria-label={`Ir a ${formatTime(mark.seconds)}`} onClick={event => { event.stopPropagation(); seek(mark.seconds); }} />)}
        </div>
      </div>
      <div className="video-timeline-foot"><span>{total ? 'Arrastrá la barra o tocá una marca' : blocked ? 'Este video no se puede reproducir acá; abrilo en YouTube y anotá los tiempos a mano.' : gaveUp ? 'No pudimos averiguar la duración. Probá reproducir el video.' : 'Buscando la duración del video…'}</span><span className="video-timeline-time">{formatTime(position)} / {total ? formatTime(total) : '--:--'}</span></div>
    </div>}
  </>;
}
