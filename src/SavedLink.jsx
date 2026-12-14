import { useState } from 'react';
export default function SavedLink({ link, compact = false }) {
  const [status, setStatus] = useState('');
  const copy = async () => {
    const result = await window.nexo.copyLink(link.url);
    setStatus(result.ok ? 'Enlace copiado.' : 'No se pudo copiar el enlace.');
  };
  return <div className={`saved-link ${compact ? 'saved-link-compact' : ''}`}><span>{!compact && link.title}<small>{link.url}</small>{status && <small role="status">{status}</small>}</span><button className="secondary" onClick={copy}>Copiar enlace</button></div>;
}
