import { MathUtils } from 'three';
import { EXPLOSION_PROGRESS, SHOCKWAVE_PROGRESS } from './GalaxyMotion';

export interface TreeLight {
  foliage: number;
  ornaments: number;
  star: number;
  ribbons: number;
  particles: number;
  pulse: number;
  activationAge: number;
}

export class ExpansionVisualController implements TreeLight {
  foliage = 0;
  ornaments = 0;
  star = 0;
  ribbons = 0;
  particles = 0;
  pulse = 0;
  orbit = 0;
  ambient = 0;
  bloom = 0.20;
  floor = 0;
  atmosphere = 0;
  activationAge = Infinity;
  shockAge = -1;
  burstAge = Infinity;
  startPulse = false;
  startBurst = false;
  cameraKick = 0;

  private beganAt = -Infinity;
  private shockAt = -Infinity;
  private burstAt = -Infinity;
  private armed = true;
  private pendingShockwave = false;
  private pendingBurst = false;

  update(progress: number, time: number, reduced: boolean) {
    this.startPulse = false;
    this.startBurst = false;
    if (progress < .018) {
      this.armed = true;
      this.pendingShockwave = false;
      this.pendingBurst = false;
      this.shockAt = -Infinity;
    } else if (this.armed && progress >= .032) {
      this.armed = false;
      this.pendingShockwave = true;
      this.pendingBurst = true;
      this.beganAt = time;
      this.startPulse = true;
    }

    if (this.pendingShockwave && progress >= SHOCKWAVE_PROGRESS) {
      this.pendingShockwave = false;
      if (!reduced) this.shockAt = time;
    }
    if (this.pendingBurst && progress >= EXPLOSION_PROGRESS) {
      this.pendingBurst = false;
      if (!reduced) {
        this.burstAt = time;
        this.startBurst = true;
      }
    }
    this.activationAge = time - this.beganAt;
    this.shockAge = this.shockAt === -Infinity ? -1 : time - this.shockAt;
    this.burstAge = time - this.burstAt;
    this.pulse = this.activationAge < .60
      ? MathUtils.smoothstep(this.activationAge, 0, .058) * (1 - MathUtils.smoothstep(this.activationAge, .14, .60))
      : 0;
    if (reduced) this.pulse *= .34;

    const rise = MathUtils.smoothstep(progress, .02, .94);
    const opening = MathUtils.smoothstep(progress, .14, .72);
    const flare = (1 - MathUtils.smoothstep(this.burstAge, .045, .79)) * MathUtils.smoothstep(this.burstAge, 0, .12);
    this.foliage = Math.min(1, rise * .83 + this.pulse * .37 + flare * .13);
    this.ornaments = Math.min(1, rise * .79 + this.pulse * .25 + flare * .20);
    this.star = Math.min(1, rise * .74 + this.pulse * .53 + flare * .19);
    this.ribbons = Math.min(1, opening * .81 + this.pulse * .20 + flare * .19);
    this.particles = Math.min(1, rise * .79 + this.pulse * .27 + flare * .48);
    this.orbit = Math.min(1, opening * .66 + rise * .21 + flare * .21);
    this.ambient = rise * .38 + this.pulse * .08 + flare * .08;
    this.bloom = .14 + rise * .37 + this.pulse * .24 + flare * .17;
    this.floor = Math.min(1, rise * .59 + this.pulse * .40 + flare * .23);
    this.atmosphere = Math.min(1, rise * .70 + this.pulse * .20 + flare * .12);
    this.cameraKick = reduced ? 0 : this.pulse * .115;
  }
}
