import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { TAU } from './geometry';

function starPath(path: THREE.Path, radius: number, inner: number) {
  for (let i = 0; i < 10; i++) {
    const angle = Math.PI / 2 + i * TAU / 10;
    const r = i % 2 === 0 ? radius : inner;
    const x = r * Math.cos(angle);
    const y = r * Math.sin(angle);
    if (i === 0) path.moveTo(x, y);
    else path.lineTo(x, y);
  }
  path.closePath();
}

export function starOutline(radius: number, inner: number) {
  const shape = new THREE.Shape();
  starPath(shape, radius, inner);
  return shape;
}

export function starPendant(kind: 'solid' | 'open' | 'cut') {
  const shape = starOutline(.93, .41);
  if (kind === 'open') {
    const hole = new THREE.Path();
    starPath(hole, .67, .277);
    shape.holes.push(hole);
  }
  const cut = kind === 'cut';
  const depth = .16;
  return new THREE.ExtrudeGeometry(shape, {
    depth, bevelEnabled: true, bevelSize: cut ? .103 : .039,
    bevelThickness: cut ? .19 : .039, bevelSegments: cut ? 1 : 2, curveSegments: 1,
  }).translate(0, 0, -depth / 2);
}

export function snowflakeGeometry() {
  const shape = new THREE.Shape();
  const arm = [[-.452,.22],[-.29,.39],[-.17,.43],[-.23,.65],[-.16,.71],[-.045,.58],[-.046,.96],
    [0,1],[.046,.96],[.045,.58],[.16,.71],[.23,.65],[.17,.43],[.29,.39],[.452,.22]];
  for (let i = 0; i < 6; i++) {
    arm.forEach(([theta, radius], j) => {
      const a = TAU * i / 6 + theta;
      const x = Math.cos(a) * radius;
      const y = Math.sin(a) * radius;
      if (i === 0 && j === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    });
  }
  shape.closePath();
  return new THREE.ExtrudeGeometry(shape, {
    depth: .074, bevelEnabled: true, bevelSize: .019, bevelThickness: .022, bevelSegments: 1, curveSegments: 1,
  }).translate(0, 0, -.037);
}

export function icePendant() {
  return new THREE.LatheGeometry([
    new THREE.Vector2(.015, -1), new THREE.Vector2(.29, -.56), new THREE.Vector2(.43, -.09),
    new THREE.Vector2(.39, .53), new THREE.Vector2(.19, .78), new THREE.Vector2(.045, .94),
  ], 6);
}

function combine(parts: THREE.BufferGeometry[]) {
  const geometry = mergeGeometries(parts);
  for (const part of parts) part.dispose();
  if (!geometry) throw new Error('Invalid Christmas ornament geometry');
  return geometry;
}

type RibbonPoint = (u: number, v: number, thickness: number, out: THREE.Vector3) => void;

function foldedCloth(steps: number, sample: RibbonPoint) {
  const across = 6;
  const row = across + 1;
  const sideSize = (steps + 1) * row;
  const positions = new Float32Array(sideSize * 2 * 3);
  const uvs = new Float32Array(sideSize * 2 * 2);
  const indices: number[] = [];
  const p = new THREE.Vector3();
  for (let side = 0; side < 2; side++) {
    for (let i = 0; i <= steps; i++) {
      for (let j = 0; j <= across; j++) {
        const u = i / steps;
        const v = j / across;
        const index = side * sideSize + i * row + j;
        sample(u, v * 2 - 1, side === 0 ? .014 : -.014, p);
        p.toArray(positions, index * 3);
        uvs.set([u, v], index * 2);
        if (i === steps || j === across) continue;
        if (side === 0) indices.push(index, index + 1, index + row, index + 1, index + row + 1, index + row);
        else indices.push(index, index + row, index + 1, index + 1, index + row, index + row + 1);
      }
    }
  }
  function seam(a: number, b: number) {
    indices.push(a, b, a + sideSize, b, b + sideSize, a + sideSize);
  }
  for (let i = 0; i < steps; i++) {
    seam(i * row, (i + 1) * row);
    seam((i + 1) * row + across, i * row + across);
  }
  for (let j = 0; j < across; j++) {
    seam(j + 1, j);
    seam(steps * row + j, steps * row + j + 1);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function makeSatinStrip(steps: number) {
  return foldedCloth(steps, (u, v, thickness, position) => position.set(u, v, thickness));
}

export function satinBowGeometry() {
  const parts: THREE.BufferGeometry[] = [];
  for (const dir of [-1, 1]) {
    parts.push(foldedCloth(26, (u, v, thickness, p) => {
      const curve = Math.sin(Math.PI * u);
      const turn = -Math.PI * .24 + u * Math.PI * .64;
      const width = .10 + .19 * curve;
      const crease = (.06 * v * v + .035 * Math.cos(v * Math.PI * 2)) * curve;
      p.set(dir * (.091 + curve * .91 + v * curve * .036),
        Math.sin(TAU * u) * .21 + .20 + (Math.cos(turn) * v * width),
        .11 + .36 * curve + Math.sin(turn) * v * width + crease + thickness);
    }));
    parts.push(foldedCloth(15, (u, v, thickness, p) => {
      const notch = u ** 9 * (1 - Math.abs(v)) * .16;
      const width = .084 + u * .07;
      const fold = Math.sin(u * 12 + dir * .38) * .07 + Math.cos(v * Math.PI * .92) * .025;
      p.set(dir * (.064 + .36 * u + .12 * u * u) + v * width,
        .06 - .99 * u - .07 * v * u + notch,
        .15 + .10 * Math.sin(Math.PI * u) + fold + thickness);
    }));
  }
  parts.push(new THREE.SphereGeometry(.19, 13, 8).scale(.81, 1.16, .79).translate(0, .14, .25));
  return combine(parts);
}

export function satinMaterial(color: THREE.ColorRepresentation, sheen: THREE.ColorRepresentation) {
  return new THREE.MeshPhysicalMaterial({
    color, roughness: .49, metalness: .27, side: THREE.DoubleSide,
    sheen: .91, sheenRoughness: .7, sheenColor: sheen, envMapIntensity: 1.12,
    emissive: 0x30170f, emissiveIntensity: .31,
  });
}

export function candyCaneGeometry() {
  const radius = .115;
  const hook = .406;
  const bottom = -.91;
  const shoulder = .385;
  const points = [];
  for (let i = 0; i <= 12; i++) points.push(new THREE.Vector3(-hook / 2, THREE.MathUtils.lerp(bottom, shoulder, i / 12), 0));
  for (let i = 1; i <= 25; i++) {
    const theta = i / 25 * Math.PI * 1.12;
    points.push(new THREE.Vector3(hook * (.5 - Math.cos(theta)), shoulder + hook * Math.sin(theta), 0));
  }
  const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 54, radius, 10);
  tube.setAttribute('stripeUv', tube.getAttribute('uv'));
  function cap(position: THREE.Vector3, end: number) {
    const sphere = new THREE.SphereGeometry(radius * .996, 10, 8).translate(position.x, position.y, position.z);
    const uv = sphere.getAttribute('uv');
    const stripes = new Float32Array(uv.count * 2);
    for (let i = 0; i < uv.count; i++) {
      stripes[i * 2] = end + (uv.getY(i) - .5) * .075;
      stripes[i * 2 + 1] = uv.getX(i);
    }
    sphere.setAttribute('stripeUv', new THREE.BufferAttribute(stripes, 2));
    return sphere;
  }
  return combine([tube, cap(points[0], 0), cap(points[points.length - 1], 1)]);
}

export function candyCaneMaterial() {
  const material = new THREE.MeshPhysicalMaterial({
    color: 0xffe9d3, roughness: .31, metalness: .12,
    clearcoat: .58, clearcoatRoughness: .18, envMapIntensity: 1.12,
  });
  material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>',
      '#include <common>\nattribute vec2 stripeUv;\nvarying vec2 vStripe;');
    shader.vertexShader = shader.vertexShader.replace('#include <uv_vertex>',
      '#include <uv_vertex>\nvStripe = stripeUv;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>',
      '#include <common>\nvarying vec2 vStripe;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      float stripe = .5 + .5 * sin((vStripe.x * 6.8 + vStripe.y) * 6.2831853);
      float redCandy = smoothstep(.508,.622,stripe);
      diffuseColor.rgb *= mix(vec3(1.), vec3(.49,.012,.027), redCandy);
    `);
  };
  return material;
}

export function bellShell() {
  const profile = [
    [.02,.69],[.20,.64],[.33,.52],[.42,.34],[.44,.13],[.51,-.13],[.64,-.33],[.74,-.42],
    [.73,-.49],[.66,-.51],[.59,-.41],[.53,-.34],[.44,-.16],[.37,.12],[.35,.35],[.27,.52],[.16,.59],[.02,.63],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  return new THREE.LatheGeometry(profile, 22);
}

export function bellHardware() {
  return combine([
    new THREE.TorusGeometry(.115, .038, 7, 16).translate(0, .78, 0),
    new THREE.CylinderGeometry(.035, .035, .63, 7).translate(0, -.12, 0),
    new THREE.SphereGeometry(.142, 12, 9).translate(0, -.45, 0),
    new THREE.TorusGeometry(.702, .023, 7, 24).rotateX(Math.PI / 2).translate(0, -.452, 0),
  ]);
}
