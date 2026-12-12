import * as THREE from 'three';
import { palette, randomGenerator, TAU, treeRadius, TREE_TOP } from './geometry';

const pointVertex = /* glsl */ `
  attribute vec3 scattered;
  attribute vec3 shade;
  attribute float size;
  attribute float phase;
  attribute float escape;
  attribute vec2 greetingTarget;
  uniform float time;
  uniform float spread;
  uniform float pointScale;
  uniform float wake;
  uniform float energy;
  uniform vec2 hand;
  uniform float greeting;
  varying vec3 vShade;
  varying float vPhase;
  varying float vDepth;
  varying float vGreeting;
  void main() {
    float outward = .11 * spread + .89 * smoothstep(.25 + phase * .10,.76 + phase * .10,spread);
    float bough = .27 * spread + .73 * smoothstep(.12,.84,spread);
    vec3 orbit = scattered;
    float turn = time * (.026 + phase * .062) * (phase < .48 ? -1. : 1.);
    mat2 spin = mat2(cos(turn),-sin(turn),sin(turn),cos(turn));
    orbit.xz = mix(orbit.xz, spin * orbit.xz, escape);
    orbit.y += escape * sin(turn * 1.7 + phase * 22.) * (.29 + phase * .66);
    vec3 p = mix(position, orbit, mix(bough,outward,escape));
    float pulse = sin(time * 17. - p.y * 3. + phase * 4.);
    p.x += sin(time * .64 + phase * 6.28) * (.018 + escape * spread * .15 + wake * .03);
    p.z += cos(time * .7 + phase * 6.28) * (spread * .08 + wake * .044);
    p.y += sin(time * .96 + phase * 12.0) * spread * .12 + wake * pulse * .065;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vec4 clip = projectionMatrix * mv;
    vec2 screen = clip.xy / max(clip.w, .1);
    vec2 away = screen - hand;
    float proximity = exp(-dot(away, away) * 32.);
    float wave = sin(time * 7. + phase * 8.) * .35 + .65;
    clip.xy += away * proximity * wave * clip.w * .38;
    float gather = smoothstep(.08 + phase * .12,.83 + phase * .16,greeting);
    if (gather > 0.) {
      float curve = sin(gather * 3.14159);
      vec2 bow = vec2(cos(phase * 19.), sin(phase * 19.)) * curve * (.05 + escape * .13);
      clip.xy = mix(clip.xy / max(.1,clip.w), greetingTarget, gather) * clip.w + bow * clip.w;
      clip.z = mix(clip.z,-clip.w * .88,gather * gather);
    }
    gl_Position = clip;
    float originalSize = clamp(size * pointScale * (1. + .27 * wake * pulse + energy * .12) / max(1., -mv.z), .76, 15.);
    gl_PointSize = mix(originalSize, .9 + phase * 2.6, gather);
    vShade = mix(shade,shade * vec3(1.76,1.18,.65),outward * escape)
      * (1. + proximity * .54 + wake * (.29 + .28 * pulse) + energy * .45);
    vShade = mix(vShade, mix(vec3(.73,.36,.074),vec3(1.13,.85,.46),phase),gather);
    vGreeting = gather;
    vPhase = phase;
    vDepth = -mv.z;
  }
`;

const pointFragment = /* glsl */ `
  uniform float time;
  uniform float spread;
  uniform bool sparks;
  uniform float greeting;
  varying vec3 vShade;
  varying float vPhase;
  varying float vDepth;
  varying float vGreeting;
  void main() {
    vec2 xy = gl_PointCoord * 2. - 1.;
    float angle = vPhase * 12.;
    vec2 q = mat2(cos(angle), -sin(angle), sin(angle), cos(angle)) * xy;
    float radius = length(sparks ? xy : q * vec2(mix(.88,1.,vGreeting),mix(1.95,1.,vGreeting)));
    if (radius > 1.) discard;
    float bell = 1. - smoothstep(.05, 1., radius);
    float shimmer = sin(time * (1.2 + vPhase * 1.6) + vPhase * 48.) * .5 + .5;
    float peak = pow(shimmer, 5.);
    float alpha = sparks ? bell * (.36 + peak * .51) : bell * (.66 + shimmer * .27);
    vec3 color = vShade * (sparks ? (.72 + peak * .9 + spread * .2) : (.91 + shimmer * .15));
    color += (sparks ? vec3(.68,.39,.14) * pow(bell, 5.) * .65 : vec3(0.));
    float textFade = 1. - smoothstep(.71,1.,greeting);
    gl_FragColor = vec4(color, alpha * textFade * (1. - smoothstep(31., 55., vDepth)));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export class ParticleSystem {
  readonly group = new THREE.Group();
  private readonly uniforms = {
    time: { value: 0 },
    spread: { value: 0 },
    wake: { value: 0 },
    energy: { value: 0 },
    pointScale: { value: 950 },
    hand: { value: new THREE.Vector2(9, 9) },
    greeting: { value: 0 },
  };
  private readonly foliage: THREE.BufferGeometry;
  private readonly lights: THREE.BufferGeometry;

  constructor(lean: boolean) {
    this.foliage = this.makeFoliage(lean ? 11_000 : 24_500);
    this.lights = this.makeLights(lean ? 1_450 : 3_250);
    this.group.add(this.makePoints(this.foliage, false), this.makePoints(this.lights, true));
  }

  update(time: number, spread: number, pointScale: number, hand: THREE.Vector2, wake: number, energy = spread) {
    this.uniforms.time.value = time;
    this.uniforms.spread.value = spread;
    this.uniforms.wake.value = wake;
    this.uniforms.energy.value = energy;
    this.uniforms.pointScale.value = pointScale;
    this.uniforms.hand.value.copy(hand);
  }

  setQuality(fraction: number) {
    this.foliage.setDrawRange(0, Math.floor(this.foliage.getAttribute('position').count * fraction));
    this.lights.setDrawRange(0, Math.floor(this.lights.getAttribute('position').count * fraction));
  }

  setGreeting(amount: number) { this.uniforms.greeting.value = amount; }

  setGreetingTargets(points: Float32Array) {
    const random = randomGenerator(91843);
    for (const geometry of [this.foliage, this.lights]) {
      const target = geometry.getAttribute('greetingTarget');
      for (let index = 0; index < target.count; index++) {
        const sample = Math.floor(random() * (points.length / 2)) * 2;
        target.setXY(index, points[sample], points[sample + 1]);
      }
      target.needsUpdate = true;
    }
  }

  private makePoints(geometry: THREE.BufferGeometry, sparks: boolean) {
    geometry.setAttribute('greetingTarget', new THREE.BufferAttribute(
      new Float32Array(geometry.getAttribute('position').count * 2), 2).setUsage(THREE.DynamicDrawUsage));
    const material = new THREE.ShaderMaterial({
      uniforms: { ...this.uniforms, sparks: { value: sparks } },
      vertexShader: pointVertex,
      fragmentShader: pointFragment,
      transparent: true,
      depthWrite: false,
      blending: sparks ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    const points = new THREE.Points(geometry, material);
    points.frustumCulled = false;
    if (sparks) points.renderOrder = 3;
    return points;
  }

  private makeFoliage(count: number) {
    const random = randomGenerator(482901);
    const greens = palette(0x123b24, 0x195838, 0x16784f, 0x2b9165, 0x51a876, 0x83b988, 0xaebd78);
    return this.makeGeometry(count, (index) => {
      const tier = Math.floor(Math.pow(random(), 1.44) * 11);
      const layerHeight = .42 + tier * .497;
      const radius = treeRadius(layerHeight);
      const branchCount = 17 - Math.floor(tier * .88);
      const branch = Math.floor(random() * branchCount);
      const branchAngle = branch / branchCount * TAU + tier * .62;
      const along = Math.pow(random(), .59);
      const cluster = Math.floor(random() * 5) - 2;
      const angle = branchAngle + cluster * .051 + (random() - .5) * (.13 + .36 * (1 - along));
      const radial = radius * (.10 + .91 * along) * (.84 + .29 * random());
      const arch = Math.sin(along * Math.PI) * (.1 + radius * .071);
      const loft = (random() - .5) * (.13 + .31 * (1 - along));
      let height = layerHeight + arch + loft + (1 - along) * .23;
      let r = radial;
      let theta = angle;
      const detail = random();
      if (detail > .91) {
        height = .36 + random() * 5.52;
        r = treeRadius(height) * (.43 + random() * .62);
        theta = random() * TAU;
      }
      const outer = random();
      const green = greens[Math.min(greens.length - 1, Math.floor(outer * outer * (2.6 + along * 4.7)))];
      const escaping = random() < .47;
      const spreadRadius = escaping ? 1.6 + Math.pow(random(), .64) * 4.69 : r * (1.05 + random() * .21);
      const spreadTheta = theta + (escaping ? (random() - .5) * 1.95 : .11 * Math.sin(height * 1.5));
      return {
        x: r * Math.cos(theta), y: height, z: r * Math.sin(theta),
        dx: spreadRadius * Math.cos(spreadTheta),
        dy: escaping ? height * .59 + 1.11 + (random() - .5) * 2.17 + .64 * Math.sin(spreadTheta) : height + .27 * Math.sin(theta),
        dz: spreadRadius * Math.sin(spreadTheta) * (escaping ? .76 : 1),
        color: green,
        size: (.014 + random() * .046) * (index % 17 === 0 ? 1.5 : 1),
        phase: random(),
        escape: Number(escaping),
      };
    });
  }

  private makeLights(count: number) {
    const random = randomGenerator(8025);
    const colors = palette(0xe8ac5d, 0xffc678, 0xffd99b, 0xffe8c5, 0xd29479, 0xa82439, 0x82cce1);
    return this.makeGeometry(count, (index) => {
      const strand = index % 4 === 0;
      const u = index / count;
      const fall = Math.sin(u * TAU * 39) * .064;
      const height = strand ? .42 + u * 5.24 + fall : .29 + Math.pow(random(), 1.18) * 5.57;
      const theta = strand ? .42 + u * TAU * 7.63 + fall : random() * TAU;
      const r = treeRadius(height) * (strand ? 1.047 : .7 + random() * .48);
      const escape = random() < (strand ? .52 : .71) ? 1 : 0;
      const end = escape ? 2.06 + random() * 4.35 : r * (1.07 + random() * .24);
      const tint = colors[Math.floor(random() * colors.length)];
      return {
        x: Math.cos(theta) * r, y: height, z: Math.sin(theta) * r,
        dx: Math.cos(theta + .12) * end,
        dy: (escape ? height * .67 + .93 : height) + (random() - .5) * (escape ? 2.73 : .44),
        dz: Math.sin(theta + .12) * end * (escape ? .72 : 1),
        color: tint,
        size: strand ? .027 + random() * .024 : index % 17 === 0 ? .064 + random() * .042 : .008 + random() * .027,
        phase: random(),
        escape,
      };
    });
  }

  private makeGeometry(count: number, sample: (index: number) => {
    x: number; y: number; z: number; dx: number; dy: number; dz: number;
    color: THREE.Color; size: number; phase: number; escape: number;
  }) {
    const positions = new Float32Array(count * 3);
    const spreadPositions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);
    const escaped = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const p = sample(i);
      const offset = i * 3;
      positions[offset] = p.x;
      positions[offset + 1] = p.y;
      positions[offset + 2] = p.z;
      spreadPositions[offset] = p.dx;
      spreadPositions[offset + 1] = p.dy;
      spreadPositions[offset + 2] = p.dz;
      p.color.toArray(colors, offset);
      sizes[i] = p.size;
      phases[i] = p.phase;
      escaped[i] = p.escape;
    }
    return new THREE.BufferGeometry()
      .setAttribute('position', new THREE.BufferAttribute(positions, 3))
      .setAttribute('scattered', new THREE.BufferAttribute(spreadPositions, 3))
      .setAttribute('shade', new THREE.BufferAttribute(colors, 3))
      .setAttribute('size', new THREE.BufferAttribute(sizes, 1))
      .setAttribute('phase', new THREE.BufferAttribute(phases, 1))
      .setAttribute('escape', new THREE.BufferAttribute(escaped, 1));
  }
}
