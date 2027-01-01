/* ============================================================
   Soft fairy background music.
   Generated live in the browser with the Web Audio API, so there is no
   audio file to download and nothing to license. It is a slow chord
   progression under soft pads, with gentle bell notes and a light,
   wandering melody in D major pentatonic, all washed in a soft reverb.
   Starts with the "Enter the Garden" press (browsers only allow sound
   after a click), keeps playing across the garden and letter screens,
   and pauses while the tab is hidden.
   ============================================================ */
(() => {
  'use strict';

  const PREF_KEY = 'garden-music';
  const enterBtn = document.getElementById('enter');
  const toggleBtn = document.getElementById('music-toggle');

  let enabled = readPref();
  let ctx = null;
  let bus = null;          // master volume for everything the music plays
  let running = false;
  let timers = [];
  let melodyIndex = 4;

  // Slow progression in D: Dadd9 → Bm7 → G6 → A sus4 (soft, open voicings, in Hz)
  const CHORDS = [
    [293.66, 440.00, 554.37, 659.25],
    [246.94, 369.99, 493.88, 587.33],
    [196.00, 293.66, 392.00, 493.88],
    [220.00, 329.63, 440.00, 554.37],
  ];
  // D major pentatonic, from D5 up to F#6: bright, but still gentle
  const BELLS = [587.33, 659.25, 739.99, 880.00, 987.77, 1174.66, 1318.51, 1479.98];
  const SPARKLES = [1760.00, 1480.00, 2093.00];

  function readPref() {
    try { return localStorage.getItem(PREF_KEY) !== 'off'; } catch (_) { return true; }
  }
  function savePref(on) {
    try { localStorage.setItem(PREF_KEY, on ? 'on' : 'off'); } catch (_) { /* private mode: ignore */ }
  }

  // A soft, fading noise tail makes a simple convolution reverb.
  function makeImpulse(seconds, decay) {
    const rate = ctx.sampleRate;
    const length = Math.floor(rate * seconds);
    const buffer = ctx.createBuffer(2, length, rate);
    for (let c = 0; c < 2; c++) {
      const data = buffer.getChannelData(c);
      for (let i = 0; i < length; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, decay);
      }
    }
    return buffer;
  }

  function buildGraph() {
    bus = ctx.createGain();
    bus.gain.value = 0;

    const tone = ctx.createBiquadFilter();   // rounds off any harshness
    tone.type = 'lowpass';
    tone.frequency.value = 3800;
    tone.Q.value = 0.4;

    const dry = ctx.createGain();
    dry.gain.value = 0.85;
    const reverb = ctx.createConvolver();
    reverb.buffer = makeImpulse(5.5, 2.6);
    const wet = ctx.createGain();
    wet.gain.value = 0.6;

    bus.connect(tone);
    tone.connect(dry);
    dry.connect(ctx.destination);
    tone.connect(reverb);
    reverb.connect(wet);
    wet.connect(ctx.destination);
  }

  // A soft pad: each note is two slightly detuned sines that swell in and fade out.
  function playChord(freqs) {
    const t = ctx.currentTime + 0.05;
    const length = 8.5;
    freqs.forEach((freq) => {
      [-5, 5].forEach((detune) => {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = freq;
        osc.detune.value = detune;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(0.045, t + 2.6);
        g.gain.linearRampToValueAtTime(0.0, t + length);
        osc.connect(g);
        g.connect(bus);
        osc.start(t);
        osc.stop(t + length + 0.1);
      });
    });
  }

  // A bell: a clear tone with a quick shimmer overtone and a long, soft decay.
  function bell(freq, when, volume) {
    const body = ctx.createOscillator();
    body.type = 'sine';
    body.frequency.value = freq;
    const shimmer = ctx.createOscillator();
    shimmer.type = 'sine';
    shimmer.frequency.value = freq * 2.01;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0, when);
    g.gain.linearRampToValueAtTime(volume, when + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, when + 2.8);
    const g2 = ctx.createGain();
    g2.gain.setValueAtTime(0, when);
    g2.gain.linearRampToValueAtTime(volume * 0.22, when + 0.01);
    g2.gain.exponentialRampToValueAtTime(0.0001, when + 0.9);

    body.connect(g);
    shimmer.connect(g2);
    g.connect(bus);
    g2.connect(bus);
    body.start(when);
    shimmer.start(when);
    body.stop(when + 3);
    shimmer.stop(when + 1);
  }

  // Sparse, wandering melody: small steps up and down, with rests.
  function maybeBell() {
    if (Math.random() < 0.42) {
      const step = Math.floor(Math.random() * 5) - 2;   // -2 … +2 scale steps
      melodyIndex = Math.min(BELLS.length - 1, Math.max(0, melodyIndex + step));
      bell(BELLS[melodyIndex], ctx.currentTime + 0.03, 0.055);
    }
  }

  function maybeSparkle() {
    if (Math.random() < 0.5) {
      const freq = SPARKLES[Math.floor(Math.random() * SPARKLES.length)];
      bell(freq, ctx.currentTime + 0.05, 0.02);
    }
  }

  function start() {
    if (running) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;                       // very old browser: stay silent
    if (!ctx) {
      ctx = new AudioCtx();
      buildGraph();
    }
    if (ctx.state === 'suspended') ctx.resume();

    running = true;
    const now = ctx.currentTime;
    bus.gain.cancelScheduledValues(now);
    bus.gain.setValueAtTime(bus.gain.value, now);
    bus.gain.linearRampToValueAtTime(0.2, now + 4);   // fade in gently

    let chord = 0;
    playChord(CHORDS[chord]);
    timers.push(setInterval(() => {
      chord = (chord + 1) % CHORDS.length;
      playChord(CHORDS[chord]);
    }, 8000));
    timers.push(setInterval(maybeBell, 460));
    timers.push(setInterval(maybeSparkle, 2400));
  }

  function stop() {
    if (!running) return;
    running = false;
    timers.forEach(clearInterval);
    timers = [];
    if (!ctx) return;
    const now = ctx.currentTime;
    bus.gain.cancelScheduledValues(now);
    bus.gain.setValueAtTime(bus.gain.value, now);
    bus.gain.linearRampToValueAtTime(0, now + 1.2);
    setTimeout(() => {
      if (!running && ctx.state === 'running') ctx.suspend();
    }, 1400);
  }

  function render() {
    toggleBtn.textContent = enabled ? '♪ Music on' : '♪ Music off';
    toggleBtn.setAttribute('aria-pressed', String(enabled));
  }

  // Start with the first press of "Enter the Garden" (the browser needs a click before it allows sound).
  enterBtn.addEventListener('click', () => {
    document.body.classList.add('music-ready');
    render();
    if (enabled) start();
  });

  toggleBtn.addEventListener('click', () => {
    enabled = !enabled;
    savePref(enabled);
    render();
    if (enabled) start(); else stop();
  });

  // Pause while the tab is hidden, so it doesn't play in the background.
  document.addEventListener('visibilitychange', () => {
    if (!ctx) return;
    if (document.hidden) ctx.suspend();
    else if (running) ctx.resume();
  });

  render();
})();
