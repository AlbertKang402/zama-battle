// 파티클 시스템(먼지/불꽃/파편) + 충격파 링 + 떠오르는 글자 + 화면 흔들림(게임 주스)
import * as THREE from 'three';
import { G, rand, clamp } from './ctx.js';

export const juice = { trauma: 0, fovKick: 0, flash: 0, flashColor: '#fff', chroma: 0, lowhp: 0 };
export function shake(v) { juice.trauma = Math.min(1, juice.trauma + v); }
export function flash(v = 0.4, color = '#fff') { juice.flash = Math.max(juice.flash, v); juice.flashColor = color; }
export function kick(v) { juice.fovKick = Math.max(juice.fovKick, v); }
export function hitstop(t) { G.hitstop = Math.max(G.hitstop, t); }

// ---------- 파티클 ----------
const VS = /* glsl */`
  attribute float size; attribute float alpha; attribute vec3 color;
  varying float vA; varying vec3 vC;
  uniform float scale;
  void main(){
    vA = alpha; vC = color;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = size * scale / -mv.z;
    gl_Position = projectionMatrix * mv;
  }`;
const FS_SOFT = /* glsl */`
  varying float vA; varying vec3 vC;
  void main(){
    vec2 d = gl_PointCoord - 0.5; float r = length(d);
    if (r > 0.5) discard;
    // 셀 스타일: 단단한 가장자리 + 2단 명암
    float shade = r < 0.28 ? 1.0 : 0.82;
    gl_FragColor = vec4(vC * shade, vA * smoothstep(0.5, 0.42, r));
  }`;
const FS_ADD = /* glsl */`
  varying float vA; varying vec3 vC;
  void main(){
    vec2 d = gl_PointCoord - 0.5; float r = length(d);
    float a = smoothstep(0.5, 0.0, r);
    gl_FragColor = vec4(vC * a * vA, 1.0);
  }`;

class Pool {
  constructor(n, additive) {
    this.n = n; this.count = 0;
    this.p = new Float32Array(n * 3); this.v = new Float32Array(n * 3);
    this.c = new Float32Array(n * 3); this.life = new Float32Array(n); this.max = new Float32Array(n);
    this.s0 = new Float32Array(n); this.s1 = new Float32Array(n); this.g = new Float32Array(n); this.drag = new Float32Array(n);
    const geo = new THREE.BufferGeometry();
    this.ap = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.ac = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.as = new THREE.BufferAttribute(new Float32Array(n), 1).setUsage(THREE.DynamicDrawUsage);
    this.aa = new THREE.BufferAttribute(new Float32Array(n), 1).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.ap); geo.setAttribute('color', this.ac); geo.setAttribute('size', this.as); geo.setAttribute('alpha', this.aa);
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { scale: { value: 600 } }, vertexShader: VS, fragmentShader: additive ? FS_ADD : FS_SOFT,
      transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 6 : 5;
  }
  emit(x, y, z, vx, vy, vz, life, s0, s1, r, g, b, grav = 0, drag = 0) {
    if (this.count >= this.n) return;
    const i = this.count++, i3 = i * 3;
    this.p[i3] = x; this.p[i3 + 1] = y; this.p[i3 + 2] = z;
    this.v[i3] = vx; this.v[i3 + 1] = vy; this.v[i3 + 2] = vz;
    this.c[i3] = r; this.c[i3 + 1] = g; this.c[i3 + 2] = b;
    this.life[i] = life; this.max[i] = life; this.s0[i] = s0; this.s1[i] = s1; this.g[i] = grav; this.drag[i] = drag;
  }
  update(dt) {
    let i = 0;
    while (i < this.count) {
      this.life[i] -= dt;
      if (this.life[i] <= 0) { this.kill(i); continue; }
      const i3 = i * 3;
      const dr = Math.exp(-this.drag[i] * dt);
      this.v[i3] *= dr; this.v[i3 + 1] = this.v[i3 + 1] * dr - this.g[i] * dt; this.v[i3 + 2] *= dr;
      this.p[i3] += this.v[i3] * dt; this.p[i3 + 1] += this.v[i3 + 1] * dt; this.p[i3 + 2] += this.v[i3 + 2] * dt;
      i++;
    }
    const P = this.ap.array, C = this.ac.array, S = this.as.array, A = this.aa.array;
    for (let j = 0; j < this.count; j++) {
      const j3 = j * 3, t = 1 - this.life[j] / this.max[j];
      P[j3] = this.p[j3]; P[j3 + 1] = this.p[j3 + 1]; P[j3 + 2] = this.p[j3 + 2];
      C[j3] = this.c[j3]; C[j3 + 1] = this.c[j3 + 1]; C[j3 + 2] = this.c[j3 + 2];
      S[j] = this.s0[j] + (this.s1[j] - this.s0[j]) * t;
      A[j] = t < 0.1 ? t * 10 : 1 - Math.pow((t - 0.1) / 0.9, 2);
    }
    this.points.geometry.setDrawRange(0, this.count);
    this.ap.needsUpdate = this.ac.needsUpdate = this.as.needsUpdate = this.aa.needsUpdate = true;
  }
  kill(i) {
    const last = --this.count;
    if (i !== last) {
      const i3 = i * 3, l3 = last * 3;
      for (let k = 0; k < 3; k++) { this.p[i3 + k] = this.p[l3 + k]; this.v[i3 + k] = this.v[l3 + k]; this.c[i3 + k] = this.c[l3 + k]; }
      this.life[i] = this.life[last]; this.max[i] = this.max[last]; this.s0[i] = this.s0[last]; this.s1[i] = this.s1[last]; this.g[i] = this.g[last]; this.drag[i] = this.drag[last];
    }
  }
  clear() { this.count = 0; this.points.geometry.setDrawRange(0, 0); }
}

let soft, add;
const rings = [];
let floatLayer;
const floats = [];

export function initFX(scene) {
  soft = new Pool(3000, false); add = new Pool(2500, true);
  scene.add(soft.points, add.points);
  const rg = new THREE.RingGeometry(0.82, 1, 48); rg.rotateX(-Math.PI / 2);
  for (let i = 0; i < 16; i++) {
    const m = new THREE.Mesh(rg, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
    m.visible = false; m.renderOrder = 7; scene.add(m);
    rings.push({ m, t: 0, life: 1, r0: 1, r1: 5 });
  }
  floatLayer = document.getElementById('fx-layer');
  for (let i = 0; i < 40; i++) {
    const el = document.createElement('div'); el.className = 'pop'; floatLayer.appendChild(el);
    floats.push({ el, t: 0, life: 0, pos: new THREE.Vector3(), active: false });
  }
}
export function setParticleScale(h) { if (soft) { soft.mat.uniforms.scale.value = h * 0.5; add.mat.uniforms.scale.value = h * 0.5; } }

const _c = new THREE.Color();
// 흙먼지 (모래빛)
export function dust(x, y, z, n = 8, spread = 1, up = 2, size = 1.6, col = '#cdb48a') {
  _c.set(col);
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, s = rand(0.5, 1) * spread * 3;
    const k = rand(0.85, 1.1);
    soft.emit(x + Math.cos(a) * spread * 0.3, y + 0.2, z + Math.sin(a) * spread * 0.3, Math.cos(a) * s, rand(0.4, 1) * up, Math.sin(a) * s, rand(0.6, 1.2), size * 0.6, size * rand(1.6, 2.4), _c.r * k, _c.g * k, _c.b * k, -0.4, 2.2);
  }
}
// 타격 불꽃 (HDR → 블룸)
export function sparks(x, y, z, n = 12, speed = 9, col = '#ffd27a', hdr = 4) {
  _c.set(col).multiplyScalar(hdr);
  for (let i = 0; i < n; i++) {
    const u = rand(-1, 1), a = Math.random() * Math.PI * 2, r = Math.sqrt(1 - u * u);
    const s = speed * rand(0.4, 1);
    add.emit(x, y, z, r * Math.cos(a) * s, Math.abs(u) * s * 0.9 + 2, r * Math.sin(a) * s, rand(0.2, 0.45), 0.35, 0.05, _c.r, _c.g, _c.b, 18, 1.5);
  }
}
// 별 모양 임팩트 플래시
export function impact(x, y, z, size = 4, col = '#fff4c8', hdr = 5) {
  _c.set(col).multiplyScalar(hdr);
  add.emit(x, y, z, 0, 0, 0, 0.14, size, size * 1.8, _c.r, _c.g, _c.b, 0, 0);
}
// 불 (화살 꼬리/폭발)
export function fire(x, y, z, n = 4, spread = 0.2, col1 = '#ff9a2e') {
  _c.set(col1).multiplyScalar(3.2);
  for (let i = 0; i < n; i++) add.emit(x + rand(-spread, spread), y + rand(-spread, spread), z + rand(-spread, spread), rand(-0.6, 0.6), rand(0.5, 2.2), rand(-0.6, 0.6), rand(0.2, 0.45), rand(0.6, 1.1), 0.1, _c.r, _c.g * rand(0.7, 1), _c.b, -2, 1);
}
export function smoke(x, y, z, n = 3, col = '#7a6a5a') {
  _c.set(col);
  for (let i = 0; i < n; i++) soft.emit(x + rand(-0.3, 0.3), y, z + rand(-0.3, 0.3), rand(-0.5, 0.5), rand(1, 2.5), rand(-0.5, 0.5), rand(0.8, 1.6), 0.8, 2.6, _c.r, _c.g, _c.b, -0.3, 1);
}
export function trail(x, y, z, col = '#fff1c0', hdr = 2.4, s = 0.35) {
  _c.set(col).multiplyScalar(hdr);
  add.emit(x, y, z, 0, 0, 0, 0.22, s, 0.02, _c.r, _c.g, _c.b, 0, 0);
}
export function debrisBits(x, y, z, n = 6, col = '#8a6a44') {
  _c.set(col);
  for (let i = 0; i < n; i++) soft.emit(x, y, z, rand(-5, 5), rand(4, 9), rand(-5, 5), rand(0.5, 0.9), 0.35, 0.3, _c.r, _c.g, _c.b, 22, 0.3);
}

export function ring(x, y, z, r0 = 0.5, r1 = 6, life = 0.45, col = '#fff1c0', hdr = 3) {
  const R = rings.find((r) => r.t >= r.life) || rings[0];
  R.t = 0; R.life = life; R.r0 = r0; R.r1 = r1;
  R.m.position.set(x, y + 0.15, z);
  R.m.material.color.set(col).multiplyScalar(hdr);
  R.m.visible = true;
}

const _v = new THREE.Vector3();
export function floatText(pos, text, cls = '', life = 0.9) {
  const f = floats.find((q) => !q.active) || floats[0];
  f.active = true; f.t = 0; f.life = life; f.pos.copy(pos);
  f.el.className = 'pop ' + cls; f.el.textContent = text;
  f.el.style.setProperty('--rot', (Math.random() * 24 - 12).toFixed(1) + 'deg');
  f.el.style.display = 'block';
}

export function updateFX(dt, rdt, camera) {
  soft.update(dt); add.update(dt);
  for (const R of rings) {
    if (R.t >= R.life) { R.m.visible = false; continue; }
    R.t += dt; const t = clamp(R.t / R.life, 0, 1);
    const r = R.r0 + (R.r1 - R.r0) * (1 - Math.pow(1 - t, 3));
    R.m.scale.set(r, 1, r); R.m.material.opacity = (1 - t) * 0.9;
  }
  const w = innerWidth, h = innerHeight;
  for (const f of floats) {
    if (!f.active) continue;
    f.t += rdt;
    if (f.t >= f.life) { f.active = false; f.el.style.display = 'none'; continue; }
    _v.copy(f.pos); _v.y += f.t * 2.2;
    _v.project(camera);
    if (_v.z > 1) { f.el.style.display = 'none'; continue; }
    f.el.style.display = 'block';
    const t = f.t / f.life;
    const sc = t < 0.15 ? 0.4 + t / 0.15 * 0.9 : 1.3 - Math.min(0.3, (t - 0.15) * 1.5);
    f.el.style.transform = `translate(${(_v.x * 0.5 + 0.5) * w}px, ${(-_v.y * 0.5 + 0.5) * h}px) translate(-50%,-50%) rotate(var(--rot)) scale(${sc})`;
    f.el.style.opacity = t > 0.7 ? (1 - t) / 0.3 : 1;
  }
  juice.trauma = Math.max(0, juice.trauma - rdt * 1.6);
  juice.fovKick = Math.max(0, juice.fovKick - rdt * 18);
  juice.flash = Math.max(0, juice.flash - rdt * 3);
  juice.chroma = Math.max(0, juice.chroma - rdt * 3);
}
export function clearFX() {
  soft.clear(); add.clear();
  rings.forEach((r) => { r.t = r.life; r.m.visible = false; });
  floats.forEach((f) => { f.active = false; f.el.style.display = 'none'; });
  juice.trauma = juice.fovKick = juice.flash = juice.chroma = 0;
}
