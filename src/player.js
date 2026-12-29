// 플레이어: 전투 코끼리(한니발) / 누미디아 기병(스키피오) — 이동, 창, 활 조준/발사, 필살기
import * as THREE from 'three';
import { G, rand, clamp, damp, dampAngle, angDiff } from './ctx.js';
import { buildPlayerRig } from './models.js';
import { groundY } from './world.js';
import { queryRadius, knock } from './units.js';
import { hitArc, hitRadius, firePlayer, ballistic, simulateArc } from './combat.js';
import { dust, sparks, impact, ring, smoke, floatText, shake, flash, kick, hitstop, juice, fire } from './fx.js';
import { sfx } from './audio.js';
import { pad, BTN } from './pad.js';

const CFG = {
  elephant: { maxHp: 760, walk: 7.5, run: 12.5, back: 3, turn: 1.75, accel: 3.2, r: 2.5, height: 6.6, reach: 7.2, half: 1.1, spearCd: 0.6, power: 1.55, dmgBig: 4,
    bowCd: 0.75, ammo: 12, ammoRegen: 0.8, trample: 8.5, trampleR: 2.9, riderY: 6.6, aimSlow: 0.6 },
  horse: { maxHp: 480, walk: 10.5, run: 19.5, back: 4, turn: 2.7, accel: 6, r: 1.25, height: 3.4, reach: 5.4, half: 0.72, spearCd: 0.36, power: 1.15, dmgBig: 2,
    bowCd: 0.24, ammo: 26, ammoRegen: 2.4, trample: 13.5, trampleR: 1.7, riderY: 3.0, aimSlow: 0.85 },
};

let scene, aimLine, aimRing, aimPts = [];
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _t = new THREE.Vector3();
const near = [];

export function initPlayerFX(sc) {
  scene = sc;
  const g = new THREE.BufferGeometry().setFromPoints(new Array(48).fill(0).map(() => new THREE.Vector3()));
  aimLine = new THREE.Line(g, new THREE.LineDashedMaterial({ color: new THREE.Color('#ffe9a8').multiplyScalar(2.2), dashSize: 0.7, gapSize: 0.45, transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false }));
  aimLine.frustumCulled = false; aimLine.visible = false; aimLine.renderOrder = 8;
  const rg = new THREE.RingGeometry(1.2, 1.55, 36); rg.rotateX(-Math.PI / 2);
  aimRing = new THREE.Mesh(rg, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false }));
  const cross = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 2.6).rotateX(-Math.PI / 2), aimRing.material); aimRing.add(cross);
  const cross2 = cross.clone(); cross2.rotation.y = Math.PI / 2; aimRing.add(cross2);
  aimRing.visible = false; aimRing.renderOrder = 8;
  scene.add(aimLine, aimRing);
}

export function createPlayer(faction) {
  if (G.player) scene.remove(G.player.rig.root);
  const kind = faction === 'carthage' ? 'elephant' : 'horse';
  const cfg = CFG[kind];
  const rig = buildPlayerRig(faction);
  scene.add(rig.root);
  const P = {
    isPlayer: true, kind, cfg, rig, team: 0, alive: true,
    pos: new THREE.Vector3(0, 0, kind === 'elephant' ? -15 : -18), yaw: 0, speed: 0, vel: new THREE.Vector3(),
    hp: cfg.maxHp, maxHp: cfg.maxHp, r: cfg.r, height: cfg.height,
    weapon: 'spear', aiming: false, quoteT: 0, aimDist: 26, aimOff: 0, aimTarget: new THREE.Vector3(), lock: null, mouseAim: null,
    special: 0, specialT: -1, stamina: 100, charging: false,
    atkT: 0, atkHit: true, atkCd: 0, fireCd: 0, ammo: cfg.ammo, ammoF: cfg.ammo,
    lastHurt: -10, hurtFlash: 0, deadT: 0, stepPhase: 0, knockV: new THREE.Vector3(), invuln: 0,
    hurt(dmg, src) { hurtPlayer(P, dmg, src); },
  };
  P.pos.y = groundY(P.pos.x, P.pos.z);
  G.player = P;
  syncRig(P, 0, 0);
  return P;
}

function hurtPlayer(P, dmg, src) {
  if (!P.alive || P.invuln > 0 || G.state !== 'play') return;
  P.hp -= dmg; P.lastHurt = G.time; P.hurtFlash = 1;
  juice.lowhp = Math.max(juice.lowhp, 0.6);
  shake(Math.min(0.35, 0.05 + dmg * 0.008));
  sfx.hurt();
  if (src && src.def && src.def.role === 'elephant') {
    const dx = P.pos.x - src.pos.x, dz = P.pos.z - src.pos.z, d = Math.hypot(dx, dz) || 1;
    P.knockV.set(dx / d * 9, 0, dz / d * 9); flash(0.3, '#ff4030');
  }
  if (P.hp <= 0) {
    P.hp = 0; P.alive = false; P.deadT = 0;
    if (P.kind === 'elephant') sfx.trumpet(1); else sfx.neigh();
    G.events.push({ type: 'playerDown' });
  }
}

function setWeapon(P, w) {
  if (P.weapon === w) return;
  P.weapon = w;
  if (w === 'spear') P.aiming = false;
  sfx.switchW();
  G.events.push({ type: 'weapon', w });
}

// ---------- 메인 업데이트 ----------
export function updatePlayer(dt, input) {
  const P = G.player; if (!P) return;
  const C = P.cfg;
  const t = G.time;
  P.invuln = Math.max(0, P.invuln - dt);
  P.hurtFlash = Math.max(0, P.hurtFlash - dt * 3);
  if (!P.alive) { P.deadT += dt; P.speed = damp(P.speed, 0, 3, dt); syncRig(P, dt, t); return; }
  const canAct = G.state === 'play';
  // ---- 무기 전환 / 조준 ----
  if (canAct) {
    if (input.pressed('KeyJ')) setWeapon(P, P.weapon === 'spear' ? 'bow' : 'spear');
    if (input.pressed('Quote')) {
      if (P.weapon !== 'bow') { setWeapon(P, 'bow'); P.aiming = true; }
      else P.aiming = !P.aiming;
      P.quoteT = 0;
      if (P.aiming) { sfx.aim(); P.aimDist = P.lock ? P.aimDist : 26; P.aimOff = 0; }
    }
    // 패드: LT를 누르고 있는 동안 조준
    if (pad.pressed(BTN.LT)) {
      setWeapon(P, 'bow');
      if (!P.aiming) { P.aiming = true; sfx.aim(); P.aimDist = 26; P.aimOff = 0; }
    } else if (pad.released(BTN.LT)) P.aiming = false;
    if (input.down('Quote')) { P.quoteT += dt; } else { if (P.quoteT > 0.35 && P.aiming) P.aiming = false; P.quoteT = 0; }
  }
  // ---- 이동 ----
  let fwd = canAct ? (input.down('KeyW') ? 1 : 0) - (input.down('KeyS') ? 1 : 0) : 0;
  let turn = canAct ? (input.down('KeyA') ? 1 : 0) - (input.down('KeyD') ? 1 : 0) : 0;
  if (canAct && !fwd && !turn && (pad.lx || pad.ly)) {
    // 스틱: 기울인 만큼 속도/회전. 옆으로 밀면 달리면서 돌고, 조준 중에는 제자리에서 돈다
    const m = Math.min(1, Math.hypot(pad.lx, pad.ly));
    turn = -pad.lx;
    fwd = pad.ly > 0.5 && Math.abs(pad.lx) < 0.8 ? -m : P.aiming ? -pad.ly : pad.ly > 0.5 ? 0 : m;
  }
  const wantRun = canAct && (input.down('ShiftLeft') || input.down('ShiftRight') || pad.down(BTN.A) || pad.down(BTN.LB)) && fwd > 0 && P.stamina > 5;
  P.charging = wantRun && P.speed > C.walk * 0.9;
  if (wantRun) P.stamina = Math.max(0, P.stamina - dt * (P.kind === 'elephant' ? 20 : 16));
  else P.stamina = Math.min(100, P.stamina + dt * 16);
  let target = fwd > 0 ? (wantRun ? C.run : C.walk * fwd) : C.back * fwd;
  if (P.aiming) target *= C.aimSlow;
  if (P.specialT >= 0 && P.kind === 'elephant') target = 0;
  P.speed = damp(P.speed, target, target === 0 ? C.accel * 1.4 : C.accel, dt);
  const turnRate = C.turn * (1 - Math.min(0.45, Math.abs(P.speed) / C.run * 0.45)) * (P.aiming ? 0.8 : 1);
  P.yaw += turn * turnRate * dt;
  P.turnV = turn;
  const fx = Math.sin(P.yaw), fz = Math.cos(P.yaw);
  P.vel.set(fx * P.speed + P.knockV.x, 0, fz * P.speed + P.knockV.z);
  P.knockV.multiplyScalar(Math.exp(-dt * 4));
  P.pos.x = clamp(P.pos.x + P.vel.x * dt, -138, 138);
  P.pos.z = clamp(P.pos.z + P.vel.z * dt, -124, 124);
  P.pos.y = groundY(P.pos.x, P.pos.z);

  // ---- 발걸음 ----
  const ph = Math.floor(P.rig.phase / Math.PI);
  if (ph !== P.stepPhase && Math.abs(P.speed) > 1) {
    P.stepPhase = ph;
    if (P.kind === 'elephant') { sfx.stomp(); dust(P.pos.x + rand(-1, 1), P.pos.y, P.pos.z + rand(-1, 1), 5, 1, 1.4, 2.2); shake(0.035 + (P.charging ? 0.04 : 0)); }
    else { sfx.hoof(); if (Math.abs(P.speed) > 8) dust(P.pos.x - fx * 1.2, P.pos.y, P.pos.z - fz * 1.2, 2, 0.6, 1, 1.4); }
  }
  if (P.charging) { kick(P.kind === 'elephant' ? 1.2 : 2); if (Math.random() < dt * 20) dust(P.pos.x - fx * 2, P.pos.y, P.pos.z - fz * 2, 2, 1, 1.5, 1.8); }

  // ---- 충돌 / 짓밟기 ----
  queryRadius(P.pos.x, P.pos.z, C.trampleR + 0.4, near);
  const spd = Math.abs(P.speed);
  for (const u of near.slice()) {
    if (!u.alive) continue;
    let dx = u.pos.x - P.pos.x, dz = u.pos.z - P.pos.z; const d = Math.hypot(dx, dz) || 0.1; dx /= d; dz /= d;
    const front = dx * fx + dz * fz;
    const min = P.r + u.r * 0.6;
    if (u.team === 1 && spd > C.trample && front > -0.2 && u.def.role !== 'elephant' && !u.isGeneral) {
      const pw = (P.kind === 'elephant' ? 1.0 : 0.9) + spd / C.run * 0.8;
      knock(u, dx * 0.5 + fx * 0.8 * Math.sign(P.speed), dz * 0.5 + fz * 0.8 * Math.sign(P.speed), pw, 'player');
      impact(u.pos.x, u.pos.y + 1.2, u.pos.z, 2.6, '#fff4c8', 4);
      if (P.kind === 'horse') P.speed *= 0.97;
      continue;
    }
    if (d < min) {
      const push = min - d;
      if (u.def.role === 'elephant') { P.pos.x -= dx * push * 0.5; P.pos.z -= dz * push * 0.5; u.pos.x += dx * push * 0.5; u.pos.z += dz * push * 0.5; }
      else { u.pos.x += dx * push; u.pos.z += dz * push; }
    }
  }

  // ---- 공격 ----
  P.atkCd -= dt; P.fireCd -= dt; P.atkT = Math.max(0, P.atkT - dt);
  P.ammoF = Math.min(C.ammo, P.ammoF + C.ammoRegen * dt); P.ammo = Math.floor(P.ammoF);
  if (canAct && P.specialT < 0) {
    const sp = input.pressed('Space') || input.down('Space');
    if (sp && P.weapon === 'spear' && P.atkCd <= 0) spearAttack(P);
    else if (sp && P.weapon === 'bow' && P.fireCd <= 0) {
      if (P.ammo >= 1) bowShot(P);
      else if (input.pressed('Space')) { sfx.empty(); G.events.push({ type: 'toast', text: '화살이 부족합니다! 잠시 후 보충됩니다' }); }
    }
    if (input.pressed('KeyQ')) {
      if (P.special >= 100) startSpecial(P);
      else { sfx.empty(); G.events.push({ type: 'toast', text: `필살기 게이지 ${Math.floor(P.special)}% — 적을 더 날려버리세요!` }); }
    }
  }
  if (P.atkT > 0 && !P.atkHit && P.atkT < 0.3) doSpearHit(P);
  updateSpecial(P, dt);
  updateAim(P, dt, input);

  // ---- 회복 ----
  if (t - P.lastHurt > 4.5) P.hp = Math.min(P.maxHp, P.hp + P.maxHp * 0.022 * dt);
  syncRig(P, dt, t);
}

function spearAttack(P) {
  const C = P.cfg;
  P.atkCd = C.spearCd; P.atkT = 0.42; P.atkHit = false;
  P.rig.gore = 1;
  if (P.kind === 'elephant') sfx.heavySwing(); else sfx.swing(1);
}
function doSpearHit(P) {
  P.atkHit = true;
  const C = P.cfg, fx = Math.sin(P.yaw), fz = Math.cos(P.yaw);
  const o = _v.set(P.pos.x + fx * (P.kind === 'elephant' ? 1.8 : 0.8), P.pos.y, P.pos.z + fz * (P.kind === 'elephant' ? 1.8 : 0.8));
  const chargeBonus = P.charging ? 1.35 : 1 + Math.abs(P.speed) / C.run * 0.25;
  const n = hitArc(o, P.yaw, C.reach, C.half, C.power * chargeBonus, C.dmgBig, 'player', P.vel);
  if (n > 0) {
    shake(0.12 + Math.min(0.3, n * 0.04));
    if (n >= 3) floatText(_w.set(P.pos.x + fx * 4, P.pos.y + 4, P.pos.z + fz * 4), `${n}명 동시 타격!`, 'multi', 1.1);
    if (P.charging) floatText(_w.set(P.pos.x + fx * 3, P.pos.y + 5, P.pos.z + fz * 3), '돌격!', 'big', 0.8);
    hitstop(0.06);
  }
  // 휘두름 궤적
  const yaw = P.yaw;
  for (let i = -3; i <= 3; i++) {
    const a = yaw + i * C.half / 3, r = C.reach * 0.8;
    sparks(P.pos.x + Math.sin(a) * r, P.pos.y + (P.kind === 'elephant' ? 2.2 : 1.6), P.pos.z + Math.cos(a) * r, 1, 2, '#fff1c0', 2);
  }
  dust(o.x + fx * 2, o.y, o.z + fz * 2, 4, 1.2, 1, 1.6);
}

// 조준점 계산 (마우스 지면 좌표 또는 키보드 거리/좌우)
function updateAim(P, dt, input) {
  const show = P.alive && P.weapon === 'bow' && P.aiming && G.state === 'play';
  aimLine.visible = aimRing.visible = show;
  if (!show) { P.lock = null; return; }
  if (input.down('ArrowUp')) P.aimDist = clamp(P.aimDist + 22 * dt, 8, 62);
  if (input.down('ArrowDown')) P.aimDist = clamp(P.aimDist - 22 * dt, 8, 62);
  if (input.down('ArrowLeft')) P.aimOff = clamp(P.aimOff + 1.4 * dt, -1.2, 1.2);
  if (input.down('ArrowRight')) P.aimOff = clamp(P.aimOff - 1.4 * dt, -1.2, 1.2);
  if (pad.rx || pad.ry) {
    P.aimDist = clamp(P.aimDist - pad.ry * 30 * dt, 8, 62);
    P.aimOff = clamp(P.aimOff - pad.rx * 1.5 * dt, -1.2, 1.2);
  }
  let tx, tz;
  if (P.mouseAim) {
    tx = P.mouseAim.x; tz = P.mouseAim.z;
    const dx = tx - P.pos.x, dz = tz - P.pos.z, d = Math.hypot(dx, dz);
    if (d > 62) { tx = P.pos.x + dx / d * 62; tz = P.pos.z + dz / d * 62; }
  } else {
    const a = P.yaw + P.aimOff;
    tx = P.pos.x + Math.sin(a) * P.aimDist; tz = P.pos.z + Math.cos(a) * P.aimDist;
  }
  // 소프트 락온
  queryRadius(tx, tz, 4.5, near);
  let best = null, bd = 1e9;
  for (const u of near) if (u.team === 1 && u.alive) { const d = (u.pos.x - tx) ** 2 + (u.pos.z - tz) ** 2 - (u.isGeneral || u.def.role === 'elephant' ? 12 : 0); if (d < bd) { bd = d; best = u; } }
  P.lock = best;
  if (best) { tx = best.pos.x; tz = best.pos.z; }
  P.aimTarget.set(tx, groundY(tx, tz) + (best ? 1.1 : 0), tz);
  // 궤적 미리보기
  const from = riderPos(P, _t);
  const fl = flightTime(from, P.aimTarget);
  const v = ballistic(from, P.aimTarget, fl);
  simulateArc(from, v, aimPts, 46, fl / 40);
  const arr = aimLine.geometry.attributes.position.array;
  for (let i = 0; i < 48; i++) { const p = aimPts[Math.min(i, aimPts.length - 1)]; arr[i * 3] = p.x; arr[i * 3 + 1] = p.y; arr[i * 3 + 2] = p.z; }
  aimLine.geometry.attributes.position.needsUpdate = true;
  aimLine.computeLineDistances();
  aimRing.position.set(tx, groundY(tx, tz) + 0.2, tz);
  const pulse = 1 + Math.sin(G.time * 10) * 0.08;
  aimRing.scale.setScalar((best ? 1.0 : 1.4) * pulse);
  aimRing.rotation.y += dt * 2;
  aimRing.material.color.set(best ? '#ff5a3a' : '#ffe9a8').multiplyScalar(2.4);
  aimLine.material.color.set(best ? '#ff8a6a' : '#ffe9a8').multiplyScalar(2.2);
}
function riderPos(P, out) { return out.set(P.pos.x + Math.sin(P.yaw) * 0.6, P.pos.y + P.cfg.riderY, P.pos.z + Math.cos(P.yaw) * 0.6); }
function flightTime(a, b) { return clamp(Math.hypot(b.x - a.x, b.z - a.z) / 40, 0.28, 1.45); }

function bowShot(P) {
  const C = P.cfg;
  P.fireCd = C.bowCd; P.ammoF -= 1; P.atkT = 0.25;
  let target;
  if (P.aiming) target = P.aimTarget.clone();
  else {
    // 빠른 사격: 전방 원뿔에서 가장 가까운 적 자동 조준
    let best = null, bd = 48 * 48;
    const fx = Math.sin(P.yaw), fz = Math.cos(P.yaw);
    for (const u of G.teams[1]) {
      const dx = u.pos.x - P.pos.x, dz = u.pos.z - P.pos.z, d2 = dx * dx + dz * dz;
      if (d2 > bd || d2 < 4) continue;
      const d = Math.sqrt(d2); if ((dx * fx + dz * fz) / d < 0.72) continue;
      bd = d2; best = u;
    }
    target = best ? new THREE.Vector3(best.pos.x, best.pos.y + 1.1, best.pos.z) : new THREE.Vector3(P.pos.x + fx * 30, 0, P.pos.z + fz * 30).setY(groundY(P.pos.x + fx * 30, P.pos.z + fz * 30));
  }
  const from = riderPos(P, new THREE.Vector3());
  const fl = flightTime(from, target);
  // 목표 이동 보정
  if (P.lock && P.aiming) { target.x += P.lock.vel.x * fl; target.z += P.lock.vel.z * fl; }
  if (P.kind === 'elephant') {
    const dx = target.x - from.x, dz = target.z - from.z, d = Math.hypot(dx, dz) || 1, px = -dz / d, pz = dx / d;
    for (let i = -1; i <= 1; i++) {
      const tt = target.clone(); tt.x += px * i * 2.4; tt.z += pz * i * 2.4;
      firePlayer('fire', from, ballistic(from, tt, fl * (1 + i * 0.03)), { dmg: 2, splash: 1.9, power: 1.0 });
    }
    sfx.fireBow();
    fire(from.x, from.y, from.z, 6, 0.3);
  } else {
    firePlayer('arrow', from, ballistic(from, target, fl), { dmg: 2, pierce: 1, power: 1.0 });
    sfx.bow();
  }
  kick(0.8);
}

// ---------- 필살기 ----------
function startSpecial(P) {
  P.special = 0; P.specialT = 0; P.invuln = 1.6; P.specialDone = false;
  G.events.push({ type: 'special', kind: P.kind });
  if (P.kind === 'elephant') sfx.trumpet(1.3); else sfx.neigh();
  hitstop(0.05);
}
function updateSpecial(P, dt) {
  if (P.specialT < 0) { P.rig.rear = damp(P.rig.rear, 0, 6, dt); return; }
  P.specialT += dt;
  const T = P.specialT, fx = Math.sin(P.yaw), fz = Math.cos(P.yaw);
  if (P.kind === 'elephant') {
    // 앞발 들기 → 내려찍기
    P.rig.rear = T < 0.6 ? Math.sin((T / 0.6) * Math.PI / 2) : Math.max(0, 1 - (T - 0.6) * 7);
    if (T >= 0.68 && !P.specialDone) {
      P.specialDone = true;
      const c = _v.set(P.pos.x + fx * 2.5, P.pos.y, P.pos.z + fz * 2.5);
      ring(c.x, c.y, c.z, 1, 16, 0.6, '#ffd27a', 4);
      ring(c.x, c.y, c.z, 0.5, 10, 0.45, '#ffffff', 5);
      dust(c.x, c.y, c.z, 60, 7, 3, 3.5);
      impact(c.x, c.y + 1, c.z, 14, '#fff4c8', 3);
      sfx.quake(); shake(1); flash(0.5, '#fff1d0'); hitstop(0.14); kick(6);
      juice.chroma = 1.4;
      const n = hitRadius(c, 11, 2.1, 6, 'player', 0);
      if (n > 0) floatText(_w.set(c.x, c.y + 6, c.z), `대지 진동! ${n}명`, 'big', 1.4);
    }
    if (T > 1.0) P.specialT = -1;
  } else {
    // 질풍 투창: 앞쪽 지역에 투창 비
    P.rig.rear = T < 0.4 ? Math.sin((T / 0.4) * Math.PI / 2) : Math.max(0, 1 - (T - 0.4) * 3);
    if (!P.stormC) P.stormC = new THREE.Vector3();
    if (T < dt * 1.5) {
      if (P.aiming) P.stormC.copy(P.aimTarget); else P.stormC.set(P.pos.x + fx * 22, 0, P.pos.z + fz * 22);
      ring(P.stormC.x, groundY(P.stormC.x, P.stormC.z), P.stormC.z, 9, 10, 1.4, '#ff6a40', 3);
      P.stormN = 0;
    }
    const want = Math.floor(clamp((T - 0.3) / 1.1, 0, 1) * 14);
    while (P.stormN < want) {
      P.stormN++;
      const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * 8.5;
      const to = new THREE.Vector3(P.stormC.x + Math.cos(a) * r, 0, P.stormC.z + Math.sin(a) * r); to.y = groundY(to.x, to.z) + 0.6;
      const from = new THREE.Vector3(P.pos.x + rand(-3, 3), P.pos.y + 16 + rand(0, 6), P.pos.z + rand(-3, 3));
      firePlayer('javelin', from, ballistic(from, to, rand(0.55, 0.8)), { dmg: 3, splash: 2.0, power: 1.3 });
      if (P.stormN % 3 === 0) sfx.javelin();
    }
    if (T > 1.8) P.specialT = -1;
  }
}

// ---------- 리그 동기화 ----------
function syncRig(P, dt, t) {
  const R = P.rig;
  R.root.position.copy(P.pos);
  R.root.rotation.y = P.yaw;
  if (!P.alive) {
    const k = Math.min(1, P.deadT / 1.0);
    R.root.rotation.z = k * k * 1.4;
    R.animate(dt, 0, t);
    return;
  }
  R.root.rotation.z = damp(R.root.rotation.z, -(P.turnV || 0) * Math.min(1, Math.abs(P.speed) / P.cfg.run) * (P.kind === 'horse' ? 0.12 : 0.04), 6, dt);
  R.gore = Math.max(0, R.gore - dt * 3.2);
  R.animate(dt, P.speed, t);
  const rd = R.rider;
  if (rd) {
    rd.spear.visible = P.weapon === 'spear';
    rd.bow.visible = P.weapon === 'bow';
    if (P.weapon === 'spear') {
      const a = P.atkT > 0 ? 1 - P.atkT / 0.42 : 1;
      const th = P.atkT > 0 ? (a < 0.3 ? -0.9 * (a / 0.3) : -0.9 + (a - 0.3) / 0.7 * (P.kind === 'elephant' ? 1.6 : 1.25)) : -0.45;
      rd.arm.rotation.x = damp(rd.arm.rotation.x, th, 30, dt);
      rd.arm.rotation.y = damp(rd.arm.rotation.y, P.atkT > 0 ? -0.25 : 0, 20, dt);
      rd.spear.position.z = 0.32 + (P.atkT > 0 && a > 0.3 ? Math.sin((a - 0.3) / 0.7 * Math.PI) * 0.8 : 0);
      rd.g.rotation.y = damp(rd.g.rotation.y, 0, 8, dt);
    } else {
      rd.arm.rotation.x = damp(rd.arm.rotation.x, -1.2, 12, dt);
      let ay = 0;
      if (P.aiming) { const a = Math.atan2(P.aimTarget.x - P.pos.x, P.aimTarget.z - P.pos.z); ay = clamp(angDiff(P.yaw, a), -1.3, 1.3); }
      rd.g.rotation.y = damp(rd.g.rotation.y, ay, 10, dt);
      rd.bow.rotation.x = P.aiming ? -0.25 : 0.2;
      rd.arrow.visible = P.fireCd < 0.05;
    }
  }
}
export function hideAim() { if (aimLine) aimLine.visible = aimRing.visible = false; }
