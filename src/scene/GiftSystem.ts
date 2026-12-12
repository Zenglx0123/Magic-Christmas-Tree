import * as THREE from 'three';
import { satinBowGeometry, satinMaterial } from './ChristmasDecorations';
import { palette, randomGenerator, TAU } from './geometry';

type Gift = { angle: number; radius: number; size: number; height: number; depth: number; pace: number; phase: number };

export class GiftSystem {
  readonly group = new THREE.Group();
  private readonly gifts: Gift[];
  private readonly boxes: THREE.InstancedMesh;
  private readonly bands: THREE.InstancedMesh;
  private readonly bows: THREE.InstancedMesh;
  private readonly lid: THREE.InstancedMesh;
  private readonly root = new THREE.Object3D();
  private readonly detail = new THREE.Object3D();
  private count: number;

  constructor(lean: boolean) {
    const num = lean ? 4 : 7;
    const random = randomGenerator(5443);
    const paper = palette(0x174c3c, 0x9b7750, 0x642330, 0xb6a286, 0x235649, 0x866647, 0x662f40);
    const silk = palette(0xd9af73, 0x773245, 0xc6b29e, 0x89454e, 0xd69851, 0xdcb083, 0xc5a26a);
    const cardboard = new THREE.MeshStandardMaterial({
      color: 0xffffff, metalness: .11, roughness: .5, envMapIntensity: .78,
    });
    const foil = satinMaterial(0xffffff, 0xffe1b7);
    const cuboid = new THREE.BoxGeometry(1, 1, 1);
    this.boxes = new THREE.InstancedMesh(cuboid, cardboard, num);
    this.boxes.name = 'Wrapped gift bodies';
    this.lid = new THREE.InstancedMesh(cuboid, cardboard, num);
    this.lid.name = 'Folded gift lids';
    this.bands = new THREE.InstancedMesh(cuboid, foil, num * 2);
    this.bands.name = 'Gift ribbon bands';
    this.bows = new THREE.InstancedMesh(satinBowGeometry(), foil, num);
    this.bows.name = 'Satin gift bows';
    const giftMeshes = [this.boxes, this.lid, this.bands, this.bows];
    for (const mesh of giftMeshes) {
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    }
    this.group.add(...giftMeshes);
    this.gifts = Array.from({ length: num }, (_, i) => {
      const size = [.53,.61,.47,.34,.45,.38,.45][i];
      const height = size * (.66 + random() * .35);
      const angle = [.782,2.27,1.57,3.58,5.23,3.10,6.08][i];
      this.boxes.setColorAt(i, paper[i]);
      this.lid.setColorAt(i, paper[i].clone().multiplyScalar(1.13));
      this.bands.setColorAt(i * 2, silk[i]);
      this.bands.setColorAt(i * 2 + 1, silk[i]);
      this.bows.setColorAt(i, silk[i]);
      return {
        angle, size, height, radius: 1.87 + random() * .60, depth: size * (.75 + .15 * random()),
        pace: (.052 + random() * .08) * (i % 2 ? -1 : 1), phase: random() * TAU,
      };
    });
    this.count = num;
    this.update(0, 0);
  }

  setQuality(fraction: number) {
    this.count = Math.max(3, Math.ceil(this.gifts.length * fraction ** .62));
    this.boxes.count = this.lid.count = this.bows.count = this.count;
    this.bands.count = this.count * 2;
  }

  update(time: number, spread: number) {
    for (let i = 0; i < this.count; i++) {
      const { angle, radius, size, height, depth, pace, phase } = this.gifts[i];
      const flight = THREE.MathUtils.smoothstep(spread, .33 + i * .028, .88) * (i > 3 ? .66 : 1);
      const theta = angle + time * pace;
      const orbit = radius * 1.57 + .89 + .40 * Math.sin(phase);
      this.root.position.set(
        THREE.MathUtils.lerp(Math.cos(angle) * radius, Math.cos(theta) * orbit, flight),
        THREE.MathUtils.lerp(height / 2 - .114, .96 + (1 + Math.sin(theta + phase)) * .88 + height, flight),
        THREE.MathUtils.lerp(Math.sin(angle) * radius, Math.sin(theta) * orbit * .78, flight),
      );
      this.root.rotation.set(Math.sin(time * .62 + phase) * flight * .52,
        angle * .68 + phase + flight * Math.sin(time * pace * 2.2 + phase),
        Math.sin(time * .53 + phase) * flight * .43);
      this.root.updateMatrix();

      this.part(this.boxes, i, 0, size, height, depth);
      this.part(this.lid, i, height * .40, size * 1.035, height * .22, depth * 1.039);
      this.part(this.bands, i * 2, .002, size * 1.052, height * 1.036, depth * .147);
      this.part(this.bands, i * 2 + 1, .004, size * .14, height * 1.041, depth * 1.058);
      this.part(this.bows, i, height * .57, size * .37, size * .30, size * .37, -Math.PI * .39);
    }
    this.boxes.instanceMatrix.needsUpdate = true;
    this.lid.instanceMatrix.needsUpdate = true;
    this.bands.instanceMatrix.needsUpdate = true;
    this.bows.instanceMatrix.needsUpdate = true;
  }

  private part(mesh: THREE.InstancedMesh, index: number, y: number, xScale: number, yScale: number, zScale: number, pitch = 0) {
    this.detail.position.set(0, y, 0);
    this.detail.rotation.set(pitch, 0, 0);
    this.detail.scale.set(xScale, yScale, zScale);
    this.detail.updateMatrix();
    this.detail.matrix.premultiply(this.root.matrix);
    mesh.setMatrixAt(index, this.detail.matrix);
  }
}
