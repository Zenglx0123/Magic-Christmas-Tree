import * as THREE from 'three';
import {
  bellHardware, bellShell, candyCaneGeometry, candyCaneMaterial, icePendant, satinBowGeometry,
  satinMaterial, snowflakeGeometry, starPendant,
} from './ChristmasDecorations';
import { palette, randomGenerator, TAU, treeRadius } from './geometry';
export { starOutline } from './ChristmasDecorations';

type Kind = 'bauble' | 'glass' | 'orb' | 'flake' | 'crystal' | 'star' | 'bow' | 'cane' | 'bell';
type Placement = {
  angle: number; height: number; radius: number; size: number; phase: number; orbit: number;
  inclination: number; speed: number; turn: number; kind: Kind;
};
type Anchor = { angle: number; height: number; size: number };
type Surface = THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial;
type Batch = {
  mesh: THREE.InstancedMesh<THREE.BufferGeometry, Surface>; items: Placement[]; hardware?: THREE.InstancedMesh;
  reflection: number; emission: number;
};
type Decoration = {
  name: string; kind: Kind; geometry: THREE.BufferGeometry; material: Surface; count: number;
  colors?: number[]; anchors?: Anchor[]; hardware?: boolean;
};

function reflective(color: number, metalness: number, roughness: number, intensity: number) {
  return new THREE.MeshStandardMaterial({
    color, metalness, roughness, envMapIntensity: intensity, emissive: 0x805415, emissiveIntensity: .04,
  });
}

function glass(color: number, opacity: number) {
  return new THREE.MeshPhysicalMaterial({
    color, metalness: .10, roughness: .20, transparent: true, opacity, side: THREE.DoubleSide,
    forceSinglePass: true, depthWrite: false, clearcoat: 1, clearcoatRoughness: .12, envMapIntensity: 1.45,
    emissive: 0x3c8188, emissiveIntensity: .045,
  });
}

function ornamentBatch(geometry: THREE.BufferGeometry, material: Surface, count: number) {
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  return mesh;
}

const anchor = (angle: number, height: number, size: number): Anchor => ({ angle, height, size });
const GLOW_PARTICLES = 11;

export class Ornaments {
  readonly group = new THREE.Group();
  private readonly batches: Batch[] = [];
  private readonly caps: THREE.InstancedMesh;
  private readonly motes: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly refracting?: THREE.MeshPhysicalMaterial;
  private readonly proxy = new THREE.Object3D();
  private readonly center = new THREE.Vector3();
  private readonly hoverHalo: THREE.Sprite;
  private pointed?: Placement;
  private wave = 0;
  private quality = 1;

  constructor(lean: boolean, haloMap: THREE.Texture) {
    const random = randomGenerator(1371);
    const baubleGeometry = new THREE.SphereGeometry(1, lean ? 14 : 20, lean ? 10 : 14);
    const crystalBall = new THREE.IcosahedronGeometry(1, 2);
    const coldGlass = glass(0xc7e3df, .55);
    const crystalIce = glass(0xcbeef2, .53);
    const globe = glass(0xf1d5af, .31);
    globe.roughness = .12;
    globe.envMapIntensity = 1.64;
    const cutStar = lean ? glass(0xd7e9e9, .69) : new THREE.MeshPhysicalMaterial({
      color: 0xe3e6db, transmission: .73, thickness: .18, ior: 1.39, roughness: .17,
      metalness: .05, clearcoat: .5, envMapIntensity: 1.24, emissive: 0x543417, emissiveIntensity: .045,
    });
    if (!lean) this.refracting = cutStar;
    const bellTrim = bellHardware();
    const bellGeometry = bellShell();
    const bellMetal = reflective(0xffffff, .76, .33, 1.06);
    const starGeometry = starPendant('solid');
    const bowGeometry = satinBowGeometry();
    const silk = satinMaterial(0xffffff, 0xffddb8);
    const definitions: Decoration[] = [
      { name: 'Champagne baubles', kind: 'bauble', geometry: baubleGeometry, material: reflective(0xffffff, .78, .29, .98),
        count: lean ? 10 : 18, colors: [0xbb8242, 0xc69455, 0xb48953, 0xd6a85b, 0xb07934] },
      { name: 'Mirror gold baubles', kind: 'bauble', geometry: baubleGeometry, material: reflective(0xc99952, .98, .15, 1.14),
        count: lean ? 5 : 10, anchors: [anchor(1.22, 3.43, .139), anchor(2.31, 1.82, .152), anchor(.96, 1.09, .109)] },
      { name: 'Cranberry baubles', kind: 'bauble', geometry: baubleGeometry, material: new THREE.MeshPhysicalMaterial({
        color: 0xffffff, metalness: .44, roughness: .31, clearcoat: .6, clearcoatRoughness: .19, envMapIntensity: .97,
        emissive: 0x6c0719, emissiveIntensity: .09,
      }), count: lean ? 8 : 14, colors: [0x8d2139, 0x701727, 0x9f3441, 0x741b35] },
      { name: 'Pearl baubles', kind: 'bauble', geometry: baubleGeometry, material: new THREE.MeshPhysicalMaterial({
        color: 0xb2a48e, metalness: .31, roughness: .37, sheen: .32, sheenRoughness: .46, sheenColor: 0xe7b899,
        envMapIntensity: .84, emissive: 0x60482f, emissiveIntensity: .07,
      }), count: lean ? 6 : 11 },
      { name: 'Blown glass baubles', kind: 'glass', geometry: baubleGeometry, material: coldGlass,
        count: lean ? 5 : 11, colors: [0x70b49d, 0x9aaba4, 0x81a9bc, 0xd1a78a] },
      { name: 'Stardust crystal globes', kind: 'orb', geometry: crystalBall, material: globe,
        count: lean ? 3 : 6, anchors: [anchor(.89, 2.54, .182), anchor(2.37, 3.66, .142), anchor(1.29, 1.10, .182)] },
      { name: 'Cut ice pendants', kind: 'crystal', geometry: icePendant(), material: crystalIce,
        count: lean ? 4 : 8, colors: [0xa9dce6, 0xc9dbe2, 0x9fbdbc],
        anchors: [anchor(.44, 3.12, .238), anchor(2.48, 2.60, .234)] },
      { name: 'Beveled glass snowflakes', kind: 'flake', geometry: snowflakeGeometry(), material: glass(0xe4f3ed, .78),
        count: lean ? 4 : 7, anchors: [anchor(.95, 4.28, .246), anchor(1.97, 1.58, .242), anchor(.91, .95, .221)] },
      { name: 'Gilt and silver stars', kind: 'star', geometry: starGeometry, material: reflective(0xffffff, .78, .28, 1.07),
        count: lean ? 4 : 7, colors: [0xc4934b, 0xa2b3bd, 0xdcad6a, 0xbcbab1],
        anchors: [anchor(1.68, 3.92, .215), anchor(.80, 1.75, .165), anchor(2.62, .81, .154)] },
      { name: 'Openwork stars', kind: 'star', geometry: starPendant('open'), material: reflective(0xd5a355, .73, .32, .97),
        count: lean ? 2 : 4, anchors: [anchor(.72, 3.25, .245), anchor(2.31, 1.27, .265)] },
      { name: 'Refracted crystal stars', kind: 'star', geometry: starPendant('cut'), material: cutStar,
        count: lean ? 2 : 4, anchors: [anchor(2.14, 3.02, .214), anchor(.70, 2.01, .235)] },
      { name: 'Fresh gold star fragments', kind: 'star', geometry: starGeometry, material: new THREE.MeshStandardMaterial({
        color: 0xe6be77, metalness: .48, roughness: .36, emissive: 0xe09736, emissiveIntensity: .85,
      }), count: lean ? 4 : 8, anchors: [anchor(.29, 4.57, .084), anchor(2.70, 2.86, .112)] },
      { name: 'Champagne, wine and cream satin bows', kind: 'bow', geometry: bowGeometry, material: silk,
        count: lean ? 6 : 10, colors: [0xd4ae70, 0x8f233c, 0xc6a68b, 0xbd9d68, 0x8f2c45, 0xd9a85d],
        anchors: [anchor(1.17, 4.91, .205), anchor(1.79, 3.21, .285), anchor(.64, 1.94, .231), anchor(2.16, .94, .258)] },
      { name: 'Hand-pulled spiraled candy canes', kind: 'cane', geometry: candyCaneGeometry(), material: candyCaneMaterial(),
        count: lean ? 4 : 6, anchors: [anchor(2.25, 2.19, .325), anchor(.74, 2.76, .286), anchor(1.10, 1.23, .289)] },
      { name: 'Classic and champagne bells', kind: 'bell', geometry: bellGeometry, material: bellMetal,
        count: lean ? 3 : 5, colors: [0xc4995a, 0xd3b481, 0xc6a376], hardware: true,
        anchors: [anchor(.84, 3.73, .24), anchor(1.52, 1.65, .255), anchor(2.48, 2.88, .185)] },
      { name: 'Clear glass bells', kind: 'bell', geometry: bellGeometry, material: glass(0xd2ede4, .57),
        count: lean ? 1 : 2, hardware: true, anchors: [anchor(2.13, 3.58, .245), anchor(.40, 1.18, .235)] },
    ];
    const capCount = definitions.filter(({ kind }) => kind === 'bauble' || kind === 'glass' || kind === 'orb')
      .reduce((total, definition) => total + definition.count, 0);
    this.caps = ornamentBatch(new THREE.CylinderGeometry(.61, .78, .42, 9), reflective(0xb68b48, .74, .35, .96), capCount);
    this.caps.name = 'Gold bauble caps';
    const hardwareMaterial = reflective(0xb88b4f, .72, .29, 1.12);

    for (const definition of definitions) {
      const { geometry, material, count, kind, anchors, colors, name } = definition;
      const mesh = ornamentBatch(geometry, material, count);
      mesh.name = name;
      if (material === this.refracting) mesh.userData.omitReflection = true;
      if (kind === 'orb') mesh.renderOrder = 6;
      const hardware = definition.hardware ? ornamentBatch(bellTrim, hardwareMaterial, count) : undefined;
      if (hardware) this.group.add(hardware);
      const paint = colors ? palette(...colors) : null;
      const items = Array.from({ length: count }, (_, i) => {
        if (paint) mesh.setColorAt(i, paint[i % paint.length]);
        const lower = kind === 'cane' || kind === 'bell';
        const front = anchors?.[i];
        const height = front?.height ?? (.68 + Math.pow(random(), .94) * (lower ? 3.02 : 4.78));
        const phase = random() * TAU;
        const base = kind === 'bow' || kind === 'flake' ? .175 : lower ? .176 : .077;
        const size = front?.size ?? base + Math.pow(random(), 1.87) * (lower ? .13 : .14);
        const angle = front?.angle ?? i * 2.399963 + random() * .83 + phase * .20;
        const radial = treeRadius(height) * (front ? 1.04 : .83 + random() * .23)
          + (lower || kind === 'bow' ? .21 : .10);
        const orbit = (kind === 'bauble' ? 2.12 : kind === 'bow' ? 2.53 : 2.93) + random() * 2.87;
        return {
          angle, height, radius: radial, size, phase, kind, orbit, inclination: .25 + random() * 1.66,
          speed: (.033 + random() * .074) * (i % 3 ? 1 : -1) * (kind === 'star' ? 1.17 : 1),
          turn: (.23 + random() * .80) * (i % 2 ? 1 : -1),
        };
      });
      this.batches.push({ mesh, items, hardware, reflection: material.envMapIntensity, emission: material.emissiveIntensity });
      this.group.add(mesh);
    }

    const globeMotes = definitions.find(({ kind }) => kind === 'orb')!.count * GLOW_PARTICLES;
    this.motes = this.makeGlobeMotes(globeMotes);
    this.hoverHalo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: haloMap, color: 0xffc674, opacity: .58, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    this.hoverHalo.visible = false;
    this.hoverHalo.renderOrder = 8;
    this.group.add(this.caps, this.motes, this.hoverHalo);
    this.update(0, 0, 0);
  }

  update(time: number, spread: number, wake: number, light = spread, pointScale = 950) {
    this.wave = wake;
    const flight = .09 * spread + .91 * THREE.MathUtils.smoothstep(spread, .17, .91);
    const glow = Math.min(1, light * .77 + wake * .27);
    const motes = this.motes.geometry.getAttribute('position');
    let cap = 0;
    let mote = 0;
    for (const { mesh, items, hardware, reflection, emission } of this.batches) {
      mesh.material.envMapIntensity = reflection * (1 + glow * .46);
      mesh.material.emissiveIntensity = emission * (1 + glow * .57);
      const count = Math.max(1, Math.ceil(items.length * this.quality));
      mesh.count = count;
      for (let i = 0; i < count; i++) {
        const item = items[i];
        this.positionAt(item, time, spread, this.center);
        const size = item.size * (item === this.pointed ? 1.13 : 1);
        const shaped = item.kind !== 'bauble' && item.kind !== 'glass' && item.kind !== 'orb';
        const rate = item.kind === 'bell' ? 2.80 + Math.abs(item.turn) : 1.30 + Math.abs(item.turn) * .76;
        const angle = Math.PI / 2 - item.angle;
        const orbit = item.kind === 'cane' || item.kind === 'bow' || item.kind === 'bell'
          ? Math.sin(time * item.turn) * .61 + time * item.speed * .53 : time * item.turn * .89;

        this.proxy.position.copy(this.center);
        this.proxy.rotation.set(
          Math.sin(time * rate * .69 + item.phase) * (.16 + flight * .52),
          shaped ? angle + orbit * flight + Math.sin(time * rate * .32 + item.phase) * .12 : time * item.turn + item.phase,
          Math.sin(time * rate + item.phase) * (item.kind === 'bell' ? .20 + flight * .46 : .10 + flight * .58),
        );
        this.proxy.scale.setScalar(size);
        this.proxy.updateMatrix();
        mesh.setMatrixAt(i, this.proxy.matrix);
        hardware?.setMatrixAt(i, this.proxy.matrix);
        if (item.kind === 'orb') {
          mote = this.orbitMotes(item, time, size, motes, mote);
        }
        if (item.kind === 'bauble' || item.kind === 'glass' || item.kind === 'orb') {
          this.proxy.position.y += size * 1.04;
          this.proxy.rotation.set(0, time * item.turn, 0);
          this.proxy.scale.setScalar(size * .54);
          this.proxy.updateMatrix();
          this.caps.setMatrixAt(cap++, this.proxy.matrix);
        }
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (hardware) {
        hardware.count = count;
        hardware.instanceMatrix.needsUpdate = true;
      }
    }
    this.caps.count = cap;
    this.caps.instanceMatrix.needsUpdate = true;
    this.motes.geometry.setDrawRange(0, mote);
    motes.needsUpdate = true;
    this.motes.material.uniforms.time.value = time;
    this.motes.material.uniforms.pointScale.value = pointScale;
    this.motes.material.uniforms.energy.value = glow;
    this.hoverHalo.visible = !!this.pointed;
    if (this.pointed) {
      this.positionAt(this.pointed, time, spread, this.hoverHalo.position);
      this.hoverHalo.scale.setScalar(.63 + .095 * Math.sin(time * 4.3));
    }
  }

  setQuality(fraction: number) {
    this.quality = THREE.MathUtils.lerp(.56, 1, THREE.MathUtils.smoothstep(fraction, .47, 1));
    this.clearHighlight();
    if (this.refracting) {
      const glass = this.refracting;
      const useTransmission = glass.transmission > 0 ? fraction > .68 : fraction > .82;
      if (useTransmission === (glass.transmission > 0)) return;
      glass.transmission = useTransmission ? .73 : 0;
      glass.transparent = !useTransmission;
      glass.opacity = useTransmission ? 1 : .65;
      glass.depthWrite = useTransmission;
      glass.needsUpdate = true;
    }
  }

  pick(ray: THREE.Ray, time: number, spread: number) {
    this.clearHighlight();
    let nearest = Infinity;
    for (const { items, mesh } of this.batches) {
      for (let i = 0; i < mesh.count; i++) {
        const item = items[i];
        this.positionAt(item, time, spread, this.center);
        const radius = item.size * (item.kind === 'bow' || item.kind === 'cane' ? 1.07 : .89) + .044;
        if (ray.distanceSqToPoint(this.center) > radius * radius) continue;
        const distance = ray.origin.distanceToSquared(this.center);
        if (distance < nearest) {
          nearest = distance;
          this.pointed = item;
        }
      }
    }
    return !!this.pointed;
  }

  clearHighlight() { this.pointed = undefined; }

  selectedPosition(time: number, spread: number, output: THREE.Vector3) {
    if (!this.pointed) return false;
    this.positionAt(this.pointed, time, spread, output);
    return true;
  }

  private positionAt(item: Placement, time: number, spread: number, output: THREE.Vector3) {
    const onset = .07 * spread + .93 * THREE.MathUtils.smoothstep(spread, .165 + .10 * Math.sin(item.phase), .88);
    const theta = item.angle + Math.cos(item.phase + time * .119) * .028 + time * item.speed;
    const bob = Math.sin(time * (1.01 + item.speed) + item.phase) * (.042 + onset * .133);
    const shake = Math.sin(time * 27 + item.phase * 5) * this.wave * .042;
    const tier = (item.height - 2.7) * (.67 + .19 * Math.sin(item.phase));
    return output.set(
      THREE.MathUtils.lerp(Math.cos(item.angle) * item.radius, Math.cos(theta) * item.orbit, onset) + shake,
      THREE.MathUtils.lerp(item.height, 2.94 + tier + Math.sin(theta + item.phase) * item.inclination, onset) + bob + shake,
      THREE.MathUtils.lerp(Math.sin(item.angle) * item.radius, Math.sin(theta) * item.orbit * .76, onset),
    );
  }

  private orbitMotes(item: Placement, time: number, size: number, positions: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, start: number) {
    for (let i = 0; i < GLOW_PARTICLES; i++) {
      const y = 1 - (i + .5) / GLOW_PARTICLES * 2;
      const rr = Math.sqrt(1 - y * y) * size * (.47 + .12 * Math.sin(i + item.phase));
      const a = i * 2.399963 + time * (1.04 + y * .47) + item.phase;
      positions.setXYZ(start + i, this.center.x + Math.cos(a) * rr,
        this.center.y + y * size * .62 + Math.sin(a * 1.3) * size * .12,
        this.center.z + Math.sin(a) * rr);
    }
    return start + GLOW_PARTICLES;
  }

  private makeGlobeMotes(count: number) {
    const position = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
    position.setUsage(THREE.DynamicDrawUsage);
    const offsets = new Float32Array(count);
    for (let i = 0; i < count; i++) offsets[i] = i * .7949;
    const geometry = new THREE.BufferGeometry()
      .setAttribute('position', position).setAttribute('offsetPhase', new THREE.BufferAttribute(offsets, 1));
    const material = new THREE.ShaderMaterial({
      depthWrite: false, transparent: true, blending: THREE.AdditiveBlending,
      uniforms: { time: { value: 0 }, pointScale: { value: 950 }, energy: { value: 0 } },
      vertexShader: /* glsl */ `
        uniform float time;
        uniform float pointScale;
        uniform float energy;
        attribute float offsetPhase;
        varying float glimmer;
        void main() {
          vec4 view = modelViewMatrix * vec4(position,1.);
          glimmer = .40 + .42 * pow(.5 + .5 * sin(time * (2.1 + sin(offsetPhase)) + offsetPhase), 3.) + energy * .18;
          gl_PointSize = clamp(pointScale * (.017 + .031 * glimmer) / max(1., -view.z), 1., 6.);
          gl_Position = projectionMatrix * view;
        }`,
      fragmentShader: /* glsl */ `
        varying float glimmer;
        void main() {
          float r = length(gl_PointCoord * 2. - 1.);
          float core = pow(1. - smoothstep(.04, 1., r), 1.75);
          gl_FragColor = vec4(1.12,.65,.23,core * glimmer);
          #include <colorspace_fragment>
        }`,
    });
    const points = new THREE.Points(geometry, material);
    points.frustumCulled = false;
    points.renderOrder = 5;
    return points;
  }
}
