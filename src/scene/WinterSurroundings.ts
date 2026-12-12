import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { icePendant, satinBowGeometry, satinMaterial, snowflakeGeometry, starPendant } from './ChristmasDecorations';
import { randomGenerator, TAU } from './geometry';

type Ornament = [x: number, y: number, depth: number, size: number, tint: number];
type Batch = {
  mesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.Material>;
  layout: Ornament[];
  tilt: number;
};

const gold = 0xf3bf72;
const champagne = 0xffdda0;
const silver = 0xcfe9f4;
const berry = 0xa9222c;
const jade = 0x2d8c73;
const projectAtDepth = /* glsl */ `
  uniform mat4 inverseProjection;
  uniform float centerDepth;
  uniform float aspect;
  vec4 projectAtDepth(vec2 point, float distance) {
    vec4 ray = inverseProjection * vec4(point, .5, 1.);
    return projectionMatrix * vec4(ray.xyz * (distance * centerDepth / -ray.z), 1.);
  }`;

function mergeParts(parts: THREE.BufferGeometry[]) {
  const result = mergeGeometries(parts)!;
  for (const part of parts) part.dispose();
  return result;
}

function giftBody() {
  return mergeParts([
    new THREE.BoxGeometry(1.38, 1.20, 1.17).translate(0, -.09, 0),
    new THREE.BoxGeometry(1.46, .24, 1.25).translate(0, .58, 0),
  ]);
}

function giftTrim() {
  return mergeParts([
    new THREE.BoxGeometry(.16, 1.44, 1.27).translate(0, .015, 0),
    new THREE.BoxGeometry(1.48, 1.44, .16).translate(0, .015, 0),
    satinBowGeometry().rotateX(-Math.PI * .5).scale(.40, .40, .40).translate(0, .73, 0),
  ]);
}

function glassMaterial() {
  return new THREE.ShaderMaterial({
    vertexShader: /* glsl */ `
      varying vec3 glassNormal;
      varying vec3 viewPosition;
      varying vec3 tint;
      void main() {
        vec4 p = modelViewMatrix * instanceMatrix * vec4(position,1.);
        glassNormal = mat3(modelViewMatrix) * mat3(instanceMatrix) * normal;
        viewPosition = p.xyz;
        tint = instanceColor;
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 glassNormal;
      varying vec3 viewPosition;
      varying vec3 tint;
      void main() {
        vec3 N = normalize(glassNormal);
        vec3 V = normalize(-viewPosition);
        float rim = pow(1.-max(dot(N,V),0.),2.5);
        vec3 R = reflect(-V,N);
        float warm = pow(max(0.,dot(R,normalize(vec3(-.52,.41,.65)))),16.);
        float cool = pow(max(0.,dot(R,normalize(vec3(.80,.42,.47)))),44.);
        float reflection = warm*.28 + cool*.42;
        vec3 glass = tint*(.39 + rim*.48) + vec3(1.,.75,.44)*warm*.50 + vec3(.48,.81,1.)*cool*.46;
        gl_FragColor = vec4(glass, .043 + rim*.70 + reflection);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false,
  });
}

export class WinterSurroundings {
  readonly group = new THREE.Group();
  private readonly batches: Batch[] = [];
  private readonly ribbons: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly motes: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly pose = new THREE.Object3D();
  private readonly cameraRotation = new THREE.Quaternion();
  private readonly localRotation = new THREE.Euler();
  private readonly target = new THREE.Vector3(0, 3.16, 0);
  private readonly atmosphereUniforms = {
    time: { value: 0 }, strength: { value: 0 }, turbo: { value: 0 }, pulse: { value: 0 },
    inverseProjection: { value: new THREE.Matrix4() }, centerDepth: { value: 1 }, aspect: { value: 1 },
  };
  private readonly maxMotes: number;
  private quality = 1;
  private motionTime = 0;
  private lastTime = 0;

  constructor(lean: boolean) {
    this.group.name = 'Winter galaxy surroundings';
    this.group.visible = false;
    this.maxMotes = lean ? 620 : 1120;

    this.addBatch(starPendant('cut'), new THREE.MeshStandardMaterial({
      metalness: .53, roughness: .31, emissive: 0x603c1f, emissiveIntensity: .65,
    }), [
      [-.82, .44, .84, .064, gold], [-.65, .68, 1.17, .040, champagne],
      [ .77, .52, 1.22, .039, silver], [ .93, .22, 1.16, .029, gold],
      [-.51, .80, 1.35, .026, silver], [ .31, .79, 1.40, .026, champagne],
      [ .60, -.51, .80, .037, silver], [-.87, -.36, .94, .029, champagne],
      [-.40, .68, 1.48, .019, gold], [ .59, .73, 1.45, .019, gold],
      [-.94, .11, 1.22, .018, silver], [ .82, -.30, 1.06, .021, gold],
      [ .10, .83, 1.54, .016, gold], [-.12, .84, 1.38, .022, silver],
    ], .77);

    this.addBatch(mergeParts([
      new THREE.SphereGeometry(.74, 22, 15),
      new THREE.CylinderGeometry(.18, .21, .19, 12).translate(0, .77, 0),
      new THREE.TorusGeometry(.112, .038, 6, 12).translate(0, .91, 0),
    ]), new THREE.MeshPhysicalMaterial({
      metalness: .53, roughness: .24, clearcoat: .65, clearcoatRoughness: .20,
      emissive: 0x4a2616, emissiveIntensity: .46,
    }), [
      [-.75, .14, .72, .104, champagne], [ .80, -.17, .79, .096, berry],
      [-.93, -.15, 1.02, .050, gold], [ .85, .62, 1.30, .043, berry],
      [-.63, -.50, .88, .048, berry], [ .49, .64, 1.17, .047, gold],
      [-.59, .49, 1.29, .035, berry], [ .91, .05, 1.18, .036, champagne],
      [ .73, -.57, .94, .039, gold],
    ], .95);

    const crystal = new THREE.MeshPhysicalMaterial({
      metalness: .24, roughness: .22, clearcoat: .87, clearcoatRoughness: .08,
      flatShading: true, transparent: true, opacity: .68, depthWrite: false,
      emissive: 0x335c64, emissiveIntensity: .38,
    });
    this.addBatch(icePendant(), crystal, [
      [ .83, .23, .69, .153, 0x99d7e8], [-.69, -.58, .65, .134, 0x86d1ce],
      [ .92, .50, 1.01, .077, 0xb8def2], [-.89, .59, 1.00, .073, 0xbef3ed],
      [ .61, .36, 1.02, .063, 0xdeedff], [ .76, -.41, .84, .064, 0xb6eddf],
      [-.79, -.52, .87, .043, 0xa0b9e0], [-.52, -.66, .69, .046, 0x9ec9ed],
    ], .82);

    this.addBatch(new THREE.SphereGeometry(.90, 20, 14), glassMaterial(), [
      [ .90, -.39, .78, .094, silver], [ .72, .42, 1.02, .055, 0xb8e2e1],
      [-.84, -.23, .91, .055, 0x92d9d6], [ .55, .74, 1.36, .033, silver],
      [-.58, -.55, .83, .041, 0xbfebe0],
    ], .16);

    this.addBatch(snowflakeGeometry(), new THREE.MeshStandardMaterial({
      metalness: .31, roughness: .32, emissive: 0x507585, emissiveIntensity: .59,
      transparent: true, depthWrite: false, opacity: .87,
    }), [
      [-.92, .27, .82, .073, silver], [-.69, .35, 1.16, .045, 0xc2e5e5],
      [ .59, .63, 1.18, .040, silver], [-.30, .79, 1.39, .038, silver],
      [-.54, -.40, .81, .059, 0xc3e5eb], [ .92, -.02, 1.12, .022, silver],
    ], .82);

    this.addBatch(satinBowGeometry(), satinMaterial(0xffffff, 0xffcc8b), [
      [ .68, .10, .83, .124, champagne], [-.54, -.08, 1.02, .052, gold],
      [ .68, .76, 1.25, .030, gold],
    ], .51);

    const gifts: Ornament[] = [
      [-.85, -.48, .71, .136, berry], [ .63, -.61, .76, .110, jade],
      [-.57, -.63, .68, .076, jade], [ .51, -.49, 1.00, .059, berry],
      [-.89, -.30, 1.16, .051, gold],
    ];
    this.addBatch(giftBody(), new THREE.MeshStandardMaterial({
      metalness: .16, roughness: .68, emissive: 0x381d18, emissiveIntensity: .38,
    }), gifts, .87);
    this.addBatch(giftTrim(), satinMaterial(champagne, 0xffdca6), gifts, .87, false);

    this.ribbons = this.makeRibbons();
    this.motes = this.makeMotes();
    this.group.add(this.ribbons, this.motes);
  }

  setQuality(fraction: number) {
    this.quality = THREE.MathUtils.clamp(fraction, .35, 1);
    this.motes.geometry.setDrawRange(0, Math.floor(this.maxMotes * this.quality));
  }

  update(time: number, camera: THREE.PerspectiveCamera, spread: number, turbo: number,
    focus: number, pulseAge: number, reduced: boolean) {
    if (!reduced) this.motionTime += Math.max(0, time - this.lastTime) * (1 + turbo * .65);
    this.lastTime = time;
    const reveal = THREE.MathUtils.smoothstep(spread, .22, .84);
    this.group.visible = reveal > .003;
    if (!this.group.visible) return;
    const centerDepth = Math.max(camera.position.distanceTo(this.target), 1);
    const pulse = !reduced && pulseAge >= .2 && pulseAge <= 1.65
      ? Math.sin(THREE.MathUtils.smoothstep(pulseAge, .20, 1.65) * Math.PI) : 0;
    const motionTime = this.motionTime;
    const portrait = THREE.MathUtils.smoothstep(camera.aspect, .51, 1.10);
    const screenScale = THREE.MathUtils.lerp(.49, 1, portrait);
    const depthFocus = 1 - focus * .14;
    this.cameraRotation.setFromRotationMatrix(camera.matrixWorld);

    for (const { mesh, layout, tilt } of this.batches) {
      mesh.count = Math.max(1, Math.ceil(layout.length * (.40 + this.quality * .60)));
      for (let i = 0; i < mesh.count; i++) {
        const [x, y, distance, size] = layout[i];
        const phase = i * 2.399 + x * 5.3 + y * 2.8 + distance * 1.9;
        const drift = motionTime * (.21 + Math.sin(phase) * .092) + phase;
        const open = THREE.MathUtils.smoothstep(reveal, .06 + (i % 4) * .041, .93);
        const orbit = motionTime * (.22 + (i % 4) * .045) + phase + Math.sin(motionTime) * turbo * .32;
        const low = THREE.MathUtils.smoothstep(-y, .28, .62);
        const depth = centerDepth * (distance + .048 * Math.cos(orbit) + .026 * Math.sin(drift * .71))
          * (1 - low * (1 - portrait) * .42);
        const radius = size * screenScale * Math.max(open, .0001) * depthFocus;
        const edge = .976 - radius / camera.aspect;
        const spreadX = x * (.66 + open * .34 + pulse * .025) + Math.cos(orbit) * (.021 + turbo * .018) * open;
        const spreadY = y * (.74 + open * .26) * THREE.MathUtils.lerp(.88, 1, portrait)
          + Math.sin(drift) * .035 * open + Math.sin(orbit) * pulse * .035;
        this.pose.position.set(THREE.MathUtils.clamp(spreadX, -edge, edge), spreadY, .5)
          .applyMatrix4(camera.projectionMatrixInverse);
        this.pose.position.multiplyScalar(depth / -this.pose.position.z).applyMatrix4(camera.matrixWorld);
        this.pose.position.y = Math.max(.24, this.pose.position.y);
        this.localRotation.set(
          Math.cos(drift * .96) * .58 * tilt,
          (Math.sin(orbit * .72) * 1.07 + Math.cos(phase) * .38) * tilt,
          (Math.cos(drift * .70) * .33 + Math.sin(phase) * .59) * tilt,
        );
        this.pose.quaternion.setFromEuler(this.localRotation).premultiply(this.cameraRotation);
        this.pose.scale.setScalar(radius * depth / camera.projectionMatrix.elements[5]);
        this.pose.updateMatrix();
        mesh.setMatrixAt(i, this.pose.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    }

    this.atmosphereUniforms.inverseProjection.value = camera.projectionMatrixInverse;
    this.atmosphereUniforms.centerDepth.value = centerDepth;
    this.atmosphereUniforms.aspect.value = camera.aspect;
    this.atmosphereUniforms.time.value = motionTime;
    this.atmosphereUniforms.strength.value = reveal * (1 - focus * .28);
    this.atmosphereUniforms.turbo.value = reduced ? 0 : turbo;
    this.atmosphereUniforms.pulse.value = pulse;
    this.motes.material.uniforms.pixelRatio.value = Math.min(window.devicePixelRatio, 1 + this.quality * .4);
  }

  private addBatch(geometry: THREE.BufferGeometry, material: THREE.Material, layout: Ornament[],
    tilt: number, colored = true) {
    const mesh = new THREE.InstancedMesh(geometry, material, layout.length);
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    if (colored) {
      const color = new THREE.Color();
      layout.forEach((ornament, i) => mesh.setColorAt(i, color.setHex(ornament[4])));
    }
    this.batches.push({ mesh, layout, tilt });
    this.group.add(mesh);
  }

  private makeRibbons() {
    const paths = [
      { points: [-.99, .10, -.90, .45, -.80, .85, -.34, .74], depth: 1.22, turn: .86, width: .015, tint: 0 },
      { points: [ .18, .81,  .41, .92,  .94, .83,  .99, .30], depth: 1.34, turn: -.74, width: .014, tint: 0 },
      { points: [ .99,-.38,  .78,-.09,  .64, .23,  .91, .53], depth: 1.09, turn: -.33, width: .015, tint: 2 },
      { points: [-.97,-.59, -.87,-.74, -.54,-.77, -.28,-.62], depth: .72, turn: 1.56, width: .018, tint: 1 },
      { points: [ .33,-.61,  .57,-.69,  .86,-.70,  .98,-.48], depth: .83, turn: .51, width: .017, tint: 0 },
      { points: [-.96,-.34, -.85,-.30, -.95, .02, -.71, .21], depth: .99, turn: -.56, width: .011, tint: 2 },
    ];
    const positions: number[] = [];
    const traces: number[] = [];
    const styles: number[] = [];
    const indices: number[] = [];
    const steps = 52;
    paths.forEach(({ points, depth, turn, width, tint }, index) => {
      const [x0, y0, x1, y1, x2, y2, x3, y3] = points;
      const curve = new THREE.CubicBezierCurve(
        new THREE.Vector2(x0, y0), new THREE.Vector2(x1, y1),
        new THREE.Vector2(x2, y2), new THREE.Vector2(x3, y3),
      );
      for (let j = 0; j <= steps; j++) {
        const u = j / steps;
        const { x, y } = curve.getPoint(u);
        const tangent = curve.getTangent(u);
        for (const side of [-1, 1]) {
          positions.push(x, y, depth);
          traces.push(-tangent.y * width * side, tangent.x * width * side, u, side);
          styles.push(turn, tint);
        }
        const offset = index * (steps + 1) * 2 + j * 2;
        if (j < steps) indices.push(offset, offset + 1, offset + 2, offset + 2, offset + 1, offset + 3);
      }
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('trace', new THREE.Float32BufferAttribute(traces, 4));
    geometry.setAttribute('style', new THREE.Float32BufferAttribute(styles, 2));
    geometry.setIndex(indices);
    const ribbons = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
      uniforms: this.atmosphereUniforms,
      vertexShader: /* glsl */ `
        attribute vec4 trace;
        attribute vec2 style;
        uniform float time;
        uniform float strength;
        uniform float turbo;
        uniform float pulse;
        varying vec4 along;
        ${projectAtDepth}
        void main() {
          float u = trace.z;
          float wave = sin(time * (.53 + turbo*.19) + u*6.5 + style.x);
          float tilt = .64 + .36 * sin(u*8. + time*.27 + style.x);
          vec2 p = position.xy * (.83 + strength*.17 + pulse*.018);
          p.y += wave*.023 + sin(u*4.1 - time*.28)*.013;
          p.y *= mix(.86,1.,smoothstep(.51,1.10,aspect));
          p += trace.xy * (tilt + pulse*.57);
          gl_Position = projectAtDepth(p, position.z + wave*.073 + u*.09);
          along = vec4(u,trace.w,style);
        }`,
      fragmentShader: /* glsl */ `
        uniform float time;
        uniform float strength;
        uniform float pulse;
        varying vec4 along;
        void main() {
          float edge = abs(along.y);
          float taper = smoothstep(0.,.19,along.x) * (1.-smoothstep(.80,1.,along.x));
          float current = pow(.5+.5*sin(along.x*17.-time*1.28+along.z*7.),5.);
          float lines = exp(-edge*23.) + exp(-abs(edge-.47)*32.)*.34;
          float haze = (1.-smoothstep(0.,1.,edge))*.12;
          vec3 tint = mix(vec3(1.,.73,.35),vec3(.69,.20,.16),step(.5,along.w));
          tint = mix(tint,vec3(.56,.80,.70),step(1.5,along.w));
          gl_FragColor = vec4(tint*(1.15+pulse*.48+current*.58),
            (lines+haze)*taper*strength*(.46+.35*current+.20*pulse));
          #include <colorspace_fragment>
        }`,
      side: THREE.DoubleSide, forceSinglePass: true, transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending,
    }));
    ribbons.frustumCulled = false;
    return ribbons;
  }

  private makeMotes() {
    const random = randomGenerator(7304);
    const seeds = new Float32Array(this.maxMotes * 3);
    const details = new Float32Array(this.maxMotes * 3);
    for (let i = 0; i < this.maxMotes; i++) {
      seeds.set([random(), random(), random()], i * 3);
      details.set([random(), random(), random()], i * 3);
    }
    const geometry = new THREE.BufferGeometry()
      .setAttribute('position', new THREE.BufferAttribute(seeds, 3))
      .setAttribute('seed', new THREE.BufferAttribute(details, 3));
    const points = new THREE.Points(geometry, new THREE.ShaderMaterial({
      uniforms: { ...this.atmosphereUniforms, pixelRatio: { value: 1 } },
      vertexShader: /* glsl */ `
        uniform float time;
        uniform float strength;
        uniform float turbo;
        uniform float pulse;
        uniform float pixelRatio;
        attribute vec3 seed;
        varying vec4 spark;
        ${projectAtDepth}
        void main() {
          float side = seed.x < .51 ? -1. : 1.;
          float arc = fract(position.x + time * (.024 + seed.z*.023) + turbo*sin(time*.94)*.054);
          float theta = arc*6.283185 + position.y*.9;
          float upper = step(.82,seed.z);
          float lower = step(.60,seed.z)*(1.-upper);
          float radius = .54 + position.z*.35 + sin(theta*.5)*.08;
          vec2 p = vec2(side*(radius + cos(theta)*.112),.081 + sin(theta)*(.31+position.y*.33));
          p.x += side*(position.y-.5)*.16;
          p = mix(p,vec2((position.y-.5)*1.94,.72+(seed.y-.5)*.26+sin(theta)*.053),upper);
          p.y = mix(p.y,-.61+sin(theta)*.12 + (seed.y-.5)*.13,lower);
          p *= .77 + strength*.23 + pulse*.035;
          p.y *= mix(.89,1.,smoothstep(.51,1.10,aspect));
          float distance = .68 + seed.y*.62 + upper*.16 - lower*.07 + cos(theta)*.12;
          gl_Position = projectAtDepth(p,distance);
          float flare = step(.988,position.y);
          float twinkle = .54 + .46*sin(seed.x*148. + time*(.55+seed.z*.91));
          gl_PointSize = pixelRatio*(1.35+pow(seed.z,5.)*3.+flare*(11.+twinkle*11.)) / distance;
          spark = vec4(seed.y,twinkle,flare,strength*(.48+.48*seed.z) * (1.+pulse*.3));
        }`,
      fragmentShader: /* glsl */ `
        varying vec4 spark;
        void main() {
          vec2 p = gl_PointCoord*2.-1.;
          float r = length(p);
          float core = 1.-smoothstep(.13,1.,r);
          float halo = exp(-r*r*5.3)*.36;
          float ray = exp(-min(abs(p.x),abs(p.y))*21.-max(abs(p.x),abs(p.y))*4.2)*.49;
          vec3 tint = mix(vec3(.62,.32,.095),vec3(1.,.80,.45),spark.x);
          tint = mix(tint,vec3(.56,.80,.72),step(.89,spark.x));
          gl_FragColor = vec4(tint*(1.08+spark.z*.28),
            (core*core*(.5+.43*spark.y)+spark.z*(halo+ray))*spark.w*(1.-smoothstep(.72,1.,r)));
          #include <colorspace_fragment>
        }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    points.frustumCulled = false;
    return points;
  }
}
