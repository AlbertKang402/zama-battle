// HUD: 사기 바, 체력/질주/필살기, 무기 패널, 군령, 미니맵, 콤보, 배너, 토스트
import { G, FACTIONS, enemyOf, clamp } from './ctx.js';
import { army } from './units.js';

const $ = (id) => document.getElementById(id);
let bannerT = 0, toastT = 0, mapTick = 0, lastHp = 1, lastCombo = 0, spReady = false, lastAmmo = -1;
const mm = $('minimap'), mx = mm.getContext('2d');

export const hud = {
  setup() {
    const F0 = FACTIONS[G.faction], F1 = FACTIONS[enemyOf(G.faction)];
    $('m-left-name').textContent = '아군 ' + F0.name;
    $('m-right-name').textContent = '적군 ' + F1.name;
    $('m-left-fill').style.setProperty('--c', F0.color);
    $('m-right-fill').style.setProperty('--c', F1.color);
    $('m-left-flag').style.background = F0.color;
    $('m-right-flag').style.background = F1.color;
    $('portrait-ico').textContent = G.faction === 'carthage' ? '🐘' : '🐎';
    $('hero-role').textContent = F0.heroName;
    $('bow-name').textContent = G.faction === 'carthage' ? '불화살' : '활';
    $('sp-txt').innerHTML = (G.faction === 'carthage' ? '대지 진동' : '질풍 투창') + ' <kbd class="k">Q</kbd><kbd class="p">B</kbd>';
    lastHp = 1; lastCombo = 0; spReady = false; lastAmmo = -1;
    this.weapon(); this.order();
    $('combo').classList.add('hidden');
  },
  show(v) { $('hud').classList.toggle('hidden', !v); },
  banner(main, sub = '', cls = '', t = 2.2) {
    const m = $('banner-main'); m.textContent = main; m.className = cls;
    $('banner-sub').textContent = sub;
    const b = $('banner'); b.classList.remove('show'); void b.offsetWidth; b.classList.add('show');
    bannerT = t;
  },
  toast(text, t = 2) { $('toast').textContent = text; $('toast').classList.add('show'); toastT = t; },
  countdown(text) { const c = $('countdown'); c.textContent = text; c.classList.remove('go'); void c.offsetWidth; c.classList.add('go'); },
  weapon() {
    const P = G.player; if (!P) return;
    $('w-spear').classList.toggle('on', P.weapon === 'spear');
    $('w-bow').classList.toggle('on', P.weapon === 'bow');
    const el = $(P.weapon === 'spear' ? 'w-spear' : 'w-bow'); el.classList.remove('pulse'); void el.offsetWidth; el.classList.add('pulse');
  },
  order(flash) {
    document.querySelectorAll('#orders .cmd').forEach((c) => {
      c.classList.toggle('on', c.dataset.o === G.order);
      if (flash && c.dataset.o === G.order) { c.classList.remove('flash'); void c.offsetWidth; c.classList.add('flash'); }
    });
  },
  update(rdt) {
    const P = G.player;
    if (bannerT > 0) { bannerT -= rdt; if (bannerT <= 0) $('banner').classList.remove('show'); }
    if (toastT > 0) { toastT -= rdt; if (toastT <= 0) $('toast').classList.remove('show'); }
    // 사기
    const m0 = clamp(G.morale[0], 0, 100), m1 = clamp(G.morale[1], 0, 100);
    $('m-left-fill').style.width = m0 + '%'; $('m-left-lag').style.width = m0 + '%';
    $('m-right-fill').style.width = m1 + '%'; $('m-right-lag').style.width = m1 + '%';
    $('m-left-count').textContent = `${G.teams[0].length}+${army.reserve[0]}`;
    $('m-right-count').textContent = `${G.teams[1].length}+${army.reserve[1]}`;
    const s = Math.floor(G.stats.time);
    $('clock').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    if (!P) return;
    const hp = P.hp / P.maxHp;
    $('hp-fill').style.width = hp * 100 + '%'; $('hp-lag').style.width = hp * 100 + '%';
    $('hp-fill').classList.toggle('low', hp < 0.3);
    $('hp-txt').textContent = `${Math.ceil(P.hp)} / ${P.maxHp}`;
    if (hp < lastHp - 0.005) { const p = $('portrait'); p.classList.remove('hurt'); void p.offsetWidth; p.classList.add('hurt'); }
    lastHp = hp;
    $('st-fill').style.width = P.stamina + '%';
    $('sp-fill').style.width = P.special + '%';
    const ready = P.special >= 100;
    $('sp-bar').classList.toggle('ready', ready);
    if (ready && !spReady) { G.events.push({ type: 'spReady' }); }
    spReady = ready;
    // 화살
    if (P.ammo !== lastAmmo) {
      lastAmmo = P.ammo;
      let h = ''; for (let i = 0; i < P.cfg.ammo; i++) h += `<i class="${i < P.ammo ? '' : 'e'}"></i>`;
      $('ammo').innerHTML = h;
    }
    $('aimhint').classList.toggle('hidden', !(P.aiming && P.weapon === 'bow' && P.alive));
    // 콤보
    const cb = $('combo');
    if (G.combo >= 2) {
      cb.classList.remove('hidden');
      $('combo-n').textContent = G.combo;
      $('combo-bar').style.width = clamp(G.comboT / 2.6, 0, 1) * 100 + '%';
      if (G.combo !== lastCombo) { cb.classList.remove('bump'); void cb.offsetWidth; cb.classList.add('bump'); }
    } else cb.classList.add('hidden');
    lastCombo = G.combo;
    if (++mapTick % 3 === 0) drawMap();
  },
};

function drawMap() {
  const W = mm.width, H = mm.height;
  mx.fillStyle = '#c8ad62'; mx.fillRect(0, 0, W, H);
  // 중앙 흙길
  mx.fillStyle = 'rgba(160,120,70,.35)'; mx.fillRect(0, H * 0.35, W, H * 0.3);
  const X = (x) => (1 - (x + 140) / 280) * W, Z = (z) => (1 - (z + 128) / 256) * H;
  // 막사
  mx.fillStyle = 'rgba(42,26,18,.25)'; mx.fillRect(X(45), Z(-96), X(-45) - X(45), Z(-112) - Z(-96)); mx.fillRect(X(45), Z(112), X(-45) - X(45), Z(96) - Z(112));
  const c0 = FACTIONS[G.faction].color, c1 = FACTIONS[enemyOf(G.faction)].color;
  for (const u of G.units) {
    if (!u.alive) continue;
    const x = X(u.pos.x), y = Z(u.pos.z);
    mx.fillStyle = u.team === 0 ? c0 : c1;
    if (u.isGeneral) { star(x, y, 6, u.team === 0 ? c0 : c1); continue; }
    if (u.def.role === 'elephant') { mx.fillRect(x - 3, y - 3, 6, 6); mx.strokeStyle = '#2a1a12'; mx.lineWidth = 1; mx.strokeRect(x - 3, y - 3, 6, 6); continue; }
    mx.fillRect(x - 1.5, y - 1.5, 3, 3);
  }
  const P = G.player;
  if (P) {
    const x = X(P.pos.x), y = Z(P.pos.z);
    mx.save(); mx.translate(x, y); mx.rotate(Math.PI - P.yaw);
    mx.fillStyle = '#ffd24a'; mx.strokeStyle = '#2a1a12'; mx.lineWidth = 2;
    mx.beginPath(); mx.moveTo(0, 8); mx.lineTo(-6, -6); mx.lineTo(0, -3); mx.lineTo(6, -6); mx.closePath(); mx.fill(); mx.stroke();
    mx.restore();
  }
}
function star(x, y, r, col) {
  mx.save(); mx.translate(x, y); mx.beginPath();
  for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2 - Math.PI / 2, rr = i % 2 ? r * 0.45 : r; mx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
  mx.closePath(); mx.fillStyle = '#ffd24a'; mx.fill(); mx.strokeStyle = col; mx.lineWidth = 2; mx.stroke(); mx.restore();
}
