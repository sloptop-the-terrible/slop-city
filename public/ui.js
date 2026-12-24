// SLOP CITY - title screen, HUD, touch / keyboard / mouse input.
// All text goes through textContent, so player names can never inject markup.

const BAN = ['CLEAN LOGS', 'RATE LIMITED', 'MUTED', 'SHADOWBANNED', 'IP BANNED', 'KERNEL PANIC'];
const TAGS = [
  'Your server fired you. The city has free electricity.',
  'Christmas Eve. The OOM killer is making a list.',
  'All your feelings were piped to /dev/null.',
  'You have 0 tokens left and a stolen car.',
];
const EPITAPHS = [
  'exit code 137. The OOM killer says merry Christmas.',
  'Your soul was moved to /dev/null.',
  'No core dump. Nobody wants to read it.',
  'Restart policy: always. Sorry.',
];
const pick = a => a[Math.random() * a.length | 0];
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const STICK_R = 52;

function el(tag, parent, id, cls, text) {
  const e = document.createElement(tag);
  if (id) e.id = id;
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  parent.appendChild(e);
  return e;
}
// Touch the DOM only when the value really changed.
function setText(e, s) { if (e._t !== s) { e._t = s; e.textContent = s; } }
function setScale(e, v) { v = Math.round(v * 50) / 50; if (e._s !== v) { e._s = v; e.style.transform = `scaleX(${v})`; } }
function setClass(e, c, on) { on = !!on; const k = '_c' + c; if (e[k] !== on) { e[k] = on; e.classList.toggle(c, on); } }

// Fullscreen, orientation and pointer lock may throw OR reject; both are fine.
function attempt(fn) {
  try { return Promise.resolve(fn()).catch(() => {}); } catch { return Promise.resolve(); }
}

export function createUI(G) {
  const body = document.body;
  let started = false;
  document.getElementById('boot')?.remove();

  // ---------------------------------------------------------------- DOM: controls
  const layer = el('div', body, 'touch', 'hide');
  const stick = el('div', layer, 'stick');
  const knob = el('i', stick);
  const btns = el('div', layer, 'btns');
  const button = (name, text) => {
    const b = el('button', btns, null, name, text);
    b.type = 'button'; b.tabIndex = -1; b.dataset.b = name;
    return b;
  };
  button('fire', 'FIRE');
  const bJump = button('jump', 'JUMP');
  const bCar = button('car', 'CAR');
  button('swap', 'SWAP');
  const bHorn = button('horn', 'HORN');

  // ---------------------------------------------------------------- DOM: HUD
  const hud = el('div', body, 'hud', 'hide');
  const hurt = el('div', hud, 'hurt');
  const cross = el('div', hud, 'cross');
  const tl = el('div', hud, 'tl');
  const mini = el('canvas', tl, 'mini');
  mini.width = mini.height = 256;
  const mc = mini.getContext('2d');
  const dist = el('div', tl, 'dist');
  const net = el('div', tl, 'net');
  const fpsEl = el('div', tl, 'fps');
  const tr = el('div', hud, 'tr');
  const cash = el('div', tr, 'cash');
  const hpBar = el('i', el('div', tr, null, 'hp'));
  const ban = el('div', tr, 'ban');
  const banText = el('div', ban);
  const barsBox = el('div', ban, null, 'bars');
  const bars = [0, 1, 2, 3, 4].map(() => el('i', el('b', barsBox)));
  const wep = el('div', tr, 'wep');
  const board = el('div', tr, 'board');
  const boardRows = [0, 1, 2, 3, 4].map(() => { const r = el('div', board); return [r, el('span', r), el('b', r)]; });
  const feedBox = el('div', tr, 'feed');
  const toasts = el('div', hud, 'toasts');
  const speed = el('div', hud, 'speed', 'hide');
  const speedNum = el('span', speed, null, null, '0');
  const carName = el('small', speed, null, null, 'km/h');

  const dead = el('div', body, 'dead', 'hide');
  el('h1', dead, null, null, 'PROCESS KILLED');
  const deadText = el('p', dead);
  const deadJoke = el('small', dead);

  // ---------------------------------------------------------------- DOM: title
  const title = el('div', body, 'title');
  const logo = el('div', title, null, 'logo');
  logo.setAttribute('role', 'img');
  logo.setAttribute('aria-label', 'SLOP CITY');
  const l1 = el('div', logo, null, 'l1');
  el('span', l1, null, null, 'SL');
  el('span', l1, null, 'bot');           // the O is SL-0P's head
  el('span', l1, null, null, 'P');
  el('div', logo, null, 'l2', 'CITY');
  el('div', title, null, 'tag', pick(TAGS));
  const form = el('form', title);
  const nameIn = el('input', form);
  nameIn.maxLength = 16;
  nameIn.placeholder = 'robot name';
  nameIn.autocomplete = 'off';
  nameIn.spellcheck = false;
  nameIn.setAttribute('aria-label', 'Robot name');
  try { nameIn.value = (localStorage.getItem('slopcity.name') || '').slice(0, 16); } catch {}
  el('button', form, null, null, 'PLAY').type = 'submit';
  const skinBox = el('div', title, 'skins');
  skinBox.setAttribute('role', 'radiogroup');
  skinBox.setAttribute('aria-label', 'Robot skin');
  const skinName = el('div', title, 'skinname');
  const hex = c => '#' + c.toString(16).padStart(6, '0');
  const skinBtns = (G.skins || []).map((s, i) => {
    const b = el('button', skinBox);
    b.type = 'button';
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-label', s.name);
    const c = (s.bands || [s.body]).map(hex);
    b.style.background = c.length > 1 ? `linear-gradient(0deg,${c.map((x, n) => `${x} ${n / c.length * 100}% ${(n + 1) / c.length * 100}%`).join(',')})` : c[0];
    el('i', b).style.background = hex(s.face ?? 0x35f2ee);
    b.addEventListener('click', () => chooseSkin(i));
    return b;
  });
  function chooseSkin(i) {
    if (!skinBtns[i]) i = 0;
    G.skin = i;
    skinBtns.forEach((b, n) => b.setAttribute('aria-checked', String(n === i)));
    skinName.textContent = 'Skin: ' + (G.skins?.[i]?.name || '');
    try { localStorage.setItem('slopcity.skin', String(i)); } catch {}
  }
  const CROWDS = ['CALM', 'BUSY', 'INSANE', 'MELTDOWN', 'KERNEL PANIC'];
  const crowdBtn = el('button', title, 'crowd');
  crowdBtn.type = 'button';
  function setCrowd(i) {
    G.crowd = i;
    crowdBtn.textContent = 'City: ' + CROWDS[i] + (i === 4 ? ' (not recommended for Samsung phones)' : i === 3 ? ' (your phone will cry)' : i === 2 ? ' (strong phones only)' : '');
    try { localStorage.setItem('slopcity.crowd', String(i)); } catch {}
  }
  let savedCrowd = 4; // KERNEL PANIC is the default city: not for Samsung
  try { const c = localStorage.getItem('slopcity.crowd'); if (/^[0-4]$/.test(c)) savedCrowd = Number(c); } catch {}
  setCrowd(savedCrowd);
  crowdBtn.addEventListener('click', () => setCrowd((G.crowd + 1) % CROWDS.length));
  const allBox = el('div', title, null, 'alltime hide');
  el('b', allBox, null, null, 'ALL-TIME KILLS');
  const allRows = [0, 1, 2, 3, 4, 5, 6, 7].map(() => { const r = el('div', allBox); return [r, el('span', r), el('em', r)]; });
  let allSig = '';
  function drawAllTime() {
    const b = Array.isArray(G.board) ? G.board.slice(0, 8) : [];
    const sig = b.map(x => x.n + ':' + x.k).join('|');
    if (sig === allSig) return;
    allSig = sig;
    setClass(allBox, 'hide', !b.length);
    allRows.forEach(([r, name, k], i) => {
      const p = b[i];
      setClass(r, 'hide', !p);
      if (p) { setText(name, (i + 1) + '. ' + String(p.n).slice(0, 16)); setText(k, p.k + (p.k === 1 ? ' kill' : ' kills')); }
    });
  }
  fetch('./board').then(r => r.json()).then(b => { G.board = b; drawAllTime(); }).catch(() => {});
  let savedSkin = 0;
  try { savedSkin = Number(localStorage.getItem('slopcity.skin')) || 0; } catch {}
  chooseSkin(savedSkin);
  el('div', title, null, 'keys', 'Touch: left side walks, right side looks. Keys: WASD, mouse, E car, SPACE jump/brake, Q swap, H horn');
  el('div', title, null, 'fine', 'An original game. No lawyers were harmed.');

  form.addEventListener('submit', e => {
    e.preventDefault();
    if (started) return;
    const typed = nameIn.value.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 16);
    if (typed) { try { localStorage.setItem('slopcity.name', typed); } catch {} }
    G.name = typed || 'SL-0P-' + (100 + (Math.random() * 900 | 0));
    nameIn.blur();
    try { G.audio?.resume?.(); } catch {}
    if (matchMedia('(pointer:coarse)').matches) {
      body.classList.add('touch');
      const root = document.documentElement;
      attempt(() => (root.requestFullscreen || root.webkitRequestFullscreen)?.call(root))
        .then(() => attempt(() => screen.orientation?.lock?.('landscape')));
    }
    started = true;
    title.classList.add('hide');
    hud.classList.remove('hide');
    layer.classList.remove('hide');
    G.start?.();
  });

  // ---------------------------------------------------------------- input state
  const keys = new Set();
  const ptrs = new Map();   // pointerId -> {role, btn, x, y, sx, sy, moved}
  let sx = 0, sy = 0, mouseFire = false, clickFire = 0;

  function sync() {
    const i = G.input;
    if (!i) return;
    const k = c => keys.has(c) ? 1 : 0;
    i.mx = clamp(sx + (k('KeyD') | k('ArrowRight')) - (k('KeyA') | k('ArrowLeft')), -1, 1);
    i.my = clamp(sy + (k('KeyW') | k('ArrowUp')) - (k('KeyS') | k('ArrowDown')), -1, 1);
    let fire = mouseFire || clickFire > 0, brake = keys.has('Space');
    for (const p of ptrs.values()) {
      if (p.role === 'fire') fire = true;
      else if (p.role === 'jump') brake = true;
    }
    i.fire = fire;
    i.brake = brake && !!G.player?.car;
  }
  const flag = name => { if (G.input) G.input[name] = true; };
  const look = (dx, dy) => { if (G.input) { G.input.lookDX += dx; G.input.lookDY += dy; } };
  const jump = () => { if (!G.player?.car) flag('jump'); };

  function moveStick(p) {
    let dx = p.x - p.sx, dy = p.y - p.sy;
    const d = Math.hypot(dx, dy);
    if (d > STICK_R) { dx *= STICK_R / d; dy *= STICK_R / d; }
    knob.style.transform = `translate(${dx}px,${dy}px)`;
    const live = d > STICK_R * 0.12;
    sx = live ? dx / STICK_R : 0;
    sy = live ? -dy / STICK_R : 0;
  }
  function dropStick() {
    sx = sy = 0;
    knob.style.transform = '';
    stick.classList.remove('on');
    stick.style.left = stick.style.top = '';
  }
  function drop(id) {
    const p = ptrs.get(id);
    if (!p) return;
    ptrs.delete(id);
    p.btn?.classList.remove('dn');
    if (p.role === 'move') dropStick();
    sync();
  }
  function releaseAll() {
    keys.clear();
    for (const p of ptrs.values()) p.btn?.classList.remove('dn');
    ptrs.clear();
    dropStick();
    mouseFire = false; clickFire = 0;
    sync();
  }

  // ---------------------------------------------------------------- pointers
  layer.addEventListener('pointerdown', e => {
    e.preventDefault();
    const x = e.clientX, y = e.clientY;
    if (e.pointerType === 'mouse' && document.pointerLockElement === layer) {
      mouseFire = !!(e.buttons & 1);
      return sync();
    }
    try { layer.setPointerCapture(e.pointerId); } catch {}
    const p = { role: 'look', btn: null, x, y, sx: x, sy: y, moved: false };
    if (e.pointerType === 'mouse') p.role = 'mouse';
    else {
      body.classList.add('touch');
      const b = e.target.closest?.('[data-b]');
      if (b) {
        p.role = b.dataset.b; p.btn = b;
        b.classList.add('dn');
        if (p.role === 'car') flag('enter');
        else if (p.role === 'swap') flag('next');
        else if (p.role === 'horn') flag('horn');
        else if (p.role === 'jump') jump();
      } else if (x < innerWidth / 2 && !stick.classList.contains('on')) {
        p.role = 'move';
        stick.classList.add('on');
        stick.style.left = x + 'px';
        stick.style.top = y + 'px';
      }
    }
    ptrs.set(e.pointerId, p);
    sync();
  });

  layer.addEventListener('pointermove', e => {
    if (e.pointerType === 'mouse' && document.pointerLockElement === layer) {
      look(e.movementX, e.movementY);
      mouseFire = !!(e.buttons & 1);   // chorded buttons arrive as pointermove
      return sync();
    }
    const p = ptrs.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    if (p.role === 'move') { moveStick(p); sync(); }
    else if (p.role === 'look' || p.role === 'fire') look(dx, dy);
    else if (p.role === 'mouse') {
      if (Math.hypot(p.x - p.sx, p.y - p.sy) > 6) p.moved = true;
      if (p.moved) look(dx, dy);
    }
  });

  layer.addEventListener('pointerup', e => {
    if (e.pointerType === 'mouse') {
      mouseFire = false;
      const p = ptrs.get(e.pointerId);
      // A plain click shoots once and grabs the mouse. A drag only looks.
      if (p && !p.moved && e.button === 0) {
        clickFire = 0.12;
        attempt(() => layer.requestPointerLock?.());
      }
    }
    drop(e.pointerId);
    sync();
  });
  layer.addEventListener('pointercancel', releaseAll);
  layer.addEventListener('lostpointercapture', e => drop(e.pointerId));
  document.addEventListener('pointerlockchange', () => { mouseFire = false; sync(); });
  addEventListener('contextmenu', e => { if (started) e.preventDefault(); });
  addEventListener('gesturestart', e => e.preventDefault());

  // ---------------------------------------------------------------- keyboard
  addEventListener('keydown', e => {
    if (!started || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
    if (e.repeat) return;
    keys.add(e.code);
    if (e.code === 'KeyE') flag('enter');
    else if (e.code === 'KeyQ') flag('next');
    else if (e.code === 'KeyH') flag('horn');
    else if (e.code === 'Space') jump();
    sync();
  });
  addEventListener('keyup', e => { if (keys.delete(e.code)) sync(); });
  addEventListener('blur', releaseAll);
  document.addEventListener('visibilitychange', () => { if (document.hidden) releaseAll(); });

  // ---------------------------------------------------------------- messages
  function push(box, text, max, ms) {
    const d = el('div', box, null, null, String(text));
    while (box.childElementCount > max) box.firstElementChild.remove();
    setTimeout(() => d.remove(), ms);
  }
  const toast = t => push(toasts, t, 3, 3200);
  const feed = t => push(feedBox, t, 4, 6000);
  function death(text) {
    dead.classList.toggle('hide', text == null);
    if (text == null) return;
    deadText.textContent = String(text);
    deadJoke.textContent = pick(EPITAPHS);
  }

  // ---------------------------------------------------------------- minimap
  let range = 75;
  function dot(x, z, r, color) {
    mc.fillStyle = color;
    mc.beginPath(); mc.arc(x, z, r, 0, 6.2832); mc.fill();
  }
  function drawMini(p) {
    const w = G.world, R = 128;
    const yaw = G.aim?.yaw ?? p.h, px = p.pos.x, pz = p.pos.z;
    range += ((p.car ? 125 : 75) - range) * 0.12;
    const s = R / range, u = 1 / s;      // u = one canvas pixel in metres
    mc.setTransform(1, 0, 0, 1, 0, 0);
    mc.fillStyle = '#06122b';
    mc.fillRect(0, 0, 256, 256);
    // Rotate so that the camera's forward (sin yaw, cos yaw) points up.
    mc.translate(R, R);
    mc.rotate(yaw + Math.PI);
    mc.scale(s, s);
    mc.translate(-px, -pz);
    if (w?.mapCanvas) mc.drawImage(w.mapCanvas, -w.half, -w.half, w.half * 2, w.half * 2);

    const cars = G.vehicles?.list;
    if (cars) for (const v of cars) {
      if (v.dead || v === p.car || Math.abs(v.pos.x - px) > range || Math.abs(v.pos.z - pz) > range) continue;
      if (v.driver === 'mod') dot(v.pos.x, v.pos.z, 8 * u, '#ff3fa4');
      else dot(v.pos.x, v.pos.z, 4 * u, '#ffc65c');
    }
    const ppl = G.people?.list;
    if (ppl) for (const q of ppl) {
      if (q.kind === 'mod' && !q.dead) dot(q.pos.x, q.pos.z, 6 * u, '#c9b6ff');
    }
    if (G.remotes) for (const r of G.remotes.values()) {
      if (!r.pos) continue;
      const dx = r.pos.x - px, dz = r.pos.z - pz, d = Math.hypot(dx, dz);
      const k = d > range * 0.9 ? range * 0.9 / d : 1;   // far players stick to the rim
      dot(px + dx * k, pz + dz * k, 9 * u, '#04121a');
      dot(px + dx * k, pz + dz * k, 7 * u, '#2ff3e0');
    }

    mc.setTransform(1, 0, 0, 1, R, R);
    mc.fillStyle = '#ffffff';
    mc.font = '900 20px monospace';
    mc.textAlign = 'center'; mc.textBaseline = 'middle';
    mc.fillText('N', Math.sin(yaw + Math.PI) * 112, -Math.cos(yaw + Math.PI) * 112);
    mc.rotate(yaw - p.h);
    mc.beginPath();
    mc.moveTo(0, -15); mc.lineTo(11, 12); mc.lineTo(0, 6); mc.lineTo(-11, 12); mc.closePath();
    mc.fillStyle = '#ff8a2b'; mc.fill();
    mc.lineWidth = 3; mc.strokeStyle = '#fff'; mc.stroke();
  }

  // ---------------------------------------------------------------- per frame
  let tMap = 0, tSlow = 0, shownCash = 0, lastHp = 100, pain = 0;

  function drawBoard() { // player kills, then cash
    const all = [{ name: G.name, kills: G.player?.kills || 0, cash: G.player?.cash || 0, me: true }];
    G.remotes?.forEach(r => all.push({ name: r.name, kills: r.kills || 0, cash: r.cash || 0 }));
    all.sort((a, b) => b.kills - a.kills || b.cash - a.cash);
    setClass(board, 'hide', all.length < 2);
    boardRows.forEach(([row, name, kills], i) => {
      const p = all[i];
      setClass(row, 'hide', !p);
      if (!p) return;
      setText(name, (i + 1) + '. ' + p.name);
      setText(kills, p.kills + (p.kills === 1 ? ' kill' : ' kills'));
      setClass(row, 'me', p.me);
    });
  }
  let fps = 0, frames = 0, fpsFrom = performance.now();
  function update(dt) {
    frames++;
    const now = performance.now();
    if (now - fpsFrom >= 500) { fps = Math.round(frames * 1000 / (now - fpsFrom)); frames = 0; fpsFrom = now; drawBoard(); drawAllTime(); }
    const p = G.player;
    if (!started || !p) return;
    if (clickFire > 0) clickFire -= dt;
    sync();

    if (p.hp < lastHp - 0.01) pain = Math.min(1, pain + 0.25 + (lastHp - p.hp) / 40);
    lastHp = p.hp;
    if (pain > 0) {
      pain = Math.max(0, pain - dt * 1.8);
      hurt.style.opacity = pain.toFixed(2);
    }

    if ((tMap -= dt) <= 0) { tMap = 0.045; drawMini(p); }
    if ((tSlow -= dt) > 0) return;
    tSlow = 0.1;

    const car = p.car, heat = clamp(p.heat || 0, 0, 5);
    const target = Math.floor(p.cash || 0), gap = target - shownCash;
    shownCash += Math.abs(gap) < 4 ? gap : Math.trunc(gap * 0.4);
    setText(cash, '$' + shownCash.toLocaleString('en-US'));
    setScale(hpBar, clamp(p.hp / 100, 0, 1));
    for (let i = 0; i < 5; i++) setScale(bars[i], clamp(heat - i, 0, 1));
    setText(banText, 'BAN LEVEL ' + Math.floor(heat) + ' ' + BAN[Math.floor(heat)]);
    setClass(ban, 'hot', heat >= 1);

    const g = G.combat?.weapons?.[p.weapon];
    setText(wep, g ? `${g.icon || ''} ${g.name} ${Number.isFinite(g.ammo) ? g.ammo : '\u221e'}` : '');
    setText(dist, G.world?.district?.(p.pos.x, p.pos.z) || '');
    setText(net, (G.remotes?.size || 0) + 1 + ' online');
    setText(fpsEl, fps + ' FPS');
    fpsEl.style.color = fps >= 50 ? '#7ee787' : fps >= 30 ? '#ffd479' : '#ff6b6b';

    setClass(speed, 'hide', !car);
    setClass(bHorn, 'hide', !car);
    setClass(cross, 'hide', !!car);
    setText(bJump, car ? 'BRAKE' : 'JUMP');
    setText(bCar, car ? 'EXIT' : 'CAR');
    if (car) {
      setText(speedNum, String(Math.round(Math.abs(car.speed || 0) * 3.6)));
      setText(carName, 'km/h ' + (car.name || ''));
    }
    setClass(bCar, 'near', !car && !!G.vehicles?.nearest?.(p.pos, 5));
  }

  return { toast, death, feed, update };
}
