import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { randomGenerator, TAU } from './geometry';
import type { ExpansionVisualController } from './ExpansionVisualController';

const silveredFloor = {
  name: 'Silvered ice',
  uniforms: {
    tDiffuse: { value: null }, color: { value: new THREE.Color() }, textureMatrix: { value: new THREE.Matrix4() },
    texel: { value: new THREE.Vector2() }, strength: { value: .55 },
  },
  vertexShader: /* glsl */ `
    uniform mat4 textureMatrix;
    varying vec2 point;
    varying vec4 reflected;
    void main() {
      point = position.xy;
      reflected = textureMatrix * vec4(position,1.);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
    }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 texel;
    uniform float strength;
    varying vec2 point;
    varying vec4 reflected;
    void main() {
      vec2 uv = reflected.xy / reflected.w;
      vec2 drift = vec2(sin(point.y*10. + point.x*7.), cos(point.x*13. - point.y*4.));
      vec2 blur = texel * (1.6 + .70*length(point));
      uv += drift * blur * .20;
      vec4 mirror = texture2D(tDiffuse,uv)*.32;
      mirror += (texture2D(tDiffuse,uv+blur*vec2(.93,.55)) + texture2D(tDiffuse,uv-blur*vec2(.93,.55)))*.16;
      mirror += (texture2D(tDiffuse,uv+blur*vec2(.51,-.76)) + texture2D(tDiffuse,uv-blur*vec2(.51,-.76)))*.18;
      float f = exp(-length(point*vec2(.234,.29))*.64) * (1.-smoothstep(4.9,8.75,length(point)));
      float alpha = mirror.a * f * strength;
      gl_FragColor = vec4(mirror.rgb / max(mirror.a,.04) * vec3(.77,.94,1.),alpha);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
};

export class Atmosphere {
  readonly group = new THREE.Group();
  private readonly floor: THREE.Mesh<THREE.CircleGeometry, THREE.ShaderMaterial>;
  private readonly sparks: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly shock: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly shockRings: THREE.Mesh<THREE.TorusGeometry, THREE.ShaderMaterial>[] = [];
  private readonly crownWave: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly turnHalo: THREE.Mesh<THREE.TorusGeometry, THREE.ShaderMaterial>;
  private readonly mist: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>[] = [];
  private readonly reflector?: Reflector;
  private reflectionFraction = 1;
  private clock = 0;
  private nextReflection = 0;
  private lastWave = -12;
  private lastBurst = -12;
  private lastShock = -12;

  constructor(lean: boolean, reflective: boolean) {
    this.floor = new THREE.Mesh(new THREE.CircleGeometry(9.2, 100), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { time: { value: 0 }, wave: { value: -10 }, spread: { value: 0 }, energy: { value: 0 },
        rotating: { value: 0 }, contactDepth: { value: 1 } },
      vertexShader: /* glsl */ `
        varying vec2 point;
        void main() {
          point = position.xy;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
        }`,
      fragmentShader: /* glsl */ `
        uniform float time;
        uniform float wave;
        uniform float spread;
        uniform float energy;
        uniform float rotating;
        uniform float contactDepth;
        varying vec2 point;
        float line(float r, float width) {
          return 1. - smoothstep(width*.35,width,abs(r));
        }
        void main() {
          float radius = length(point);
          float angle = atan(point.y,point.x);
          float soft = exp(-radius*radius*.115);
          float major = 2.76 + spread*3.04;
          float ring1 = line(radius - major,.019) * .47;
          float ticks = smoothstep(.01,.30,abs(sin((angle+time*.061)*72.)));
          float ring2 = line(radius - major-.28,.018) * ticks * .51;
          float ring3 = line(radius - major-.62,.018) * (.51 + .49*sin(angle*2.7-time*.52)) * .34;
          float etch = line(radius - major+.42,.014) * .39 * smoothstep(.1,.39,abs(sin((angle-time*.034)*35.)));
          float pulse = 0.;
          for (int i=0;i<4;i++) {
            float delay = float(i) * .106;
            float age = wave-delay;
            float power = smoothstep(0.,.105,age) * (1.-smoothstep(.43,1.16,age));
            float r = .43 + age * (7.15 - float(i)*.33);
            pulse += (line(radius-r,.033)*.52+line(radius-r,.22)*.31) * power;
          }
          float edge = 1.-smoothstep(6.7,9.2,radius);
          float trace = ring1 + ring2 + ring3 + etch + pulse;
          vec3 shade = mix(vec3(.009,.060,.054),vec3(.57,.35,.14),min(1.,trace*1.65));
          shade *= 1.-exp(-radius*radius*.91) * (.30 + contactDepth*.31);
          gl_FragColor = vec4(shade,min(.82,(soft*(.19+energy*.35)+trace*(.76+energy*.40+rotating*.24))*edge));
          #include <colorspace_fragment>
        }`,
    }));
    this.floor.rotation.x = -Math.PI / 2;
    this.floor.position.y = -.122;
    this.floor.renderOrder = 0;
    if (reflective) {
      const reflector = new Reflector(new THREE.CircleGeometry(9.05, 72), {
        textureWidth: 420, textureHeight: 240, multisample: 0, clipBias: .002, shader: silveredFloor,
      });
      const material = reflector.material as THREE.ShaderMaterial;
      material.transparent = true;
      material.depthWrite = false;
      material.uniforms.strength.value = lean ? .45 : .66;
      reflector.rotation.x = -Math.PI / 2;
      reflector.position.y = -.118;
      reflector.renderOrder = 1;
      reflector.frustumCulled = false;
      const renderReflection = reflector.onBeforeRender;
      reflector.onBeforeRender = (...args) => {
        if (this.clock < this.nextReflection) return;
        this.nextReflection = this.clock + (this.reflectionFraction < .7 ? .115 : lean ? .070 : .048);
        renderReflection.apply(reflector, args);
      };
      this.reflector = reflector;
      this.group.add(reflector);
    }

    this.sparks = this.makeOrnamentBurst();
    this.shock = this.makeGalaxyBurst(lean ? 1420 : 3550);
    this.crownWave = this.makeCrownWave(lean ? 140 : 310);
    this.turnHalo = this.makeTurnHalo();
    this.group.add(this.floor, this.sparks, this.shock, this.crownWave, this.turnHalo);
    const shell = new THREE.TorusGeometry(1, .014, 8, lean ? 112 : 192);
    for (let index = 0; index < 3; index++) {
      const ring = this.makeShockRing(shell, index);
      this.shockRings.push(ring);
      this.group.add(ring);
    }
    for (let i = 0; i < 3; i++) {
      const haze = new THREE.Mesh(new THREE.PlaneGeometry(38 - i * 6, 28 - i * 5), new THREE.ShaderMaterial({
        uniforms: { time: { value: 0 }, depth: { value: i * .76 }, spread: { value: 0 }, radiance: { value: 0 } },
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        vertexShader: /* glsl */ `
          varying vec2 across;
          void main() {
            across = uv * 2. - 1.;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
          }`,
        fragmentShader: /* glsl */ `
          varying vec2 across;
          uniform float time;
          uniform float depth;
          uniform float spread;
          uniform float radiance;
          float layer(vec2 p) {
            return .52 + .27 * sin(p.x*4.9 - p.y*5.) + .13 * sin(p.x*13. + p.y*8. + .5)
              + .08 * sin(p.x*15. - p.y*16. - .9);
          }
          void main() {
            vec2 p = across;
            float shift = time*.091+depth*3.1;
            float mist = layer(p + vec2(sin(shift)*.25,cos(shift*.85)*.11));
            float wisp = exp(-pow((p.y+.08+.15*sin(p.x*4.+shift*.18))*3.05,2.));
            float stretch = .68 + spread*.32;
            float edge = (1. - smoothstep(.35, .99, abs(p.x))) * (1.-smoothstep(.28,1.,abs(p.y)));
            float rays = 0.;
            for (int i = 0; i < 3; i++) {
              float s = float(i);
              float lean = .30 - s*.42 + depth*.01;
              float axis = (.2-s*.13) + (1.-p.y)*lean;
              float ray = (p.x-axis) / (.026+(1.-p.y)*(.058+s*.015));
              rays += exp(-ray*ray) * (.21 + .07*sin(shift+s*3.6));
            }
            float light = rays * smoothstep(-.75,.65,p.y) * (.18 + radiance * .42);
            vec3 teal = mix(vec3(.038,.17,.141),vec3(.13,.24,.41),depth*.46);
            vec3 color = mix(teal,vec3(.44,.33,.17),clamp(rays*.52,0.,.55));
            gl_FragColor = vec4(color, edge * (wisp*mist*(.128 + radiance*.095)*stretch+light) * (.94-depth*.20));
            #include <colorspace_fragment>
          }`,
      }));
      haze.position.set((i - 1) * 1.9, 4.1 + i * 1.4, -8.0 - i * 9);
      haze.renderOrder = -8 + i;
      this.mist.push(haze);
      this.group.add(haze);
    }
  }

  setSize(width: number, height: number, fraction: number) {
    this.floor.material.uniforms.contactDepth.value = fraction;
    this.shock.geometry.setDrawRange(0, Math.round(this.shock.geometry.attributes.position.count * fraction));
    if (!this.reflector) return;
    this.reflectionFraction = fraction;
    const target = this.reflector.getRenderTarget();
    const scale = fraction < .72 ? .23 : .33;
    target.setSize(Math.max(16, Math.round(width * scale)), Math.max(16, Math.round(height * scale)));
    (this.reflector.material as THREE.ShaderMaterial).uniforms.texel.value.set(1 / target.width, 1 / target.height);
  }

  connectReflection(camera: THREE.PerspectiveCamera) {
    this.reflector?.getReflectionCamera(camera).layers.set(2);
  }

  wave(time: number) { this.lastWave = time; }

  galaxyBurst(time: number) {
    this.lastShock = time;
  }

  burst(origin: THREE.Vector3, time: number) {
    this.sparks.material.uniforms.origin.value.copy(origin);
    this.lastBurst = time;
  }

  update(time: number, spread: number, ratio: number, light: ExpansionVisualController,
    turning: number, topper: THREE.Vector3) {
    this.clock = time;
    const floor = this.floor.material.uniforms;
    floor.time.value = time;
    floor.wave.value = time - this.lastWave;
    floor.spread.value = .12 * spread + .88 * THREE.MathUtils.smoothstep(spread, .22, .92);
    floor.energy.value = light.floor;
    floor.rotating.value = turning;
    const age = time - this.lastBurst;
    this.sparks.visible = age < .90;
    this.sparks.material.uniforms.age.value = age;
    this.sparks.material.uniforms.ratio.value = ratio;
    const shockAge = time - this.lastShock;
    this.shock.visible = shockAge < 1.23;
    this.shock.material.uniforms.age.value = shockAge;
    this.shock.material.uniforms.ratio.value = ratio;
    this.shockRings.forEach((ring, index) => {
      const age = light.shockAge - .059 * index;
      ring.visible = age > 0 && age < .73;
      if (!ring.visible) return;
      const radius = .46 + age * (13.8 - .83 * index);
      ring.scale.set(radius, radius, radius * .54);
      ring.rotation.z = index * .43 + age * .49;
      ring.material.uniforms.age.value = age;
    });
    this.crownWave.visible = light.activationAge < .94 && light.pulse > .004;
    this.crownWave.position.copy(topper);
    this.crownWave.material.uniforms.age.value = light.activationAge;
    this.crownWave.material.uniforms.power.value = light.pulse;
    this.crownWave.material.uniforms.ratio.value = ratio;
    this.turnHalo.visible = turning > .02;
    this.turnHalo.scale.setScalar(2.85 + spread * 1.67);
    this.turnHalo.position.y = .96 + .28 * spread;
    this.turnHalo.rotation.set(-Math.PI / 2 + .13 * Math.sin(time*.65), .14, time * .61, 'YXZ');
    this.turnHalo.material.uniforms.on.value = turning;
    this.turnHalo.material.uniforms.time.value = time;
    for (const haze of this.mist) {
      haze.material.uniforms.time.value = time;
      haze.material.uniforms.spread.value = spread;
      haze.material.uniforms.radiance.value = light.atmosphere;
    }
  }

  dispose() {
    this.reflector?.getRenderTarget().dispose();
  }

  private makeShockRing(geometry: THREE.TorusGeometry, index: number) {
    const ring = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
      uniforms: { age: { value: 0 }, seed: { value: index * 1.7 } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
        }`,
      fragmentShader: /* glsl */ `
        uniform float age;
        uniform float seed;
        varying vec2 vUv;
        void main() {
          float crest = pow(.5 + .5 * sin(vUv.x*18.8496 - age*8. + seed), 2.);
          float filament = .55 + .45 * cos(vUv.x*37.6991 - age*15. + seed);
          float strength = smoothstep(.01,.095,age) * (1. - smoothstep(.32,.73,age));
          vec3 gold = mix(vec3(1.8,.59,.09), vec3(2.4,1.61,.73), crest);
          gl_FragColor = vec4(gold, strength * (.19 + crest*.48 + filament*.14) / (1. + seed*.15));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    ring.position.y = 2.66 - index * .57;
    ring.rotation.set(-1.21 + (index - 1) * .44, (index - 1) * .61, 0, 'YXZ');
    ring.visible = false;
    ring.renderOrder = 6;
    return ring;
  }

  private makeTurnHalo() {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1, .009, 8, 192), new THREE.ShaderMaterial({
      uniforms: { on: { value: 0 }, time: { value: 0 } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
        }`,
      fragmentShader: /* glsl */ `
        uniform float on;
        uniform float time;
        varying vec2 vUv;
        void main() {
          float shine = pow(.5 + .5*cos(vUv.x*12.566 - time*2.04), 7.);
          float ticks = smoothstep(.14,.48,abs(sin(vUv.x*201.06)));
          float core = .25 + .75 * pow(.5+.5*cos(vUv.y*6.2831),2.);
          gl_FragColor = vec4(1.0,.67,.30, on*(.18+shine*.62)*core*(.48+ticks*.52));
          #include <colorspace_fragment>
        }`,
    }));
    ring.visible = false;
    ring.renderOrder = 8;
    return ring;
  }

  private makeCrownWave(count: number) {
    const random = randomGenerator(912);
    const coordinates = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) coordinates.set([random(), random(), random()], i * 3);
    const geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(coordinates, 3));
    const wave = new THREE.Points(geometry, new THREE.ShaderMaterial({
      uniforms: { age: { value: 0 }, power: { value: 0 }, ratio: { value: 1 } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        uniform float age;
        uniform float power;
        uniform float ratio;
        varying float alpha;
        void main() {
          float a = position.x*6.2831853;
          float radius = (.29+age*3.95)*(.74 + position.z*.34);
          vec3 p = vec3(cos(a)*radius,(position.y-.5)*radius*.56,sin(a)*radius*.67);
          vec4 mv = modelViewMatrix*vec4(p,1.);
          alpha = power * (.28+position.z*.72);
          gl_Position = projectionMatrix*mv;
          gl_PointSize = clamp(ratio*(2.2+position.z*7.) * 10./max(1.,-mv.z),1.,11.);
        }`,
      fragmentShader: /* glsl */ `
        varying float alpha;
        void main() {
          float core = 1. - smoothstep(.05,1.,length(gl_PointCoord*2.-1.));
          gl_FragColor = vec4(1.,.72,.37,core*core*alpha);
          #include <colorspace_fragment>
        }`,
    }));
    wave.frustumCulled = false;
    wave.visible = false;
    wave.renderOrder = 8;
    return wave;
  }

  private makeOrnamentBurst() {
    const random = randomGenerator(980);
    const count = 138;
    const vectors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const angle = random() * TAU;
      const v = .16 + random() * 1.65;
      vectors[i * 3] = Math.cos(angle) * v;
      vectors[i * 3 + 1] = .22 + random() * 1.35;
      vectors[i * 3 + 2] = Math.sin(angle) * v;
    }
    const geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(vectors, 3));
    const sparks = new THREE.Points(geometry, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { origin: { value: new THREE.Vector3() }, age: { value: 12 }, ratio: { value: 1 } },
      vertexShader: /* glsl */ `
        uniform vec3 origin;
        uniform float age;
        uniform float ratio;
        varying float opacity;
        void main() {
          vec3 p = origin + position * (1.-exp(-age*2.));
          p.y -= age*age*.42;
          opacity = (1.-smoothstep(.03,.86,age))*min(1.,position.y);
          vec4 mv = modelViewMatrix * vec4(p,1.);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp((3.5+position.y*3.)*ratio*10./max(1.,-mv.z),1.,11.);
        }`,
      fragmentShader: /* glsl */ `
        varying float opacity;
        void main() {
          float r = length(gl_PointCoord*2.-1.);
          gl_FragColor = vec4(1.,.68,.28,(1.-smoothstep(.02,1.,r))*opacity);
          #include <colorspace_fragment>
        }`,
    }));
    sparks.frustumCulled = false;
    sparks.renderOrder = 7;
    sparks.visible = false;
    return sparks;
  }

  private makeGalaxyBurst(count: number) {
    const random = randomGenerator(65558);
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) positions.set([random(), random(), random()], i * 3);
    const geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const points = new THREE.Points(geometry, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { age: { value: 2 }, ratio: { value: 1 } },
      vertexShader: /* glsl */ `
        uniform float age;
        uniform float ratio;
        varying float alpha;
        varying float warmth;
        void main() {
          float reveal = smoothstep(.008,.11,age) * (1.-smoothstep(.25,1.12,age));
          float a = position.x*6.2831853 + age*(position.y-.5)*1.88;
          float r = .35 + (3.5+position.z*9.5)*(1.-exp(-age*3.65));
          float lift = (position.y-.5)*2.;
          float span = sqrt(max(0.,1.-lift*lift));
          float height = max(-.18, 2.81 + lift*r*.66 + age*.38);
          vec4 view = modelViewMatrix * vec4(cos(a)*r*span,height,sin(a)*r*span*.93,1.);
          alpha = reveal*(.19+pow(position.z,2.)*.76)*smoothstep(.55,2.4,-view.z);
          warmth = position.z;
          gl_Position = projectionMatrix * view;
          gl_PointSize = clamp(ratio*(1.32+pow(position.z,4.)*10.1)*12./max(2.,-view.z),1.,17.);
        }`,
      fragmentShader: /* glsl */ `
        varying float alpha;
        varying float warmth;
        void main() {
          vec2 p = gl_PointCoord*2.-1.;
          float r = length(p);
          float point = 1.-smoothstep(.0,1.,r);
          vec3 gold = mix(vec3(.95,.39,.105),vec3(1.75,1.03,.43),warmth);
          gl_FragColor = vec4(gold*(.91+point*.54),alpha*point*point);
          #include <colorspace_fragment>
        }`,
    }));
    points.frustumCulled = false;
    points.visible = false;
    points.renderOrder = 8;
    return points;
  }
}
