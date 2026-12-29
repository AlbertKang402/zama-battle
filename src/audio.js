// 절차적 사운드 (WebAudio 합성, 외부 파일 없음)
let ctx = null, master = null, sfxBus = null, jingleBus = null, musicBus = null, ambBus = null, noiseBuf = null;
let muted = false;
const last = {};

export const audioBlocked = () => !ctx || ctx.state === 'suspended';
export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  ctx = new (window.AudioContext || window.webkitAudioContext)();
  master = ctx.createGain(); master.gain.value = muted ? 0 : 0.8;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14; comp.ratio.value = 5;
  master.connect(comp); comp.connect(ctx.destination);
  sfxBus = ctx.createGain(); sfxBus.gain.value = 0.9; sfxBus.connect(master);
  musicBus = ctx.createGain(); musicBus.gain.value = 0.0; musicBus.connect(master);
  jingleBus = ctx.createGain(); jingleBus.gain.value = 0.9; jingleBus.connect(master);
  ambBus = ctx.createGain(); ambBus.gain.value = 0.0; ambBus.connect(master);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  // 전장 함성 (필터된 노이즈 루프)
  const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
  const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 520; f.Q.value = 0.7;
  const f2 = ctx.createBiquadFilter(); f2.type = 'lowpass'; f2.frequency.value = 1400;
  s.connect(f); f.connect(f2); f2.connect(ambBus); s.start();
}
export function setMuted(m) { muted = m; if (master) master.gain.setTargetAtTime(m ? 0 : 0.8, ctx.currentTime, 0.05); }
export function isMuted() { return muted; }

function tone({ type = 'square', f = 440, f2 = null, t = 0.12, v = 0.2, a = 0.004, delay = 0, bus, filter = null, fq = 1200, vib = 0, vibF = 6 }) {
  const now = ctx.currentTime + delay;
  const o = ctx.createOscillator(); o.type = type;
  o.frequency.setValueAtTime(f, now);
  if (f2) o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), now + t);
  if (vib) { const l = ctx.createOscillator(); l.frequency.value = vibF; const lg = ctx.createGain(); lg.gain.value = vib; l.connect(lg); lg.connect(o.frequency); l.start(now); l.stop(now + t + 0.05); }
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, now);
  g.gain.exponentialRampToValueAtTime(v, now + a);
  g.gain.exponentialRampToValueAtTime(0.0001, now + t);
  let node = o;
  if (filter) { const fl = ctx.createBiquadFilter(); fl.type = filter; fl.frequency.value = fq; o.connect(fl); node = fl; }
  node.connect(g); g.connect(bus || sfxBus);
  o.start(now); o.stop(now + t + 0.05);
}
function noise({ t = 0.2, v = 0.3, f = 1000, f2 = null, type = 'lowpass', delay = 0, Q = 1, a = 0.004, bus }) {
  const now = ctx.currentTime + delay;
  const s = ctx.createBufferSource(); s.buffer = noiseBuf;
  s.playbackRate.value = 0.7 + Math.random() * 0.6;
  const fl = ctx.createBiquadFilter(); fl.type = type; fl.Q.value = Q;
  fl.frequency.setValueAtTime(f, now);
  if (f2) fl.frequency.exponentialRampToValueAtTime(f2, now + t);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, now);
  g.gain.exponentialRampToValueAtTime(v, now + a);
  g.gain.exponentialRampToValueAtTime(0.0001, now + t);
  s.connect(fl); fl.connect(g); g.connect(bus || sfxBus);
  s.start(now, Math.random() * 1.2); s.stop(now + t + 0.05);
}
function ok(name, gap = 0.03) {
  if (!ctx || muted) return false;
  const n = ctx.currentTime;
  if (last[name] && n - last[name] < gap) return false;
  last[name] = n; return true;
}

export const sfx = {
  ui() { if (!ok('ui')) return; tone({ type: 'triangle', f: 660, f2: 990, t: 0.08, v: 0.1, bus: jingleBus }); },
  select() { if (!ok('sel')) return; tone({ type: 'triangle', f: 392, t: 0.12, v: 0.14, bus: jingleBus }); tone({ type: 'triangle', f: 587, t: 0.2, v: 0.14, delay: 0.09, bus: jingleBus }); noise({ t: 0.25, v: 0.12, f: 300, type: 'lowpass', delay: 0.02, bus: jingleBus }); tone({ type: 'sine', f: 90, f2: 45, t: 0.3, v: 0.4, bus: jingleBus }); },
  swing(p = 1) { if (!ok('sw', 0.05)) return; noise({ t: 0.2, v: 0.25 * p, f: 600, f2: 3600, type: 'bandpass', Q: 2.2 }); },
  heavySwing() { if (!ok('hsw', 0.08)) return; noise({ t: 0.36, v: 0.32, f: 250, f2: 2000, type: 'bandpass', Q: 1.4 }); },
  // 뻥! 둔탁한 타격 + 저음
  hit(big = false) {
    if (!ok('hit', 0.022)) return;
    tone({ type: 'sine', f: big ? 170 : 220, f2: 45, t: big ? 0.3 : 0.17, v: big ? 0.65 : 0.45 });
    noise({ t: 0.13, v: 0.55, f: 2400, f2: 450, type: 'lowpass' });
    tone({ type: 'square', f: 120 + Math.random() * 40, f2: 50, t: 0.09, v: 0.12, filter: 'lowpass', fq: 600 });
    if (big) { noise({ t: 0.4, v: 0.38, f: 650, type: 'lowpass' }); tone({ type: 'triangle', f: 1300 + Math.random() * 400, f2: 900, t: 0.12, v: 0.09 }); }
  },
  clang() { if (!ok('cl', 0.05)) return; [2100, 2950, 3800].forEach((f, i) => tone({ type: 'triangle', f: f + Math.random() * 120, f2: f * 0.97, t: 0.3 - i * 0.06, v: 0.09 })); noise({ t: 0.07, v: 0.28, f: 5000, type: 'highpass' }); },
  allyHit() { if (!ok('ah', 0.09)) return; tone({ type: 'sine', f: 260, f2: 90, t: 0.1, v: 0.1 }); noise({ t: 0.06, v: 0.08, f: 1500 }); },
  launch() { if (!ok('ln', 0.06)) return; noise({ t: 0.45, v: 0.16, f: 400, f2: 2600, type: 'bandpass', Q: 1.3 }); },
  land(v = 1) { if (!ok('ld', 0.06)) return; noise({ t: 0.2, v: 0.22 * v, f: 420, type: 'lowpass' }); tone({ type: 'sine', f: 100, f2: 40, t: 0.15, v: 0.22 * v }); },
  yell() { if (!ok('yl', 0.12)) return; const b = 240 + Math.random() * 200; tone({ type: 'sawtooth', f: b, f2: b * 0.55, t: 0.28, v: 0.045, filter: 'lowpass', fq: 1300, vib: 18, vibF: 11 }); },
  hurt() { if (!ok('hr', 0.12)) return; tone({ type: 'square', f: 280, f2: 90, t: 0.22, v: 0.15, filter: 'lowpass', fq: 1600 }); noise({ t: 0.18, v: 0.3, f: 900 }); },
  bow() { if (!ok('bw', 0.04)) return; tone({ type: 'triangle', f: 190, f2: 85, t: 0.14, v: 0.16 }); noise({ t: 0.16, v: 0.12, f: 1800, f2: 4200, type: 'bandpass', Q: 3 }); },
  fireBow() { if (!ok('fb', 0.05)) return; this.bow(); noise({ t: 0.5, v: 0.14, f: 900, f2: 300, type: 'lowpass' }); },
  arrowHit() { if (!ok('arh', 0.035)) return; tone({ type: 'square', f: 420, f2: 160, t: 0.06, v: 0.09 }); noise({ t: 0.05, v: 0.13, f: 1800 }); },
  thunk() { if (!ok('thk', 0.05)) return; tone({ type: 'sine', f: 300, f2: 120, t: 0.07, v: 0.1 }); noise({ t: 0.04, v: 0.08, f: 900 }); },
  boom() { if (!ok('boom', 0.06)) return; tone({ type: 'sine', f: 120, f2: 30, t: 0.5, v: 0.6 }); noise({ t: 0.6, v: 0.45, f: 1200, f2: 120, type: 'lowpass' }); noise({ t: 0.15, v: 0.3, f: 3000, type: 'highpass' }); },
  javelin() { if (!ok('jv', 0.06)) return; noise({ t: 0.25, v: 0.1, f: 1200, f2: 2600, type: 'bandpass', Q: 4 }); },
  // 코끼리 울음
  trumpet(big = 1) {
    if (!ok('tr', 0.5)) return;
    const b = 330 + Math.random() * 60;
    tone({ type: 'sawtooth', f: b, f2: b * 1.65, t: 0.35, v: 0.16 * big, filter: 'bandpass', fq: 1400, vib: 25, vibF: 18 });
    tone({ type: 'sawtooth', f: b * 1.6, f2: b * 1.25, t: 0.9 * big, v: 0.2 * big, delay: 0.3, filter: 'bandpass', fq: 1600, vib: 40, vibF: 22 });
    tone({ type: 'square', f: b * 0.8, f2: b * 0.7, t: 0.8 * big, v: 0.06 * big, delay: 0.3, filter: 'lowpass', fq: 900, vib: 30, vibF: 22 });
    noise({ t: 1.0, v: 0.1 * big, f: 1800, type: 'bandpass', Q: 3, delay: 0.25 });
  },
  // 말 울음
  neigh() {
    if (!ok('ne', 0.6)) return;
    tone({ type: 'sawtooth', f: 900, f2: 520, t: 0.7, v: 0.12, filter: 'bandpass', fq: 1500, vib: 90, vibF: 28 });
    tone({ type: 'sawtooth', f: 450, f2: 300, t: 0.4, v: 0.06, delay: 0.55, filter: 'lowpass', fq: 1100, vib: 40, vibF: 20 });
  },
  stomp() { if (!ok('st', 0.12)) return; tone({ type: 'sine', f: 70, f2: 32, t: 0.22, v: 0.35 }); noise({ t: 0.15, v: 0.12, f: 300 }); },
  hoof() { if (!ok('hf', 0.07)) return; tone({ type: 'sine', f: 160, f2: 70, t: 0.05, v: 0.12 }); noise({ t: 0.04, v: 0.06, f: 1800, type: 'bandpass', Q: 2 }); },
  switchW() { if (!ok('sw2', 0.1)) return; noise({ t: 0.1, v: 0.12, f: 3000, type: 'highpass' }); tone({ type: 'triangle', f: 880, f2: 1320, t: 0.08, v: 0.08, delay: 0.05 }); tone({ type: 'sine', f: 200, f2: 120, t: 0.1, v: 0.15 }); },
  aim() { if (!ok('aim', 0.1)) return; noise({ t: 0.35, v: 0.06, f: 600, f2: 2200, type: 'bandpass', Q: 5 }); },
  empty() { if (!ok('emp', 0.2)) return; tone({ type: 'square', f: 200, f2: 150, t: 0.1, v: 0.08 }); },
  // 군령 나팔 (코르누)
  horn(kind = 0) {
    if (!ok('horn', 0.3)) return;
    const seq = kind === 0 ? [[196, 0, 0.25], [262, 0.22, 0.25], [392, 0.44, 0.6]] : kind === 1 ? [[262, 0, 0.5], [196, 0.45, 0.7]] : [[262, 0, 0.18], [262, 0.2, 0.18], [330, 0.4, 0.5]];
    seq.forEach(([f, d, t]) => { tone({ type: 'sawtooth', f, t, v: 0.13, delay: d, filter: 'lowpass', fq: 1500, a: 0.03, vib: 3, vibF: 5 }); tone({ type: 'square', f: f * 2, t, v: 0.03, delay: d, filter: 'lowpass', fq: 1800, a: 0.03 }); });
  },
  combo(n) { if (!ok('cmb', 0.08)) return; const f = 440 * Math.pow(2, Math.min(n, 24) / 24); tone({ type: 'triangle', f, t: 0.09, v: 0.07 }); },
  ready() { if (!ok('rdy', 0.5)) return; [523, 659, 784, 1047].forEach((f, i) => tone({ type: 'triangle', f, t: 0.18, v: 0.1, delay: i * 0.06 })); },
  quake() { if (!ok('qk', 0.4)) return; tone({ type: 'sine', f: 60, f2: 22, t: 1.4, v: 0.8 }); noise({ t: 1.4, v: 0.55, f: 500, f2: 60, type: 'lowpass' }); for (let i = 0; i < 8; i++) noise({ t: 0.25, v: 0.25, f: 300 + Math.random() * 700, type: 'lowpass', delay: 0.1 + Math.random() * 0.6 }); },
  generalDown() { if (!ok('gd', 1)) return; [392, 494, 587, 784].forEach((f, i) => tone({ type: 'sawtooth', f, t: 0.5, v: 0.08, delay: i * 0.12, filter: 'lowpass', fq: 2200 })); this.boom(); },
  victory() { [262, 330, 392, 523, 659, 784].forEach((f, i) => { tone({ type: 'sawtooth', f, t: i === 5 ? 1.4 : 0.32, v: 0.12, delay: i * 0.16, filter: 'lowpass', fq: 2400, a: 0.02, bus: jingleBus }); tone({ type: 'triangle', f: f / 2, t: 0.4, v: 0.1, delay: i * 0.16, bus: jingleBus }); }); },
  defeat() { [392, 349, 311, 262].forEach((f, i) => tone({ type: 'sawtooth', f, t: i === 3 ? 1.6 : 0.5, v: 0.12, delay: i * 0.4, filter: 'lowpass', fq: 1100, a: 0.05, vib: 4, bus: jingleBus })); },
};

// ---------- 음악: 북 + 드론 (카르타고/로마 행진) ----------
let musicOn = false, nextT = 0, step = 0, timer = null, intensity = 0.3;
const BPM = 100;
export function setIntensity(v) {
  intensity = v;
  if (ambBus) ambBus.gain.setTargetAtTime(0.02 + v * 0.07, ctx.currentTime, 0.5);
}
export function startMusic() {
  if (!ctx || musicOn) return;
  musicOn = true; nextT = ctx.currentTime + 0.1; step = 0;
  musicBus.gain.setTargetAtTime(0.32, ctx.currentTime, 1.0);
  timer = setInterval(schedule, 60);
}
// 전투 효과음/환경음 켜기·끄기 (전투 종료 후 소리 정리)
export function setBattleSound(on) {
  if (!ctx) return;
  sfxBus.gain.cancelScheduledValues(ctx.currentTime);
  sfxBus.gain.setTargetAtTime(on ? 0.9 : 0.0, ctx.currentTime, on ? 0.02 : 0.25);
  if (!on) { ambBus.gain.cancelScheduledValues(ctx.currentTime); ambBus.gain.setTargetAtTime(0.0, ctx.currentTime, 0.4); }
}
export function stopMusic() {
  if (!ctx || !musicOn) return;
  musicOn = false; clearInterval(timer);
  musicBus.gain.setTargetAtTime(0.0, ctx.currentTime, 0.4);
}
function drum(t, f, v, len = 0.3) {
  const o = ctx.createOscillator(); o.type = 'sine';
  o.frequency.setValueAtTime(f * 2.2, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.05);
  const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  o.connect(g); g.connect(musicBus); o.start(t); o.stop(t + len + 0.05);
  const s = ctx.createBufferSource(); s.buffer = noiseBuf; const fl = ctx.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = 900;
  const g2 = ctx.createGain(); g2.gain.setValueAtTime(v * 0.25, t); g2.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);
  s.connect(fl); fl.connect(g2); g2.connect(musicBus); s.start(t, Math.random()); s.stop(t + 0.1);
}
// D 프리지안 (D Eb F G A Bb C)
const SCALE = [146.8, 155.6, 174.6, 196, 220, 233.1, 261.6, 293.7];
const MEL = [0, -1, 1, 2, 3, -1, 2, 1, 0, -1, 4, 3, 2, 1, 0, -1];
function pad(t, f, len) {
  [1, 1.5, 2].forEach((m, i) => {
    const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f * m * (i === 1 ? 1.002 : 1);
    const fl = ctx.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = 500 + intensity * 500;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.03, t + 0.6); g.gain.linearRampToValueAtTime(0.0001, t + len);
    o.connect(fl); fl.connect(g); g.connect(musicBus); o.start(t); o.stop(t + len + 0.1);
  });
}
function schedule() {
  const spb = 60 / BPM / 2; // 8분음표
  while (nextT < ctx.currentTime + 0.25) {
    const s = step % 16, bar = Math.floor(step / 16);
    // 북 패턴
    if (s === 0 || s === 6 || s === 10) drum(nextT, 52, 0.55, 0.45);
    if (s === 4 || s === 12) drum(nextT, 80, 0.35, 0.25);
    if (intensity > 0.45 && (s % 2 === 1)) drum(nextT, 140, 0.08 + intensity * 0.06, 0.08);
    if (intensity > 0.7 && (s === 14 || s === 15)) drum(nextT, 110, 0.25, 0.15);
    if (s === 0) pad(nextT, bar % 4 === 3 ? SCALE[1] / 2 : SCALE[0] / 2, spb * 16);
    // 뿔피리 선율
    if (intensity > 0.35 && s % 2 === 0 && bar % 2 === 1) {
      const n = MEL[(s / 2 + bar * 3) % 16];
      if (n >= 0) {
        const f = SCALE[n] * 2;
        const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f;
        const fl = ctx.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = 1300;
        const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, nextT); g.gain.linearRampToValueAtTime(0.045, nextT + 0.04); g.gain.exponentialRampToValueAtTime(0.0001, nextT + spb * 1.9);
        o.connect(fl); fl.connect(g); g.connect(musicBus); o.start(nextT); o.stop(nextT + spb * 2);
      }
    }
    nextT += spb; step++;
  }
}
