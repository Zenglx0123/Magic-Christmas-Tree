import { MathUtils } from 'three';
import { ease, TAU } from './geometry';

const MAX_PITCH = MathUtils.degToRad(12);

export class RotationController {
  yaw = 0;
  pitch = 0;
  turboSignal = 0;

  private yawSpeed = 0;
  private pitchSpeed = 0;
  private dragging = false;
  private returning = false;
  private turbo = false;

  drag(horizontal: number, vertical: number, seconds: number) {
    this.dragging = true;
    this.returning = false;
    const dx = MathUtils.clamp(horizontal, -.22, .22) * 3.85;
    const dy = -MathUtils.clamp(vertical, -.24, .24) * 1.48;
    this.step(dx, dy);
    const safeSeconds = MathUtils.clamp(seconds, .011, .095);
    this.yawSpeed = MathUtils.clamp(dx / safeSeconds, -2.15, 2.15);
    this.pitchSpeed = MathUtils.clamp(dy / safeSeconds, -.72, .72);
  }

  endDrag() {
    this.dragging = false;
  }

  setTurbo(active: boolean) {
    this.turbo = active;
    if (active) this.returning = false;
  }

  reset() {
    this.returning = true;
    this.dragging = false;
    this.turbo = false;
    this.yawSpeed = this.pitchSpeed = 0;
  }

  update(dt: number) {
    const spinning = this.turbo && !this.dragging;
    this.turboSignal = ease(this.turboSignal, spinning ? 1 : 0, 5.1, dt);
    if (this.returning) {
      this.yaw = ease(this.yaw, 0, 8, dt);
      this.pitch = ease(this.pitch, 0, 8, dt);
      if (Math.abs(this.yaw) + Math.abs(this.pitch) < .001) {
        this.yaw = this.pitch = 0;
        this.returning = false;
      }
      return;
    }
    this.yawSpeed = ease(this.yawSpeed, spinning ? 2.45 : 0, spinning ? 7.1 : 5.5, dt);
    this.pitchSpeed = ease(this.pitchSpeed, 0, 6.2, dt);
    if (!this.dragging) this.step(this.yawSpeed * dt, this.pitchSpeed * dt);
  }

  private step(yaw: number, pitch: number) {
    this.yaw = MathUtils.euclideanModulo(this.yaw + yaw + Math.PI, TAU) - Math.PI;
    this.pitch = MathUtils.clamp(this.pitch + pitch, -MAX_PITCH, MAX_PITCH);
  }
}
