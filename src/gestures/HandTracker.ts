import type { HandLandmarker } from '@mediapipe/tasks-vision';
import { loadHandAssets, type HandAssets } from './HandAssets';
import { GestureRecognizer, type GestureFrame, type HandObservation } from './GestureRecognizer';

export type { GestureFrame } from './GestureRecognizer';

export interface TrackerState {
  status: 'off' | 'starting' | 'loading' | 'active' | 'error';
  message?: string;
}

interface TrackingSession {
  abort: AbortController;
  stream?: MediaStream;
  assets?: HandAssets;
  startupTimeout?: number;
  worker?: Worker;
  detector?: HandLandmarker;
  cancelFrame?: () => void;
  frameTimeout?: number;
  lastTimestamp: number;
  lastVideoTime: number;
  processing: boolean;
}

type WorkerReply =
  | { type: 'ready' }
  | { type: 'error'; message: string }
  | { type: 'result'; time: number; aspect: number; observations: HandObservation[] };

const baseUrl = (path: string) => new URL(import.meta.env.BASE_URL + path, document.baseURI).href;
const none: GestureFrame = { gesture: 'none', hands: 0 };

function cameraError(error: unknown): string {
  if (error instanceof DOMException) {
    switch (error.name) {
      case 'NotAllowedError':
      case 'PermissionDeniedError':
        return 'Camera permission was denied. You can still use your mouse and keyboard.';
      case 'NotFoundError':
      case 'DevicesNotFoundError':
        return 'No camera was found. You can still use your mouse and keyboard.';
      case 'NotReadableError':
      case 'TrackStartError':
        return 'The camera is busy or unavailable. You can still use your mouse and keyboard.';
      case 'SecurityError':
        return 'Camera access is blocked here. Open the experience on localhost or HTTPS.';
    }
  }
  return 'The hand tracker could not start. You can still use your mouse and keyboard.';
}

export class HandTracker {
  private readonly recognizer = new GestureRecognizer();
  private session?: TrackingSession;
  private mirrored = true;
  private inlineInitialization: Promise<void> = Promise.resolve();

  constructor(
    private readonly video: HTMLVideoElement,
    private readonly onFrame: (frame: GestureFrame) => void,
    private readonly onState: (state: TrackerState) => void,
    private readonly allowTurbo: () => boolean = () => true,
  ) {
    this.setMirrored(true);
    this.video.muted = true;
    this.video.playsInline = true;
  }

  setMirrored(value: boolean): void {
    this.video.dataset.mirrored = String(value);
    if (this.mirrored !== value) {
      this.mirrored = value;
      this.recognizer.reset();
      this.onFrame(none);
    }
  }

  async start(): Promise<void> {
    if (this.session) return;
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      this.onState({ status: 'error', message: 'Camera access requires a supported browser on localhost or HTTPS.' });
      return;
    }
    if (typeof WebAssembly === 'undefined') {
      this.onState({ status: 'error', message: 'This browser cannot run the hand model. Use your mouse or keyboard.' });
      return;
    }

    const session: TrackingSession = {
      abort: new AbortController(),
      lastTimestamp: -Infinity,
      lastVideoTime: -1,
      processing: false,
    };
    this.session = session;
    const { signal } = session.abort;
    window.addEventListener('pagehide', () => this.stop(), { signal });
    document.addEventListener('visibilitychange', () => this.onVisibility(session), { signal });

    this.onState({ status: 'starting', message: 'Requesting camera access…' });
    try {
      const constraints: MediaStreamConstraints = {
        audio: false,
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30, max: 30 } },
      };
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia(constraints);
      } catch (error) {
        if (!(error instanceof DOMException) || !['NotReadableError', 'TrackStartError'].includes(error.name)) throw error;
        // Some camera drivers hold the device briefly after the last track stops.
        await new Promise(resolve => window.setTimeout(resolve, 360));
        if (!this.current(session)) return;
        stream = await navigator.mediaDevices.getUserMedia(constraints);
      }
      if (!this.current(session)) {
        for (const track of stream.getTracks()) track.stop();
        return;
      }
      session.stream = stream;
      const camera = stream.getVideoTracks()[0];
      if (!camera || camera.readyState === 'ended') throw new DOMException('No live video track', 'NotFoundError');
      camera.addEventListener('ended', () => {
        this.fail(session, 'The camera stopped. Reconnect it or continue with your mouse and keyboard.');
      }, { signal });
      this.video.srcObject = stream;
      await this.video.play();
      if (!this.current(session)) return;

      // Permission and playback have succeeded. Keep the preview live during model setup.
      this.loading(session, 'Loading hand model…');
      session.assets = await loadHandAssets(signal, message => this.loading(session, message));
      if (!this.current(session)) return;
      this.loading(session, 'Starting hand tracking…');
      try {
        await this.openWorker(session);
      } catch {
        if (!this.current(session)) return;
        this.loading(session, 'Starting hand tracking…');
        await this.openInline(session);
      }
      if (!this.current(session)) return;
      window.clearTimeout(session.startupTimeout);
      this.onState({ status: 'active' });
      this.scheduleFrame(session);
    } catch (error) {
      this.fail(session, session.startupTimeout !== undefined
        ? 'Hand model failed. Check your connection and tap the camera to retry.'
        : cameraError(error));
    }
  }

  private loading(session: TrackingSession, message: string): void {
    if (!this.current(session)) return;
    window.clearTimeout(session.startupTimeout);
    session.startupTimeout = window.setTimeout(() => {
      this.fail(session, 'Hand tracking timed out. Tap the camera to retry.');
    }, 100_000);
    this.onState({ status: 'loading', message });
  }

  stop(): void {
    if (this.session) this.release(this.session);
    this.onState({ status: 'off' });
  }

  private current(session: TrackingSession): boolean {
    return this.session === session && !session.abort.signal.aborted;
  }

  private async openWorker(session: TrackingSession): Promise<void> {
    if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined' || typeof createImageBitmap !== 'function') {
      throw new Error('Worker inference is unavailable');
    }

    const worker = new Worker(new URL('./hand-worker.js', import.meta.url));
    session.worker = worker;
    try {
      await new Promise<void>((resolve, reject) => {
        let ready = false;
        const signal = session.abort.signal;
        // Large downloads have finished. This timeout only covers the worker and its loader.
        const deadline = window.setTimeout(() => fail(new Error('Hand worker timed out')), 35_000);
        const cancel = () => {
          window.clearTimeout(deadline);
          reject(new DOMException('Tracker stopped', 'AbortError'));
        };
        const fail = (error: Error) => {
          window.clearTimeout(deadline);
          signal.removeEventListener('abort', cancel);
          if (ready) void this.recoverWorker(session);
          else reject(error);
        };
        signal.addEventListener('abort', cancel, { once: true });
        worker.onmessage = ({ data }: MessageEvent<WorkerReply>) => {
          if (!this.current(session) || session.worker !== worker) return;
          if (data.type === 'ready') {
            ready = true;
            window.clearTimeout(deadline);
            signal.removeEventListener('abort', cancel);
            resolve();
          } else if (data.type === 'error') {
            fail(new Error(data.message));
          } else {
            window.clearTimeout(session.frameTimeout);
            session.processing = false;
            this.publish(session, data.observations, data.time, data.aspect);
          }
        };
        worker.onerror = (event) => {
          event.preventDefault();
          fail(new Error(event.message));
        };
        worker.postMessage({
          type: 'initialize',
          moduleUrl: baseUrl('mediapipe/vision_bundle.mjs'),
          ...session.assets,
        });
      });
    } catch (error) {
      worker.terminate();
      if (session.worker === worker) session.worker = undefined;
      throw error;
    }
  }

  private async openInline(session: TrackingSession): Promise<void> {
    // Emscripten briefly uses document-wide state while it loads. Serialize inline startup across retries.
    const setup = this.inlineInitialization.then(async () => {
      if (!this.current(session)) return;
      const { HandLandmarker } = await import('@mediapipe/tasks-vision');
      if (!this.current(session) || !session.assets) return;
      const { fileset, model } = session.assets;
      const detector = await HandLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetBuffer: model, delegate: 'CPU' },
        runningMode: 'VIDEO',
        numHands: 2,
        minHandDetectionConfidence: 0.56,
        minHandPresenceConfidence: 0.53,
        minTrackingConfidence: 0.53,
      });
      if (this.current(session)) session.detector = detector;
      else detector.close();
    });
    this.inlineInitialization = setup.catch(() => undefined);
    return setup;
  }

  private async recoverWorker(session: TrackingSession): Promise<void> {
    if (!this.current(session) || !session.worker) return;
    session.worker.terminate();
    session.worker = undefined;
    window.clearTimeout(session.frameTimeout);
    session.processing = false;
    this.recognizer.reset();
    this.onFrame(none);
    try {
      this.loading(session, 'Restarting hand tracking…');
      await this.openInline(session);
      if (!this.current(session)) return;
      window.clearTimeout(session.startupTimeout);
      this.onState({ status: 'active' });
      this.scheduleFrame(session);
    } catch (error) {
      this.fail(session, cameraError(error));
    }
  }

  private scheduleFrame(session: TrackingSession): void {
    if (!this.current(session) || document.hidden || session.cancelFrame || (!session.worker && !session.detector)) return;
    const run = (now: number) => {
      session.cancelFrame = undefined;
      if (!this.current(session) || document.hidden) return;
      this.scheduleFrame(session);
      const interval = session.worker ? 33 : 58;
      if (session.processing || now - session.lastTimestamp < interval || this.video.readyState < 2) return;
      if (session.lastVideoTime === this.video.currentTime) return;
      session.lastVideoTime = this.video.currentTime;
      session.lastTimestamp = now;

      if (session.worker) {
        void this.sendFrame(session, session.worker, now);
      } else if (session.detector) {
        try {
          const result = session.detector.detectForVideo(this.video, now);
          const observations = result.landmarks.map((landmarks, index) => ({
            landmarks,
            worldLandmarks: result.worldLandmarks[index],
            handedness: result.handedness[index]?.[0]?.categoryName,
          }));
          this.publish(session, observations, now, this.video.videoWidth / this.video.videoHeight);
        } catch (error) {
          this.fail(session, cameraError(error));
        }
      }
    };

    if ('requestVideoFrameCallback' in HTMLVideoElement.prototype) {
      const id = this.video.requestVideoFrameCallback(run);
      session.cancelFrame = () => this.video.cancelVideoFrameCallback(id);
    } else {
      const id = requestAnimationFrame(run);
      session.cancelFrame = () => cancelAnimationFrame(id);
    }
  }

  private async sendFrame(session: TrackingSession, worker: Worker, time: number): Promise<void> {
    session.processing = true;
    let bitmap: ImageBitmap | undefined;
    try {
      bitmap = await createImageBitmap(this.video);
      if (!this.current(session) || session.worker !== worker || document.hidden) {
        bitmap.close();
        session.processing = false;
        return;
      }
      worker.postMessage({ type: 'frame', bitmap, time }, [bitmap]);
      session.frameTimeout = window.setTimeout(() => void this.recoverWorker(session), 3_000);
    } catch {
      bitmap?.close();
      if (session.worker === worker) await this.recoverWorker(session);
    }
  }

  private publish(session: TrackingSession, hands: HandObservation[], time: number, aspect: number): void {
    if (!this.current(session) || document.hidden || performance.now() - time > 450) return;
    this.onFrame(this.recognizer.update(hands, time, aspect, this.mirrored, this.allowTurbo()));
  }

  private onVisibility(session: TrackingSession): void {
    if (!this.current(session)) return;
    if (document.hidden) {
      session.cancelFrame?.();
      session.cancelFrame = undefined;
      this.recognizer.reset();
      this.onFrame(none);
    } else {
      this.scheduleFrame(session);
    }
  }

  private fail(session: TrackingSession, message: string): void {
    if (!this.current(session)) return;
    this.release(session);
    this.onState({ status: 'error', message });
  }

  private release(session: TrackingSession): void {
    this.session = undefined;
    session.abort.abort();
    window.clearTimeout(session.startupTimeout);
    session.cancelFrame?.();
    window.clearTimeout(session.frameTimeout);
    session.worker?.terminate();
    for (const track of session.stream?.getTracks() ?? []) track.stop();
    if (this.video.srcObject === session.stream) {
      this.video.pause();
      this.video.srcObject = null;
    }
    try {
      session.detector?.close();
    } catch {
      // A failed delegate must not prevent the camera toggle from resetting the UI.
    }
    this.recognizer.reset();
    this.onFrame(none);
  }
}
