import * as THREE from 'three';
import { palette, randomGenerator, TAU, treeRadius } from './geometry';

interface Branch {
  height: number;
  bearing: number;
  reach: number;
  sway: number;
  phase: number;
}

export class BotanicalCanopy extends THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> {
  constructor(lean: boolean) {
    const random = randomGenerator(44831);
    const green = palette(0x102d24, 0x1b4d36, 0x296146, 0x39845e, 0x57a178, 0x81b488);
    const wood = new THREE.Color(0x55382a);
    const positions: number[] = [];
    const colors: number[] = [];
    const motion: number[] = [];
    const root = new THREE.Vector3();
    const tip = new THREE.Vector3();
    const center = new THREE.Vector3();
    const tween = new THREE.Vector3();
    const left = new THREE.Vector3();
    const right = new THREE.Vector3();
    const peak = new THREE.Vector3();
    const axis = new THREE.Vector3();
    const arch = new THREE.Vector3();
    const tint = new THREE.Color();

    function vertex(point: THREE.Vector3, branch: Branch, color: THREE.Color, shade: number) {
      positions.push(point.x, point.y, point.z);
      colors.push(color.r * shade, color.g * shade, color.b * shade);
      motion.push(branch.bearing, branch.phase, branch.height, branch.reach);
    }

    function blade(base: THREE.Vector3, length: number, width: number, bearing: number, rise: number,
      branch: Branch, color: THREE.Color) {
      axis.set(Math.cos(bearing), rise, Math.sin(bearing));
      arch.set(-axis.z, .18 * rise, axis.x);
      left.copy(base).addScaledVector(axis, length * .44).addScaledVector(arch, width);
      right.copy(base).addScaledVector(axis, length * .47).addScaledVector(arch, -width);
      peak.copy(base).addScaledVector(axis, length);
      vertex(base, branch, color, .56);
      vertex(left, branch, color, .95);
      vertex(peak, branch, color, 1.19);
      vertex(base, branch, color, .61);
      vertex(peak, branch, color, 1.16);
      vertex(right, branch, color, .81);
    }

    function at(branch: Branch, u: number, out: THREE.Vector3) {
      const theta = branch.bearing + u * u * branch.sway;
      const radial = branch.reach * u;
      return out.set(
        Math.cos(theta) * radial,
        branch.height + (1 - u) * .17 - Math.sin(u * 3.4 + branch.phase * .115) * branch.reach * .108
          + u ** 3 * (.16 + .10 * Math.cos(branch.phase)),
        Math.sin(theta) * radial,
      );
    }

    // A distinct outline for every tier, with forks arranged in alternating sprays.
    const boughHeights = [.37, .79, 1.16, 1.58, 2.03, 2.44, 2.91, 3.29, 3.68, 4.08, 4.51, 4.89, 5.31];
    for (let tier = 0; tier < boughHeights.length; tier++) {
      const level = boughHeights[tier];
      const tierReach = treeRadius(level) * (1.06 + .11 * Math.sin(tier * 2.6));
      const arms = (lean ? 14 : 17) - Math.floor(tier * .79);
      for (let arm = 0; arm < arms; arm++) {
        const branch = {
          height: level + (random() - .47) * .31 + .084 * Math.cos(2 * arm + tier),
          bearing: arm * TAU / arms + tier * .62 + (random() - .5) * .44,
          reach: tierReach * (.70 + random() * .42),
          sway: (random() - .5) * .30,
          phase: random() * TAU,
        };
        for (let stem = 0; stem < 7; stem++) {
          const u = stem / 7;
          at(branch, u, root);
          blade(root, branch.reach * .183, .027 * (1 - u) + .007,
            branch.bearing + branch.sway * u * u, -.12 + u * .22, branch, wood);
        }
        const twigs = (lean ? 12 : 17) - Math.floor(tier * .52);
        for (let sprig = 0; sprig < twigs; sprig++) {
          const u = .16 + (sprig + random() * .44) / twigs * .81;
          const side = sprig % 2 ? -1 : 1;
          const bearing = branch.bearing + branch.sway * u * u + side * (.43 + .54 * random());
          const sprigLength = (.18 + branch.reach * (.14 + .24 * (1 - u))) * (.71 + random() * .48);
          at(branch, u, root);
          tip.set(Math.cos(bearing) * sprigLength, -.09 + random() * .26, Math.sin(bearing) * sprigLength).add(root);
          blade(root, sprigLength, .009 + (1 - u) * .011, bearing, .15, branch, green[1]);
          const needles = lean ? 12 : 18;
          for (let needle = 0; needle < needles; needle++) {
            const pos = (needle + random()) / needles;
            center.copy(root).lerp(tip, pos);
            center.y += (random() - .48) * .083 + Math.sin(pos * Math.PI) * .049;
            const a = bearing + (needle % 2 ? -1 : 1) * (.38 + random() * 1.02);
            const length = (.062 + random() * .125) * (1.04 - pos * .49 + branch.reach * .064);
            tween.copy(center);
            const shade = Math.min(5, Math.floor(Math.pow(random(), 1.4) * (4.5 + u * 1.7)));
            tint.copy(green[shade]).multiplyScalar(.58 + .43 * u + random() * .23);
            blade(tween, length, .011 + random() * .010, a, -.34 + random() * 1.13, branch, tint);
          }
        }
      }
    }

    const geometry = new THREE.BufferGeometry()
      .setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
      .setAttribute('needleColor', new THREE.Float32BufferAttribute(colors, 3))
      .setAttribute('branch', new THREE.Float32BufferAttribute(motion, 4));
    geometry.computeVertexNormals();

    super(geometry, new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: { time: { value: 0 }, opened: { value: 0 }, wake: { value: 0 }, light: { value: 0 },
        chargeAge: { value: 1 }, greeting: { value: 0 } },
      vertexShader: /* glsl */ `
        attribute vec3 needleColor;
        attribute vec4 branch;
        uniform float time;
        uniform float opened;
        uniform float wake;
        uniform float light;
        uniform float chargeAge;
        uniform float greeting;
        varying vec3 hue;
        varying float mist;
        void main() {
          vec3 p = position;
          float arm = min(1.4, length(p.xz) / max(.16, branch.w));
          float bend = sin(time * .95 + branch.y) * (.016 + wake * .045);
          float breath = sin(time * .81 + branch.z * .36) * (.013 + arm * .010);
          vec2 outwards = vec2(cos(branch.x),sin(branch.x));
          p.xz += outwards * arm * (bend + breath + opened * branch.w * .25);
          p.y += arm * (bend + breath * .74 + opened * (.18 + sin(branch.x) * .16));
          vec3 n = normalize(mat3(modelMatrix) * normal + vec3(0.,.00001,0.));
          float bounce = .68 + abs(dot(n, normalize(vec3(-.41,.75,.33)))) * .41;
          float recessed = .73 + smoothstep(.12,.92,arm) * .31;
          float tip = smoothstep(.55,1.2,arm);
          vec3 rim = vec3(.021,.094,.055) * tip * light;
          float traveled = length(vec2(length(position.xz), (position.y-2.8) * .51));
          float crest = (traveled - .24 - chargeAge * 10.2) / .51;
          float sent = exp(-crest * crest) * wake;
          hue = (needleColor * bounce * recessed * (1.15 + .24 * wake + .61 * light + branch.z * .023))
            + rim + vec3(.031,.25,.077) * sent * (.54 + .46 * tip);
          float filling = abs(dot(n,normalize(vec3(-.39,.73,.56))));
          float warmRim = pow(filling, 3.) * tip * smoothstep(1.2, 5.6, p.y);
          hue += greeting * (hue * (.26 + filling * .24)
            + vec3(.009,.039,.024) * (.44 + .56 * tip)
            + vec3(.058,.041,.015) * warmRim);
          vec4 mv = modelViewMatrix * vec4(p,1.);
          mist = smoothstep(11.,38.,-mv.z) * .34;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 hue;
        varying float mist;
        void main() {
          gl_FragColor = vec4(mix(hue, vec3(.011,.052,.044), mist),1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    this.frustumCulled = false;
  }

  update(time: number, spread: number, wake: number, light = spread, chargeAge = 1, greeting = 0) {
    this.material.uniforms.time.value = time;
    this.material.uniforms.opened.value = .16 * spread + .84 * THREE.MathUtils.smoothstep(spread, .12, .83);
    this.material.uniforms.wake.value = wake;
    this.material.uniforms.light.value = light;
    this.material.uniforms.chargeAge.value = Math.min(chargeAge, 1);
    this.material.uniforms.greeting.value = greeting;
  }
}
