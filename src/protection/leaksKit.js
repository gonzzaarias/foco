// Utilidades de las pruebas de fugas de la aplicación completa (cada archivo de prueba tiene su propio espacio protegido).
import { factory } from './testGlobals';
import * as rtl from '@testing-library/react';
import App from '../App';
import { protectedSpace } from './index';

const { act, fireEvent, screen, waitFor, within } = rtl;
export const DATA_KEY = 'tramo-web-workspace-v1';
export const PASSWORD = 'una contraseña larga';
export const C = { project: 'CANARIO-PROYECTO-7Q', task: 'CANARIO-TAREA-9X', idea: 'CANARIO-IDEA-3K', learning: 'CANARIO-APRENDIZAJE-2Z', general: 'TAREA-GENERAL-VISIBLE', note: 'CANARIO-NOTA-4P' };
const localToday = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const seed = () => ({
  name: 'Ana',
  projects: [{ id: 'p1', name: C.project, parentId: '', notesList: [{ id: 'n1', title: 'Apuntes', content: C.note }], links: [] }],
  tasks: [{ id: 't1', title: C.task, projectId: 'p1', date: localToday(), done: false }, { id: 't2', title: C.general, projectId: '', date: localToday(), done: false }],
  ideas: [{ id: 'i1', text: C.idea, color: 'sage' }], learningEntries: [{ id: 'a1', title: C.learning, text: C.learning }]
});

export { App, protectedSpace, rtl, within };
export const bodyText = () => document.body.textContent;
export const click = element => act(async () => { fireEvent.click(element); });
// Los botones del menú tienen un atributo estable (el del recorrido guiado): se navega sin depender del texto (ej. "Hoy 2").
export const goTo = async id => click(document.querySelector(`[data-tour="nav-${id}"]`));

export function prepare() {
  localStorage.clear();
  localStorage.setItem('foco-intro-last-seen-date', localToday());
  localStorage.setItem('foco-welcome-seen', 'yes');
  localStorage.setItem('foco-whatsnew-seen-version', '1.10.0');
  localStorage.setItem('tramo-tour-seen', 'yes');
  localStorage.setItem(DATA_KEY, JSON.stringify(seed()));
  window.innerWidth = 500; // arranca en "Hoy", como en el celular
}

export function rawIdb() {
  return new Promise((resolve, reject) => {
    const request = factory.open('tramo-web-vault', 1);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result; const names = [...db.objectStoreNames]; const out = [];
      const tx = db.transaction(names, 'readonly');
      names.forEach(name => { const all = tx.objectStore(name).getAll(); all.onsuccess = () => out.push(...all.result); });
      tx.oncomplete = () => { db.close(); resolve(JSON.stringify(out)); };
    };
  });
}

export async function activateProtection() {
  await goTo('settings');
  const section = (await screen.findByRole('heading', { name: 'Proteger secciones' })).closest('.protection-settings');
  const fieldset = within(section).getByRole('group', { name: 'Secciones a proteger' });
  await click(within(fieldset).getByLabelText('Proyectos')); await click(within(fieldset).getByLabelText('Ideas')); await click(within(fieldset).getByLabelText('Aprendizaje'));
  fireEvent.change(within(section).getByLabelText(/^Contraseña \(/), { target: { value: PASSWORD } });
  fireEvent.change(within(section).getByLabelText('Repetir contraseña'), { target: { value: PASSWORD } });
  await click(within(section).getByRole('button', { name: 'Continuar' }));
  const code = (await within(section).findByTestId('recovery-code')).textContent;
  await click(within(section).getByLabelText('Guardé el código en un lugar seguro'));
  await click(within(section).getByRole('button', { name: 'Activar protección' }));
  await waitFor(() => expect(protectedSpace.phase).toBe('unlocked'), { timeout: 20000 });
  return code;
}
