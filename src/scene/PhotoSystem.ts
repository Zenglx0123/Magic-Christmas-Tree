import {
  BoxGeometry,
  CanvasTexture,
  Euler,
  Group,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  Raycaster,
  ShaderMaterial,
  SRGBColorSpace,
  Texture,
  TextureLoader,
  Vector2,
  Vector3,
} from 'three'
import type { Intersection, PerspectiveCamera, Scene } from 'three'
import { PhotoParticles } from '../effects/PhotoParticles'
import { galaxyOrbitScale, treeRadius } from './geometry'

const DEMO_NAMES = [
  'Winter at the cabin',
  'Candle in the window',
  'Christmas market',
  'Heirloom ornaments',
  'First snow',
  'A ribbon of light',
  'December night',
  'Pine and brass',
  'The hand-tied bow',
  'Lantern trail',
]
const MAX_CARDS = 24
const MAX_TEXTURE_SIDE = 1280
const MAX_FILE_BYTES = 40 * 1024 * 1024
const HOME_SCALE = 0.70
const ART_Z = 0.026
const INITIAL_LAYOUT = [
  { height: 2.3, angle: -0.92, orbit: -1.13, radius: 5.65, band: -0.44 },
  { height: 1.5, angle: 0.87, orbit: 1.51, radius: 5.54, band: -1.02 },
  { height: 3.82, angle: 0.77, orbit: 0.68, radius: 3.92, band: 1.68 },
  { height: 0.91, angle: -0.68, orbit: -0.48, radius: 4.05, band: -1.63 },
  { height: 4.49, angle: -2.04, orbit: -1.96, radius: 4.82, band: 1.45 },
  { height: 2.76, angle: 2.16, orbit: 2.05, radius: 5.08, band: 0.82 },
  { height: 3.46, angle: 3.14, orbit: 3.01, radius: 4.52, band: 1.53 },
  { height: 1.29, angle: -2.59, orbit: -2.41, radius: 6.08, band: 0.12 },
  { height: 4.08, angle: 1.93, orbit: 0.34, radius: 4.45, band: 1.02 },
  { height: 2.06, angle: -3.00, orbit: -2.77, radius: 5.36, band: -1.02 },
]
const PERIPHERAL_ORBITS = [
  { index: 4, x: -.74, y: .34, depth: 21, weight: .83 },
  { index: 6, x: -.66, y: .65, depth: 28, weight: .88 },
  { index: 7, x: .72, y: -.40, depth: 16, weight: .85 },
  { index: 8, x: .78, y: .42, depth: 22, weight: .88 },
  { index: 9, x: -.75, y: -.41, depth: 17, weight: .85 },
]
const PERIPHERAL_BY_INDEX = new Map(PERIPHERAL_ORBITS.map(orbit => [orbit.index, orbit]))
// 竖屏（手机/平板竖放）展开后的相框星座：围绕树体分三层展开，避免互相遮挡、压住树体或滑出屏幕。
// x / y 为画面归一化坐标（-1..1），depth 为距镜头的观察深度（越大越远；相框按深度等比放大，屏幕大小保持接近）。
const PORTRAIT_SLOTS = [
  { x: -.64, y: .63, depth: 23 },
  { x: .64, y: .67, depth: 22 },
  { x: 0, y: .72, depth: 26 },
  { x: -.77, y: .28, depth: 21 },
  { x: .77, y: .24, depth: 20 },
  { x: -.76, y: -.18, depth: 19 },
  { x: .76, y: -.22, depth: 21 },
  { x: -.48, y: -.54, depth: 15.4 },
  { x: .02, y: -.58, depth: 16.2 },
  { x: .50, y: -.56, depth: 15.4 },
]

export interface PhotoInfo {
  index: number
  count: number
  memory: PhotoMemory | null
}

export interface PhotoOrigin {
  x: number
  y: number
  width: number
  height: number
  angle: number
}

export interface PhotoMemory {
  source: string
  name: string
  uploaded: boolean
  origin: () => PhotoOrigin | undefined
}

interface PhotoCard {
  name: string
  source: string
  uploaded: boolean
  group: Group
  frame: Mesh<BoxGeometry, MeshStandardMaterial>
  matte: Mesh<PlaneGeometry, MeshBasicMaterial>
  trim: Mesh<PlaneGeometry, MeshBasicMaterial>
  art: Mesh<PlaneGeometry, MeshBasicMaterial>
  back: Mesh<PlaneGeometry, MeshBasicMaterial>
  glow: Mesh<PlaneGeometry, ShaderMaterial>
  texture: Texture | null
  width: number
  height: number
  home: Vector3
  homeRotation: Quaternion
  homeScale: number
}

function makeLightMaterial(fragment: string): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { uAmount: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: fragment,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  })
}

export class PhotoSystem {
  private readonly root = new Group()
  private readonly cards: PhotoCard[] = []
  private readonly particles = new PhotoParticles(this.root, MAX_CARDS)
  private readonly ray = new Raycaster()
  private readonly intersections: Intersection[] = []
  private readonly projection = new Vector3()
  private readonly left = new Vector3()
  private readonly right = new Vector3()
  private readonly top = new Vector3()
  private readonly cameraRotation = new Quaternion()
  private readonly assemblyRotation = new Quaternion()
  private readonly slotRotation = new Quaternion()
  private readonly slotTilt = new Quaternion()
  private readonly viewMin = new Vector2()
  private readonly viewMax = new Vector2()
  private readonly orbitPosition = new Vector3()
  private readonly euler = new Euler(0, 0, 0, 'YXZ')
  private readonly plane = new PlaneGeometry()
  private readonly box = new BoxGeometry()
  private readonly frameMaterial = new MeshStandardMaterial({ color: 0xc1a474, metalness: 0.64, roughness: 0.31 })
  private readonly matteMaterial = new MeshBasicMaterial({ color: 0xeee3ce, toneMapped: false })
  private readonly trimMaterial = new MeshBasicMaterial({ color: 0xa0865b, toneMapped: false })
  private readonly backMaterial = new MeshBasicMaterial({ color: 0x404c3e, toneMapped: false })
  private readonly loader = new TextureLoader()
  private readonly reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')

  private opened: PhotoCard | null = null
  private returning: PhotoCard | null = null
  private hovered: PhotoCard | null = null
  private selectedIndex = 0
  private nextExtraction = 0
  private time = 0
  private spread = 0
  private orbitTime = 0
  private frameFlash = 0
  private galleryScale = 1
  private viewHeight = 844
  private hasUploads = false
  private disposed = false
  private uploadQueue = Promise.resolve(0)

  constructor(
    scene: Scene,
    private readonly camera: PerspectiveCamera,
    private readonly onChange: (photo: PhotoInfo) => void,
    private readonly canvas: HTMLCanvasElement,
    private readonly assembly?: Group,
  ) {
    this.root.name = 'Memory gallery'
    scene.add(this.root)

    DEMO_NAMES.forEach((name, index) => {
      const url = import.meta.env.BASE_URL + 'photos/memory-' + (index + 1) + '.webp'
      const card = this.addCard(name, url)
      void this.loader.loadAsync(url).then(texture => {
        if (this.disposed || !this.cards.includes(card)) {
          texture.dispose()
          return
        }
        this.setTexture(card, texture, texture.image.width / texture.image.height)
      }).catch(() => {
        // The empty matte remains selectable when a bundled image is unavailable.
      })
    })
    queueMicrotask(() => {
      if (!this.disposed) this.notify()
    })
  }

  get active(): boolean {
    return this.opened !== null
  }

  get viewing(): boolean { return this.active || this.returning !== null }

  setGalleryScale(scale: number): void {
    this.galleryScale = scale
    this.root.visible = this.active || scale > .015
  }

  update(timeSeconds: number, dtSeconds: number, spread: number, frameFlash = 0): void {
    this.time = timeSeconds
    this.viewHeight = this.canvas.clientHeight || window.innerHeight || 844
    this.spread = spread
    this.frameFlash = frameFlash
    this.assembly?.getWorldQuaternion(this.assemblyRotation)
    const dt = Math.min(dtSeconds, 0.12)
    if (spread === 0) this.orbitTime = 0
    else if (!this.reducedMotion.matches) this.orbitTime += dt * MathUtils.smoothstep(spread, 0.22, 0.82)
    this.camera.getWorldQuaternion(this.cameraRotation)

    this.particles.beginFrame(timeSeconds)
    this.cards.forEach((card, index) => {
      this.computeHome(card, index)
      this.setHomeTransform(card)
      card.group.updateMatrixWorld()
      this.updateGlow(card, dt)
      if (card.group.visible && !this.reducedMotion.matches) {
        this.particles.writeOrbit(index, card.group, card.width, card.height, card === this.hovered)
      }
    })
    this.particles.commitFrame(dt, this.cards.length)
  }

  hover(pointer: Vector2 | null): boolean {
    this.hovered = pointer && !this.viewing ? this.pickCard(pointer) : null
    return this.hovered !== null
  }

  extract(pointer?: Vector2): void {
    if (this.opened) {
      this.close()
      return
    }
    if (this.returning) return
    const card = pointer ? this.pickCard(pointer, true) : this.hovered
    const index = card ? this.cards.indexOf(card) : this.nextExtraction % this.cards.length
    this.open(index)
  }

  cycle(direction: 1 | -1): void {
    const count = this.cards.length
    if (!count || this.returning) return
    const index = (this.selectedIndex + direction + count) % count
    this.open(index)
  }

  close(): void {
    if (!this.opened) return
    this.returning = this.opened
    this.opened = null
    this.hovered = null
    this.notify()
  }

  finishClose(): void {
    if (!this.returning) return
    this.returning.group.visible = true
    this.returning = null
  }

  addFiles(files: File[]): Promise<number> {
    const operation = this.uploadQueue.then(() => this.loadFiles(files))
    this.uploadQueue = operation.catch(() => 0)
    return operation
  }

  reset(): void {
    this.selectedIndex = 0
    this.nextExtraction = 0
    if (this.opened) this.close()
    else this.notify()
    this.hovered = null
    this.particles.clear()
  }

  dispose(): void {
    this.disposed = true
    this.clearCards()
    this.particles.dispose()
    this.plane.dispose()
    this.box.dispose()
    this.frameMaterial.dispose()
    this.matteMaterial.dispose()
    this.trimMaterial.dispose()
    this.backMaterial.dispose()
    this.root.removeFromParent()
  }

  private notify(): void {
    this.onChange({
      index: this.selectedIndex,
      count: this.cards.length,
      memory: this.opened ? this.memory(this.opened) : null,
    })
  }

  private addCard(name: string, source: string, uploaded = false): PhotoCard {
    const group = new Group()
    group.name = name
    const frame = new Mesh(this.box, this.frameMaterial)
    const matte = new Mesh(this.plane, this.matteMaterial)
    const trim = new Mesh(this.plane, this.trimMaterial)
    const art = new Mesh(this.plane, new MeshBasicMaterial({ color: 0x354941, toneMapped: false }))
    const back = new Mesh(this.plane, this.backMaterial)
    const glow = new Mesh(this.plane, makeLightMaterial(/* glsl */ `
      varying vec2 vUv;
      uniform float uAmount;
      void main() {
        vec2 coordinate = abs(vUv - 0.5) * 2.0;
        float edge = max(coordinate.x, coordinate.y);
        float halo = exp(-abs(edge - 0.79) * 12.0) * (1.0 - smoothstep(0.87, 1.0, edge));
        float edgeLight = exp(-abs(edge - 0.80) * 60.0);
        gl_FragColor = vec4(1.0, 0.77, 0.38, (halo * .72 + edgeLight * .28) * uAmount);
        #include <colorspace_fragment>
      }
    `))
    glow.position.z = -0.021
    glow.visible = false
    matte.position.z = 0.020
    trim.position.z = 0.023
    art.position.set(0, 0.038, ART_Z)
    trim.position.y = art.position.y
    back.position.z = -0.020
    back.rotation.y = Math.PI
    group.add(frame, matte, trim, art, glow, back)
    const card: PhotoCard = {
      name, source, uploaded, group, frame, matte, trim, art, back, glow, texture: null, width: 1, height: 1,
      home: new Vector3(), homeRotation: new Quaternion(), homeScale: HOME_SCALE,
    }
    this.resizeCard(card, 1.5)
    this.computeHome(card, this.cards.length)
    this.setHomeTransform(card)
    this.cards.push(card)
    this.root.add(group)
    group.updateMatrixWorld()
    return card
  }

  private resizeCard(card: PhotoCard, aspect: number): void {
    const width = aspect >= 1 ? 0.86 : 0.86 * aspect
    const height = aspect >= 1 ? 0.86 / aspect : 0.86
    card.width = width + 0.12
    card.height = height + 0.18
    card.frame.scale.set(card.width, card.height, 0.034)
    card.matte.scale.set(card.width - 0.020, card.height - 0.020, 1)
    card.trim.scale.set(width + 0.013, height + 0.013, 1)
    card.art.scale.set(width, height, 1)
    card.back.scale.set(card.width - 0.04, card.height - 0.04, 1)
    card.glow.scale.set(card.width * 1.26, card.height * 1.26, 1)
  }

  private setTexture(card: PhotoCard, texture: Texture, aspect: number): void {
    texture.colorSpace = SRGBColorSpace
    texture.anisotropy = 4
    card.texture?.dispose()
    card.texture = texture
    card.art.material.map = texture
    card.art.material.color.set(0xffffff)
    card.art.material.needsUpdate = true
    this.resizeCard(card, aspect)
  }

  private async loadFiles(files: File[]): Promise<number> {
    let added = 0
    for (const file of files) {
      if (this.disposed || (this.hasUploads && this.cards.length >= MAX_CARDS)) break
      const validType = /^(image\/(jpeg|png|webp))$/i.test(file.type) ||
        (file.type === '' && /\.(jpe?g|png|webp)$/i.test(file.name))
      if (!validType || file.size === 0 || file.size > MAX_FILE_BYTES) continue
      try {
        const { canvas, aspect, url } = await this.decodeImage(file)
        if (this.disposed) {
          URL.revokeObjectURL(url)
          break
        }
        if (!this.hasUploads) {
          if (this.opened) this.close()
          this.clearCards()
          this.hasUploads = true
        }
        const name = file.name.replace(/\.[^.]+$/, '').slice(0, 100) || 'Uploaded memory'
        const card = this.addCard(name, url, true)
        this.setTexture(card, new CanvasTexture(canvas), aspect)
        added++
      } catch {
        // Continue through a batch if one file cannot be decoded.
      }
    }
    if (added && !this.disposed) this.notify()
    return added
  }

  private async decodeImage(file: File) {
    const url = URL.createObjectURL(file)
    const image = new Image()
    try {
      image.src = url
      await image.decode()
      const width = image.naturalWidth
      const height = image.naturalHeight
      if (width === 0 || height === 0) throw new Error('Empty image')
      const scale = Math.min(1, MAX_TEXTURE_SIDE / Math.max(width, height))
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(width * scale))
      canvas.height = Math.max(1, Math.round(height * scale))
      const context = canvas.getContext('2d', { alpha: false })
      if (!context) throw new Error('Canvas image decoding is unavailable')
      context.fillStyle = '#eee3ce'
      context.fillRect(0, 0, canvas.width, canvas.height)
      context.drawImage(image, 0, 0, canvas.width, canvas.height)
      return { canvas, aspect: width / height, url }
    } catch (error) {
      URL.revokeObjectURL(url)
      throw error
    }
  }

  private clearCards(): void {
    this.particles.clear()
    this.opened = null
    if (this.disposed) this.returning = null
    this.hovered = null
    this.selectedIndex = 0
    this.nextExtraction = 0
    for (const card of this.cards) {
      card.group.removeFromParent()
      card.texture?.dispose()
      if (card.source.startsWith('blob:')) URL.revokeObjectURL(card.source)
      card.art.material.dispose()
      card.glow.material.dispose()
    }
    this.cards.length = 0
  }

  private computeHome(card: PhotoCard, index: number): void {
    const initial = INITIAL_LAYOUT[index]
    const height = initial?.height ?? 0.83 + ((index * 7) % 19) * 0.217
    const angle = initial?.angle ?? (index * 2.39996) % (Math.PI * 2)
    const reduced = this.reducedMotion.matches
    const phase = (reduced ? 0 : this.time * (0.55 + (index % 5) * 0.047)) + index * 1.41
    const unfold = 0.16 * this.spread + 0.84 * MathUtils.smoothstep(this.spread, .14, .91)
    const pulse = Math.sin(unfold * Math.PI)
    const azimuth = angle + Math.sin(phase * 0.53) * 0.049
    const radius = treeRadius(height) + (index < 4 ? 0.20 : -0.06) + Math.sin(phase * 0.38) * 0.052
    const orbitSpeed = (0.065 + (index % 6) * 0.018) * (index % 3 === 1 ? -1 : 1)
    const orbit = (initial?.orbit ?? angle + .39) + this.orbitTime * orbitSpeed
    const orbitRadius = (initial?.radius ?? 3.66 + ((index * 11) % 19) * 0.126) + Math.sin(phase * .41) * .13
    const orbitBand = initial?.band ?? -1.28 + ((index * 7) % 13) * .24
    const bob = reduced ? 0 : Math.sin(phase) * (0.07 + unfold * 0.11)
    const inclination = .36 + (index % 5) * .23
    // 竖屏（手机/平板竖放）：横向收窄轨道避免照片出屏，纵向拉开层高，展开后落到画面星座位。
    const portrait = this.camera.aspect < .92
    const slim = galaxyOrbitScale(this.camera.aspect)
    const heightSpread = portrait ? 1.45 : 1
    const portraitScale = 1.16 + MathUtils.clamp((this.camera.aspect - .46) / .29, 0, 1) * .16
    const orbitHeight = 3.1 + (orbitBand + Math.sin(orbit + index * .88) * inclination) * heightSpread
    card.home.set(
      MathUtils.lerp(Math.sin(azimuth) * radius, Math.sin(orbit) * orbitRadius * slim, unfold)
        + Math.sin(azimuth) * pulse * .62 * slim,
      MathUtils.lerp(height, orbitHeight, unfold) + bob + pulse * (.33 + index % 3 * .09),
      MathUtils.lerp(Math.cos(azimuth) * radius, Math.cos(orbit) * orbitRadius * .77, unfold)
        + Math.cos(azimuth) * pulse * .26,
    )
    const faceOut = MathUtils.lerp(Math.sin(angle) * .42, Math.sin(orbit) * .47, unfold)
    card.homeRotation.setFromEuler(this.euler.set(
      -0.045 + Math.cos(phase * 0.7) * (0.057 + unfold * 0.075),
      faceOut + Math.sin(phase * 0.79) * (0.13 + unfold * 0.12),
      0.13 * Math.sin(index * 2.5 + 0.7) + Math.sin(phase) * (0.047 + unfold * 0.073),
    ))
    const slot = portrait ? PORTRAIT_SLOTS[index] : undefined
    // 深度更大的星座位把相框等比放大，保持各张照片在屏幕上大小接近。
    const slotBoost = slot ? MathUtils.lerp(1, slot.depth / 17, unfold) : 1
    card.homeScale = MathUtils.lerp(index < 4 ? HOME_SCALE : .54 + index % 3 * .049, .95 + index % 4 * .08, unfold)
      * (portrait ? portraitScale : 1) * slotBoost
    // Docked cards share the turntable transform.
    if (this.assembly) {
      card.home.applyMatrix4(this.assembly.matrixWorld)
      card.homeRotation.premultiply(this.assemblyRotation)
    }
    const peripheral = PERIPHERAL_BY_INDEX.get(index)
    if (slot && this.spread > .28) {
      // 竖屏：把相框平滑送到环绕树体的星座位，正对镜头并轻微漂浮。
      const reach = MathUtils.smoothstep(this.spread, .28, .95)
      const depth = slot.depth + Math.sin(phase * .23) * .65
      this.camera.getViewBounds(depth, this.viewMin, this.viewMax)
      const swayX = Math.sin(phase * .31) * .022
      const swayY = Math.cos(phase * .27) * .018
      // 矮屏手机上底部控件更靠上，底排相框随屏幕高度上移，始终与控件保持间距。
      let slotY = slot.y
      if (index >= 7 && PORTRAIT_SLOTS[index] === slot && this.camera.aspect < .62) {
        const bottomRow = MathUtils.clamp(-.848 + 234 / this.viewHeight, -.72, -.40)
        slotY = bottomRow + (slot.y + .57)
      }
      this.orbitPosition.set(
        MathUtils.lerp(this.viewMin.x, this.viewMax.x, .5 + (slot.x + swayX) * .5),
        MathUtils.lerp(this.viewMin.y, this.viewMax.y, .5 + (slotY + swayY) * .5),
        -depth,
      )
      this.orbitPosition.applyMatrix4(this.camera.matrixWorld)
      card.home.lerp(this.orbitPosition, reach)
      this.euler.set(Math.sin(phase * .43) * .06, Math.sin(phase * .37) * .09, Math.sin(phase * .29 + index) * .04)
      this.slotRotation.copy(this.cameraRotation).multiply(this.slotTilt.setFromEuler(this.euler))
      card.homeRotation.slerp(this.slotRotation, reach * .92)
    } else if (!portrait && peripheral && this.spread > .37) {
      const reach = MathUtils.smoothstep(this.spread, .37, .97) * peripheral.weight
      const depth = peripheral.depth + Math.sin(phase * .29) * 1.15
      const edgeX = portrait ? MathUtils.clamp(this.camera.aspect / .66, .78, 1) : 1
      const edgeY = portrait ? .82 : 1
      const x = peripheral.x * edgeX + Math.cos(phase * .46) * .08
      const y = peripheral.y * edgeY + Math.sin(phase * .56) * .075
      this.camera.getViewBounds(depth, this.viewMin, this.viewMax)
      this.orbitPosition.set(
        MathUtils.lerp(this.viewMin.x, this.viewMax.x, .5 + x * .5),
        MathUtils.lerp(this.viewMin.y, this.viewMax.y, .5 + y * .5),
        -depth,
      )
      this.orbitPosition.applyMatrix4(this.camera.matrixWorld)
      card.home.lerp(this.orbitPosition, reach)
      card.homeRotation.slerp(this.cameraRotation, reach * .71)
    }
  }

  private setHomeTransform(card: PhotoCard): void {
    card.group.position.copy(card.home)
    card.group.quaternion.copy(card.homeRotation)
    card.group.scale.setScalar(card.homeScale * this.galleryScale)
  }

  private open(index: number): void {
    const card = this.cards[index]
    if (!card || card === this.opened) return
    if (this.opened) this.opened.group.visible = true
    else if (!this.reducedMotion.matches) this.particles.emit(card.group, card.width, card.height, 58)
    this.opened = card
    card.group.visible = false
    this.hovered = null
    this.selectedIndex = index
    this.nextExtraction = (index + 1) % this.cards.length
    this.notify()
  }

  private memory(card: PhotoCard): PhotoMemory {
    return { source: card.source, name: card.name, uploaded: card.uploaded, origin: () => this.frameOrigin(card) }
  }

  private frameOrigin(card: PhotoCard): PhotoOrigin | undefined {
    if (this.disposed || !this.cards.includes(card)) return
    const matrix = card.group.matrixWorld
    const center = this.projection.set(0, 0, ART_Z).applyMatrix4(matrix).project(this.camera)
    if (Math.abs(center.z) > 1 || Math.abs(center.x) > 1.05 || Math.abs(center.y) > 1.05) return
    const bounds = this.canvas.getBoundingClientRect()
    const left = this.left.set(-card.width / 2, 0, ART_Z).applyMatrix4(matrix).project(this.camera)
    const right = this.right.set(card.width / 2, 0, ART_Z).applyMatrix4(matrix).project(this.camera)
    const top = this.top.set(0, card.height / 2, ART_Z).applyMatrix4(matrix).project(this.camera)
    const across = (right.x - left.x) * bounds.width / 2
    const slope = (left.y - right.y) * bounds.height / 2
    return {
      x: bounds.left + (.5 + center.x * .5) * bounds.width,
      y: bounds.top + (.5 - center.y * .5) * bounds.height,
      width: Math.hypot(across, slope),
      height: Math.hypot((top.x - center.x) * bounds.width, (top.y - center.y) * bounds.height),
      angle: across > 0 ? Math.atan2(slope, across) : 0,
    }
  }

  private updateGlow(card: PhotoCard, dt: number): void {
    const target = card === this.hovered ? 0.78 : this.frameFlash * 0.48
    const glow = card.glow.material.uniforms.uAmount
    glow.value = MathUtils.damp(glow.value, target, 13, dt)
    card.glow.visible = glow.value > 0.015
  }

  private pickCard(pointer: Vector2, allowDistant = false): PhotoCard | null {
    this.ray.setFromCamera(pointer, this.camera)
    let closest: PhotoCard | null = null
    let closestDistance = Infinity
    let nearby: PhotoCard | null = null
    let nearbyScore = allowDistant ? Infinity : 0.12 ** 2
    for (const card of this.cards) {
      if (!card.group.visible) continue
      this.intersections.length = 0
      this.ray.intersectObject(card.frame, false, this.intersections)
      const hit = this.intersections[0]
      if (hit && hit.distance < closestDistance) {
        closest = card
        closestDistance = hit.distance
      }
      this.projection.copy(card.group.position).project(this.camera)
      if (Math.abs(this.projection.z) > 1 || Math.abs(this.projection.x) > 1.05 || Math.abs(this.projection.y) > 1.05) continue
      const dx = (this.projection.x - pointer.x) * this.camera.aspect
      const dy = this.projection.y - pointer.y
      const score = dx * dx + dy * dy
      if (score < nearbyScore) {
        nearbyScore = score
        nearby = card
      }
    }
    return closest ?? nearby
  }
}
