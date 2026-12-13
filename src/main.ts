import { Vector2 } from 'three';
import { HandTracker, type GestureFrame, type TrackerState } from './gestures/HandTracker';
import { GreetingGestures } from './gestures/GreetingGestures';
import { ChristmasScene } from './scene/ChristmasScene';
import type { GalaxyPhase } from './scene/GalaxyMotion';
import type { PhotoSystem } from './scene/PhotoSystem';
import { PhotoViewer } from './ui/PhotoViewer';
import { greetingThemes, type GreetingLocale } from './scene/GreetingThemes';
import { ReducedScene } from './scene/ReducedScene';
import { Sound } from './ui/Sound';

function element<T extends HTMLElement>(id: string) {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing page control: ${id}`);
  return node as T;
}

const app = element('app');
const stage = element('stage');
const canvas = element<HTMLCanvasElement>('scene-canvas');
const fallbackNotice = element('fallback');
const cameraPreview = element('camera-preview');
const cameraToggle = element<HTMLButtonElement>('camera-toggle');
const mirror = element<HTMLButtonElement>('mirror');
const cameraStatus = element('camera-status');
const trackingStatus = element('tracking-status');
const gestureStatus = element('gesture-status');
const handCursor = element('hand-cursor');
const memoryDialog = element<HTMLDialogElement>('memory-viewer');
const photoViewer = new PhotoViewer(memoryDialog, finishPhotoView);
const photoPrev = element<HTMLButtonElement>('photo-prev');
const photoNext = element<HTMLButtonElement>('photo-next');
const sceneToggle = element<HTMLButtonElement>('scene-toggle');
const sceneExtract = element<HTMLButtonElement>('scene-extract');
const turboButton = element<HTMLButtonElement>('turbo-toggle');
const qualitySelect = element<HTMLSelectElement>('graphics-quality');
const fileButton = element<HTMLButtonElement>('upload');
const fileInput = element<HTMLInputElement>('photo-input');
const soundButton = element<HTMLButtonElement>('sound');
const fullscreenButton = element<HTMLButtonElement>('fullscreen');
const toast = element('toast');
const startButton = element<HTMLButtonElement>('start');
const galleryCount = element('gallery-count');
const expansionSlider = element<HTMLInputElement>('expansion-slider');
const expansionPercent = element('expansion-percent');
const modeReadout = element('scene-mode');
const phaseReadout = element('scene-phase');
const greetingMessage = element('christmas-greeting');
const greetingButton = element<HTMLButtonElement>('greeting-toggle');
const greetingExit = element<HTMLButtonElement>('greeting-exit');
const greetingControls = element('greeting-controls');
const greetingThemeLabel = element('greeting-theme');
const greetingLanguage = element<HTMLButtonElement>('greeting-language');
const pointer = new Vector2();
const selectionPoint = new Vector2();
const handPoint = new Vector2();
const dwellStart = new Vector2();
const sound = new Sound();
const dragThreshold = 5;
const singleClickDelay = 500;
let spreadOpen = false;
let expansionTarget = 0;
let shownExpansion = 0;
let shownPhase: GalaxyPhase = 'compact';
let manualUntil = 0;
let sliderDrag = false;
let lastGesture: GestureFrame['gesture'] = 'none';
let gestureFeedbackUntil = 0;
let pointingSince = 0;
let dwellFired = false;
let toastTimer = 0;
let scene: ChristmasScene | undefined;
let reduced: ReducedScene | undefined;
let greetingMode = false;
let greetingClosing = false;
let greetingWatchdog = 0;
const greetingGestures = new GreetingGestures();
let greetingTheme = 0;
let greetingLocale: GreetingLocale = 'en';
let greetingActionAt = -Infinity;
let turboMode = false;
let manualTurbo = false;
let handTurbo = false;
let selectionTimer = 0;
let suppressCanvasClick = false;
let drag: CanvasDrag | null = null;
let cameraState: TrackerState['status'] = 'off';
stage.tabIndex = -1;

interface CanvasDrag {
  id: number;
  startX: number;
  startY: number;
  x: number;
  y: number;
  time: number;
  width: number;
  height: number;
  started: boolean;
}

const labels: Record<GestureFrame['gesture'], string> = {
  none: 'No gesture', open: 'Open palm', fist: 'Fist', pinch: 'Pinch',
  peace: 'V Sign Detected', turbo: 'Back of hand',
  point: 'Pointing', zoom: 'Two-hand zoom', 'swipe-left': 'Swipe left', 'swipe-right': 'Swipe right',
};
const phases: Record<GalaxyPhase, string> = {
  compact: '', charge: 'Energy Charge', shockwave: 'Golden Shockwave',
  explosion: 'Magic Explosion', idle: '',
};

function displayMode() {
  let mode = shownPhase === 'compact' ? 'compact' : 'galaxy';
  if (turboMode) mode = 'turbo';
  if (greetingMode) mode = 'greeting';
  if (app.dataset.photo === 'open') mode = 'memory';
  if (app.dataset.sceneMode === mode) return;
  app.dataset.sceneMode = mode;
  modeReadout.textContent = mode === 'turbo' ? 'TURBO SPIN' : `${mode.toUpperCase()} MODE`;
}

function updateTurbo() {
  const active = Boolean(scene && !greetingMode && app.dataset.photo !== 'open' && (manualTurbo || handTurbo));
  const pressed = String(manualTurbo);
  if (turboButton.getAttribute('aria-pressed') !== pressed) turboButton.setAttribute('aria-pressed', pressed);
  if (active === turboMode) return;
  turboMode = active;
  scene?.setTurbo(active);
  displayMode();
}

function toggleManualTurbo() {
  if (!scene || greetingMode || scene.photos.active) return;
  activate(false);
  manualTurbo = !manualTurbo;
  updateTurbo();
}

function stopTurbo() {
  manualTurbo = handTurbo = false;
  updateTurbo();
}

function startGreeting(fromHand = false) {
  if (greetingMode || app.dataset.photo === 'open') return;
  greetingMode = true;
  greetingButton.setAttribute('aria-pressed', 'true');
  greetingControls.hidden = false;
  greetingThemeLabel.hidden = false;
  stage.dataset.greetingTheme = String(greetingTheme);
  greetingMessage.setAttribute('aria-hidden', 'false');
  const now = performance.now();
  greetingGestures.begin(now, fromHand);
  greetingActionAt = now + 1220;
  greetingWatchdog = window.setInterval(() => {
    if (!document.hidden && greetingGestures.lost(performance.now())) exitGreeting();
  }, 80);
  if (drag) finishCanvasDrag(drag.id);
  cancelCanvasSelection();
  scene?.hover(null);
  scene?.setHand(null);
  canvas.style.cursor = '';
  (scene ?? reduced)?.setGreeting(true);
  updateTurbo();
  displayMode();
}

function exitGreeting(compact = false) {
  if (!greetingMode || greetingClosing) return;
  greetingClosing = true;
  greetingGestures.beginExit();
  greetingExit.disabled = true;
  handCursor.hidden = true;
  window.clearInterval(greetingWatchdog);
  if (compact) {
    stopTurbo();
    updateExpansionTarget(0, false);
  }
  (scene ?? reduced)?.setGreeting(false, compact);
}

function finishGreeting() {
  if (!greetingClosing) return;
  greetingMode = greetingClosing = false;
  greetingExit.disabled = false;
  greetingButton.setAttribute('aria-pressed', 'false');
  greetingControls.hidden = greetingThemeLabel.hidden = true;
  stage.dataset.greetingTheme = '';
  greetingMessage.setAttribute('aria-hidden', 'true');
  updateTurbo();
  displayMode();
}

function toggleManualGreeting() {
  activate(false);
  if (greetingMode) exitGreeting();
  else startGreeting();
}

function changeGreetingTheme(direction: number, time = performance.now()) {
  if (!greetingMode || greetingClosing || time < greetingActionAt) return;
  greetingActionAt = time + 710;
  greetingTheme = (greetingTheme + direction + greetingThemes.length) % greetingThemes.length;
  applyGreetingTheme();
}

function applyGreetingTheme() {
  greetingThemeLabel.textContent = greetingThemes[greetingTheme][greetingLocale].name;
  greetingThemeLabel.lang = greetingLocale === 'zh' ? 'zh-Hans' : 'en';
  greetingLanguage.textContent = greetingLocale === 'en' ? '中文' : 'EN';
  greetingLanguage.setAttribute('aria-label', greetingLocale === 'en' ? 'Show the greeting in Chinese' : 'Show the greeting in English');
  if (greetingMode) stage.dataset.greetingTheme = String(greetingTheme);
  (scene ?? reduced)?.setGreetingTheme(greetingTheme, greetingLocale);
}

function reportExpansion(progress: number, phase: GalaxyPhase) {
  if (shownPhase !== phase) {
    shownPhase = phase;
    app.dataset.phase = phase;
    phaseReadout.textContent = phases[phase];
    displayMode();
  }
  const percent = Math.round(progress * 100);
  if (shownExpansion !== percent) {
    shownExpansion = percent;
    expansionPercent.textContent = `${percent}%`;
    stage.style.setProperty('--expansion', String(percent / 100));
  }
  if (!sliderDrag && !(document.activeElement === expansionSlider && performance.now() < manualUntil)) {
    expansionSlider.value = String(percent);
  }
}

function announce(message: string) {
  window.clearTimeout(toastTimer);
  toast.textContent = message;
  toastTimer = window.setTimeout(() => { toast.textContent = ''; }, 4200);
}

function photoChanged(photo: Parameters<ConstructorParameters<typeof PhotoSystem>[2]>[0]) {
  galleryCount.textContent = `${photo.count} ${photo.count === 1 ? 'memory' : 'memories'}`;
  photoNext.disabled = photo.count <= 1;
  photoPrev.disabled = photo.count <= 1;
  if (photo.memory) {
    if (drag) finishCanvasDrag(drag.id);
    app.dataset.photo = 'open';
    turboButton.disabled = greetingButton.disabled = true;
    handCursor.hidden = true;
    cancelCanvasSelection();
    canvas.style.cursor = '';
    photoViewer.show(photo.memory, photo.index, photo.count);
    sound.play('photo');
  } else if (photoViewer.visible) {
    photoViewer.close();
  }
  displayMode();
}

function finishPhotoView() {
  scene?.photos.finishClose();
  app.dataset.photo = 'closed';
  turboButton.disabled = greetingButton.disabled = false;
  updateTurbo();
  displayMode();
}

function useReducedMode() {
  if (reduced) return;
  stopTurbo();
  cancelCanvasSelection();
  scene?.dispose();
  scene = undefined;
  fallbackNotice.hidden = false;
  fallbackNotice.textContent = 'Reduced graphics mode. Tree rotation and 3D memories require WebGL 2.';
  photoViewer.reset();
  app.dataset.photo = 'closed';
  displayMode();
  galleryCount.textContent = '3D gallery unavailable';
  fileButton.disabled = true;
  sceneExtract.disabled = true;
  turboButton.disabled = true;
  greetingButton.disabled = false;
  qualitySelect.disabled = true;
  reduced = new ReducedScene(stage, canvas, reportExpansion, finishGreeting);
  reduced.setIntro(app.dataset.mode === 'welcome');
  reduced.setExpansion(expansionTarget);
  if (greetingClosing) finishGreeting();
  else if (greetingMode) reduced.setGreeting(true);
  reduced.setGreetingTheme(greetingTheme, greetingLocale);
}

try {
  const context = canvas.getContext('webgl2', { alpha: true, antialias: true, powerPreference: 'high-performance' });
  if (context) scene = new ChristmasScene(stage, canvas, photoChanged, reportExpansion, finishGreeting);
  else useReducedMode();
} catch (error) {
  console.warn('3D renderer could not start. Reduced graphics mode is active.', error);
  useReducedMode();
}
canvas.addEventListener('webglcontextlost', (event) => {
  event.preventDefault();
  useReducedMode();
  announce('The graphics context was interrupted. Reduced graphics mode is active.');
});

const tracker = new HandTracker(
  element<HTMLVideoElement>('camera-video'),
  onGesture,
  onCameraState,
  () => app.dataset.photo !== 'open',
);

function activate(camera: boolean) {
  if (app.dataset.mode !== 'live') {
    app.dataset.mode = 'live';
    element('welcome').inert = true;
    stage.focus({ preventScroll: true });
    (scene ?? reduced)?.setIntro(false);
  }
  if (camera) void tracker.start();
}

function setSpread(open: boolean, audible = true) {
  manualUntil = performance.now() + 390;
  setExpansion(Number(open), false, audible);
}

function setExpansion(value: number, direct: boolean, audible = true) {
  const target = Math.min(1, Math.max(0, value));
  if (greetingMode) return;
  updateExpansionTarget(target, audible);
  (scene ?? reduced)?.setExpansion(target, direct);
}

function updateExpansionTarget(target: number, audible: boolean) {
  expansionTarget = target;
  const open = target > .015;
  const changed = open !== spreadOpen;
  if (changed) {
    app.dataset.spread = open ? 'open' : 'closed';
    sceneToggle.setAttribute('aria-pressed', String(open));
    sceneToggle.querySelector('span')!.textContent = open ? 'Gather tree' : 'Expand tree';
  }
  spreadOpen = open;
  if (changed && audible) sound.play(open ? 'expand' : 'gather');
}

function onCameraState(state: TrackerState) {
  if (state.status === 'loading' && cameraState === 'loading') {
    trackingStatus.textContent = state.message ?? 'Loading hand model…';
    return;
  }
  cameraState = state.status;
  app.dataset.camera = state.status;
  const busy = state.status === 'starting';
  const live = state.status === 'active';
  const playing = live || state.status === 'loading';
  cameraToggle.setAttribute('aria-pressed', String(busy || playing));
  cameraToggle.setAttribute('aria-label', busy ? 'Cancel camera startup' : playing ? 'Turn off camera' : 'Turn on camera');
  cameraToggle.title = cameraToggle.getAttribute('aria-label')!;
  cameraStatus.textContent = busy ? 'Starting camera' : playing ? 'Camera on' : 'Camera off';
  trackingStatus.textContent = state.message ?? (live ? 'Show your hand' : 'Hand tracking off');
  cameraPreview.hidden = !playing;
  startButton.disabled = busy || state.status === 'loading';
  if (!live) {
    greetingGestures.resetTracking(performance.now());
    handTurbo = false;
    updateTurbo();
    handCursor.hidden = true;
    scene?.setHand(null);
    scene?.hover(null);
    lastGesture = 'none';
    gestureFeedbackUntil = 0;
    gestureStatus.textContent = labels.none;
    gestureStatus.dataset.gesture = 'none';
    pointingSince = 0;
  }
  if (state.status === 'error' && state.message) announce(state.message);
}

function onGesture(frame: GestureFrame) {
  if (cameraState !== 'active') return;
  const { gesture, action, cursor, zoom, hands, expansion } = frame;
  const now = performance.now();
  if (gesture === 'swipe-left' || gesture === 'swipe-right') gestureFeedbackUntil = now + 520;
  if (lastGesture !== gesture && (now >= gestureFeedbackUntil || gesture !== 'none')) {
    gestureStatus.textContent = labels[gesture];
    gestureStatus.dataset.gesture = gesture;
    lastGesture = gesture;
  }
  const trackingMessage = hands === 0 ? 'Show your hand' : hands === 2 ? 'Two hands detected' : 'Hand detected';
  if (trackingStatus.textContent !== trackingMessage) trackingStatus.textContent = trackingMessage;
  const greetingAction = greetingGestures.observe(frame, now, greetingMode && !greetingClosing);
  if (scene?.photos.viewing) {
    if (action === 'pinch') scene.photos.close();
    else if (action === 'next' || action === 'previous') scene.photos.cycle(action === 'next' ? 1 : -1);
    else if (zoom && Number.isFinite(zoom)) photoViewer.zoom(-Math.log(zoom) / .00155);
    return;
  }
  if (greetingAction === 'v' && !greetingClosing) {
    if (greetingMode) changeGreetingTheme(1, now);
    else startGreeting(true);
  }
  handTurbo = gesture === 'turbo' && !greetingMode;
  updateTurbo();
  if (cursor && !greetingClosing && gesture !== 'peace') {
    handPoint.set(cursor.x * 2 - 1, 1 - cursor.y * 2);
    if (!greetingMode) scene?.setHand(handPoint);
    handCursor.hidden = false;
    handCursor.style.setProperty('--cursor-x', `${cursor.x * 100}%`);
    handCursor.style.setProperty('--cursor-y', `${cursor.y * 100}%`);
    handCursor.dataset.gesture = gesture;
    if (gesture === 'point' && !greetingMode) {
      scene?.hover(handPoint);
      if (pointingSince === 0 || handPoint.distanceToSquared(dwellStart) > .007) {
        pointingSince = now;
        dwellStart.copy(handPoint);
        dwellFired = false;
      } else if (!dwellFired && now - pointingSince >= 700
        && scene && !scene.photos.active && !scene.photos.hover(handPoint)) {
        if (scene.selectOrnament(handPoint)) {
          dwellFired = true;
          sound.play('spark');
        }
      }
    }
  } else {
    handCursor.hidden = true;
    scene?.setHand(null);
    scene?.hover(null);
  }
  if (!cursor || gesture !== 'point') pointingSince = 0;
  if (greetingMode) {
    if (greetingClosing) return;
    if (greetingAction === 'open' || greetingAction === 'fist') {
      exitGreeting(greetingAction === 'fist');
    } else if (action === 'next' || action === 'previous') {
      changeGreetingTheme(action === 'next' ? 1 : -1, now);
    } else if (action === 'pinch' && cursor && scene?.focusGreetingCard(handPoint)) {
      sound.play('spark');
    }
    return;
  }
  if (expansion !== undefined && !greetingGestures.blocksExpansion && now >= manualUntil) setExpansion(expansion, true);
  if (action === 'pinch') scene?.photos.extract(cursor ? handPoint : undefined);
  if (gesture !== 'peace' && action === 'next') scene?.photos.cycle(1);
  if (gesture !== 'peace' && action === 'previous') scene?.photos.cycle(-1);
  if (zoom && Number.isFinite(zoom)) (scene ?? reduced)?.changeZoom(zoom);
}

function zoomBy(delta: number) {
  if (scene?.photos.viewing) photoViewer.zoom(delta);
  else (scene ?? reduced)?.changeZoom(Math.exp(-delta * .00125));
}

function mapPointer(clientX: number, clientY: number, position: Vector2) {
  const box = stage.getBoundingClientRect();
  position.set((clientX - box.left) / Math.max(1, box.width) * 2 - 1,
    1 - (clientY - box.top) / Math.max(1, box.height) * 2);
}

function setPointer(event: PointerEvent) {
  mapPointer(event.clientX, event.clientY, pointer);
  if (scene?.photos.viewing) return;
  scene?.setPointer(pointer.x, pointer.y);
  stage.style.setProperty('--parallax-x', `${pointer.x * -18}px`);
  stage.style.setProperty('--parallax-y', `${pointer.y * 13}px`);
}

function cancelCanvasSelection() {
  window.clearTimeout(selectionTimer);
  selectionTimer = 0;
}

function finishCanvasDrag(pointerId: number) {
  if (!drag || drag.id !== pointerId) return;
  suppressCanvasClick = drag.started;
  if (drag.started) scene?.endDragRotation();
  drag = null;
  canvas.removeAttribute('data-dragging');
  if (canvas.hasPointerCapture(pointerId)) canvas.releasePointerCapture(pointerId);
}

function moveCanvasDrag(event: PointerEvent, state: CanvasDrag) {
  if (!scene) return;
  if (!state.started) {
    const dx = event.clientX - state.startX;
    const dy = event.clientY - state.startY;
    if (Math.hypot(dx, dy) < dragThreshold) return;
    if (event.pointerType === 'touch' && Math.abs(dy) > Math.abs(dx)) return;
    state.started = true;
    cancelCanvasSelection();
    scene.hover(null);
    canvas.style.cursor = '';
    canvas.dataset.dragging = '';
    canvas.setPointerCapture(event.pointerId);
  }
  const dx = event.clientX - state.x;
  const dy = event.clientY - state.y;
  const elapsed = Math.max(.008, Math.min(.12, (event.timeStamp - state.time) / 1000));
  state.x = event.clientX;
  state.y = event.clientY;
  state.time = event.timeStamp;
  scene.dragRotation(dx / state.width, -dy / state.height, elapsed);
}

startButton.addEventListener('click', () => activate(true));
element('skip-camera').addEventListener('click', () => activate(false));
cameraToggle.addEventListener('click', () => {
  if (cameraState === 'active' || cameraState === 'loading' || cameraState === 'starting') tracker.stop();
  else activate(true);
});
mirror.addEventListener('click', () => {
  const enabled = mirror.getAttribute('aria-pressed') !== 'true';
  mirror.setAttribute('aria-pressed', String(enabled));
  tracker.setMirrored(enabled);
});
sceneToggle.addEventListener('click', () => setSpread(!spreadOpen));
turboButton.addEventListener('click', toggleManualTurbo);
greetingButton.addEventListener('click', () => {
  toggleManualGreeting();
  greetingButton.closest('details')?.removeAttribute('open');
  stage.focus({ preventScroll: true });
});
element('greeting-prev').addEventListener('click', () => changeGreetingTheme(-1));
element('greeting-next').addEventListener('click', () => changeGreetingTheme(1));
greetingLanguage.addEventListener('click', () => {
  if (greetingClosing) return;
  greetingLocale = greetingLocale === 'en' ? 'zh' : 'en';
  applyGreetingTheme();
});
greetingExit.addEventListener('click', () => {
  exitGreeting();
  stage.focus({ preventScroll: true });
});
qualitySelect.value = 'auto';
qualitySelect.addEventListener('change', () => {
  const preference = qualitySelect.value;
  if (preference === 'auto' || preference === 'high' || preference === 'balanced' || preference === 'performance') {
    scene?.setQualityPreference(preference);
  }
});
expansionSlider.addEventListener('pointerdown', () => { sliderDrag = true; });
function releaseExpansionSlider() { sliderDrag = false; }
window.addEventListener('pointerup', releaseExpansionSlider);
window.addEventListener('pointercancel', releaseExpansionSlider);
expansionSlider.addEventListener('blur', releaseExpansionSlider);
expansionSlider.addEventListener('input', () => {
  manualUntil = performance.now() + 900;
  setExpansion(expansionSlider.valueAsNumber / 100, true);
});
sceneExtract.addEventListener('click', () => scene?.photos.extract());
element('scene-zoom-in').addEventListener('click', () => zoomBy(-118));
element('scene-zoom-out').addEventListener('click', () => zoomBy(118));
photoPrev.addEventListener('click', () => scene?.photos.cycle(-1));
photoNext.addEventListener('click', () => scene?.photos.cycle(1));
element('photo-close').addEventListener('click', () => scene?.photos.close());
memoryDialog.addEventListener('cancel', (event) => {
  event.preventDefault();
  scene?.photos.close();
});
memoryDialog.addEventListener('wheel', (event) => {
  if (event.ctrlKey) return;
  event.preventDefault();
  photoViewer.zoom(Math.max(-140, Math.min(140, event.deltaY)));
}, { passive: false });
element('photo-zoom-in').addEventListener('click', () => zoomBy(-118));
element('photo-zoom-out').addEventListener('click', () => zoomBy(118));
element('reset').addEventListener('click', () => {
  if (greetingMode) {
    exitGreeting();
    return;
  }
  stopTurbo();
  setSpread(false, false);
  (scene ?? reduced)?.reset();
  stage.focus({ preventScroll: true });
});
fileButton.addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', async () => {
  const selection = Array.from(fileInput.files ?? []);
  fileInput.value = '';
  if (!selection.length || !scene) return;
  fileButton.setAttribute('aria-busy', 'true');
  try {
    const count = await scene.photos.addFiles(selection);
    if (count) {
      activate(false);
      announce(`${count} ${count === 1 ? 'memory' : 'memories'} added to your tree.`);
    } else {
      announce('No images added. Use JPG, PNG or WebP files up to 40 MiB. The tree holds 24 memories.');
    }
  } catch {
    announce('These images could not be opened. Try a different file.');
  } finally {
    fileButton.removeAttribute('aria-busy');
  }
});
soundButton.addEventListener('click', async () => {
  soundButton.disabled = true;
  try {
    soundButton.setAttribute('aria-pressed', String(await sound.toggle()));
  } catch {
    announce('Sound is unavailable in this browser.');
  } finally {
    soundButton.disabled = false;
  }
});
fullscreenButton.addEventListener('click', async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await app.requestFullscreen();
  } catch {
    announce('Fullscreen is unavailable in this browser.');
  }
});
document.addEventListener('fullscreenchange', () => {
  fullscreenButton.setAttribute('aria-pressed', String(document.fullscreenElement === app));
});
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) greetingGestures.resumeTracking(performance.now());
});
stage.addEventListener('pointermove', (event) => {
  setPointer(event);
  if (drag && event.pointerId === drag.id) {
    moveCanvasDrag(event, drag);
  } else if (event.target === canvas && event.pointerType === 'mouse' && !greetingMode && !scene?.photos.active) {
    const hit = scene?.hover(pointer);
    canvas.style.cursor = hit ? 'pointer' : '';
  }
});
stage.addEventListener('pointerleave', () => {
  if (scene?.photos.viewing) return;
  scene?.hover(null);
  scene?.setPointer(0, 0);
  canvas.style.cursor = '';
  stage.style.removeProperty('--parallax-x');
  stage.style.removeProperty('--parallax-y');
});
canvas.addEventListener('pointerdown', (event) => {
  if (!scene || scene.photos.viewing || greetingMode || !event.isPrimary || event.button !== 0) return;
  suppressCanvasClick = false;
  const box = stage.getBoundingClientRect();
  drag = {
    id: event.pointerId,
    x: event.clientX, y: event.clientY, startX: event.clientX, startY: event.clientY, time: event.timeStamp,
    width: Math.max(1, box.width), height: Math.max(1, box.height), started: false,
  };
});
canvas.addEventListener('lostpointercapture', (event) => finishCanvasDrag(event.pointerId));
window.addEventListener('pointercancel', (event) => finishCanvasDrag(event.pointerId));
window.addEventListener('pointerup', (event) => finishCanvasDrag(event.pointerId));
window.addEventListener('blur', () => {
  cancelCanvasSelection();
  if (drag) finishCanvasDrag(drag.id);
});
canvas.addEventListener('click', (event) => {
  cancelCanvasSelection();
  if (!scene || scene.photos.active || event.detail > 1) return;
  mapPointer(event.clientX, event.clientY, selectionPoint);
  if (greetingMode) {
    if (!greetingClosing && scene.focusGreetingCard(selectionPoint, false)) sound.play('spark');
    return;
  }
  if (suppressCanvasClick) return;
  if (scene.photos.hover(selectionPoint)) {
    activate(false);
    scene.photos.extract(selectionPoint);
    return;
  }
  // Give a double-click on the scene time to cancel the ornament selection.
  selectionTimer = window.setTimeout(() => {
    selectionTimer = 0;
    if (!scene || greetingMode || scene.photos.active) return;
    if (scene.selectOrnament(selectionPoint)) sound.play('spark');
  }, event.pointerType === 'touch' ? 0 : singleClickDelay);
});
canvas.addEventListener('dblclick', (event) => {
  cancelCanvasSelection();
  if (!scene || greetingMode || suppressCanvasClick) return;
  event.preventDefault();
  stopTurbo();
  scene.resetView();
});
stage.addEventListener('wheel', (event) => {
  if (!(event.target instanceof HTMLCanvasElement) || app.dataset.mode !== 'live') return;
  event.preventDefault();
  if (greetingMode) return;
  zoomBy(Math.max(-140, Math.min(140, event.deltaY)));
}, { passive: false });

document.addEventListener('keydown', (event) => {
  if (photoViewer.visible) {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    switch (event.key) {
      case 'Escape': event.preventDefault(); scene?.photos.close(); break;
      case 'ArrowLeft': event.preventDefault(); scene?.photos.cycle(-1); break;
      case 'ArrowRight': event.preventDefault(); scene?.photos.cycle(1); break;
      case '+': case '=': event.preventDefault(); photoViewer.zoom(-118); break;
      case '-': event.preventDefault(); photoViewer.zoom(118); break;
    }
    return;
  }
  if (event.key === 'Escape' && greetingMode) {
    exitGreeting();
    stage.focus({ preventScroll: true });
    return;
  }
  if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
  const shortcut = event.key.toLowerCase();
  if ((shortcut === 't' || shortcut === 'g') && app.dataset.mode === 'live'
    && !(event.target as HTMLElement | null)?.closest('input,textarea,select,[contenteditable]')) {
    event.preventDefault();
    if (shortcut === 'g') toggleManualGreeting();
    else toggleManualTurbo();
    return;
  }
  const nativeControl = (event.target as HTMLElement | null)?.closest('input,textarea,select,button,summary,a,[contenteditable]');
  if (nativeControl || app.dataset.mode !== 'live') return;
  if (greetingMode) {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      changeGreetingTheme(event.key === 'ArrowLeft' ? -1 : 1);
    }
    return;
  }
  if (event.shiftKey && event.key.startsWith('Arrow') && scene && !greetingMode && !scene.photos.active) {
    event.preventDefault();
    const dx = event.key === 'ArrowRight' ? .085 : event.key === 'ArrowLeft' ? -.085 : 0;
    const dy = event.key === 'ArrowUp' ? .085 : event.key === 'ArrowDown' ? -.085 : 0;
    scene.dragRotation(dx, dy, .095);
    scene.endDragRotation();
    return;
  }
  switch (event.key) {
    case ' ': event.preventDefault(); setSpread(!spreadOpen); break;
    case 'Enter': event.preventDefault(); scene?.photos.extract(); break;
    case 'ArrowLeft': event.preventDefault(); scene?.photos.cycle(-1); break;
    case 'ArrowRight': event.preventDefault(); scene?.photos.cycle(1); break;
    case 'Home':
      if (scene) {
        event.preventDefault();
        stopTurbo();
        scene.resetView();
      }
      break;
    case '+': case '=': zoomBy(-118); break;
    case '-': zoomBy(118); break;
  }
});

window.addEventListener('pagehide', (event) => {
  cancelCanvasSelection();
  tracker.stop();
  if (event.persisted) return;
  window.clearInterval(greetingWatchdog);
  scene?.dispose();
  reduced?.dispose();
  photoViewer.dispose();
  sound.dispose();
});

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    window.clearInterval(greetingWatchdog);
    cancelCanvasSelection();
    tracker.stop();
    scene?.dispose();
    reduced?.dispose();
    photoViewer.dispose();
    sound.dispose();
  });
}
