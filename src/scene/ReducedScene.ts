import { MathUtils } from 'three';
import { ease, randomGenerator, TAU, treeRadius } from './geometry';
import { ChristmasGreeting, GREETING_EXIT_SECONDS } from './ChristmasGreeting';
import type { GreetingLocale } from './GreetingThemes';
import { GalaxyMotion, galaxyPhase } from './GalaxyMotion';
import type { GalaxyPhase } from './GalaxyMotion';

export class ReducedScene {
  private readonly canvas = document.createElement('canvas');
  private readonly context = this.canvas.getContext('2d');
  private readonly foliage: Float32Array;
  private readonly snow: Float32Array;
  private readonly resolution: ResizeObserver;
  private readonly motion = matchMedia('(prefers-reduced-motion: reduce)');
  private readonly greeting: ChristmasGreeting;
  private frame = 0;
  private time = 0;
  private last = 0;
  private zoom = 1;
  private desiredZoom = 1;
  private spread = 0;
  private readonly expansion = new GalaxyMotion();
  private intro = 1;
  private desiredIntro = 1;
  private greetingSession = false;
  private gatheringOnExit = false;

  constructor(private readonly stage: HTMLElement, original: HTMLCanvasElement,
    private readonly onExpansion: (progress: number, phase: GalaxyPhase) => void, private readonly onGreetingRestored: () => void) {
    this.canvas.className = original.className;
    this.greeting = new ChristmasGreeting(stage, true);
    this.canvas.setAttribute('aria-label', 'Christmas tree in reduced graphics mode');
    original.hidden = true;
    original.after(this.canvas);
    const random = randomGenerator(1942);
    this.foliage = new Float32Array(3_800 * 5);
    this.snow = new Float32Array(130 * 3);
    for (let i = 0; i < this.foliage.length; i += 5) {
      const y = Math.pow(random(), 1.4) * 5.91;
      const theta = random() * TAU;
      const r = treeRadius(y) * Math.sqrt(random());
      this.foliage.set([Math.cos(theta) * r, y, Math.sin(theta) * r, random(), random()], i);
    }
    for (let i = 0; i < this.snow.length; i++) this.snow[i] = random();
    this.resolution = new ResizeObserver(this.resize);
    this.resolution.observe(stage);
    this.resize();
    this.frame = requestAnimationFrame(this.render);
  }

  setIntro(value: boolean) { this.desiredIntro = Number(value); }

  setGreeting(active: boolean, compact = false) {
    this.greeting.active = active;
    if (active) this.greetingSession = true;
    else if (compact) {
      this.gatheringOnExit = true;
      this.expansion.setTarget(0, false, this.motion.matches, GREETING_EXIT_SECONDS);
    }
  }

  setGreetingTheme(theme: number, locale: GreetingLocale) { this.greeting.setTheme(theme, locale); }

  setSpread(value: boolean) { this.setExpansion(Number(value)); }

  setExpansion(value: number, direct = false) {
    this.expansion.setTarget(value, direct, this.motion.matches);
  }

  changeZoom(ratio: number) {
    this.desiredZoom = Math.max(.68, Math.min(1.58, this.desiredZoom * ratio));
  }

  reset() {
    this.desiredZoom = 1;
    this.setSpread(false);
  }

  dispose() {
    cancelAnimationFrame(this.frame);
    this.resolution.disconnect();
    this.canvas.remove();
  }

  private readonly resize = () => {
    this.canvas.width = Math.max(1, this.stage.clientWidth);
    this.canvas.height = Math.max(1, this.stage.clientHeight);
  };

  private readonly render = (now: number) => {
    this.frame = requestAnimationFrame(this.render);
    if (!this.context || document.hidden) {
      this.last = 0;
      return;
    }
    if (this.last && now - this.last < 30) return;
    const dt = this.last ? Math.min(.05, (now - this.last) / 1000) : .033;
    this.last = now;
    this.time += dt * (this.motion.matches ? .35 : 1);
    this.intro = ease(this.intro, this.desiredIntro, 4.8, dt);
    if (!this.greetingSession) this.zoom = ease(this.zoom, this.desiredZoom, 5.2, dt);
    const previous = this.spread;
    if (!this.greetingSession || this.gatheringOnExit) this.spread = this.expansion.update(dt);
    if (this.spread !== previous) this.onExpansion(this.spread, galaxyPhase(this.spread));
    const { width, height } = this.canvas;
    const context = this.context;
    // 竖屏（手机/平板竖放）欢迎页居中摆放树体，不向右让位；平板竖屏欢迎时适当缩小树体给文案留白。
    const portrait = width / height < .92;
    const xCenter = width * (.5 + (!portrait && width > 740 ? .17 * this.intro : 0));
    const bottom = height * (.889 + (portrait ? .06 * this.intro : (width <= 740 ? .065 * this.intro : 0)));
    const welcomeScale = portrait ? 1 - this.intro * (width > 740 ? .22 : .20) : 1;
    const scale = Math.min(width * .16, height * .119) * this.zoom / (1 + this.spread * .13) * welcomeScale;
    context.clearRect(0, 0, width, height);
    this.drawSnow(context, width, height);
    const greeting = this.greeting.update(dt, this.motion.matches);
    if (this.greetingSession && !this.greeting.active && greeting === 0 && (!this.gatheringOnExit || this.spread === 0)) {
      this.greetingSession = this.gatheringOnExit = false;
      this.onGreetingRestored();
    }
    const ribbonOpacity = 1 - MathUtils.smoothstep(greeting, .12, .87) * .42;
    const angle = Math.sin(this.time * .22) * .3;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    for (let i = 0; i < this.foliage.length; i += 5) {
      const x = this.foliage[i];
      const y = this.foliage[i + 1];
      const z = this.foliage[i + 2];
      const phase = this.foliage[i + 3];
      const tint = this.foliage[i + 4];
      const depth = z * cos - x * sin;
      const horizontal = (x * cos + z * sin) * (1 + this.spread * .77);
      const px = xCenter + horizontal * scale / (1 - depth * .061);
      const py = bottom - (y + depth * .075 + this.spread * phase * .47) * scale;
      const gleam = .57 + .43 * Math.sin(phase * 48 + this.time * 1.4);
      const alpha = (.31 + Math.max(0, depth) * .12 + gleam * .34) * ribbonOpacity;
      context.fillStyle = tint > .89 ? `rgba(255,217,149,${alpha})` : `rgba(81,172,119,${alpha})`;
      const size = tint > .89 ? 2.25 + gleam * 1.2 : 1.4 + phase * 1.4;
      context.fillRect(px, py, size, size);
    }
    if (!ribbonOpacity) return;
    context.globalAlpha = ribbonOpacity;
    context.lineWidth = 1;
    context.strokeStyle = 'rgba(246,205,126,.7)';
    context.beginPath();
    for (let i = 0; i <= 500; i++) {
      const ratio = i / 500;
      const a = ratio * 4.2 * TAU + this.time * .2;
      const y = ratio * 5.83;
      const r = treeRadius(y) * (1.03 + this.spread * .59);
      const px = xCenter + r * Math.cos(a) * scale;
      const py = bottom - (y + r * Math.sin(a) * .09) * scale;
      if (i === 0) context.moveTo(px, py);
      else context.lineTo(px, py);
    }
    context.stroke();
    const starY = bottom - scale * 6.17;
    const starSize = scale * .28;
    const glow = context.createRadialGradient(xCenter, starY, 0, xCenter, starY, starSize * 2.7);
    glow.addColorStop(0, '#ffdb8e88');
    glow.addColorStop(1, '#ffdb8e00');
    context.fillStyle = glow;
    context.fillRect(xCenter - starSize * 3, starY - starSize * 3, starSize * 6, starSize * 6);
    context.fillStyle = '#ffe7ac';
    context.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -.25 * TAU + i * TAU / 10;
      const r = starSize * (i % 2 ? .42 : 1);
      context.lineTo(xCenter + Math.cos(a) * r, starY + Math.sin(a) * r);
    }
    context.closePath();
    context.fill();
    context.globalAlpha = 1;
  };

  private drawSnow(context: CanvasRenderingContext2D, width: number, height: number) {
    for (let i = 0; i < this.snow.length; i += 3) {
      const depth = this.snow[i + 2];
      const x = this.snow[i] * width + Math.sin(this.time * .24 + i) * 8;
      const y = (this.snow[i + 1] + this.time * (.023 + .026 * depth)) % 1 * height;
      context.fillStyle = `rgba(209,231,216,${.1 + depth * .45})`;
      context.fillRect(x, y, depth * 2 + 1, depth * 2 + 1);
    }
  }
}
