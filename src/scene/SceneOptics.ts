import * as THREE from 'three';

const fullscreenVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy,0.,1.);
  }`;

const gaussian = /* glsl */ `
  vec4 blur(vec2 center) {
    vec4 value = sampleSource(center) * .19648255;
    value += (sampleSource(center+stride*1.4117647)+sampleSource(center-stride*1.4117647))*.29690696;
    value += (sampleSource(center+stride*3.2941176)+sampleSource(center-stride*3.2941176))*.09447040;
    value += (sampleSource(center+stride*5.1764706)+sampleSource(center-stride*5.1764706))*.01038136;
    return value;
  }`;

export class SceneOptics {
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2);
  private readonly screen = new THREE.Scene();
  private readonly sceneColor: THREE.WebGLRenderTarget;
  private readonly glowHorizontal?: THREE.WebGLRenderTarget;
  private readonly glowVertical?: THREE.WebGLRenderTarget;
  private readonly screenQuad: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private enableBloom = false;

  private readonly filter = new THREE.ShaderMaterial({
    depthWrite: false,
    depthTest: false,
    vertexShader: fullscreenVertex,
    uniforms: {
      color: { value: null }, stride: { value: new THREE.Vector2() },
      extract: { value: false }, threshold: { value: 1.08 },
    },
    fragmentShader: /* glsl */ `
      uniform sampler2D color;
      uniform vec2 stride;
      uniform bool extract;
      uniform float threshold;
      varying vec2 vUv;
      vec4 sampleSource(vec2 uv) {
        vec4 sampleValue = texture2D(color,uv);
        if (!extract) return sampleValue;
        float light = dot(sampleValue.rgb,vec3(.213,.715,.072));
        float bright = smoothstep(threshold,threshold+1.14,light);
        return vec4(min(sampleValue.rgb,vec3(2.4))*bright,0.);
      }
      ${gaussian}
      void main() { gl_FragColor = blur(vUv); }`,
  });

  private readonly composite = new THREE.ShaderMaterial({
    depthWrite: false,
    depthTest: false,
    vertexShader: fullscreenVertex,
    uniforms: {
      color: { value: null }, glow: { value: null }, strength: { value: 0 },
      focus: { value: 0 }, greeting: { value: 0 },
    },
    fragmentShader: /* glsl */ `
      uniform sampler2D color;
      uniform sampler2D glow;
      uniform float strength;
      uniform float focus;
      uniform float greeting;
      varying vec2 vUv;
      void main() {
        vec4 base = texture2D(color,vUv);
        vec3 bloom = texture2D(glow,vUv).rgb*strength;
        float aura = max(max(bloom.r,bloom.g),bloom.b);
        float alpha = min(1.,base.a+aura*.45);
        vec3 graded = base.rgb * mix(vec3(1.),vec3(.64,.82,.75),greeting);
        vec3 lit = graded * mix(1.,.78,focus) + bloom;
        gl_FragColor = vec4(lit/max(alpha,.001),alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor.rgb *= alpha;
      }`,
  });

  constructor(private readonly renderer: THREE.WebGLRenderer, highRange: boolean) {
    this.sceneColor = new THREE.WebGLRenderTarget(1, 1, {
      type: highRange ? THREE.HalfFloatType : THREE.UnsignedByteType, depthBuffer: true,
    });
    if (highRange) {
      this.glowHorizontal = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
      this.glowVertical = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
    }
    this.screenQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.composite);
    this.screenQuad.frustumCulled = false;
    this.screen.add(this.screenQuad);
  }

  resize(width: number, height: number, ratio: number, fraction: number) {
    this.sceneColor.setSize(Math.max(1, Math.floor(width * ratio)), Math.max(1, Math.floor(height * ratio)));
    this.enableBloom = Boolean(this.glowHorizontal && fraction >= .7);
    if (!this.enableBloom || !this.glowHorizontal || !this.glowVertical) return;
    const glowWidth = Math.max(16, Math.min(760, Math.round(width * .36 * fraction)));
    const glowHeight = Math.max(16, Math.round(height * .36 * fraction));
    this.glowHorizontal.setSize(glowWidth, glowHeight);
    this.glowVertical.setSize(glowWidth, glowHeight);
  }

  prepare(object: THREE.Object3D, scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
    const previous = this.renderer.getRenderTarget();
    this.renderer.setRenderTarget(this.enableBloom ? this.sceneColor : null);
    try {
      this.renderer.compile(object, camera, scene);
    } finally {
      this.renderer.setRenderTarget(previous);
    }
  }

  draw(scene: THREE.Scene, camera: THREE.PerspectiveCamera, focus: number, bloom: number, greeting = 0) {
    camera.layers.set(0);
    if (this.enableBloom || focus > .022 || greeting > .022) {
      this.renderScene(scene, camera, this.sceneColor);
      const uniforms = this.composite.uniforms;
      uniforms.color.value = this.sceneColor.texture;
      uniforms.glow.value = this.sceneColor.texture;
      uniforms.strength.value = 0;
      if (this.enableBloom && this.glowHorizontal && this.glowVertical) {
        this.blurFrom(this.sceneColor.texture, this.glowHorizontal, 1.12 / this.glowHorizontal.width, 0, true);
        this.blurFrom(this.glowHorizontal.texture, this.glowVertical, 0, 1.17 / this.glowVertical.height, false);
        uniforms.glow.value = this.glowVertical.texture;
        uniforms.strength.value = bloom * (1 - focus * .42) * (1 - greeting * .17);
      }
      uniforms.focus.value = focus;
      uniforms.greeting.value = greeting;
      this.renderQuad(this.composite, null);
    } else {
      this.renderScene(scene, camera, null);
    }
    this.renderer.clearDepth();
    camera.layers.set(1);
    this.renderer.render(scene, camera);
    camera.layers.set(0);
  }

  dispose() {
    this.sceneColor.dispose();
    this.glowHorizontal?.dispose();
    this.glowVertical?.dispose();
    this.screenQuad.geometry.dispose();
    this.composite.dispose();
    this.filter.dispose();
  }

  private renderScene(scene: THREE.Scene, camera: THREE.Camera, destination: THREE.WebGLRenderTarget | null) {
    this.renderer.setRenderTarget(destination);
    this.renderer.clear();
    this.renderer.render(scene, camera);
  }

  private blurFrom(source: THREE.Texture, destination: THREE.WebGLRenderTarget, x: number, y: number, extract: boolean) {
    const uniforms = this.filter.uniforms;
    uniforms.color.value = source;
    uniforms.stride.value.set(x, y);
    uniforms.extract.value = extract;
    this.renderQuad(this.filter, destination);
  }

  private renderQuad(material: THREE.ShaderMaterial, destination: THREE.WebGLRenderTarget | null) {
    this.screenQuad.material = material;
    this.renderer.setRenderTarget(destination);
    if (destination === null) this.renderer.clear();
    this.renderer.render(this.screen, this.camera);
  }
}
