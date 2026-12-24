// SLOP CITY rooms: the ground floor behind every door. A room is built when the player comes near and is one mesh with
// one painted atlas; its light is baked into the vertex colours. The house seed gives the same room on every phone.
import * as THREE from 'three';

const HP = Math.PI / 2, CEIL = 3.4, KEEP = 3, UNIT = [0, 0, 1, 1];
const PLANKS = 1, CHECK = 2, CONCRETE = 3, CARPET = 4, PAPER = 5, PANEL = 6, TILES = 7, GOODS = 8, BOOKS = 9, SERVER = 10, POSTER = 11, SCREEN = 12, NIGHT = 13, CRATE = 14, BOTTLES = 15; // atlas cells, 0 is white

// row: along inner walls, low: along street walls (null = same as row, no windows), mid: in the room.
// aisle: everything in the middle stands in the same direction. drop: hanging lamps.
const KINDS = {
  cafe: { floor: [CHECK, 0xc8b49a], wall: [PAPER, 0xb98f66], panel: 0x5a3c28, light: 0xffc892, row: ['shelf', 'plant', 'sofa'], low: ['plant', 'sofa'], mid: ['table', 'table', 'table', 'plant'], desk: 'counter', drop: true },
  bar: { floor: [PLANKS, 0x7a5238], wall: [PAPER, 0x7d4038], panel: 0x3c2820, light: 0xffaa66, row: ['bottles', 'bottles', 'sofa', 'arcade'], low: ['sofa', 'plant'], mid: ['table', 'table', 'pool'], desk: 'counter', drop: true },
  shop: { floor: [CHECK, 0xd0d0cc], wall: [TILES, 0xc8ccc8], panel: 0x5a6a68, light: 0xf6f0e2, row: ['shelf', 'shelf', 'fridge'], low: ['crates', 'plant'], mid: ['shelf'], desk: 'counter', aisle: true },
  books: { floor: [PLANKS, 0xa8784e], wall: [PAPER, 0xa89670], panel: 0x523a28, light: 0xffd2a0, row: ['books'], low: ['sofa', 'plant'], mid: ['books', 'books', 'table'], desk: 'counter', aisle: true },
  gym: { floor: [CARPET, 0x5a626a], wall: [CONCRETE, 0xb0aca4], panel: 0x8a4228, light: 0xe6eeff, row: ['locker', 'weights'], low: ['weights', 'plant'], mid: ['treadmill', 'weights', 'weights'], desk: 'counter' },
  clinic: { floor: [CHECK, 0xc4d4d4], wall: [TILES, 0xd4e0de], panel: 0x6a9490, light: 0xeaf4ff, row: ['locker', 'shelf'], low: ['plant', 'sofa'], mid: ['bed', 'desk'], desk: 'counter' },
  lobby: { floor: [TILES, 0xb0aca2], wall: [PAPER, 0xa29c90], panel: 0x444a50, light: 0xffe2bc, row: ['plant', 'sofa', 'books'], low: ['plant', 'sofa'], mid: ['sofa', 'table', 'plant'], desk: 'counter' },
  office: { floor: [CARPET, 0x64707c], wall: [PAPER, 0xb8bcbc], panel: 0x8e9294, light: 0xe8f0ff, row: ['locker', 'books', 'plant'], low: ['plant', 'crates'], mid: ['desk'], desk: 'counter', aisle: true },
  flat: { floor: [PLANKS, 0xb0845a], wall: [PAPER, 0xc4ac88], panel: 0x8e785c, light: 0xffc58a, row: ['books', 'kitchen', 'bed', 'tv'], low: ['sofa', 'plant'], mid: ['table', 'sofa', 'bed'], drop: true },
  depot: { floor: [CONCRETE, 0x94928c], wall: [CONCRETE, 0x929494], panel: 0x646666, light: 0xffdcb0, row: ['pallet', 'crates'], low: null, mid: ['pallet', 'pallet', 'crates'], desk: 'desk', aisle: true },
  servers: { floor: [TILES, 0x9aa4ac], wall: [CONCRETE, 0x7c848e], panel: 0x343c48, light: 0xcfe2ff, row: ['server', 'server', 'server', 'locker'], low: ['crates', 'plant'], mid: ['server'], desk: 'counter', aisle: true },
};

export function createInteriors(G, { Batch, C, generator, SIDE, spot, WALL, CUT, cut }) {
  // ---------- painted atlas, 4 x 4 cells ----------
  function paintAtlas() {
    const T = 128, cv = document.createElement('canvas'); cv.width = cv.height = T * 4;
    const g = cv.getContext('2d'), rr = generator(0x51ab), Q = (a, b) => a + rr() * (b - a), any = a => a[Math.floor(rr() * a.length)];
    const r = (c, x, y, w, h) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
    const speck = (n, a) => { for (let i = 0; i < n; i++) r(rr() < .5 ? `rgba(0,0,0,${a})` : `rgba(255,255,255,${a})`, rr() * T, rr() * T, Q(1, 4), Q(1, 4)); };
    const cell = (id, base, draw) => { g.save(); g.translate((id & 3) * T, (id >> 2) * T); g.beginPath(); g.rect(0, 0, T, T); g.clip(); r(base, 0, 0, T, T); if (draw) draw(); g.restore(); };
    const stock = (rows, colours, w0, w1) => { // goods standing on boards
      const step = T / rows;
      for (let i = 0; i < rows; i++) {
        const y = (i + 1) * step - 4;
        for (let x = 2; x < T - 4;) { const w = Q(w0, w1), h = step * Q(.45, .82), c = any(colours); r(c, x, y - h, Math.min(w, T - 3 - x), h); r('rgba(255,255,255,.2)', x, y - h, 1.5, h); r('rgba(0,0,0,.25)', x, y - h * .5, Math.min(w, T - 3 - x), 2); x += w + Q(.5, 3); }
        r('#6a5844', 0, y, T, 4);
      }
    };
    cell(0, '#fff');
    cell(PLANKS, '#d8d0c8', () => { for (let i = 0; i < 8; i++) { r(`rgba(0,0,0,${Q(0, .2)})`, 0, i * 16, T, 16); r('rgba(0,0,0,.5)', 0, i * 16, T, 1); r('rgba(0,0,0,.45)', Q(8, 120), i * 16, 1, 16); for (let k = 0; k < 5; k++) r('rgba(0,0,0,.09)', Q(0, 90), i * 16 + Q(2, 14), Q(20, 60), 1); } });
    cell(CHECK, '#f0f0f0', () => { for (let i = 0; i < 16; i++) if ((i + (i >> 2)) & 1) r('#8a8886', (i & 3) * 32, (i >> 2) * 32, 32, 32); for (let i = 0; i < 4; i++) { r('#777', i * 32, 0, 1, T); r('#777', 0, i * 32, T, 1); } speck(90, .08); });
    cell(CONCRETE, '#d0d0d0', () => { speck(420, .04); r('rgba(0,0,0,.25)', 0, 0, T, 1); r('rgba(0,0,0,.25)', 0, 0, 1, T); });
    cell(CARPET, '#d4d4d4', () => { speck(1500, .045); r('rgba(0,0,0,.14)', 0, 0, T, 1); r('rgba(0,0,0,.14)', 0, 0, 1, T); });
    cell(PAPER, '#e2e2e2', () => { for (let i = 0; i < 8; i++) r('rgba(0,0,0,.07)', i * 16, 0, 7, T); speck(120, .04); r('#7a7068', 0, T - 5, T, 5); });
    cell(PANEL, '#e0e0e0', () => { for (const x of [8, 72]) { r('rgba(0,0,0,.35)', x, 16, 48, 84); r('#d2d2d2', x + 3, 19, 45, 81); } r('#f6f6f6', 0, 0, T, 7); r('rgba(0,0,0,.4)', 0, T - 14, T, 14); });
    cell(TILES, '#eeeeee', () => { for (let i = 0; i < 16; i++) r(`rgba(0,0,0,${Q(0, .08)})`, (i & 3) * 32, (i >> 2) * 32, 32, 32); for (let i = 0; i < 4; i++) { r('#9a9a98', i * 32, 0, 1.5, T); r('#9a9a98', 0, i * 32, T, 1.5); } });
    cell(GOODS, '#2a221c', () => stock(4, ['#b04a34', '#d0a040', '#5c8a48', '#e0d8c4', '#3c6a90', '#8a5aa0', '#c87838'], 6, 15));
    cell(BOOKS, '#231a14', () => stock(5, ['#7a2e28', '#2c4a66', '#b89a66', '#3e5c40', '#94683a', '#5a4470', '#d0c4a8'], 3, 7));
    cell(BOTTLES, '#1e1612', () => stock(4, ['#3a6a40', '#9a5a20', '#c8a050', '#6a2a24', '#a8b8b8', '#2c4450'], 4, 7));
    cell(SERVER, '#14171c', () => { for (let y = 3; y < T - 6; y += 10) { r('#262b33', 5, y, T - 10, 8); r('#0b0d10', 34, y + 2, 56, 4); for (let k = 0; k < 4; k++) if (rr() < .8) r(any(['#48ff90', '#48ff90', '#ffb040', '#50a8ff']), 10 + k * 5, y + 3, 2.5, 2.5); if (rr() < .3) r('#48c8ff', 98, y + 3, 16, 2); } });
    cell(POSTER, '#efe6d2', () => { r('#22303c', 6, 6, T - 12, T - 12); r('#c8703c', 14, 14, T - 28, 46); g.fillStyle = '#f4ead4'; g.textAlign = 'center'; g.font = '700 21px sans-serif'; g.fillText('IT WORKED', 64, 84); g.fillText('YESTERDAY', 64, 107); g.beginPath(); g.arc(64, 38, 15, 0, 7); g.fill(); });
    cell(SCREEN, '#0c1a26', () => { r('#1c4058', 0, 0, T, 12); for (let i = 0; i < 9; i++) r(any(['#58d0a0', '#d0b060', '#6aa8e0', '#8a94a0']), 8 + Q(0, 24), 22 + i * 11, Q(20, 74), 5); });
    cell(NIGHT, '#080c12', () => { for (let i = 0; i < 22; i++) { g.fillStyle = any(['rgba(255,176,90,.35)', 'rgba(255,214,160,.25)', 'rgba(120,160,210,.2)']); g.beginPath(); g.arc(Q(0, T), Q(40, T), Q(2, 8), 0, 7); g.fill(); } r('#8a8074', 0, 0, T, 7); r('#8a8074', 0, T - 9, T, 9); r('#8a8074', 0, 0, 6, T); r('#8a8074', T - 6, 0, 6, T); r('#8a8074', 61, 0, 6, T); });
    cell(CRATE, '#a8865c', () => { for (let i = 0; i < 6; i++) { r(`rgba(0,0,0,${Q(.02, .2)})`, 0, i * 21.4, T, 20); r('rgba(0,0,0,.6)', 0, i * 21.4, T, 1.5); } for (const x of [0, T - 15]) { r('#8a6a44', x, 0, 15, T); r('rgba(0,0,0,.4)', x ? x - 1 : 15, 0, 1.5, T); } r('#2c241c', 42, 52, 44, 22); r('#d8c8a0', 48, 58, 32, 3); r('#d8c8a0', 48, 65, 22, 3); });
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    return t;
  }

  const mat = new THREE.MeshBasicMaterial({ map: paintAtlas(), vertexColors: true });
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, cut);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', () => '#include <common>\nvarying vec3 vW;\n' + CUT)
      .replace('#include <color_fragment>', () => '#include <color_fragment>\nfloat brk = vW.y > .06 ? cutAt(vW) : 9.; if (brk < 1.) discard; diffuseColor.rgb *= smoothstep(.9, 1.5, brk);');
  };
  mat.customProgramCacheKey = () => 'city-room';

  // ---------- batch that bakes: light(x, y, z, normal) for normal faces, glow for things that shine ----------
  class Bake extends Batch {
    constructor(light, tint) { super(); this.light = light; this.tint = tint; this.tile = 0; this.glow = 0; }
    vert(x, y, z, nx, ny, nz, c, u, v) {
      const t = this.tile, L = this.tint, k = this.glow || this.light(x, y, z, nx, ny, nz);
      this.p.push(x, y, z); this.n.push(nx, ny, nz);
      if (this.glow) this.c.push(c.r * k, c.g * k, c.b * k); else this.c.push(c.r * k * L.r, c.g * k * L.g, c.b * k * L.b);
      if (!t) u = v = .5;
      this.u.push(((t & 3) + .02 + u * .96) / 4, 1 - ((t >> 2) + .98 - v * .96) / 4);
    }
  }

  // ---------- furniture. Local axes of the item being drawn: u to its side, q to its front ----------
  let m = null, X = 0, Z = 0, A = 0, S = 0, K = 1;
  const box = (u, y, q, w, h, d, hex) => m.box(X + K * u + S * q, y, Z - S * u + K * q, w, h, d, C(hex), A);
  function face(u, y0, y1, q, w, tile, glow = 0, hex = 0xffffff, turn = 0) {
    m.tile = tile; m.glow = glow; m.wall(A + turn, X, Z, q, turn ? -u : u, y0, y1, w / 2, C(hex), UNIT); m.tile = 0; m.glow = 0;
  }
  const faces = (u, y0, y1, q, w, tile, glow, hex) => { face(u, y0, y1, q, w, tile, glow, hex); face(u, y0, y1, q, w, tile, glow, hex, Math.PI); };
  function crate(u, y, q, s, h, hex = 0xffffff) {
    const cx = X + K * u + S * q, cz = Z - S * u + K * q; m.tile = CRATE;
    for (let i = 0; i < 4; i++) m.wall(A + i * HP, cx, cz, s / 2, 0, y, y + h, s / 2, C(hex), UNIT);
    m.top(cx, y + h, cz, s, s, C(hex), A, true); m.tile = 0;
  }
  const chair = (u, q, hex) => { box(u, .43, q, .44, .06, .44, hex); box(u, 0, q, .3, .43, .3, 0x24201c); box(u + Math.sign(u) * .2, .49, q, .05, .46, .44, hex); };
  const rack = (tile, hex, w, d, h, glow) => [w, d, h, () => { box(0, 0, 0, w, h, d, hex); faces(0, .1, h - .06, d / 2 + .006, w - .1, tile, glow); }];
  const CLOTH = [0x7a3a30, 0x3c5a6a, 0x6a6a40, 0x8a6a48, 0x54406a, 0x4a5a54];
  const ITEMS = { // width, depth, height, draw(v): v = 0-1 picks a variant
    shelf: rack(GOODS, 0x4a3c30, 1.9, .55, 2, 0),
    books: rack(BOOKS, 0x4c3626, 1.9, .5, 2.2, 0),
    bottles: rack(BOTTLES, 0x3a281e, 1.9, .45, 2.1, .75),
    server: rack(SERVER, 0x1c2026, 1.6, 1, 2.2, 1.1),
    pallet: rack(CRATE, 0x9a4a20, 2.6, 1.1, 2.7, 0),
    fridge: rack(GOODS, 0xc8ccd0, 1.4, .75, 2, 1.15),
    locker: [1.5, .5, 1.9, () => { box(0, 0, 0, 1.5, 1.9, .48, 0x7c868c); face(0, .06, 1.86, .246, 1.44, PANEL, 0, 0x98a4aa); }],
    crates: [1.6, 1.4, 1.4, v => { crate(-.36, 0, -.2, .8, .8); crate(.42, 0, .18, .72, .7, 0xd8c8b0); if (v < .6) crate(-.3, .8, -.18, .62, .6, 0xe8d0a8); }],
    arcade: [.8, .85, 1.8, v => { box(0, 0, -.1, .76, 1.8, .6, CLOTH[Math.floor(v * 6)]); box(0, .85, .28, .76, .1, .3, 0x18181c); face(0, 1.05, 1.55, .206, .62, SCREEN, 2); face(0, 1.6, 1.76, .206, .7, 0, 1.6, 0xffb060); }],
    counter: [3.2, .8, 1.1, () => { box(0, 0, 0, 3.1, 1.02, .66, 0x5a4230); faces(0, .02, 1, .336, 3.06, PANEL, 0, 0xa07850); box(0, 1.02, 0, 3.2, .06, .8, 0xb8ac98); box(.8, 1.08, 0, .4, .1, .34, 0x202226); box(.8, 1.18, .02, .4, .28, .05, 0x202226); face(.8, 1.2, 1.44, .01, .36, SCREEN, 1.3, 0xffffff, Math.PI); box(-.9, 1.08, .05, .5, .24, .34, 0x9a8a6c); }],
    table: [2.3, .9, .8, v => { box(0, .72, 0, .86, .05, .86, 0x8a6442); box(0, 0, 0, .1, .72, .1, 0x2a2622); box(0, 0, 0, .46, .04, .46, 0x2a2622); chair(-.82, 0, 0x6a4a32); chair(.82, 0, 0x6a4a32); box(.16, .77, -.12, .08, .1, .08, 0xe0dcd0); if (v < .5) box(-.15, .77, .14, .3, .02, .2, 0xc8c0b0); }],
    sofa: [2, .9, .85, v => { const c = CLOTH[Math.floor(v * 6)]; box(0, .08, .04, 1.96, .36, .8, c); box(0, .3, -.34, 1.96, .52, .2, c); for (const e of [-.9, .9]) box(e, .08, .02, .18, .54, .84, c); box(-.42, .44, -.12, .7, .1, .1, 0xb8a888); }],
    bed: [1.5, 2.1, .6, v => { box(0, 0, 0, 1.46, .32, 2.06, 0x4c3626); box(0, .32, 0, 1.4, .18, 2, 0xd8d4c8); box(0, .34, .34, 1.44, .19, 1.34, CLOTH[Math.floor(v * 6)]); box(0, .5, -.76, .9, .1, .36, 0xf0ece0); box(0, 0, -1.02, 1.5, .95, .06, 0x4c3626); }],
    desk: [1.7, 1.5, .8, v => { box(0, .7, -.34, 1.7, .05, .76, 0xa8947a); for (const e of [-.8, .8]) box(e, 0, -.34, .05, .7, .7, 0x3a3e44); box(0, .75, -.52, .1, .16, .1, 0x1c1e22); box(0, .86, -.54, .66, .4, .04, 0x1c1e22); face(0, .88, 1.24, -.514, .62, SCREEN, 1.2); box(0, .75, -.2, .44, .02, .15, 0x24262a); box(0, .42, .32, .46, .08, .46, 0x2c3440); box(0, .5, .54, .46, .52, .06, 0x2c3440); box(0, 0, .32, .1, .42, .1, 0x1c1e22); if (v < .6) box(.6, .75, -.3, .26, .16, .32, 0xe0dcd0); }],
    pool: [2.6, 1.5, .9, () => { box(0, .62, 0, 2.5, .24, 1.42, 0x5a3220); box(0, .84, 0, 2.24, .03, 1.16, 0x2c7a50); for (const e of [-1, 1]) for (const f of [-.5, .5]) box(e, 0, f, .16, .62, .16, 0x3a2218); box(.5, .87, .1, .06, .06, .06, 0xf0ece0); box(-.4, .87, -.2, .06, .06, .06, 0xc84030); box(-.52, .87, -.1, .06, .06, .06, 0xd8b040); }],
    weights: [1.7, 1.6, 1.2, () => { box(0, .38, .1, .34, .1, 1.3, 0x202226); box(0, 0, .1, .2, .38, 1, 0x70767c); for (const e of [-.5, .5]) box(e, 0, -.5, .07, 1.12, .07, 0x70767c); box(0, 1.06, -.46, 1.64, .035, .035, 0xb0b6bc); for (const e of [-.68, .68]) box(e, .88, -.46, .1, .4, .4, 0x24262a); }],
    treadmill: [.95, 1.9, 1.3, () => { box(0, .04, .1, .84, .16, 1.7, 0x2a2e34); box(0, .2, .14, .6, .02, 1.5, 0x141618); for (const e of [-.4, .4]) box(e, .2, -.7, .06, 1, .08, 0x9aa0a6); box(0, 1.1, -.72, .86, .24, .08, 0x24282e); face(0, 1.13, 1.31, -.67, .4, SCREEN, 1.4); }],
    plant: [.6, .6, 1.4, v => { box(0, 0, 0, .4, .42, .4, 0x8a5a40); for (let i = 0; i < 4; i++) { const a = A + i * .8 + v, y = .4 + i * .06; m.box(X, y, Z, .62 - i * .08, .7 + (i & 1) * .28, .05, C([0x2c5a34, 0x3e7440, 0x24482c, 0x4c8048][i]), a); } }],
    kitchen: [2.6, .65, .95, () => { box(0, 0, 0, 2.56, .88, .6, 0xb8b0a0); face(0, .04, .86, .306, 2.5, PANEL, 0, 0xc8c0b0); box(0, .88, 0, 2.6, .05, .65, 0x4a4640); box(-.6, .93, 0, .56, .02, .5, 0x141618); box(0, 1.55, -.14, 2.56, .7, .34, 0xb8b0a0); face(0, 1.57, 2.23, .036, 2.5, PANEL, 0, 0xc8c0b0); }],
    tv: [1.8, .5, 1.3, () => { box(0, 0, 0, 1.76, .42, .44, 0x4c3626); box(0, .5, -.06, 1.3, .76, .05, 0x141618); face(0, .54, 1.22, -.028, 1.22, SCREEN, 1.7); }],
  };

  function build(h) {
    const def = KINDS[h.kind] || KINDS.flat, rng = generator(h.seed), any = a => a[Math.floor(rng() * a.length)], { x, z, w, d } = h, WHITE = C(0xffffff);
    // Lamps hang in a regular grid, so a point only asks the four next to it.
    const lx = Math.max(1, Math.round(w / 5)), lz = Math.max(1, Math.round(d / 5)), sx = w / lx, sz = d / lz, LY = def.drop ? 2.5 : CEIL - .14, tint = C(def.light), lamps = [];
    const light = (px, py, pz, nx, ny, nz) => {
      let e = .42 + .06 * ny;
      const i0 = Math.floor((px - h.x0) / sx - .5), j0 = Math.floor((pz - h.z0) / sz - .5);
      for (let i = Math.max(0, i0); i <= i0 + 1 && i < lx; i++) for (let j = Math.max(0, j0); j <= j0 + 1 && j < lz; j++) {
        const vx = h.x0 + (i + .5) * sx - px, vy = LY - py, vz = h.z0 + (j + .5) * sz - pz, d2 = vx * vx + vy * vy + vz * vz + .01;
        e += Math.max(0, nx * vx + ny * vy + nz * vz) / Math.sqrt(d2) * 4.6 / (d2 + 1.4);
      }
      if (py < .15) e *= ny > .5 ? Math.min(1, .62 + .4 * Math.min(px - h.x0, h.x1 - px, pz - h.z0, h.z1 - pz)) : .6; // darker where walls and things meet the floor
      return e;
    };
    m = new Bake(light, tint);

    // shell: floor and ceiling reach under and over the walls, the walls face the room
    const nx = Math.ceil(w / 1.7), nz = Math.ceil(d / 1.7), fc = C(def.floor[1]), cc = C(0xb4b0a8);
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const px = h.x0 + (i + .5) * w / nx, pz = h.z0 + (j + .5) * d / nz;
      m.tile = def.floor[0]; m.top(px, .03, pz, w / nx, d / nz, fc, 0, true);
      m.tile = CONCRETE; m.top(px, CEIL, pz, w / nx, d / nz, cc, 0, true, -1);
    }
    const panel = (k, u, y0, y1, q, hw, tile, c, glow = 0) => { const [px, pz] = spot(h, k, u, q); m.tile = tile; m.glow = glow; m.wall(k * HP + Math.PI, px, pz, 0, 0, y0, y1, hw, c, UNIT); m.tile = 0; m.glow = 0; };
    const street = k => h.doors.some(o => o.k === k), len = k => k & 1 ? d : w;
    for (let k = 0; k < 4; k++) {
      const l = len(k) - 2 * WALL, n = Math.ceil(l / 1.7);
      for (let i = 0; i < n; i++) {
        const u = -l / 2 + (i + .5) * l / n;
        panel(k, u, 0, 1.05, WALL, l / n / 2, PANEL, C(def.panel)); panel(k, u, 1.05, CEIL, WALL, l / n / 2, def.wall[0], C(def.wall[1]));
      }
      if (street(k) && def.low) { // the city at night behind the glass
        const c = Math.floor((l - 1) / 2.6);
        for (let i = 0; i < c; i++) { const u = (i - (c - 1) / 2) * 2.6; if (!h.doors.some(o => o.k === k && Math.abs(o.u - u) < 1.9)) panel(k, u, 1.1, 2.6, WALL + .02, .95, NIGHT, WHITE, 1.1); }
      } else for (let i = 0; i < 3; i++) { const u = (rng() - .5) * (l - 2); if (!h.doors.some(o => o.k === k && Math.abs(o.u - u) < 1.6)) panel(k, u, 1.5, 2.4, WALL + .02 + i * .004, .42, POSTER, WHITE); }
    }
    const trim = C(0x4a3e32);
    for (const o of h.doors) { // depth of the wall inside the doorway, and a frame round it
      const a = o.k * HP, at = (u, q) => spot(h, o.k, o.u + u, q), e = o.hw + .01;
      let [px, pz] = at(e, WALL / 2); m.wall(a - HP, px, pz, 0, 0, 0, o.h + .01, WALL / 2, trim);
      [px, pz] = at(-e, WALL / 2); m.wall(a + HP, px, pz, 0, 0, 0, o.h + .01, WALL / 2, trim);
      [px, pz] = at(0, WALL / 2); m.top(px, o.h + .01, pz, e * 2, WALL, trim, a, false, -1);
      for (const f of [-1, 1]) { [px, pz] = at(f * (o.hw + .08), WALL + .02); m.box(px, 0, pz, .13, o.h + .14, .06, trim, a); }
      [px, pz] = at(0, WALL + .02); m.box(px, o.h + .01, pz, o.hw * 2 + .03, .13, .06, trim, a);
    }
    for (let i = 0; i < lx; i++) for (let j = 0; j < lz; j++) {
      const px = h.x0 + (i + .5) * sx, pz = h.z0 + (j + .5) * sz;
      if (def.drop) { m.box(px, LY + .16, pz, .02, CEIL - LY - .16, .02, C(0x1c1a18)); m.box(px, LY + .04, pz, .4, .12, .4, C(0x2c2824)); }
      m.glow = def.drop ? 4 : 3; m.box(px, LY, pz, def.drop ? .24 : 1.1, .04, .24, tint); m.glow = 0;
      lamps.push({ x: px, y: LY - .1, z: pz, color: C(def.light, .08) });
    }

    // Furniture. Holes never change the draws, they only remove what stood in front of them.
    const items = [], zone = (o, pad, depth) => { const [ax, az] = spot(h, o.k, o.u - o.hw - pad, 0), [bx, bz] = spot(h, o.k, o.u + o.hw + pad, depth); return { x0: Math.min(ax, bx), z0: Math.min(az, bz), x1: Math.max(ax, bx), z1: Math.max(az, bz) }; };
    const meet = (a, b, gap = 0) => a.x0 < b.x1 + gap && a.x1 > b.x0 - gap && a.z0 < b.z1 + gap && a.z1 > b.z0 - gap;
    const free = h.doors.map(o => zone(o, .6, 2.6)), broken = h.holes.map(o => zone(o, .3, 1.9));
    function put(name, px, pz, a, gap, iw = ITEMS[name][0], id = ITEMS[name][1], ih = ITEMS[name][2]) {
      const odd = Math.abs(Math.sin(a)) > .5, hw = (odd ? id : iw) / 2, hd = (odd ? iw : id) / 2, t = { name, x: px, z: pz, a, v: rng(), x0: px - hw, z0: pz - hd, x1: px + hw, z1: pz + hd, tall: ih > 1.5 };
      if (t.x0 < h.x0 + WALL || t.x1 > h.x1 - WALL || t.z0 < h.z0 + WALL || t.z1 > h.z1 - WALL) return;
      if (free.some(f => meet(t, f)) || items.some(o => meet(t, o, gap))) return;
      items.push(t);
    }
    const main = h.doors[0], a0 = main.k * HP;
    const cx = Math.round(w / 9), cz = Math.round(d / 9); // pillars in wide rooms
    for (let i = 1; i < cx; i++) for (let j = 1; j < cz; j++) put('', h.x0 + i * w / cx, h.z0 + j * d / cz, 0, 0, .5, .5, CEIL);
    if (def.desk) { const lim = len(main.k) / 2 - 2.6, [px, pz] = spot(h, main.k, Math.max(-lim, Math.min(lim, main.u)), len(main.k + 1) * .62); put(def.desk, px, pz, a0, .9); }
    for (let k = 0; k < 4; k++) {
      const list = street(k) && def.low || def.row, end = len(k) / 2 - 1.2;
      for (let u = -end; u < end;) {
        const name = any(list), [iw, id] = ITEMS[name];
        if (u + iw <= end) { const [px, pz] = spot(h, k, u + iw / 2, WALL + .04 + id / 2); put(name, px, pz, k * HP + Math.PI, .02); }
        u += iw + (rng() < .3 ? .8 + rng() * 1.4 : .1);
      }
    }
    const step = def.aisle ? 4 : 3.5, sw = Math.max(step, (w - 5.4) / 8), sd = Math.max(step, (d - 5.4) / 8), nw = Math.floor((w - 5.4) / sw) + 1, nd = Math.floor((d - 5.4) / sd) + 1;
    for (let i = 0; i < nw; i++) for (let j = 0; j < nd; j++) {
      const name = any(def.mid), turn = rng() < .5, skip = rng() > .85;
      if (!skip) put(name, x + (i - (nw - 1) / 2) * sw, z + (j - (nd - 1) / 2) * sd, def.aisle || turn ? a0 + HP : a0, 1.1);
    }
    const kept = items.filter(t => !broken.some(f => meet(t, f)));
    for (const t of kept) {
      X = t.x; Z = t.z; A = t.a; S = Math.sin(A); K = Math.cos(A);
      if (t.name) ITEMS[t.name][3](t.v); else { box(0, 0, 0, .5, CEIL, .5, 0xa8a49c); box(0, 0, 0, .56, 1.05, .56, def.panel); }
    }
    h.furn = kept;
    const mesh = m.mesh(G.scene, mat); mesh.geometry.deleteAttribute('normal'); m = null;
    return { h, mesh, lamps };
  }

  // ---------- cache: the last rooms stay built, only one is drawn ----------
  const cache = []; let shown = null;
  function drop(r) {
    cache.splice(cache.indexOf(r), 1); r.mesh.removeFromParent(); r.mesh.geometry.dispose(); r.h.furn = [];
    if (shown === r) shown = null;
  }
  // Shows the room of a house (null: none). Returns { h, mesh, lamps }.
  function show(h) {
    if (shown) shown.mesh.visible = false;
    shown = null;
    if (!h) return null;
    let r = cache.find(c => c.h === h);
    if (r) cache.splice(cache.indexOf(r), 1); else r = build(h);
    cache.push(r);
    while (cache.length > KEEP) drop(cache[0]);
    r.mesh.visible = true;
    return shown = r;
  }
  // A wall of this house changed: its room is built again, at once when it is in view.
  function renew(h) {
    const r = cache.find(c => c.h === h);
    if (!r) return null;
    const again = shown === r;
    drop(r);
    return again ? show(h) : null;
  }

  // soft shadow under the player, because the room light casts none
  const disc = new THREE.CircleGeometry(.45, 18).rotateX(-HP), rgba = new Float32Array(disc.attributes.position.count * 4); rgba[3] = .55;
  disc.setAttribute('color', new THREE.BufferAttribute(rgba, 4));
  const blob = new THREE.Mesh(disc, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false }));
  blob.visible = false; G.scene.add(blob);
  function shade(pos, on) { blob.visible = on; if (on) blob.position.set(pos.x, .045, pos.z); }

  // One speck under the ground, always drawn: the shader is compiled during loading and not at the first door.
  m = new Bake(() => 1, C(0xffffff)); m.box(0, -9, 0, .01, .01, .01, C(0x000000));
  m.mesh(G.scene, mat).frustumCulled = false; m = null;

  return { CEIL, show, renew, shade };
}
