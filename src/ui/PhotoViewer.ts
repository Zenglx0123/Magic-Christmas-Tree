import type { PhotoMemory, PhotoOrigin } from '../scene/PhotoSystem';

const OPEN_MS = 670;
const CLOSE_MS = 600;
const SWITCH_MS = 550;
const SWITCH_EASING = 'cubic-bezier(.42, 0, .58, 1)';
const SPARKS = 64;

class FrameSparks {
  private readonly context: CanvasRenderingContext2D | null;
  private readonly points = new Float32Array(SPARKS * 6);
  private frame = 0;
  private began = 0;
  private duration = 0;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.context = canvas.getContext('2d');
  }

  burst(rect: DOMRect, duration: number) {
    this.clear();
    const context = this.context;
    if (!context) return;
    const bounds = this.canvas.getBoundingClientRect();
    const ratio = Math.max(1, devicePixelRatio || 1);
    this.canvas.width = Math.round(bounds.width * ratio);
    this.canvas.height = Math.round(bounds.height * ratio);
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    for (let i = 0; i < SPARKS; i++) {
      const k = i * 6;
      const side = i % 4;
      const t = Math.random();
      const x = side === 0 ? rect.left : side === 2 ? rect.right : rect.left + rect.width * t;
      const y = side === 1 ? rect.top : side === 3 ? rect.bottom : rect.top + rect.height * t;
      const speed = .55 + Math.random() * 1.1;
      this.points[k] = x - bounds.left;
      this.points[k + 1] = y - bounds.top;
      this.points[k + 2] = (side === 0 ? -48 : side === 2 ? 48 : (t - .5) * 85) * speed;
      this.points[k + 3] = (side === 1 ? -40 : side === 3 ? 35 : (t - .5) * 68) * speed;
      this.points[k + 4] = .8 + Math.random() * 1.35;
      this.points[k + 5] = .53 + Math.random() * .47;
    }
    this.duration = duration;
    this.began = performance.now();
    this.frame = requestAnimationFrame(this.draw);
  }

  clear() {
    cancelAnimationFrame(this.frame);
    this.context?.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }

  private readonly draw = (now: number) => {
    const context = this.context!;
    const life = (now - this.began) / this.duration;
    context.clearRect(0, 0, this.canvas.width, this.canvas.height);
    if (life >= 1) return;
    const reach = 1 - (1 - life) ** 2;
    for (let i = 0; i < SPARKS; i++) {
      const k = i * 6;
      const visibility = Math.max(0, 1 - life / this.points[k + 5]);
      if (visibility === 0) continue;
      const x = this.points[k] + this.points[k + 2] * reach;
      const y = this.points[k + 1] + this.points[k + 3] * reach + life * life * 10;
      const radius = this.points[k + 4];
      context.globalAlpha = visibility ** 1.45 * .34;
      context.fillStyle = '#f1ac46';
      context.beginPath();
      context.arc(x, y, radius * 2.6, 0, Math.PI * 2);
      context.fill();
      context.globalAlpha = visibility ** 1.55;
      context.fillStyle = '#ffe8b3';
      context.fillRect(x - radius / 2, y - radius / 2, radius, radius);
    }
    context.globalAlpha = 1;
    this.frame = requestAnimationFrame(this.draw);
  };
}

export class PhotoViewer {
  private readonly frame: HTMLElement;
  private readonly tilt: HTMLElement;
  private readonly images: HTMLImageElement[];
  private readonly caption: HTMLElement;
  private readonly controls: HTMLElement;
  private readonly counter: HTMLElement;
  private readonly status: HTMLElement;
  private readonly sparks: FrameSparks;
  private readonly reduced = matchMedia('(prefers-reduced-motion: reduce)');
  private requested?: string;
  private current?: PhotoMemory;
  private assetRatio = 1.5;
  private front = 0;
  private size = 1;
  private generation = 0;
  private closing = false;
  private motion?: Animation;
  private air = 0;
  private imageMotion?: Animation;
  private focusReturn: HTMLElement | null = null;
  private drag?: { id: number; x: number; y: number };

  constructor(private readonly dialog: HTMLDialogElement, private readonly onClosed: () => void) {
    this.frame = dialog.querySelector<HTMLElement>('.memory-viewer__frame')!;
    this.tilt = dialog.querySelector<HTMLElement>('.memory-viewer__portrait')!;
    this.images = Array.from(dialog.querySelectorAll<HTMLImageElement>('.memory-viewer__image'));
    this.caption = dialog.querySelector<HTMLElement>('#photo-title')!;
    this.controls = dialog.querySelector<HTMLElement>('#photo-controls')!;
    this.counter = dialog.querySelector<HTMLElement>('#photo-count')!;
    this.status = dialog.querySelector<HTMLElement>('.memory-viewer__status')!;
    this.sparks = new FrameSparks(dialog.querySelector<HTMLCanvasElement>('.memory-viewer__sparks')!);
    this.dialog.style.setProperty('--memory-switch-duration', `${SWITCH_MS}ms`);
    this.dialog.style.setProperty('--memory-switch-easing', SWITCH_EASING);
    window.addEventListener('resize', this.layout);
    this.tilt.addEventListener('pointerdown', this.startTilt);
    this.tilt.addEventListener('pointermove', this.moveTilt);
    this.tilt.addEventListener('lostpointercapture', this.endTilt);
    this.tilt.addEventListener('pointerup', this.endTilt);
    this.tilt.addEventListener('pointercancel', this.endTilt);
  }

  get visible() { return this.dialog.open; }

  show(memory: PhotoMemory, index: number, count: number) {
    if (this.requested === memory.source) {
      this.counter.textContent = `${index + 1} / ${count}`;
      return;
    }
    const request = ++this.generation;
    this.requested = memory.source;
    this.closing = false;
    this.controls.inert = false;
    const openingOrigin = this.current ? undefined : memory.origin();
    if (!this.dialog.open) {
      this.focusReturn = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      this.dialog.showModal();
    }
    this.status.textContent = '';
    const source = new Image();
    source.src = memory.source;
    void source.decode().then(async () => {
      // Keep both image layers intact until the previous dissolve has finished.
      if (this.imageMotion) await this.imageMotion.finished.catch(() => {});
      if (this.motion?.playState === 'running') await this.motion.finished.catch(() => {});
      if (request !== this.generation) return;
      if (this.current?.source === memory.source) {
        this.counter.textContent = `${index + 1} / ${count}`;
        return;
      }
      const previous = this.images[this.front];
      const incoming = this.images[this.current ? 1 - this.front : this.front];
      incoming.src = source.src;
      incoming.alt = '';
      await incoming.decode();
      if (request !== this.generation) return;
      const opening = !this.current;
      this.current = memory;
      this.front = this.images.indexOf(incoming);
      this.assetRatio = source.naturalWidth / source.naturalHeight;
      this.size = 1;
      const dissolve = !opening && !this.reduced.matches;
      previous.style.opacity = dissolve ? '1' : '0';
      previous.style.zIndex = '0';
      incoming.style.opacity = '1';
      incoming.style.zIndex = '1';
      this.dialog.toggleAttribute('data-uploaded', memory.uploaded);
      this.caption.textContent = memory.uploaded ? '' : memory.name;
      this.counter.textContent = `${index + 1} / ${count}`;
      this.dialog.toggleAttribute('data-switching', dissolve);
      this.layout();
      this.dialog.dataset.ready = 'true';
      if (opening) this.reveal(openingOrigin);
      else if (dissolve) {
        const animation = incoming.animate([{ opacity: 0 }, { opacity: 1 }], { duration: SWITCH_MS, easing: SWITCH_EASING });
        this.imageMotion = animation;
        void animation.finished.then(() => {
          if (this.imageMotion !== animation) return;
          previous.style.opacity = '0';
          this.imageMotion = undefined;
          this.dialog.removeAttribute('data-switching');
        }).catch(() => {});
      }
    }).catch(() => {
      if (request === this.generation) {
        this.requested = undefined;
        this.status.textContent = '这张回忆照片无法加载。';
      }
    });
  }

  close() {
    if (!this.visible || this.closing) return;
    this.closing = true;
    const request = ++this.generation;
    const returning = this.current?.source === this.requested ? this.current : undefined;
    this.requested = undefined;
    this.controls.inert = true;
    window.clearTimeout(this.air);
    if (!this.current || this.reduced.matches) {
      this.reset();
      this.onClosed();
      return;
    }
    const pose = getComputedStyle(this.frame).transform;
    const opacity = getComputedStyle(this.frame).opacity;
    const origin = returning?.origin();
    this.sparks.burst(this.frame.getBoundingClientRect(), CLOSE_MS - 30);
    this.motion?.cancel();
    const destination = this.relative(origin);
    const settle = pose === 'none' ? 'scale(.96)' : `${pose} scale(.96)`;
    this.motion = this.frame.animate([
      { transform: pose, opacity },
      { transform: settle, opacity: Math.min(Number(opacity), .92), offset: .22 },
      { transform: this.pose(destination), opacity: 0 },
    ], { duration: CLOSE_MS, easing: 'cubic-bezier(.42,0,.32,1)', fill: 'both' });
    void this.motion.finished.then(() => {
      if (request !== this.generation) return;
      this.reset();
      this.onClosed();
    }).catch(() => {});
  }

  zoom(delta: number) {
    if (!this.current || this.closing) return;
    this.size = Math.min(1.20, Math.max(.73, this.size * Math.exp(-delta * .00155)));
    this.layout();
  }

  reset() {
    ++this.generation;
    window.clearTimeout(this.air);
    this.motion?.cancel();
    this.imageMotion?.cancel();
    this.imageMotion = undefined;
    this.sparks.clear();
    this.endTilt();
    this.requested = this.current = undefined;
    this.closing = false;
    this.dialog.removeAttribute('data-ready');
    this.dialog.removeAttribute('data-switching');
    this.images.forEach(image => {
      image.removeAttribute('src');
      image.style.opacity = '0';
    });
    if (this.dialog.open) this.dialog.close();
    this.focusReturn?.focus({ preventScroll: true });
    this.focusReturn = null;
  }

  dispose() {
    window.removeEventListener('resize', this.layout);
    this.tilt.removeEventListener('pointerdown', this.startTilt);
    this.tilt.removeEventListener('pointermove', this.moveTilt);
    this.tilt.removeEventListener('lostpointercapture', this.endTilt);
    this.tilt.removeEventListener('pointerup', this.endTilt);
    this.tilt.removeEventListener('pointercancel', this.endTilt);
    this.reset();
  }

  private readonly startTilt = (event: PointerEvent) => {
    if (this.reduced.matches || this.closing || !event.isPrimary || event.button !== 0) return;
    this.drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
    this.tilt.setPointerCapture(event.pointerId);
  };

  private readonly moveTilt = (event: PointerEvent) => {
    if (this.drag?.id !== event.pointerId) return;
    const clamp = (delta: number) => Math.min(8, Math.max(-8, delta * .062));
    this.tilt.style.setProperty('--photo-tilt-x', `${clamp(this.drag.y - event.clientY)}deg`);
    this.tilt.style.setProperty('--photo-tilt-y', `${clamp(event.clientX - this.drag.x)}deg`);
  };

  private readonly endTilt = () => {
    const id = this.drag?.id;
    this.drag = undefined;
    this.tilt.style.removeProperty('--photo-tilt-x');
    this.tilt.style.removeProperty('--photo-tilt-y');
    if (id !== undefined && this.tilt.hasPointerCapture(id)) this.tilt.releasePointerCapture(id);
  };

  private readonly layout = () => {
    if (!this.dialog.open || !this.current) return;
    const { width, height } = this.dialog.getBoundingClientRect();
    const inset = Math.min(23, Math.max(10, Math.round(width * .024)));
    const captionHeight = this.dialog.hasAttribute('data-uploaded') ? 0 : height < 470 ? 33 : 43;
    const edge = width < 440 ? 16 : 23;
    const maxWidth = Math.min(680, width - edge * 2);
    const reserved = width >= 741 && height >= 720 ? 284 : width < 600 && height >= 700 ? 236 : 146;
    const maxHeight = Math.min(height * .75, height - reserved);
    const scale = Math.min(1, this.size * .94);
    const photoWidth = Math.max(6, Math.min(maxWidth - inset * 2, (maxHeight - inset - captionHeight) * this.assetRatio) * scale);
    this.frame.style.setProperty('--memory-inset', `${inset}px`);
    this.frame.style.setProperty('--memory-caption', `${captionHeight}px`);
    this.frame.style.width = `${photoWidth + inset * 2}px`;
    const frameHeight = photoWidth / this.assetRatio + inset + captionHeight;
    this.frame.style.height = `${frameHeight}px`;
    this.dialog.style.setProperty('--memory-half-height', `${frameHeight / 2}px`);
  };

  private reveal(origin: PhotoOrigin | undefined) {
    if (this.reduced.matches) return;
    const towards = this.relative(origin);
    const start = this.pose(towards);
    const lift = Math.min(31, 10 + Math.abs(towards.x) * .04);
    this.motion = this.frame.animate([
      { transform: start, opacity: origin ? .70 : 0 },
      { transform: this.pose({ ...towards, scale: Math.min(1, towards.scale * 1.13) }), opacity: .95, offset: .15 },
      { transform: this.pose({ x: towards.x * .24, y: towards.y * .24 - lift, scale: .84, angle: towards.angle * .38 }), opacity: 1, offset: .69 },
      { transform: 'none', opacity: 1 },
    ], { duration: OPEN_MS, easing: 'cubic-bezier(.28,.49,.26,1)' });
    this.air = window.setTimeout(() => this.sparks.burst(this.frame.getBoundingClientRect(), 475), 385);
  }

  private relative(origin: PhotoOrigin | undefined) {
    const view = this.dialog.getBoundingClientRect();
    return origin ? {
      x: origin.x - view.left - view.width / 2,
      y: origin.y - view.top - view.height / 2,
      scale: Math.max(.075, Math.min(.88, origin.width / this.frame.offsetWidth, origin.height / this.frame.offsetHeight)),
      angle: origin.angle,
    } : { x: 0, y: 13, scale: .83, angle: 0 };
  }

  private pose(transform: { x: number; y: number; scale: number; angle: number }) {
    return `translate(${transform.x}px, ${transform.y}px) rotate(${transform.angle}rad) scale(${transform.scale})`;
  }
}
