const profiles = {
  performance: { ratio: .82, fraction: .49 },
  balanced: { ratio: 1.19, fraction: .75 },
  high: { ratio: 1.62, fraction: 1 },
};

export type QualityTier = keyof typeof profiles;
export type QualityPreference = 'auto' | QualityTier;

export class DisplayQuality {
  readonly lean: boolean;
  ratio = 1;
  fraction = 1;
  tier: QualityTier = 'high';
  private readonly recommended: QualityTier;
  private preference: QualityPreference = 'auto';
  private elapsed = 0;
  private frames = 0;
  private warmup = 1.2;
  private stableWindows = 0;

  constructor(stage: HTMLElement) {
    const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;
    this.lean = memory <= 4 || navigator.hardwareConcurrency < 5 || stage.clientWidth < 680;
    this.recommended = navigator.hardwareConcurrency < 4 || memory <= 2 ? 'performance' : this.lean ? 'balanced' : 'high';
    this.apply(this.recommended);
  }

  setPreference(preference: QualityPreference) {
    this.preference = preference;
    this.elapsed = 0;
    this.frames = 0;
    this.warmup = 1.2;
    this.stableWindows = 0;
    this.apply(preference === 'auto' ? this.recommended : preference);
  }

  private apply(tier: QualityTier) {
    this.tier = tier;
    const profile = profiles[tier];
    this.ratio = Math.min(devicePixelRatio || 1, profile.ratio);
    this.fraction = profile.fraction;
  }

  update(delta: number) {
    if (this.preference !== 'auto') return false;
    if (this.warmup > 0) {
      this.warmup -= delta;
      return false;
    }
    this.elapsed += delta;
    this.frames++;
    if (this.elapsed < 1.7) return false;
    const fps = this.frames / this.elapsed;
    this.elapsed = 0;
    this.frames = 0;
    const previous = this.tier;
    this.stableWindows = fps >= 57 ? this.stableWindows + 1 : 0;
    if (fps < 47 && this.tier !== 'performance') {
      this.apply(this.tier === 'high' ? 'balanced' : 'performance');
    } else if (this.stableWindows >= 5 && this.tier !== this.recommended) {
      this.stableWindows = 0;
      this.apply(this.tier === 'performance' ? 'balanced' : 'high');
    }
    return this.tier !== previous;
  }
}
