import { fetchVideoMeta, isYouTubeUrl } from './videoMeta';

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

test('ignora una miniatura de otro dominio o demasiado pesada', async () => {
  const other = jest.fn(async url => url.includes('oembed') ? json({ title: 'A', author_name: 'B', thumbnail_url: 'https://evil.example/x.jpg' }) : image());
  expect((await fetchVideoMeta('https://youtu.be/abc', { fetchImpl: other })).thumbnail).toBe('');
  expect(other).toHaveBeenCalledTimes(1);
  const heavy = jest.fn(async url => url.includes('oembed') ? json({ title: 'A', author_name: 'B', thumbnail_url: 'https://i.ytimg.com/x.jpg' }) : image('image/jpeg', 600 * 1024));
  expect((await fetchVideoMeta('https://youtu.be/abc', { fetchImpl: heavy })).thumbnail).toBe('');
});

test('explica el error cuando la consulta falla o el enlace no es de YouTube', async () => {
  await expect(fetchVideoMeta('https://youtu.be/abc', { fetchImpl: async () => ({ ok: false }) })).rejects.toThrow('a mano');
  await expect(fetchVideoMeta('https://example.com/video', { fetchImpl: jest.fn() })).rejects.toThrow('YouTube');
});
