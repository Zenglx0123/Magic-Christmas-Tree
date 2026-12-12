import * as THREE from 'three';
import { makeSatinStrip } from './ChristmasDecorations';

const fabricVertex = /* glsl */ `
  uniform float time;
  uniform float spread;
  uniform float phase;
  uniform float turns;
  uniform float extent;
  uniform float width;
  varying vec2 vCloth;
  varying vec3 vViewPoint;
  void main() {
    float t = uv.x;
    float opened = .12 * spread + .88 * smoothstep(.13,.88,spread);
    float atRest = t * 6.2831853 * turns + phase;
    float arc = t * (12.1 + extent * .41) + phase + time * (.049 + extent * .007);
    float y = .34 + t * 5.38 + sin(atRest * 1.98) * .093;
    float restRadius = (.075 + 2.29 * pow(max(0.,1. - y / 5.86), .83)) * 1.13 + .085;
    float orbitRadius = extent * (.48 + t * .52) + sin(t * 9.2 + phase) * .28;
    float orbitY = 4.93 - t * 3.64 + sin(arc + phase) * orbitRadius * .30;
    vec3 compact = vec3(cos(atRest) * restRadius, y, sin(atRest) * restRadius);
    vec3 orbital = vec3(cos(arc) * orbitRadius, orbitY, sin(arc) * orbitRadius * .77);
    vec3 p = mix(compact, orbital, opened);
    float twisted = .43 * sin(t * 23.68 - time * .66 + phase) + .18 * sin(t * 58. + time * .22);
    float taper = .5 + .5 * smoothstep(0., .052, t) * (1. - smoothstep(.945, 1., t));
    float halfWidth = width * taper * (1. - opened * .15);
    float across = position.y;
    float fold = .021 * (across * across - .50) * sin(t * 49.2 + time * 1.22 + phase);
    vec2 radial = normalize(mix(vec2(cos(atRest),sin(atRest)),vec2(cos(arc),sin(arc)),opened) + vec2(.00001));
    p.xz += radial * (across * halfWidth * sin(twisted) + position.z * .48 + fold);
    p.y += across * halfWidth * cos(twisted);
    vec4 view = modelViewMatrix * vec4(p,1.);
    vViewPoint = view.xyz;
    vCloth = uv;
    gl_Position = projectionMatrix * view;
  }
`;

const fabricFragment = /* glsl */ `
  uniform float time;
  uniform float energy;
  uniform float wake;
  uniform float phase;
  uniform vec3 tint;
  varying vec2 vCloth;
  varying vec3 vViewPoint;
  void main() {
    float selvedge = smoothstep(.82,.98,abs(vCloth.y * 2. - 1.));
    vec3 n = normalize(cross(dFdx(vViewPoint),dFdy(vViewPoint)) + vec3(.000001));
    float lambert = .42 + .53 * abs(dot(n,vec3(-.59,.49,.64)));
    float fold = .77 + .23 * pow(.5 + .5 * cos(vCloth.y * 6.2831853 + vCloth.x * 12.),2.);
    float traveling = pow(.5 + .5 * cos(vCloth.x * 73. - time * (2.2 + phase * .29)),5.);
    float thread = .925 + .075 * cos(vCloth.y * 224. + vCloth.x * 49.);
    vec3 satin = tint * lambert * fold * thread * (1.04 + energy * .59 + wake * .41);
    vec3 sliver = vec3(.83,.47,.17) * traveling * (.21 + energy * .33 + wake * .29);
    vec3 stitched = vec3(.55,.295,.115) * selvedge * (.32 + energy * .53 + traveling * .24);
    gl_FragColor = vec4(satin + sliver + stitched,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export class SatinGarlands {
  readonly group = new THREE.Group();
  private readonly time = { value: 0 };
  private readonly spread = { value: 0 };
  private readonly energy = { value: 0 };
  private readonly wake = { value: 0 };

  constructor(lean: boolean) {
    const geometry = makeSatinStrip(lean ? 130 : 215);
    const paths = [
      { tint: 0xc38d4c, phase: .21, turns: 3.41, extent: 6.10, width: .064, name: 'Champagne satin' },
      { tint: 0x842338, phase: 2.22, turns: 3.07, extent: 5.61, width: .071, name: 'Wine satin' },
      { tint: 0xc9a987, phase: 4.18, turns: 2.78, extent: 4.93, width: .051, name: 'Ivory satin' },
    ];
    for (const { tint, phase, turns, extent, width, name } of paths) {
      const material = new THREE.ShaderMaterial({
        vertexShader: fabricVertex, fragmentShader: fabricFragment, side: THREE.DoubleSide,
        uniforms: {
          time: this.time, spread: this.spread, energy: this.energy, wake: this.wake,
          tint: { value: new THREE.Color(tint) }, phase: { value: phase }, turns: { value: turns },
          extent: { value: extent }, width: { value: width },
        },
      });
      const strand = new THREE.Mesh(geometry, material);
      strand.name = name;
      strand.frustumCulled = false;
      this.group.add(strand);
    }
  }

  update(time: number, spread: number, wake: number, energy: number) {
    this.time.value = time;
    this.spread.value = spread;
    this.wake.value = wake;
    this.energy.value = energy;
  }
}
