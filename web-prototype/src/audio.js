export const RADIO_STATIONS = [
  { name: 'RADIO LOS SANTOS', genre: 'West Coast G-Funk & Hip-Hop', bpm: 94 },
  { name: 'RÁDIO ALFAMA 98.4', genre: 'Guitarra Portuguesa & Chill Lisboa', bpm: 88 },
  { name: 'K-DST (THE DUST)', genre: 'Classic Rock & Guitar Riffs', bpm: 118 },
  { name: 'BOUNCE FM', genre: 'Funk, Groove & Disco', bpm: 110 },
  { name: 'TEJO FM (LISBOA CLUB)', genre: 'Deep House & Eletrónica', bpm: 124 },
  { name: 'A TUA PASTA MP3', genre: 'Prime [L] no carro para carregar pasta de músicas', bpm: 0, isCustom: true },
  { name: 'RÁDIO DESLIGADA', genre: 'Silêncio', bpm: 0 }
];

// Conversão rápida MIDI -> Hz
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

export class SoundManager {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.sfxGain = null;
    this.radioBus = null;
    this.radioCompressor = null;
    this.reverbNode = null;
    this.reverbSend = null;
    this.noiseBuffer = null;
    this.distortionCurve = null;

    this.engineOsc = null;
    this.engineSubOsc = null;
    this.engineGain = null;
    this.sirenOsc = null;
    this.sirenGain = null;
    this.sirenPhase = 0;

    // Lookahead scheduler de alta precisão para música real na rádio
    this.radioStation = 0;
    this.radioActive = false;
    this.schedulerTimer = null;
    this.nextStepTime = 0;
    this.currentStep = 0;
    this.lastLeadNote = null;

    // Suporte completo para carregar uma pasta inteira ou múltiplos MP3/WAV/M4A/OGG/FLAC!
    this.customTracks = [];
    this.customTrackIdx = 0;
    this.customShuffle = false;
    this.onTrackChange = null;
    this.customAudioEl = new Audio();
    this.customAudioEl.volume = 0.62;
    this.customAudioEl.addEventListener('ended', () => {
      if (this.customTracks.length > 0 && RADIO_STATIONS[this.radioStation].isCustom && this.radioActive) {
        this.nextCustomTrack();
      }
    });
  }

  loadCustomFiles(fileList) {
    if (!fileList || fileList.length === 0) return 0;
    const audioExts = /\.(mp3|wav|ogg|m4a|aac|flac|opus|webm)$/i;
    const audioFiles = Array.from(fileList)
      .filter((f) => (f.type && f.type.startsWith('audio/')) || audioExts.test(f.name))
      .sort((a, b) => a.name.localeCompare(b.name));

    if (audioFiles.length === 0) return 0;

    for (const old of this.customTracks) {
      URL.revokeObjectURL(old.url);
    }
    this.customTracks = audioFiles.map((f) => ({
      name: f.name.replace(/\.[^.]+$/, ''),
      url: URL.createObjectURL(f)
    }));
    this.customTrackIdx = 0;
    this.radioStation = 5; // Muda logo para A TUA PASTA MP3
    if (this.radioActive) this.startRadio(5);
    return this.customTracks.length;
  }

  playCustomAudio() {
    if (this.customTracks.length === 0) return;
    const track = this.customTracks[this.customTrackIdx];
    this.customAudioEl.src = track.url;
    this.customAudioEl.play().catch(() => {});
    if (this.onTrackChange) this.onTrackChange(this.getCurrentStationInfo());
  }

  nextCustomTrack() {
    if (this.customTracks.length === 0) return null;
    if (this.customShuffle && this.customTracks.length > 1) {
      let next = this.customTrackIdx;
      while (next === this.customTrackIdx) {
        next = Math.floor(Math.random() * this.customTracks.length);
      }
      this.customTrackIdx = next;
    } else {
      this.customTrackIdx = (this.customTrackIdx + 1) % this.customTracks.length;
    }
    this.radioStation = 5;
    if (this.radioActive) this.startRadio(5);
    return this.getCurrentStationInfo();
  }

  prevCustomTrack() {
    if (this.customTracks.length === 0) return null;
    this.customTrackIdx = (this.customTrackIdx - 1 + this.customTracks.length) % this.customTracks.length;
    this.radioStation = 5;
    if (this.radioActive) this.startRadio(5);
    return this.getCurrentStationInfo();
  }

  toggleShuffle() {
    this.customShuffle = !this.customShuffle;
    return this.customShuffle;
  }

  getCurrentStationInfo() {
    const st = RADIO_STATIONS[this.radioStation];
    if (st.isCustom && this.customTracks.length > 0) {
      const idx = this.customTrackIdx + 1;
      const tot = this.customTracks.length;
      const shuf = this.customShuffle ? ' [SHUFFLE]' : '';
      return {
        name: `${st.name} (${idx}/${tot})${shuf}`,
        genre: `♫ ${this.customTracks[this.customTrackIdx].name}`
      };
    }
    return st;
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();

    // Master bus com compressor para som quente e equilibrado
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = 0.42;
    this.masterGain.connect(this.ctx.destination);

    this.sfxGain = this.ctx.createGain();
    this.sfxGain.gain.value = 0.72;
    this.sfxGain.connect(this.masterGain);

    // Bus da Rádio com compressão estilo estação FM + Reverb estéreo de estúdio!
    this.radioCompressor = this.ctx.createDynamicsCompressor();
    this.radioCompressor.threshold.value = -18;
    this.radioCompressor.knee.value = 18;
    this.radioCompressor.ratio.value = 4;
    this.radioCompressor.attack.value = 0.008;
    this.radioCompressor.release.value = 0.16;

    this.radioBus = this.ctx.createGain();
    this.radioBus.gain.value = 0.75;
    this.radioBus.connect(this.radioCompressor);
    this.radioCompressor.connect(this.masterGain);

    // Reverb procedural (Impulse Response de sala de estúdio 1.3s)
    this.reverbNode = this.ctx.createConvolver();
    this.reverbNode.buffer = this.createReverbImpulse(1.3, 2.6);
    this.reverbSend = this.ctx.createGain();
    this.reverbSend.gain.value = 0.28;
    this.reverbSend.connect(this.reverbNode);
    this.reverbNode.connect(this.radioCompressor);

    // Buffer de ruído reutilizável para bateria e SFX
    const nLen = this.ctx.sampleRate * 1.5;
    this.noiseBuffer = this.ctx.createBuffer(1, nLen, this.ctx.sampleRate);
    const nd = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < nLen; i++) nd[i] = Math.random() * 2 - 1;

    // Curva de overdrive para guitarra elétrica (K-DST)
    this.distortionCurve = new Float32Array(256);
    for (let i = 0; i < 256; i++) {
      const x = (i * 2) / 256 - 1;
      this.distortionCurve[i] = Math.tanh(x * 4.5);
    }

    // Motor suave
    this.engineOsc = this.ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 50;
    this.engineSubOsc = this.ctx.createOscillator();
    this.engineSubOsc.type = 'triangle';
    this.engineSubOsc.frequency.value = 25;

    const engFilter = this.ctx.createBiquadFilter();
    engFilter.type = 'lowpass';
    engFilter.frequency.value = 260;

    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineOsc.connect(engFilter);
    this.engineSubOsc.connect(engFilter);
    engFilter.connect(this.engineGain);
    this.engineGain.connect(this.sfxGain);
    this.engineOsc.start();
    this.engineSubOsc.start();

    // Sirene policial MUITO mais baixa, suave e filtrada (PSP Lisboa)
    this.sirenOsc = this.ctx.createOscillator();
    this.sirenOsc.type = 'sine';
    this.sirenOsc.frequency.value = 540;

    const sirenFilter = this.ctx.createBiquadFilter();
    sirenFilter.type = 'lowpass';
    sirenFilter.frequency.value = 850;

    this.sirenGain = this.ctx.createGain();
    this.sirenGain.gain.value = 0;

    this.sirenOsc.connect(sirenFilter);
    sirenFilter.connect(this.sirenGain);
    this.sirenGain.connect(this.sfxGain);
    this.sirenOsc.start();
  }

  createReverbImpulse(duration, decay) {
    const rate = this.ctx.sampleRate;
    const len = Math.floor(rate * duration);
    const impulse = this.ctx.createBuffer(2, len, rate);
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
      }
    }
    return impulse;
  }

  // ==================== SFX ====================
  playTone(freq, duration, type = 'sine', volume = 0.22, slideTo = null) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), now + duration);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + duration);
  }

  playNoiseBurst(duration, filterFreq = 900, volume = 0.25) {
    if (!this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = filterFreq;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    src.start(now);
    src.stop(now + duration);
  }

  playGunshot(weaponId) {
    if (!this.ctx) return;
    if (weaponId === 'fist' || weaponId === 'bat') {
      this.playNoiseBurst(0.1, 450, 0.24);
      this.playTone(130, 0.09, 'triangle', 0.18, 50);
    } else if (weaponId === 'pistol') {
      this.playNoiseBurst(0.13, 2100, 0.38);
      this.playTone(240, 0.09, 'square', 0.18, 60);
    } else if (weaponId === 'smg') {
      this.playNoiseBurst(0.075, 2600, 0.28);
      this.playTone(300, 0.055, 'sawtooth', 0.14, 85);
    } else if (weaponId === 'ak47') {
      this.playNoiseBurst(0.15, 1650, 0.42);
      this.playTone(180, 0.12, 'sawtooth', 0.22, 52);
    } else if (weaponId === 'rpg') {
      this.playNoiseBurst(0.32, 780, 0.35);
      this.playTone(140, 0.28, 'sawtooth', 0.2, 210);
    }
  }

  playExplosion() {
    this.playNoiseBurst(0.8, 420, 0.72);
    this.playTone(88, 0.68, 'sine', 0.45, 22);
  }

  playCrashSound(intensity = 1) {
    const v = Math.min(0.48, 0.15 + intensity * 0.22);
    this.playNoiseBurst(0.2, 680, v);
    this.playTone(115, 0.15, 'triangle', v * 0.55, 38);
  }

  playHitSound() {
    this.playTone(145, 0.08, 'triangle', 0.16, 65);
  }

  playPickupSound() {
    this.playTone(523.25, 0.09, 'sine', 0.18);
    setTimeout(() => this.playTone(783.99, 0.14, 'sine', 0.18), 70);
  }

  playCashSound() {
    this.playTone(880, 0.08, 'triangle', 0.18);
    setTimeout(() => this.playTone(1174.66, 0.16, 'triangle', 0.2), 75);
  }

  playStuntSound() {
    this.playTone(392, 0.12, 'sawtooth', 0.15, 523.25);
    setTimeout(() => this.playTone(587.33, 0.28, 'sawtooth', 0.17, 783.99), 110);
  }

  playCheatSound() {
    this.playTone(440, 0.09, 'square', 0.13);
    setTimeout(() => this.playTone(587.33, 0.09, 'square', 0.13), 80);
    setTimeout(() => this.playTone(880, 0.18, 'square', 0.15), 160);
  }

  playMissionPassedFanfare() {
    const notes = [
      { f: 293.66, d: 0.2, t: 0 },
      { f: 349.23, d: 0.2, t: 160 },
      { f: 440.0, d: 0.22, t: 320 },
      { f: 523.25, d: 0.3, t: 500 },
      { f: 587.33, d: 0.65, t: 740 }
    ];
    for (const n of notes) {
      setTimeout(() => {
        this.playTone(n.f, n.d, 'sawtooth', 0.16);
        this.playTone(n.f * 0.5, n.d, 'triangle', 0.18);
      }, n.t);
    }
  }

  playWastedSound() {
    this.playTone(220, 0.55, 'sawtooth', 0.22, 75);
    setTimeout(() => this.playTone(130, 0.9, 'triangle', 0.2, 45), 250);
  }

  playTireScreech() {
    this.playNoiseBurst(0.14, 3400, 0.085);
  }

  playHorn() {
    this.playTone(340, 0.2, 'sawtooth', 0.12);
    this.playTone(425, 0.2, 'sawtooth', 0.1);
  }

  playTramBell() {
    this.playTone(1180, 0.26, 'sine', 0.07);
    setTimeout(() => this.playTone(1180, 0.26, 'sine', 0.06), 190);
  }

  playHydraulics() {
    this.playTone(170, 0.12, 'triangle', 0.18, 360);
  }

  playWaterSplash(intensity = 1) {
    this.playNoiseBurst(0.38 + Math.min(0.25, intensity * 0.15), 720, Math.min(0.45, 0.18 + intensity * 0.18));
    this.playTone(115, 0.24, 'sine', Math.min(0.28, 0.12 + intensity * 0.1), 38);
  }

  playSwimStroke(isSprint = false) {
    if (!this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const dur = isSprint ? 0.16 : 0.24;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = isSprint ? 680 : 480;
    filter.Q.value = 1.1;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(isSprint ? 0.11 : 0.075, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    src.start(now);
    src.stop(now + dur + 0.02);
  }

  playDiveSound(submerging = true) {
    this.playNoiseBurst(0.25, submerging ? 340 : 980, 0.14);
    this.playTone(submerging ? 160 : 240, 0.18, 'sine', 0.09, submerging ? 70 : 340);
  }

  updateEngineSound(speed, isDriving, vehicleType) {
    if (!this.ctx || !this.engineGain || !this.engineOsc) return;
    if (!isDriving || vehicleType === 'bmx') {
      this.engineGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08);
      return;
    }
    const absSpeed = Math.abs(speed);
    const gearMod = (absSpeed % 13) * 2.8;
    const base = vehicleType === 'infernus' ? 74 : vehicleType === 'sabre' ? 44 : 50;
    const freq = base + absSpeed * 1.85 + gearMod;
    this.engineOsc.frequency.setTargetAtTime(freq, this.ctx.currentTime, 0.05);
    this.engineSubOsc.frequency.setTargetAtTime(freq * 0.5, this.ctx.currentTime, 0.05);
    this.engineGain.gain.setTargetAtTime(0.055 + Math.min(absSpeed / 55, 0.075), this.ctx.currentTime, 0.08);
  }

  // Volume da polícia drasticamente reduzido, suave e proporcional à distância!
  updateSiren(active, dt, nearestPoliceDist = 35) {
    if (!this.ctx || !this.sirenGain || !this.sirenOsc) return;
    if (!active) {
      this.sirenGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.12);
      return;
    }
    this.sirenPhase += dt * 3.2;
    // Transição suave estilo sirene europeia (PSP Lisboa)
    const freq = 520 + (Math.sin(this.sirenPhase) * 0.5 + 0.5) * 165;
    const distAtten = Math.max(0.25, Math.min(1.0, 1 - (nearestPoliceDist - 12) / 95));
    const maxVol = 0.015 * distAtten; // ~5x mais baixo e confortável!
    this.sirenOsc.frequency.setTargetAtTime(freq, this.ctx.currentTime, 0.05);
    this.sirenGain.gain.setTargetAtTime(maxVol, this.ctx.currentTime, 0.08);
  }

  // ==================== MOTOR MUSICAL REAL PARA A RÁDIO ====================
  startRadio(stationIdx = this.radioStation) {
    this.radioStation = stationIdx;
    this.stopRadio();
    const st = RADIO_STATIONS[this.radioStation];
    if (!st) return;

    this.radioActive = true;
    if (st.isCustom) {
      this.playCustomAudio();
      return;
    }
    if (st.bpm === 0 || !this.ctx) return;

    this.nextStepTime = this.ctx.currentTime + 0.05;
    this.schedulerTimer = setInterval(() => this.runRadioScheduler(), 25);
  }

  stopRadio() {
    this.radioActive = false;
    this.customAudioEl.pause();
    if (this.schedulerTimer) {
      clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
  }

  nextRadioStation() {
    this.radioStation = (this.radioStation + 1) % RADIO_STATIONS.length;
    this.startRadio(this.radioStation);
    return this.getCurrentStationInfo();
  }

  runRadioScheduler() {
    if (!this.ctx || !this.radioActive) return;
    const st = RADIO_STATIONS[this.radioStation];
    if (!st || st.bpm === 0) return;

    const sixteenth = 60 / st.bpm / 4;
    while (this.nextStepTime < this.ctx.currentTime + 0.14) {
      // Swing ligeiro nas semicolcheias ímpares para groove humano!
      const swing = (this.currentStep % 2 === 1) ? sixteenth * (this.radioStation === 0 || this.radioStation === 3 ? 0.14 : 0.04) : 0;
      this.scheduleRadioStep(this.radioStation, this.currentStep, this.nextStepTime + swing, sixteenth);
      this.nextStepTime += sixteenth;
      this.currentStep = (this.currentStep + 1) % 128; // Padrão de 8 compassos completos!
    }
  }

  // --- Instrumentos de Estúdio ---
  trigKick(time, vol = 0.55, punch = 140) {
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(punch, time);
    osc.frequency.exponentialRampToValueAtTime(42, time + 0.11);
    gain.gain.setValueAtTime(vol, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.28);
    osc.connect(gain);
    gain.connect(this.radioBus);
    osc.start(time);
    osc.stop(time + 0.3);
  }

  trigSnare(time, vol = 0.32, crisp = 2200) {
    // Corpo tonal + esteira de ruído filtrado
    const osc = this.ctx.createOscillator();
    const og = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(195, time);
    osc.frequency.exponentialRampToValueAtTime(110, time + 0.09);
    og.gain.setValueAtTime(vol * 0.65, time);
    og.gain.exponentialRampToValueAtTime(0.001, time + 0.12);
    osc.connect(og);
    og.connect(this.radioBus);
    osc.start(time);
    osc.stop(time + 0.13);

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.value = crisp;
    filt.Q.value = 0.8;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(vol, time);
    ng.gain.exponentialRampToValueAtTime(0.001, time + 0.17);
    src.connect(filt);
    filt.connect(ng);
    ng.connect(this.radioBus);
    ng.connect(this.reverbSend);
    src.start(time);
    src.stop(time + 0.18);
  }

  trigHat(time, vol = 0.11, open = false) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 7200;
    const g = this.ctx.createGain();
    const dur = open ? 0.22 : 0.045;
    g.gain.setValueAtTime(vol, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + dur);
    src.connect(hp);
    hp.connect(g);
    g.connect(this.radioBus);
    src.start(time);
    src.stop(time + dur + 0.01);
  }

  trigBass(time, midi, dur, vol = 0.34, cutoff = 520, wave = 'sawtooth') {
    const osc = this.ctx.createOscillator();
    const sub = this.ctx.createOscillator();
    const filt = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    const f = mtof(midi);
    osc.type = wave;
    osc.frequency.setValueAtTime(f, time);
    sub.type = 'sine';
    sub.frequency.setValueAtTime(f * 0.5, time);

    filt.type = 'lowpass';
    filt.frequency.setValueAtTime(cutoff * 1.9, time);
    filt.frequency.exponentialRampToValueAtTime(cutoff * 0.55, time + dur * 0.85);
    filt.Q.value = 2.2;

    g.gain.setValueAtTime(0.001, time);
    g.gain.linearRampToValueAtTime(vol, time + 0.012);
    g.gain.exponentialRampToValueAtTime(0.001, time + dur);

    osc.connect(filt);
    sub.connect(filt);
    filt.connect(g);
    g.connect(this.radioBus);
    osc.start(time);
    sub.start(time);
    osc.stop(time + dur + 0.02);
    sub.stop(time + dur + 0.02);
  }

  trigRhodesChord(time, notes, dur, vol = 0.12) {
    for (const m of notes) {
      const f = mtof(m);
      const osc = this.ctx.createOscillator();
      const bell = this.ctx.createOscillator();
      const filt = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, time);
      bell.type = 'sine';
      bell.frequency.setValueAtTime(f * 2, time);

      const bg = this.ctx.createGain();
      bg.gain.setValueAtTime(vol * 0.35, time);
      bg.gain.exponentialRampToValueAtTime(0.001, time + 0.16);

      filt.type = 'lowpass';
      filt.frequency.value = 1800;

      g.gain.setValueAtTime(0.001, time);
      g.gain.linearRampToValueAtTime(vol, time + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, time + dur);

      osc.connect(filt);
      bell.connect(bg);
      bg.connect(filt);
      filt.connect(g);
      g.connect(this.radioBus);
      g.connect(this.reverbSend);

      osc.start(time);
      bell.start(time);
      osc.stop(time + dur + 0.03);
      bell.stop(time + 0.18);
    }
  }

  trigGFunkLead(time, midi, dur, vol = 0.13) {
    // Sintetizador Moog agudo com portamento clássico do GTA San Andreas!
    const osc = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const filt = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    const targetF = mtof(midi);
    const startF = this.lastLeadNote ? mtof(this.lastLeadNote) : targetF * 0.94;
    this.lastLeadNote = midi;

    osc.type = 'sine';
    osc2.type = 'triangle';
    osc.frequency.setValueAtTime(startF, time);
    osc.frequency.exponentialRampToValueAtTime(targetF, time + 0.075);
    osc2.frequency.setValueAtTime(startF * 1.003, time);
    osc2.frequency.exponentialRampToValueAtTime(targetF * 1.003, time + 0.075);

    filt.type = 'lowpass';
    filt.frequency.value = 3400;

    g.gain.setValueAtTime(0.001, time);
    g.gain.linearRampToValueAtTime(vol, time + 0.03);
    g.gain.exponentialRampToValueAtTime(0.001, time + dur);

    osc.connect(filt);
    osc2.connect(filt);
    filt.connect(g);
    g.connect(this.radioBus);
    g.connect(this.reverbSend);
    osc.start(time);
    osc2.start(time);
    osc.stop(time + dur + 0.03);
    osc2.stop(time + dur + 0.03);
  }

  trigPortugueseGuitar(time, midi, dur = 0.55, vol = 0.17) {
    // Timbre metálico quente de corda dedilhada (Guitarra Portuguesa — Alfama!)
    const f = mtof(midi);
    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const filt = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();

    osc1.type = 'triangle';
    osc2.type = 'sawtooth';
    osc1.frequency.setValueAtTime(f, time);
    osc2.frequency.setValueAtTime(f * 2.002, time); // Coro de cordas duplas!

    filt.type = 'lowpass';
    filt.frequency.setValueAtTime(4200, time);
    filt.frequency.exponentialRampToValueAtTime(950, time + dur);

    g.gain.setValueAtTime(0.001, time);
    g.gain.linearRampToValueAtTime(vol, time + 0.006);
    g.gain.exponentialRampToValueAtTime(0.001, time + dur);

    const g2 = this.ctx.createGain();
    g2.gain.value = 0.32;
    osc1.connect(filt);
    osc2.connect(g2);
    g2.connect(filt);
    filt.connect(g);
    g.connect(this.radioBus);
    g.connect(this.reverbSend);

    osc1.start(time);
    osc2.start(time);
    osc1.stop(time + dur + 0.03);
    osc2.stop(time + dur + 0.03);
  }

  trigRockGuitar(time, rootMidi, dur = 0.32, vol = 0.14) {
    // Power chord (tónica + 5ª + oitava) com overdrive de amplificador rock!
    const shaper = this.ctx.createWaveShaper();
    shaper.curve = this.distortionCurve;
    const cab = this.ctx.createBiquadFilter();
    cab.type = 'lowpass';
    cab.frequency.value = 2400;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, time);
    g.gain.linearRampToValueAtTime(vol, time + 0.008);
    g.gain.exponentialRampToValueAtTime(0.001, time + dur);

    shaper.connect(cab);
    cab.connect(g);
    g.connect(this.radioBus);
    g.connect(this.reverbSend);

    for (const offset of [0, 7, 12]) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(mtof(rootMidi + offset), time);
      osc.connect(shaper);
      osc.start(time);
      osc.stop(time + dur + 0.02);
    }
  }

  scheduleRadioStep(station, step, time, stepDur) {
    const bar = Math.floor(step / 16) % 4;
    const s = step % 16;

    if (station === 0) {
      // === RADIO LOS SANTOS: West Coast G-Funk (Cm7 -> Abmaj7 -> Fm7 -> G7) ===
      const chords = [
        [48, 51, 55, 58], // Cm7
        [44, 48, 51, 55], // Abmaj7
        [41, 44, 48, 51], // Fm7
        [43, 47, 50, 53]  // G7
      ];
      const bassRoots = [36, 32, 29, 31];
      if (s === 0 || s === 7 || s === 10) this.trigKick(time, 0.58, 138);
      if (s === 4 || s === 12) this.trigSnare(time, 0.34, 2100);
      if (s % 2 === 0) this.trigHat(time, s % 4 === 0 ? 0.11 : 0.065, s === 14);

      // Linha de baixo West Coast
      const root = bassRoots[bar];
      if (s === 0) this.trigBass(time, root, stepDur * 3.5, 0.38, 460);
      if (s === 6) this.trigBass(time, root + 3, stepDur * 1.8, 0.3, 520);
      if (s === 10) this.trigBass(time, root + 7, stepDur * 2.2, 0.34, 480);
      if (s === 14) this.trigBass(time, root + 5, stepDur * 1.6, 0.28, 520);

      // Acordes Rhodes
      if (s === 0 || s === 10) this.trigRhodesChord(time, chords[bar], stepDur * 5.5, 0.11);

      // Melodia Moog aguda estilo Dr. Dre / San Andreas
      const leadPattern = [
        { 0: 79, 3: 82, 6: 84, 10: 82, 13: 79 },
        { 0: 75, 4: 79, 8: 80, 12: 79 },
        { 0: 77, 3: 75, 6: 72, 10: 75, 14: 77 },
        { 0: 79, 4: 77, 8: 74, 12: 71 }
      ][bar];
      if (leadPattern[s]) {
        this.trigGFunkLead(time, leadPattern[s], stepDur * 3.2, 0.12);
      }
    } else if (station === 1) {
      // === RÁDIO ALFAMA 98.4: Guitarra Portuguesa & Lisboa Chill ===
      const chords = [
        [57, 60, 64, 69], // Am
        [50, 53, 57, 62], // Dm
        [52, 56, 59, 64], // E7
        [57, 60, 64, 69]  // Am
      ];
      const bassRoots = [45, 38, 40, 45];
      if (s === 0 || s === 10) this.trigKick(time, 0.34, 105);
      if (s === 8) this.trigSnare(time, 0.14, 1600);
      if (s % 4 === 2) this.trigHat(time, 0.05, false);

      if (s === 0 || s === 8) this.trigBass(time, bassRoots[bar], stepDur * 5.5, 0.26, 360, 'triangle');
      if (s === 0) this.trigRhodesChord(time, chords[bar].map((n) => n - 12), stepDur * 10, 0.085);

      // Arpejo expressivo de Guitarra Portuguesa
      const arp = chords[bar];
      if (s % 2 === 0) {
        const note = arp[(s / 2) % arp.length] + (s >= 8 ? 12 : 0);
        this.trigPortugueseGuitar(time, note, stepDur * 2.8, 0.16);
      }
      if (s === 5 || s === 13) {
        this.trigPortugueseGuitar(time, arp[2] + 12, stepDur * 1.8, 0.12);
      }
    } else if (station === 2) {
      // === K-DST (THE DUST): Classic Rock (Em -> C -> G -> D) ===
      const roots = [40, 48, 43, 38];
      const r = roots[bar];
      if (s === 0 || s === 6 || s === 8 || s === 14) this.trigKick(time, 0.52, 130);
      if (s === 4 || s === 12) this.trigSnare(time, 0.38, 2500);
      if (s % 2 === 0) this.trigHat(time, 0.1, s === 12);

      // Riff de guitarra elétrica distorcida
      if (s === 0 || s === 3 || s === 6 || s === 8 || s === 11) {
        this.trigRockGuitar(time, r + 12, stepDur * 2.4, 0.13);
        this.trigBass(time, r, stepDur * 2.1, 0.34, 640);
      }
      if (s === 14) {
        this.trigRockGuitar(time, r + 14, stepDur * 1.8, 0.12);
      }
    } else if (station === 3) {
      // === BOUNCE FM: Funk & Disco (Dm7 -> G9 -> Cmaj7 -> A7) ===
      const chords = [
        [50, 53, 57, 60],
        [43, 47, 50, 53],
        [48, 52, 55, 59],
        [45, 49, 52, 55]
      ];
      const roots = [38, 31, 36, 33];
      const r = roots[bar];
      if (s % 4 === 0) this.trigKick(time, 0.54, 142);
      if (s === 4 || s === 12) this.trigSnare(time, 0.34, 2400);
      this.trigHat(time, s % 2 === 0 ? 0.1 : 0.055, s === 6 || s === 14);

      // Slap Bass funky oitavado
      const bassMap = { 0: r, 3: r + 12, 6: r, 8: r + 7, 10: r + 12, 13: r + 10, 15: r + 12 };
      if (bassMap[s] !== undefined) {
        this.trigBass(time, bassMap[s], stepDur * 1.4, 0.36, 900, 'sawtooth');
      }
      // Acordes sincopados
      if (s === 2 || s === 6 || s === 11 || s === 14) {
        this.trigRhodesChord(time, chords[bar], stepDur * 1.8, 0.12);
      }
    } else if (station === 4) {
      // === TEJO FM (LISBOA CLUB): Deep House / Eletrónica ===
      const chords = [
        [53, 56, 60, 63], // Fm7
        [49, 53, 56, 60], // Dbmaj7
        [51, 55, 58, 63], // Eb
        [48, 51, 55, 58]  // Cm7
      ];
      const roots = [41, 37, 39, 36];
      const r = roots[bar];
      // Four-on-the-floor kick!
      if (s % 4 === 0) this.trigKick(time, 0.6, 148);
      if (s === 4 || s === 12) this.trigSnare(time, 0.28, 2800);
      if (s % 4 === 2) this.trigHat(time, 0.13, true);
      else if (s % 2 === 1) this.trigHat(time, 0.05, false);

      // Rolling off-beat house bass
      if (s % 4 === 2 || s % 4 === 3) {
        this.trigBass(time, r, stepDur * 1.5, 0.36, 720, 'sawtooth');
      }
      // Stabs de synth com reverb
      if (s === 0 || s === 3 || s === 6 || s === 10) {
        this.trigRhodesChord(time, chords[bar], stepDur * 2.6, 0.11);
      }
      // Pluck melódico
      if (s === 2 || s === 8 || s === 14) {
        const melody = [72, 75, 77, 79][(bar + s) % 4];
        this.trigGFunkLead(time, melody, stepDur * 1.8, 0.09);
      }
    }
  }
}
