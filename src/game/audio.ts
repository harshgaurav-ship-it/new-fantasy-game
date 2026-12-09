export type MusicMode = 'calm' | 'boss' | 'bedroom';

export class AudioManager {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private musicTimer: number | null = null;
  private stepIdx = 0;

  musicEnabled = true;
  sfxEnabled = true;
  musicMode: MusicMode = 'calm';
  private paused = false;

  unlock(): void {
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      const len = Math.floor(this.ctx.sampleRate * 0.4);
      this.noiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.startMusicLoop();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  setMusicMode(mode: MusicMode): void {
    this.musicMode = mode;
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
  }

  toggleMusic(): boolean {
    this.unlock();
    this.musicEnabled = !this.musicEnabled;
    return this.musicEnabled;
  }

  toggleSFX(): boolean {
    this.unlock();
    this.sfxEnabled = !this.sfxEnabled;
    return this.sfxEnabled;
  }

  private jitter(base: number, range = 0.06): number {
    return base * (1 + (Math.random() * 2 - 1) * range);
  }

  private tone(
    freq: number,
    dur: number,
    type: OscillatorType = 'triangle',
    vol = 0.08,
    delay = 0,
    freqEnd: number | null = null,
  ): void {
    if (!this.ctx || this.ctx.state !== 'running') return;
    try {
      const now = this.ctx.currentTime + delay;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (freqEnd !== null) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + dur);
      }
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(vol, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    } catch {
      // ignore Web Audio edge errors
    }
  }

  private noise(
    dur: number,
    filterFreq: number,
    vol = 0.06,
    filterType: BiquadFilterType = 'bandpass',
  ): void {
    if (!this.ctx || !this.noiseBuffer || this.ctx.state !== 'running') return;
    try {
      const now = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filt = this.ctx.createBiquadFilter();
      filt.type = filterType;
      filt.frequency.setValueAtTime(filterFreq, now);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(vol, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      src.connect(filt);
      filt.connect(gain);
      gain.connect(this.ctx.destination);
      src.start(now);
      src.stop(now + dur + 0.02);
    } catch {
      // ignore Web Audio edge errors
    }
  }

  private startMusicLoop(): void {
    if (this.musicTimer !== null) return;
    // D Dorian fantasy harp progression (Hz)
    const calmNotes = [
      293.66, 349.23, 440.0, 523.25, 440.0, 392.0, 349.23, 329.63,
      261.63, 329.63, 392.0, 440.0, 392.0, 349.23, 329.63, 293.66,
    ];
    const calmBass = [146.83, 146.83, 130.81, 130.81, 116.54, 116.54, 130.81, 146.83];
    const bossNotes = [146.83, 174.61, 164.81, 220.0, 146.83, 233.08, 220.0, 174.61];

    this.musicTimer = window.setInterval(() => {
      if (!this.ctx || !this.musicEnabled || this.paused || this.ctx.state !== 'running') return;
      if (this.musicMode === 'boss') {
        const n = bossNotes[this.stepIdx % bossNotes.length];
        this.tone(n, 0.38, 'sawtooth', 0.032);
        if (this.stepIdx % 2 === 0) this.tone(73.42, 0.55, 'triangle', 0.055);
      } else {
        const n = calmNotes[this.stepIdx % calmNotes.length];
        const vol = this.musicMode === 'bedroom' ? 0.018 : 0.032;
        this.tone(n, 0.95, 'triangle', vol);
        if (this.stepIdx % 2 === 0) {
          const b = calmBass[Math.floor(this.stepIdx / 2) % calmBass.length];
          this.tone(b, 1.45, 'sine', vol * 0.95);
        }
      }
      this.stepIdx++;
    }, 480);
  }

  dispose(): void {
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }

  playUI(): void {
    if (this.sfxEnabled) this.tone(this.jitter(540, 0.04), 0.07, 'triangle', 0.06, 0, 680);
  }

  playStep(fast: boolean): void {
    if (this.sfxEnabled) {
      this.noise(0.065, this.jitter(fast ? 360 : 250, 0.1), fast ? 0.045 : 0.03, 'lowpass');
    }
  }

  playJump(): void {
    if (this.sfxEnabled) this.tone(this.jitter(190, 0.06), 0.16, 'sine', 0.07, 0, 420);
  }

  playSlash(comboStep = 1): void {
    if (!this.sfxEnabled) return;
    const base = comboStep === 3 ? 430 : comboStep === 2 ? 360 : 300;
    const filt = comboStep === 3 ? 1350 : 950;
    this.noise(comboStep === 3 ? 0.19 : 0.14, this.jitter(filt, 0.08), comboStep === 3 ? 0.11 : 0.085, 'bandpass');
    this.tone(this.jitter(base, 0.06), 0.11, 'triangle', 0.055, 0, 140);
  }

  playHeavySlash(): void {
    if (!this.sfxEnabled) return;
    this.noise(0.24, 520, 0.12, 'lowpass');
    this.tone(175, 0.22, 'sawtooth', 0.085, 0, 68);
    this.tone(420, 0.18, 'triangle', 0.065, 0.03, 180);
  }

  playDodge(): void {
    if (!this.sfxEnabled) return;
    this.noise(0.16, 680, 0.075, 'bandpass');
    this.tone(240, 0.12, 'sine', 0.05, 0, 480);
  }

  playPerfectDodge(): void {
    if (!this.sfxEnabled) return;
    this.tone(660, 0.16, 'triangle', 0.09, 0, 990);
    this.tone(1174.66, 0.24, 'sine', 0.085, 0.05);
  }

  playStagger(): void {
    if (!this.sfxEnabled) return;
    this.tone(140, 0.22, 'sawtooth', 0.1, 0, 48);
    this.tone(520, 0.18, 'triangle', 0.075, 0.02, 260);
  }

  playLockOn(locked: boolean): void {
    if (!this.sfxEnabled) return;
    if (locked) {
      this.tone(580, 0.08, 'triangle', 0.06, 0, 820);
    } else {
      this.tone(520, 0.07, 'triangle', 0.045, 0, 360);
    }
  }

  playBlock(): void {
    if (!this.sfxEnabled) return;
    this.noise(0.11, 1600, 0.09, 'bandpass');
    this.tone(this.jitter(340, 0.08), 0.14, 'triangle', 0.085, 0, 175);
  }

  playParry(): void {
    if (!this.sfxEnabled) return;
    this.noise(0.14, 2400, 0.11, 'bandpass');
    this.tone(987.77, 0.24, 'triangle', 0.11, 0, 1480);
    this.tone(1479.98, 0.34, 'sine', 0.1, 0.03, 1975);
  }

  playChargeReady(): void {
    if (!this.sfxEnabled) return;
    this.tone(440, 0.18, 'triangle', 0.065, 0, 660);
  }

  playHit(crit: boolean): void {
    if (!this.sfxEnabled) return;
    this.tone(this.jitter(crit ? 185 : 120, 0.07), 0.14, 'sawtooth', 0.09, 0, 55);
    if (crit) this.tone(880, 0.22, 'triangle', 0.09, 0.02, 1320);
  }

  playTelegraph(): void {
    if (this.sfxEnabled) this.tone(220, 0.28, 'sine', 0.045, 0, 340);
  }

  playHurt(): void {
    if (this.sfxEnabled) this.tone(this.jitter(145, 0.05), 0.2, 'sawtooth', 0.1, 0, 62);
  }

  playFireball(): void {
    if (!this.sfxEnabled) return;
    this.noise(0.28, 320, 0.09, 'lowpass');
    this.tone(180, 0.28, 'sawtooth', 0.07, 0, 70);
  }

  playLoot(): void {
    if (!this.sfxEnabled) return;
    this.tone(587.33, 0.14, 'triangle', 0.08, 0);
    this.tone(880, 0.24, 'triangle', 0.09, 0.08);
  }

  playPotion(): void {
    if (!this.sfxEnabled) return;
    this.tone(440, 0.14, 'sine', 0.07, 0);
    this.tone(554.37, 0.16, 'sine', 0.07, 0.07);
    this.tone(659.25, 0.26, 'sine', 0.08, 0.14);
  }

  playQuest(): void {
    if (!this.sfxEnabled) return;
    [392, 493.88, 587.33, 783.99].forEach((f, i) => this.tone(f, 0.28, 'triangle', 0.075, i * 0.09));
  }

  playLevelUp(): void {
    if (!this.sfxEnabled) return;
    [293.66, 369.99, 440, 587.33, 739.99].forEach((f, i) =>
      this.tone(f, 0.38, 'triangle', 0.09, i * 0.08),
    );
  }

  playDefeat(): void {
    if (!this.sfxEnabled) return;
    [293.66, 261.63, 220, 174.61].forEach((f, i) => this.tone(f, 0.34, 'sawtooth', 0.06, i * 0.12));
  }

  playTeleport(): void {
    if (!this.sfxEnabled) return;
    this.tone(240, 1.2, 'sine', 0.08, 0, 960);
    this.tone(360, 1.2, 'triangle', 0.06, 0.15, 1180);
  }

  playSave(): void {
    if (!this.sfxEnabled) return;
    this.tone(523.25, 0.12, 'sine', 0.07, 0);
    this.tone(659.25, 0.22, 'sine', 0.08, 0.09);
  }

  playBowShot(volley = false): void {
    if (!this.sfxEnabled) return;
    // Taut bowstring twang + whistling arrow release
    this.tone(this.jitter(volley ? 210 : 260, 0.06), 0.14, 'triangle', 0.09, 0, 115);
    this.noise(volley ? 0.22 : 0.14, this.jitter(volley ? 1950 : 2300, 0.08), volley ? 0.095 : 0.07, 'bandpass');
    if (volley) {
      this.tone(this.jitter(320, 0.05), 0.12, 'triangle', 0.06, 0.04, 150);
    }
  }

  playArcaneBolt(): void {
    if (!this.sfxEnabled) return;
    this.tone(this.jitter(640, 0.07), 0.14, 'sine', 0.08, 0, 1180);
    this.tone(this.jitter(960, 0.06), 0.16, 'triangle', 0.055, 0.02, 520);
  }

  playArcaneFireball(): void {
    if (!this.sfxEnabled) return;
    this.noise(0.36, 280, 0.13, 'lowpass');
    this.tone(160, 0.34, 'sawtooth', 0.1, 0, 48);
    this.tone(420, 0.24, 'triangle', 0.07, 0.03, 120);
  }

  playArcaneWard(parryPulse = false): void {
    if (!this.sfxEnabled) return;
    if (parryPulse) {
      this.tone(523.25, 0.26, 'sine', 0.1, 0, 1046.5);
      this.tone(783.99, 0.3, 'triangle', 0.085, 0.03, 1568);
      this.noise(0.18, 1200, 0.08, 'bandpass');
    } else {
      this.tone(this.jitter(440, 0.05), 0.16, 'sine', 0.075, 0, 660);
    }
  }

  playShieldSlam(): void {
    if (!this.sfxEnabled) return;
    this.noise(0.28, 320, 0.14, 'lowpass');
    this.tone(115, 0.3, 'sawtooth', 0.12, 0, 38);
    this.tone(360, 0.18, 'triangle', 0.08, 0, 140);
  }

  playShieldClang(parry = false): void {
    if (!this.sfxEnabled) return;
    this.noise(0.14, parry ? 2100 : 1200, parry ? 0.12 : 0.09, 'bandpass');
    this.tone(this.jitter(parry ? 480 : 240, 0.06), parry ? 0.28 : 0.16, 'triangle', 0.11, 0, parry ? 720 : 120);
    if (parry) {
      this.tone(960, 0.32, 'sine', 0.095, 0.02, 1440);
    }
  }

  playClassSelect(): void {
    if (!this.sfxEnabled) return;
    [329.63, 440, 554.37, 659.25, 880].forEach((f, i) =>
      this.tone(f, 0.34, 'triangle', 0.075, i * 0.065),
    );
  }

  playWaystoneAttune(): void {
    if (!this.sfxEnabled) return;
    [440, 554.37, 659.25, 880, 1108.73].forEach((f, i) =>
      this.tone(f, 0.42, 'sine', 0.085, i * 0.075),
    );
    this.tone(220, 0.75, 'triangle', 0.065, 0, 440);
  }

  playFastTravel(): void {
    if (!this.sfxEnabled) return;
    this.tone(260, 0.95, 'sine', 0.085, 0, 1040);
    this.tone(390, 0.95, 'triangle', 0.065, 0.12, 1320);
    this.noise(0.55, 1100, 0.06, 'bandpass');
  }

  playMountSummon(isWinged = false): void {
    if (!this.sfxEnabled) return;
    this.tone(240, 0.24, 'triangle', 0.08, 0, 520);
    this.tone(360, 0.3, 'sine', 0.075, 0.06, 720);
    if (isWinged) {
      this.noise(0.28, 420, 0.095, 'bandpass');
    } else {
      this.noise(0.12, 260, 0.075, 'lowpass');
    }
  }

  playHoofbeat(): void {
    if (!this.sfxEnabled) return;
    this.noise(0.06, this.jitter(220, 0.12), 0.055, 'lowpass');
    this.tone(this.jitter(115, 0.08), 0.055, 'triangle', 0.04, 0, 68);
  }

  playWingFlap(): void {
    if (!this.sfxEnabled) return;
    this.noise(0.18, this.jitter(360, 0.12), 0.065, 'bandpass');
    this.tone(this.jitter(140, 0.06), 0.14, 'sine', 0.035, 0, 82);
  }

  playPetSparkle(): void {
    if (!this.sfxEnabled) return;
    this.tone(this.jitter(784, 0.04), 0.11, 'sine', 0.065, 0, 1175);
    this.tone(this.jitter(1318, 0.04), 0.16, 'triangle', 0.06, 0.055, 1568);
  }
}
