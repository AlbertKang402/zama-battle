// 전투: 투사체(화살/불화살/투창/돌), 범위 타격, 처치 피드백(콤보·뻥 글자·히트스톱)
import * as THREE from 'three';
import { G, rand, clamp, pick } from './ctx.js';
import { part, merge, toon } from './toon.js';
import { groundY } from './world.js';
import { knock, damageUnit, queryRadius, nearCam } from './units.js';
import { sparks, impact, dust, fire, smoke, ring, trail, floatText, shake, hitstop, kick, flash, juice } from './fx.js';
import { sfx } from './audio.js';

const GRAV = 20;
const KINDS = {
  arrow: { len: 1.0, cap: 160 },
  fire: { len: 1.0, cap: 80 },
  javelin: { len: 1.8, cap: 120 },
  stone: { len: 0.2, cap: 100 },
};
const meshes = {};
const projs = [];
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1), _f = new THREE.Vector3(0, 0, 1);
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

export function initCombat(scene) {
  const W = '#7a5532';
  const geos = {
    arrow: merge([part(new THREE.CylinderGeometry(0.03, 0.03, 1.0, 4), W, 0, 0, 0, Math.PI / 2), part(new THREE.ConeGeometry(0.07, 0.2, 4), '#c8ccd2', 0, 0, 0.55, Math.PI / 2), part(new THREE.BoxGeometry(0.16, 0.02, 0.2), '#f4ecd8', 0, 0, -0.45)]),
    fire: merge([part(new THREE.CylinderGeometry(0.035, 0.035, 1.0, 4), W, 0, 0, 0, Math.PI / 2), part(new THREE.SphereGeometry(0.12, 6, 5), '#ff8a20', 0, 0, 0.52), part(new THREE.BoxGeometry(0.16, 0.02, 0.2), '#7b3fa0', 0, 0, -0.45)]),
    javelin: merge([part(new THREE.CylinderGeometry(0.035, 0.035, 1.8, 5), W, 0, 0, 0, Math.PI / 2), part(new THREE.ConeGeometry(0.06, 0.35, 5), '#c8ccd2', 0, 0, 1.05, Math.PI / 2)]),
    stone: part(new THREE.DodecahedronGeometry(0.12, 0), '#8a7a6a'),
  };
  for (const k of Object.keys(KINDS)) {
    const mat = k === 'fire' ? toon(0xffffff, { vc: true, emissive: 0xff6a10, ei: 0.6 }) : toon(0xffffff, { vc: true });
    const im = new THREE.InstancedMesh(geos[k], mat, KINDS[k].cap);
    im.frustumCulled = false; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < KINDS[k].cap; i++) im.setMatrixAt(i, ZERO);
    scene.add(im);
    meshes[k] = { im, used: new Array(KINDS[k].cap).fill(false) };
  }
}

function spawn(kind, pos, vel, team, src, o = {}) {
  const M = meshes[kind];
  let slot = M.used.indexOf(false);
  if (slot < 0) { // 가장 오래된 박힌 것 재사용
    const old = projs.find((p) => p.kind === kind);
    if (!old) return null;
    removeProj(old); slot = M.used.indexOf(false);
  }
  M.used[slot] = true;
  const p = { kind, slot, pos: pos.clone(), vel: vel.clone(), team, src, life: 6, stuck: false, stuckT: 0, dmg: o.dmg || 1, splash: o.splash || 0, power: o.power || 1, hit: false, pierce: o.pierce || 0, hitSet: null };
  projs.push(p);
  return p;
}
function removeProj(p) {
  const M = meshes[p.kind];
  M.used[p.slot] = false; M.im.setMatrixAt(p.slot, ZERO);
  const i = projs.indexOf(p); if (i >= 0) projs.splice(i, 1);
}
export function clearProjectiles() { while (projs.length) removeProj(projs[0]); }

// 목표 지점까지 날아가는 초기 속도 (비행 시간 기반 포물선)
export function ballistic(from, to, flight) {
  const T = flight;
  return new THREE.Vector3((to.x - from.x) / T, (to.y - from.y + 0.5 * GRAV * T * T) / T, (to.z - from.z) / T);
}
// 일정한 발사 속도로 수평 방향 + 사거리 → 착지점 예측 (플레이어 조준선용)
export function simulateArc(from, vel, out, steps = 40, dt = 0.04) {
  const p = from.clone(), v = vel.clone();
  out.length = 0; out.push(p.clone());
  for (let i = 0; i < steps; i++) {
    v.y -= GRAV * dt; p.addScaledVector(v, dt); out.push(p.clone());
    if (p.y < groundY(p.x, p.z)) { p.y = groundY(p.x, p.z); out[out.length - 1].copy(p); break; }
  }
  return p;
}

// AI 투척
export function throwProjectile(kind, u, T) {
  const from = new THREE.Vector3(u.pos.x, u.pos.y + 1.8, u.pos.z);
  const tv = T.vel || T.velocity || { x: 0, z: 0 };
  const d = Math.hypot(T.pos.x - u.pos.x, T.pos.z - u.pos.z);
  const fl = clamp(d / (kind === 'stone' ? 26 : 22), 0.5, 1.4);
  const to = new THREE.Vector3(T.pos.x + (tv.x || 0) * fl * 0.7 + rand(-1.2, 1.2), T.pos.y + (T.isPlayer ? 2 : 1.0), T.pos.z + (tv.z || 0) * fl * 0.7 + rand(-1.2, 1.2));
  spawn(kind === 'stone' ? 'stone' : 'javelin', from, ballistic(from, to, fl), u.team, 'ai', { dmg: kind === 'stone' ? 5 : 8 });
  if (nearCam(u.pos, 25)) sfx.javelin();
}
// 플레이어 발사
export function firePlayer(kind, from, vel, o) { G.stats.shots++; return spawn(kind, from, vel, 0, 'player', o); }

const near = [];
export function updateProjectiles(dt) {
  for (let i = projs.length - 1; i >= 0; i--) {
    const p = projs[i];
    const M = meshes[p.kind];
    if (p.stuck) {
      p.stuckT += dt;
      if (p.stuckT > 3) { removeProj(p); continue; }
      continue;
    }
    p.life -= dt;
    p.vel.y -= GRAV * dt;
    p.pos.addScaledVector(p.vel, dt);
    if (p.kind === 'fire') { fire(p.pos.x, p.pos.y, p.pos.z, 1, 0.1); }
    else if (p.src === 'player') trail(p.pos.x, p.pos.y, p.pos.z, '#fff1c0', 1.6, 0.25);
    // 유닛 명중
    let hitSomething = false;
    queryRadius(p.pos.x, p.pos.z, 0.7, near);
    for (const u of near) {
      if (u.team === p.team || !u.alive) continue;
      if (p.hitSet && p.hitSet.has(u)) continue;
      const top = u.pos.y + (u.def.role === 'elephant' ? 5 : u.inst && u.inst.quad ? 3 : 2.1);
      if (p.pos.y < u.pos.y - 0.2 || p.pos.y > top) continue;
      hitUnit(p, u);
      hitSomething = true;
      if (p.pierce > 0) { p.pierce--; (p.hitSet ||= new Set()).add(u); hitSomething = false; continue; }
      break;
    }
    // 플레이어 명중
    const P = G.player;
    if (!hitSomething && p.team === 1 && P && P.alive) {
      const dx = p.pos.x - P.pos.x, dz = p.pos.z - P.pos.z;
      if (dx * dx + dz * dz < P.r * P.r && p.pos.y < P.pos.y + P.height && p.pos.y > P.pos.y) {
        P.hurt(p.dmg, null);
        sparks(p.pos.x, p.pos.y, p.pos.z, 5, 4, '#ffffff', 2);
        hitSomething = true;
      }
    }
    if (hitSomething) { if (p.splash) explode(p); removeProj(p); continue; }
    const gy = groundY(p.pos.x, p.pos.z);
    if (p.pos.y <= gy || p.life <= 0) {
      p.pos.y = Math.max(p.pos.y, gy);
      if (p.splash) { explode(p); removeProj(p); continue; }
      if (p.kind === 'stone') { removeProj(p); continue; }
      p.stuck = true; p.stuckT = 0;
      if (nearCam(p.pos, 25)) { dust(p.pos.x, gy, p.pos.z, 2, 0.3, 0.8, 0.7); sfx.thunk(); }
    }
    _v.copy(p.vel).normalize();
    _q.setFromUnitVectors(_f, _v);
    const off = p.stuck ? 0 : 0;
    _m.compose(p.pos, _q, _s);
    M.im.setMatrixAt(p.slot, _m);
  }
  for (const k of Object.keys(meshes)) meshes[k].im.instanceMatrix.needsUpdate = true;
}

function hitUnit(p, u) {
  const sp = Math.hypot(p.vel.x, p.vel.z) || 1;
  const dx = p.vel.x / sp, dz = p.vel.z / sp;
  if (p.src === 'player') {
    G.stats.hits++;
    const big = u.def.role === 'elephant' || u.isGeneral;
    if (big) damageUnit(u, p.dmg, dx, dz, 0.6, 'player');
    else knock(u, dx, dz, 0.85 * p.power, 'player');
    impact(p.pos.x, p.pos.y, p.pos.z, 2.5, '#fff4c8', 4);
    sparks(p.pos.x, p.pos.y, p.pos.z, 6, 6, '#ffd27a', 3);
    sfx.arrowHit();
    if (big && u.alive) floatText(_v.set(u.pos.x, u.pos.y + 4, u.pos.z), '-' + p.dmg, 'dmg');
  } else {
    // AI 투사체: 확률 처치
    const big = u.def.role === 'elephant' || u.isGeneral;
    if (big) damageUnit(u, p.kind === 'javelin' ? 1 : 0.5, dx, dz, 0.2, 'ai');
    else if (Math.random() < 0.1) { u.hp -= 1; u.flash = 1; if (u.hp <= 0) knock(u, dx, dz, 0.5, 'ai'); }
    if (nearCam(u.pos, 25)) sfx.arrowHit();
  }
}

function explode(p) {
  const r = p.splash;
  ring(p.pos.x, groundY(p.pos.x, p.pos.z), p.pos.z, 0.4, r * 1.25, 0.4, '#ffb050', 4);
  impact(p.pos.x, p.pos.y + 0.3, p.pos.z, r * 2.2, '#ffc060', 4);
  fire(p.pos.x, p.pos.y + 0.3, p.pos.z, 14, 0.8);
  sparks(p.pos.x, p.pos.y + 0.3, p.pos.z, 14, 10, '#ffb050', 4);
  smoke(p.pos.x, p.pos.y + 0.6, p.pos.z, 3, '#5a4a3a');
  dust(p.pos.x, groundY(p.pos.x, p.pos.z), p.pos.z, 6, 1.2, 2, 1.6);
  if (nearCam(p.pos, 40)) { sfx.boom(); shake(0.12); }
  hitRadius(p.pos, r, p.power, p.dmg, p.src, p.team);
}

// 범위 넉백 (원형)
export function hitRadius(c, r, power, dmgBig, src, team = 0) {
  queryRadius(c.x, c.z, r, near);
  let n = 0;
  for (const u of near.slice()) {
    if (u.team === team || !u.alive) continue;
    let dx = u.pos.x - c.x, dz = u.pos.z - c.z; const d = Math.hypot(dx, dz) || 0.1; dx /= d; dz /= d;
    const fall = 1 - clamp(d / (r + u.r), 0, 1) * 0.5;
    if (u.def.role === 'elephant' || u.isGeneral) damageUnit(u, dmgBig, dx, dz, 0.8, src);
    else knock(u, dx, dz, power * fall * rand(0.9, 1.15), src);
    n++;
  }
  return n;
}
// 부채꼴 타격 (창)
export function hitArc(o, yaw, reach, half, power, dmgBig, src, extraVel) {
  queryRadius(o.x, o.z, reach, near);
  let n = 0;
  const fx = Math.sin(yaw), fz = Math.cos(yaw);
  for (const u of near.slice()) {
    if (u.team === 0 || !u.alive) continue;
    let dx = u.pos.x - o.x, dz = u.pos.z - o.z; const d = Math.hypot(dx, dz) || 0.1;
    const cos = (dx * fx + dz * fz) / d;
    if (cos < Math.cos(half) && d > u.r + 1.2) continue;
    dx /= d; dz /= d;
    // 정면 쪽으로 쳐내기 + 옆으로 흩어지기
    let kx = dx * 0.6 + fx * 0.7, kz = dz * 0.6 + fz * 0.7;
    if (extraVel) { kx += extraVel.x * 0.04; kz += extraVel.z * 0.04; }
    const kl = Math.hypot(kx, kz) || 1;
    const hx = u.pos.x, hy = u.pos.y + 1.2, hz = u.pos.z;
    if (u.def.role === 'elephant' || u.isGeneral) {
      damageUnit(u, dmgBig, kx / kl, kz / kl, 1.0, src);
      if (u.alive) floatText(_v.set(hx, hy + 3, hz), '-' + dmgBig, 'dmg');
      sfx.clang();
    } else knock(u, kx / kl, kz / kl, power * rand(0.9, 1.2), src);
    impact(hx, hy, hz, 3.2, '#fff4c8', 5);
    sparks(hx, hy, hz, 10, 9, '#ffd27a', 4);
    n++;
  }
  return n;
}

// ---------- 처치 피드백 ----------
const POPS = ['뻥!', '펑!', '퍽!', '쾅!', '뻐엉!', '휘익~', '빠악!'];
const PRAISE = { 5: '좋아!', 10: '대단해!', 20: '호쾌하다!', 35: '무쌍!', 50: '전설의 기수!', 80: '자마의 신!' };
export function onKill(u, src, power) {
  if (src !== 'player') return;
  G.stats.kills++;
  G.combo++; G.comboT = 2.6;
  G.stats.maxCombo = Math.max(G.stats.maxCombo, G.combo);
  const P = G.player;
  if (P) P.special = Math.min(100, P.special + (u.isGeneral ? 40 : u.def.role === 'elephant' ? 18 : 3.2));
  const pos = _v.set(u.pos.x, u.pos.y + 2.4, u.pos.z);
  if (u.isGeneral) floatText(pos, '장군 격파!', 'big', 1.6);
  else if (Math.random() < 0.7 || power > 1.3) floatText(pos, pick(POPS), power > 1.5 ? 'big' : '', 0.8);
  sfx.hit(power > 1.2);
  if (Math.random() < 0.3) sfx.yell();
  hitstop(Math.min(0.09, 0.035 + power * 0.025));
  shake(0.08 + Math.min(0.2, power * 0.06));
  kick(power > 1.3 ? 3 : 1.2);
  juice.chroma = Math.max(juice.chroma, 0.4 + power * 0.2);
  sfx.combo(G.combo);
  if (PRAISE[G.combo]) G.events.push({ type: 'praise', text: PRAISE[G.combo], n: G.combo });
}
