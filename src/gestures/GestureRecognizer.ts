export interface Point {
  x: number;
  y: number;
}

interface Landmark extends Point {
  z: number;
}

export interface HandObservation {
  landmarks: readonly Landmark[];
  worldLandmarks?: readonly Landmark[];
  handedness?: string;
}

export type Gesture = 'open' | 'fist' | 'pinch' | 'point' | 'peace' | 'turbo' | 'zoom' | 'swipe-left' | 'swipe-right' | 'none';
export type GestureAction = 'expand' | 'collapse' | 'pinch' | 'next' | 'previous';

export interface GestureFrame {
  gesture: Gesture;
  action?: GestureAction;
  cursor?: Point;
  /** Absolute galaxy target from a stable single-hand pose, from 0 to 1. */
  expansion?: number;
  /** Multiplicative change since the last emitted zoom update. */
  zoom?: number;
  /** Filtered viewport fractions per second while rotating, positive right and up. */
  rotation?: Point;
  hands: number;
}

type Pose = 'open' | 'fist' | 'point' | 'none';

interface HandTrack {
  center: Point;
  handedness?: string;
  lastSeen: number;
  pinchDistance: number;
  pinchSince?: number;
  pinching: boolean;
}

interface AnalyzedHand {
  track: HandTrack;
  cursor: Point;
  pinchPoint: Point;
  pose: Pose;
  openness: number;
  peaceConfidence: number;
  dorsalConfidence: number;
  speed: number;
}

interface MotionSample extends Point {
  time: number;
}

interface HeldPose {
  hand: HandTrack;
  startedAt: number;
  confirmedFrames: number;
  lastReliableAt: number;
  active: boolean;
}

interface PeaceTrack extends HeldPose {
  sample?: MotionSample;
  velocity: Point;
}

const PALM_INDICES = [0, 5, 9, 13, 17];
const FINGER_INDICES = [5, 9, 13, 17];
const POSE_DWELL = 125;
const PINCH_DWELL = 38;
const PINCH_COOLDOWN = 420;
const SWIPE_COOLDOWN = 720;
const TRACK_RETENTION = 255;
const SWIPE_WINDOW = 260;
const SWIPE_SETTLE = 160;
const PEACE_ENTER_CONFIDENCE = 0.76;
const PEACE_HOLD_CONFIDENCE = 0.55;
const PEACE_ENTER_MS = 92;
const PEACE_RELEASE_MS = 90;
const PEACE_REENTRY_MS = 145;
const PEACE_SWIPE_PAUSE_MS = 210;
const TURBO_ENTER_CONFIDENCE = 0.68;
const TURBO_HOLD_CONFIDENCE = 0.38;
const TURBO_ENTER_MS = 150;
const TURBO_RELEASE_MS = 90;
const TURBO_ENTER_SPEED = 0.48;
const ROTATION_DEADZONE = 0.055;

const distance = (a: Landmark, b: Landmark) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const mix = (a: number, b: number, amount: number) => a + (b - a) * amount;
const ramp = (value: number, start: number, end: number) => clamp((value - start) / (end - start), 0, 1);

function palmCenter(landmarks: readonly Landmark[]): Point {
  let x = 0;
  let y = 0;
  for (const index of PALM_INDICES) {
    x += landmarks[index].x;
    y += landmarks[index].y;
  }
  return { x: x / PALM_INDICES.length, y: y / PALM_INDICES.length };
}

function straightness(a: Landmark, b: Landmark, c: Landmark): number {
  const bx = b.x - a.x;
  const by = b.y - a.y;
  const bz = b.z - a.z;
  const cx = c.x - b.x;
  const cy = c.y - b.y;
  const cz = c.z - b.z;
  return (bx * cx + by * cy + bz * cz) / Math.max(1e-8, distance(a, b) * distance(b, c));
}

function dorsalFacing(hand: readonly Landmark[], aspect: number, handedness: string | undefined) {
  const side = handedness === 'Right' ? 1 : handedness === 'Left' ? -1 : 0;
  if (!side) return 0;
  const wrist = hand[0];
  const index = hand[5];
  const pinky = hand[17];
  const ax = (index.x - wrist.x) * aspect;
  const ay = index.y - wrist.y;
  const az = (index.z - wrist.z) * aspect;
  const bx = (pinky.x - wrist.x) * aspect;
  const by = pinky.y - wrist.y;
  const bz = (pinky.z - wrist.z) * aspect;
  const nx = ay * bz - az * by;
  const ny = az * bx - ax * bz;
  const nz = ax * by - ay * bx;
  // The signed palm normal distinguishes the back from the palm for each anatomical hand.
  // Coordinates here come from the unmirrored camera, regardless of the preview's mirror setting.
  return nz * side / Math.max(1e-7, Math.hypot(nx, ny, nz));
}

function inspectPose(
  image: readonly Landmark[],
  world: readonly Landmark[] | undefined,
  aspect: number,
  palmWasOpen: boolean,
  handedness?: string,
) {
  const hand = world?.length === 21 ? world : image.map(({ x, y, z }) => ({ x: x * aspect, y, z: z * aspect }));
  // Projective landmarks preserve observed contact better when the world model estimates occluded digits.
  const imageDistance = (a: Landmark, b: Landmark) => Math.hypot((a.x - b.x) * aspect, a.y - b.y, (a.z - b.z) * aspect * 0.64);
  const imagePalmSize = Math.max(imageDistance(image[0], image[9]), imageDistance(image[5], image[17]) * 1.08, 1e-4);
  const pinchDistance = imageDistance(image[4], image[8]) / imagePalmSize;
  const wrist = hand[0];
  const palmSize = Math.max(distance(wrist, hand[9]), distance(hand[5], hand[17]) * 1.08, 1e-4);
  const fingerState = FINGER_INDICES.map((base) => {
    const root = hand[base];
    const pip = hand[base + 1];
    const dip = hand[base + 2];
    const tip = hand[base + 3];
    const bend = straightness(root, pip, dip);
    const distalBend = straightness(pip, dip, tip);
    const rootDistance = distance(wrist, root);
    const tipDistance = distance(wrist, tip);
    const reach = tipDistance / Math.max(rootDistance, 1e-4);
    const extended = bend > 0.52 && distalBend > 0.48 && reach > 1.3;
    const curled = (bend < 0.34 && reach < 1.47) || reach < 1.05;
    // Normalize outward reach by each finger's own bone lengths.
    const fingerLength = distance(root, pip) + distance(pip, dip) + distance(dip, tip);
    const extension = (tipDistance - rootDistance) / Math.max(fingerLength, 1e-4);
    const openness = (
      0.64 * clamp((extension - 0.05) / 0.87, 0, 1)
      + 0.27 * clamp((bend + 0.02) / 0.98, 0, 1)
      + 0.09 * clamp((distalBend - 0.15) / 0.82, 0, 1)
    );
    return { extended, curled, openness, bend, distalBend, extension };
  });
  const thumbReach = distance(hand[4], hand[5]) / palmSize;
  const thumbBend = straightness(hand[2], hand[3], hand[4]);
  const thumbFolded = distance(hand[4], hand[9]) / palmSize < 0.71;
  const curled = fingerState.filter((finger) => finger.curled).length;
  const fist = curled === 4 && thumbFolded;
  const point = fingerState[0].extended && fingerState.slice(1).every((finger) => finger.curled);
  const threshold = palmWasOpen ? 0.13 : 0.18;
  const activeFingers = fingerState.filter((finger) => finger.openness > threshold).length;
  const average = fingerState.reduce((total, finger) => total + finger.openness, 0) / fingerState.length;
  const thumbOpenness = 0.75 * clamp((thumbReach - 0.28) / 0.32, 0, 1) + 0.25 * clamp((thumbBend + 0.1) / 0.88, 0, 1);
  const openness = clamp((0.9 * average + 0.1 * thumbOpenness - 0.13) / 0.765, 0, 1);
  // Three fingers must open together so a pointing finger or a V sign cannot drive the galaxy.
  const open = activeFingers >= 3 && thumbReach > (palmWasOpen ? 0.29 : 0.34)
    && pinchDistance > 0.39 && openness >= (palmWasOpen ? 0.055 : 0.12);
  // In a fist the thumb rests beside the index knuckle, so a small tip distance alone is ambiguous.
  const pinchShape = !fist || (pinchDistance < 0.14 && pinchDistance * imagePalmSize < imageDistance(image[4], image[7]) * 0.85);

  const palmAxis = hand[9];
  const palmLength = Math.max(distance(wrist, palmAxis), 1e-4);
  const alongPalm = (tip: Landmark, base: Landmark) => (
    (tip.x - base.x) * (palmAxis.x - wrist.x)
    + (tip.y - base.y) * (palmAxis.y - wrist.y)
    + (tip.z - base.z) * (palmAxis.z - wrist.z)
  ) / (palmLength * palmSize);
  const [index, middle, ring, pinky] = fingerState;
  const extendedScore = (finger: typeof index) => Math.min(
    ramp(finger.bend, 0.43, 0.80),
    ramp(finger.distalBend, 0.36, 0.68),
    ramp(finger.extension, 0.30, 0.64),
  );
  const curlScore = (finger: typeof ring, base: number) => Math.min(
    ramp(finger.openness, 0.44, 0.15),
    ramp(alongPalm(hand[base + 3], hand[base + 1]), 0.27, 0.025),
    Math.max(ramp(finger.bend, 0.66, 0.23), ramp(finger.extension, 0.42, 0.08)),
  );
  const tipGap = distance(hand[8], hand[12]);
  const jointGap = Math.max(distance(hand[5], hand[9]), 1e-4);
  const thumbMiddle = distance(hand[4], hand[9]) / palmSize;
  const thumbNeutral = Math.max(
    ramp(thumbMiddle, 0.88, 0.59),
    Math.min(ramp(alongPalm(hand[4], wrist), 1.44, 1.13), ramp(thumbReach, 1.27, 0.83)),
  );
  // A V combines extended index and middle bones, curled outer fingers and visible separation.
  const peaceConfidence = Math.min(
    extendedScore(index), extendedScore(middle), curlScore(ring, 13), curlScore(pinky, 17),
    ramp(alongPalm(hand[8], hand[5]), 0.21, 0.50),
    ramp(alongPalm(hand[12], hand[9]), 0.22, 0.50),
    ramp(tipGap / palmSize, 0.16, 0.27), ramp(tipGap / jointGap, 1.01, 1.25),
    ramp(pinchDistance, 0.31, 0.47), thumbNeutral,
  );
  const dorsalConfidence = Math.min(
    ramp(dorsalFacing(image, aspect, handedness), 0.25, 0.78),
    ...fingerState.map((finger) => ramp(finger.openness, 0.35, 0.73)),
    ramp(pinchDistance, 0.38, 0.59),
  );
  const pose: Pose = fist ? 'fist' : point ? 'point' : open ? 'open' : 'none';
  return { pose, pinchDistance, pinchShape, openness, peaceConfidence: Number.isFinite(peaceConfidence) ? peaceConfidence : 0, dorsalConfidence };
}

export class GestureRecognizer {
  private tracks: HandTrack[] = [];
  private motion: MotionSample[] = [];
  private motionTrack?: HandTrack;
  private candidate: Pose = 'none';
  private candidateSince = 0;
  private stablePose: Pose = 'none';
  private poseTrack?: HandTrack;
  private palmOpenness?: number;
  private cursor?: Point;
  private cursorTrack?: HandTrack;
  private zoomDistance?: number;
  private zoomReference?: number;
  private peace?: PeaceTrack;
  private turbo?: HeldPose;
  private peaceResumeAt = -Infinity;
  private swipeResumeAt = -Infinity;
  private pinching = false;
  private lastPinch = -Infinity;
  private lastSwipe = -Infinity;
  private lastSeen = -Infinity;
  private lastFrame = -Infinity;

  reset(): void {
    this.tracks = [];
    this.clearMotion();
    this.clearZoom();
    this.cursor = undefined;
    this.cursorTrack = undefined;
    this.clearPose();
    this.palmOpenness = undefined;
    this.pinching = false;
    this.peace = undefined;
    this.turbo = undefined;
    this.peaceResumeAt = this.swipeResumeAt = -Infinity;
    this.lastPinch = this.lastSwipe = this.lastSeen = this.lastFrame = -Infinity;
  }

  update(hands: readonly HandObservation[], time: number, aspect: number, mirrored: boolean, allowTurbo = true): GestureFrame {
    if (time - this.lastFrame > 410) this.reset();
    const delta = clamp(time - this.lastFrame, 16, 90);
    this.lastFrame = time;
    const detected = this.analyzeHands(hands, time, Math.max(aspect, 0.1), delta);
    const handCount = detected.length;
    if (!allowTurbo) this.turbo = undefined;
    if (!handCount) {
      this.clearMotion();
      this.clearZoom();
      const peace = this.updatePeace(detected, time, mirrored, delta);
      if (peace) return peace;
      const turbo = this.updateTurbo(undefined, time);
      if (turbo) return turbo;
      this.cursor = this.cursorTrack = undefined;
      if (time - this.lastSeen > 170) this.pinching = false;
      if (time - this.lastSeen > TRACK_RETENTION) this.clearPose();
      return { gesture: 'none', hands: 0 };
    }
    this.lastSeen = time;

    const pinched = detected.find((hand) => hand.track.pinching);
    if (pinched) {
      this.leavePeace(time);
      this.turbo = undefined;
      this.clearMotion();
      this.clearZoom();
      this.clearPose();
      const trigger = !this.pinching && time - this.lastPinch >= PINCH_COOLDOWN;
      this.pinching = true;
      if (trigger) {
        this.lastPinch = time;
        // The extraction edge uses the current midpoint, even if a pointing cursor preceded it.
        this.cursorTrack = undefined;
      }
      return {
        gesture: 'pinch',
        action: trigger ? 'pinch' : undefined,
        cursor: this.smoothCursor(pinched.pinchPoint, pinched.track, mirrored, delta, true),
        hands: handCount,
      };
    }
    this.pinching = false;

    const peace = this.updatePeace(detected, time, mirrored, delta);
    if (peace) {
      this.turbo = undefined;
      this.clearMotion();
      this.clearZoom();
      this.clearPose();
      return peace;
    }

    if (handCount >= 2) {
      this.turbo = undefined;
      this.clearMotion();
      this.clearPose();
      this.cursor = this.cursorTrack = undefined;
      const a = detected[0].track.center;
      const b = detected[1].track.center;
      return { gesture: 'zoom', zoom: this.updateZoom(Math.hypot((a.x - b.x) * aspect, a.y - b.y), delta), hands: handCount };
    }
    this.clearZoom();

    const hand = detected[0];
    const turbo = allowTurbo && this.updateTurbo(hand, time);
    if (turbo) {
      this.clearMotion();
      this.clearPose();
      this.cursor = this.cursorTrack = undefined;
      return turbo;
    }
    if (hand.track !== this.poseTrack) {
      this.clearPose();
      this.poseTrack = hand.track;
    }
    const swipe = time >= this.swipeResumeAt ? this.checkSwipe(hand.track, time, mirrored) : undefined;
    const moving = !!swipe?.moving || time - this.lastSwipe < SWIPE_SETTLE;
    const pose = allowTurbo && hand.pose === 'open' && hand.dorsalConfidence >= TURBO_HOLD_CONFIDENCE ? 'none' : hand.pose;
    const poseAction = this.updatePose(pose, time, moving);
    if (!moving && this.stablePose === pose && (pose === 'open' || pose === 'fist')) {
      this.cursor = this.cursorTrack = undefined;
      const expansion = pose === 'fist' ? 0 : this.smoothOpenness(hand.openness, delta);
      this.palmOpenness = expansion;
      return { gesture: pose, action: poseAction, expansion, hands: handCount };
    }
    if (swipe?.action) {
      this.lastSwipe = time;
      this.clearMotion();
      this.cursor = this.cursorTrack = undefined;
      return { gesture: swipe.action === 'next' ? 'swipe-left' : 'swipe-right', action: swipe.action, hands: handCount };
    }

    if (pose === 'point') {
      return { gesture: 'point', cursor: this.smoothCursor(hand.cursor, hand.track, mirrored, delta), hands: handCount };
    }
    this.cursor = this.cursorTrack = undefined;
    return { gesture: this.stablePose === pose ? pose : 'none', hands: handCount };
  }

  private updateTurbo(hand: AnalyzedHand | undefined, time: number): GestureFrame | undefined {
    let held = this.turbo;
    if (held?.active) {
      const same = hand?.track === held.hand;
      if (same && hand.dorsalConfidence >= TURBO_HOLD_CONFIDENCE) {
        held.lastReliableAt = time;
        return { gesture: 'turbo', hands: 1 };
      }
      if ((!hand || same) && time - held.lastReliableAt <= TURBO_RELEASE_MS) {
        return { gesture: 'turbo', hands: hand ? 1 : 0 };
      }
      held = this.turbo = undefined;
    }
    // Require a brief stationary hold so an open dorsal hand can still make a fast lateral swipe.
    if (!hand || hand.dorsalConfidence < TURBO_ENTER_CONFIDENCE || hand.speed > TURBO_ENTER_SPEED) {
      this.turbo = undefined;
      return undefined;
    }
    if (!held || held.hand !== hand.track || time - held.lastReliableAt > 145) {
      held = { hand: hand.track, startedAt: time, lastReliableAt: time, confirmedFrames: 0, active: false };
      this.turbo = held;
    }
    held.lastReliableAt = time;
    held.confirmedFrames += 1;
    held.active = held.confirmedFrames >= 3 && time - held.startedAt >= TURBO_ENTER_MS;
    return { gesture: held.active ? 'turbo' : 'none', hands: 1 };
  }

  private analyzeHands(hands: readonly HandObservation[], time: number, aspect: number, delta: number): AnalyzedHand[] {
    this.tracks = this.tracks.filter((track) => time - track.lastSeen < TRACK_RETENTION);
    const unmatched = new Set(this.tracks);
    const detected: AnalyzedHand[] = [];

    for (const hand of hands) {
      const image = hand.landmarks;
      if (image.length !== 21) continue;
      const center = palmCenter(image);
      let closest: HandTrack | undefined;
      let nearestDistance = 0.32;
      for (const track of unmatched) {
        const sideMismatch = track.handedness && hand.handedness && track.handedness !== hand.handedness;
        const displacement = Math.hypot(track.center.x - center.x, track.center.y - center.y);
        const rankedDistance = displacement + (sideMismatch ? 0.18 : 0);
        if (rankedDistance < nearestDistance) {
          closest = track;
          nearestDistance = rankedDistance;
        }
      }
      const palmWasOpen = !!closest && closest === this.poseTrack && this.stablePose === 'open';
      const handedness = hand.handedness ?? closest?.handedness;
      const { pose, pinchDistance, pinchShape, openness, peaceConfidence, dorsalConfidence } = inspectPose(
        image, hand.worldLandmarks, aspect, palmWasOpen, handedness,
      );
      const track = closest ?? { center, lastSeen: time, pinchDistance, pinching: false };
      const speed = closest ? Math.hypot((center.x - closest.center.x) * aspect, center.y - closest.center.y)
        * 1_000 / Math.max(16, time - closest.lastSeen) : 0;
      if (closest) unmatched.delete(closest);
      else this.tracks.push(track);

      track.center = center;
      track.handedness = handedness;
      track.lastSeen = time;
      track.pinchDistance = mix(track.pinchDistance, pinchDistance, 1 - Math.exp(-delta / 34));
      if (track.pinching) {
        if (track.pinchDistance > 0.4 || !pinchShape) track.pinching = false;
      } else if (pinchShape && track.pinchDistance < 0.26) {
        track.pinchSince ??= time;
        if (time - track.pinchSince >= PINCH_DWELL) track.pinching = true;
      } else {
        track.pinchSince = undefined;
      }

      if (track.pinching) track.pinchSince = undefined;
      const thumb = image[4];
      const index = image[8];
      detected.push({
        track,
        cursor: index,
        pinchPoint: { x: (thumb.x + index.x) * 0.5, y: (thumb.y + index.y) * 0.5 },
        pose,
        openness,
        peaceConfidence,
        dorsalConfidence,
        speed,
      });
    }
    return detected;
  }

  private smoothCursor(point: Point, track: HandTrack, mirrored: boolean, delta: number, fast = false): Point {
    const x = clamp(mirrored ? 1 - point.x : point.x, 0, 1);
    const y = clamp(point.y, 0, 1);
    if (this.cursorTrack !== track || !this.cursor) {
      this.cursor = { x, y };
    } else {
      const speed = Math.hypot(x - this.cursor.x, y - this.cursor.y);
      const tau = fast ? 14 : mix(64, 20, clamp(speed / 0.16, 0, 1));
      const amount = 1 - Math.exp(-delta / tau);
      this.cursor = { x: mix(this.cursor.x, x, amount), y: mix(this.cursor.y, y, amount) };
    }
    this.cursorTrack = track;
    return this.cursor;
  }

  private updatePeace(
    detected: readonly AnalyzedHand[], time: number, mirrored: boolean, delta: number,
  ): GestureFrame | undefined {
    let state = this.peace;
    const trackedHand = state?.hand;
    const held = trackedHand && detected.find((item) => item.track === trackedHand);
    if (state?.active) {
      if (held && held.peaceConfidence >= PEACE_HOLD_CONFIDENCE) {
        state.lastReliableAt = time;
        return this.peaceFrame(state, detected.length, time, mirrored, delta);
      }
      if (time - state.lastReliableAt <= PEACE_RELEASE_MS) {
        // Keep mode through an occluded frame, but do not feed stale motion or jump on recovery.
        state.sample = undefined;
        state.velocity.x = state.velocity.y = 0;
        return { gesture: 'peace', rotation: { x: 0, y: 0 }, cursor: this.cursor, hands: detected.length };
      }
      this.leavePeace(time);
      state = undefined;
    }

    const candidate = held && held.peaceConfidence >= PEACE_ENTER_CONFIDENCE
      ? held
      : detected.find((item) => item.peaceConfidence >= PEACE_ENTER_CONFIDENCE);
    if (!candidate) {
      this.leavePeace(time);
      return undefined;
    }
    if (!state || state.hand !== candidate.track || time - state.lastReliableAt > 155) {
      state = {
        hand: candidate.track, startedAt: time, confirmedFrames: 0, lastReliableAt: time,
        active: false, velocity: { x: 0, y: 0 },
      };
      this.peace = state;
    }
    state.confirmedFrames += 1;
    state.lastReliableAt = time;
    // Reserve the gesture while confirming it so that the entry motion cannot be read as a swipe.
    if (state.confirmedFrames < 3 || time - state.startedAt < PEACE_ENTER_MS || time < this.peaceResumeAt) {
      this.cursor = this.cursorTrack = undefined;
      return { gesture: 'none', hands: detected.length };
    }
    state.active = true;
    return this.peaceFrame(state, detected.length, time, mirrored, delta);
  }

  private peaceFrame(state: PeaceTrack, hands: number, time: number, mirrored: boolean, delta: number): GestureFrame {
    const center = state.hand.center;
    const x = mirrored ? 1 - center.x : center.x;
    const y = 1 - center.y;
    const sample = state.sample;
    const elapsed = sample ? time - sample.time : 0;
    let vx = 0;
    let vy = 0;
    if (sample && elapsed > 0 && elapsed <= 125) {
      const amount = 1 - Math.exp(-elapsed / 36);
      const nextX = mix(sample.x, x, amount);
      const nextY = mix(sample.y, y, amount);
      vx = (nextX - sample.x) * 1_000 / elapsed;
      vy = (nextY - sample.y) * 1_000 / elapsed;
      sample.x = nextX;
      sample.y = nextY;
      sample.time = time;
    } else {
      state.sample = { x, y, time };
      state.velocity.x = state.velocity.y = 0;
    }
    const speed = Math.hypot(vx, vy);
    const gain = speed > ROTATION_DEADZONE ? Math.min(speed - ROTATION_DEADZONE, 1) / speed : 0;
    const response = 1 - Math.exp(-delta / (gain ? 66 : 105));
    state.velocity.x = mix(state.velocity.x, vx * gain, response);
    state.velocity.y = mix(state.velocity.y, vy * gain, response);
    if (Math.hypot(state.velocity.x, state.velocity.y) < 0.007) state.velocity.x = state.velocity.y = 0;
    return {
      gesture: 'peace',
      rotation: { x: state.velocity.x, y: state.velocity.y },
      cursor: this.smoothCursor(center, state.hand, mirrored, delta),
      hands,
    };
  }

  private leavePeace(time: number): void {
    if (!this.peace) return;
    this.swipeResumeAt = time + PEACE_SWIPE_PAUSE_MS;
    if (this.peace.active) this.peaceResumeAt = time + PEACE_REENTRY_MS;
    this.peace = undefined;
    this.clearMotion();
  }

  private checkSwipe(track: HandTrack, time: number, mirrored: boolean): { moving: boolean; action?: 'next' | 'previous' } {
    if (track !== this.motionTrack) {
      this.motion = [];
      this.motionTrack = track;
    }
    const old = this.motion.at(-1);
    const x = mirrored ? 1 - track.center.x : track.center.x;
    const y = track.center.y;
    const current = { x: old ? mix(old.x, x, 0.73) : x, y: old ? mix(old.y, y, 0.73) : y, time };
    this.motion.push(current);
    while (this.motion.length > 1 && time - this.motion[0].time > SWIPE_WINDOW) this.motion.shift();
    const first = this.motion[0];
    const duration = time - first.time;
    if (duration < 75) return { moving: false };

    const dx = current.x - first.x;
    const dy = Math.abs(current.y - first.y);
    const displacement = Math.abs(dx);
    const speed = displacement / (duration / 1_000);
    const moving = displacement > 0.055 && speed > 0.44 && dy < displacement * 0.67;
    if (displacement < 0.16 || speed < 0.77 || dy > displacement * 0.58 || time - this.lastSwipe < SWIPE_COOLDOWN) {
      return { moving };
    }
    return { moving: true, action: dx < 0 ? 'next' : 'previous' };
  }

  private updatePose(pose: Pose, time: number, moving: boolean): GestureAction | undefined {
    if (pose !== this.candidate || moving) {
      this.candidate = pose;
      this.candidateSince = time;
    }
    if (this.stablePose !== pose && time - this.candidateSince >= POSE_DWELL) {
      this.stablePose = pose;
      if (pose === 'open') return 'expand';
      if (pose === 'fist') return 'collapse';
    }
    return undefined;
  }

  private smoothOpenness(target: number, delta: number): number {
    const previous = this.palmOpenness ?? target;
    const change = Math.abs(target - previous);
    if (change < 0.012) return target === 1 ? 1 : previous;
    const tau = mix(96, 43, clamp(change / 0.3, 0, 1));
    return mix(previous, target, 1 - Math.exp(-delta / tau));
  }

  private updateZoom(raw: number, delta: number): number | undefined {
    if (raw < 0.1) {
      this.clearZoom();
      return undefined;
    }
    this.zoomDistance = mix(this.zoomDistance ?? raw, raw, 1 - Math.exp(-delta / 77));
    this.zoomReference ??= this.zoomDistance;
    const ratio = this.zoomDistance / this.zoomReference;
    if (Math.abs(ratio - 1) < 0.017) return undefined;
    this.zoomReference = this.zoomDistance;
    return clamp(ratio, 0.86, 1.16);
  }

  private clearMotion(): void {
    this.motion.length = 0;
    this.motionTrack = undefined;
  }

  private clearZoom(): void {
    this.zoomDistance = this.zoomReference = undefined;
  }

  private clearPose(): void {
    this.candidate = this.stablePose = 'none';
    this.poseTrack = undefined;
  }
}
