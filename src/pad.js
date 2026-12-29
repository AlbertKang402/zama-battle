// 조이스틱(게임패드) 입력 — Xbox 배열 기준(표준 매핑). 여러 패드가 잡히면 입력을 합쳐서 사용한다.
import { clamp } from './ctx.js';

const B = { A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, VIEW: 8, MENU: 9, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 };
const DEAD = 0.18;
const NAV_FIRST = 0.38, NAV_NEXT = 0.16; // 메뉴에서 누르고 있을 때 반복 간격(초)

export const pad = {
  connected: false,
  active: false,          // 마지막 입력이 패드였는가 (안내 문구/조준 방식 전환)
  lx: 0, ly: 0, rx: 0, ry: 0, // 스틱: 오른쪽 +, 아래 +
  now: new Set(), prev: new Set(),
  nav: null, navDir: null, navT: 0,
  down(b) { return this.now.has(b); },
  pressed(b) { return this.now.has(b) && !this.prev.has(b); },
  released(b) { return !this.now.has(b) && this.prev.has(b); },
  // 지금 눌려 있는 버튼은 뗐다가 다시 눌러야 인식되게 한다 (화면이 바뀔 때)
  swallow() { this.prev = new Set(this.now); this.navT = NAV_FIRST; },
  setActive(v) {
    if (this.active === v) return;
    this.active = v;
    document.body.classList.toggle('pad', v);
  },
  poll(rdt) {
    let list = [];
    try { list = [...(navigator.getGamepads ? navigator.getGamepads() : [])].filter((g) => g && g.connected); } catch { /* 권한 없음 */ }
    this.connected = list.length > 0;
    this.prev = this.now; this.now = new Set();
    let L = [0, 0], R = [0, 0];
    for (const g of list) {
      const std = g.mapping === 'standard';
      g.buttons.forEach((b, i) => {
        if (!std && i > 3) return; // 비표준 패드는 스틱 + 버튼 4개만 신뢰
        if (b.pressed || b.value > 0.35) this.now.add(i);
      });
      L = stronger(L, stick(g.axes[0], g.axes[1]));
      if (std) R = stronger(R, stick(g.axes[2], g.axes[3]));
    }
    [this.lx, this.ly] = L; [this.rx, this.ry] = R;
    if (this.now.size || Math.hypot(...L) > 0.25 || Math.hypot(...R) > 0.25) this.setActive(true);
    else if (!this.connected) this.setActive(false);
    // 메뉴 방향 입력 (십자키 또는 왼쪽 스틱)
    const d = this.down(B.UP) || this.ly < -0.55 ? 'up' : this.down(B.DOWN) || this.ly > 0.55 ? 'down'
      : this.down(B.LEFT) || this.lx < -0.55 ? 'left' : this.down(B.RIGHT) || this.lx > 0.55 ? 'right' : null;
    this.nav = null;
    if (d !== this.navDir) { this.navDir = d; this.nav = d; this.navT = NAV_FIRST; }
    else if (d && (this.navT -= rdt) <= 0) { this.nav = d; this.navT = NAV_NEXT; }
  },
  rumble(strong, weak, ms) {
    if (!this.active) return;
    let list = []; try { list = navigator.getGamepads(); } catch { return; }
    for (const g of list) {
      const a = g && g.vibrationActuator;
      if (a && a.playEffect) a.playEffect('dual-rumble', { duration: ms, strongMagnitude: clamp(strong, 0, 1), weakMagnitude: clamp(weak, 0, 1) }).catch(() => {});
    }
  },
};
export const BTN = B;

// 원형 데드존: 살짝 쏠린 스틱은 무시하고, 나머지 구간을 0~1로 다시 편다
function stick(x = 0, y = 0) {
  const m = Math.hypot(x, y);
  if (!(m > DEAD)) return [0, 0];
  const k = Math.min(1, (m - DEAD) / (0.95 - DEAD)) / m;
  return [x * k, y * k];
}
function stronger(a, b) { return Math.hypot(...b) > Math.hypot(...a) ? b : a; }
