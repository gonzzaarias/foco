// Perfil visible: nombre y foto. Se guarda aparte del espacio de trabajo, solo en este equipo,
// para poder saludar antes de desbloquear. No contiene datos del espacio ni contraseñas.
const KEY = 'tramo-profile';
export const PHOTO_SIZE = 192;
const MAX_INPUT_BYTES = 12 * 1024 * 1024;
const MAX_PHOTO_CHARS = 200000;

export function readProfile() {
  try {
    const value = JSON.parse(localStorage.getItem(KEY) || '{}') || {};
    const photo = typeof value.photo === 'string' && /^data:image\/(jpeg|png|webp);base64,/.test(value.photo) && value.photo.length < MAX_PHOTO_CHARS ? value.photo : '';
    return { name: typeof value.name === 'string' ? value.name.slice(0, 40) : '', photo };
  } catch { return { name: '', photo: '' }; }
}

export function writeProfile(changes) {
  const next = { ...readProfile(), ...changes };
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* sin espacio o bloqueado: el perfil es opcional */ }
  return next;
}

export function profileInitial(name, fallback = 'N') {
  return (name || '').trim().slice(0, 1).toUpperCase() || fallback;
}

// Recorta la imagen al centro, en cuadrado, y la reduce: la foto pesa pocos KB y no se guarda el original.
export function photoFromFile(file) {
  return new Promise((resolve, reject) => {
    if (!file || !/^image\/(jpeg|png|webp)$/.test(file.type)) return reject(new Error('Elegí una imagen JPG, PNG o WebP.'));
    if (file.size > MAX_INPUT_BYTES) return reject(new Error('La imagen es muy pesada. Elegí una de hasta 12 MB.'));
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      try {
        const side = Math.min(image.naturalWidth, image.naturalHeight);
        if (!side) throw new Error('vacía');
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = PHOTO_SIZE;
        canvas.getContext('2d').drawImage(image, (image.naturalWidth - side) / 2, (image.naturalHeight - side) / 2, side, side, 0, 0, PHOTO_SIZE, PHOTO_SIZE);
        resolve(canvas.toDataURL('image/jpeg', 0.86));
      } catch { reject(new Error('No se pudo leer la imagen.')); }
      finally { URL.revokeObjectURL(url); }
    };
    image.onerror = () => { URL.revokeObjectURL(url); reject(new Error('No se pudo leer la imagen.')); };
    image.src = url;
  });
}

// Fuerza orientativa según el largo y la variedad. No impone reglas: solo ayuda a elegir.
export function passwordStrength(password) {
  const length = password.length;
  if (length < 8) return { level: 0, label: length ? 'Muy corta: usá al menos 8 caracteres' : '' };
  const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter(rule => rule.test(password)).length;
  if (length >= 16 || (length >= 12 && kinds >= 3)) return { level: 3, label: 'Fuerte' };
  if (length >= 12 || (length >= 10 && kinds >= 3)) return { level: 2, label: 'Buena' };
  return { level: 1, label: 'Aceptable: una frase más larga la hace más segura' };
}
