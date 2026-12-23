// Enhanced Sound Engine: Playful Marimba BGM + Rich SFX + Smart Web Speech (normal/slow + letter phonics + praise)
class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.bgmEnabled = true;
    this.slowMode = false;
    this.enVoice = null;
    this.bgmTimer = null;
    this.bgmStep = 0;
    this.feverMode = false;
    this.currentAudio = null;
    this.currentSource = null;
    this.audioCache = {};
    this.bufferCache = {};
    this._playSeq = 0;
    this._initVoices();
    this._bindUnlock();
  }

  _bindUnlock() {
    const unlock = () => {
      this._ensureCtx();
    };
    window.addEventListener('touchstart', unlock, { passive: true });
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('click', unlock, { passive: true });
  }

  _initVoices() {
    if (!('speechSynthesis' in window)) return;
    const pick = () => {
      const voices = window.speechSynthesis.getVoices() || [];
      this.enVoice =
        voices.find((v) => /en-US/i.test(v.lang) && /Samantha|Zoe|Ava|Google US English|Natural|Aria/i.test(v.name)) ||
        voices.find((v) => /en-US/i.test(v.lang)) ||
        voices.find((v) => /en/i.test(v.lang)) ||
        null;
    };
    pick();
    window.speechSynthesis.onvoiceschanged = pick;
  }

  _ensureCtx() {
    if (this.muted) return null;
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  _stopCurrentSpeech() {
    this._playSeq++;
    if (this.currentSource) {
      try {
        this.currentSource.onended = null;
        this.currentSource.stop();
      } catch (_) {}
      this.currentSource = null;
    }
    if (this.currentAudio) {
      try {
        this.currentAudio.onended = null;
        this.currentAudio.pause();
        this.currentAudio.currentTime = 0;
      } catch (_) {}
      this.currentAudio = null;
    }
  }

  // Plays real human MP3 via Web Audio AudioContext (100% immune to iPad/mobile Safari async autoplay blocks!)
  async _playRealMp3(url, rate = 1.0, onEnded = null, fallbackText = null) {
    if (this.muted) return;
    this._stopCurrentSpeech();
    const mySeq = this._playSeq;
    const ctx = this._ensureCtx();

    if (ctx) {
      try {
        let buf = this.bufferCache[url];
        if (!buf) {
          const resp = await fetch(url);
          if (!resp.ok) throw new Error('HTTP ' + resp.status);
          const arr = await resp.arrayBuffer();
          buf = await ctx.decodeAudioData(arr);
          this.bufferCache[url] = buf;
        }
        if (mySeq !== this._playSeq || this.muted) return;
        if (ctx.state === 'suspended') await ctx.resume();
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.playbackRate.value = rate;
        const gain = ctx.createGain();
        gain.gain.value = 1.15;
        src.connect(gain);
        gain.connect(ctx.destination);
        src.onended = () => {
          if (this.currentSource === src) this.currentSource = null;
          if (mySeq === this._playSeq && onEnded) onEnded();
        };
        this.currentSource = src;
        src.start(0);
        return;
      } catch (_) {
        // Fallback to HTML5 Audio element below
      }
    }

    try {
      if (mySeq !== this._playSeq || this.muted) return;
      let audio = this.audioCache[url];
      if (!audio) {
        audio = new Audio(url);
        audio.preload = 'auto';
        this.audioCache[url] = audio;
      }
      audio.currentTime = 0;
      audio.playbackRate = rate;
      audio.preservesPitch = true;
      audio.onended = () => {
        if (mySeq === this._playSeq && onEnded) onEnded();
      };
      this.currentAudio = audio;
      const p = audio.play();
      if (p && p.catch) {
        p.catch(() => {
          if (fallbackText) this._speakTTS(fallbackText, { rate });
        });
      }
    } catch (_) {
      if (fallbackText) this._speakTTS(fallbackText, { rate });
    }
  }

  _speakTTS(text, opts = {}) {
    if (this.muted || !('speechSynthesis' in window) || !text) return;
    try {
      const synth = window.speechSynthesis;
      if (opts.interrupt !== false) synth.cancel();
      if (synth.paused) synth.resume();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'en-US';
      u.rate = opts.rate ?? (this.slowMode ? 0.65 : 0.88);
      u.pitch = opts.pitch ?? 1.05;
      u.volume = opts.volume ?? 1.0;
      if (this.enVoice) u.voice = this.enVoice;
      synth.speak(u);
    } catch (_) {}
  }

  speak(text, opts = {}) {
    if (this.muted || !text) return;
    const clean = text.trim().toLowerCase().replace(/[^a-z ]/g, '').replace(/\s+/g, '_');
    const rate = opts.rate ?? (this.slowMode ? 0.72 : 1.0);
    if (clean) {
      this._playRealMp3(`../assets/audio/words/${clean}.mp3`, rate, null, text);
    } else {
      this._speakTTS(text, opts);
    }
  }

  speakLetter(ch) {
    if (this.muted || !ch) return;
    const clean = ch.trim().toLowerCase();
    if (/^[a-z]$/.test(clean)) {
      this._playRealMp3(`../assets/audio/letters/${clean}.mp3`, 1.08, null, clean);
    }
  }

  speakChinese(text) {
    if (this.muted || !('speechSynthesis' in window) || !text) return;
    try {
      const synth = window.speechSynthesis;
      synth.cancel();
      if (synth.paused) synth.resume();
      const voices = synth.getVoices() || [];
      const zhVoice =
        voices.find((v) => /zh-CN/i.test(v.lang) && /Tingting|Mei-Jia|Google|Natural|Xiaoxiao/i.test(v.name)) ||
        voices.find((v) => /zh-CN/i.test(v.lang)) ||
        voices.find((v) => /zh/i.test(v.lang)) ||
        null;
      // Read all Chinese meanings cleanly with a natural pause between multiple meanings
      const fullMeaning = text.replace(/[；;]/g, '，').trim();
      const u = new SpeechSynthesisUtterance(fullMeaning);
      u.lang = 'zh-CN';
      u.rate = 0.94;
      u.pitch = 1.05;
      u.volume = 1.0;
      if (zhVoice) u.voice = zhVoice;
      synth.speak(u);
    } catch (_) {}
  }

  speakBilingualTeach(word, cnMeaning) {
    if (this.muted || !word) return;
    const clean = word.trim().toLowerCase().replace(/[^a-z ]/g, '').replace(/\s+/g, '_');
    const rate = this.slowMode ? 0.78 : 1.0;
    this._playRealMp3(
      `../assets/audio/words/${clean}.mp3`,
      rate,
      () => {
        setTimeout(() => {
          this._playRealMp3(`../assets/audio/cn/${clean}.mp3`, 1.0, null, null);
        }, 180);
      },
      word
    );
  }

  speakWordWithPraise(word) {
    if (this.muted || !word) return;
    const clean = word.trim().toLowerCase().replace(/[^a-z ]/g, '').replace(/\s+/g, '_');
    const praises = ['awesome', 'great_job', 'super', 'bingo', 'well_done'];
    const pKey = praises[Math.floor(Math.random() * praises.length)];
    const rate = this.slowMode ? 0.76 : 1.0;
    this._playRealMp3(
      `../assets/audio/words/${clean}.mp3`,
      rate,
      () => {
        setTimeout(() => {
          this._playRealMp3(`../assets/audio/praise/${pKey}.mp3`, 1.02);
        }, 120);
      },
      word
    );
  }

  // Playful light PVZ-inspired marimba melody loop
  startBGM() {
    if (this.bgmTimer) return;
    const melody = [
      392, 0, 440, 494, 523, 0, 494, 440,
      392, 0, 330, 392, 440, 0, 0, 0,
      523, 0, 587, 659, 587, 0, 523, 494,
      440, 0, 392, 330, 392, 0, 0, 0,
    ];
    const bass = [
      196, 0, 0, 0, 261, 0, 0, 0,
      196, 0, 0, 0, 220, 0, 0, 0,
      261, 0, 0, 0, 293, 0, 0, 0,
      220, 0, 0, 0, 196, 0, 0, 0,
    ];
    const tick = () => {
      if (!this.muted && this.bgmEnabled && this.ctx && this.ctx.state === 'running') {
        const idx = this.bgmStep % melody.length;
        const mult = this.feverMode ? 1.12 : 1.0;
        if (melody[idx]) {
          this._tone(melody[idx] * mult, melody[idx] * mult, 0.14, 'triangle', 0.035);
        }
        if (bass[idx]) {
          this._tone(bass[idx] * mult, bass[idx] * mult, 0.18, 'sine', 0.03);
        }
        this.bgmStep++;
      }
      this.bgmTimer = setTimeout(tick, this.feverMode ? 185 : 240);
    };
    this.bgmTimer = setTimeout(tick, 300);
  }

  stopBGM() {
    clearTimeout(this.bgmTimer);
    this.bgmTimer = null;
  }

  _tone(freq, endFreq, dur, type = 'sine', gain = 0.14, delay = 0) {
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t + dur);
    }
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  playPlant() {
    this._tone(240, 420, 0.12, 'triangle', 0.16);
    this._tone(420, 560, 0.1, 'sine', 0.12, 0.06);
  }

  playShoot() {
    this._tone(520, 260, 0.09, 'triangle', 0.075);
  }

  playHit() {
    this._tone(180, 90, 0.08, 'square', 0.055);
  }

  playSun() {
    this._tone(660, 880, 0.12, 'sine', 0.14);
    this._tone(880, 1174, 0.16, 'sine', 0.14, 0.07);
  }

  playCorrect() {
    this._tone(523.25, 523.25, 0.12, 'triangle', 0.16, 0);
    this._tone(659.25, 659.25, 0.12, 'triangle', 0.16, 0.07);
    this._tone(783.99, 1046.5, 0.22, 'sine', 0.18, 0.14);
  }

  playWrong() {
    this._tone(260, 180, 0.18, 'sawtooth', 0.1);
  }

  playGarlic() {
    this._tone(420, 160, 0.22, 'triangle', 0.15);
    this._tone(190, 310, 0.14, 'sine', 0.12, 0.12);
  }

  playTreasure() {
    [523, 659, 784, 1046, 1318, 1568].forEach((f, i) => {
      this._tone(f, f * 1.05, 0.16, 'sine', 0.15, i * 0.05);
    });
  }

  playExplosion() {
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const bufSize = ctx.sampleRate * 0.45;
    const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / bufSize, 2);
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(520, ctx.currentTime);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.28, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.45);
    noise.connect(filter);
    filter.connect(g);
    g.connect(ctx.destination);
    noise.start();
  }

  playFever() {
    [523, 659, 784, 1046, 1318].forEach((f, i) => {
      this._tone(f, f * 1.03, 0.16, 'triangle', 0.16, i * 0.06);
    });
  }

  playStar(index) {
    const notes = [587.33, 739.99, 1046.5];
    const f = notes[Math.min(2, index)];
    this._tone(f, f * 1.12, 0.28, 'triangle', 0.2);
  }

  playWin() {
    [523, 659, 784, 1046, 1318].forEach((f, i) => {
      this._tone(f, f, 0.24, 'triangle', 0.18, i * 0.1);
    });
  }

  playLose() {
    [392, 349, 311, 261].forEach((f, i) => {
      this._tone(f, f * 0.94, 0.28, 'sawtooth', 0.11, i * 0.16);
    });
  }
}

window.SoundFX = new SoundEngine();
