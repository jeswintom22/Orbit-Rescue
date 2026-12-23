'use strict';

let AC = null, master = null, droneOn = false;
function initAudio() {
  try {
    if (!AC) {
      AC = new (window.AudioContext || window.webkitAudioContext)();
      master = AC.createGain(); master.gain.value = muted ? 0 : 0.5;
      master.connect(AC.destination);
    }
    if (AC.state === 'suspended') AC.resume();
    if (!droneOn) { droneOn = true; startDrone(); }
  } catch (e) { /* audio optional */ }
}
function startDrone() {
  try {
    const g = AC.createGain(); g.gain.value = 0.045;
    const f = AC.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 200;
    for (const [type, fq] of [['sawtooth', 55], ['triangle', 55.7]]) {
      const o = AC.createOscillator(); o.type = type; o.frequency.value = fq;
      o.connect(f); o.start();
    }
    f.connect(g); g.connect(master);
  } catch (e) {}
}
function tone(freq, dur, vol, type, when) {
  try {
    const t = AC.currentTime + (when || 0);
    const o = AC.createOscillator(), g = AC.createGain();
    o.type = type || 'sine'; o.frequency.value = freq;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(master);
    o.start(t); o.stop(t + dur);
  } catch (e) {}
}
function noiseBurst(dur, vol, f0, f1) {
  try {
    const n = AC.createBufferSource();
    const buf = AC.createBuffer(1, AC.sampleRate * dur, AC.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;
    n.buffer = buf;
    const bp = AC.createBiquadFilter(); bp.type = 'bandpass';
    bp.frequency.setValueAtTime(f0, AC.currentTime);
    bp.frequency.exponentialRampToValueAtTime(Math.max(40, f1), AC.currentTime + dur);
    const g = AC.createGain();
    g.gain.setValueAtTime(vol, AC.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, AC.currentTime + dur);
    n.connect(bp); bp.connect(g); g.connect(master);
    n.start();
  } catch (e) {}
}
const sfxWhoosh = k => { if (AC) noiseBurst(0.35, 0.12 + 0.25 * k, 400, 1800); };
const sfxBoom = () => {
  if (!AC) return;
  noiseBurst(0.5, 0.35, 300, 60);
  try {
    const o = AC.createOscillator(), g = AC.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(120, AC.currentTime);
    o.frequency.exponentialRampToValueAtTime(30, AC.currentTime + 0.45);
    g.gain.setValueAtTime(0.3, AC.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, AC.currentTime + 0.5);
    o.connect(g); g.connect(master); o.start(); o.stop(AC.currentTime + 0.5);
  } catch (e) {}
};
const sfxClank = spd => { if (AC) { noiseBurst(0.12, Math.min(0.3, 0.08 + spd / 600), 2400, 500); tone(rand(260, 340), 0.09, 0.06, 'square'); } };
const sfxDeflect = () => { if (AC) { tone(660, 0.08, 0.07, 'square'); tone(990, 0.14, 0.07, 'square', 0.08); } };
const sfxUi = () => { if (AC) tone(880, 0.05, 0.05, 'square'); };
const sfxChime = () => { if (AC) { tone(880, 0.12, 0.08); tone(1320, 0.18, 0.07, 'sine', 0.08); } };
const sfxWin = () => { if (AC) [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.25, 0.1, 'square', i * 0.12)); };
const sfxLose = () => { if (AC) { tone(220, 0.5, 0.12, 'square'); tone(174, 0.7, 0.12, 'square', 0.3); } };
