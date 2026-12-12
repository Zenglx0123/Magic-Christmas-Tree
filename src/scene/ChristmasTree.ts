import * as THREE from 'three';
import { Ornaments, starOutline } from './Ornaments';
import { BotanicalCanopy } from './BotanicalCanopy';
import { ParticleSystem } from './ParticleSystem';
import { SatinGarlands } from './SatinGarlands';
import { GiftSystem } from './GiftSystem';
import { palette, randomGenerator, TAU } from './geometry';
import type { TreeLight } from './ExpansionVisualController';

export function makeHaloTexture() {
  const size = 96;
  const rgba = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const r = Math.hypot((x + .5) / size * 2 - 1, (y + .5) / size * 2 - 1);
      const offset = (x + y * size) * 4;
      const gaussian = Math.max(0, Math.exp(-r * r * 6.5) - .003);
      rgba[offset] = rgba[offset + 1] = rgba[offset + 2] = 255;
      rgba[offset + 3] = Math.round(255 * gaussian * Math.max(0, 1 - r));
    }
  }
  const texture = new THREE.DataTexture(rgba, size, size);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export class ChristmasTree {
  readonly group = new THREE.Group();
  private readonly sculpture = new THREE.Group();
  readonly particles: ParticleSystem;
  readonly ornaments: Ornaments;
  private readonly branches: BotanicalCanopy;
  private readonly time = { value: 0 };
  private readonly spread = { value: 0 };
  private readonly star = new THREE.Group();
  private readonly starMaterials: { material: THREE.MeshStandardMaterial; emission: number; reflection: number }[] = [];
  private readonly starHalo: THREE.Sprite;
  private readonly starLight: THREE.PointLight;
  private readonly coloredLight: THREE.PointLight;
  private readonly stream: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly garlands: SatinGarlands;
  private readonly gifts: GiftSystem;
  private greetingPulse = 0;
  private greetingLight = 0;

  constructor(lean: boolean, haloMap: THREE.Texture) {
    this.particles = new ParticleSystem(lean);
    this.ornaments = new Ornaments(lean, haloMap);
    this.branches = new BotanicalCanopy(lean);
    this.garlands = new SatinGarlands(lean);
    this.gifts = new GiftSystem(lean);
    this.starHalo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: haloMap, color: 0xeab267, transparent: true, opacity: .53, depthWrite: false,
      depthTest: false, blending: THREE.AdditiveBlending,
    }));
    this.starHalo.scale.set(2.15, 2.15, 1);
    this.starHalo.position.set(0, 6.19, 0);
    this.starHalo.renderOrder = 4;

    this.starLight = new THREE.PointLight(0xffd08c, 9, 8, 2);
    this.starLight.position.set(0, 5.92, 1.0);
    this.starLight.layers.enable(1);
    this.coloredLight = new THREE.PointLight(0x6ce4bb, 16, 12, 2);
    this.coloredLight.position.set(-2.8, 2.9, 2.5);
    this.coloredLight.layers.enable(1);
    this.star.add(this.makeStar());
    this.star.position.y = 6.15;
    this.stream = this.ascendingLights(lean ? 230 : 660);
    this.sculpture.add(
      this.branches,
      this.garlands.group,
      this.ornaments.group, this.gifts.group, this.starHalo, this.star,
      this.stream,
    );
    this.group.add(this.sculpture, this.particles.group, this.starLight, this.coloredLight);
  }

  captureGreetingPresentation() {
    return {
      previousTreeVisibility: { ornaments: this.ornaments.group.visible, gifts: this.gifts.group.visible },
      previousParticleState: this.particles.group.visible,
    };
  }

  setGreeting(amount: number, retreat: number, pulse: number, previous: ReturnType<ChristmasTree['captureGreetingPresentation']>) {
    this.sculpture.scale.setScalar(1 - retreat * .12);
    this.sculpture.position.y = retreat * .37;
    const decoration = 1 - THREE.MathUtils.smoothstep(retreat, .12, .87);
    this.ornaments.group.visible = previous.previousTreeVisibility.ornaments && decoration > .002;
    this.gifts.group.visible = previous.previousTreeVisibility.gifts && decoration > .002;
    this.ornaments.group.scale.setScalar(Math.max(.002, decoration));
    this.gifts.group.scale.setScalar(Math.max(.002, decoration));
    this.greetingPulse = pulse;
    this.greetingLight = retreat;
    this.particles.setGreeting(amount);
    this.particles.group.visible = previous.previousParticleState && amount < 1;
  }

  getTopperPosition(target: THREE.Vector3) { return this.star.getWorldPosition(target); }

  update(time: number, spread: number, pointScale: number, hand: THREE.Vector2, ratio: number, wake: number, light?: TreeLight) {
    this.time.value = time;
    this.spread.value = spread;
    const pulse = light?.pulse ?? wake;
    this.stream.material.uniforms.ratio.value = ratio;
    this.stream.material.uniforms.energy.value = light?.particles ?? spread;
    this.particles.update(time, spread, pointScale, hand, wake, light?.particles);
    this.ornaments.update(time, spread, pulse, light?.ornaments, pointScale);
    this.branches.update(time, spread, wake, light?.foliage, light?.activationAge, this.greetingLight);
    this.garlands.update(time, spread, wake, light?.ribbons ?? spread);
    this.gifts.update(time, spread);
    this.star.position.y = 6.15 + spread * .26 + Math.sin(time * 1.15) * .043;
    this.star.rotation.set(Math.sin(time * .52) * .09, Math.sin(time * .44) * .26, Math.sin(time * .65) * .07);
    this.star.scale.setScalar(1 + .076 * pulse);
    this.starHalo.position.y = this.star.position.y;
    const starLight = (light?.star ?? spread) + this.greetingLight * .56 + this.greetingPulse * 1.65;
    const twinkle = Math.sin(time * 1.27);
    this.starHalo.scale.setScalar(2.05 + .87 * pulse + .28 * starLight);
    this.starHalo.material.opacity = Math.min(1, .46 + twinkle * .043 + starLight * .16 + pulse * .28 + this.greetingPulse * .46);
    this.starLight.intensity = 9 + starLight * 10 + pulse * 21 + this.greetingPulse * 24;
    this.coloredLight.intensity = 13 + (light?.foliage ?? spread) * 13 + this.greetingLight * 5;
    for (const { material, emission, reflection } of this.starMaterials) {
      material.emissiveIntensity = emission * (1 + starLight * .53 + pulse * .34 + twinkle * .060);
      material.envMapIntensity = reflection * (1 + starLight * .22);
    }
  }

  setQuality(fraction: number) {
    this.particles.setQuality(fraction);
    this.ornaments.setQuality(fraction);
    this.gifts.setQuality(fraction);
    const geometry = this.stream.geometry;
    geometry.setDrawRange(0, Math.ceil(geometry.getAttribute('position').count * fraction));
  }

  private ascendingLights(count: number) {
    const random = randomGenerator(236);
    const deposits = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      deposits[i * 3] = random();
      deposits[i * 3 + 1] = random();
      deposits[i * 3 + 2] = random();
    }
    const geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(deposits, 3));
    const material = new THREE.ShaderMaterial({
      uniforms: { time: this.time, spread: this.spread, ratio: { value: 1 }, energy: { value: 0 } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        uniform float time;
        uniform float spread;
        uniform float ratio;
        varying float fade;
        varying float shimmer;
        void main() {
          float t = fract(position.x + time * (.026 + position.z * .01));
          float y = .19 + t * 5.66;
          float a = t * 26.5 + position.y * .55 + .18;
          float r = (.09 + 2.29 * pow(max(0., 1. - y / 5.86),.83)) * 1.07;
          float p = smoothstep(.17,.92,spread);
          float arc = t * 15.3 + time * .056 + position.y * .46;
          float outer = 2.74 + t * 3.42;
          vec3 start = vec3(r * cos(a), y, r * sin(a));
          vec3 finish = vec3(outer * cos(arc), 4.43 - t*2.38 + sin(arc)*outer*.23, outer * sin(arc)*.77);
          vec4 mv = modelViewMatrix * vec4(mix(start,finish,p),1.);
          shimmer = .5 + .5 * sin(time * (2.5 + position.z) + position.z * 24.);
          fade = smoothstep(0.,.08,t) * (1. - smoothstep(.82,1.,t));
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp(ratio * (1.35 + position.z * 3.4 + pow(shimmer,7.) * 4.) * 11. / max(2.,-mv.z), 1., 12.);
        }`,
      fragmentShader: /* glsl */ `
        varying float fade;
        varying float shimmer;
        uniform float energy;
        void main() {
          float r = length(gl_PointCoord * 2. - 1.);
          vec3 color = mix(vec3(.84,.42,.1),vec3(1.,.83,.42),shimmer);
          gl_FragColor = vec4(color * (1. + energy * .51), fade * (1. - smoothstep(0.,1.,r)) * .82);
          #include <colorspace_fragment>
        }`,
    });
    const points = new THREE.Points(geometry, material);
    points.frustumCulled = false;
    points.renderOrder = 3;
    return points;
  }

  private makeStar() {
    const coordinates: number[] = [];
    const colors: number[] = [];
    const tones = palette(0xcd8d4b, 0xd8a96a, 0xb86d2f, 0xe5ba77, 0xac5f2a);
    const star = new THREE.BufferGeometry();
    const points = Array.from({ length: 10 }, (_, i) => {
      const angle = Math.PI / 2 - TAU * i / 10;
      const radius = i % 2 === 0 ? .412 : .177;
      return new THREE.Vector3(Math.cos(angle) * radius, Math.sin(angle) * radius, 0);
    });
    const shade = new THREE.Color();
    for (const side of [1, -1]) {
      for (let i = 0; i < 10; i++) {
        const a = points[i];
        const b = points[(i + 1) % 10];
        const first = side === 1 ? b : a;
        const second = side === 1 ? a : b;
        coordinates.push(0, 0, .153 * side, ...first.toArray(), ...second.toArray());
        for (let j = 0; j < 3; j++) colors.push(...shade.copy(tones[i % tones.length]).multiplyScalar(j === 0 ? 1.12 : .86).toArray());
      }
    }
    star.setAttribute('position', new THREE.Float32BufferAttribute(coordinates, 3));
    star.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    star.computeVertexNormals();
    const crown = new THREE.Group();
    const facets = new THREE.MeshPhysicalMaterial({
      vertexColors: true, color: 0xeac698, metalness: .81, roughness: .28, emissive: 0xd17c24,
      emissiveIntensity: .25, envMapIntensity: .72, clearcoat: .45, side: THREE.DoubleSide,
    });
    crown.add(new THREE.Mesh(star, facets));
    const outline = starOutline(.442, .189);
    outline.holes.push(starOutline(.403, .151));
    const frame = new THREE.ExtrudeGeometry(outline, {
      depth: .047, bevelEnabled: true, bevelSize: .010, bevelThickness: .016, bevelSegments: 2, curveSegments: 1,
    }).translate(0, 0, -.0235);
    const rim = new THREE.MeshStandardMaterial({
      color: 0xe9b773, emissive: 0xde9442, emissiveIntensity: .31, metalness: .73, roughness: .32, envMapIntensity: .72,
    });
    crown.add(new THREE.Mesh(frame, rim));
    const jewelMaterial = new THREE.MeshPhysicalMaterial({
      color: 0xd59848, emissive: 0xffb34e, emissiveIntensity: .39, metalness: .55, roughness: .22, envMapIntensity: .85,
    });
    const jewel = new THREE.IcosahedronGeometry(.065).scale(1, 1, .58);
    for (const side of [-1, 1]) {
      const setting = new THREE.Mesh(jewel, jewelMaterial);
      setting.position.set(0, 0, .151 * side);
      crown.add(setting);
    }
    for (const material of [facets, rim, jewelMaterial]) {
      this.starMaterials.push({ material, emission: material.emissiveIntensity, reflection: material.envMapIntensity });
    }
    const filigree: number[] = [];
    for (const side of [-1, 1]) {
      points.forEach((point, index) => {
        const next = points[(index + 1) % points.length];
        filigree.push(point.x * .69, point.y * .69, .065 * side,
          next.x * .69, next.y * .69, .065 * side, 0, 0, .162 * side,
          point.x * .95, point.y * .95, .015 * side);
      });
    }
    const wire = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(filigree, 3));
    crown.add(new THREE.LineSegments(wire, new THREE.LineBasicMaterial({ color: 0xd99750, transparent: true, opacity: .68 })));
    return crown;
  }
}
