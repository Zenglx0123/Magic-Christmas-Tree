import * as THREE from 'three';
import { icePendant, snowflakeGeometry, starPendant } from './ChristmasDecorations';
import { ease, randomGenerator, TAU } from './geometry';

type SnowPointKind = 0 | 1 | 2 | 3 | 4;
type SnowPoints = THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
type SnowCrystal = THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial>;

const snowVertex = /* glsl */ `
  attribute vec4 detail;
  uniform float clock, ratio, spread, gust, pulseAge, turbo, phase, focus, strength;
  uniform vec4 frame;
  uniform vec3 memory;
  uniform bool hasMemory;
  uniform int kind;
  varying float opacity, warmth, streak;
  varying vec2 axis;

  float cycleFade(float progress) {
    return smoothstep(0., .065, progress) * (1. - smoothstep(.935, 1., progress));
  }

  void main() {
    float seed = detail.x;
    float variation = detail.y;
    float depthRatio = detail.z;
    float side = position.x < 0. ? -1. : 1.;
    float angle = 6.2831853 * seed;
    float season = clock * (.11 + variation * .29) + angle * 4.;
    vec3 p = position;
    float size = 1.;
    float intensity = 1.;
    streak = 0.;
    warmth = 0.;

    if (kind < 2) {
      bool farSnow = kind == 0;
      float depth = max(5., cameraPosition.z - p.z);
      float halfWidth = max(3.8, depth * frame.x * 1.25);
      float wind = .028 * clock * (variation - .25);
      p.x = (fract((position.x + 1.) * .5 + wind) * 2. - 1.) * halfWidth;
      p.x += depth * frame.z * frame.x + sin(season) * (.22 + variation * .88);
      float height = max(9., 4.1 + depth * frame.y * 1.23);
      float fallSpeed = (farSnow ? .19 : .56) + variation * (farSnow ? .41 : .91);
      float fall = fract(position.y - clock * fallSpeed / height);
      p.y = -.2 + fall * height + sin(season * .83) * .15;
      p.z += cos(season + variation * 34.) * (farSnow ? .45 : .67);
      intensity *= cycleFade(fall);
      float r = length(p.xz);
      vec2 radial = p.xz / max(.12, r);
      float shockRadius = .5 + 13.8 * max(0., pulseAge);
      float wave = exp(-pow((r - shockRadius) / (1.6 + depthRatio), 2.));
      float impulse = gust * wave * (farSnow ? .25 : 1.);
      p.xz += radial * (2.9 * impulse - (1. - spread) * exp(-r * .36) * .24);
      p.y += impulse * (1.2 + variation * 1.25);
      if (!farSnow) {
        float funnelHeight = fract(position.y - clock * (.085 + variation * .038));
        float arm = step(.51, depthRatio);
        float spin = funnelHeight * 11.4 + phase * (.56 + arm * .12) + arm * 3.14;
        spin += cos(season) * .11 + (variation - .5) * .48;
        float orbit = 2.15 + (1. - funnelHeight) * (2.7 + spread * 1.85) + variation * .86;
        vec3 loop = vec3(cos(spin) * orbit, .32 + funnelHeight * 7.9 + variation*.53, sin(spin) * orbit);
        float pull = turbo * smoothstep(.36, .54, detail.w) * .985;
        p = mix(p, loop, pull);
        vec3 tangent = mat3(modelViewMatrix) * vec3(-sin(spin), .13, cos(spin));
        angle = mix(angle, atan(tangent.y, tangent.x), pull);
        streak = pull * (.34 + .44 * seed);
        intensity = mix(intensity, cycleFade(funnelHeight) * (1.04 + seed * .16), pull);
        float memoryDistance = distance(p, memory);
        if (hasMemory && seed > .68) {
          float attraction = focus * (1. - smoothstep(.24, 2.45, memoryDistance)) * .38;
          p = mix(p, memory, attraction);
          intensity *= 1. - focus * (1. - smoothstep(.24, 1.25, memoryDistance)) * .72;
        }
      }
      size = farSnow ? mix(1.48, 3.29, seed * seed) : mix(2.21, 7.20, seed * seed) * (1. + streak * .36);
      intensity *= (farSnow ? .58 : .79) + impulse * .46;
      warmth = impulse * .72 + smoothstep(.78, 1., detail.w) * .34;
    } else if (kind == 2 || kind == 4) {
      bool sparks = kind == 4;
      float life = fract(position.y + clock * (sparks ? .35 + variation * .20 : -.095 - variation * .12));
      float ndcY = mix(-1.20, 1.20, life);
      float sweep = sin(season + variation * 14.);
      float scaleX = sparks
        ? mix(1.26, .39, life) + detail.w * .15
        : abs(position.x) * 1.22 + sweep * (.035 + .17 * variation);
      float ndcX = side * scaleX;
      if (sparks) ndcY = (variation * 2.0 - 1.) + (life - .5) * (side * .54) + sweep * .095;
      else ndcX += gust * side * .26 + turbo * sin(ndcY * 4. + phase * .7) * .16;
      float depth = (sparks ? 2.1 : 1.55) + depthRatio * 5.8 + sin(season) * .28;
      depth -= gust * (sparks ? .32 : .44) * seed;
      p = vec3((ndcX + frame.z) * frame.x, (ndcY + frame.w) * frame.y, -1.) * depth;
      size = sparks ? 4.6 + seed * 10.2 : 4.9 + seed * seed * 11.8;
      streak = sparks ? .84 : .13 + variation * .22 + gust * .20;
      angle = sparks ? .12 - side * .34 : season + angle;
      float outside = smoothstep(.28, .70, abs(ndcX));
      float sparkBurst = gust * smoothstep(.45, 1., seed);
      intensity = cycleFade(life) * mix(.45, 1., outside) * (1. - focus * .87);
      intensity *= sparks ? (spread * .42 + sparkBurst * .65) : (.55 + spread * .32 + gust * .24);
      intensity *= .43 + abs(sin(season + angle)) * .57;
      warmth = sparks ? 1. : .03;
    } else {
      float turn = angle + clock * (.08 + variation * .17) + phase * .23;
      float radius = (.9 + 6.4 * depthRatio) * (.79 + spread * .39 + gust * .42);
      p = vec3(cos(turn) * radius, .04 + detail.w * .50, sin(turn) * radius);
      p.y += sin(season + detail.w * 40.) * (.065 + gust * .24);
      p.x += sin(season + angle) * .35;
      size = mix(1.6, 4.4, seed * seed);
      warmth = variation * .69 + gust * .31;
      intensity = (.46 + gust * .29) * (1. - focus * .24);
    }

    vec4 view = modelViewMatrix * vec4(p, 1.);
    float perspective = (kind == 2 || kind == 4)
      ? clamp(sqrt(3.8 / max(1., -view.z)), .66, 1.65)
      : clamp(sqrt(15. / max(1., -view.z)), .59, 1.68);
    gl_Position = projectionMatrix * view;
    gl_PointSize = clamp(size * ratio * perspective, 1., 31.);
    opacity = intensity * strength * (.62 + .38 * seed);
    axis = vec2(cos(angle), sin(angle));
  }`;

const snowFragment = /* glsl */ `
  varying float opacity, warmth, streak;
  varying vec2 axis;
  void main() {
    vec2 sprite = gl_PointCoord * 2. - 1.;
    vec2 uv = vec2(dot(sprite, axis), dot(sprite, vec2(-axis.y, axis.x)));
    uv.y /= mix(.92, .17, min(1., streak));
    float r = length(uv);
    float center = 1. - smoothstep(.12, .80, r);
    float feathers = exp(-r*r*4.) * (1. - smoothstep(.70, 1.0, r));
    float alpha = opacity * (.69 * center + .31 * feathers);
    vec3 ice = mix(vec3(.37, .64, .74), vec3(.91, .99, 1.), center);
    vec3 gold = mix(vec3(.91, .46, .09), vec3(1., .82, .39), center);
    gl_FragColor = vec4(mix(ice, gold, warmth), alpha);
    #include <colorspace_fragment>
  }`;

const iceVertex = /* glsl */ `
  varying vec3 surfaceNormal, eye;
  void main() {
    vec3 point = position;
    vec3 direction = normal;
    #ifdef USE_INSTANCING
      point = (instanceMatrix * vec4(point, 1.)).xyz;
      direction = mat3(instanceMatrix) * direction;
    #endif
    vec4 view = modelViewMatrix * vec4(point, 1.);
    surfaceNormal = normalize(normalMatrix * direction);
    eye = -view.xyz;
    gl_Position = projectionMatrix * view;
  }`;

const iceFragment = /* glsl */ `
  uniform float strength;
  uniform float greeting;
  varying vec3 surfaceNormal, eye;
  void main() {
    vec3 n = normalize(surfaceNormal);
    vec3 e = normalize(eye);
    float frost = pow(1. - clamp(abs(dot(n, e)), 0., 1.), 1.26);
    float shine = pow(abs(dot(n, normalize(vec3(-.61, .83, .46)))), 5.);
    vec3 sheen = mix(vec3(.29, .63, .72), vec3(.87, .96, 1.), .46 * frost + .54 * shine);
    sheen += vec3(.26, .18, .075) * frost * shine;
    sheen += greeting * vec3(.22,.16,.075) * pow(frost, 2.) * (.38 + .62 * shine);
    gl_FragColor = vec4(sheen, strength * (.49 + .28 * frost + .20 * shine));
    #include <colorspace_fragment>
  }`;

const mistFragment = /* glsl */ `
  uniform float clock, strength, offset;
  varying vec2 vUv;

  float randomCell(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float noise(vec2 p) {
    vec2 cell = floor(p);
    vec2 f = fract(p);
    f = f * f * (3. - 2. * f);
    return mix(
      mix(randomCell(cell), randomCell(cell + vec2(1, 0)), f.x),
      mix(randomCell(cell + vec2(0, 1)), randomCell(cell + vec2(1, 1)), f.x),
      f.y
    );
  }

  void main() {
    vec2 p = vUv * 2. - 1.;
    float wind = clock * (.19 + offset * .06);
    vec2 samplePoint = vec2(p.x * 4.2 + wind, p.y * 1.8 - wind * .22 + offset * 6.);
    float curl = noise(samplePoint * .73) * .55 + noise(samplePoint * 2.35) * .27;
    curl += noise(samplePoint * 4.5 + vec2(-wind * 1.2, 1.)) * .18;
    float body = 1. - smoothstep(.07, .96, abs(p.y + (curl - .5) * .78));
    float cover = 1. - smoothstep(.06, .99, abs(p.x));
    float alpha = body * cover * smoothstep(.08, .88, curl) * strength;
    float illuminated = exp(-p.x*p.x*3.2) * (1. - smoothstep(.25, 1.0, vUv.y));
    vec3 tint = mix(vec3(.27, .54, .61), vec3(.74, .76, .58), illuminated * .70);
    gl_FragColor = vec4(tint, alpha);
    #include <colorspace_fragment>
  }`;

const planeVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
  }`;

interface CrystalSeed {
  phase: number;
  size: number;
  drop: number;
  speed: number;
  depth: number;
  side: number;
  lane: number;
}

interface Flyby {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
  period: number;
  phase: number;
  side: number;
  altitude: number;
  depth: number;
  size: number;
  curve: number;
  arc: number;
}

function makePoints(name: string, kind: SnowPointKind, count: number) {
  const random = randomGenerator(764 + kind * 19);
  const position = new Float32Array(count * 3);
  const detail = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    position[3 * i] = random() * 2 - 1;
    position[3 * i + 1] = random();
    position[3 * i + 2] = kind === 0 ? -28 + random() * 17 : -10 + random() * 18;
    for (let channel = 0; channel < 4; channel++) detail[4 * i + channel] = random();
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geometry.setAttribute('detail', new THREE.BufferAttribute(detail, 4));
  const material = new THREE.ShaderMaterial({
    uniforms: {
      clock: { value: 0 }, ratio: { value: 1 }, spread: { value: 0 }, gust: { value: 0 },
      pulseAge: { value: -1 }, turbo: { value: 0 }, phase: { value: 0 }, focus: { value: 0 },
      strength: { value: 1 },
      frame: { value: new THREE.Vector4() }, memory: { value: new THREE.Vector3() },
      hasMemory: { value: false }, kind: { value: kind },
    },
    vertexShader: snowVertex,
    fragmentShader: snowFragment,
    transparent: true,
    depthWrite: false,
  });
  const points = new THREE.Points(geometry, material);
  points.name = name;
  points.frustumCulled = false;
  points.renderOrder = kind === 2 || kind === 4 ? 10 : 5;
  return points;
}

function iceMaterial(strength: number) {
  return new THREE.ShaderMaterial({
    uniforms: { strength: { value: strength }, greeting: { value: 0 } }, vertexShader: iceVertex, fragmentShader: iceFragment,
    transparent: true, depthWrite: false,
  });
}

function makeCrystals(name: string, geometry: THREE.BufferGeometry, count: number, seed: number) {
  const random = randomGenerator(seed);
  const flakes = new THREE.InstancedMesh(geometry, iceMaterial(.82), count);
  flakes.name = name;
  flakes.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  flakes.frustumCulled = false;
  flakes.renderOrder = 8;
  const seeds: CrystalSeed[] = [];
  for (let i = 0; i < count; i++) {
    seeds.push({
      phase: random() * TAU, size: random(), drop: random(), speed: random(),
      depth: random(), side: i % 2 === 0 ? -1 : 1, lane: random(),
    });
  }
  return { flakes, seeds };
}

function makeRibbonGeometry() {
  const ribbon = new THREE.PlaneGeometry(1, 1, 32, 4);
  const points = ribbon.attributes.position;
  for (let i = 0; i < points.count; i++) {
    const u = points.getX(i) + .5;
    const v = points.getY(i);
    const bend = -1.12 + u * 2.45;
    const taper = .10 + .90 * Math.pow(Math.sin(u * Math.PI), .62);
    points.setXYZ(i,
      .91 * (Math.cos(bend) - .65) + v * taper * .23 * Math.cos(bend + u * .70),
      (u - .5) * 1.17 + v * taper * .18 * Math.sin(bend + .90),
      .68 * Math.sin(bend) + v * taper * .19 * Math.sin(u * 4.15),
    );
  }
  ribbon.computeVertexNormals();
  return ribbon;
}

export class WinterSnowfall {
  readonly group = new THREE.Group();
  private readonly foreground = new THREE.Group();
  private readonly points: SnowPoints[];
  private readonly mists: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>[] = [];
  private readonly middle: { flakes: SnowCrystal; seeds: CrystalSeed[] };
  private readonly near: { flakes: SnowCrystal; seeds: CrystalSeed[] };
  private readonly flybys: Flyby[] = [];
  private readonly transform = new THREE.Object3D();
  private readonly frame = new THREE.Vector4();
  private clock = 0;
  private vortexPhase = 0;
  private lastSpread = 0;
  private charge = 0;
  private quality = 1;

  constructor(lean: boolean) {
    this.group.name = 'Five layer winter snowfall';
    this.foreground.name = 'Camera-space snow and passing ornaments';
    this.points = [
      makePoints('Far snowfall', 0, lean ? 1600 : 3850),
      makePoints('Main snowfall', 1, lean ? 1040 : 2250),
      makePoints('Close drifting flakes', 2, lean ? 58 : 126),
      makePoints('Low drifting snow dust', 3, lean ? 170 : 370),
      makePoints('Gold streaks crossing the camera', 4, lean ? 22 : 49),
    ];
    this.group.add(this.points[0], this.points[1], this.points[3], this.foreground);
    this.foreground.add(this.points[2], this.points[4]);
    const geometry = snowflakeGeometry();
    this.middle = makeCrystals('Mid-distance beveled snowflakes', geometry, lean ? 14 : 29, 526);
    this.near = makeCrystals('Foreground beveled snowflakes', geometry, lean ? 7 : 15, 719);
    this.group.add(this.middle.flakes);
    this.foreground.add(this.near.flakes);
    this.addMist(lean);
    this.addFlybys();
  }

  setQuality(fraction: number) {
    this.quality = THREE.MathUtils.clamp(fraction, .3, 1);
    for (const points of this.points) {
      points.geometry.setDrawRange(0, Math.ceil(points.geometry.attributes.position.count * this.quality));
    }
    this.middle.flakes.count = Math.ceil(this.middle.seeds.length * Math.max(.52, this.quality));
    this.near.flakes.count = Math.ceil(this.near.seeds.length * Math.max(.64, this.quality));
  }

  update(time: number, dt: number, camera: THREE.PerspectiveCamera, ratio: number, spread: number,
    pulseAge: number, turbo: number, focus: number, memoryPosition: THREE.Vector3 | null, reduced: boolean, greeting = 0) {
    this.clock += dt * (reduced ? .22 : 1);
    this.vortexPhase += dt * turbo * (reduced ? .45 : 3.2);
    const spreadRate = (spread - this.lastSpread) / Math.max(dt, .001);
    this.charge = ease(this.charge, THREE.MathUtils.clamp(spreadRate * .36, 0, .35), 6.5, dt);
    this.lastSpread = spread;
    const age = Math.max(0, pulseAge);
    const shock = pulseAge < 0 || reduced ? 0
      : THREE.MathUtils.smoothstep(age, 0, .105) * (1 - THREE.MathUtils.smoothstep(age, .52, 1.43));
    const gust = shock + (reduced ? 0 : this.charge);
    const projection = camera.projectionMatrix.elements;
    this.frame.set(1 / projection[0], 1 / projection[5], projection[8], projection[9]);
    this.foreground.position.copy(camera.position);
    this.foreground.quaternion.copy(camera.quaternion);

    for (const points of this.points) {
      const uniforms = points.material.uniforms;
      uniforms.clock.value = this.clock;
      uniforms.ratio.value = ratio;
      uniforms.spread.value = spread;
      uniforms.gust.value = gust;
      uniforms.pulseAge.value = pulseAge;
      uniforms.turbo.value = turbo;
      uniforms.phase.value = this.vortexPhase;
      uniforms.focus.value = focus;
      uniforms.strength.value = .91 + spread * .14 + gust * .18 + greeting * .17;
      uniforms.frame.value.copy(this.frame);
      uniforms.hasMemory.value = memoryPosition !== null;
      if (memoryPosition) uniforms.memory.value.copy(memoryPosition);
    }

    this.middle.flakes.material.uniforms.greeting.value = this.near.flakes.material.uniforms.greeting.value = greeting;
    this.updateCrystals(this.middle, false, spread, gust, age, turbo, focus);
    this.updateCrystals(this.near, true, spread, gust, age, turbo, focus);
    for (let i = 0; i < this.mists.length; i++) {
      const mist = this.mists[i];
      const uniforms = mist.material.uniforms;
      uniforms.clock.value = this.clock;
      uniforms.strength.value = (.17 + spread * .055 + gust * .070) * (1 - focus * .37);
      mist.position.x = Math.sin(this.clock * (.085 + i * .022) + i * 3.2) * (.59 + i * .19);
      mist.scale.x = 1 + spread * .26 + gust * .13;
    }
    this.updateFlybys(reduced ? this.clock : time, spread, focus, reduced);
  }

  private addMist(lean: boolean) {
    for (let i = 0; i < (lean ? 2 : 3); i++) {
      const mist = new THREE.Mesh(
        new THREE.PlaneGeometry(12.6 - i * 1.2, 1.62 - i * .22),
        new THREE.ShaderMaterial({
          uniforms: { clock: { value: 0 }, strength: { value: .15 }, offset: { value: i / 2 } },
          vertexShader: planeVertex, fragmentShader: mistFragment,
          transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
        }),
      );
      mist.name = 'Low ground snow mist';
      mist.position.set(0, .36 + i * .035, -3.7 + i * 3.55);
      mist.rotation.x = -.11 - i * .22;
      mist.renderOrder = 4;
      this.group.add(mist);
      this.mists.push(mist);
    }
  }

  private updateCrystals(layer: { flakes: SnowCrystal; seeds: CrystalSeed[] }, nearCamera: boolean,
    spread: number, gust: number, age: number, turbo: number, focus: number) {
    const { flakes, seeds } = layer;
    flakes.material.uniforms.strength.value = (nearCamera ? .82 : .72) * (1 - focus * (nearCamera ? .82 : .51));
    for (let i = 0; i < flakes.count; i++) {
      const seed = seeds[i];
      const drift = seed.phase + this.clock * (.30 + seed.speed * .63);
      const progress = THREE.MathUtils.euclideanModulo(seed.drop - this.clock *
        (nearCamera ? .085 + seed.speed * .105 : .052 + seed.speed * .055), 1);
      const lifetime = THREE.MathUtils.smoothstep(progress, 0, .075)
        * (1 - THREE.MathUtils.smoothstep(progress, .925, 1));
      const rotor = seed.phase + this.vortexPhase * (.25 + seed.side * .075);
      if (nearCamera) {
        const ndcX = seed.side * (.43 + seed.lane * .69 + gust * .17)
          + Math.sin(drift) * .13 + turbo * Math.sin(rotor) * .21;
        const ndcY = -1.10 + progress * 2.20;
        const depth = 2.55 + seed.depth * 4.4 + Math.cos(drift) * .55 - gust * .31;
        this.positionInCamera(this.transform, ndcX, ndcY, depth);
      } else {
        const radius = 1.6 + seed.depth * (6.6 + spread * 2.1);
        const wave = gust * Math.exp(-Math.pow((radius - .5 - age * 13.8) / 2.4, 2));
        const turn = seed.phase + this.clock * (.06 + seed.speed * .09);
        const direction = turn + turbo * Math.sin(rotor) * .44;
        const range = radius + wave * 2.7;
        this.transform.position.set(
          Math.cos(direction) * range + Math.sin(drift) * .43,
          .18 + progress * (8.3 + seed.depth * 2.4) + Math.sin(drift) * .16 + wave * 1.25,
          Math.sin(direction) * range + Math.cos(drift) * .66,
        );
      }
      const width = nearCamera ? .033 + seed.size * seed.size * .116 : .050 + seed.size * .16;
      this.transform.rotation.set(
        .52 * Math.sin(drift * .71) + seed.depth * .48,
        .91 * Math.cos(drift * .78 + seed.lane) + turbo * .42,
        seed.phase + this.clock * (.18 + seed.speed * .61) * seed.side,
      );
      this.transform.scale.setScalar(Math.max(.0001, width * lifetime * (1 - focus * (nearCamera ? .55 : .13))));
      this.transform.updateMatrix();
      flakes.setMatrixAt(i, this.transform.matrix);
    }
    flakes.instanceMatrix.needsUpdate = true;
  }

  private positionInCamera(object: THREE.Object3D, x: number, y: number, depth: number) {
    object.position.set((x + this.frame.z) * this.frame.x * depth, (y + this.frame.w) * this.frame.y * depth, -depth);
  }

  private addFlybys() {
    const gold = () => new THREE.MeshStandardMaterial({
      color: 0xffd58f, roughness: .32, metalness: .56, emissive: 0xf09836, emissiveIntensity: .23,
      transparent: true, depthWrite: false,
    });
    const star = new THREE.Mesh(starPendant('solid'), gold());
    star.name = 'Gold star passing the left edge';
    const crystal = new THREE.Mesh(icePendant(), iceMaterial(.89));
    crystal.name = 'Faceted ice crystal near the right edge';
    const ornament = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 12), gold());
    ornament.name = 'Wine-red bauble passing the left edge';
    ornament.material.color.set(0xba3c55);
    ornament.material.emissive.set(0x5b111c);
    ornament.material.emissiveIntensity = .44;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(.25, .32, .18, 10), gold());
    cap.position.y = .98;
    ornament.add(cap);
    const ribbonMaterial = gold();
    ribbonMaterial.color.set(0xdda350);
    ribbonMaterial.side = THREE.DoubleSide;
    ribbonMaterial.forceSinglePass = true;
    ribbonMaterial.emissiveIntensity = .42;
    const ribbon = new THREE.Mesh(makeRibbonGeometry(), ribbonMaterial);
    ribbon.name = 'Close champagne ribbon arc';
    this.flybys.push(
      { mesh: star, period: 14, phase: .19, side: -1, altitude: .28, depth: 3.10, size: .084, curve: .8, arc: .37 },
      { mesh: crystal, period: 12, phase: .31, side: 1, altitude: -.03, depth: 2.95, size: .156, curve: -1.18, arc: .30 },
      { mesh: ornament, period: 19, phase: .80, side: -1, altitude: -.31, depth: 3.40, size: .087, curve: .56, arc: .33 },
      { mesh: ribbon, period: 18, phase: .13, side: 1, altitude: .39, depth: 2.86, size: .31, curve: -.78, arc: .22 },
    );
    for (const flyby of this.flybys) {
      flyby.mesh.renderOrder = 9;
      this.foreground.add(flyby.mesh);
    }
  }

  private updateFlybys(time: number, spread: number, focus: number, reduced: boolean) {
    for (let i = 0; i < this.flybys.length; i++) {
      const flyby = this.flybys[i];
      const t = (time / flyby.period + flyby.phase) % 1;
      const pass = t / (.46 + flyby.arc * .20);
      const fade = THREE.MathUtils.smoothstep(pass, 0, .18)
        * (1 - THREE.MathUtils.smoothstep(pass, .79, 1));
      const visibility = fade * THREE.MathUtils.smoothstep(spread, .27, .68) * (1 - focus * .98);
      flyby.mesh.visible = visibility > .025 && !reduced && (i !== 3 || this.quality > .48);
      if (!flyby.mesh.visible) continue;
      const angle = pass * Math.PI;
      const depth = flyby.depth + .62 * Math.cos(angle) + .32 * Math.sin(angle * 2);
      const x = flyby.side * (1.13 - Math.sin(angle) * flyby.arc * 1.47 + .055 * Math.sin(angle * 4.2));
      const y = flyby.altitude + (pass - .5) * flyby.curve + Math.sin(angle * 2.2) * .14;
      this.positionInCamera(flyby.mesh, x, y, depth);
      flyby.mesh.rotation.set(.31 + pass * 1.83, flyby.side * (.54 + pass * 3.3), flyby.side * (.55 + pass * 1.65));
      if (i === 0) flyby.mesh.rotation.set(.30 * Math.sin(angle * 2), .65 * Math.cos(angle), -.31 + pass * .98);
      flyby.mesh.scale.setScalar(flyby.size);
      const material = flyby.mesh.material;
      if (material instanceof THREE.ShaderMaterial) material.uniforms.strength.value = visibility * .82;
      else material.opacity = visibility * (i === 3 ? .53 : .88);
      if (i === 2) {
        const cap = flyby.mesh.children[0];
        if (cap instanceof THREE.Mesh) cap.material.opacity = material.opacity;
      }
    }
  }
}
