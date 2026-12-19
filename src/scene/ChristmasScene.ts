import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Atmosphere } from './Atmosphere';
import { ChristmasGreeting, GREETING_EXIT_SECONDS } from './ChristmasGreeting';
import { GreetingStage } from './GreetingStage';
import type { GreetingLocale } from './GreetingThemes';
import { ChristmasTree, makeHaloTexture } from './ChristmasTree';
import { DisplayQuality } from './DisplayQuality';
import type { QualityPreference } from './DisplayQuality';
import { ExpansionVisualController } from './ExpansionVisualController';
import { GalaxyField } from './GalaxyField';
import { GalaxyMotion, galaxyPhase } from './GalaxyMotion';
import type { GalaxyPhase } from './GalaxyMotion';
import { ease } from './geometry';
import { PhotoSystem } from './PhotoSystem';
import { RotationController } from './RotationController';
import { SceneOptics } from './SceneOptics';
import { WinterSnowfall } from './WinterSnowfall';
import { WinterSurroundings } from './WinterSurroundings';

type PhotoInfo = ConstructorParameters<typeof PhotoSystem>[2] extends (info: infer Event) => void ? Event : never;

interface SceneLighting {
  ambient: number;
  rim: number;
  key: number;
  environment: number;
  bloom: number;
}

const greetingLighting: SceneLighting = { ambient: 1.62, rim: 3.2, key: 3.42, environment: 1.21, bloom: .34 };

interface GreetingSnapshot {
  previousMode: GalaxyPhase;
  previousExpansion: number;
  previousRotation: { yaw: number; pitch: number };
  previousCameraState: { zoom: number; pointer: THREE.Vector2 };
  previousPresentation: ReturnType<ChristmasTree['captureGreetingPresentation']>;
  previousSceneLighting: SceneLighting;
}

export class ChristmasScene {
  readonly photos: PhotoSystem;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(38, 1, .1, 72);
  private readonly optics: SceneOptics;
  private readonly environment: THREE.WebGLRenderTarget;
  private readonly halo: THREE.Texture;
  private readonly tree: ChristmasTree;
  private readonly greeting: ChristmasGreeting;
  private readonly wishStage: GreetingStage;
  private readonly snow: WinterSnowfall;
  private readonly surroundings: WinterSurroundings;
  private readonly atmosphere: Atmosphere;
  private readonly galaxy: GalaxyField;
  private readonly quality: DisplayQuality;
  private readonly pivot = new THREE.Group();
  private readonly turntable = new THREE.Group();
  private readonly rotation = new RotationController();
  private readonly visual = new ExpansionVisualController();
  private readonly baseLighting: SceneLighting = { ambient: 1.32, rim: 2.81, key: 2.69, environment: 1.05, bloom: .20 };
  private greetingSnapshot?: GreetingSnapshot;
  private gatheringOnExit = false;
  private readonly ambient = new THREE.HemisphereLight(0xffe6c3, 0x13223b, 1.32);
  private readonly key = new THREE.DirectionalLight(0xffddad, 2.69);
  private readonly rim = new THREE.DirectionalLight(0x95d6eb, 2.81);
  private readonly observer: ResizeObserver;
  private readonly pointer = new THREE.Vector2(0, 0);
  private readonly hand = new THREE.Vector2(9, 9);
  private readonly raycaster = new THREE.Raycaster();
  private readonly ornamentPoint = new THREE.Vector3();
  private readonly topper = new THREE.Vector3();
  private readonly localRay = new THREE.Ray();
  private readonly toLocal = new THREE.Matrix4();
  private readonly motion = matchMedia('(prefers-reduced-motion: reduce)');
  private portrait = false;
  private frame = 0;
  private lastTime = 0;
  private time = 0;
  private spread = 0;
  private readonly expansion = new GalaxyMotion();
  private focus = 0;
  private intro = 1;
  private introTarget = 1;
  private zoom = 1;
  private zoomTarget = 1;
  private width = 1;
  private height = 1;
  private baseFov = 38;
  private needsCameraLayout = true;
  private destroyed = false;

  constructor(private readonly stage: HTMLElement, canvas: HTMLCanvasElement, onPhotoChange: (info: PhotoInfo) => void,
    private readonly onExpansion: (progress: number, phase: GalaxyPhase) => void, private readonly onGreetingRestored: () => void) {
    this.renderer = new THREE.WebGLRenderer({
      canvas, alpha: true, antialias: true, powerPreference: 'high-performance',
    });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.autoClear = false;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.09;
    this.quality = new DisplayQuality(stage);
    this.renderer.transmissionResolutionScale = this.quality.lean ? .35 : .55;
    const highRange = this.renderer.extensions.has('EXT_color_buffer_float');
    this.optics = new SceneOptics(this.renderer, highRange);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const room = new RoomEnvironment();
    this.environment = pmrem.fromScene(room, .055);
    this.scene.environment = this.environment.texture;
    this.scene.environmentIntensity = 1.05;
    pmrem.dispose();
    room.dispose();
    this.key.position.set(-3.55, 7.4, 4.1);
    this.rim.position.set(4.0, 7.4, -4.1);
    for (const light of [this.ambient, this.key, this.rim]) {
      light.layers.enable(1);
      light.layers.enable(2);
    }
    this.scene.add(this.ambient, this.key, this.rim);

    this.halo = makeHaloTexture();
    this.tree = new ChristmasTree(this.quality.lean, this.halo);
    this.greeting = new ChristmasGreeting(stage);
    this.wishStage = new GreetingStage(this.halo, points => this.tree.particles.setGreetingTargets(points));
    this.snow = new WinterSnowfall(this.quality.lean);
    this.surroundings = new WinterSurroundings(this.quality.lean);
    this.galaxy = new GalaxyField(this.quality.lean);
    this.atmosphere = new Atmosphere(this.quality.lean, highRange);
    this.atmosphere.connectReflection(this.camera);
    this.tree.group.traverse(object => {
      if (!(object instanceof THREE.Points) && !(object instanceof THREE.Sprite) && !object.userData.omitReflection) object.layers.enable(2);
    });
    this.pivot.name = 'Tree turntable';
    this.pivot.position.y = 3.08;
    this.pivot.rotation.order = 'YXZ';
    this.turntable.position.y = -this.pivot.position.y;
    this.turntable.add(this.tree.group, this.galaxy.group);
    this.pivot.add(this.turntable);
    this.scene.add(this.pivot, this.snow.group, this.surroundings.group, this.atmosphere.group, this.galaxy.background, this.wishStage.group);
    this.pivot.updateMatrixWorld(true);

    this.photos = new PhotoSystem(this.scene, this.camera, onPhotoChange, canvas, this.turntable);
    this.observer = new ResizeObserver(this.resize);
    this.observer.observe(stage);
    this.resize();
    this.optics.prepare(this.surroundings.group, this.scene, this.camera);
    this.optics.prepare(this.atmosphere.group, this.scene, this.camera);
    this.frame = requestAnimationFrame(this.render);
  }

  setIntro(value: boolean) {
    this.introTarget = Number(value);
  }

  setSpread(open: boolean) {
    this.setExpansion(Number(open));
  }

  setExpansion(value: number, direct = false) {
    this.expansion.setTarget(value, direct, this.motion.matches);
  }

  changeZoom(ratio: number) {
    this.zoomTarget = THREE.MathUtils.clamp(this.zoomTarget * ratio, .68, 1.58);
  }

  setGreeting(active: boolean, compact = false) {
    if (active) {
      this.greetingSnapshot = {
        previousMode: galaxyPhase(this.spread),
        previousExpansion: this.spread,
        previousRotation: { yaw: this.rotation.yaw, pitch: this.rotation.pitch },
        previousCameraState: { zoom: this.zoom, pointer: this.pointer.clone() },
        previousPresentation: this.tree.captureGreetingPresentation(),
        previousSceneLighting: { ...this.baseLighting },
      };
      this.gatheringOnExit = false;
    } else if (compact) {
      this.gatheringOnExit = true;
      this.expansion.setTarget(0, false, this.motion.matches, GREETING_EXIT_SECONDS);
    }
    this.greeting.active = active;
  }

  setGreetingTheme(theme: number, locale: GreetingLocale) { this.greeting.setTheme(theme, locale); }

  focusGreetingCard(point: THREE.Vector2, nearest = true) { return this.wishStage.focus(point, nearest); }

  setTurbo(active: boolean) {
    this.rotation.setTurbo(active && !this.photos.active);
  }

  setQualityPreference(preference: QualityPreference) {
    this.quality.setPreference(preference);
    this.resize();
  }

  dragRotation(deltaX: number, deltaY: number, elapsedSeconds: number) {
    this.rotation.drag(deltaX, deltaY, elapsedSeconds);
  }

  endDragRotation() {
    this.rotation.endDrag();
  }

  resetView() {
    this.rotation.reset();
    this.zoomTarget = 1;
  }

  setPointer(x: number, y: number) {
    if (this.photos.viewing) return;
    this.pointer.set(x, y);
  }

  setHand(point: THREE.Vector2 | null) {
    if (point) this.hand.copy(point);
    else this.hand.set(9, 9);
  }

  hover(point: THREE.Vector2 | null) {
    if (this.photos.hover(point)) {
      this.tree.ornaments.clearHighlight();
      return true;
    }
    if (!point || this.photos.active) {
      this.tree.ornaments.clearHighlight();
      return false;
    }
    return this.tree.ornaments.pick(this.ornamentRay(point), this.time, this.spread);
  }

  selectOrnament(point: THREE.Vector2) {
    if (!this.tree.ornaments.pick(this.ornamentRay(point), this.time, this.spread)) return false;
    if (this.tree.ornaments.selectedPosition(this.time, this.spread, this.ornamentPoint)) {
      this.atmosphere.burst(this.ornamentPoint.applyMatrix4(this.turntable.matrixWorld), this.time);
    }
    return true;
  }

  reset() {
    this.setSpread(false);
    this.resetView();
    this.photos.reset();
  }

  private ornamentRay(point: THREE.Vector2) {
    this.raycaster.setFromCamera(point, this.camera);
    this.toLocal.copy(this.turntable.matrixWorld).invert();
    return this.localRay.copy(this.raycaster.ray).applyMatrix4(this.toLocal);
  }

  dispose() {
    if (this.destroyed) return;
    this.destroyed = true;
    cancelAnimationFrame(this.frame);
    this.observer.disconnect();
    this.galaxy.dispose();
    this.atmosphere.dispose();
    this.photos.dispose();
    this.wishStage.dispose();
    const materials = new Set<THREE.Material>();
    const geometries = new Set<THREE.BufferGeometry>();
    this.scene.traverse((object) => {
      if (!('geometry' in object) || !(object.geometry instanceof THREE.BufferGeometry)) {
        if (object instanceof THREE.Sprite) materials.add(object.material);
        return;
      }
      geometries.add(object.geometry);
      if ('material' in object) {
        const list = Array.isArray(object.material) ? object.material : [object.material];
        for (const material of list) if (material instanceof THREE.Material) materials.add(material);
      }
    });
    for (const geometry of geometries) geometry.dispose();
    for (const material of materials) material.dispose();
    this.halo.dispose();
    this.optics.dispose();
    this.environment.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }

  private readonly resize = () => {
    if (this.destroyed) return;
    const width = Math.max(1, this.stage.clientWidth);
    const height = Math.max(1, this.stage.clientHeight);
    this.needsCameraLayout ||= width !== this.width || height !== this.height;
    this.width = width;
    this.height = height;
    this.renderer.setPixelRatio(this.quality.ratio);
    this.stage.dataset.quality = this.quality.tier;
    this.renderer.setSize(this.width, this.height, false);
    this.optics.resize(this.width, this.height, this.quality.ratio, this.quality.fraction);
    this.renderer.transmissionResolutionScale = this.quality.lean || this.quality.fraction < .80 ? .35 : .55;
    if (this.needsCameraLayout) {
      this.camera.aspect = this.width / this.height;
      this.portrait = this.width / this.height < .92;
      this.baseFov = THREE.MathUtils.clamp(2 * Math.atan(2.93 / (11.3 * this.camera.aspect)) * 180 / Math.PI, 38.5, 66);
      if (this.portrait) this.baseFov = Math.max(this.baseFov, 48);
    }
    this.tree.setQuality(this.quality.fraction);
    this.galaxy.setQuality(this.quality.fraction);
    this.snow.setQuality(this.quality.fraction);
    this.surroundings.setQuality(this.quality.fraction);
    this.atmosphere.setSize(this.width, this.height, this.quality.fraction);
  };

  private readonly render = (stamp: number) => {
    if (this.destroyed) return;
    this.frame = requestAnimationFrame(this.render);
    if (document.hidden) {
      this.lastTime = 0;
      return;
    }
    const elapsed = this.lastTime ? Math.min(.12, (stamp - this.lastTime) / 1000) : 1 / 60;
    this.lastTime = stamp;
    const dt = Math.min(.065, elapsed);
    const reduced = this.motion.matches;
    const memory = this.photos.viewing;
    this.time += elapsed * (reduced ? .6 : 1);
    if (!memory && this.quality.update(elapsed)) this.resize();
    const snapshot = this.greetingSnapshot;
    const greeting = this.greeting.update(elapsed, reduced);
    const quiet = this.greeting.mist;
    const previous = this.spread;
    if (!memory) this.spread = snapshot && !this.gatheringOnExit ? snapshot.previousExpansion : this.expansion.update(elapsed);
    if (this.spread !== previous) this.onExpansion(this.spread, galaxyPhase(this.spread));
    this.visual.update(this.spread, this.time, reduced);
    if (this.visual.startPulse) this.atmosphere.wave(this.time);
    if (this.visual.startBurst) this.atmosphere.galaxyBurst(this.time);
    if (snapshot) {
      this.rotation.yaw = snapshot.previousRotation.yaw;
      this.rotation.pitch = snapshot.previousRotation.pitch;
    } else if (!memory) this.rotation.update(dt);
    this.pivot.rotation.set(this.rotation.pitch, this.rotation.yaw, 0);
    this.turntable.updateWorldMatrix(true, false);
    this.baseLighting.ambient = 1.32 + this.visual.ambient * .40;
    this.baseLighting.rim = 2.81 + this.visual.ambient * 2.23;
    this.baseLighting.key = 2.69 + this.visual.ornaments * .54;
    this.baseLighting.environment = 1.05 + this.visual.ornaments * .31;
    this.baseLighting.bloom = this.visual.bloom;
    const light = snapshot && !this.gatheringOnExit ? snapshot.previousSceneLighting : this.baseLighting;
    this.ambient.intensity = THREE.MathUtils.lerp(light.ambient, greetingLighting.ambient, quiet);
    this.rim.intensity = THREE.MathUtils.lerp(light.rim, greetingLighting.rim, quiet);
    this.key.intensity = THREE.MathUtils.lerp(light.key, greetingLighting.key, quiet);
    this.scene.environmentIntensity = THREE.MathUtils.lerp(light.environment, greetingLighting.environment, quiet);
    const bloom = THREE.MathUtils.lerp(light.bloom, greetingLighting.bloom, quiet);
    if (!memory) {
      this.intro = ease(this.intro, this.introTarget, 4.4, dt);
      this.zoom = snapshot?.previousCameraState.zoom ?? ease(this.zoom, this.zoomTarget, 5.2, dt);
    }
    this.focus = ease(this.focus, this.photos.active ? .52 : 0, 6.4, dt);

    const portrait = this.portrait;
    const phonePortrait = portrait && this.width <= 740;
    const orbitFrame = .12 * this.spread + .88 * THREE.MathUtils.smoothstep(this.spread,.16,.89);
    if (!memory || this.needsCameraLayout) {
      const offsetX = portrait ? 0 : -this.width * .164 * this.intro;
      // 手机竖屏欢迎页的树体再往下让一点，给左对齐的标题、按钮和提示留出呼吸空间。
      const mobileOffsetY = THREE.MathUtils.lerp(.075 - .023 * orbitFrame, phonePortrait ? -.128 : -.077, this.intro);
      const offsetY = this.height * (portrait ? mobileOffsetY : .018);
      // 竖屏展开时把视角收到更平、更近，避免俯视把树体和星系压扁。
      this.camera.fov = THREE.MathUtils.lerp(this.baseFov, portrait ? 48 : this.baseFov, orbitFrame);
      this.camera.setViewOffset(this.width, this.height, offsetX, offsetY, this.width, this.height);
      this.needsCameraLayout = false;
    }
    if (!memory) {
      const pointer = snapshot?.previousCameraState.pointer ?? this.pointer;
      const x = reduced ? 0 : pointer.x * .34;
      const y = reduced ? 0 : pointer.y * .22;
      const zoomAt = Math.min(this.zoom, 1.58 - orbitFrame * .24);
      if (portrait) {
        const tanHalf = Math.tan(THREE.MathUtils.degToRad(this.baseFov / 2));
        // 欢迎页把树体缩小并下移给文案留白；手机竖屏在矮屏上进一步缩小树体，避免与文案或底部控件重叠。
        // 竖屏展开后取景高度约 6.85（平板）到 8.15（手机）世界单位，树体居中约占屏高一半。
        const welcomeHalfHeight = phonePortrait
          ? THREE.MathUtils.lerp(8.7, 10.2, THREE.MathUtils.clamp((720 - this.height) / 180, 0, 1))
          : 8.9;
        const compactDistance = THREE.MathUtils.lerp(12.86, welcomeHalfHeight / tanHalf, this.intro);
        const compactHalfHeight = compactDistance * tanHalf;
        // 手机更窄，展开时再退远一点，给环绕照片留出横向空间，避免树体顶满两侧。
        const expandedHalfHeight = THREE.MathUtils.lerp(6.85, 8.15,
          THREE.MathUtils.clamp((.70 - this.camera.aspect) / .24, 0, 1));
        const halfHeight = THREE.MathUtils.lerp(compactHalfHeight, expandedHalfHeight, orbitFrame);
        const distance = halfHeight / Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) / zoomAt
          - this.visual.cameraKick;
        this.camera.position.set(x, 4.07 + orbitFrame * 2.1 + y, distance);
      } else {
        const compactDistance = 11.74;
        const horizontalFov = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * this.camera.aspect;
        const galaxyDistance = Math.max(15.35, 6.63 / Math.max(.22, horizontalFov * .87) + 1.88);
        const distance = THREE.MathUtils.lerp(compactDistance, galaxyDistance, orbitFrame) / zoomAt
          - this.visual.cameraKick;
        this.camera.position.set(x, 4.07 + orbitFrame * .56 + y, distance);
      }
      this.camera.lookAt(0, 3.16, 0);
      this.camera.updateMatrixWorld();
    }

    const morph = THREE.MathUtils.smoothstep(greeting, .40, .91);
    this.tree.getTopperPosition(this.topper);
    this.wishStage.update(this.greeting, this.camera, this.topper, this.width, this.height, elapsed, this.quality.ratio,
      reduced, this.stage.parentElement?.dataset.camera === 'active');
    if (snapshot) {
      this.tree.setGreeting(morph, quiet, reduced ? 0 : this.wishStage.starPulse, snapshot.previousPresentation);
      this.photos.setGalleryScale(1 - THREE.MathUtils.smoothstep(greeting, .10, .56));
    }
    const pointScale = this.height * this.quality.ratio / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)));
    this.tree.update(this.time, this.spread * (1 - quiet * .90), pointScale, this.hand, this.quality.ratio, this.visual.pulse, this.visual);
    const turbo = this.rotation.turboSignal * (1 - quiet);
    this.atmosphere.update(this.time, this.spread, this.quality.ratio, this.visual, turbo, this.topper);
    this.galaxy.update(this.time, elapsed * (reduced ? .6 : 1), this.spread * (1 - quiet * .74), this.quality.ratio, pointScale, this.visual, turbo, this.camera);
    this.photos.update(this.time, elapsed, this.spread, this.visual.pulse);
    this.surroundings.update(this.time, this.camera, this.spread * (1 - quiet), turbo, 0, this.visual.shockAge, reduced);
    this.snow.update(this.time, dt, this.camera, this.quality.ratio, this.spread, this.visual.shockAge, turbo, quiet * .54,
      null, reduced, quiet);
    this.optics.draw(this.scene, this.camera, this.focus, bloom, quiet);
    if (snapshot && !this.greeting.active && greeting === 0 && (!this.gatheringOnExit || this.spread === 0)) {
      this.pointer.copy(snapshot.previousCameraState.pointer);
      this.greetingSnapshot = undefined;
      this.onExpansion(this.spread, this.gatheringOnExit ? 'compact' : snapshot.previousMode);
      this.gatheringOnExit = false;
      this.onGreetingRestored();
    }
  };
}
