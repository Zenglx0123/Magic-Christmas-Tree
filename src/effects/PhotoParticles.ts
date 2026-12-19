import {
  BufferAttribute,
  BufferGeometry,
  DynamicDrawUsage,
  Group,
  Points,
  ShaderMaterial,
  Vector3,
} from 'three'

interface ParticleBuffer {
  points: Points<BufferGeometry, ShaderMaterial>
  positions: Float32Array
  sizes: Float32Array
  opacity: Float32Array
}

const ORBIT_PARTICLES = 5
const TRAIL_CAPACITY = 216

export class PhotoParticles {
  private readonly material = new ShaderMaterial({
    uniforms: { uPixelRatio: { value: Math.max(1, window.devicePixelRatio || 1) } },
    vertexShader: /* glsl */ `
      attribute float aSize;
      attribute float aOpacity;
      varying float vOpacity;
      uniform float uPixelRatio;
      void main() {
        vec4 view = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * view;
        gl_PointSize = clamp(aSize * uPixelRatio * 16.0 / max(2.0, -view.z), 1.0, 13.0);
        vOpacity = aOpacity;
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vOpacity;
      void main() {
        float distanceToCenter = length(gl_PointCoord - 0.5);
        float falloff = 1.0 - smoothstep(0.03, 0.5, distanceToCenter);
        float core = 1.0 - smoothstep(0.0, 0.17, distanceToCenter);
        if (vOpacity * falloff < 0.005) discard;
        vec3 gold = mix(vec3(0.94, 0.56, 0.19), vec3(1.0, 0.96, 0.80), core);
        vec2 p = abs(gl_PointCoord - 0.5);
        float glint = exp(-min(p.x, p.y) * 45.0 - max(p.x, p.y) * 10.0);
        gl_FragColor = vec4(gold, vOpacity * clamp(falloff * falloff + glint * 0.22, 0.0, 1.0));
        #include <colorspace_fragment>
      }
    `,
    depthWrite: false,
    transparent: true,
    toneMapped: false,
  })

  private readonly orbit: ParticleBuffer
  private readonly trail: ParticleBuffer
  private readonly ages = new Float32Array(TRAIL_CAPACITY)
  private readonly lifetimes = new Float32Array(TRAIL_CAPACITY)
  private readonly velocities = new Float32Array(TRAIL_CAPACITY * 3)
  private readonly position = new Vector3()
  private trailIndex = 0
  private trailVisibleUntil = 0
  private time = 0

  constructor(parent: Group, cardCapacity: number) {
    this.orbit = this.makeBuffer(cardCapacity * ORBIT_PARTICLES)
    this.trail = this.makeBuffer(TRAIL_CAPACITY)
    this.trail.points.layers.set(1)
    this.orbit.points.name = 'Memory card sparkles'
    this.trail.points.name = 'Memory release sparks'
    this.orbit.points.renderOrder = 2
    this.trail.points.renderOrder = 20
    parent.add(this.orbit.points, this.trail.points)
  }

  writeOrbit(index: number, card: Group, width: number, height: number, emphasized: boolean): void {
    for (let i = 0; i < ORBIT_PARTICLES; i++) {
      const particle = index * ORBIT_PARTICLES + i
      const phase = this.time * (0.24 + i * 0.041) + index * 1.76 + i * 1.27
      this.position.set(
        Math.cos(phase) * (width * 0.71 + i * 0.024),
        Math.sin(phase) * (height * 0.66 + i * 0.04),
        0.045 + Math.sin(phase * 1.9) * 0.17,
      )
      this.position.applyMatrix4(card.matrixWorld).toArray(this.orbit.positions, 3 * particle)
      this.orbit.opacity[particle] = (0.30 + 0.14 * Math.sin(phase * 3)) * (emphasized ? 1.5 : 1)
      this.orbit.sizes[particle] = 1.75 + (i % 3) * 0.7
    }
  }

  emit(card: Group, width: number, height: number, count: number): void {
    for (let i = 0; i < count; i++) {
      const particle = this.trailIndex++ % TRAIL_CAPACITY
      const offset = 3 * particle
      this.position.set(
        (Math.random() - 0.5) * width * 0.80,
        (Math.random() - 0.5) * height * 0.74,
        -0.085,
      ).applyMatrix4(card.matrixWorld)
        .toArray(this.trail.positions, offset)
      this.velocities[offset] = (Math.random() - 0.5) * 0.54
      this.velocities[offset + 1] = 0.02 + Math.random() * 0.39
      this.velocities[offset + 2] = (Math.random() - 0.71) * 0.74
      this.ages[particle] = 0
      this.lifetimes[particle] = 0.35 + Math.random() * 0.52
      this.trail.sizes[particle] = 1.1 + Math.random() * 2.9
    }
    this.trailVisibleUntil = this.time + 0.85
  }

  beginFrame(time: number): void {
    this.time = time
    this.orbit.opacity.fill(0)
  }

  commitFrame(dt: number, cardCount: number): void {
    this.orbit.points.geometry.setDrawRange(0, cardCount * ORBIT_PARTICLES)
    this.flush(this.orbit)

    this.trail.points.visible = this.time < this.trailVisibleUntil
    if (!this.trail.points.visible) return
    for (let i = 0; i < TRAIL_CAPACITY; i++) {
      this.ages[i] += dt
      const lifetime = this.lifetimes[i]
      if (lifetime === 0 || this.ages[i] >= lifetime) {
        this.trail.opacity[i] = 0
        continue
      }
      const offset = i * 3
      this.trail.positions[offset] += this.velocities[offset] * dt
      this.trail.positions[offset + 1] += this.velocities[offset + 1] * dt
      this.trail.positions[offset + 2] += this.velocities[offset + 2] * dt
      this.trail.opacity[i] = 0.88 * (1 - this.ages[i] / lifetime) ** 1.35
    }
    this.flush(this.trail)
  }

  clear(): void {
    this.lifetimes.fill(0)
    this.trail.opacity.fill(0)
    this.trailVisibleUntil = 0
  }

  dispose(): void {
    for (const { points } of [this.orbit, this.trail]) {
      points.removeFromParent()
      points.geometry.dispose()
    }
    this.material.dispose()
  }

  private makeBuffer(capacity: number): ParticleBuffer {
    const geometry = new BufferGeometry()
    const positions = new Float32Array(capacity * 3)
    const sizes = new Float32Array(capacity)
    const opacity = new Float32Array(capacity)
    geometry.setAttribute('position', new BufferAttribute(positions, 3).setUsage(DynamicDrawUsage))
    geometry.setAttribute('aSize', new BufferAttribute(sizes, 1).setUsage(DynamicDrawUsage))
    geometry.setAttribute('aOpacity', new BufferAttribute(opacity, 1).setUsage(DynamicDrawUsage))
    const points = new Points(geometry, this.material)
    points.frustumCulled = false
    return { points, positions, sizes, opacity }
  }

  private flush({ points }: ParticleBuffer): void {
    points.geometry.attributes.position.needsUpdate = true
    points.geometry.attributes.aSize.needsUpdate = true
    points.geometry.attributes.aOpacity.needsUpdate = true
  }
}
