import { RadioStationId } from '../types/game';

class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private radioGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private windNode: AudioBufferSourceNode | null = null;
  private windGain: GainNode | null = null;
  private loopTimer: number | null = null;
  private step = 0;
  private currentStation: RadioStationId = 'off';
  private volume = 0.45;
  private sfxEnabled = true;
  private customAudio: HTMLAudioElement | null = null;
  private customUrl: string | null = null;
  private customErrorCb: ((msg: string) => void) | null = null;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 1;
      this.masterGain.connect(this.ctx.destination);

      this.radioGain = this.ctx.createGain();
      this.radioGain.gain.value = this.volume;
      this.radioGain.connect(this.masterGain);

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = this.sfxEnabled ? 0.65 : 0;
      this.sfxGain.connect(this.masterGain);

      this.startAmbientWind();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => undefined);
    }
    return this.ctx;
  }

  private createNoiseBuffer(ctx: AudioContext, seconds = 2): AudioBuffer {
    const bufferSize = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      data[i] = (lastOut + 0.03 * white) / 1.03;
      lastOut = data[i];
      data[i] *= 2.5;
    }
    return buffer;
  }

  private startAmbientWind(): void {
    if (!this.ctx || !this.radioGain || this.windNode) return;
    const buffer = this.createNoiseBuffer(this.ctx, 3);
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 340;
    filter.Q.value = 0.7;

    this.windGain = this.ctx.createGain();
    this.windGain.gain.value = 0.03;

    src.connect(filter);
    filter.connect(this.windGain);
    this.windGain.connect(this.radioGain);
    src.start();
    this.windNode = src;
  }

  public unlock(): void {
    this.ensureContext();
  }

  public setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.radioGain && this.ctx) {
      this.radioGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.06);
    }
    if (this.customAudio) {
      this.customAudio.volume = this.volume;
    }
  }

  public setSfxEnabled(enabled: boolean): void {
    this.sfxEnabled = enabled;
    if (this.sfxGain && this.ctx) {
      this.sfxGain.gain.setTargetAtTime(enabled ? 0.65 : 0, this.ctx.currentTime, 0.05);
    }
  }

  public setCustomErrorHandler(cb: (msg: string) => void): void {
    this.customErrorCb = cb;
  }

  public setStation(station: RadioStationId): void {
    this.currentStation = station;
    this.stopScheduler();

    if (station !== 'custom') {
      this.pauseCustomAudio();
    }

    if (station === 'off') {
      if (this.windGain && this.ctx) {
        this.windGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.12);
      }
      return;
    }

    const ctx = this.ensureContext();
    if (!ctx) return;

    if (station === 'custom') {
      if (this.windGain) {
        this.windGain.gain.setTargetAtTime(0, ctx.currentTime, 0.1);
      }
      if (this.customAudio && this.customUrl) {
        this.customAudio.volume = this.volume;
        void this.customAudio.play().catch(() => {
          this.customErrorCb?.('Bu ses bağlantısı başlatılamadı. Doğrudan MP3 bağlantısı veya cihazından dosya seçebilirsin.');
        });
      }
      return;
    }

    if (this.windGain) {
      this.windGain.gain.setTargetAtTime(station === 'nature' ? 0.16 : 0.025, ctx.currentTime, 0.25);
    }

    this.step = 0;
    const intervalMs =
      station === 'indie'
        ? 275
        : station === 'classical'
          ? 360
          : station === 'lofi'
            ? 410
            : station === 'acoustic'
              ? 340
              : station === 'jazz'
                ? 325
                : 950;
    this.tickRadio();
    this.loopTimer = window.setInterval(() => this.tickRadio(), intervalMs);
  }

  public playCustomUrl(url: string): void {
    const trimmed = url.trim();
    if (!trimmed) return;
    if (this.customUrl && this.customUrl.startsWith('blob:') && this.customUrl !== trimmed) {
      URL.revokeObjectURL(this.customUrl);
    }
    this.customUrl = trimmed;
    if (!this.customAudio) {
      this.customAudio = new Audio();
      this.customAudio.loop = true;
      this.customAudio.crossOrigin = 'anonymous';
      this.customAudio.addEventListener('error', () => {
        this.customErrorCb?.('Ses akışı açılamadı. Başka bir bağlantı veya yerel MP3 dosyası deneyebilirsin.');
      });
    }
    this.customAudio.src = trimmed;
    this.customAudio.volume = this.volume;
    this.setStation('custom');
  }

  public playCustomFile(file: File): string {
    const objectUrl = URL.createObjectURL(file);
    this.playCustomUrl(objectUrl);
    return file.name;
  }

  private pauseCustomAudio(): void {
    if (this.customAudio) {
      this.customAudio.pause();
    }
  }

  private stopScheduler(): void {
    if (this.loopTimer !== null) {
      window.clearInterval(this.loopTimer);
      this.loopTimer = null;
    }
  }

  private playNote(
    freq: number,
    duration: number,
    type: OscillatorType,
    gainPeak: number,
    destination: AudioNode,
    delay = 0,
    filterFreq = 1800,
  ): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(filterFreq, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(destination);

    osc.start(now);
    osc.stop(now + duration + 0.04);
  }

  private playSoftPerc(kind: 'kick' | 'brush', destination: AudioNode): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (kind === 'kick') {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(115, now);
      osc.frequency.exponentialRampToValueAtTime(42, now + 0.14);
      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
      osc.connect(gain);
      gain.connect(destination);
      osc.start(now);
      osc.stop(now + 0.2);
    } else {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const filter = this.ctx.createBiquadFilter();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(2200 + Math.random() * 800, now);
      filter.type = 'highpass';
      filter.frequency.value = 1800;
      gain.gain.setValueAtTime(0.015, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(destination);
      osc.start(now);
      osc.stop(now + 0.06);
    }
  }

  private tickRadio(): void {
    if (!this.ctx || !this.radioGain || this.ctx.state !== 'running') return;
    const s = this.step++;
    const out = this.radioGain;

    if (this.currentStation === 'indie') {
      // Bright, uplifting synth-pop progression (C - G - Am - F with catchy melodic lead)
      const chords = [
        [261.63, 329.63, 392.0],
        [196.0, 246.94, 293.66],
        [220.0, 261.63, 329.63],
        [174.61, 220.0, 261.63],
      ];
      const leadPattern = [523.25, 0, 587.33, 659.25, 587.33, 523.25, 493.88, 392.0];
      const bar = Math.floor(s / 8) % chords.length;
      const beat = s % 8;
      if (beat === 0 || beat === 4) {
        chords[bar].forEach((f, idx) => this.playNote(f, 0.95, 'triangle', 0.04, out, idx * 0.012, 1650));
        this.playSoftPerc('kick', out);
      }
      if (beat === 2 || beat === 6) this.playSoftPerc('brush', out);
      if (beat === 0) {
        this.playNote(chords[bar][0] * 0.5, 1.0, 'sine', 0.075, out, 0, 520);
      }
      const mel = leadPattern[(s + bar * 2) % leadPattern.length];
      if (mel > 0 && (beat === 0 || beat === 2 || beat === 3 || beat === 5 || beat === 7)) {
        this.playNote(mel * (bar === 3 ? 0.89 : 1), 0.34, 'triangle', 0.042, out, 0, 2200);
      }
    } else if (this.currentStation === 'classical') {
      // Timeless Pachelbel Canon & Moonlight Sonata inspired piano & harp arpeggios
      const canonChords = [
        [146.83, 220.0, 293.66, 369.99, 440.0, 587.33],
        [110.0, 164.81, 220.0, 277.18, 329.63, 440.0],
        [123.47, 185.0, 246.94, 293.66, 369.99, 493.88],
        [92.5, 138.59, 185.0, 220.0, 277.18, 369.99],
        [98.0, 146.83, 196.0, 246.94, 293.66, 392.0],
        [146.83, 220.0, 293.66, 369.99, 440.0, 587.33],
        [98.0, 146.83, 196.0, 246.94, 293.66, 392.0],
        [110.0, 164.81, 220.0, 277.18, 329.63, 440.0],
      ];
      const bar = Math.floor(s / 6) % canonChords.length;
      const stepInBar = s % 6;
      const notes = canonChords[bar];
      // Flowing left-hand bass + harp arpeggio
      if (stepInBar === 0) {
        this.playNote(notes[0], 2.2, 'sine', 0.068, out, 0, 750);
      }
      this.playNote(notes[1 + (stepInBar % 5)], 0.9, 'triangle', 0.045, out, 0, 2000);
      // Graceful high melody voice
      if (stepInBar === 0 || stepInBar === 3) {
        const high = notes[4 + (stepInBar === 3 ? 1 : 0)] * 1.5;
        this.playNote(high, 1.35, 'sine', 0.032, out, 0.02, 2400);
      }
    } else if (this.currentStation === 'lofi') {
      // Warm Fmaj7 - Dm7 - Gm7 - C9 progression
      const chords = [
        [174.61, 220.0, 261.63, 329.63],
        [146.83, 220.0, 261.63, 349.23],
        [196.0, 233.08, 293.66, 349.23],
        [130.81, 233.08, 293.66, 329.63],
      ];
      const bar = Math.floor(s / 8) % chords.length;
      const beat = s % 8;
      if (beat === 0) {
        chords[bar].forEach((f, idx) => this.playNote(f, 2.7, 'triangle', 0.05, out, idx * 0.03, 900));
      }
      if (beat === 0 || beat === 5) this.playSoftPerc('kick', out);
      if (beat === 2 || beat === 6) this.playSoftPerc('brush', out);
      if (beat === 3 || beat === 6 || (beat === 7 && bar % 2 === 1)) {
        const pool = chords[bar];
        const note = pool[(s + beat) % pool.length] * 2;
        this.playNote(note, 0.75, 'sine', 0.04, out, 0, 1400);
      }
    } else if (this.currentStation === 'acoustic') {
      // Bright C - G - Am - F arpeggios
      const chords = [
        [261.63, 329.63, 392.0, 493.88, 523.25],
        [196.0, 246.94, 293.66, 392.0, 493.88],
        [220.0, 261.63, 329.63, 392.0, 523.25],
        [174.61, 220.0, 261.63, 329.63, 392.0],
      ];
      const bar = Math.floor(s / 8) % chords.length;
      const pattern = [0, 1, 2, 3, 4, 3, 2, 1];
      const f = chords[bar][pattern[s % 8]];
      this.playNote(f, 0.9, 'triangle', 0.055, out, 0, 1900);
      if (s % 8 === 0) {
        this.playNote(chords[bar][0] * 0.5, 2.4, 'sine', 0.06, out, 0, 600);
      }
    } else if (this.currentStation === 'jazz') {
      // Smooth walking bass + mellow chords
      const bass = [130.81, 146.83, 164.81, 196.0, 220.0, 196.0, 174.61, 146.83];
      const chordGroups = [
        [261.63, 311.13, 392.0, 466.16],
        [233.08, 293.66, 349.23, 440.0],
      ];
      if (s % 2 === 0) {
        this.playNote(bass[(s / 2) % bass.length], 0.55, 'sine', 0.08, out, 0, 450);
      }
      if (s % 8 === 0 || s % 8 === 3) {
        const ch = chordGroups[Math.floor(s / 8) % chordGroups.length];
        ch.forEach((f, i) => this.playNote(f, 0.85, 'sine', 0.032, out, i * 0.02, 1200));
      }
      if (s % 2 === 1) this.playSoftPerc('brush', out);
      if (s % 8 === 5) {
        this.playNote(587.33 + (s % 3) * 65, 0.5, 'triangle', 0.032, out, 0, 1600);
      }
    } else if (this.currentStation === 'nature') {
      // Occasional soft harmonic pad & melodic distant bird chirps
      if (s % 4 === 0) {
        this.playNote(220, 3.5, 'sine', 0.015, out, 0, 500);
        this.playNote(329.63, 3.2, 'sine', 0.012, out, 0.1, 600);
      }
      if (Math.random() < 0.45) {
        this.playChirp(1550 + Math.random() * 850, false, true);
      }
    }
  }

  public playFlap(): void {
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    const now = ctx.currentTime;
    const buffer = this.createNoiseBuffer(ctx, 0.25);
    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(280, now);
    filter.frequency.exponentialRampToValueAtTime(120, now + 0.18);
    filter.Q.value = 1.2;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.14, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    src.start(now);
    src.stop(now + 0.24);
  }

  public playChirp(baseFreq = 1600, isReply = false, quiet = false): void {
    if (!this.sfxEnabled && !quiet) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const target = quiet ? this.radioGain : this.sfxGain;
    if (!target) return;

    const now = ctx.currentTime + (isReply ? 0.22 : 0);
    const vol = quiet ? 0.04 : 0.14;
    const count = isReply ? 2 : 3;
    for (let i = 0; i < count; i++) {
      const start = now + i * 0.11;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const f1 = baseFreq * (1 + i * 0.11);
      const f2 = f1 * (i % 2 === 0 ? 1.28 : 0.86);
      osc.frequency.setValueAtTime(f1, start);
      osc.frequency.exponentialRampToValueAtTime(f2, start + 0.08);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(vol, start + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.095);
      osc.connect(gain);
      gain.connect(target);
      osc.start(start);
      osc.stop(start + 0.11);
    }
  }

  public playPerch(): void {
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    this.playNote(320, 0.08, 'triangle', 0.12, this.sfxGain, 0, 800);
    this.playNote(480, 0.12, 'sine', 0.08, this.sfxGain, 0.06, 1200);
  }

  public playTokenCollect(): void {
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, idx) => {
      this.playNote(f, 0.35, 'triangle', 0.14, this.sfxGain!, idx * 0.075, 2800);
    });
  }

  public playPurchase(): void {
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    this.playNote(440, 0.16, 'triangle', 0.12, this.sfxGain, 0, 2200);
    this.playNote(554.37, 0.16, 'triangle', 0.12, this.sfxGain, 0.07, 2400);
    this.playNote(659.25, 0.28, 'sine', 0.14, this.sfxGain, 0.14, 2800);
  }

  public dispose(): void {
    this.stopScheduler();
    this.pauseCustomAudio();
    if (this.windNode) {
      try {
        this.windNode.stop();
      } catch {
        // Ignore already stopped
      }
      this.windNode = null;
    }
    if (this.customUrl && this.customUrl.startsWith('blob:')) {
      URL.revokeObjectURL(this.customUrl);
    }
    if (this.ctx) {
      void this.ctx.close().catch(() => undefined);
      this.ctx = null;
    }
  }
}

export const audioEngine = new AudioEngine();
