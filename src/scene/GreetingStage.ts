import * as THREE from 'three';
import { ease, randomGenerator } from './geometry';
import { greetingThemes, type GreetingLocale } from './GreetingThemes';
import type { ChristmasGreeting } from './ChristmasGreeting';

const TEXT_WIDTH = 1152;
const TEXT_HEIGHT = 437;
const DISPLAY_FONT = '"Bodoni Moda", Georgia, "Noto Serif CJK SC", "Songti SC", SimSun, serif';
const desktop = [[-.77,.50], [.73,.58], [-.80,.06], [.81,.17], [-.72,-.40], [.69,-.37], [-.43,-.59], [.46,-.54]];
const portrait = [[-.66,.53], [.61,.56], [-.63,.30], [.63,.32], [-.63,-.14], [.62,-.15], [-.49,-.39], [.47,-.39]];
const levels = [7.4, 8.0, 5.8, 6.1, 6.5, 5.4, 8.7, 8.4];
const trailCount = 112;

interface Artwork {
  title: THREE.CanvasTexture;
  cards: readonly THREE.CanvasTexture[];
  pixels: Float32Array;
}

function canvas(width: number, height: number, read = false) {
  const surface = document.createElement('canvas');
  surface.width = width;
  surface.height = height;
  return surface.getContext('2d', { willReadFrequently: read })!;
}

function texture(context: CanvasRenderingContext2D) {
  const map = new THREE.CanvasTexture(context.canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

function star(context: CanvasRenderingContext2D, x: number, y: number, radius: number, tips = 4) {
  context.beginPath();
  for (let i = 0; i < tips * 2; i++) {
    const angle = -Math.PI / 2 + i * Math.PI / tips;
    const r = radius * (i % 2 ? .28 : 1);
    context.lineTo(x + Math.cos(angle) * r, y + Math.sin(angle) * r);
  }
  context.closePath();
  context.fill();
}

function makeArtwork(themeIndex: number, locale: GreetingLocale): Artwork {
  const theme = greetingThemes[themeIndex];
  const copy = theme[locale];
  const ctx = canvas(TEXT_WIDTH, TEXT_HEIGHT, true);
  const mid = TEXT_WIDTH / 2;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  copy.lines.forEach((line, index) => {
    const y = 89 + index * 96;
    ctx.font = `${index === 2 && locale === 'en' ? 'italic ' : ''}${locale === 'en' ? 86 : 82}px ${DISPLAY_FONT}`;
    const gold = ctx.createLinearGradient(0, y - 49, 0, y + 51);
    gold.addColorStop(0, '#fff8e5');
    gold.addColorStop(.46, '#fff2d0');
    gold.addColorStop(.56, '#f5ddb0');
    gold.addColorStop(.92, '#f3d29a');
    ctx.fillStyle = gold;
    ctx.strokeStyle = '#f9d99c';
    ctx.lineWidth = 1.25;
    ctx.shadowColor = '#ffd4978c';
    ctx.shadowBlur = 15;
    ctx.strokeText(line, mid, y, TEXT_WIDTH - 138);
    ctx.shadowBlur = 0;
    ctx.fillText(line, mid, y, TEXT_WIDTH - 138);
  });
  const data = ctx.getImageData(0, 0, TEXT_WIDTH, TEXT_HEIGHT).data;
  const pixels: number[] = [];
  for (let y = 36; y < 336; y += 2) {
    for (let x = 0; x < TEXT_WIDTH; x += 2) {
      if (data[(y * TEXT_WIDTH + x) * 4 + 3] > 201) pixels.push(x / TEXT_WIDTH * 2 - 1, 1 - y / TEXT_HEIGHT * 2);
    }
  }
  const line = ctx.createLinearGradient(mid - 215, 0, mid + 215, 0);
  line.addColorStop(0, '#eac88b00');
  line.addColorStop(.5, theme.foil);
  line.addColorStop(1, '#eac88b00');
  ctx.fillStyle = line;
  ctx.fillRect(mid - 215, 349, 430, 1.45);
  ctx.fillStyle = theme.foil;
  star(ctx, mid, 350, 11);
  ctx.font = `34px ${DISPLAY_FONT}`;
  ctx.fillStyle = '#fff0d9';
  ctx.shadowColor = '#12372e';
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 2;
  ctx.fillText(copy.subtitle, mid, 395, TEXT_WIDTH - 160);

  const cards = copy.cards.map((sentence, i) => {
    const ctx = canvas(384, 256);
    const light = i % 3 === 1;
    const paper = ctx.createLinearGradient(0, 0, 384, 256);
    paper.addColorStop(0, light ? '#fff8e7' : theme.ink);
    paper.addColorStop(.44, light ? '#fff0d3' : theme.ink);
    paper.addColorStop(1, light ? theme.paper : '#152d29');
    ctx.fillStyle = paper;
    ctx.fillRect(0, 0, 384, 256);
    const random = randomGenerator(i * 191 + 22);
    ctx.fillStyle = light ? '#5a3f221f' : '#ead6a01e';
    for (let n = 0; n < 850; n++) ctx.fillRect(random() * 384, random() * 256, 1 + random(), 1);
    const foil = ctx.createLinearGradient(20, 15, 359, 240);
    foil.addColorStop(0, light ? '#a8713d' : '#fff0c7');
    foil.addColorStop(.37, light ? '#d2a469' : theme.foil);
    foil.addColorStop(.68, light ? '#aa7746' : '#b88b51');
    foil.addColorStop(1, light ? '#c0945b' : '#ffdfa4');
    ctx.strokeStyle = foil;
    ctx.lineWidth = 2;
    ctx.strokeRect(12, 12, 360, 232);
    ctx.globalAlpha = .50;
    ctx.lineWidth = 1;
    ctx.strokeRect(19, 19, 346, 218);
    ctx.globalAlpha = 1;
    ctx.fillStyle = light ? '#9a713e' : theme.foil;
    for (const x of [23, 361]) for (const y of [23,233]) star(ctx, x, y, 7);
    star(ctx, 192, 81, i % 2 ? 19 : 22, i % 2 ? 6 : 4);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `${locale === 'en' ? 34 : 36}px ${DISPLAY_FONT}`;
    ctx.fillStyle = light ? '#38261d' : '#fff5df';
    ctx.fillText(sentence, 192, 135, 318);
    ctx.fillStyle = light ? '#946a4288' : `${theme.foil}94`;
    ctx.fillRect(149, 183, 33, 1);
    ctx.fillRect(202, 183, 33, 1);
    star(ctx, 192, 184, 4);
    return texture(ctx);
  });
  return { title: texture(ctx), cards, pixels: new Float32Array(pixels) };
}

function foilLayer(geometry: THREE.PlaneGeometry, side: number) {
  return new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { face: { value: null }, visibility: { value: 0 }, writing: { value: 0 }, side: { value: side }, gleam: { value: 0 } },
    vertexShader: `varying vec2 vUv; void main() { vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D face;
      uniform float visibility, writing, side, gleam;
      varying vec2 vUv;
      void main() {
        vec4 glyph = texture2D(face,vUv);
        float written = smoothstep(1.-vUv.y-.078, 1.-vUv.y+.038, writing);
        float gold = exp(-pow((vUv.x+vUv.y*.17-gleam)*8.5,2.))*.25;
        vec3 polished = mix(glyph.rgb, vec3(1.,.88,.66), gold);
        vec3 color = mix(polished, vec3(.40,.22,.078), side);
        float alpha = mix(glyph.a, smoothstep(.63,.9,glyph.a), side) * visibility * written;
        gl_FragColor=vec4(color,alpha);
        #include <colorspace_fragment>
      }`,
  }));
}

type CardSurface = [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial,
  THREE.MeshStandardMaterial, THREE.MeshBasicMaterial, THREE.MeshBasicMaterial];

export class GreetingStage {
  readonly group = new THREE.Group();
  readonly cards: THREE.Mesh<THREE.BoxGeometry, CardSurface>[] = [];
  private readonly title = new THREE.Group();
  private readonly layers: ReturnType<typeof foilLayer>[] = [];
  private readonly archive = new Map<string, Artwork>();
  private readonly rim = new THREE.MeshStandardMaterial({ color: 0xd5a76a, metalness: .66, roughness: .29,
    envMapIntensity: .92, emissive: 0xb9813e, emissiveIntensity: .17, transparent: true, depthWrite: false });
  private readonly local = new THREE.Vector3();
  private readonly start = new THREE.Vector3();
  private readonly cardCenters = desktop.map(() => new THREE.Vector2());
  private readonly cardFocus = new Float32Array(desktop.length);
  private readonly cloud = new Float32Array(trailCount * 3);
  private readonly seeds = Float32Array.from({ length: trailCount }, (_, i) => ((i * 71) % 109) / 109);
  private readonly trail: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly wave: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  private readonly halo: THREE.Sprite;
  private readonly cardGlow: THREE.Sprite;
  private theme = -1;
  private locale?: GreetingLocale;
  private activeArt?: Artwork;
  private focused = -1;
  private focusTime = 0;
  private elapsed = 0;
  private lastWidth = 0;
  private lastHeight = 0;
  private halfX = 0;
  private halfY = 0;
  private centerY = .12;
  private disposed = false;

  constructor(halo: THREE.Texture, private readonly sendTargets: (points: Float32Array) => void) {
    const plane = new THREE.PlaneGeometry(1, 1);
    for (let i = 4; i >= 0; i--) {
      const layer = foilLayer(plane, i ? .92 : 0);
      layer.position.set(i * .0019, -i * .0028, -i * .0085);
      layer.renderOrder = 22 - i;
      this.layers.push(layer);
      this.title.add(layer);
    }
    this.group.add(this.title);
    const box = new THREE.BoxGeometry(1, 2 / 3, .031);
    for (let i = 0; i < desktop.length; i++) {
      const front = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false });
      const back = new THREE.MeshBasicMaterial({ color: 0xc7a374, transparent: true, depthWrite: false, toneMapped: false });
      const surface: CardSurface = [this.rim, this.rim, this.rim, this.rim, front, back];
      const card = new THREE.Mesh(box, surface);
      card.renderOrder = 9;
      this.cards.push(card);
      this.group.add(card);
    }

    const streaks = new THREE.BufferGeometry()
      .setAttribute('position', new THREE.BufferAttribute(this.cloud, 3).setUsage(THREE.DynamicDrawUsage))
      .setAttribute('seed', new THREE.BufferAttribute(this.seeds, 1));
    this.trail = new THREE.Points(streaks, new THREE.ShaderMaterial({
      transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { warmth: { value: new THREE.Color(0xffcb8b) }, energy: { value: 0 }, comet: { value: 0 }, ratio: { value: 1 }, time: { value: 0 } },
      vertexShader: /* glsl */ `
        attribute float seed; uniform float ratio, comet, time; varying float glint;
        void main(){
          float breathe=.5+.5*sin(time*(1.0+seed*1.2)+seed*119.);
          glint=mix(seed*(.38+.62*pow(breathe,3.)),seed,comet);
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
          gl_PointSize=ratio*(1.7+4.6*seed+comet*(2.+3.5*seed));
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 warmth; uniform float energy; varying float glint;
        void main(){ float r=length(gl_PointCoord-.5)*2.;
        float glow=(1.-smoothstep(.07,1.,r));
        gl_FragColor=vec4(warmth*1.42,glow*glow*energy*(.18+glint*.82));
        #include <colorspace_fragment>
      }`,
    }));
    this.trail.frustumCulled = false;
    this.trail.renderOrder = 25;
    this.wave = new THREE.Mesh(new THREE.RingGeometry(.977, 1, 110), new THREE.MeshBasicMaterial({
      color: 0xf4d49a, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    }));
    this.wave.renderOrder = 6;
    this.halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: halo, color: 0xffd79c, blending: THREE.AdditiveBlending,
      depthTest: false, depthWrite: false, transparent: true }));
    this.halo.renderOrder = 24;
    this.cardGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: halo, color: 0xffcf85, blending: THREE.AdditiveBlending,
      depthWrite: false, transparent: true }));
    this.cardGlow.renderOrder = 8;
    this.group.add(this.wave, this.halo, this.trail, this.cardGlow);
    this.group.traverse(object => object.layers.set(1));
    this.group.visible = false;
    void Promise.all([document.fonts.load('86px "Bodoni Moda"'), document.fonts.load('italic 86px "Bodoni Moda"')])
      .then(() => {
        if (this.disposed || this.archive.has('0/en')) return;
        this.archive.set('0/en', makeArtwork(0, 'en'));
      }).catch(() => { /* The system serif remains usable if the display font fails. */ });
  }

  get starPulse() { return Math.sin(Math.PI * THREE.MathUtils.smoothstep(this.elapsed, .04, .62)); }

  focus(point: THREE.Vector2, nearest: boolean) {
    if (!this.group.visible) return false;
    let distance = nearest ? Infinity : .30 ** 2;
    let index = -1;
    for (let i = 0; i < this.cards.length; i++) {
      if (!this.cards[i].visible) continue;
      const dx = (this.cardCenters[i].x - point.x) * this.lastWidth / this.lastHeight;
      const d = dx * dx + (this.cardCenters[i].y - point.y) ** 2;
      if (d >= distance) continue;
      distance = d;
      index = i;
    }
    if (index < 0) return false;
    this.focused = index;
    this.focusTime = 2.7;
    return true;
  }

  update(state: ChristmasGreeting, camera: THREE.PerspectiveCamera, topper: THREE.Vector3,
    width: number, height: number, dt: number, ratio: number, reduced: boolean, cameraPreview: boolean) {
    this.group.visible = state.amount > 0;
    if (!state.amount) {
      this.elapsed = 0;
      this.focused = -1;
      this.focusTime = 0;
      this.cardFocus.fill(0);
      return;
    }
    this.elapsed = reduced ? 3 : this.elapsed + dt;
    this.focusTime = Math.max(0, this.focusTime - dt);
    this.group.position.copy(camera.position);
    this.group.quaternion.copy(camera.quaternion);
    const aspect = width / height;
    const narrow = THREE.MathUtils.smoothstep(aspect, .68, 1.16);
    this.halfX = Math.min(THREE.MathUtils.lerp(.87, .67, narrow), .61 * TEXT_WIDTH / (aspect * TEXT_HEIGHT));
    this.halfY = this.halfX * aspect * TEXT_HEIGHT / TEXT_WIDTH;
    this.centerY = THREE.MathUtils.lerp(.105, .13, narrow);
    if (this.theme !== state.theme || this.locale !== state.locale || this.lastWidth !== width || this.lastHeight !== height) {
      this.bindArtwork(state, width, height);
    }
    const age = this.elapsed;
    const entry = state.amount;
    const reveal = state.reveal;
    const theme = greetingThemes[state.theme];
    const wind = reduced ? 0 : age;
    this.title.visible = reveal > .001;
    const depth = 5.65;
    this.place(this.title.position, camera, 0, this.centerY + Math.sin(wind * .73) * .0035, depth);
    const titleWidth = 2 * depth * this.halfX / camera.projectionMatrix.elements[0];
    this.title.scale.set(titleWidth, titleWidth * TEXT_HEIGHT / TEXT_WIDTH, 1);
    this.title.rotation.set(-.017, reduced ? 0 : Math.sin(wind * .56) * .034, 0);
    const writing = state.switchProgress >= .42 ? .23 + THREE.MathUtils.smoothstep(state.switchProgress, .42, .89) * .8
      : THREE.MathUtils.smoothstep(entry, .42, .91) * 1.05;
    for (const mesh of this.layers) {
      mesh.material.uniforms.visibility.value = reveal * (mesh.material.uniforms.side.value ? .32 : .975 + .025 * Math.sin(wind));
      mesh.material.uniforms.writing.value = writing;
      mesh.material.uniforms.gleam.value = reduced ? -1 : (wind * .12 % 1.8) - .4;
    }

    this.cardGlow.visible = false;
    for (let i = 0; i < this.cards.length; i++) {
      const card = this.cards[i];
      const ready = THREE.MathUtils.smoothstep(entry, .53 + (i % 4) * .045, .94);
      card.visible = ready * reveal > .007;
      if (!card.visible) continue;
      const phase = i * 2.398;
      const flip = reduced ? 0 : Math.sin(wind * (.26 + .04 * i) + phase);
      const focus = this.cardFocus[i] = ease(this.cardFocus[i], i === this.focused && this.focusTime > 0 ? 1 : 0, reduced ? 1000 : 8, dt);
      const x = THREE.MathUtils.lerp(portrait[i][0], desktop[i][0], narrow)
        + narrow * Math.sin(i * 2.7 + state.theme * 1.3) * .04 + Math.sin(wind * .85 + phase) * .018;
      const y = THREE.MathUtils.lerp(portrait[i][1], desktop[i][1], narrow)
        + Math.cos(wind * .76 + phase) * .025 - (1 - ready) * .08
        + Math.cos(i * 2.6 + state.theme) * .027 + (cameraPreview && i >= 6 ? (1 - narrow) * .13 : 0);
      const z = levels[i] + (1 - ready) * 2.1 - focus * .5;
      this.cardCenters[i].set(x, y);
      this.place(card.position, camera, x, y, z);
      const span = THREE.MathUtils.lerp(.45, .225, narrow) * (1 + (i % 3) * .11) * (.72 + ready * .28) * (1 + .35 * focus);
      card.scale.setScalar(span * z / camera.projectionMatrix.elements[0]);
      card.rotation.set(.16 * flip, (i % 3 - 1) * .27 + flip * (i === 4 || i === 7 ? 1.76 : .48),
        (i % 2 ? 1 : -1) * (.105 + .075 * flip) * (1 - focus * .8));
      card.rotation.y *= 1 - focus * .95;
      card.material[4].opacity = card.material[5].opacity = reveal * ready * (.96 + focus * .04);
      const reflection = .968 + Math.pow(.5 + .5 * flip, 3) * .044 + focus * .052;
      card.material[4].color.setRGB(reflection + .017, reflection + .01, reflection - .018);
      if (i === this.focused && focus > .01) {
        this.cardGlow.visible = true;
        this.cardGlow.position.copy(card.position);
        this.cardGlow.position.z -= .09;
        this.cardGlow.scale.set(card.scale.x * 2.4, card.scale.y * 1.8, 1);
        this.cardGlow.material.opacity = focus * .78 * reveal;
      }
    }
    this.rim.opacity = reveal * .88;

    this.start.copy(topper).project(camera);
    this.trail.material.uniforms.warmth.value.setHex(theme.color);
    this.trail.material.uniforms.ratio.value = ratio;
    this.trail.material.uniforms.time.value = wind;
    const comet = !reduced && age >= .19 && age < .93 && state.active;
    const take = THREE.MathUtils.smoothstep(age, .19, .88);
    const pulseAge = age - 1.71;
    const turn = state.switchProgress;
    const ripple = reduced ? -1 : turn >= .42 ? (turn - .42) * .81 : turn < 0 && pulseAge < .69 ? pulseAge : -1;
    this.wave.visible = ripple >= 0;
    if (this.wave.visible) {
      const power = Math.max(0, Math.sin(Math.PI * Math.min(1, ripple / .69)));
      this.place(this.wave.position, camera, 0, this.centerY, 6.9);
      this.wave.scale.set((.18 + ripple * 5.6) / Math.max(.78, aspect / 1.51), .14 + ripple * 3.3, 1);
      this.wave.material.opacity = power * .36 * (state.active ? 1 : reveal);
    }
    this.trail.visible = comet || reveal > .03;
    this.trail.material.uniforms.comet.value = Number(comet);
    this.trail.material.uniforms.energy.value = comet ? .94 : reveal * (.62 + Math.max(0, 1 - Math.abs(turn - .42) * 4) * .25);
    const exchange = turn >= 0 ? Math.sin(turn * Math.PI) * .34 : 0;
    for (let i = 0; i < trailCount; i++) {
      const seed = this.seeds[i];
      const travel = comet ? Math.max(0, take - i / trailCount * .30) : 1;
      const arc = Math.sin(Math.PI * travel);
      const phase = i * 2.399 + wind * (.22 + seed * .35);
      const jitter = comet ? i / trailCount * .065 : .21 + seed * (.56 + exchange);
      const cardEdge = !comet && i % 3 === 0 ? this.cardCenters[i % this.cards.length] : undefined;
      const x = cardEdge ? cardEdge.x + Math.cos(phase) * .12
        : THREE.MathUtils.lerp(this.start.x, 0, travel) + arc * .33 + Math.cos(phase) * jitter;
      const y = cardEdge ? cardEdge.y + Math.sin(phase) * .085
        : THREE.MathUtils.lerp(this.start.y, this.centerY + .110, travel) + arc * .17 + Math.sin(phase) * jitter * .55;
      this.place(this.local, camera, x, y, 5.3 + seed * (comet ? .35 : 2.4));
      this.local.toArray(this.cloud, i * 3);
    }
    this.trail.geometry.attributes.position.needsUpdate = true;
    this.halo.visible = !reduced && state.active && age > .19 && age < 1.43;
    if (this.halo.visible) {
      const arc = Math.sin(Math.PI * take);
      this.place(this.halo.position, camera, THREE.MathUtils.lerp(this.start.x, 0, take) + arc * .33,
        THREE.MathUtils.lerp(this.start.y, this.centerY + .11, take) + arc * .17, 5.15);
      this.halo.scale.setScalar(.42 + .40 * THREE.MathUtils.smoothstep(take, .72, 1));
      this.halo.material.opacity = 1 - THREE.MathUtils.smoothstep(age, .90, 1.43);
    }
  }

  dispose() {
    this.disposed = true;
    for (const art of this.archive.values()) {
      art.title.dispose();
      art.cards.forEach(card => card.dispose());
    }
    this.archive.clear();
  }

  private bindArtwork(state: ChristmasGreeting, width: number, height: number) {
    const key = `${state.theme}/${state.locale}`;
    let art = this.archive.get(key);
    if (!art) {
      art = makeArtwork(state.theme, state.locale);
      this.archive.set(key, art);
    }
    if (this.activeArt !== art) {
      this.focused = -1;
      this.layers.forEach(mesh => { mesh.material.uniforms.face.value = art.title; });
      this.cards.forEach((card, i) => {
        const front = card.material[4];
        const back = card.material[5];
        back.color.setRGB(.99, .955, .88);
        front.map = back.map = art.cards[i];
        front.needsUpdate = back.needsUpdate = true;
      });
      this.activeArt = art;
    }
    this.lastWidth = width;
    this.lastHeight = height;
    this.theme = state.theme;
    this.locale = state.locale;
    const targets = new Float32Array(art.pixels.length);
    for (let i = 0; i < targets.length; i += 2) {
      targets[i] = art.pixels[i] * this.halfX;
      targets[i + 1] = art.pixels[i + 1] * this.halfY + this.centerY;
    }
    this.sendTargets(targets);
  }

  private place(point: THREE.Vector3, camera: THREE.PerspectiveCamera, x: number, y: number, depth: number) {
    const p = camera.projectionMatrix.elements;
    point.set((x + p[8]) * depth / p[0], (y + p[9]) * depth / p[5], -depth);
  }
}
