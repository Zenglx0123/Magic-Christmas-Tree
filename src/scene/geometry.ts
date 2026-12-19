import { Color, MathUtils } from 'three';

export const TAU = Math.PI * 2;
export const TREE_TOP = 5.86;

export function randomGenerator(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6D2B79F5) | 0;
    let value = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

export function treeRadius(height: number) {
  const level = MathUtils.clamp(height / TREE_TOP, 0, 1);
  return 0.075 + 2.29 * Math.pow(1 - level, 0.83);
}

// 竖屏（手机/平板竖放）时收窄星系轨道，让相框与金色星轨完整落在画面内。
export function galaxyOrbitScale(aspect: number) {
  return MathUtils.clamp(1.08 * aspect - 0.11, 0.39, 1);
}

export function palette(...colors: number[]) {
  return colors.map((color) => new Color(color));
}

export function ease(current: number, target: number, stiffness: number, dt: number) {
  return MathUtils.lerp(current, target, 1 - Math.exp(-stiffness * dt));
}
