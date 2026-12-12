import type { GestureFrame } from './GestureRecognizer';

type ExitPose = 'open' | 'fist';
type GreetingAction = 'v' | ExitPose;

const EXIT_HOLD_MS = 600;
const RELEASE_MS = 150;
const V_RELEASE_MS = 220;
const TRACKING_GRACE_MS = 1800;

export class GreetingGestures {
  private vHeld = false;
  private vReleasedAt = -Infinity;
  private lastHandAt: number | undefined;
  private exitHold?: { pose: ExitPose; since: number; last: number; frames: number };
  private blockedPose?: ExitPose;
  private blockedReleasedAt = -Infinity;
  private currentPose?: ExitPose;

  begin(now: number, fromHand: boolean) {
    this.lastHandAt = fromHand ? now : undefined;
    this.exitHold = undefined;
  }

  beginExit() {
    this.blockedPose = this.currentPose;
    this.blockedReleasedAt = -Infinity;
    this.exitHold = undefined;
    this.lastHandAt = undefined;
  }

  resetTracking(now: number) {
    this.vHeld = false;
    this.vReleasedAt = -Infinity;
    this.currentPose = undefined;
    this.blockedPose = undefined;
    this.exitHold = undefined;
    if (this.lastHandAt !== undefined) this.lastHandAt = now;
  }

  resumeTracking(now: number) {
    this.exitHold = undefined;
    if (this.lastHandAt !== undefined) this.lastHandAt = now;
  }

  lost(now: number) {
    return this.lastHandAt !== undefined && now - this.lastHandAt >= TRACKING_GRACE_MS;
  }

  get blocksExpansion() { return this.blockedPose !== undefined; }

  observe(frame: GestureFrame, now: number, greeting: boolean): GreetingAction | undefined {
    const { gesture, hands, expansion } = frame;
    if (hands > 0 && greeting) this.lastHandAt = now;
    const pose = hands > 0 && (gesture === 'fist' || gesture === 'open' && (expansion ?? 0) >= .62) ? gesture : undefined;
    this.currentPose = hands > 0 && (gesture === 'fist' || gesture === 'open') ? gesture : undefined;
    if (this.blockedPose) {
      if (this.currentPose === this.blockedPose) this.blockedReleasedAt = -Infinity;
      else {
        if (this.blockedReleasedAt === -Infinity) this.blockedReleasedAt = now;
        if (now - this.blockedReleasedAt >= RELEASE_MS) this.blockedPose = undefined;
      }
    }
    if (gesture === 'peace') {
      this.exitHold = undefined;
      const released = now - this.vReleasedAt;
      if (hands > 0 && (!this.vHeld || this.vReleasedAt !== -Infinity && released >= V_RELEASE_MS)) {
        this.vHeld = true;
        this.vReleasedAt = -Infinity;
        return 'v';
      }
      this.vReleasedAt = -Infinity;
      return;
    }
    if (this.vHeld) {
      if (this.vReleasedAt === -Infinity) this.vReleasedAt = now;
      if (now - this.vReleasedAt >= V_RELEASE_MS) this.vHeld = false;
    }
    if (!greeting || !pose) {
      this.exitHold = undefined;
      return;
    }
    const hold = this.exitHold;
    if (!hold || hold.pose !== pose || now - hold.last > 210) {
      this.exitHold = { pose, since: now, last: now, frames: 1 };
      return;
    }
    hold.last = now;
    if (++hold.frames >= 3 && now - hold.since >= EXIT_HOLD_MS) return pose;
  }
}
