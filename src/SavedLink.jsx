import { useState } from 'react';
export default function SavedLink({ link, compact = false }) {
  const [status, setStatus] = useState('');
  const copy = async () => {
    const result = await window.nexo.copyLink(link.url);
    setStatus(result.ok ? 'Enlace copiado.' : 'No se pudo copiar el enlace.');
  };
  const shown = compact ? link.url.replace(/^https?:\/\/(www\.)?/, '') : link.url;
  return <div className={`saved-link ${compact ? 'saved-link-compact' : ''}`}><span>{!compact && link.title}<small title={link.url}>{shown}</small>{status && <small role="status">{status}</small>}</span><button className="secondary" aria-label="Copiar enlace" onClick={copy}>{compact ? 'Copiar' : 'Copiar enlace'}</button></div>;
}
