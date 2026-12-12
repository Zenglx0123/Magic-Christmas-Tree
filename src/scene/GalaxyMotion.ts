import { MathUtils } from 'three';
import { ease } from './geometry';

export type GalaxyPhase = 'compact' | 'charge' | 'shockwave' | 'explosion' | 'idle';
export const SHOCKWAVE_PROGRESS = .16;
export const EXPLOSION_PROGRESS = .46;

export function galaxyPhase(progress: number): GalaxyPhase {
  if (progress <= .005) return 'compact';
  if (progress < SHOCKWAVE_PROGRESS) return 'charge';
  if (progress < EXPLOSION_PROGRESS) return 'shockwave';
  if (progress < .993) return 'explosion';
  return 'idle';
}

export class GalaxyMotion {
  value = 0;
  target = 0;
  private start = 0;
  private duration = 0;
  private cursor = 0;
  private direct = false;

  setTarget(target: number, direct = false, reduced = false, duration?: number) {
    target = MathUtils.clamp(target, 0, 1);
    if (target === this.target && direct === this.direct && duration === undefined) return;
    this.start = this.value;
    this.target = target;
    this.direct = direct;
    this.cursor = 0;
    this.duration = reduced ? .32 : duration ?? Math.max(.22, Math.abs(target - this.value) * (target > this.value ? 1.42 : 1.48));
  }

  update(delta: number) {
    if (this.value === this.target) return this.value;
    if (this.direct) {
      const difference = this.target - this.value;
      const increment = ease(0, difference, 9, delta);
      const limit = delta * (difference > 0 ? 1.35 : 1.8);
      this.value += MathUtils.clamp(increment, -limit, limit);
    } else {
      this.cursor = Math.min(this.duration, this.cursor + delta);
      // Ease the first and last frames while preserving the timed visual stages in between.
      const fraction = this.cursor / this.duration;
      const edge = .07;
      const ramp = fraction < edge ? fraction ** 2 / (2 * edge)
        : fraction > 1 - edge ? 1 - edge - (1 - fraction) ** 2 / (2 * edge)
        : fraction - edge / 2;
      this.value = MathUtils.lerp(this.start, this.target, ramp / (1 - edge));
    }
    if (Math.abs(this.target - this.value) < .002) this.value = this.target;
    return this.value;
  }
}
