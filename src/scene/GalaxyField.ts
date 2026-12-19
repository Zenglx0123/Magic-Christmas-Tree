import * as THREE from 'three';
import { FontLoader } from 'three/addons/loaders/FontLoader.js';
import { TextGeometry } from 'three/addons/geometries/TextGeometry.js';
import { galaxyOrbitScale, randomGenerator, TAU } from './geometry';
import type { ExpansionVisualController } from './ExpansionVisualController';

const orbitVertex = /* glsl */ `
  varying vec2 along;
  void main() {
    along = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
  }`;
const orbitFragment = /* glsl */ `
  varying vec2 along;
  uniform float time;
  uniform float phase;
  uniform float spread;
  uniform float haze;
  uniform vec3 tint;
  void main() {
    float stream = pow(.5 + .5 * cos(along.x * 18.85 + phase - time * (1.08 + phase*.06)), 6.);
    float soft = .57 + .43 * cos((along.y-.5)*6.28);
    float trace = .25 + .75 * smoothstep(.07,.15,abs(sin(along.x*(110. + phase*32.))));
    float glow = (haze > .5 ? .10 : .60) * (.22 + spread * .78);
    gl_FragColor = vec4(tint * (1.08 + stream * .71), glow * trace * soft * (.52 + stream * .53));
    #include <colorspace_fragment>
  }`;

type Orbit = { frame: THREE.Group; strokes: THREE.ShaderMaterial[]; small: number; large: number; level: number; tilt: number; speed: number };
type Word = { mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>; radius: number; height: number; angle: number; phase: number };

export class GalaxyField {
  readonly group = new THREE.Group();
  readonly background = new THREE.Group();
  private readonly dust: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly sky: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly orbits: Orbit[] = [];
  private readonly words: Word[] = [];
  private readonly wordOrientation = new THREE.Quaternion();
  private readonly cameraOrientation = new THREE.Quaternion();
  private orbitTime = 0;
  private disposed = false;

  constructor(lean: boolean) {
    this.sky = this.makeSky(lean ? 490 : 1230);
    this.dust = this.makeDust(lean ? 2480 : 6640);
    this.background.add(this.sky);
    this.group.add(this.dust);

    const radii = [[2.84, 6.48], [2.77, 6.04], [2.53, 5.53], [2.13, 4.64], [2.68, 5.95]];
    radii.forEach(([small, large], index) => {
      const frame = new THREE.Group();
      frame.rotation.order = 'YXZ';
      const strokes = [];
      const tint = new THREE.Color([0xe6b36b, 0xffdd9d, 0x84d5b2, 0xf2bc77, 0x99bdd2][index]);
      for (const glow of [false, true]) {
        const shader = new THREE.ShaderMaterial({
          uniforms: {
            time: { value: 0 }, phase: { value: index * 1.45 }, spread: { value: 0 },
            haze: { value: Number(glow) }, tint: { value: tint },
          },
          vertexShader: orbitVertex, fragmentShader: orbitFragment, transparent: true,
          depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending,
        });
        const tube = new THREE.Mesh(new THREE.TorusGeometry(1, glow ? .008 : .00155, 5, 360), shader);
        tube.frustumCulled = false;
        tube.renderOrder = 3;
        frame.add(tube);
        strokes.push(shader);
      }
      this.orbits.push({ frame, strokes, small, large, level: [.19, 1.54, 2.72, 3.93, 3.33][index],
        tilt: [3,-15,22,17,-29][index] * Math.PI / 180, speed: [.03,-.063,.051,-.042,.06][index] });
      this.group.add(frame);
    });
    void this.loadWords();
  }

  update(time: number, dt: number, spread: number, ratio: number, pointScale: number,
    light: ExpansionVisualController, turbo: number, camera: THREE.PerspectiveCamera) {
    this.orbitTime += dt * (1 + turbo * 1.45);
    const travel = .13 * spread + .87 * THREE.MathUtils.smoothstep(spread, .23, .92);
    const later = THREE.MathUtils.smoothstep(spread, .56, .98);
    // 竖屏（手机/平板竖放）收窄轨道半径，让金色星轨完整落在画面内。
    const orbitScale = galaxyOrbitScale(camera.aspect);
    const portraitBlend = THREE.MathUtils.clamp((.92 - camera.aspect) / .40, 0, 1);
    for (let i = 0; i < this.orbits.length; i++) {
      const { frame, strokes, small, large, level, tilt, speed } = this.orbits[i];
      const r = THREE.MathUtils.lerp(small, large, travel) * orbitScale;
      frame.scale.set(r, r * (1.075 - travel * .21), r);
      frame.position.set(Math.sin(i * 1.58) * .29 * travel * travel, level + travel * (.63 - i * .18), 0);
      frame.rotation.set(-Math.PI / 2 + tilt * (.15 + travel * .85) + Math.sin(time * .66 + i) * travel * .11,
        i * 1.84 + this.orbitTime * speed, Math.sin(time * .33 + i) * travel * .16);
      for (const material of strokes) {
        material.uniforms.time.value = time;
        material.uniforms.spread.value = .11 + travel * .63 + light.orbit * .36 + light.pulse * .14;
      }
    }
    const dust = this.dust.material.uniforms;
    dust.time.value = this.orbitTime;
    dust.spread.value = spread;
    dust.ratio.value = ratio;
    dust.pixelScale.value = pointScale;
    dust.wake.value = light.pulse;
    dust.radiance.value = light.particles;
    this.sky.material.uniforms.time.value = time;
    this.sky.material.uniforms.ratio.value = ratio;
    if (later <= .015 && !this.words.some(({ mesh }) => mesh.visible)) return;
    this.group.getWorldQuaternion(this.wordOrientation).invert();
    this.wordOrientation.multiply(camera.getWorldQuaternion(this.cameraOrientation));
    for (const { mesh, radius, height, angle, phase } of this.words) {
      mesh.visible = later > .015;
      if (!mesh.visible) continue;
      const theta = angle + Math.sin(time * (.12 + phase * .005) + phase) * .27;
      const wordRadius = radius * (1 - portraitBlend * .45);
      mesh.position.set(Math.cos(theta) * wordRadius, height + Math.sin(time * .77 + phase) * .25,
        Math.sin(theta) * wordRadius * .54 - .2);
      mesh.rotation.set(.09 * Math.sin(time * .67 + phase), .24 * Math.sin(theta * 1.6), .09 * Math.cos(theta + phase));
      mesh.quaternion.premultiply(this.wordOrientation);
      mesh.material.opacity = later * (.68 + Math.sin(time * .83 + phase) * .08);
      mesh.scale.setScalar(.85 + later * .15);
    }
  }

  setQuality(fraction: number) {
    this.dust.geometry.setDrawRange(0, Math.floor(this.dust.geometry.getAttribute('position').count * fraction));
    this.sky.geometry.setDrawRange(0, Math.floor(this.sky.geometry.getAttribute('position').count * fraction));
  }

  dispose() {
    this.disposed = true;
  }

  private async loadWords() {
    try {
      const font = await new FontLoader().loadAsync(`${import.meta.env.BASE_URL}fonts/galaxy-letters.typeface.json`);
      if (this.disposed) return;
      const captions = [
        { text: 'LOVE', a: 2.92, h: 3.31, r: 4.76 }, { text: 'JOY', a: .42, h: 5.76, r: 3.74 },
        { text: 'MAGIC', a: 2.14, h: 5.67, r: 3.52 }, { text: 'MEMORIES', a: .28, h: 2.75, r: 5.25 },
        { text: 'CHRISTMAS', a: 3.56, h: 1.52, r: 5.22 },
      ];
      captions.forEach(({ text, a, h, r }, i) => {
        const geometry = new TextGeometry(text, { font, size: i > 2 ? .225 : .29, depth: .032,
          curveSegments: 5, bevelEnabled: true, bevelSize: .0035, bevelThickness: .004, bevelSegments: 2 });
        geometry.center();
        const material = new THREE.MeshStandardMaterial({
          color: 0xffd192, emissive: 0xffa75f, emissiveIntensity: .40, metalness: .57, roughness: .32,
          transparent: true, opacity: 0, depthWrite: false,
        });
        const mesh = new THREE.Mesh(geometry, material);
        mesh.visible = false;
        mesh.renderOrder = 6;
        this.words.push({ mesh, radius: r, height: h, angle: a, phase: i * 1.6 });
        this.group.add(mesh);
      });
    } catch (error) {
      if (!this.disposed) console.warn('Galaxy lettering could not load.', error);
    }
  }

  private makeSky(count: number) {
    const random = randomGenerator(9991);
    const coordinates = new Float32Array(count * 3);
    const seed = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      coordinates[i*3] = (random() - .5) * 124;
      coordinates[i*3+1] = (random() - .5) * 53 + 8;
      coordinates[i*3+2] = -16 - random() * 41;
      seed[i] = random();
    }
    const geometry = new THREE.BufferGeometry()
      .setAttribute('position', new THREE.BufferAttribute(coordinates, 3))
      .setAttribute('seed', new THREE.BufferAttribute(seed, 1));
    const stars = new THREE.Points(geometry, new THREE.ShaderMaterial({
      transparent: true, depthTest: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { time: { value: 0 }, ratio: { value: 1 } },
      vertexShader: /* glsl */ `
        uniform float time;
        uniform float ratio;
        attribute float seed;
        varying float star;
        varying float shimmer;
        void main() {
          vec4 view = modelViewMatrix * vec4(position,1.);
          gl_Position = projectionMatrix * view;
          gl_PointSize = (1.05 + pow(seed,6.) * 3.3) * ratio * clamp(53. / -view.z,.65,1.4);
          star = seed;
          shimmer = .52 + .48 * sin(seed*120. + time*(.32 + seed*1.53));
        }`,
      fragmentShader: /* glsl */ `
        varying float star;
        varying float shimmer;
        void main() {
          vec2 p = gl_PointCoord*2.-1.;
          float spot = 1. - smoothstep(.05,1.,length(p));
          float alpha = spot * (.15 + .5 * shimmer) * (.44 + .44 * star);
          gl_FragColor = vec4(mix(vec3(.20,.36,.48),vec3(.98,.77,.45),star),alpha);
          #include <colorspace_fragment>
        }`,
    }));
    stars.frustumCulled = false;
    stars.renderOrder = -7;
    return stars;
  }

  private makeDust(count: number) {
    const random = randomGenerator(9535);
    const seeds = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      seeds.set([random(), random(), random()], i * 3);
      colors.set([random(), random(), random()], i * 3);
    }
    const geometry = new THREE.BufferGeometry()
      .setAttribute('position', new THREE.BufferAttribute(seeds, 3))
      .setAttribute('detail', new THREE.BufferAttribute(colors, 3));
    const points = new THREE.Points(geometry, new THREE.ShaderMaterial({
      uniforms: {
        time: { value: 0 }, spread: { value: 0 }, wake: { value: 0 },
        ratio: { value: 1 }, pixelScale: { value: 900 }, radiance: { value: 0 },
      },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        attribute vec3 detail;
        uniform float time;
        uniform float spread;
        uniform float wake;
        uniform float radiance;
        uniform float ratio;
        uniform float pixelScale;
        varying vec3 color;
        varying float opacity;
        varying float orb;
        void main() {
          float burst = .1 * spread + .9 * smoothstep(.29 + detail.x*.08,.78 + detail.x*.09,spread);
          float idle = smoothstep(.55,1.,spread);
          float arm = floor(detail.y * 5.0);
          float u = position.x;
          float swirl = u * 5.8 + arm * 1.2566;
          float a = swirl + (position.y - .5) * (.2 + .66*u) + time * (.027 + detail.z*.048) * (arm <= 2. ? 1. : -1.);
          float r = .7 + pow(u,.83) * 5.91 + (position.z-.5)*(.43 + .42*u);
          vec3 galaxy = vec3(cos(a)*r,2.92+sin(a + arm*.64)*r*.33+(detail.x-.5)*2.05,sin(a)*r*.76);
          galaxy.y += (.34 + idle * .3) * sin(time * (.43 + position.z) + position.y * 35. + arm);
          float height = .18 + pow(detail.x,.82)*5.96;
          float packedRadius = .12 + (2.50 - height*.32) * (position.z*.64+.37);
          float packedTheta = detail.z*6.28 + time*(.065+position.z*.067);
          vec3 compact = vec3(cos(packedTheta)*packedRadius,height,sin(packedTheta)*packedRadius);
          vec3 p = mix(compact,galaxy,burst);
          orb = step(.992, position.y);
          p.y += sin(time*1.77 + detail.x*60.) * (.034 + orb*.16);
          vec4 mv = modelViewMatrix * vec4(p,1.);
          gl_Position = projectionMatrix * mv;
          float breath = .64 + .36 * sin(time*(.53 + position.z*1.06) + detail.x*80.);
          color = mix(vec3(.83,.45,.18),vec3(1.,.84,.49),detail.x);
          color = mix(color,vec3(.30,.64,.57),step(.88,detail.z)*.57);
          opacity = (.12 + detail.z*.57) * (.50 + .50*breath) * (.58 + burst*.42 + wake*.33 + radiance*.40);
          gl_PointSize = clamp((.010 + pow(position.y,3.)*.048 + orb*(.22+.15*breath)) *
            pixelScale / max(1., -mv.z), .9, 32.*ratio);
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 color;
        varying float opacity;
        varying float orb;
        void main() {
          vec2 p = gl_PointCoord * 2. - 1.;
          float r = length(p);
          float core = 1. - smoothstep(.02,1.,r);
          float middle = exp(-r*r*3.3);
          float rays = exp(-min(abs(p.x),abs(p.y))*31. - max(abs(p.x),abs(p.y))*4.);
          float alpha = mix(core * core, .24*middle + .64*pow(core,8.) + .22*rays, orb) * opacity;
          gl_FragColor = vec4(color,alpha * (1.-smoothstep(.66,1.,r)));
          #include <colorspace_fragment>
        }`,
    }));
    points.frustumCulled = false;
    points.renderOrder = 4;
    return points;
  }
}
