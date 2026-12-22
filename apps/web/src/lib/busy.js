/**
 * "Yield to the user": while someone pans, zooms, scrolls, drags or types, decorative motion
 * (the starfield drift, the orb's glow) pauses so every frame goes to the work in front of them.
 * It resumes ~1.2 s after the last input. On phones and iPads this is the difference between a
 * smooth board and a janky one, and it saves battery. It also keeps the background calm while
 * attention is on a task.
 */
const QUIET_MS = 1200;
let until = 0;
let timer = 0;

export function markBusy() {
  until = performance.now() + QUIET_MS;
  const root = document.documentElement;
  if (!root.classList.contains('busy')) root.classList.add('busy');
  clearTimeout(timer);
  timer = setTimeout(() => root.classList.remove('busy'), QUIET_MS);
}

export const isBusy = () => performance.now() < until;

let installed = false;
/** Listen for the inputs that mean "the user is working" (once per page). */
export function installBusyTracking() {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  const opt = { passive: true, capture: true };
  const onMove = (e) => {
    if (e.buttons || e.pointerType === 'touch') markBusy();
  };
  window.addEventListener('wheel', markBusy, opt);
  window.addEventListener('pointerdown', markBusy, opt);
  window.addEventListener('pointermove', onMove, opt);
  window.addEventListener('touchmove', markBusy, opt);
  window.addEventListener('keydown', markBusy, opt);
}
