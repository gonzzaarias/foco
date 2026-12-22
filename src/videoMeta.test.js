import { fetchVideoMeta, isYouTubeUrl, youTubeId } from './videoMeta';

const json = body => ({ ok: true, json: async () => body });
const image = (type = 'image/jpeg', size = 10) => ({ ok: true, blob: async () => new Blob([new Uint8Array(size)], { type }) });

test('reconoce enlaces de video de YouTube y rechaza el resto', () => {
  expect(isYouTubeUrl('https://www.youtube.com/watch?v=abc123')).toBe(true);
  expect(isYouTubeUrl('https://youtu.be/abc123')).toBe(true);
  expect(isYouTubeUrl('https://www.youtube.com/shorts/abc123')).toBe(true);
  expect(isYouTubeUrl('https://www.youtube.com/')).toBe(false);
  expect(isYouTubeUrl('https://example.com/watch?v=abc123')).toBe(false);
  expect(isYouTubeUrl('https://usuario:clave@www.youtube.com/watch?v=abc')).toBe(false);
  expect(isYouTubeUrl('javascript:alert(1)')).toBe(false);
});

test('trae título, canal y miniatura como imagen guardable', async () => {
  const fetchImpl = jest.fn(async url => url.startsWith('https://www.youtube.com/oembed')
    ? json({ title: '  Clase   de química ', author_name: 'Khan Academy', thumbnail_url: 'https://i.ytimg.com/vi/abc/hqdefault.jpg' })
    : image());
  const meta = await fetchVideoMeta('https://www.youtube.com/watch?v=abc', { fetchImpl });
  expect(meta.title).toBe('Clase de química');
  expect(meta.channel).toBe('Khan Academy');
  expect(meta.thumbnail).toMatch(/^data:image\/jpeg;base64,/);
  expect(fetchImpl.mock.calls[0][0]).toContain(encodeURIComponent('https://www.youtube.com/watch?v=abc'));
});

test('prefiere la miniatura 16:9 sin barras y cae a la de YouTube si no existe', async () => {
  const urls = [];
  const fetchImpl = jest.fn(async url => { urls.push(url); return url.includes('oembed') ? json({ title: 'A', author_name: 'B', thumbnail_url: 'https://i.ytimg.com/vi/abcdefg/hqdefault.jpg' }) : url.includes('maxresdefault') ? { ok: false } : image(); });
  const meta = await fetchVideoMeta('https://youtu.be/abcdefg', { fetchImpl });
  expect(urls.some(url => url.includes('/maxresdefault.jpg'))).toBe(true);
  expect(urls.at(-1)).toContain('hqdefault.jpg');
  expect(meta.thumbnail).toMatch(/^data:image\/jpeg/);
});

test('ignora una miniatura de otro dominio o demasiado pesada', async () => {
  const other = jest.fn(async url => url.includes('oembed') ? json({ title: 'A', author_name: 'B', thumbnail_url: 'https://evil.example/x.jpg' }) : { ok: false });
  expect((await fetchVideoMeta('https://youtu.be/abcdefg', { fetchImpl: other })).thumbnail).toBe('');
  expect(other.mock.calls.every(([url]) => !url.startsWith('https://evil.example'))).toBe(true);
  const heavy = jest.fn(async url => url.includes('oembed') ? json({ title: 'A', author_name: 'B', thumbnail_url: 'https://i.ytimg.com/x.jpg' }) : image('image/jpeg', 600 * 1024));
  expect((await fetchVideoMeta('https://youtu.be/abcdefg', { fetchImpl: heavy })).thumbnail).toBe('');
});

test('explica el error cuando la consulta falla o el enlace no es de YouTube', async () => {
  await expect(fetchVideoMeta('https://youtu.be/abc', { fetchImpl: async () => ({ ok: false }) })).rejects.toThrow('a mano');
  await expect(fetchVideoMeta('https://example.com/video', { fetchImpl: jest.fn() })).rejects.toThrow('YouTube');
});

test('extrae el identificador del video de los distintos formatos de enlace', () => {
  expect(youTubeId('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10')).toBe('dQw4w9WgXcQ');
  expect(youTubeId('https://youtu.be/dQw4w9WgXcQ?si=x')).toBe('dQw4w9WgXcQ');
  expect(youTubeId('https://www.youtube.com/shorts/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
  expect(youTubeId('https://example.com/watch?v=dQw4w9WgXcQ')).toBe('');
});
