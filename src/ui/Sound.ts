type Cue = 'expand' | 'gather' | 'photo' | 'spark';

const notes: Record<Cue, number[]> = {
  expand: [440, 659.25, 880],
  gather: [659.25, 523.25, 440],
  photo: [523.25, 783.99, 1046.5],
  spark: [880, 1174.66],
};

export class Sound {
  private context?: AudioContext;
  private volume?: GainNode;
  enabled = false;

  async toggle() {
    if (this.enabled) {
      this.enabled = false;
      this.volume?.gain.setTargetAtTime(0, this.context!.currentTime, .02);
      return false;
    }
    if (!this.context) {
      this.context = new AudioContext();
      this.volume = this.context.createGain();
      this.volume.gain.value = 0;
      this.volume.connect(this.context.destination);
    }
    await this.context.resume();
    this.enabled = true;
    this.volume?.gain.setTargetAtTime(.19, this.context.currentTime, .025);
    this.play('spark');
    return true;
  }

  play(cue: Cue) {
    if (!this.enabled || this.context?.state !== 'running' || !this.volume) return;
    const context = this.context;
    notes[cue].forEach((frequency, i) => {
      const start = context.currentTime + i * .071;
      const oscillator = context.createOscillator();
      const envelope = context.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.value = frequency;
      envelope.gain.setValueAtTime(.001, start);
      envelope.gain.exponentialRampToValueAtTime(.27, start + .028);
      envelope.gain.exponentialRampToValueAtTime(.001, start + .47);
      oscillator.connect(envelope);
      envelope.connect(this.volume!);
      oscillator.start(start);
      oscillator.stop(start + .5);
      oscillator.onended = () => {
        oscillator.disconnect();
        envelope.disconnect();
      };
    });
  }

  dispose() {
    if (this.context && this.context.state !== 'closed') void this.context.close();
  }
}
