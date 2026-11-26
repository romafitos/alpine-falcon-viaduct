// procedural-audio.js — every sound is synthesised with WebAudio, no files.
// Engine: two detuned sawtooth oscillators through a low-pass whose pitch and brightness
// follow RPM, with a pulsing amplitude for the radial's beat. Wind: filtered noise that
// rises with airspeed. One-shots: a bright two-note chime for a gate, a thump and tyre
// chirp on touchdown, a crunch for a crash, and a stall-warning horn.

export function createAudio() {
  let ctx = null, engine = null, wind = null, master = null, horn = null;

  function start() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = 0.5; master.connect(ctx.destination);
    // engine
    const filt = ctx.createBiquadFilter(); filt.type = 'lowpass'; filt.frequency.value = 600;
    const gain = ctx.createGain(); gain.gain.value = 0.0;
    const o1 = ctx.createOscillator(), o2 = ctx.createOscillator();
    o1.type = 'sawtooth'; o2.type = 'sawtooth'; o2.detune.value = 18;
    const beat = ctx.createOscillator(), beatGain = ctx.createGain();
    beat.frequency.value = 22; beatGain.gain.value = 0.05;
    beat.connect(beatGain).connect(gain.gain);
    o1.connect(filt); o2.connect(filt); filt.connect(gain).connect(master);
    o1.start(); o2.start(); beat.start();
    engine = { o1, o2, filt, gain, beat };
    // wind noise
    const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let seed = 1;
    for (let i = 0; i < d.length; i++) { seed = (seed * 16807) % 2147483647; d[i] = seed / 1073741823.5 - 1; }
    const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
    const wf = ctx.createBiquadFilter(); wf.type = 'bandpass'; wf.frequency.value = 500; wf.Q.value = 0.6;
    const wg = ctx.createGain(); wg.gain.value = 0;
    src.connect(wf).connect(wg).connect(master); src.start();
    wind = { wf, wg };
    // stall horn
    const ho = ctx.createOscillator(); ho.type = 'square'; ho.frequency.value = 420;
    const hg = ctx.createGain(); hg.gain.value = 0;
    ho.connect(hg).connect(master); ho.start();
    horn = hg;
  }

  /** Follows the flight state every frame. */
  function update(throttle, airspeed, stalled, engineRunning) {
    if (!ctx) return;
    const now = ctx.currentTime;
    const rpm = engineRunning ? 0.3 + throttle * 0.7 : 0;
    engine.o1.frequency.setTargetAtTime(38 + rpm * 70, now, 0.15);
    engine.o2.frequency.setTargetAtTime(76 + rpm * 140, now, 0.15);
    engine.beat.frequency.setTargetAtTime(10 + rpm * 26, now, 0.2);
    engine.filt.frequency.setTargetAtTime(300 + rpm * 1500, now, 0.2);
    engine.gain.gain.setTargetAtTime(engineRunning ? 0.08 + rpm * 0.12 : 0, now, 0.2);
    wind.wg.gain.setTargetAtTime(Math.min(0.25, airspeed / 300), now, 0.3);
    wind.wf.frequency.setTargetAtTime(300 + airspeed * 18, now, 0.3);
    horn.gain.setTargetAtTime(stalled ? 0.04 : 0, now, 0.05);
  }

  function blip(freq, dur, type = 'sine', vol = 0.25, delay = 0) {
    if (!ctx) return;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(master); o.start(t); o.stop(t + dur + 0.05);
  }

  return {
    start, update,
    gateChime: () => { blip(880, 0.25, 'triangle', 0.3); blip(1320, 0.4, 'triangle', 0.3, 0.12); },
    touchdown: (hard) => { blip(hard ? 70 : 110, 0.3, 'sine', hard ? 0.6 : 0.35); blip(1800, 0.08, 'sawtooth', 0.05); },
    crash: () => { blip(55, 1.2, 'sawtooth', 0.6); blip(90, 0.8, 'square', 0.3, 0.1); },
    toggle: () => blip(1200, 0.05, 'square', 0.08),
  };
}
