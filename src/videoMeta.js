// Consulta los datos públicos de un enlace de video (título, canal y miniatura).
// Solo se usa en Tramo Web: Tramo Offline no sale a internet.
// YouTube ofrece oEmbed con CORS abierto, por lo que no hace falta un servidor propio.
export const MAX_THUMBNAIL_BYTES = 512 * 1024;
const OEMBED = 'https://www.youtube.com/oembed';
const THUMBNAIL_HOST = 'i.ytimg.com';

export function isYouTubeUrl(raw) {
  try {
    const url = new URL(raw);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return false;
    const host = url.hostname.replace(/^www\.|^m\./, '');
    if (host === 'youtu.be') return url.pathname.length > 1;
    if (host !== 'youtube.com' && host !== 'music.youtube.com') return false;
    return (url.pathname === '/watch' && url.searchParams.has('v')) || /^\/(shorts|live|embed)\/[\w-]+/.test(url.pathname);
  } catch { return false; }
}

const clean = (value, max) => String(value || '').replace(/\s+/g, ' ').trim().slice(0, max);

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

async function fetchThumbnail(rawUrl, fetchImpl, signal) {
  try {
    const url = new URL(rawUrl);
    if (url.protocol !== 'https:' || url.hostname !== THUMBNAIL_HOST) return '';
    const response = await fetchImpl(url.href, { signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
    if (!response.ok) return '';
    const blob = await response.blob();
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(blob.type) || blob.size > MAX_THUMBNAIL_BYTES) return '';
    return await blobToDataUrl(blob);
  } catch { return ''; }
}

// Devuelve { title, channel, thumbnail } o lanza un Error con un mensaje para mostrar.
export async function fetchVideoMeta(rawUrl, { fetchImpl = (...args) => window.fetch(...args), signal } = {}) {
  if (!isYouTubeUrl(rawUrl)) throw new Error('Por ahora solo podemos completar los datos de enlaces de YouTube.');
  let json;
  try {
    const response = await fetchImpl(`${OEMBED}?format=json&url=${encodeURIComponent(rawUrl)}`, { signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
    if (!response.ok) throw new Error('status');
    json = await response.json();
  } catch (error) {
    if (error?.name === 'AbortError') throw error;
    throw new Error('No pudimos traer los datos del video. Podés completarlos a mano.');
  }
  return {
    title: clean(json.title, 100),
    channel: clean(json.author_name, 100),
    thumbnail: await fetchThumbnail(json.thumbnail_url, fetchImpl, signal),
  };
}
