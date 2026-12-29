// 우주의 자마 전투 — 메인: 렌더러/포스트/물리/카메라/입력/게임 상태
import * as THREE from 'three';
import RAPIER from 'rapier';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { G, clamp, damp, dampAngle, angDiff, rand, lerp, easeInOut, FACTIONS, enemyOf } from './ctx.js';
import { initWorld, buildCamps, groundY } from './world.js';
import { initUnits, setupArmies, updateUnits, renderUnits, setOrder, army } from './units.js';
import { initCombat, updateProjectiles, clearProjectiles } from './combat.js';
import { initPlayerFX, createPlayer, updatePlayer, hideAim } from './player.js';
import { initFX, updateFX, clearFX, juice, shake, flash, setParticleScale, dust } from './fx.js';
import { hud } from './hud.js';
import { initAudio, sfx, setMuted, isMuted, startMusic, stopMusic, setIntensity, setBattleSound, audioBlocked } from './audio.js';
import { pad, BTN } from './pad.js';

const $ = (id) => document.getElementById(id);

// ---------- 입력 ----------
const input = {
  keys: new Set(), pressedSet: new Set(),
  down(c) { return this.keys.has(c) || (c === 'Space' && G.state === 'play' && (pad.down(BTN.X) || pad.down(BTN.RT))); },
  pressed(c) { return this.pressedSet.has(c); },
  endFrame() { this.pressedSet.clear(); },
};
G.input = input;
const canvas = $('c');
const BLOCK = ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab', 'Quote', 'Slash'];
addEventListener('keydown', (e) => {
  if (BLOCK.includes(e.code)) e.preventDefault();
  if (!e.repeat) input.pressedSet.add(e.code);
  input.keys.add(e.code);
  pad.setActive(false);
  initAudio();
  onKey(e);
});
addEventListener('keyup', (e) => input.keys.delete(e.code));
addEventListener('blur', () => { input.keys.clear(); if (G.state === 'play') setPause(true); });
const mouse = { x: 0, y: 0, moved: 0 };
addEventListener('mousemove', (e) => {
  mouse.x = (e.clientX / innerWidth) * 2 - 1; mouse.y = -(e.clientY / innerHeight) * 2 + 1;
  const mv = Math.abs(e.movementX) + Math.abs(e.movementY);
  if (mv > 6) pad.setActive(false);
  if (mv > 1 && !pad.active) mouse.moved = performance.now();
});
canvas.addEventListener('mousedown', (e) => {
  initAudio();
  if (G.state === 'play' && G.player && G.player.weapon === 'bow' && G.player.aiming && e.button === 0) input.pressedSet.add('Space');
});
addEventListener('wheel', (e) => {
  if (G.state !== 'play' || !G.player) return;
  const P = G.player;
  if (P.aiming) { P.aimDist = clamp(P.aimDist - Math.sign(e.deltaY) * 3, 8, 62); P.mouseAim = null; mouse.moved = 0; }
  else cam.zoom = clamp(cam.zoom + Math.sign(e.deltaY) * 0.1, 0.6, 1.6);
}, { passive: true });

// ---------- 렌더러 ----------
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 0.95;
G.renderer = renderer;
const scene = new THREE.Scene();
G.scene = scene;
scene.fog = new THREE.Fog('#e8d6b4', 160, 560);
const camera = new THREE.PerspectiveCamera(58, innerWidth / innerHeight, 0.2, 2600);
G.camera = camera;
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.8;

const hemi = new THREE.HemisphereLight(0xdfeeff, 0x8a6a40, 1.05);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffe6c0, 2.5);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
const SH = 55;
Object.assign(sun.shadow.camera, { left: -SH, right: SH, top: SH, bottom: -SH, near: 1, far: 300 });
sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.06;
scene.add(sun, sun.target);
const sunDir = new THREE.Vector3(-0.55, 0.7, 0.35).normalize();

// 하늘 (툰 그라데이션 + 태양 + 띠구름)
const skyU = { top: { value: new THREE.Color('#5aa0d8') }, mid: { value: new THREE.Color('#a8d0e8') }, bot: { value: new THREE.Color('#f6d8a8') }, sunDir: { value: sunDir }, sunCol: { value: new THREE.Color('#fff0c0') } };
const sky = new THREE.Mesh(new THREE.SphereGeometry(2000, 32, 16), new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false, uniforms: skyU,
  vertexShader: `varying vec3 vW; void main(){ vW = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
  fragmentShader: `uniform vec3 top, mid, bot, sunDir, sunCol; varying vec3 vW;
    void main(){ vec3 d = normalize(vW); float h = d.y;
      vec3 c = mix(mid, top, pow(clamp(h*1.5,0.0,1.0), 0.8));
      c = mix(bot, c, smoothstep(-0.02, 0.22, h));
      float s = max(dot(d, sunDir), 0.0);
      c += sunCol*step(0.9985, s)*2.5 + sunCol*pow(s, 12.0)*0.3;
      float cl = sin(d.x*7.0 + sin(d.z*5.0)*1.7) * sin(d.z*5.0 - d.x*2.5);
      c = mix(c, vec3(1.0,0.96,0.9), step(0.6, cl) * smoothstep(0.06,0.2,h) * (1.0-smoothstep(0.32,0.55,h)) * 0.6);
      gl_FragColor = vec4(c, 1.0); }`,
}));
sky.renderOrder = -1;
scene.add(sky);

// 포스트 프로세싱: 블룸 + 색수차/채도/비네트 (게임 주스)
const rt = new THREE.WebGLRenderTarget(innerWidth, innerHeight, { type: THREE.HalfFloatType, samples: 4 });
const composer = new EffectComposer(renderer, rt);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth / 2, innerHeight / 2), 0.55, 0.5, 2.6);
composer.addPass(bloom);
const juicePass = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, chroma: { value: 0 }, sat: { value: 1.04 }, warm: { value: 0.0 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
  fragmentShader: `uniform sampler2D tDiffuse; uniform float chroma, sat, warm; varying vec2 vUv;
    void main(){ vec2 d = vUv-0.5; vec2 off = d*min(chroma, 1.2)*0.012;
      vec3 c = vec3(texture2D(tDiffuse, vUv+off).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv-off).b);
      float l = dot(c, vec3(0.299,0.587,0.114)); c = mix(vec3(l), c, sat);
      c = mix(c, c*vec3(1.08,0.95,0.82), warm);
      gl_FragColor = vec4(c,1.0); }`,
});
composer.addPass(juicePass);
composer.addPass(new OutputPass());
function onResize() {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight); composer.setSize(innerWidth, innerHeight);
  setParticleScale(innerHeight * renderer.getPixelRatio());
}
addEventListener('resize', onResize);
addEventListener('pointerdown', () => pad.setActive(false));

// ---------- 카메라 ----------
const cam = { yaw: 0, off: 0, zoom: 1, tactical: false, pos: new THREE.Vector3(0, 60, -120), look: new THREE.Vector3(), introT: 0, titleA: 0, endA: 0 };
const _tp = new THREE.Vector3(), _tl = new THREE.Vector3(), _ray = new THREE.Raycaster(), _ndc = new THREE.Vector2();
function updateCamera(rdt) {
  const P = G.player;
  let k = 8, kl = 10, fov = 58;
  if (G.state === 'title' || G.state === 'loading') {
    cam.titleA += rdt * 0.04;
    _tl.set(0, 4, 0);
    _tp.set(Math.sin(cam.titleA) * 95, 38, -Math.cos(cam.titleA) * 95);
    k = 2; kl = 2;
  } else if (G.state === 'intro') {
    cam.introT += rdt;
    const e = easeInOut(clamp(cam.introT / 4.2, 0, 1));
    const a = new THREE.Vector3(-30, 30, 60), b = behind(P, new THREE.Vector3());
    _tp.lerpVectors(a, b, e);
    _tl.lerpVectors(new THREE.Vector3(0, 3, 30), lookAtP(P, new THREE.Vector3()), e);
    k = 5; kl = 5;
  } else if (G.state === 'end' || (P && !P.alive)) {
    cam.endA += rdt * 0.25;
    const c = P ? P.pos : _tl;
    _tl.set(c.x, c.y + 3, c.z);
    _tp.set(c.x + Math.sin(cam.endA) * 22, c.y + 11, c.z - Math.cos(cam.endA) * 22);
    k = 2; kl = 3;
  } else if (P) {
    if (cam.tactical) {
      cam.yaw = dampAngle(cam.yaw, P.yaw, 3, rdt);
      _tl.set(P.pos.x + Math.sin(P.yaw) * 18, 0, P.pos.z + Math.cos(P.yaw) * 18);
      _tp.set(_tl.x - Math.sin(cam.yaw) * 40, 78, _tl.z - Math.cos(cam.yaw) * 40);
      k = 4; kl = 5;
    } else {
      let wantYaw = P.yaw;
      if (P.aiming && P.weapon === 'bow') wantYaw = Math.atan2(P.aimTarget.x - P.pos.x, P.aimTarget.z - P.pos.z);
      cam.yaw = dampAngle(cam.yaw, wantYaw, P.aiming ? 6 : 3.5, rdt);
      cam.off = damp(cam.off, P.aiming ? 0 : -pad.rx * 1.9, 6, rdt); // 패드 오른쪽 스틱: 둘러보기
      behind(P, _tp); lookAtP(P, _tl);
      k = 9; kl = 12;
      fov = 58 + (P.charging ? 8 : 0) - (P.aiming ? 6 : 0);
    }
  }
  cam.pos.x = damp(cam.pos.x, _tp.x, k, rdt); cam.pos.y = damp(cam.pos.y, _tp.y, k, rdt); cam.pos.z = damp(cam.pos.z, _tp.z, k, rdt);
  cam.look.x = damp(cam.look.x, _tl.x, kl, rdt); cam.look.y = damp(cam.look.y, _tl.y, kl, rdt); cam.look.z = damp(cam.look.z, _tl.z, kl, rdt);
  const gy = groundY(cam.pos.x, cam.pos.z) + 1.2; if (cam.pos.y < gy) cam.pos.y = gy;
  const tr = juice.trauma * juice.trauma, t = performance.now() * 0.001;
  camera.position.set(cam.pos.x + Math.sin(t * 37) * tr * 0.9, cam.pos.y + Math.sin(t * 41 + 2) * tr * 0.8, cam.pos.z + Math.sin(t * 31 + 4) * tr * 0.9);
  camera.lookAt(cam.look);
  camera.rotateZ(Math.sin(t * 23) * tr * 0.05);
  camera.fov = damp(camera.fov, fov + juice.fovKick, 8, rdt);
  camera.updateProjectionMatrix();
  // 그림자 카메라가 시점 따라가기
  const f = cam.look;
  sun.position.set(f.x + sunDir.x * 120, f.y + sunDir.y * 120, f.z + sunDir.z * 120);
  sun.target.position.copy(f);
  sky.position.copy(camera.position);
}
function behind(P, out) {
  const el = P.kind === 'elephant';
  const aim = P.aiming && P.weapon === 'bow';
  const dist = (el ? 19 : 12.5) * cam.zoom * (aim ? 0.6 : 1);
  const h = (el ? 12.5 : 6.4) * cam.zoom * (aim ? (el ? 1.05 : 0.85) : 1);
  const side = aim ? (el ? 3.6 : 1.6) : 0;
  const sx = Math.sin(cam.yaw + cam.off), sz = Math.cos(cam.yaw + cam.off);
  return out.set(P.pos.x - sx * dist - sz * side, P.pos.y + h, P.pos.z - sz * dist + sx * side);
}
function lookAtP(P, out) {
  const el = P.kind === 'elephant';
  const aim = P.aiming && P.weapon === 'bow';
  const sx = Math.sin(cam.yaw + cam.off), sz = Math.cos(cam.yaw + cam.off);
  if (aim) { out.copy(P.pos).lerp(P.aimTarget, 0.55); out.y = Math.max(out.y, P.pos.y + 1.5); out.x -= sz * 1.2; out.z += sx * 1.2; return out; }
  return out.set(P.pos.x + sx * 9, P.pos.y + (el ? 4.5 : 2.4), P.pos.z + sz * 9);
}
// 마우스 → 지면 좌표 (조준)
function mouseGround(out) {
  _ndc.set(mouse.x, mouse.y);
  _ray.setFromCamera(_ndc, camera);
  const o = _ray.ray.origin, d = _ray.ray.direction;
  let prev = 0;
  for (let t = 1; t < 260; t += 2) {
    const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t;
    if (y < groundY(x, z)) {
      let a = prev, b = t;
      for (let i = 0; i < 8; i++) { const m = (a + b) / 2; if (o.y + d.y * m < groundY(o.x + d.x * m, o.z + d.z * m)) b = m; else a = m; }
      return out.set(o.x + d.x * b, 0, o.z + d.z * b);
    }
    prev = t;
  }
  return null;
}

// ---------- 화면/상태 ----------
function showScreen(id) {
  document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('show', s.id === id));
  screenT = 0; pad.swallow(); setSel(0);
}
// ---------- 패드: 메뉴 선택 + 전투 버튼 ----------
let sel = 0, screenT = 0, lastTrauma = 0, wasConnected = false;
const menuItems = () => [...document.querySelectorAll('.screen.show .card-f, .screen.show .btn')];
function setSel(i) {
  document.querySelectorAll('.sel').forEach((b) => b.classList.remove('sel'));
  const items = menuItems(); if (!items.length) return;
  sel = (i + items.length) % items.length;
  if (pad.active) items[sel].classList.add('sel');
}
function updatePad(rdt) {
  const wasActive = pad.active;
  pad.poll(rdt); screenT += rdt;
  if (pad.connected !== wasConnected) {
    wasConnected = pad.connected;
    document.body.classList.toggle('pad-on', pad.connected);
    if (!pad.connected && wasActive && G.state === 'play') { setPause(true); return; }
  }
  if (pad.active !== wasActive) setSel(sel);
  if (!pad.active) return;
  if (pad.now.size > pad.prev.size) initAudio();
  document.body.classList.toggle('no-sound', audioBlocked() && !isMuted());

  if (document.querySelector('.screen.show')) {
    if (screenT < 0.45) return; // 전투 중 연타가 메뉴 선택으로 이어지지 않게
    if (pad.nav) { setSel(sel + (pad.nav === 'up' || pad.nav === 'left' ? -1 : 1)); sfx.ui(); }
    if (pad.pressed(BTN.A)) { const b = menuItems()[sel]; if (b) { b.click(); return; } }
    if (G.state === 'intro') { if (pad.pressed(BTN.MENU)) beginPlay(); else if (pad.pressed(BTN.B)) goTitle(); }
    else if (G.state === 'pause' && (pad.pressed(BTN.B) || pad.pressed(BTN.MENU))) setPause(false);
    return;
  }
  if (G.state !== 'play') return;
  mouse.moved = 0;
  if (pad.pressed(BTN.MENU)) { setPause(true); return; }
  if (pad.pressed(BTN.X) || pad.pressed(BTN.RT)) input.pressedSet.add('Space');
  if (pad.pressed(BTN.Y) || pad.pressed(BTN.RB)) input.pressedSet.add('KeyJ');
  if (pad.pressed(BTN.B)) input.pressedSet.add('KeyQ');
  if (pad.pressed(BTN.VIEW)) onKey({ code: 'Tab' });
  if (pad.pressed(BTN.UP)) onKey({ code: 'Digit1' });
  if (pad.pressed(BTN.LEFT) || pad.pressed(BTN.RIGHT)) onKey({ code: 'Digit2' });
  if (pad.pressed(BTN.DOWN)) onKey({ code: 'Digit3' });
  // 화면이 흔들린 만큼 진동
  const hit = juice.trauma - lastTrauma; lastTrauma = juice.trauma;
  if (hit > 0.08) pad.rumble(hit * 1.6, hit * 2, 90 + hit * 260);
}
let pendingFaction = 'carthage';
function goTitle() {
  G.state = 'title'; G.paused = false;
  hud.show(false); hideAim(); showScreen('s-title');
  stopMusic(); setBattleSound(false);
  // 배경용 군대
  setupArmies('carthage'); buildCamps(scene, 'carthage');
  if (G.player) { scene.remove(G.player.rig.root); G.player = null; }
  clearProjectiles();
}
function startBattle(faction) {
  pendingFaction = faction;
  G.faction = faction;
  clearFX(); clearProjectiles();
  setupArmies(faction);
  buildCamps(scene, faction);
  createPlayer(faction);
  G.order = 'charge'; setOrder('charge');
  G.stats = { kills: 0, maxCombo: 0, time: 0, shots: 0, hits: 0, generalKO: false };
  G.combo = 0; G.comboT = 0; G.hitstop = 0; G.slowmo = 0; G.events.length = 0;
  G.battleOver = false; G.endT = 0; flags.lowE = flags.lowA = false;
  cam.yaw = 0; cam.off = 0; cam.introT = 0; cam.tactical = false; cam.zoom = 1;
  hud.setup();
  const F = FACTIONS[faction], E = FACTIONS[enemyOf(faction)];
  $('in-side').textContent = `${F.leader} 측 · ${F.name}`;
  $('in-title').textContent = faction === 'carthage' ? '코끼리여, 로마를 짓밟아라!' : '바람의 기병, 코끼리를 흔들어라!';
  $('in-brief').innerHTML = faction === 'carthage'
    ? '기원전 202년, 북아프리카 자마 평원. 한니발은 80마리의 전투 코끼리를 앞세워 로마군을 무너뜨리려 한다.<br/>당신은 선두 코끼리의 기수 <b>우주</b>. 거대한 코끼리로 하스타티의 방패벽을 뚫고 스키피오를 쓰러뜨려라!'
    : '기원전 202년, 북아프리카 자마 평원. 스키피오는 마시니사의 누미디아 기병과 손잡고 한니발과 맞선다.<br/>당신은 누미디아 기병 <b>우주</b>. 빠른 말과 활로 코끼리를 흔들고 한니발의 진영을 무너뜨려라!';
  $('in-goal').innerHTML = `🎯 <b>승리 조건</b>: 적군(${E.name})의 사기를 0으로 만들기<br/>⭐ 적 장군 <b>${E.leader}</b>를 쓰러뜨리면 사기가 크게 떨어집니다 (적 진영 뒤쪽)<br/>⚠ 아군 사기가 0이 되거나 우주가 쓰러지면 패배`;
  showScreen('s-intro');
  G.state = 'intro';
  hud.show(false);
  initAudio(); setBattleSound(true); startMusic(); setIntensity(0.3);
  sfx.select();
}
function beginPlay() {
  if (G.state !== 'intro') return;
  showScreen(null); hud.show(true);
  G.state = 'play';
  G.startT = G.time + 3.2;
  countdownStep = 3; countdownT = 0;
  hud.countdown('3'); sfx.horn(2);
  if (G.player.kind === 'elephant') sfx.trumpet(0.8); else sfx.neigh();
  canvas.focus();
}
let countdownStep = 0, countdownT = 0;
function setPause(v) {
  if (G.state !== 'play' && G.state !== 'pause') return;
  G.paused = v; G.state = v ? 'pause' : 'play';
  showScreen(v ? 's-pause' : null);
  $('btn-mute').textContent = isMuted() ? '소리 켜기' : '소리 끄기';
  if (v) sfx.ui();
}
function endBattle(win) {
  if (G.battleOver) return;
  G.battleOver = true; G.state = 'end'; hideAim();
  G.slowmo = 1.4;
  setTimeout(() => {
    const st = G.stats;
    $('r-head').textContent = win ? '대승리!' : '패배...';
    $('r-head').className = 'r-head' + (win ? '' : ' red');
    const F = FACTIONS[G.faction], E = FACTIONS[enemyOf(G.faction)];
    $('r-sub').textContent = win ? `${E.name}군이 무너졌다! ${F.leader}의 이름이 역사에 새겨진다.` : (G.player && !G.player.alive ? '우주가 쓰러졌다... 다시 일어나 싸우자!' : `${F.name}군의 사기가 꺾였다...`);
    const s = Math.floor(st.time);
    $('r-kills').textContent = st.kills + '명';
    $('r-combo').textContent = st.maxCombo + ' 콤보';
    $('r-time').textContent = `${Math.floor(s / 60)}분 ${s % 60}초`;
    $('r-acc').textContent = st.shots ? Math.round((st.hits / st.shots) * 100) + '%' : '-';
    $('r-gen').textContent = st.generalKO ? `${E.leader} 격파! ⭐` : '격파 실패';
    let score = st.kills + st.maxCombo * 0.6 + (st.generalKO ? 40 : 0) + (win ? 30 : 0);
    const g = !win ? (score > 60 ? 'B' : 'C') : score > 170 ? 'S' : score > 120 ? 'A' : score > 80 ? 'B' : 'C';
    $('r-grade').textContent = g;
    showScreen('s-result'); hud.show(false);
    stopMusic(); setBattleSound(false);
    if (win) sfx.victory(); else sfx.defeat();
  }, 2600);
  hud.banner(win ? '승리!' : '패배', win ? '적군이 도망친다!' : '', win ? 'gold' : 'red', 2.5);
}

// 버튼
document.querySelectorAll('.card-f').forEach((b) => b.addEventListener('click', () => { initAudio(); startBattle(b.dataset.f); }));
document.querySelectorAll('.card-f').forEach((b) => b.addEventListener('mouseenter', () => { initAudio(); sfx.ui(); }));
$('btn-begin').onclick = () => beginPlay();
$('btn-resume').onclick = () => setPause(false);
$('btn-restart').onclick = () => { G.paused = false; startBattle(G.faction); };
$('btn-mute').onclick = () => { setMuted(!isMuted()); $('btn-mute').textContent = isMuted() ? '소리 켜기' : '소리 끄기'; };
$('btn-quit').onclick = () => goTitle();
$('btn-r-retry').onclick = () => startBattle(G.faction);
$('btn-r-swap').onclick = () => startBattle(enemyOf(G.faction));
$('btn-r-title').onclick = () => goTitle();

function onKey(e) {
  if (G.state === 'title') {
    if (e.code === 'Digit1' || e.code === 'ArrowLeft') startBattle('carthage');
    if (e.code === 'Digit2' || e.code === 'ArrowRight') startBattle('rome');
    return;
  }
  if (G.state === 'intro' && (e.code === 'Enter' || e.code === 'Space')) { beginPlay(); return; }
  if (e.code === 'Escape' || e.code === 'KeyP') { if (G.state === 'play') setPause(true); else if (G.state === 'pause') setPause(false); return; }
  if (e.code === 'KeyM') { setMuted(!isMuted()); hud.toast(isMuted() ? '🔇 음소거' : '🔊 소리 켬', 1.2); }
  if (G.state === 'pause' && e.code === 'KeyR') { startBattle(G.faction); return; }
  if (G.state !== 'play') { if (G.state === 'end' && e.code === 'Enter' && $('s-result').classList.contains('show')) startBattle(G.faction); return; }
  if (e.code === 'Tab' && !e.repeat) { cam.tactical = !cam.tactical; sfx.ui(); hud.toast(cam.tactical ? '🗺 전술 시점' : '🎥 기수 시점', 1); }
  const orders = { Digit1: 'charge', Digit2: 'hold', Digit3: 'follow' };
  if (orders[e.code] && !e.repeat) {
    const o = orders[e.code];
    setOrder(o); hud.order(true);
    sfx.horn(o === 'charge' ? 0 : o === 'hold' ? 1 : 2);
    hud.banner(o === 'charge' ? '전군 돌격!' : o === 'hold' ? '대열 유지!' : '나를 따르라!', o === 'charge' ? '모든 아군이 가장 가까운 적에게 돌격합니다' : o === 'hold' ? '아군이 현재 위치를 지킵니다' : '아군이 우주의 뒤를 따릅니다', 'gold', 1.6);
  }
}

// ---------- 이벤트 처리 ----------
const flags = { lowE: false, lowA: false };
function handleEvents() {
  const E = FACTIONS[enemyOf(G.faction)], F = FACTIONS[G.faction];
  for (const ev of G.events) {
    switch (ev.type) {
      case 'general':
        if (ev.team === 1) { G.stats.generalKO = true; G.slowmo = 1.2; hud.banner(`적장 ${E.leader} 격파!`, '적군의 사기가 크게 꺾였다!', 'gold', 3); sfx.generalDown(); flash(0.4, '#ffe8a0'); shake(0.5); }
        else { hud.banner(`${F.leader}가 쓰러졌다!`, '아군의 사기가 크게 떨어진다!', 'red', 3); sfx.defeat(); }
        break;
      case 'reinforce': hud.toast(`📯 아군 증원 ${ev.n}명이 도착했습니다`, 2.2); break;
      case 'praise': hud.banner(ev.text, `${ev.n} 콤보!`, 'gold', 1.2); break;
      case 'special': hud.banner(ev.kind === 'elephant' ? '대지 진동!' : '질풍 투창!', '', 'gold', 1.3); break;
      case 'spReady': sfx.ready(); hud.toast(`⚡ 필살기 준비 완료! ${pad.active ? 'B 버튼' : 'Q'}`, 2); break;
      case 'weapon': hud.weapon(); break;
      case 'toast': hud.toast(ev.text, 1.8); break;
      case 'playerDown': hud.banner('우주가 쓰러졌다!', '', 'red', 2.5); break;
    }
  }
  G.events.length = 0;
}

// ---------- 메인 루프 ----------
const physStep = 1 / 60;
let acc = 0, last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const rdt = Math.min(0.05, (now - last) / 1000); last = now;
  tick(rdt);
}
function tick(rdt) {
  const _p0 = performance.now();
  if (G.state === 'loading') { renderer.render(scene, camera); return; }
  updatePad(rdt);
  let scale = 1;
  if (G.hitstop > 0) { G.hitstop -= rdt; scale = 0.05; }
  if (G.slowmo > 0) { G.slowmo -= rdt; scale = Math.min(scale, 0.3); }
  const dt = G.paused ? 0 : rdt * scale;
  if (!G.paused) {
    G.time += dt;
    if (G.state === 'play') G.stats.time += dt;
    // 조준 마우스
    const P = G.player;
    if (P && P.aiming && performance.now() - mouse.moved < 4000) P.mouseAim = mouseGround(P.mouseAim || new THREE.Vector3());
    else if (P) P.mouseAim = null;
    if (P && (input.down('ArrowUp') || input.down('ArrowDown') || input.down('ArrowLeft') || input.down('ArrowRight'))) { mouse.moved = 0; }
    updatePlayer(dt, input);
    updateUnits(dt);
    updateProjectiles(dt);
    acc += dt;
    let n = 0;
    while (acc >= physStep && n < 3) { G.phys.step(); acc -= physStep; n++; }
    if (n === 3) acc = 0;
    if (G.comboT > 0) { G.comboT -= dt; if (G.comboT <= 0) G.combo = 0; }
    // 카운트다운
    if (G.state === 'play' && countdownStep > 0) {
      countdownT += rdt;
      if (countdownT >= 1) {
        countdownT = 0; countdownStep--;
        if (countdownStep > 0) { hud.countdown(String(countdownStep)); sfx.horn(2); }
        else { hud.countdown('전투 개시!'); sfx.horn(0); shake(0.2); setIntensity(0.7); }
      }
    }
    if (G.state === 'play') {
      if (!flags.lowE && G.morale[1] < 30) { flags.lowE = true; hud.banner('적군이 흔들린다!', '조금만 더 몰아붙여라!', 'gold', 2); setIntensity(1); }
      if (!flags.lowA && G.morale[0] < 30) { flags.lowA = true; hud.banner('아군 사기 저하!', '적을 날려 사기를 되찾아라!', 'red', 2); }
      if (G.morale[1] <= 0) endBattle(true);
      else if (G.morale[0] <= 0 || (P && !P.alive && P.deadT > 1.5)) endBattle(false);
      // 전투 강도 → 음악/함성
      const fighting = Math.min(1, (G.teams[0].length + G.teams[1].length) / 200);
      if (Math.random() < 0.01) setIntensity(G.time > G.startT ? 0.5 + fighting * 0.5 : 0.3);
    }
    handleEvents();
  }
  updateFX(dt, rdt, camera);
  renderUnits(G.time);
  updateCamera(rdt);
  // 주스 오버레이
  $('flash').style.opacity = juice.flash; $('flash').style.background = juice.flashColor;
  const P = G.player;
  juice.lowhp = Math.max(0, juice.lowhp - rdt * 1.5);
  const hpLow = P && G.state === 'play' ? clamp(1 - P.hp / P.maxHp / 0.35, 0, 1) * (0.5 + Math.sin(G.time * 6) * 0.2) : 0;
  $('lowhp').style.opacity = Math.max(juice.lowhp, hpLow);
  $('speedlines').style.opacity = P && P.charging && G.state === 'play' ? Math.min(0.85, Math.abs(P.speed) / P.cfg.run) : 0;
  juicePass.uniforms.chroma.value = juice.chroma * 0.7 + juice.trauma * 0.4;
  juicePass.uniforms.warm.value = G.state === 'end' ? 0.35 : 0.08;
  if (G.state === 'play' || G.state === 'pause' || G.state === 'end') hud.update(rdt);
  const _p1 = performance.now();
  composer.render();
  G.perf = { sim: _p1 - _p0, render: performance.now() - _p1 };
  input.endFrame();
}

// ---------- 시작 ----------
async function boot() {
  $('loading-txt').textContent = '물리 엔진(Rapier) 불러오는 중...';
  await RAPIER.init();
  G.RAPIER = RAPIER;
  G.phys = new RAPIER.World({ x: 0, y: -22, z: 0 });
  G.phys.timestep = physStep;
  $('loading-txt').textContent = '자마 평원을 그리는 중...';
  await new Promise((r) => setTimeout(r, 30));
  initWorld(scene);
  initFX(scene);
  initUnits(scene);
  initCombat(scene);
  initPlayerFX(scene);
  onResize();
  goTitle();
  // 셰이더 미리 컴파일
  renderer.compile(scene, camera);
  requestAnimationFrame(frame);
  window.__G = G; // 디버그용
  window.__tick = (n = 1, d = 1 / 60) => { for (let i = 0; i < n; i++) tick(d); };
  window.__input = input;
}
boot().catch((e) => { console.error(e); $('loading-txt').textContent = '오류: ' + e.message; });
