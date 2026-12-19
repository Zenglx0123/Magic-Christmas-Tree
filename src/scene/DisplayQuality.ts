// 固定最高画质：始终使用设备原生像素比（不做上限截断），不因帧率自动降级。
// 这样手机端会以屏幕原生 DPR 渲染，不会出现低分辨率导致的模糊。
export type QualityTier = 'performance' | 'balanced' | 'high';
export type QualityPreference = 'auto' | QualityTier;

export class DisplayQuality {
  readonly lean = false;
  ratio = 1;
  fraction = 1;
  tier: QualityTier = 'high';

  constructor(_stage: HTMLElement) {
    this.apply();
  }

  setPreference(_preference: QualityPreference) {
    this.apply();
  }

  private apply() {
    this.tier = 'high';
    this.ratio = Math.max(1, window.devicePixelRatio || 1);
    this.fraction = 1;
  }

  update(_delta: number) {
    return false;
  }
}
