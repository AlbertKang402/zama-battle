// 자마 평원: 지형(툰), 물리 지면(Rapier 트라이메시), 하늘, 야자수/바위, 진영 막사
import * as THREE from 'three';
import { G, CG, rand, FACTIONS, enemyOf } from './ctx.js';
import { part, merge, toon, toonMesh, outlineMat } from './toon.js';

export const FIELD = { x: 132, z: 112 };

export function groundY(x, z) {
  let h = Math.sin(x * 0.031) * Math.cos(z * 0.027) * 1.0 + Math.sin(x * 0.071 + 1.3) * Math.sin(z * 0.053 + 0.4) * 0.45;
  const ex = Math.max(0, Math.abs(x) - 128), ez = Math.max(0, Math.abs(z) - 108);
  const e = Math.sqrt(ex * ex + ez * ez);
  return h + e * e * 0.01 + e * 0.12;
}
// 간단한 값 노이즈
function hash(x, z) { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); }
function vnoise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = hash(xi, zi), b = hash(xi + 1, zi), c = hash(xi, zi + 1), d = hash(xi + 1, zi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

let campGroup = null;

export function initWorld(scene) {
  // ---- 지형 ----
  const W = 560, D = 480;
  const geo = new THREE.PlaneGeometry(W, D, 140, 120); geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position, col = new Float32Array(pos.count * 3);
  const cGrass = new THREE.Color('#b8a868'), cGreen = new THREE.Color('#8a9a52'), cDirt = new THREE.Color('#b89466'), cDark = new THREE.Color('#9a8458'), c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    pos.setY(i, groundY(x, z));
    const n = vnoise(x * 0.04, z * 0.04), n2 = vnoise(x * 0.13 + 50, z * 0.13);
    c.copy(cGrass).lerp(cGreen, Math.max(0, n - 0.45) * 1.6);
    if (n2 > 0.62) c.lerp(cDirt, 0.6);
    // 양군이 짓밟은 중앙 흙길
    const mid = Math.exp(-Math.pow(z / 38, 2)) * Math.exp(-Math.pow(x / 90, 4));
    c.lerp(cDirt, mid * 0.45);
    if (n2 < 0.22) c.lerp(cDark, 0.35);
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeVertexNormals();
  const ground = new THREE.Mesh(geo, toon(0xffffff, { vc: true, steps: 3 }));
  ground.receiveShadow = true;
  scene.add(ground);

  // ---- 물리 지면 (Rapier trimesh) ----
  {
    const R = G.RAPIER;
    const pg = new THREE.PlaneGeometry(380, 330, 76, 66); pg.rotateX(-Math.PI / 2);
    const pp = pg.attributes.position;
    for (let i = 0; i < pp.count; i++) pp.setY(i, groundY(pp.getX(i), pp.getZ(i)));
    const verts = new Float32Array(pp.array);
    const idx = new Uint32Array(pg.index.array);
    const body = G.phys.createRigidBody(R.RigidBodyDesc.fixed());
    G.phys.createCollider(R.ColliderDesc.trimesh(verts, idx).setCollisionGroups(CG.GROUND).setFriction(0.9).setRestitution(0.2), body);
    pg.dispose();
  }

  // ---- 먼 산 (메사) ----
  const mParts = [];
  for (let i = 0; i < 46; i++) {
    const a = (i / 46) * Math.PI * 2 + rand(-0.05, 0.05), r = rand(380, 470);
    const h = rand(25, 70), w = rand(40, 90);
    const g = new THREE.CylinderGeometry(w * rand(0.45, 0.7), w, h, 7, 1);
    mParts.push(part(g, i % 3 ? '#c9875a' : '#b77750', Math.cos(a) * r, h / 2 - 4, Math.sin(a) * r, 0, rand(0, 3), 0));
  }
  const mountains = new THREE.Mesh(merge(mParts), toon(0xffffff, { vc: true, steps: 2 }));
  scene.add(mountains);

  // ---- 야자수 / 아카시아 / 바위 / 덤불 (인스턴싱) ----
  const spots = [];
  for (let i = 0; i < 900 && spots.length < 150; i++) {
    const x = rand(-260, 260), z = rand(-230, 230);
    const inField = Math.abs(x) < 95 && Math.abs(z) < 85;
    if (inField && Math.random() > 0.04) continue;
    if (Math.abs(z) > 85 && Math.abs(z) < 118 && Math.abs(x) < 45) continue; // 막사 자리
    spots.push([x, z]);
  }
  const palmTrunk = merge([
    part(new THREE.CylinderGeometry(0.28, 0.42, 3, 6), '#8a6440', 0, 1.5, 0, 0.05, 0, 0.04),
    part(new THREE.CylinderGeometry(0.22, 0.3, 3, 6), '#7d5a3a', 0.1, 4.3, 0, 0, 0, -0.06),
    part(new THREE.CylinderGeometry(0.18, 0.24, 2.6, 6), '#8a6440', 0.28, 7, 0, 0, 0, -0.1),
  ]);
  const fronds = [];
  for (let k = 0; k < 7; k++) {
    const a = (k / 7) * Math.PI * 2;
    const g = new THREE.BoxGeometry(0.9, 0.08, 3.6);
    g.translate(0, 0, 1.8);
    fronds.push(part(g, k % 2 ? '#5f8a35' : '#4f7a2c', 0.4, 8.2, 0, 0.42, a, 0));
  }
  fronds.push(part(new THREE.SphereGeometry(0.4, 6, 5), '#6a4a2a', 0.4, 8.1, 0));
  const palmTop = merge(fronds);
  const acacia = merge([
    part(new THREE.CylinderGeometry(0.2, 0.35, 3.4, 6), '#6e5134', 0, 1.7, 0, 0, 0, 0.15),
    part(new THREE.CylinderGeometry(3.6, 2.8, 1.0, 9), '#7b8f3c', 0.5, 3.8, 0),
    part(new THREE.CylinderGeometry(2.4, 2.0, 0.8, 8), '#8a9c46', 0.8, 4.4, 0.3),
  ]);
  const rock = merge([part(new THREE.DodecahedronGeometry(1, 0), '#a2876a', 0, 0.3, 0, 0.3, 0.5, 0.2, 1.3, 0.8, 1.1), part(new THREE.DodecahedronGeometry(0.6, 0), '#93785c', 0.9, 0.1, 0.4)]);
  const bush = merge([part(new THREE.IcosahedronGeometry(0.8, 0), '#7d8a3c', 0, 0.4, 0, 0, 0, 0, 1.2, 0.7, 1.1), part(new THREE.IcosahedronGeometry(0.6, 0), '#8f9a45', 0.6, 0.35, 0.3)]);
  const sets = [[palmTrunk, 0.5], [palmTop, 0.5], [acacia, 0.2], [rock, 0.15], [bush, 0.15]];
  const choose = spots.map(() => Math.random());
  const mat = toon(0xffffff, { vc: true });
  const dummy = new THREE.Object3D();
  const addInst = (geom, list, outline = 0.06) => {
    const im = new THREE.InstancedMesh(geom, mat, Math.max(1, list.length));
    list.forEach(([x, z, s, r], i) => { dummy.position.set(x, groundY(x, z) - 0.1, z); dummy.rotation.set(0, r, 0); dummy.scale.setScalar(s); dummy.updateMatrix(); im.setMatrixAt(i, dummy.matrix); });
    im.count = list.length; im.castShadow = true;
    scene.add(im);
    if (outline) { const o = new THREE.InstancedMesh(geom, outlineMat(outline), Math.max(1, list.length)); o.instanceMatrix = im.instanceMatrix; o.count = list.length; scene.add(o); }
  };
  const palms = [], acs = [], rocks = [], bushes = [];
  spots.forEach(([x, z], i) => {
    const r = choose[i], s = rand(0.8, 1.3), ry = rand(0, 6.28);
    if (r < 0.42) palms.push([x, z, s, ry]); else if (r < 0.6) acs.push([x, z, s, ry]); else if (r < 0.8) rocks.push([x, z, s * 1.4, ry]); else bushes.push([x, z, s, ry]);
  });
  // 전장 안의 바위/덤불 조금
  for (let i = 0; i < 40; i++) { const x = rand(-120, 120), z = rand(-100, 100); (Math.random() < 0.5 ? rocks : bushes).push([x, z, rand(0.5, 1.0), rand(0, 6)]); }
  addInst(palmTrunk, palms); addInst(palmTop, palms, 0.04); addInst(acacia, acs); addInst(rock, rocks); addInst(bush, bushes, 0.04);
  return { ground };
}

// ---- 양 진영 막사 (진영 선택에 따라 색 변경) ----
export function buildCamps(scene, faction) {
  if (campGroup) { scene.remove(campGroup); campGroup.traverse((o) => o.geometry && o.geometry.dispose()); }
  campGroup = new THREE.Group();
  const sides = [[faction, -1], [enemyOf(faction), 1]];
  for (const [f, s] of sides) {
    const F = FACTIONS[f];
    const parts = [];
    for (let i = 0; i < 9; i++) {
      const x = (i - 4) * 9 + rand(-1.5, 1.5), z = s * (104 + rand(-2, 6));
      const y = groundY(x, z);
      if (f === 'rome') {
        parts.push(part(new THREE.BoxGeometry(4.2, 2.2, 3.6), '#e9dcc0', x, y + 1.1, z));
        parts.push(part(new THREE.CylinderGeometry(0.01, 2.9, 1.6, 4, 1), '#d9c9a6', x, y + 3.0, z, 0, Math.PI / 4, 0, 1.0, 1, 0.85));
      } else {
        parts.push(part(new THREE.ConeGeometry(2.6, 3.8, 8), i % 2 ? '#e7d6b5' : '#c9b08a', x, y + 1.9, z));
        parts.push(part(new THREE.CylinderGeometry(0.06, 0.06, 1.2, 4), '#6a4a2a', x, y + 4.2, z));
      }
    }
    // 목책
    for (let i = 0; i < 26; i++) { const x = (i - 13) * 3.4, z = s * 96; parts.push(part(new THREE.CylinderGeometry(0.18, 0.22, 2.4, 5), '#7a5a38', x, groundY(x, z) + 1.0, z, rand(-0.1, 0.1), 0, rand(-0.1, 0.1))); }
    const m = toonMesh(merge(parts), toon(0xffffff, { vc: true }), 0.05);
    campGroup.add(m);
    // 군기 (진영 색)
    for (let i = -2; i <= 2; i++) {
      const x = i * 18, z = s * 92, y = groundY(x, z);
      const pole = merge([
        part(new THREE.CylinderGeometry(0.1, 0.12, 7, 6), '#5a3a20', 0, 3.5, 0),
        part(new THREE.BoxGeometry(2.4, 1.6, 0.06), F.color, 1.25, 6.0, 0),
        part(new THREE.BoxGeometry(2.4, 0.18, 0.08), F.accent, 1.25, 5.1, 0),
        part(new THREE.SphereGeometry(0.22, 8, 6), F.accent, 0, 7.1, 0),
      ]);
      const b = toonMesh(pole, toon(0xffffff, { vc: true }), 0.04);
      b.position.set(x, y, z); b.rotation.y = s < 0 ? 0 : Math.PI; b.userData.banner = true;
      campGroup.add(b);
    }
  }
  scene.add(campGroup);
  return campGroup;
}
