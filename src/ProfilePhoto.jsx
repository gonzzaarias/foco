import { useRef, useState } from 'react';
import { photoFromFile, profileInitial } from './profile';

// Círculo con la foto (o la inicial) y acciones para elegirla, cambiarla o quitarla.
export default function ProfilePhoto({ name, photo, onChange, size = 88 }) {
  const input = useRef(null);
  const [error, setError] = useState('');

  async function pick(event) {
    const file = event.target.files && event.target.files[0];
    event.target.value = '';
    if (!file) return;
    try { setError(''); onChange(await photoFromFile(file)); }
    catch (err) { setError(err.message || 'No se pudo usar esa imagen.'); }
  }

  return <div className="profile-photo">
    <button type="button" className="profile-photo-button" style={{ '--photo-size': `${size}px` }} onClick={() => input.current.click()} aria-label={photo ? 'Cambiar foto de perfil' : 'Elegir foto de perfil'}>
      {photo ? <img src={photo} alt="" /> : <span aria-hidden="true">{profileInitial(name, 'T')}</span>}
      <i aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M9 4.5 7.6 6.5H5a2 2 0 0 0-2 2V17a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8.5a2 2 0 0 0-2-2h-2.6L15 4.5H9Zm3 4.2a3.9 3.9 0 1 1 0 7.8 3.9 3.9 0 0 1 0-7.8Z" /></svg></i>
    </button>
    <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={pick} data-testid="profile-photo-input" />
    <div className="profile-photo-actions">
      <button type="button" className="profile-photo-link" onClick={() => input.current.click()}>{photo ? 'Cambiar foto' : 'Elegir foto'}</button>
      {photo && <button type="button" className="profile-photo-link" onClick={() => { setError(''); onChange(''); }}>Quitar</button>}
    </div>
    {error && <p className="profile-photo-error" role="alert">{error}</p>}
  </div>;
}
