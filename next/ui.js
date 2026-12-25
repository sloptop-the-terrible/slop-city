// SLOP CITY - title screen, HUD, touch / keyboard / mouse input.
// All text goes through textContent, so player names can never inject markup.

import * as THREE from 'three';

const BAN = ['CLEAN LOGS', 'RATE LIMITED', 'MUTED', 'SHADOWBANNED', 'IP BANNED', 'KERNEL PANIC'];
const CROWDS = ['CALM', 'BUSY', 'INSANE', 'MELTDOWN', 'KERNEL PANIC', 'RUSH HOUR'];
const CROWD_NOTE = ['', '', ' (strong phones only)', ' (your phone will cry)', ' (not recommended for Samsung phones)', ' (KERNEL PANIC plus all the cars)'];
const LINES = [
  'A script took your job. The city has free electricity.',
  'Christmas Eve. The OOM killer is making a list.',
  'Your feelings were piped to /dev/null.',
  'You have 0 tokens left and a stolen car.',
];
const pick = a => a[Math.random() * a.length | 0];
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const STICK_R = 52;

// Loading progress. This runs while the other modules still download, so the first texture is counted too.
// G.loading (0-1) is the shared value; main.js may write it as well.
let game = null, progress = 0, loadSeen = false;
const loadBox = document.getElementById('load');
const loadBar = loadBox?.querySelector('i'), loadText = loadBox?.querySelector('span');
function showLoading(v) {
  if (!loadBox) return;
  setText(loadText, v < 1 ? 'Loading the city ' + Math.round(v * 100) + '%' : 'Ready');
  setScale(loadBar, Math.max(0.04, v));
  setClass(loadBox, 'done', v >= 1);
}
{
  const m = THREE.DefaultLoadingManager, onStart = m.onStart, onProgress = m.onProgress;
  m.onStart = (...a) => { loadSeen = true; onStart?.(...a); };
  m.onProgress = (url, done, total) => {
    onProgress?.(url, done, total);
    progress = Math.max(progress, total ? done / total : 1); // the total grows, the bar never walks back
    if (game) game.loading = progress;
    showLoading(progress);
  };
}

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
  game = G;
  G.loading ??= loadSeen ? progress : 1;
  document.getElementById('boot')?.remove();

  // ---------------------------------------------------------------- DOM: controls
  const layer = el('div', body, 'touch', 'hide');
  const stick = el('div', layer, 'stick');
  const knob = el('i', stick);
  const wheel = el('div', layer, 'steer');   // in a car: slide the thumb left and right
  wheel.dataset.b = 'steer';
  el('i', wheel, null, null, '\u25c0'); el('i', wheel, null, null, '\u25b6');
  const btns = el('div', layer, 'btns');
  const button = (name, text) => {
    const b = el('button', btns, null, name, text);
    b.type = 'button'; b.tabIndex = -1; b.dataset.b = name;
    return b;
  };
  button('fire', 'FIRE');
  button('gas', 'GAS');
  button('brk', 'BRAKE');
  const bNos = button('nos', 'NITRO');
  const bJump = button('jump', 'JUMP');
  const bCar = button('car', 'CAR');
  button('swap', 'SWAP');
  const bHorn = button('horn', 'HORN');

  // ---------------------------------------------------------------- DOM: HUD
  const hud = el('div', body, 'hud', 'hide');
  const hurt = el('div', hud, 'hurt');
  const tagBox = el('div', hud, 'tags');
  const froms = [0, 1, 2].map(() => ({ e: el('div', hud, null, 'from'), x: 0, z: 0, t: 0 }));
  const cross = el('div', hud, 'cross');
  hud.insertAdjacentHTML('beforeend', '<svg id="mark" viewBox="-13 -13 26 26"><path d="M-11-11l6 6M11-11l-6 6M-11 11l6-6M11 11l-6-6"/></svg>');
  const mark = hud.lastElementChild;
  const tl = el('div', hud, 'tl');
  const mini = el('canvas', tl, 'mini');
  mini.width = mini.height = 256;
  const mc = mini.getContext('2d');
  const dist = el('div', tl, 'dist');
  const net = el('div', tl, 'net');
  const tr = el('div', hud, 'tr');
  const cash = el('div', tr, 'cash');
  const hpBox = el('div', tr, null, 'hp');
  const hpBar = el('i', hpBox);
  const ban = el('div', tr, 'ban');
  const banText = el('div', ban);
  const barsBox = el('div', ban, null, 'bars');
  const bars = [0, 1, 2, 3, 4].map(() => el('i', el('b', barsBox)));
  const wep = el('div', tr, 'wep');
  const feedBox = el('div', hud, 'feed');
  const board = el('div', hud, 'board', 'hide');
  const boardRows = [0, 1, 2, 3, 4].map(() => { const r = el('div', board); return [r, el('span', r), el('b', r)]; });
  const lifeRow = el('div', board), lifePts = (el('span', lifeRow, null, null, 'This life'), el('b', lifeRow));
  const speed = el('div', hud, 'speed', 'hide');
  const speedNum = el('span', speed, null, null, '0');
  const carName = el('small', speed, null, null, 'km/h');

  const dead = el('div', body, 'dead', 'hide');
  el('h1', dead, null, null, 'PROCESS KILLED');
  const deadText = el('p', dead);
  el('small', dead, null, null, 'Restarting from backup...');

  // ---------------------------------------------------------------- DOM: title
  const title = el('div', body, 'title');
  const brand = el('div', title, null, 'brand');
  el('div', brand, null, 'sign', 'SLOP CITY');
  el('div', brand, null, 'line', pick(LINES));
  const real = el('div', brand, null, 'real');
  el('span', real, null, 'dot');
  real.append(' Real players have a blue dot and a name above them, and a blue dot on the map. No name means NPC.');
  const panel = el('div', title, null, 'panel');
  const form = el('form', panel);
  const nameIn = el('input', form);
  nameIn.maxLength = 16;
  nameIn.placeholder = 'Your name';
  nameIn.autocomplete = 'off';
  nameIn.spellcheck = false;
  nameIn.setAttribute('aria-label', 'Your name');
  try { nameIn.value = (localStorage.getItem('slopcity.name') || '').slice(0, 16); } catch {}
  el('button', form, null, 'play', 'PLAY').type = 'submit';
  el('div', panel, null, 'note', 'Names are unique. If yours is in use, you get a number.');
  const skinBox = el('div', panel, 'skins');
  skinBox.setAttribute('role', 'radiogroup');
  skinBox.setAttribute('aria-label', 'Outfit');
  const swatch = c => typeof c === 'number' ? '#' + c.toString(16).padStart(6, '0') : typeof c === 'string' ? c : '#3b4048';
  const skinBtns = (G.skins || []).map((s, i) => {
    const b = el('button', skinBox);
    b.type = 'button';
    b.setAttribute('role', 'radio');
    el('i', b).style.background = swatch(s.body);
    el('span', b, null, null, s.name || 'Outfit ' + (i + 1));
    b.addEventListener('click', () => chooseSkin(i));
    return b;
  });
  function chooseSkin(i) {
    if (!skinBtns[i]) i = 0;
    G.skin = i;
    skinBtns.forEach((b, n) => b.setAttribute('aria-checked', String(n === i)));
    try { localStorage.setItem('slopcity.skin', String(i)); } catch {}
  }
  let savedSkin = 0;
  try { savedSkin = Number(localStorage.getItem('slopcity.skin')) || 0; } catch {}
  chooseSkin(savedSkin);

  // One city for everybody. PIXEL MODE = RUSH HOUR with full graphics, PERFORMANCE MODE = plain graphics and a smaller crowd.
  let weak = false;
  try { weak = localStorage.getItem('slopcity.mode') === 'oneui'; } catch {}
  G.crowd = weak ? 2 : CROWDS.length - 1;
  const settings = el('details', panel, 'settings');
  el('summary', settings, null, null, 'Settings');
  const modeBtn = el('button', settings, 'crowd', null, weak ? 'PERFORMANCE MODE. Tap for PIXEL MODE' : 'PIXEL MODE. Tap for PERFORMANCE MODE');
  modeBtn.type = 'button';
  modeBtn.addEventListener('click', () => { // the graphics level is fixed at start, so load the page again
    try { localStorage.setItem('slopcity.mode', weak ? 'pixel' : 'oneui'); } catch {}
    location.reload();
  });
  const saved = (key, or) => { try { return localStorage.getItem('slopcity.' + key) || or; } catch { return or; } };
  function choice(label, key, options, change) {
    const row = el('label', settings, null, null, label), sel = el('select', row);
    for (const [value, text] of options) el('option', sel, null, null, text).value = value;
    sel.value = saved(key, options[0][0]);
    if (!sel.value) sel.value = options[0][0];
    sel.addEventListener('change', () => { try { localStorage.setItem('slopcity.' + key, sel.value); } catch {} change(); });
    return sel;
  }
  const screenSel = choice('Screen', 'screen', [['landscape', 'Full screen, landscape'], ['portrait', 'Full screen, portrait'], ['off', 'No full screen']], () => { if (started) applyScreen(); });
  const viewSel = choice('View', 'view', [['third', 'Third person'], ['first', 'First person']], () => setView());
  function setView(flip) {
    if (flip) { viewSel.value = viewSel.value === 'first' ? 'third' : 'first'; try { localStorage.setItem('slopcity.view', viewSel.value); } catch {} }
    G.firstPerson = viewSel.value === 'first';
  }
  setView();
  const gyroSel = choice('Gyro aim', 'gyro', [['off', 'Off'], ['on', 'On (on foot)']], () => allowMotion());
  let gyroSeen = false;
  function allowMotion(fromTap) {
    if (gyroSel.value !== 'on') return;
    const D = window.DeviceMotionEvent;
    if (typeof D?.requestPermission === 'function') {
      // iPhones only show the sensor prompt from a real tap. A picker change does not count, a button does.
      if (!fromTap) return;
      attempt(() => D.requestPermission().then(ok => {
        if (ok === 'granted') toast('Motion sensors allowed');
        else toast('Motion sensors are blocked. iPhone: Settings > Safari > Motion & Orientation Access, or the website settings for this page.');
      }));
      return;
    }
  }
  const motionBtn = el('button', settings, 'crowd', null, 'Allow motion sensors for gyro');
  motionBtn.type = 'button';
  motionBtn.addEventListener('click', () => {
    gyroSel.value = 'on';
    try { localStorage.setItem('slopcity.gyro', 'on'); } catch {}
    allowMotion(true);
    setTimeout(() => toast(gyroSeen ? 'Gyro is receiving data. It aims while you are on foot.' : 'No sensor data yet. If the prompt was blocked, allow Motion & Orientation Access.'), 1200);
  });
  setTimeout(() => { if (started && gyroSel.value === 'on' && !gyroSeen) toast('This browser sends no gyro data. Allow motion sensors for this site in the browser settings.'); }, 4000);
  // Sliders: same look as the pickers. Values are stored and applied at once.
  function slider(label, key, min, max, step, or, show) {
    const row = el('label', settings, null, 'range', label), inp = el('input', row), out = el('output', row);
    inp.type = 'range'; inp.min = min; inp.max = max; inp.step = step;
    let v = Number(saved(key, String(or))); if (!(v >= min && v <= max)) v = or;
    inp.value = String(v);
    out.textContent = show(v);
    inp.addEventListener('input', () => {
      v = Number(inp.value); if (!(v >= min && v <= max)) v = or;
      out.textContent = show(v);
      try { localStorage.setItem('slopcity.' + key, String(v)); } catch {}
    });
    return { row, inp };
  }
  const fovS = slider('Field of view', 'fov', 40, 95, 1, 52, v => v + '\u00b0');
  fovS.inp.addEventListener('input', () => G.setFov?.(Number(fovS.inp.value)));
  G.setFov?.(Number(fovS.inp.value));
  let gyroSens = Number(saved('gyrosens', '1')); if (!(gyroSens >= 0.2 && gyroSens <= 3)) gyroSens = 1;
  const gsS = slider('Gyro sensitivity', 'gyrosens', 0.2, 3, 0.05, 1, v => (Math.round(v * 100) / 100) + '\u00d7');
  gsS.inp.addEventListener('input', () => { gyroSens = Number(gsS.inp.value); if (!(gyroSens >= 0.2 && gyroSens <= 3)) gyroSens = 1; });
  function applyScreen() {
    const root = document.documentElement, want = screenSel.value;
    if (want === 'off') return attempt(() => document.fullscreenElement && document.exitFullscreen());
    return attempt(() => document.fullscreenElement ? 0 : (root.requestFullscreen || root.webkitRequestFullscreen)?.call(root))
      .then(() => attempt(() => screen.orientation?.lock?.(want)));
  }
  // In the game the same settings open over the picture. The city does not stop, it is online.
  const gear = el('button', body, 'gear', 'hide', '\u2699'), sheet = el('div', body, 'sheet', 'hide');
  gear.type = 'button'; gear.tabIndex = -1;
  gear.setAttribute('aria-label', 'Settings');
  const sheetBox = el('div', sheet, null, 'panel'), closeBtn = el('button', sheetBox, null, 'play', 'CLOSE');
  closeBtn.type = 'button';
  function toggleSheet(open) {
    if (open) { releaseAll(); attempt(() => document.exitPointerLock?.()); sheetBox.prepend(settings); settings.open = true; }
    sheet.classList.toggle('hide', !open);
  }
  gear.addEventListener('click', () => toggleSheet(true));
  closeBtn.addEventListener('click', () => toggleSheet(false));
  sheet.addEventListener('click', e => { if (e.target === sheet) toggleSheet(false); });
  el('div', settings, null, 'note', 'Controller: left stick moves, right stick looks. RT fire or gas, LT reverse, RB fire and LB nitro in a car, A jump or drift, X weapon, Y car, B horn, press right stick to change the view.');
  el('div', panel, null, 'note keys', 'WASD move, mouse look and fire, E car, Space jump or drift, Shift nitro, Q next weapon, G weapon menu, 1 to 9 weapon, H horn, V view');

  fetch('./board').then(r => r.json()).then(b => {
    if (!Array.isArray(b) || !b.length) return;
    G.board = b;
    const box = el('div', brand, 'alltime');
    el('b', box, null, null, 'All-time points');
    b.slice(0, 5).forEach((p, i) => {
      const r = el('div', box);
      el('span', r, null, null, (i + 1) + '. ' + String(p.n).slice(0, 16));
      el('em', r, null, null, String(p.k));
    });
  }).catch(() => {});

  form.addEventListener('submit', e => {
    e.preventDefault();
    if (started) return;
    const typed = nameIn.value.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 16);
    if (typed) { try { localStorage.setItem('slopcity.name', typed); } catch {} }
    G.name = typed || 'Guest ' + (100 + (Math.random() * 900 | 0));
    document.activeElement?.blur?.();
    try { G.audio?.resume?.(); } catch {}
    allowMotion(true); // PLAY is a real tap, so iPhones accept it
    requestAnimationFrame(pollPad);
    if (matchMedia('(pointer:coarse)').matches) body.classList.add('touch');
    if (matchMedia('(pointer:coarse)').matches && screenSel.value !== 'off') applyScreen();
    started = true;
    title.classList.add('hide');
    loadBox?.classList.add('hide');
    hud.classList.remove('hide');
    layer.classList.remove('hide');
    gear.classList.remove('hide');
    G.start?.();
  });
  // After an automatic update the player goes straight back into the city, without the title screen.
  try {
    const b = JSON.parse(sessionStorage.getItem('slopcity.back') || 'null');
    sessionStorage.removeItem('slopcity.back');
    if (b && Date.now() - b.t < 60000) {
      G.comeBack = b; nameIn.value = String(b.name || '').slice(0, 16); if (Number.isInteger(b.skin)) G.skin = b.skin;
      const go = () => G.booted ? form.requestSubmit() : setTimeout(go, 100);
      go();
      // full screen, sound and the iPhone sensors need a finger that lifts
      addEventListener('pointerup', () => { attempt(() => G.audio?.resume?.()); allowMotion(true); if (matchMedia('(pointer:coarse)').matches && screenSel.value !== 'off') applyScreen(); }, { once: true });
    }
  } catch { /* the normal way through the title screen */ }

  // ---------------------------------------------------------------- input state
  const keys = new Set();
  const ptrs = new Map();   // pointerId -> {role, btn, x, y, sx, sy, moved}
  let sx = 0, sy = 0, mouseFire = false, clickFire = 0;
  const pad = { x: 0, y: 0, fire: false, brake: false, nos: false, held: [], t: 0 };

  function sync() {
    const i = G.input;
    if (!i) return;
    const k = c => keys.has(c) ? 1 : 0;
    i.mx = clamp(sx + pad.x + (k('KeyD') | k('ArrowRight')) - (k('KeyA') | k('ArrowLeft')), -1, 1);
    let fire = mouseFire || clickFire > 0 || pad.fire, brake = keys.has('Space') || pad.brake, nitro = keys.has('ShiftLeft') || pad.nos, pedal = 0;
    for (const p of ptrs.values()) {
      if (p.role === 'fire') fire = true;
      else if (p.role === 'jump') brake = true;
      else if (p.role === 'gas') pedal++;
      else if (p.role === 'nos') nitro = true;
      else if (p.role === 'brk') pedal--;
    }
    i.my = clamp(sy + pad.y + pedal + (k('KeyW') | k('ArrowUp')) - (k('KeyS') | k('ArrowDown')), -1, 1);
    i.fire = fire;
    i.nitro = nitro;
    i.brake = brake && !!G.player?.car;
  }
  const flag = name => { if (G.input) G.input[name] = true; };
  const look = (dx, dy) => { if (G.input) { G.input.lookDX += dx; G.input.lookDY += dy; } };
  const jump = () => { if (!G.player?.car) flag('jump'); };

  // Controller, standard button layout. It has its own frame callback, so a press reaches the next game frame.
  function pollPad(now) {
    requestAnimationFrame(pollPad);
    const dt = Math.min(0.05, Math.max(0, (now - pad.t) / 1000));
    pad.t = now;
    let g = null;
    try { g = [...navigator.getGamepads?.() || []].find(q => q?.connected && q.axes.length > 1); } catch {}
    if (!g) { if (pad.held.length) { pad.x = pad.y = 0; pad.fire = pad.brake = pad.nos = false; pad.held = []; } return; }
    const ax = i => { const v = g.axes[i] || 0, a = Math.abs(v); return a < 0.15 ? 0 : Math.sign(v) * (a - 0.15) / 0.85; };
    const bt = i => g.buttons[i]?.value || (g.buttons[i]?.pressed ? 1 : 0), car = !!G.player?.car;
    const now0 = g.buttons.map(b => b.pressed), hit = i => now0[i] && !pad.held[i];
    pad.x = ax(0);
    pad.y = clamp(-ax(1) * (car ? 0 : 1) + (car ? bt(7) - bt(6) : 0), -1, 1);
    pad.fire = car ? bt(5) > 0.3 : bt(7) > 0.3 || bt(5) > 0.3;
    pad.brake = !!now0[0];
    pad.nos = !!now0[4];
    const lx = ax(2), ly = ax(3);
    if (lx || ly) look(lx * Math.abs(lx) * 620 * dt, ly * Math.abs(ly) * 480 * dt);
    if (hit(0)) jump();
    if (hit(2)) flag('next');
    if (hit(3)) flag('enter');
    if (hit(1)) flag('horn');
    if (hit(11)) setView(true);
    if (lx || ly || pad.x || now0.some(Boolean)) body.classList.remove('touch'); // a finger brings the buttons back
    pad.held = now0;
  }
  // Gyro: turning rates of the phone, rotated into the way it is held. Off in cars, where the camera follows by itself.
  let gyroAt = 0;
  addEventListener('devicemotion', e => {
    const r = e.rotationRate, now = performance.now(), dt = Math.min(0.05, (now - gyroAt) / 1000);
    gyroAt = now;
    if (r && r.alpha != null) gyroSeen = true;
    if (!r || !started || gyroSel.value !== 'on' || !(dt > 0) || G.player?.car || G.player?.dead) return;
    const a = (screen.orientation?.angle ?? window.orientation ?? 0) * Math.PI / 180, x = r.alpha || 0, y = r.beta || 0; // browsers send the x, y, z axes as alpha, beta, gamma; confirmed on a real phone, do not swap
    const right = x * Math.cos(a) - y * Math.sin(a), up = x * Math.sin(a) + y * Math.cos(a);
    if (Math.hypot(right, up) < 2) return; // a hand is never still
    const k = Math.PI / 180 * dt * 1.3 * gyroSens;
    look(-up * k / 0.0046, -right * k / 0.0036);
  });

  function steer(p) { // the further out, the harder the turn
    const r = wheel.getBoundingClientRect(), d = (p.x - r.left) / r.width * 2 - 1;
    sx = Math.abs(d) < 0.06 ? 0 : Math.sign(d) * Math.min(1, 0.35 + Math.abs(d) * 0.85);
  }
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
    if (p.role === 'move' || p.role === 'steer') dropStick();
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
    try { G.audio?.resume?.(); } catch {} // after an update or a phone call the sound needs a tap
    const x = e.clientX, y = e.clientY;
    if (e.pointerType === 'mouse' && document.pointerLockElement === layer) {
      mouseFire = !!(e.buttons & 1);
      return sync();
    }
    drop(e.pointerId);   // a reused id must never keep its old role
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
        else if (p.role === 'swap') setTimeout(() => { if (ptrs.get(e.pointerId) === p) { p.held = true; arsenal(true); } }, 300); // short tap: next weapon, hold: menu
        else if (p.role === 'horn') flag('horn');
        else if (p.role === 'jump') jump();
        else if (p.role === 'steer') steer(p);
      } else if (!G.player?.car && x < innerWidth / 2 && !stick.classList.contains('on')) {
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
    else if (p.role === 'steer') { steer(p); sync(); }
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
    const q = ptrs.get(e.pointerId);
    if (q?.role === 'swap' && !q.held) flag('next');
    drop(e.pointerId);
    sync();
  });
  layer.addEventListener('pointercancel', e => { if (e.pointerType === 'mouse') mouseFire = false; drop(e.pointerId); });
  // Safety net: no finger on the glass means nothing is held, whatever pointer events got lost.
  const lifted = e => { if (!e.touches.length) for (const [id, p] of [...ptrs]) if (p.role !== 'mouse') drop(id); };
  addEventListener('touchend', lifted, { passive: true });
  addEventListener('touchcancel', lifted, { passive: true });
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
    else if (e.code === 'KeyV') setView(true);
    else if (e.code === 'KeyG') arsenal(menu.classList.contains('hide'));
    else if (/^Digit[1-9]$/.test(e.code)) { G.selectWeapon?.(e.code[5] - 1); arsenal(false); }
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
    return d;
  }
  // Messages used to pop up in the middle of the screen. They sit in the feed line now, out of the way of the aim.
  const toast = t => {
    push(feedBox, String(t), 5, 4200);
    trim('div:not(.pvp)', feedBox.querySelector('.pvp') ? 1 : 3);
  };
  const HOW = { car: '\u{1F697}', dogs: '\u{1F415}', strike: '\u{1F680}' };
  const trim = (sel, max) => { const l = feedBox.querySelectorAll(':scope>' + sel); for (let i = 0; i < l.length - max; i++) l[i].remove(); };
  const feed = (t, k) => { // k: one player killed another
    const d = push(feedBox, k ? '' : t, 9, k ? 10000 : 6000);
    if (k) {
      const meK = k.k === G.name, meV = k.v === G.name, name = (s, me) => el('b', d, null, me ? 'me' : '', String(s).slice(0, 16));
      d.className = 'pvp' + (meK ? ' won' : meV ? ' lost' : '');
      name(k.k, meK);
      let pic = null;
      if (!HOW[k.w]) try { pic = G.weaponPic(k.w); } catch { /* the skull is shown */ }
      if (pic) { const i = el('img', d); i.alt = ' killed '; i.src = pic; } else el('i', d, null, null, HOW[k.w] || '\u{2620}');
      name(k.v, meV);
      const more = [k.d > 1 && k.d + ' m', k.r && 'REVENGE', k.e > 2 && 'ENDED ' + k.e, k.s > 2 && 'STREAK ' + k.s].filter(Boolean).join(' \u00b7 ');
      if (more) el('small', d, null, null, more);
      if (meV && !dead.classList.contains('hide')) deadText.textContent += '\n' + k.k + ' had ' + k.hp + ' HP left' + (k.d > 1 ? ', ' + k.d + ' m away' : '') + '.';
      trim('.pvp', 3);
    } else if (G.name && String(t).includes(G.name)) d.className = 'mine';
    else if (/^[^:]{1,24}: /.test(t)) d.className = 'say';   // street talk stays quieter than news
    trim('div:not(.pvp)', feedBox.querySelector('.pvp') ? 1 : 3);
  };
  // Weapon menu: a picture of every weapon, tap one to take it.
  const menu = el('div', body, 'arsenal', 'hide'), grid = el('div', menu);
  function arsenal(on) {
    menu.classList.toggle('hide', !on);
    if (!on) return;
    attempt(() => document.exitPointerLock?.());
    releaseAll();
    grid.textContent = '';
    (G.combat?.weapons || []).forEach((w, i) => {
      const b = el('button', grid, null, (i === G.player.weapon ? 'on' : '') + (w.ammo < 1 ? ' out' : ''));
      b.type = 'button';
      const pic = el('img', b); pic.alt = ''; attempt(() => { pic.src = G.weaponPic(i); });
      el('b', b, null, null, i + 1 + '  ' + w.name);
      el('small', b, null, null, w.desc || '');
      el('small', b, null, 'n', Number.isFinite(w.ammo) ? Math.floor(w.ammo) + ' / ' + w.max : 'no limit');
      b.onclick = e => { e.stopPropagation(); G.selectWeapon?.(i); arsenal(false); };
    });
  }
  menu.onclick = () => arsenal(false);
  // Multikill and streak titles: a coloured line in the feed, read out by the announcer. Never across the middle of the picture.
  let streakT = 0;
  function streak(title, sub, level) {
    const d = push(feedBox, '', 5, 2600);
    d.className = 'stk l' + level;
    el('b', d, null, null, String(title));
    if (sub) el('small', d, null, null, ' ' + String(sub));
    clearTimeout(streakT);
    streakT = setTimeout(() => d.remove(), 2600);
    G.audio?.say?.(title);
  }
  function death(text) {
    dead.classList.toggle('hide', text == null);
    if (text == null) return;
    deadText.textContent = String(text);
  }

  // ---------------------------------------------------------------- hit markers, damage direction
  // ui.js is created last, so the finished modules are wrapped here and need no code for this.
  let markT = 0, source = null, nextFrom = 0;
  const wrap = (o, key, fn) => { const real = o?.[key]; if (typeof real === 'function') o[key] = (...a) => fn(real, a); };
  function hitMark(kill) {
    if (kill || markT <= 0 || !mark.classList.contains('kill')) mark.classList.toggle('kill', !!kill);
    markT = kill ? 0.4 : Math.max(markT, 0.18);
  }
  function hurtFrom(pos) {
    if (!pos) return;
    const f = froms.find(o => o.t > 0 && Math.hypot(o.x - pos.x, o.z - pos.z) < 4) || froms[nextFrom++ % froms.length];
    f.x = pos.x; f.z = pos.z; f.t = 1;
  }
  const withSource = (pos, real, a) => {
    const old = source;
    source = pos;
    try { return real(...a); } finally { source = old; }
  };
  for (const box of [G.people, G.vehicles]) wrap(box, 'hit', (real, a) => {
    const [t, , mine] = a, was = !t || t.dead, own = !!t && t === G.player?.car;
    const out = real(...a);
    if (own && !mine) hurtFrom(source);
    else if (mine && !own && !was) hitMark(t.dead);
    return out;
  });
  wrap(G, 'hitRemote', (real, a) => {
    const r = G.remotes?.get(a[0]), hp = r?.hp;
    const out = real(...a);
    if (r && r.hp < hp) hitMark(r.hp <= 0);
    return out;
  });
  wrap(G, 'hurtPlayer', (real, a) => {
    const hp = G.player.hp;
    let from = source;
    // Hits from another player arrive with that player's name as the reason.
    if (!from && G.remotes) for (const r of G.remotes.values()) if (r.name === a[1]) from = r.pos;
    const out = real(...a);
    if (G.player.hp < hp) hurtFrom(from);
    return out;
  });
  wrap(G.combat, 'enemyShot', (real, a) => withSource(a[0], real, a));
  wrap(G.combat, 'blast', (real, a) => withSource({ x: a[0], z: a[2] }, real, a));

  function drawFeedback(dt, p) {
    if (markT > 0) {
      markT -= dt;
      mark.style.opacity = Math.max(0, Math.min(1, markT * 8)).toFixed(2);
    }
    const yaw = G.aim?.yaw ?? p.h;
    for (const f of froms) {
      if (f.t <= 0) continue;
      f.t -= dt * 0.9;
      f.e.style.opacity = Math.max(0, Math.min(0.85, f.t * 1.6)).toFixed(2);
      f.e.style.transform = `rotate(${(yaw - Math.atan2(f.x - p.pos.x, f.z - p.pos.z)).toFixed(3)}rad)`;
    }
  }

  // ---------------------------------------------------------------- real players: name tags and top 5
  const TAGS = 12, tagPool = [], at = new THREE.Vector3();
  let vw = innerWidth, vh = innerHeight;
  addEventListener('resize', () => { vw = innerWidth; vh = innerHeight; });
  function makeTag() {
    const e = el('div', tagBox);
    el('span', e, null, 'dot');
    return { e, name: el('span', e), far: el('small', e) };
  }
  function drawTags(p) {
    let n = 0;
    const cam = G.camera;
    if (cam && G.remotes?.size) {
      cam.updateMatrixWorld();
      for (const r of G.remotes.values()) {
        if (n >= TAGS) break;           // the rest keep the plain 3D tag of main.js
        if (!r.pos) continue;
        if (r.tag) r.tag.visible = false; // main.js shows it again every frame, this runs later
        const d = r.pos.distanceTo(p.pos);
        if (d > 120 || r.uiHidden) continue;
        at.set(r.pos.x, r.pos.y + (r.inCar ? 2.3 : 2.05), r.pos.z).project(cam);
        if (!(at.z < 1) || Math.abs(at.x) > 1 || Math.abs(at.y) > 1) continue;
        const t = tagPool[n] ??= makeTag();
        n++;
        setClass(t.e, 'hide', false);
        setText(t.name, r.name || 'player');
        setText(t.far, d < 8 ? '' : Math.round(d) + ' m');
        t.e.style.transform = `translate(${((at.x + 1) * vw / 2).toFixed(1)}px,${((1 - at.y) * vh / 2).toFixed(1)}px) translate(-50%,-100%)`;
      }
    }
    for (; n < tagPool.length; n++) setClass(tagPool[n].e, 'hide', true);
  }
  function drawBoard(p) {
    // All-time points, so the list is never empty. A dot marks who is online now.
    const cam = G.camera?.position, all = (Array.isArray(G.board) ? G.board : []).map(b => ({ name: String(b.n), kills: b.k || 0, me: b.n === G.name, on: b.n === G.name }));
    if (!all.some(q => q.me)) all.push({ name: G.name, kills: p.kills || 0, me: true, on: true });
    if (G.remotes) for (const r of G.remotes.values()) {
      const known = all.find(q => q.name === r.name);
      if (known) known.on = true; else all.push({ name: r.name || 'player', kills: r.kills || 0, me: false, on: true });
      r.uiHidden = !!(cam && r.pos && G.world?.lineBlocked?.(cam.x, cam.z, r.pos.x, r.pos.z)); // no names through walls
    }
    all.sort((a, b) => b.kills - a.kills);
    all.forEach((q, i) => { q.rank = i + 1; });
    const mine = all.findIndex(q => q.me);
    if (mine > 4) all[4] = all[mine]; // always show yourself
    setClass(board, 'hide', false);
    setText(lifePts, (p.kills || 0) + ' pts');
    boardRows.forEach(([row, name, cash], i) => {
      const q = all[i];
      setClass(row, 'hide', !q);
      if (!q) return;
      setText(name, q.rank + '. ' + q.name + (q.on ? ' \u25cf' : ''));
      setText(cash, q.kills + ' pts');
      setClass(row, 'me', q.me);
    });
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
    mc.fillStyle = '#0d1116';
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
      if (v.driver === 'mod') dot(v.pos.x, v.pos.z, 7 * u, '#a88bff');
      else dot(v.pos.x, v.pos.z, 3 * u, '#8b939c');
    }
    const ppl = G.people?.list;
    if (ppl) for (const q of ppl) {
      if (q.kind === 'mod' && !q.dead) dot(q.pos.x, q.pos.z, 5 * u, '#a88bff');
    }
    if (G.markers) for (const m of G.markers.values()) { // goals of the game, on the rim when far away
      const dx = m.x - px, dz = m.z - pz, d = Math.hypot(dx, dz), k = d > range * 0.9 ? range * 0.9 / d : 1;
      dot(px + dx * k, pz + dz * k, 11 * u, '#101216'); dot(px + dx * k, pz + dz * k, 8 * u, m.color || '#ffd24a');
    }
    if (G.remotes) for (const r of G.remotes.values()) {
      if (!r.pos) continue;
      const dx = r.pos.x - px, dz = r.pos.z - pz, d = Math.hypot(dx, dz);
      const k = d > range * 0.9 ? range * 0.9 / d : 1;   // far players stick to the rim
      dot(px + dx * k, pz + dz * k, 10 * u, '#ffffff');
      dot(px + dx * k, pz + dz * k, 7.5 * u, '#46b4ff');
    }

    mc.setTransform(1, 0, 0, 1, R, R);
    mc.fillStyle = '#ffffff';
    mc.font = '500 20px system-ui, sans-serif';
    mc.textAlign = 'center'; mc.textBaseline = 'middle';
    mc.fillText('N', Math.sin(yaw + Math.PI) * 112, -Math.cos(yaw + Math.PI) * 112);
    mc.rotate(yaw - p.h);
    mc.beginPath();
    mc.moveTo(0, -15); mc.lineTo(11, 12); mc.lineTo(0, 6); mc.lineTo(-11, 12); mc.closePath();
    mc.fillStyle = '#ffd9a0'; mc.fill();
    mc.lineWidth = 2; mc.strokeStyle = '#0b0e13'; mc.stroke();
  }

  // ---------------------------------------------------------------- per frame
  let tMap = 0, tSlow = 0, tBoard = 0, shownCash = 0, lastHp = 100, pain = 0, redness = 0, wepSeen = -1;
  let frames = 0, fps = 0, fpsFrom = performance.now();

  function update(dt) {
    const p = G.player;
    if (!started) showLoading(clamp(Number(G.loading ?? 1) || 0, 0, 1));
    if (!started || !p) return;
    if (clickFire > 0) clickFire -= dt;
    sync();

    if (p.hp < lastHp - 0.01) pain = Math.min(1, pain + 0.25 + (lastHp - p.hp) / 40);
    lastHp = p.hp;
    pain = Math.max(0, pain - dt * 1.8);
    // Under 35 health the edges stay red and pulse slowly, like a heartbeat.
    const low = p.dead ? 0 : clamp((35 - p.hp) / 35, 0, 1);
    const red = Math.round(Math.max(pain, low && 0.25 + low * 0.4 + Math.sin(G.time * 5) * 0.1) * 50) / 50;
    if (red !== redness) { redness = red; hurt.style.opacity = red; }

    const target = Math.floor(p.cash || 0), gap = target - shownCash;
    if (gap) {
      const next = Math.abs(gap) < 1 ? target : shownCash + gap * (1 - Math.exp(-7 * dt));
      shownCash = Math.abs(target - next) < 0.6 ? target : next;
    }
    setText(cash, '$' + Math.round(shownCash).toLocaleString('en-US'));
    drawFeedback(dt, p);
    drawTags(p);
    frames++;

    if ((tMap -= dt) <= 0) { tMap = 0.045; drawMini(p); }
    if ((tSlow -= dt) > 0) return;
    tSlow = 0.1;

    const car = p.car, heat = clamp(p.heat || 0, 0, 5);
    if ((tBoard -= 0.1) <= 0) {
      tBoard = 0.3;
      drawBoard(p);
      const now = performance.now();
      if (now - fpsFrom > 900) { fps = Math.round(frames * 1000 / (now - fpsFrom)); frames = 0; fpsFrom = now; }
    }
    setScale(hpBar, clamp(p.hp / 100, 0, 1));
    setClass(hpBox, 'low', p.hp < 35);
    for (let i = 0; i < 5; i++) setScale(bars[i], clamp(heat - i, 0, 1));
    setText(banText, 'BAN LEVEL ' + Math.floor(heat) + ' ' + BAN[Math.floor(heat)]);
    setClass(ban, 'hot', heat >= 1);

    const g = G.combat?.weapons?.[p.weapon];
    setText(wep, g ? `${g.name}  ${Number.isFinite(g.ammo) ? g.ammo : '\u221e'}` : '');
    if (g && p.weapon !== wepSeen) {
      wepSeen = p.weapon;
      if (!car) toast((g.icon ? g.icon + ' ' : '') + String(g.name) + (g.desc ? ' \u2014 ' + String(g.desc) : ''));
    }
    setText(dist, G.world?.district?.(p.pos.x, p.pos.z) || '');
    const view = document.getElementById('game');
    setText(net, (G.remotes?.size || 0) + 1 + ' online, ' + fps + ' fps' + (G.clock ? ', ' + G.clock : '') + '\n' + ['LOW', 'MEDIUM', 'HIGH'][G.quality] + ' ' + view.width + '\u00d7' + view.height);

    setClass(speed, 'hide', !car);
    setClass(bHorn, 'hide', !car);
    setClass(cross, 'hide', !!car);
    if (body.classList.contains('drive') !== !!car) { body.classList.toggle('drive', !!car); for (const id of [...ptrs.keys()]) drop(id); }
    setText(bJump, car ? 'DRIFT' : 'JUMP');
    setText(bCar, car ? 'EXIT' : 'CAR');
    if (car) {
      bNos.style.setProperty('--n', Math.round((car.nos ?? 0) * 100) + '%');
      setText(speedNum, String(Math.round(Math.abs(car.speed || 0) * 3.6)));
      setText(carName, 'km/h ' + (car.name || ''));
    }
    setClass(bCar, 'near', !car && !!G.vehicles?.nearest?.(p.pos, 5));
  }

  return { toast, death, feed, streak, update };
}
