// 군대: 인스턴싱 렌더, 전투 AI, 대열/명령, Rapier 날아가기(래그돌), 증원/사기
import * as THREE from 'three';
import { G, CG, rand, clamp, damp, dampAngle, angDiff, pick, enemyOf } from './ctx.js';
import { UNIT_DEFS, buildElephant, buildGeneral } from './models.js';
import { toon, outlineMat, metal } from './toon.js';
import { groundY } from './world.js';
import { dust, sparks, impact, smoke, shake } from './fx.js';
import { sfx } from './audio.js';
import { throwProjectile, onKill } from './combat.js';

const MAXPER = 80;
const _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1), _z = new THREE.Vector3(0, 0, 0);
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
const _c = new THREE.Color();

// ---------- 인스턴스 병종 ----------
class InstType {
  constructor(key, def, scene) {
    this.key = key; this.def = def;
    const g = def.geo();
    this.h = g.h; this.hips = g.hips; this.quad = g.quad;
    this.free = []; for (let i = MAXPER - 1; i >= 0; i--) this.free.push(i);
    this.body = new THREE.InstancedMesh(g.body, toon(0xffffff, { vc: true }), MAXPER);
    this.body.castShadow = true; this.body.frustumCulled = false;
    this.body.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < MAXPER; i++) { this.body.setMatrixAt(i, ZERO); this.body.setColorAt(i, _c.setRGB(1, 1, 1)); }
    this.outline = new THREE.InstancedMesh(g.body, outlineMat(0.035), MAXPER);
    this.outline.instanceMatrix = this.body.instanceMatrix; this.outline.frustumCulled = false;
    scene.add(this.body, this.outline);
    if (g.metal) {
      this.metal = new THREE.InstancedMesh(g.metal, metal({ roughness: 0.3, metalness: 0.9 }), MAXPER);
      this.metal.instanceMatrix = this.body.instanceMatrix; this.metal.frustumCulled = false; this.metal.castShadow = true;
      scene.add(this.metal);
    }
    const nl = g.hips.length;
    this.legs = new THREE.InstancedMesh(g.leg, toon(0xffffff, { vc: true }), MAXPER * nl);
    this.legs.castShadow = true; this.legs.frustumCulled = false; this.legs.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < MAXPER * nl; i++) this.legs.setMatrixAt(i, ZERO);
    this.legOutline = new THREE.InstancedMesh(g.leg, outlineMat(0.03), MAXPER * nl);
    this.legOutline.instanceMatrix = this.legs.instanceMatrix; this.legOutline.frustumCulled = false;
    scene.add(this.legs, this.legOutline);
    this.slots = new Array(MAXPER).fill(null);
  }
  alloc(u) { const i = this.free.pop(); if (i === undefined) return -1; this.slots[i] = u; return i; }
  release(i) { this.slots[i] = null; this.body.setMatrixAt(i, ZERO); for (let k = 0; k < this.hips.length; k++) this.legs.setMatrixAt(i * this.hips.length + k, ZERO); this.free.push(i); }
  reset() { for (let i = 0; i < MAXPER; i++) if (this.slots[i]) this.release(i); }
}
const types = {};
let scene;

export function initUnits(sc) {
  scene = sc;
  for (const [k, d] of Object.entries(UNIT_DEFS)) if (d.geo) types[k] = new InstType(k, d, sc);
}

// ---------- 유닛 생성 ----------
let uid = 0;
function makeUnit(key, team, x, z, yaw) {
  const def = UNIT_DEFS[key];
  const u = {
    id: uid++, key, def, team, faction: team === 0 ? G.faction : enemyOf(G.faction),
    pos: new THREE.Vector3(x, groundY(x, z), z), yaw, vel: new THREE.Vector3(), home: new THREE.Vector3(x, 0, z),
    hp: def.hp, maxHp: def.hp, r: def.r, state: 'alive', alive: true,
    target: null, retarget: Math.random() * 0.5, atkCd: rand(0, 1), atkT: 0, fireCd: rand(0.5, 3), phase: Math.random() * 6,
    flash: 0, body: null, flyT: 0, deadT: 0, quat: new THREE.Quaternion(), center: new THREE.Vector3(), landed: false,
    slot: -1, inst: null, rig: null, lean: 0, hc: 0.95, followIdx: 0, stun: 0,
  };
  if (def.role === 'elephant') {
    const f = u.faction;
    u.rig = buildElephant(f === 'carthage'
      ? { blanket: '#7b3fa0', trim: '#e8b84a', shieldCol: '#5a2a7a', flag: '#e8b84a' }
      : { blanket: '#b8262c', trim: '#f2c14e', shieldCol: '#8e1c22', flag: '#f2c14e' });
    u.rig.root.scale.setScalar(0.92);
    scene.add(u.rig.root); u.hc = 2.6;
  } else if (def.role === 'general') {
    u.rig = buildGeneral(u.faction); u.rig.root.scale.setScalar(1.15);
    scene.add(u.rig.root); u.hc = 1.5; u.isGeneral = true;
    u.name = u.faction === 'carthage' ? '한니발' : '스키피오';
  } else {
    u.inst = types[key];
    u.slot = u.inst.alloc(u);
    if (u.slot < 0) return null;
    u.hc = u.inst.h * 0.5;
  }
  G.units.push(u);
  return u;
}

// ---------- 전투 배치 ----------
const COMP = {
  carthage: { front: 'slinger', l1: 'gaul', l2: 'libyan', l3: 'veteran', cavL: 'kcav', cavR: 'kcav', guard: 'veteran', reserve: ['gaul', 'libyan', 'veteran'] },
  rome: { front: 'veles', l1: 'hastatus', l2: 'princeps', l3: 'triarius', cavL: 'eques', cavR: 'numid', guard: 'triarius', reserve: ['hastatus', 'princeps', 'triarius'] },
};
export const army = { total: [0, 0], reserve: [0, 0], spawnT: [0, 0], general: [null, null], startCount: [0, 0] };

function block(key, team, n, cx, z, cols, gap = 1.6) {
  const s = team === 0 ? -1 : 1, yaw = team === 0 ? 0 : Math.PI;
  const rows = Math.ceil(n / cols);
  for (let i = 0; i < n; i++) {
    const c = i % cols, r = Math.floor(i / cols);
    const x = cx + (c - (cols - 1) / 2) * gap + rand(-0.2, 0.2);
    makeUnit(key, team, x, s * (z + r * gap) + rand(-0.2, 0.2), yaw);
  }
  return rows;
}

export function setupArmies(faction) {
  clearUnits();
  G.faction = faction;
  for (let team = 0; team < 2; team++) {
    const f = team === 0 ? faction : enemyOf(faction), C = COMP[f], s = team === 0 ? -1 : 1, yaw = team === 0 ? 0 : Math.PI;
    if (f === 'carthage') {
      const ne = team === 0 ? 4 : 6;
      for (let i = 0; i < ne; i++) { const x = (i - (ne - 1) / 2) * 13 + (team === 0 && Math.abs(i - (ne - 1) / 2) < 1 ? Math.sign(i - (ne - 1) / 2) * 6 : 0); makeUnit('elephant', team, x, s * 22, yaw); }
    }
    block(C.front, team, 18, 0, 27, 18, 3.4);
    block(C.l1, team, 33, 0, 33, 11, 1.7);
    block(C.l2, team, 30, 0, 42, 10, 1.7);
    block(C.l3, team, 24, 0, 52, 12, 1.7);
    block(C.cavL, team, 8, team === 0 ? -50 : 50, 34, 4, 2.6);
    block(C.cavR, team, 8, team === 0 ? 50 : -50, 34, 4, 2.6);
    const gen = makeUnit('general', team, 0, s * 74, yaw);
    army.general[team] = gen;
    block(C.guard, team, 6, 0, 71, 6, 1.8);
  }
  for (let t = 0; t < 2; t++) {
    army.startCount[t] = G.units.filter((u) => u.team === t).length;
    army.reserve[t] = t === 0 ? 70 : 90;
    army.total[t] = army.startCount[t] + army.reserve[t];
    army.spawnT[t] = 8;
  }
  G.morale = [100, 100];
}

export function clearUnits() {
  for (const u of G.units) {
    if (u.body) { G.phys.removeRigidBody(u.body); u.body = null; }
    if (u.rig) scene.remove(u.rig.root);
  }
  G.units.length = 0;
  for (const t of Object.values(types)) t.reset();
  army.general = [null, null];
}

// ---------- 공간 격자 ----------
const CELL = 4.5;
const grid = new Map();
const key2 = (cx, cz) => (cx + 512) * 1024 + (cz + 512);
function buildGrid() {
  grid.clear();
  for (const u of G.units) {
    if (!u.alive) continue;
    const k = key2(Math.floor(u.pos.x / CELL), Math.floor(u.pos.z / CELL));
    let a = grid.get(k); if (!a) grid.set(k, (a = [])); a.push(u);
  }
}
export function queryRadius(x, z, r, out = []) {
  out.length = 0;
  const x0 = Math.floor((x - r) / CELL), x1 = Math.floor((x + r) / CELL), z0 = Math.floor((z - r) / CELL), z1 = Math.floor((z + r) / CELL);
  for (let cx = x0; cx <= x1; cx++) for (let cz = z0; cz <= z1; cz++) {
    const a = grid.get(key2(cx, cz)); if (!a) continue;
    for (const u of a) { const dx = u.pos.x - x, dz = u.pos.z - z; if (dx * dx + dz * dz <= (r + u.r) * (r + u.r)) out.push(u); }
  }
  return out;
}

// ---------- 날려보내기 (Rapier 동적 바디) ----------
let flyingCount = 0;
export function knock(u, dx, dz, power = 1, src = 'ai') {
  if (!u.alive) return false;
  u.alive = false; u.hp = 0;
  const R = G.RAPIER;
  // 사기 & 통계
  const loss = u.isGeneral ? 32 : u.def.role === 'elephant' ? 5 : 100 / (army.total[u.team] * 1.0);
  G.morale[u.team] = Math.max(0, G.morale[u.team] - loss);
  if (u.isGeneral) G.events.push({ type: 'general', team: u.team, u });
  onKill(u, src, power);
  if (u.def.role === 'elephant') {
    u.state = 'topple'; u.flyT = 0; u.topDir = Math.random() < 0.5 ? -1 : 1;
    sfx.trumpet(0.7);
    return true;
  }
  // 너무 많으면 가장 오래된 것부터 정리
  if (flyingCount > 70) { const old = G.units.find((q) => q.state === 'fly'); if (old) toDead(old); }
  u.state = 'fly'; u.flyT = 0; u.landed = false;
  const hc = u.hc;
  _q.setFromEuler(_e.set(0, u.yaw, 0));
  const desc = R.RigidBodyDesc.dynamic().setTranslation(u.pos.x, u.pos.y + hc + 0.05, u.pos.z)
    .setRotation({ x: _q.x, y: _q.y, z: _q.z, w: _q.w }).setLinearDamping(0.15).setAngularDamping(0.5).setCcdEnabled(power > 1.2);
  const body = G.phys.createRigidBody(desc);
  const quad = u.inst && u.inst.quad;
  const cd = (u.isGeneral || quad) ? R.ColliderDesc.cuboid(0.5, hc * 0.9, 1.1) : R.ColliderDesc.cuboid(0.3, hc * 0.95, 0.25);
  cd.setDensity(1.0).setRestitution(0.35).setFriction(0.8).setCollisionGroups(CG.BODY);
  G.phys.createCollider(cd, body);
  const hv = (u.isGeneral || quad ? 7 : 10) * power, up = (quad ? 6 : 7.5) * Math.sqrt(power) + rand(0, 3);
  body.setLinvel({ x: dx * hv + rand(-1, 1), y: up, z: dz * hv + rand(-1, 1) }, true);
  const sp = (quad ? 4 : 9) * Math.min(power, 1.8);
  body.setAngvel({ x: dz * sp + rand(-3, 3), y: rand(-4, 4), z: -dx * sp + rand(-3, 3) }, true);
  u.body = body; flyingCount++;
  return true;
}
function toDead(u) {
  if (u.body) { G.phys.removeRigidBody(u.body); u.body = null; flyingCount--; }
  u.state = 'dead'; u.deadT = 0;
}
function freeUnit(u) {
  u.state = 'free';
  if (u.inst) u.inst.release(u.slot);
  if (u.rig) scene.remove(u.rig.root);
}

// 피해 (큰 유닛/장군은 hp, 그 외 한 방)
export function damageUnit(u, dmg, dx, dz, power, src) {
  if (!u.alive) return false;
  u.hp -= dmg; u.flash = 1;
  if (u.hp <= 0) return knock(u, dx, dz, power, src);
  // 버티면 밀려남
  u.pos.x += dx * 0.8 * power; u.pos.z += dz * 0.8 * power; u.stun = 0.4;
  return false;
}

// ---------- 타깃 ----------
function nearestEnemy(u, maxD = 70) {
  let best = null, bd = maxD * maxD;
  const list = G.teams[1 - u.team];
  for (let i = 0; i < list.length; i++) {
    const e = list[i], dx = e.pos.x - u.pos.x, dz = e.pos.z - u.pos.z;
    let d = dx * dx + dz * dz;
    if (e.isGeneral) d *= 1.6;
    if (d < bd) { bd = d; best = e; }
  }
  const P = G.player;
  if (u.team === 1 && P && P.alive) {
    const dx = P.pos.x - u.pos.x, dz = P.pos.z - u.pos.z, d = (dx * dx + dz * dz) * 0.8;
    if (d < bd) best = P;
  }
  return best;
}

// ---------- 업데이트 ----------
const near = [];
export function updateUnits(dt) {
  G.teams[0].length = 0; G.teams[1].length = 0;
  for (const u of G.units) if (u.alive) G.teams[u.team].push(u);
  buildGrid();
  const P = G.player;
  const battleOn = G.state === 'play' && G.time > G.startT;
  for (const u of G.units) {
    if (u.state === 'alive') aiUnit(u, dt, battleOn, P);
    else if (u.state === 'fly') flyUnit(u, dt);
    else if (u.state === 'topple') toppleUnit(u, dt);
    else if (u.state === 'dead') deadUnit(u, dt);
    if (u.flash > 0) u.flash = Math.max(0, u.flash - dt * 5);
  }
  // 분리 (겹침 해소)
  for (const u of G.units) {
    if (!u.alive) continue;
    queryRadius(u.pos.x, u.pos.z, u.r, near);
    for (const o of near) {
      if (o === u || o.id < u.id) continue;
      const dx = o.pos.x - u.pos.x, dz = o.pos.z - u.pos.z, d = Math.hypot(dx, dz) || 0.01, min = u.r + o.r;
      if (d < min) {
        const push = (min - d) * 0.5, nx = dx / d, nz = dz / d;
        const wu = o.r / (u.r + o.r), wo = u.r / (u.r + o.r);
        u.pos.x -= nx * push * wu * 2; u.pos.z -= nz * push * wu * 2;
        o.pos.x += nx * push * wo * 2; o.pos.z += nz * push * wo * 2;
      }
    }
  }
  for (const u of G.units) if (u.alive) u.pos.y = groundY(u.pos.x, u.pos.z);
  // 정리
  if (G.units.length > 520) G.units = G.units.filter((u) => u.state !== 'free');
  updateDirector(dt);
}

function aiUnit(u, dt, battleOn, P) {
  const def = u.def, s = u.team === 0 ? -1 : 1;
  u.atkCd -= dt; u.fireCd -= dt; u.retarget -= dt; u.atkT = Math.max(0, u.atkT - dt); u.stun = Math.max(0, u.stun - dt);
  if (u.retarget <= 0 || (u.target && !u.target.alive)) { u.retarget = rand(0.3, 0.6); u.target = nearestEnemy(u); }
  let tx = null, tz = null, spd = def.speed, face = null, wantAttack = false;
  const T = u.target;
  const rout = G.morale[u.team] <= 0;
  const order = u.team === 0 ? G.order : 'charge';
  let dT = 1e9;
  if (T) dT = Math.hypot(T.pos.x - u.pos.x, T.pos.z - u.pos.z);
  if (rout) {
    tx = u.pos.x + (u.pos.x > 0 ? 0.3 : -0.3); tz = s * 150; spd *= 1.25;
    if (Math.abs(u.pos.z) > 128) { u.alive = false; freeUnit(u); return; }
  } else if (!battleOn) {
    tx = u.home.x; tz = u.home.z; spd *= 0.6; face = u.team === 0 ? 0 : Math.PI;
  } else if (u.isGeneral) {
    if (T && dT < 9) wantAttack = true; else { tx = u.home.x; tz = u.home.z; face = u.team === 0 ? 0 : Math.PI; }
  } else if (order === 'hold') {
    if (T && Math.hypot(T.pos.x - u.home.x, T.pos.z - u.home.z) < (def.range ? def.range : 9)) wantAttack = true; else { tx = u.home.x; tz = u.home.z; face = G.orderYaw ?? 0; }
  } else if (order === 'follow' && P) {
    if (T && dT < (def.range ? def.range * 0.8 : 8)) wantAttack = true;
    else {
      const i = u.followIdx, row = Math.floor(i / 12), col = (i % 12) - 5.5;
      const fx = Math.sin(P.yaw), fz = Math.cos(P.yaw);
      const back = 7 + row * 2.2 + (P.kind === 'elephant' ? 3 : 0);
      tx = P.pos.x - fx * back + fz * col * 2.0; tz = P.pos.z - fz * back - fx * col * 2.0;
      spd *= 1.35;
    }
  } else {
    if (T) wantAttack = true; else { tx = u.pos.x; tz = u.pos.z - s * 10; }
  }
  if (wantAttack && T) {
    const reach = def.reach + (T.r || 0.5);
    if (def.range && dT > reach + 2 && dT < def.range) {
      // 원거리 공격
      face = Math.atan2(T.pos.x - u.pos.x, T.pos.z - u.pos.z);
      if (u.fireCd <= 0) {
        u.fireCd = def.fireCd * rand(0.8, 1.4); u.atkT = 0.35;
        throwProjectile(def.proj, u, T);
      }
      if (def.role === 'cav') { tx = u.pos.x + (u.pos.x - T.pos.x) * 0.2; tz = u.pos.z + (u.pos.z - T.pos.z) * 0.2; spd *= 0.35; }
    } else if (dT > reach) {
      tx = T.pos.x; tz = T.pos.z;
      if (dT < 14) spd *= 1.2;
    } else {
      face = Math.atan2(T.pos.x - u.pos.x, T.pos.z - u.pos.z);
      if (u.atkCd <= 0 && u.stun <= 0) meleeAttack(u, T);
    }
  }
  // 이동
  let vx = 0, vz = 0;
  if (tx !== null && u.stun <= 0) {
    const dx = tx - u.pos.x, dz = tz - u.pos.z, d = Math.hypot(dx, dz);
    if (d > 0.4) { const k = Math.min(1, d / 2) * spd; vx = dx / d * k; vz = dz / d * k; }
  }
  const acc = def.role === 'elephant' ? 2.5 : def.role === 'cav' ? 4 : 7;
  u.vel.x = damp(u.vel.x, vx, acc, dt); u.vel.z = damp(u.vel.z, vz, acc, dt);
  u.pos.x += u.vel.x * dt; u.pos.z += u.vel.z * dt;
  const sp = Math.hypot(u.vel.x, u.vel.z);
  if (face === null && sp > 0.3) face = Math.atan2(u.vel.x, u.vel.z);
  if (face !== null) u.yaw = dampAngle(u.yaw, face, def.role === 'elephant' ? 2.5 : 8, dt);
  u.speed = sp;
  u.phase += dt * (sp * (def.role === 'cav' ? 1.1 : 2.6));
  // 코끼리 짓밟기
  u.trampleCd = (u.trampleCd || 0) - dt;
  if (def.role === 'elephant' && sp > 2.5 && u.trampleCd <= 0) {
    queryRadius(u.pos.x, u.pos.z, u.r + 0.5, near);
    for (const o of near) if (o.team !== u.team && o.alive && o.def.role !== 'elephant' && !o.isGeneral && u.trampleCd <= 0) {
      u.trampleCd = 2.6;
      const dx = o.pos.x - u.pos.x, dz = o.pos.z - u.pos.z, d = Math.hypot(dx, dz) || 1;
      knock(o, (dx / d + u.vel.x / sp) * 0.5, (dz / d + u.vel.z / sp) * 0.5, 1.0, 'elephant');
    }
    if (Math.random() < dt * sp * 0.25) dust(u.pos.x, u.pos.y, u.pos.z, 3, 1, 1.5, 1.5);
  }
  if (def.role === 'cav' && sp > 5 && Math.random() < dt * 4) dust(u.pos.x, u.pos.y, u.pos.z, 1, 0.5, 1, 1);
  // 경계
  u.pos.x = clamp(u.pos.x, -150, 150); u.pos.z = clamp(u.pos.z, -150, 150);
}

function meleeAttack(u, T) {
  const def = u.def;
  u.atkCd = def.cd * rand(0.8, 1.35); u.atkT = 0.3;
  if (T.isPlayer) {
    const dmg = def.role === 'elephant' ? (T.kind === 'horse' ? 20 : 30) : def.role === 'general' ? 12 : def.role === 'cav' ? 6 : 3.5;
    T.hurt(dmg, u);
    return;
  }
  const dx = T.pos.x - u.pos.x, dz = T.pos.z - u.pos.z, d = Math.hypot(dx, dz) || 1;
  if (def.role === 'elephant') {
    if (T.def.role === 'elephant' || T.isGeneral) damageUnit(T, 2, dx / d, dz / d, 0.8, 'elephant');
    else if (Math.random() < 0.3) knock(T, dx / d, dz / d, 1.3, 'elephant');
    if (u.rig) u.rig.gore = 1;
    return;
  }
  const big = T.def.role === 'elephant';
  if (Math.random() < def.atk * (big ? 0.3 : 0.09)) {
    if (T.isGeneral || big) damageUnit(T, 1, dx / d, dz / d, 0.3, 'ai');
    else { T.hp -= 1; T.flash = 1; if (T.hp <= 0) knock(T, dx / d, dz / d, 0.55, 'ai'); }
    if (nearCam(u.pos, 30)) { sparks(T.pos.x, T.pos.y + 1.2, T.pos.z, 4, 5, '#ffe0a0', 3); sfx.allyHit(); }
  } else if (nearCam(u.pos, 22) && Math.random() < 0.35) { sparks(T.pos.x - dx / d * 0.4, T.pos.y + 1.1, T.pos.z - dz / d * 0.4, 3, 4, '#ffffff', 3); sfx.clang(); }
}
export function nearCam(p, d) { const c = G.camera.position; return (c.x - p.x) ** 2 + (c.z - p.z) ** 2 < d * d * 4; }

function flyUnit(u, dt) {
  u.flyT += dt;
  const b = u.body;
  const t = b.translation(), r = b.rotation(), lv = b.linvel();
  u.center.set(t.x, t.y, t.z); u.quat.set(r.x, r.y, r.z, r.w);
  const sp = Math.hypot(lv.x, lv.y, lv.z);
  if (sp > 9 && Math.random() < 0.12) dust(t.x, t.y, t.z, 1, 0.1, 0.2, 0.8, '#d8c49a');
  const gy = groundY(t.x, t.z);
  if (!u.landed && u.flyT > 0.25 && t.y - gy < u.hc + 0.4 && lv.y > -2) {
    u.landed = true;
    dust(t.x, gy, t.z, 3, 1.0, 1.4, 1.5);
    if (nearCam(u.center, 35)) sfx.land(0.6);
  }
  if ((u.flyT > 1.3 && sp < 0.8) || u.flyT > 5 || t.y < gy - 5) toDead(u);
}
function toppleUnit(u, dt) {
  u.flyT += dt;
  const k = Math.min(1, u.flyT / 0.9);
  if (u.rig) {
    u.rig.root.rotation.z = u.topDir * (k * k) * 1.45;
    u.rig.pivot.position.y = 0;
    if (u.flyT > 0.85 && !u.landed) { u.landed = true; dust(u.pos.x, u.pos.y, u.pos.z, 26, 3.2, 3, 3); smoke(u.pos.x, u.pos.y + 1, u.pos.z, 4); sfx.land(1.4); if (nearCam(u.pos, 30)) shake(0.35); }
  }
  if (u.flyT > 3) { u.state = 'dead'; u.deadT = 1.5; }
}
function deadUnit(u, dt) {
  u.deadT += dt;
  if (u.deadT > 4.2) freeUnit(u);
}

// ---------- 증원 / 군 지휘 ----------
function updateDirector(dt) {
  if (G.state !== 'play') return;
  for (let t = 0; t < 2; t++) {
    if (G.morale[t] <= 0 || army.reserve[t] <= 0) continue;
    army.spawnT[t] -= dt;
    if (army.spawnT[t] > 0) continue;
    army.spawnT[t] = 5;
    if (G.teams[t].length > army.startCount[t] * 0.85) continue;
    const f = t === 0 ? G.faction : enemyOf(G.faction), C = COMP[f], s = t === 0 ? -1 : 1, yaw = t === 0 ? 0 : Math.PI;
    const key = pick(C.reserve), n = Math.min(10, army.reserve[t]);
    const cx = rand(-30, 30);
    for (let i = 0; i < n; i++) {
      const u = makeUnit(key, t, cx + (i % 5 - 2) * 1.8, s * (96 + Math.floor(i / 5) * 1.8), yaw);
      if (u) { u.home.set(u.pos.x, 0, s * 40); u.followIdx = G.units.length % 36; }
    }
    army.reserve[t] -= n;
    if (t === 0) G.events.push({ type: 'reinforce', team: t, n });
  }
}

export function setOrder(o) {
  G.order = o;
  const P = G.player;
  let i = 0;
  for (const u of G.teams[0]) {
    if (u.isGeneral) continue;
    if (o === 'hold') u.home.set(u.pos.x, 0, u.pos.z);
    u.followIdx = i++;
    u.retarget = 0;
  }
  G.orderYaw = P ? P.yaw : 0;
}

// ---------- 렌더 동기화 ----------
const _hip = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
export function renderUnits(t) {
  for (const T of Object.values(types)) { T.dirty = false; }
  for (const u of G.units) {
    if (u.state === 'free') continue;
    if (u.rig) { renderRig(u, t); continue; }
    const I = u.inst, nl = I.hips.length;
    let sink = 0;
    if (u.state === 'alive') {
      const bob = Math.abs(Math.sin(u.phase)) * 0.07 * Math.min(1, u.speed || 0);
      const lean = u.atkT > 0 ? Math.sin((u.atkT / 0.3) * Math.PI) * 0.35 : (u.speed > 4 ? 0.1 : 0);
      _q.setFromEuler(_e.set(lean, u.yaw, 0, 'YXZ'));
      _m.compose(_v.set(u.pos.x, u.pos.y + bob, u.pos.z), _q, _s);
      I.body.setMatrixAt(u.slot, _m);
      const amp = Math.min(1, (u.speed || 0) / 2) * (I.quad ? 0.55 : 0.6);
      for (let k = 0; k < nl; k++) {
        const ph = I.quad ? (k === 0 || k === 3 ? 0 : Math.PI) : (k === 0 ? 0 : Math.PI);
        const h = I.hips[k];
        _q.setFromEuler(_e.set(Math.sin(u.phase + ph) * amp, 0, 0));
        _m2.compose(_hip.set(h[0], h[1], h[2]), _q, _s);
        _m2.premultiply(_m);
        I.legs.setMatrixAt(u.slot * nl + k, _m2);
      }
    } else {
      if (u.state === 'dead') sink = Math.max(0, u.deadT - 2.6) * 1.1;
      _m.compose(_v.set(u.center.x, u.center.y - sink, u.center.z), u.quat, _s);
      _m2.makeTranslation(0, -u.hc, 0); _m.multiply(_m2);
      I.body.setMatrixAt(u.slot, _m);
      for (let k = 0; k < nl; k++) {
        const h = I.hips[k];
        const fl = u.state === 'fly' ? Math.sin(t * 22 + k * 2) * 0.7 : 0.3;
        _q.setFromEuler(_e.set(fl, 0, (k % 2 ? 1 : -1) * 0.3));
        _m2.compose(_hip.set(h[0], h[1], h[2]), _q, _s);
        _m2.premultiply(_m);
        I.legs.setMatrixAt(u.slot * nl + k, _m2);
      }
    }
    const f = u.flash;
    I.body.setColorAt(u.slot, _c.setRGB(1 + f * 2.2, 1 + f * 1.8, 1 + f * 1.4));
    I.dirty = true;
  }
  for (const T of Object.values(types)) {
    T.body.instanceMatrix.needsUpdate = true; T.legs.instanceMatrix.needsUpdate = true;
    if (T.body.instanceColor) T.body.instanceColor.needsUpdate = true;
  }
}
function renderRig(u, t) {
  const R = u.rig;
  if (u.state === 'alive' || u.state === 'topple') {
    R.root.position.set(u.pos.x, u.pos.y, u.pos.z);
    R.root.rotation.y = u.yaw;
    if (u.state === 'alive') {
      R.gore = Math.max(0, R.gore - 0.05);
      R.animate(1 / 60, u.speed || 0, t);
    }
  } else if (u.state === 'fly' || u.state === 'dead') {
    if (u.def.role === 'elephant') { R.root.position.y = u.pos.y - Math.max(0, u.deadT - 2.6) * 1.5; return; }
    const sink = u.state === 'dead' ? Math.max(0, u.deadT - 2.6) * 1.1 : 0;
    R.root.quaternion.copy(u.quat);
    _v.set(0, -u.hc, 0).applyQuaternion(u.quat);
    R.root.position.set(u.center.x + _v.x, u.center.y + _v.y - sink, u.center.z + _v.z);
    R.animate(1 / 60, 14, t);
  }
  // 피격 플래시: 장군/코끼리는 스케일 펄스
  const k = 1 + u.flash * 0.08;
  const base = u.def.role === 'elephant' ? 0.92 : 1.15;
  R.root.scale.setScalar(base * k);
}
