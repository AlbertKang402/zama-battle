// 공유 상태 + 수학 도구
import * as THREE from 'three';

export const G = {
  RAPIER: null, phys: null,
  scene: null, camera: null, renderer: null,
  state: 'loading', paused: false, time: 0, input: null,
  faction: 'carthage',          // 플레이어 진영: 'carthage'(한니발) | 'rome'(스키피오)
  player: null,
  units: [], teams: [[], []],   // team 0 = 플레이어 편, team 1 = 적
  morale: [100, 100], order: 'charge', orderPoint: new THREE.Vector3(),
  stats: { kills: 0, maxCombo: 0, time: 0, shots: 0, hits: 0, generalKO: false },
  combo: 0, comboT: 0,
  hitstop: 0, slowmo: 0,
  battleOver: false, startT: 0, events: [], orderYaw: 0,
};

// 충돌 그룹: (membership << 16) | filter
export const CG = {
  GROUND: (0x0001 << 16) | 0xffff,
  BODY: (0x0002 << 16) | (0x0001 | 0x0002),
};

export const TAU = Math.PI * 2;
export const rand = (a, b) => a + Math.random() * (b - a);
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
export const angDiff = (a, b) => { const d = (((b - a + Math.PI) % TAU) + TAU) % TAU - Math.PI; return Number.isFinite(d) ? d : 0; };
export const dampAngle = (a, b, k, dt) => a + angDiff(a, b) * (1 - Math.exp(-k * dt));
export const pick = (arr) => arr[(Math.random() * arr.length) | 0];
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const easeOut = (t) => 1 - Math.pow(1 - t, 3);
export const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

// 진영 정보
export const FACTIONS = {
  carthage: {
    name: '카르타고', leader: '한니발', color: '#7b3fa0', accent: '#e8b84a',
    hero: 'elephant', heroName: '전투 코끼리',
  },
  rome: {
    name: '로마', leader: '스키피오', color: '#b8262c', accent: '#f2c14e',
    hero: 'horse', heroName: '누미디아 기병',
  },
};
export const enemyOf = (f) => (f === 'carthage' ? 'rome' : 'carthage');
