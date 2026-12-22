// Tiempos de video escritos como [04:20] o [1:02:03] dentro de los comentarios.
export function formatTime(totalSeconds) {
  const total = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const pair = value => String(value).padStart(2, '0');
  return hours ? `${hours}:${pair(minutes)}:${pair(seconds)}` : `${pair(minutes)}:${pair(seconds)}`;
}

// Devuelve las marcas [mm:ss] o [h:mm:ss] del comentario: { seconds, label }.
export function findTimestamps(text) {
  const marks = [];
  const pattern = /\[(?:(\d{1,2}):)?(\d{1,2}):(\d{2})\]([^\n]*)/g;
  let match;
  while ((match = pattern.exec(String(text || '')))) {
    const seconds = Number(match[1] || 0) * 3600 + Number(match[2]) * 60 + Number(match[3]);
    if (Number(match[3]) > 59) continue;
    marks.push({ seconds, label: match[4].trim() });
  }
  return marks;
}
