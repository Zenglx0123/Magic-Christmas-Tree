import { MathUtils } from 'three';
import { greetingThemes, type GreetingLocale } from './GreetingThemes';

const INTRO_SECONDS = 1.92;
const SWITCH_SECONDS = .70;
export const GREETING_EXIT_SECONDS = .84;

export class ChristmasGreeting {
  active = false;
  amount = 0;
  theme = 0;
  locale: GreetingLocale = 'en';
  reveal = 0;
  mist = 0;
  switchProgress = -1;
  private queuedTheme = 0;
  private queuedLocale: GreetingLocale = 'en';
  private readonly message: HTMLElement;

  constructor(private readonly stage: HTMLElement, private readonly fallback = false) {
    this.message = stage.querySelector<HTMLElement>('#christmas-greeting')!;
    this.message.style.removeProperty('--greeting-opacity');
    if (fallback) stage.dataset.greetingFallback = '';
    this.setCopy();
  }

  setTheme(theme: number, locale: GreetingLocale) {
    if (theme === this.queuedTheme && locale === this.queuedLocale) return;
    this.queuedTheme = theme;
    this.queuedLocale = locale;
    if (this.active && this.amount >= .40 && this.switchProgress < 0) this.switchProgress = 0;
    if (this.active && this.amount >= .40) return;
    this.switchProgress = -1;
    this.setCopy();
  }

  update(dt: number, reduced: boolean) {
    const target = Number(this.active);
    if (this.amount !== target) {
      const step = reduced ? 1 : dt / (this.active ? INTRO_SECONDS : GREETING_EXIT_SECONDS);
      this.amount = MathUtils.clamp(this.amount + (this.active ? step : -step), 0, 1);
    }
    if (this.active && this.switchProgress >= 0) {
      const previous = this.switchProgress;
      this.switchProgress = reduced ? 1 : Math.min(1, previous + dt / SWITCH_SECONDS);
      if (previous < .42 && this.switchProgress >= .42) this.setCopy();
      if (this.switchProgress === 1) {
        this.switchProgress = this.theme === this.queuedTheme && this.locale === this.queuedLocale ? -1 : 0;
      }
    }
    const previousLight = this.mist;
    this.mist = MathUtils.smoothstep(this.amount, .08, .89);
    if (this.mist !== previousLight) this.stage.style.setProperty('--greeting-light', this.mist.toFixed(4));
    this.reveal = MathUtils.smoothstep(this.amount, .44, .92);
    if (this.switchProgress >= 0) {
      const p = this.switchProgress;
      this.reveal *= 1 - MathUtils.smoothstep(p, .02, .42) + MathUtils.smoothstep(p, .42, .97);
    }
    if (!this.active && this.amount === 0 && this.switchProgress >= 0) {
      this.switchProgress = -1;
      this.setCopy();
    }
    if (this.fallback) this.message.style.setProperty('--greeting-opacity', String(this.reveal));
    return this.amount;
  }

  private setCopy() {
    this.theme = this.queuedTheme;
    this.locale = this.queuedLocale;
    const copy = greetingThemes[this.theme][this.locale];
    const lines = this.message.querySelectorAll<HTMLElement>('[data-wish-line]');
    lines.forEach((line, index) => { line.textContent = copy.lines[index]; });
    this.message.querySelector<HTMLElement>('[data-wish-subtitle]')!.textContent = copy.subtitle;
    this.message.lang = this.locale === 'zh' ? 'zh-Hans' : 'en';
  }
}
