// 모델: 보병/기병 인스턴스 지오메트리, 플레이어(코끼리/누미디아 기병) 리그, 장군 리그
import * as THREE from 'three';
import { part, merge, limb, toon, toonMesh, metal } from './toon.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const VC = { vc: true };
const BRONZE = '#d9a441', IRON = '#b9c0c8', GOLD = '#ffcf4a', WOOD = '#7a5532', IVORY = '#f3ead2';
const SKINS = ['#c98d5e', '#b07a4f', '#d9a06e', '#8f5f3c'];

// ============ 보병 ============
// o: { tunic, tunic2, skin, helm:'roman'|'montefortino'|'hair'|'hood'|'band'|'cap', crest, shield:'scutum'|'round'|'oval'|'parma'|'none', shieldCol, emblem, weapon:'sword'|'spear'|'javelin'|'sling', mail }
export function soldierGeo(o) {
  const b = [], m = [];
  const sk = o.skin || SKINS[0];
  // 몸통 + 치마
  b.push(part(new THREE.CylinderGeometry(0.24, 0.29, 0.62, 8), o.tunic, 0, 1.22, 0));
  b.push(part(new THREE.CylinderGeometry(0.3, 0.38, 0.32, 8), o.tunic2 || o.tunic, 0, 0.88, 0));
  if (o.mail) m.push(part(new THREE.CylinderGeometry(0.25, 0.29, 0.44, 8), o.mail, 0, 1.3, 0));
  b.push(part(new THREE.BoxGeometry(0.5, 0.07, 0.36), '#6a4a2a', 0, 1.0, 0)); // 허리띠
  // 머리
  b.push(part(new THREE.SphereGeometry(0.18, 10, 8), sk, 0, 1.73, 0.01));
  b.push(part(new THREE.BoxGeometry(0.05, 0.05, 0.05), '#2a1a10', 0.07, 1.75, 0.17));
  b.push(part(new THREE.BoxGeometry(0.05, 0.05, 0.05), '#2a1a10', -0.07, 1.75, 0.17));
  switch (o.helm) {
    case 'roman':
      m.push(part(new THREE.SphereGeometry(0.205, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.55), BRONZE, 0, 1.76, 0));
      m.push(part(new THREE.BoxGeometry(0.42, 0.04, 0.12), BRONZE, 0, 1.68, -0.15));
      b.push(part(new THREE.BoxGeometry(0.06, 0.32, 0.36), o.crest || '#b81d22', 0, 2.06, -0.02));
      b.push(part(new THREE.BoxGeometry(0.06, 0.28, 0.06), '#1a1a1a', 0.08, 2.05, 0));
      break;
    case 'montefortino':
      m.push(part(new THREE.ConeGeometry(0.22, 0.34, 10), BRONZE, 0, 1.92, 0));
      m.push(part(new THREE.SphereGeometry(0.05, 6, 4), BRONZE, 0, 2.1, 0));
      b.push(part(new THREE.BoxGeometry(0.05, 0.2, 0.2), o.crest || '#e8e0c8', 0, 2.17, -0.02));
      break;
    case 'hair':
      b.push(part(new THREE.SphereGeometry(0.2, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.5), o.hairCol || '#d9a441', 0, 1.78, -0.02));
      b.push(part(new THREE.BoxGeometry(0.3, 0.25, 0.1), o.hairCol || '#d9a441', 0, 1.65, -0.16));
      b.push(part(new THREE.BoxGeometry(0.2, 0.04, 0.04), o.hairCol || '#d9a441', 0, 1.67, 0.19));
      break;
    case 'hood':
      b.push(part(new THREE.SphereGeometry(0.22, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.6), '#7a5a3a', 0, 1.76, -0.02));
      b.push(part(new THREE.ConeGeometry(0.06, 0.14, 4), '#7a5a3a', 0.12, 1.98, 0.02));
      b.push(part(new THREE.ConeGeometry(0.06, 0.14, 4), '#7a5a3a', -0.12, 1.98, 0.02));
      b.push(part(new THREE.BoxGeometry(0.34, 0.4, 0.08), '#6a4a2e', 0, 1.42, -0.27));
      break;
    case 'band':
      b.push(part(new THREE.SphereGeometry(0.19, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.45), '#2a1a10', 0, 1.78, 0));
      b.push(part(new THREE.TorusGeometry(0.18, 0.03, 4, 12), o.crest || '#e8e0c8', 0, 1.8, 0, Math.PI / 2));
      break;
    case 'cap':
      b.push(part(new THREE.CylinderGeometry(0.17, 0.2, 0.18, 10), o.crest || '#f0e8d0', 0, 1.88, 0));
      m.push(part(new THREE.SphereGeometry(0.05, 6, 4), BRONZE, 0, 1.98, 0));
      break;
  }
  // 팔
  b.push(limb([0.3, 1.45, 0], [0.34, 1.12, 0.22], 0.07, 0.065, sk));
  b.push(limb([-0.3, 1.45, 0], [-0.3, 1.18, 0.26], 0.07, 0.065, sk));
  // 방패
  const sc = o.shieldCol || '#b81d22';
  switch (o.shield) {
    case 'scutum': {
      const g = new THREE.CylinderGeometry(0.75, 0.75, 1.05, 10, 1, true, -0.5, 1.0);
      b.push(part(g, sc, -0.36, 1.12, -0.36, 0, -Math.PI / 2 + 0.2, 0));
      b.push(part(new THREE.BoxGeometry(0.06, 0.9, 0.04), o.emblem || GOLD, -0.36, 1.12, 0.39, 0, 0.2, 0));
      m.push(part(new THREE.SphereGeometry(0.09, 8, 6), IRON, -0.36, 1.12, 0.41));
      break;
    }
    case 'round': case 'parma': {
      const r = o.shield === 'parma' ? 0.36 : 0.46;
      b.push(part(new THREE.CylinderGeometry(r, r, 0.06, 14), sc, -0.38, 1.18, 0.32, Math.PI / 2, 0, 0));
      b.push(part(new THREE.TorusGeometry(r * 0.75, 0.025, 4, 16), o.emblem || GOLD, -0.38, 1.18, 0.36));
      m.push(part(new THREE.SphereGeometry(0.08, 8, 6), BRONZE, -0.38, 1.18, 0.36));
      break;
    }
    case 'oval':
      b.push(part(new THREE.CylinderGeometry(0.4, 0.4, 0.06, 14), sc, -0.38, 1.12, 0.32, Math.PI / 2, 0, 0, 1, 1, 1.55));
      b.push(part(new THREE.BoxGeometry(0.06, 0.9, 0.05), o.emblem || '#e8e0c8', -0.38, 1.12, 0.36));
      m.push(part(new THREE.SphereGeometry(0.09, 8, 6), IRON, -0.38, 1.12, 0.38));
      break;
  }
  // 무기
  switch (o.weapon) {
    case 'sword':
      m.push(part(new THREE.BoxGeometry(0.06, 0.06, 0.62), IRON, 0.36, 1.13, 0.5));
      b.push(part(new THREE.BoxGeometry(0.16, 0.05, 0.05), '#5a3a20', 0.36, 1.13, 0.2));
      break;
    case 'spear':
      b.push(part(new THREE.CylinderGeometry(0.03, 0.03, 2.6, 5), WOOD, 0.36, 1.4, 0.2, 0.25, 0, 0));
      m.push(part(new THREE.ConeGeometry(0.06, 0.28, 5), IRON, 0.36, 2.66, 0.52, 0.25, 0, 0));
      break;
    case 'javelin':
      b.push(part(new THREE.CylinderGeometry(0.025, 0.025, 1.7, 5), WOOD, 0.38, 1.55, 0.0, -0.5, 0, 0));
      m.push(part(new THREE.ConeGeometry(0.04, 0.3, 5), IRON, 0.38, 2.36, -0.42, -0.5, 0, 0));
      b.push(part(new THREE.CylinderGeometry(0.02, 0.02, 1.5, 4), WOOD, -0.1, 1.45, -0.28, -0.3, 0, 0.3));
      break;
    case 'sling':
      b.push(part(new THREE.BoxGeometry(0.03, 0.5, 0.03), '#e8e0c8', 0.36, 0.95, 0.24));
      b.push(part(new THREE.SphereGeometry(0.06, 5, 4), '#8a7a6a', 0.36, 0.7, 0.24));
      b.push(part(new THREE.BoxGeometry(0.22, 0.28, 0.14), '#8a6a44', 0.28, 0.98, -0.2));
      break;
  }
  const leg = merge([
    limb([0, 0, 0], [0, -0.78, 0.02], 0.085, 0.075, o.legCol || sk),
    part(new THREE.BoxGeometry(0.13, 0.08, 0.24), '#5a3a20', 0, -0.84, 0.05),
    ...(o.greaves ? [part(new THREE.CylinderGeometry(0.09, 0.08, 0.32, 6), BRONZE, 0, -0.55, 0.02)] : []),
  ]);
  return { body: merge(b), metal: m.length ? merge(m) : null, leg, hips: [[0.13, 0.86, 0], [-0.13, 0.86, 0]], h: 1.9, quad: false };
}

// ============ 기병 (말 + 기수) ============
export function cavalryGeo(o) {
  const b = [], m = [];
  const hc = o.horse || '#7a4a2a', sk = o.skin || SKINS[1];
  b.push(part(new THREE.CylinderGeometry(0.42, 0.4, 1.7, 10), hc, 0, 1.45, 0, Math.PI / 2, 0, 0));
  b.push(part(new THREE.SphereGeometry(0.43, 10, 8), hc, 0, 1.45, 0.82));
  b.push(part(new THREE.SphereGeometry(0.41, 10, 8), hc, 0, 1.47, -0.8));
  b.push(part(new THREE.CylinderGeometry(0.2, 0.32, 0.95, 8), hc, 0, 1.95, 1.1, -0.6, 0, 0));
  b.push(part(new THREE.BoxGeometry(0.26, 0.3, 0.62), hc, 0, 2.3, 1.48, 0.35, 0, 0));
  b.push(part(new THREE.BoxGeometry(0.08, 0.36, 0.5), o.mane || '#2a1a10', 0, 2.15, 1.05, -0.6, 0, 0));
  b.push(part(new THREE.ConeGeometry(0.06, 0.16, 4), hc, 0.09, 2.5, 1.33));
  b.push(part(new THREE.ConeGeometry(0.06, 0.16, 4), hc, -0.09, 2.5, 1.33));
  b.push(part(new THREE.CylinderGeometry(0.05, 0.12, 0.8, 5), o.mane || '#2a1a10', 0, 1.3, -1.25, -0.5, 0, 0));
  if (o.blanket) b.push(part(new THREE.BoxGeometry(0.9, 0.08, 0.9), o.blanket, 0, 1.86, -0.05));
  // 기수
  b.push(part(new THREE.CylinderGeometry(0.22, 0.27, 0.6, 8), o.tunic, 0, 2.3, -0.05));
  b.push(limb([0.2, 2.0, -0.05], [0.34, 1.5, 0.15], 0.08, 0.07, sk));
  b.push(limb([-0.2, 2.0, -0.05], [-0.34, 1.5, 0.15], 0.08, 0.07, sk));
  b.push(part(new THREE.SphereGeometry(0.17, 10, 8), sk, 0, 2.8, -0.04));
  b.push(limb([0.28, 2.5, -0.05], [0.32, 2.2, 0.3], 0.065, 0.06, sk));
  b.push(limb([-0.28, 2.5, -0.05], [-0.25, 2.25, 0.32], 0.065, 0.06, sk));
  if (o.helm === 'roman') {
    m.push(part(new THREE.SphereGeometry(0.195, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.55), BRONZE, 0, 2.83, -0.04));
    b.push(part(new THREE.BoxGeometry(0.06, 0.3, 0.34), o.crest || '#b81d22', 0, 3.12, -0.06));
  } else if (o.helm === 'montefortino') {
    m.push(part(new THREE.ConeGeometry(0.21, 0.32, 10), BRONZE, 0, 2.98, -0.04));
    b.push(part(new THREE.BoxGeometry(0.05, 0.22, 0.22), o.crest || '#e8e0c8', 0, 3.2, -0.05));
  } else {
    b.push(part(new THREE.SphereGeometry(0.185, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.45), '#1e140c', 0, 2.84, -0.05));
  }
  if (o.shield) {
    b.push(part(new THREE.CylinderGeometry(0.36, 0.36, 0.05, 12), o.shieldCol || '#b81d22', -0.36, 2.3, 0.1, 0, 0, Math.PI / 2));
    m.push(part(new THREE.SphereGeometry(0.07, 6, 5), BRONZE, -0.4, 2.3, 0.1));
  }
  if (o.weapon === 'spear') {
    b.push(part(new THREE.CylinderGeometry(0.03, 0.03, 2.8, 5), WOOD, 0.34, 2.4, 0.4, 1.2, 0, 0));
    m.push(part(new THREE.ConeGeometry(0.06, 0.3, 5), IRON, 0.34, 2.96, 1.75, 1.2, 0, 0));
  } else {
    b.push(part(new THREE.CylinderGeometry(0.025, 0.025, 1.7, 5), WOOD, 0.34, 2.6, 0.1, 0.4, 0, 0));
    m.push(part(new THREE.ConeGeometry(0.045, 0.25, 5), IRON, 0.34, 3.4, 0.45, 0.4, 0, 0));
    b.push(part(new THREE.CylinderGeometry(0.02, 0.02, 1.5, 4), WOOD, 0.25, 2.1, -0.4, -0.7, 0, 0));
    b.push(part(new THREE.CylinderGeometry(0.02, 0.02, 1.5, 4), WOOD, 0.3, 2.1, -0.45, -0.75, 0, 0));
  }
  const leg = merge([
    limb([0, 0, 0], [0, -0.62, 0.05], 0.12, 0.08, hc),
    limb([0, -0.62, 0.05], [0, -1.12, -0.02], 0.075, 0.065, hc),
    part(new THREE.CylinderGeometry(0.09, 0.1, 0.12, 6), '#2a1a10', 0, -1.16, -0.02),
  ]);
  return { body: merge(b), metal: m.length ? merge(m) : null, leg, hips: [[0.22, 1.25, 0.72], [-0.22, 1.25, 0.72], [0.22, 1.25, -0.72], [-0.22, 1.25, -0.72]], h: 2.9, quad: true };
}

// ============ 기수 '우주' (플레이어) ============
function riderParts(o, b, m) {
  const sk = '#e0a878';
  b.push(part(new THREE.CylinderGeometry(0.25, 0.3, 0.6, 10), o.tunic, 0, 0.3, 0));
  b.push(part(new THREE.CylinderGeometry(0.3, 0.36, 0.25, 10), o.tunic2 || o.tunic, 0, -0.02, 0));
  b.push(part(new THREE.BoxGeometry(0.55, 0.07, 0.4), '#6a4a2a', 0, 0.06, 0));
  // 큰 머리 (아이 비율)
  b.push(part(new THREE.SphereGeometry(0.27, 14, 10), sk, 0, 0.86, 0.02));
  b.push(part(new THREE.SphereGeometry(0.045, 6, 5), '#1a1010', 0.1, 0.9, 0.25));
  b.push(part(new THREE.SphereGeometry(0.045, 6, 5), '#1a1010', -0.1, 0.9, 0.25));
  b.push(part(new THREE.BoxGeometry(0.1, 0.03, 0.02), '#a0402a', 0, 0.76, 0.27));
  b.push(part(new THREE.SphereGeometry(0.05, 6, 5), '#f09080', 0.17, 0.8, 0.21));
  b.push(part(new THREE.SphereGeometry(0.05, 6, 5), '#f09080', -0.17, 0.8, 0.21));
  if (o.helm === 'numid') {
    b.push(part(new THREE.SphereGeometry(0.28, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.42), '#1e140c', 0, 0.92, 0));
    b.push(part(new THREE.TorusGeometry(0.26, 0.04, 5, 16), '#e8e0c8', 0, 0.98, 0, Math.PI / 2));
    b.push(part(new THREE.BoxGeometry(0.06, 0.3, 0.06), '#c43a2a', 0.18, 1.12, -0.18, 0, 0, -0.3));
  } else {
    m.push(part(new THREE.SphereGeometry(0.3, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.52), BRONZE, 0, 0.9, 0));
    m.push(part(new THREE.BoxGeometry(0.62, 0.05, 0.16), BRONZE, 0, 0.82, -0.2));
    b.push(part(new THREE.BoxGeometry(0.08, 0.36, 0.44), o.crest || '#7b3fa0', 0, 1.27, -0.04));
  }
  // 망토
  b.push(part(new THREE.BoxGeometry(0.5, 0.7, 0.05), o.cape, 0, 0.25, -0.3, 0.15, 0, 0));
}
function bowGeo() {
  const g = new THREE.TorusGeometry(0.55, 0.035, 5, 18, Math.PI * 1.1);
  g.rotateZ(Math.PI / 2 - Math.PI * 0.55);
  const parts = [part(g, '#5a3518', 0, 0, 0), part(new THREE.CylinderGeometry(0.008, 0.008, 1.05, 3), '#f4ecd8', -0.08, 0, 0)];
  return merge(parts);
}
// 기수 리그: 몸, 오른팔(무기), 창, 활
function buildRider(o) {
  const g = new THREE.Group();
  const b = [], m = [];
  riderParts(o, b, m);
  const sk = '#e0a878';
  b.push(limb([-0.3, 0.5, 0], [-0.32, 0.2, 0.3], 0.07, 0.065, sk));
  b.push(limb([0.12, -0.05, 0.05], [0.42, -0.45, 0.2], 0.09, 0.08, o.legCol || sk));
  b.push(limb([-0.12, -0.05, 0.05], [-0.42, -0.45, 0.2], 0.09, 0.08, o.legCol || sk));
  const body = toonMesh(merge(b), toon(0xffffff, VC), 0.025);
  g.add(body);
  if (m.length) { const mm = new THREE.Mesh(merge(m), metal({ roughness: 0.28 })); mm.castShadow = true; g.add(mm); }
  // 오른팔 피벗 (어깨)
  const arm = new THREE.Group(); arm.position.set(0.3, 0.5, 0); g.add(arm);
  arm.add(toonMesh(limb([0, 0, 0], [0.05, -0.15, 0.32], 0.07, 0.065, sk), toon(0xffffff, VC), 0.02));
  const spear = new THREE.Group(); spear.position.set(0.05, -0.15, 0.32); arm.add(spear);
  const sp = [part(new THREE.CylinderGeometry(0.035, 0.035, o.spearLen, 6), WOOD, 0, 0, o.spearLen * 0.25, Math.PI / 2, 0, 0)];
  const spm = [part(new THREE.ConeGeometry(0.09, 0.45, 6), IRON, 0, 0, o.spearLen * 0.75 + 0.2, Math.PI / 2, 0, 0)];
  spear.add(toonMesh(merge(sp), toon(0xffffff, VC), 0.02));
  const tip = new THREE.Mesh(merge(spm), metal({ roughness: 0.2, emissive: 0x000000 })); tip.castShadow = true; spear.add(tip);
  spear.userData.tipZ = o.spearLen * 0.75 + 0.4;
  // 활 (왼손)
  const bow = new THREE.Group(); bow.position.set(-0.35, 0.3, 0.45); g.add(bow);
  bow.add(toonMesh(bowGeo(), toon(0xffffff, VC), 0.02));
  const arrow = toonMesh(merge([part(new THREE.CylinderGeometry(0.02, 0.02, 0.9, 4), WOOD, 0, 0, 0.0, Math.PI / 2, 0, 0), part(new THREE.ConeGeometry(0.045, 0.14, 4), o.fireArrow ? '#ff7a20' : IRON, 0, 0, 0.5, Math.PI / 2, 0, 0)]), toon(0xffffff, VC), 0.015);
  arrow.position.set(0.0, 0, 0.1); bow.add(arrow);
  bow.visible = false;
  return { g, arm, spear, bow, arrow };
}

// ============ 전투 코끼리 ============
export function buildElephant(o) {
  const root = new THREE.Group();
  const pivot = new THREE.Group(); root.add(pivot);
  const skin = o.skin || '#8d8a8f', skin2 = '#7a777c';
  const mat = toon(0xffffff, VC);
  const body = merge([
    part(new THREE.SphereGeometry(1, 16, 12), skin, 0, 3.0, 0, 0, 0, 0, 1.55, 1.45, 2.3),
    part(new THREE.SphereGeometry(1, 12, 10), skin2, 0, 2.6, -1.4, 0, 0, 0, 1.35, 1.2, 1.1),
    part(new THREE.BoxGeometry(2.9, 1.3, 2.6), o.blanket, 0, 3.9, 0, 0, 0, 0),
    part(new THREE.BoxGeometry(3.0, 0.22, 2.7), o.trim, 0, 3.25, 0),
    part(new THREE.CylinderGeometry(0.08, 0.02, 1.0, 5), skin2, 0, 2.8, -2.55, -0.4, 0, 0),
  ]);
  pivot.add(toonMesh(body, mat, 0.06));
  // 망루 (하우다)
  const tower = merge([
    part(new THREE.BoxGeometry(2.0, 0.9, 1.9), '#8a5a2e', 0, 4.95, -0.1),
    part(new THREE.BoxGeometry(2.1, 0.12, 2.0), '#6a4220', 0, 5.42, -0.1),
    ...[-1, 1].flatMap((s) => [
      part(new THREE.CylinderGeometry(0.42, 0.42, 0.06, 12), o.shieldCol, s * 1.04, 5.0, 0.3, 0, 0, Math.PI / 2),
      part(new THREE.CylinderGeometry(0.42, 0.42, 0.06, 12), o.shieldCol, s * 1.04, 5.0, -0.6, 0, 0, Math.PI / 2),
      part(new THREE.TorusGeometry(0.3, 0.03, 4, 12), o.trim, s * 1.08, 5.0, 0.3, 0, Math.PI / 2, 0),
      part(new THREE.TorusGeometry(0.3, 0.03, 4, 12), o.trim, s * 1.08, 5.0, -0.6, 0, Math.PI / 2, 0),
    ]),
    part(new THREE.CylinderGeometry(0.05, 0.05, 2.2, 5), WOOD, 0.8, 6.1, -0.9),
    part(new THREE.BoxGeometry(0.9, 0.6, 0.04), o.flag, 1.25, 6.85, -0.9),
  ]);
  pivot.add(toonMesh(tower, mat, 0.04));
  // 머리
  const head = new THREE.Group(); head.position.set(0, 3.6, 2.15); pivot.add(head);
  head.add(toonMesh(merge([
    part(new THREE.SphereGeometry(1, 14, 10), skin, 0, 0, 0.2, 0, 0, 0, 1.05, 1.1, 1.0),
    part(new THREE.SphereGeometry(0.1, 6, 5), '#1a1010', 0.62, 0.2, 0.82),
    part(new THREE.SphereGeometry(0.1, 6, 5), '#1a1010', -0.62, 0.2, 0.82),
    part(new THREE.BoxGeometry(1.4, 0.5, 0.1), o.blanket, 0, 0.75, 0.75, -0.4, 0, 0),
    part(new THREE.BoxGeometry(1.4, 0.08, 0.12), o.trim, 0, 0.5, 0.86, -0.4, 0, 0),
  ]), mat, 0.05));
  const tusks = new THREE.Mesh(merge([
    part(new THREE.ConeGeometry(0.13, 1.4, 8), IVORY, 0.45, -0.55, 1.35, 1.9, 0, 0.1),
    part(new THREE.ConeGeometry(0.13, 1.4, 8), IVORY, -0.45, -0.55, 1.35, 1.9, 0, -0.1),
    part(new THREE.CylinderGeometry(0.15, 0.15, 0.12, 8), GOLD, 0.45, -0.38, 0.85, 1.9, 0, 0.1),
    part(new THREE.CylinderGeometry(0.15, 0.15, 0.12, 8), GOLD, -0.45, -0.38, 0.85, 1.9, 0, -0.1),
  ]), metal({ metalness: 0.15, roughness: 0.35, env: 0.9 }));
  tusks.castShadow = true; head.add(tusks);
  // 귀
  const ears = [-1, 1].map((s) => {
    const e = new THREE.Group(); e.position.set(s * 0.85, 0.25, -0.05); head.add(e);
    const eg = new THREE.CylinderGeometry(0.85, 0.85, 0.08, 12); eg.rotateZ(Math.PI / 2); eg.scale(1, 1.15, 0.9);
    e.add(toonMesh(part(eg, '#9c8f94', s * 0.6, -0.2, -0.1), mat, 0.04));
    return e;
  });
  // 코 (체인)
  const trunk = []; let parent = head;
  const segs = [[0.34, 0.6], [0.29, 0.55], [0.24, 0.5], [0.2, 0.45], [0.16, 0.4], [0.13, 0.35]];
  segs.forEach(([r, l], i) => {
    const s = new THREE.Group(); s.position.set(0, i === 0 ? -0.55 : -segs[i - 1][1], i === 0 ? 0.95 : 0);
    const gg = new THREE.CylinderGeometry(r * 0.85, r, l + 0.06, 9); gg.translate(0, -l / 2, 0);
    s.add(toonMesh(part(gg, skin, 0, 0, 0), mat, 0.035));
    parent.add(s); trunk.push(s); parent = s;
  });
  // 다리
  const legs = [[0.85, 1.25], [-0.85, 1.25], [0.85, -1.25], [-0.85, -1.25]].map(([x, z]) => {
    const l = new THREE.Group(); l.position.set(x, 2.55, z); root.add(l);
    l.add(toonMesh(merge([
      part(new THREE.CylinderGeometry(0.5, 0.42, 2.0, 10), skin, 0, -1.0, 0),
      part(new THREE.CylinderGeometry(0.46, 0.52, 0.6, 10), skin2, 0, -2.25, 0),
      part(new THREE.CylinderGeometry(0.53, 0.53, 0.12, 10), o.trim, 0, -1.7, 0),
    ]), mat, 0.05));
    return l;
  });
  // 꼬리
  const tail = new THREE.Group(); tail.position.set(0, 3.1, -2.4); pivot.add(tail);
  tail.add(toonMesh(merge([part(new THREE.CylinderGeometry(0.06, 0.04, 1.2, 5), skin2, 0, -0.6, 0), part(new THREE.ConeGeometry(0.12, 0.3, 5), '#2a2020', 0, -1.25, 0, Math.PI)]), mat, 0.02));
  // 기수
  let rider = null;
  if (o.rider) {
    rider = buildRider(o.rider);
    rider.g.position.set(0, 5.95, 0.15); rider.g.scale.setScalar(1.15);
    pivot.add(rider.g);
  } else {
    // AI 코끼리: 간단한 몰이꾼
    const mh = merge([part(new THREE.CylinderGeometry(0.22, 0.26, 0.55, 8), o.flag, 0, 0.3, 0), part(new THREE.SphereGeometry(0.18, 8, 6), '#b07a4f', 0, 0.75, 0), part(new THREE.ConeGeometry(0.2, 0.3, 8), BRONZE, 0, 0.98, 0)]);
    const mm = toonMesh(mh, mat, 0.025); mm.position.set(0, 5.4, 0); pivot.add(mm);
  }
  root.traverse((c) => { if (c.isMesh && c.material.type !== 'ShaderMaterial') c.castShadow = true; });
  const rig = { root, pivot, head, ears, trunk, legs, tail, rider, kind: 'elephant', phase: 0, rear: 0, gore: 0 };
  rig.animate = (dt, speed, t) => animateElephant(rig, dt, speed, t);
  return rig;
}
function animateElephant(r, dt, speed, t) {
  const sp = Math.min(Math.abs(speed) / 6, 1.6);
  r.phase += dt * (1.2 + Math.abs(speed) * 0.55) * Math.sign(speed || 1);
  const amp = 0.38 * Math.min(sp, 1.2);
  const off = [0, Math.PI, Math.PI * 0.5, Math.PI * 1.5];
  r.legs.forEach((l, i) => { l.rotation.x = Math.sin(r.phase + off[i]) * amp; });
  r.pivot.position.y = Math.abs(Math.sin(r.phase)) * 0.12 * sp;
  r.pivot.rotation.z = Math.sin(r.phase) * 0.025 * sp;
  // 앞발 들기 (포효)
  r.pivot.rotation.x = -r.rear * 0.45;
  r.pivot.position.y += r.rear * 0.9;
  if (r.rear > 0.1) { r.legs[0].rotation.x = -r.rear * 0.9; r.legs[1].rotation.x = -r.rear * 0.7; }
  r.ears.forEach((e, i) => { e.rotation.y = (i ? -1 : 1) * (0.25 + Math.sin(t * 3 + i) * 0.2 + r.rear * 0.6); });
  // 박치기
  r.head.rotation.x = -r.gore * 0.6 + Math.sin(r.phase * 0.5) * 0.04;
  r.trunk.forEach((s, i) => {
    s.rotation.x = Math.sin(t * 2.1 - i * 0.6) * 0.12 + (sp * 0.05) - r.gore * 0.35 - r.rear * 0.35;
    s.rotation.z = Math.sin(t * 1.3 - i * 0.5) * 0.1;
  });
  r.tail.rotation.z = Math.sin(t * 4) * 0.35;
}

// ============ 말 (누미디아 기병 / 장군) ============
export function buildHorse(o) {
  const root = new THREE.Group();
  const pivot = new THREE.Group(); root.add(pivot);
  const hc = o.horse || '#9a5a2e', mane = o.mane || '#2a1a10';
  const mat = toon(0xffffff, VC);
  pivot.add(toonMesh(merge([
    part(new THREE.CylinderGeometry(0.5, 0.48, 1.9, 12), hc, 0, 1.55, 0, Math.PI / 2, 0, 0),
    part(new THREE.SphereGeometry(0.52, 12, 10), hc, 0, 1.55, 0.92),
    part(new THREE.SphereGeometry(0.5, 12, 10), hc, 0, 1.58, -0.9),
    part(new THREE.BoxGeometry(1.08, 0.1, 1.0), o.blanket, 0, 2.03, -0.05),
    part(new THREE.BoxGeometry(1.1, 0.5, 0.06), o.blanket, 0, 1.8, 0.45, 0, 0, 0),
    part(new THREE.BoxGeometry(1.1, 0.06, 0.07), o.trim, 0, 1.56, 0.45),
  ]), mat, 0.035));
  const neck = new THREE.Group(); neck.position.set(0, 1.85, 1.15); pivot.add(neck);
  neck.add(toonMesh(merge([
    part(new THREE.CylinderGeometry(0.24, 0.38, 1.1, 10), hc, 0, 0.42, 0.2, -0.6, 0, 0),
    part(new THREE.BoxGeometry(0.32, 0.36, 0.75), hc, 0, 0.95, 0.62, 0.35, 0, 0),
    part(new THREE.BoxGeometry(0.1, 0.42, 0.62), mane, 0, 0.52, 0.0, -0.6, 0, 0),
    part(new THREE.ConeGeometry(0.07, 0.2, 4), hc, 0.1, 1.2, 0.42),
    part(new THREE.ConeGeometry(0.07, 0.2, 4), hc, -0.1, 1.2, 0.42),
    part(new THREE.SphereGeometry(0.05, 5, 4), '#111', 0.16, 1.05, 0.72),
    part(new THREE.SphereGeometry(0.05, 5, 4), '#111', -0.16, 1.05, 0.72),
    ...(o.plume ? [part(new THREE.BoxGeometry(0.06, 0.4, 0.2), o.plume, 0, 1.3, 0.4)] : []),
  ]), mat, 0.03));
  const tail = new THREE.Group(); tail.position.set(0, 1.85, -1.3); pivot.add(tail);
  tail.add(toonMesh(part(new THREE.CylinderGeometry(0.07, 0.16, 1.0, 6), mane, 0, -0.45, -0.15, 0.4, 0, 0), mat, 0.025));
  const legs = [[0.27, 0.8], [-0.27, 0.8], [0.27, -0.8], [-0.27, -0.8]].map(([x, z]) => {
    const l = new THREE.Group(); l.position.set(x, 1.35, z); root.add(l);
    const knee = new THREE.Group(); knee.position.set(0, -0.68, 0.04);
    l.add(toonMesh(limb([0, 0, 0], [0, -0.7, 0.04], 0.15, 0.09, hc), mat, 0.025));
    knee.add(toonMesh(merge([limb([0, 0, 0], [0, -0.58, -0.02], 0.085, 0.07, hc), part(new THREE.CylinderGeometry(0.1, 0.11, 0.12, 6), '#2a1a10', 0, -0.62, -0.02)]), mat, 0.025));
    l.add(knee); l.userData.knee = knee;
    return l;
  });
  let rider = null;
  if (o.rider) {
    rider = buildRider(o.rider);
    rider.g.position.set(0, 2.55, -0.05);
    pivot.add(rider.g);
  }
  root.traverse((c) => { if (c.isMesh && c.material.type !== 'ShaderMaterial') c.castShadow = true; });
  const rig = { root, pivot, neck, legs, tail, rider, kind: 'horse', phase: 0, rear: 0, gore: 0 };
  rig.animate = (dt, speed, t) => animateHorse(rig, dt, speed, t);
  return rig;
}
function animateHorse(r, dt, speed, t) {
  const a = Math.abs(speed), gallop = a > 9;
  const sp = Math.min(a / 8, 1.5);
  r.phase += dt * (1.5 + a * 0.62) * Math.sign(speed || 1);
  const ph = r.phase;
  const off = gallop ? [0, 0.35, Math.PI, Math.PI + 0.35] : [0, Math.PI, Math.PI, 0];
  r.legs.forEach((l, i) => {
    const s = Math.sin(ph + off[i]);
    l.rotation.x = s * 0.55 * Math.min(sp, 1.1);
    l.userData.knee.rotation.x = (i < 2 ? 1 : -1) * Math.max(0, Math.cos(ph + off[i])) * 0.8 * Math.min(sp, 1);
  });
  const bob = gallop ? Math.sin(ph) * 0.12 : Math.abs(Math.sin(ph)) * 0.06;
  r.pivot.position.y = bob * sp + r.rear * 0.5;
  r.pivot.rotation.x = (gallop ? Math.sin(ph + 0.6) * 0.07 : 0) - r.rear * 0.55;
  if (r.rear > 0.1) { r.legs[0].rotation.x = -r.rear * 1.1; r.legs[1].rotation.x = -r.rear * 0.9; }
  r.neck.rotation.x = Math.sin(ph) * 0.08 * sp + (gallop ? 0.15 : 0) - r.rear * 0.4;
  r.tail.rotation.x = 0.2 + sp * 0.4 + Math.sin(t * 5) * 0.1;
  r.tail.rotation.z = Math.sin(t * 3.3) * 0.2;
  if (r.rider) r.rider.g.position.y = 2.55 - bob * 0.5;
}

// ============ 플레이어 리그 ============
export function buildPlayerRig(faction) {
  if (faction === 'carthage') {
    return buildElephant({
      blanket: '#7b3fa0', trim: '#e8b84a', shieldCol: '#5a2a7a', flag: '#e8b84a',
      rider: { tunic: '#8a4ab8', tunic2: '#e8dcc0', cape: '#e8b84a', crest: '#e8b84a', helm: 'bronze', spearLen: 4.2, fireArrow: true },
    });
  }
  return buildHorse({
    horse: '#a0602e', mane: '#2a1a10', blanket: '#e8dcc0', trim: '#b8262c',
    rider: { tunic: '#f2ead6', tunic2: '#b8262c', cape: '#b8262c', helm: 'numid', spearLen: 3.0, legCol: '#e0a878' },
  });
}

// 장군: 한니발(보라 망토) / 스키피오(붉은 망토, 황금 갑옷)
export function buildGeneral(faction) {
  if (faction === 'carthage') {
    return buildHorse({ horse: '#2a2026', mane: '#111', blanket: '#5a2a7a', trim: '#e8b84a', plume: '#e8b84a',
      rider: { tunic: '#5a2a7a', tunic2: '#e8b84a', cape: '#7b3fa0', crest: '#111111', helm: 'bronze', spearLen: 2.6 } });
  }
  return buildHorse({ horse: '#eeeae0', mane: '#bbb', blanket: '#b8262c', trim: '#ffcf4a', plume: '#b8262c',
    rider: { tunic: '#ffcf4a', tunic2: '#b8262c', cape: '#b8262c', crest: '#b8262c', helm: 'bronze', spearLen: 2.6 } });
}

// ============ 병종 정의 ============
// role: melee | ranged | cav | elephant | general
export const UNIT_DEFS = {
  // --- 로마 ---
  hastatus: { name: '하스타티', faction: 'rome', role: 'melee', hp: 1, speed: 3.6, reach: 1.5, atk: 0.42, r: 0.48, cd: 1.2,
    geo: () => soldierGeo({ tunic: '#b8262c', tunic2: '#a01e24', helm: 'roman', crest: '#1a1a1a', shield: 'scutum', shieldCol: '#b8262c', weapon: 'sword', mail: '#9aa0a8', greaves: true }) },
  princeps: { name: '프린키페스', faction: 'rome', role: 'melee', hp: 2, speed: 3.4, reach: 1.5, atk: 0.48, r: 0.48, cd: 1.15,
    geo: () => soldierGeo({ tunic: '#8e1c22', helm: 'roman', crest: '#b81d22', shield: 'scutum', shieldCol: '#a8232a', emblem: '#ffcf4a', weapon: 'sword', mail: '#aab0b8', greaves: true }) },
  triarius: { name: '트리아리', faction: 'rome', role: 'melee', hp: 3, speed: 3.1, reach: 2.3, atk: 0.5, r: 0.5, cd: 1.3,
    geo: () => soldierGeo({ tunic: '#7a1a20', helm: 'roman', crest: '#e8e0c8', shield: 'scutum', shieldCol: '#6e1a1e', emblem: '#e8e0c8', weapon: 'spear', mail: '#b8bec6', greaves: true }) },
  veles: { name: '벨리테스', faction: 'rome', role: 'ranged', hp: 1, speed: 4.3, reach: 1.4, atk: 0.3, r: 0.45, cd: 1.0, range: 24, proj: 'javelin', fireCd: 2.8,
    geo: () => soldierGeo({ tunic: '#d8c8a8', helm: 'hood', shield: 'parma', shieldCol: '#b8262c', weapon: 'javelin' }) },
  eques: { name: '로마 기병', faction: 'rome', role: 'cav', hp: 2, speed: 7.5, reach: 2.0, atk: 0.5, r: 0.95, cd: 1.1,
    geo: () => cavalryGeo({ horse: '#6a3e22', tunic: '#b8262c', helm: 'roman', shield: true, shieldCol: '#b8262c', weapon: 'spear', blanket: '#b8262c' }) },
  numid: { name: '누미디아 기병', faction: 'rome', role: 'cav', hp: 2, speed: 8.5, reach: 1.9, atk: 0.42, r: 0.95, cd: 1.0, range: 20, proj: 'javelin', fireCd: 2.4,
    geo: () => cavalryGeo({ horse: '#a0602e', tunic: '#f2ead6', helm: 'numid', shield: true, shieldCol: '#e8dcc0', weapon: 'javelin', skin: '#7a4f30' }) },
  // --- 카르타고 ---
  gaul: { name: '갈리아 용병', faction: 'carthage', role: 'melee', hp: 1, speed: 3.9, reach: 1.6, atk: 0.42, r: 0.48, cd: 1.1,
    geo: () => soldierGeo({ tunic: '#3a6a9a', tunic2: '#2a4a6a', helm: 'hair', hairCol: '#d9a441', shield: 'oval', shieldCol: '#3d8a4a', emblem: '#e8e0c8', weapon: 'sword', skin: '#e0b08a' }) },
  libyan: { name: '리비아 보병', faction: 'carthage', role: 'melee', hp: 2, speed: 3.5, reach: 2.2, atk: 0.46, r: 0.48, cd: 1.2,
    geo: () => soldierGeo({ tunic: '#ece2c8', tunic2: '#7b3fa0', helm: 'montefortino', crest: '#7b3fa0', shield: 'round', shieldCol: '#7b3fa0', emblem: '#e8b84a', weapon: 'spear', mail: '#c8a050', skin: '#a87048' }) },
  veteran: { name: '고참병', faction: 'carthage', role: 'melee', hp: 3, speed: 3.3, reach: 1.6, atk: 0.52, r: 0.5, cd: 1.1,
    geo: () => soldierGeo({ tunic: '#5a2a7a', helm: 'montefortino', crest: '#e8b84a', shield: 'round', shieldCol: '#e8b84a', emblem: '#5a2a7a', weapon: 'sword', mail: '#d0a848', greaves: true, skin: '#b07a4f' }) },
  slinger: { name: '발레아레스 투석병', faction: 'carthage', role: 'ranged', hp: 1, speed: 4.3, reach: 1.3, atk: 0.3, r: 0.45, cd: 1.0, range: 26, proj: 'stone', fireCd: 2.4,
    geo: () => soldierGeo({ tunic: '#e8dcc0', helm: 'band', crest: '#7b3fa0', shield: 'none', weapon: 'sling', skin: '#c98d5e' }) },
  kcav: { name: '카르타고 기병', faction: 'carthage', role: 'cav', hp: 2, speed: 7.8, reach: 2.0, atk: 0.48, r: 0.95, cd: 1.1,
    geo: () => cavalryGeo({ horse: '#3a2a22', tunic: '#7b3fa0', helm: 'montefortino', crest: '#e8b84a', shield: true, shieldCol: '#7b3fa0', weapon: 'spear', blanket: '#e8b84a' }) },
  // --- 특수 (개별 리그) ---
  elephant: { name: '전투 코끼리', faction: 'carthage', role: 'elephant', hp: 12, speed: 4.6, reach: 3.4, atk: 0.7, r: 2.2, cd: 1.6 },
  general: { name: '장군', role: 'general', hp: 14, speed: 6, reach: 2.2, atk: 0.6, r: 1.0, cd: 1.0 },
};
