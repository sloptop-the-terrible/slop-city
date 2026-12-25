// SLOP CITY car radio: four stations, every note is made live with WebAudio. No files, all tunes are our own.
// Everything stays in C major / A minor, the same notes as the background score in combat.js, so the two never fight.

const VOL = 0.2;      // loudness of the radio next to the engine
const CAP = 40;       // most sounds alive at once
const KEY = 'slopcity.radio';

const SCALE = [0, 2, 4, 5, 7, 9, 11];
const deg = n => { const o = Math.floor(n / 7); return 60 + 12 * o + SCALE[n - 7 * o]; }; // scale step to midi note, 0 = C4
// Fixed dice: the same place in a song always gives the same fill.
const dice = (n, salt) => {
  let h = Math.imul(n + 1, 374761393) ^ Math.imul(salt + 7, 668265263);
  h = Math.imul(h ^ h >>> 13, 1274126177);
  return ((h ^ h >>> 16) >>> 0) / 4294967296;
};

export function createRadio(G) {
  let ctx = null, ch = null, live = null, noiseBuf = null; // ch: the mixer while the radio plays, live: its running sounds
  let step = 0, next = 0, seen = 0;

  // ---------- sounds ----------
  function ended() { this.home.delete(this); this.disconnect(); this.amp.disconnect(); }
  function run(src, dest, t, dur, offset) {
    src.amp = ctx.createGain(); src.home = live; src.onended = ended;
    src.connect(src.amp); src.amp.connect(dest);
    live.add(src);
    if (offset === undefined) src.start(t); else src.start(t, offset);
    src.stop(t + dur + 0.01);
    return src.amp.gain;
  }
  // keep: how much of the volume is left near the end, 0.04 is a pluck, 1 is an organ. to: pitch drop in Hz for drums
  function note(dest, type, midi, t, dur, vol, attack = 0.005, keep = 0.04, to = 0) {
    if (live.size >= CAP) return;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(440 * Math.pow(2, (midi - 69) / 12), t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + Math.min(dur, 0.09));
    const g = run(o, dest, t, dur);
    g.setValueAtTime(0, t);
    g.linearRampToValueAtTime(vol, t + Math.min(attack, dur * 0.4));
    g.exponentialRampToValueAtTime(vol * keep, t + dur * 0.85);
    g.linearRampToValueAtTime(0, t + dur);
  }
  function hiss(dest, t, dur, vol) {
    if (live.size >= CAP) return;
    const s = ctx.createBufferSource();
    s.buffer = noiseBuf; s.loop = true;
    const g = run(s, dest, t, dur, Math.random() * 0.9);
    g.setValueAtTime(vol, t);
    g.exponentialRampToValueAtTime(vol * 0.01, t + dur);
  }
  const kick = (t, v) => note(ch.bus, 'sine', 55, t, 0.19, 0.85 * v, 0.002, 0.06, 48);
  const snare = (t, v, dur = 0.16) => { hiss(ch.snare, t, dur, 0.75 * v); note(ch.bus, 'triangle', 56, t, 0.09, 0.3 * v, 0.002, 0.04, 140); };
  const hat = (t, v, dur = 0.04) => hiss(ch.hat, t, dur, 0.3 * v);
  const sleigh = (t, v) => { hiss(ch.bell, t, 0.07, 0.6 * v); hiss(ch.bell, t + 0.035, 0.05, 0.3 * v); note(ch.bus, 'sine', 111, t, 0.09, 0.025 * v); };
  // A melody is one text per bar, 16 places: a = C4, h = C5, o = C6, '-' holds the note, '.' is silence.
  function tune(dest, type, line, s, t, d, vol, up = 0, keep = 0.5) {
    const c = line.charCodeAt(s) - 97;
    if (c < 0) return;
    let len = 1;
    while (line[s + len] === '-') len++;
    note(dest, type, deg(c + up), t, len * d * 0.95, vol, 0.01, keep);
  }

  // ---------- the stations. roots: one chord per bar as scale step, 16 bars ----------
  const ARP = [0, 2, 4, 7, 4, 2, 9, 4];
  const SYNTH = ['m-----k-j---h---', 'i-------g---i---', 'j-----l-m-------', 'l---j---g-------', 'h-----j-k---m---', 'n-----m-l---i---', 'k-------j---i---', 'g-----------e---'];
  const LOFI = ['..j---h---j-l---', 'g-------........', '..f---h---i-j---', 'i-------..g-----', '..h---j---l-j---', 'i---g-----......', 'j-----h---......', '................'];
  const CHIP = [
    'h-.hj-h-l---k-j-', 'm---l-j-h---..h-', 'k-.km-k-h---i-j-', 'i---g-i-l-------', 'h-.hj-h-o---n-l-', 'm---l-j-m-----..', 'k-i-f-i-k-m-k-i-', 'l-.ln-l-g-------',
    'm-m-..k-h---k---', 'n-n-..l-i---l---', 'l-l-..j-g---j---', 'j-h-f-h-j-------', 'k-.ki-k-m---l-k-', 'l-k-i-g-i---k---', 'j---l---h-------', '..h-j-l-o---....'];
  const DNB = ['m-----l---j-----', '....h---j---l---', 'n-----l---i-----', '....g---i---....', 'm-----k---h-----', '....j---h---f---', 'g-----j---l-----', 'n---------------'];

  const STATIONS = [
    { name: 'SEGFAULT FM', about: 'Synthwave for people who debug at night.', bpm: 100, swing: 0, echo: 0.35, bass: 850, pad: 1100, lead: 2200,
      roots: [-2, -4, 0, -3, -2, -4, 1, -3, -4, -3, -2, -5, -4, -3, 1, -5],
      play(n, s, bar, cyc, t, d) {
        const root = this.roots[bar], fill = bar % 8 === 7 && s >= 12;
        if (s === 0) {
          for (let i = 0; i < 5; i += 2) note(ch.pad, 'sawtooth', deg(root + i) + (i - 2) * 0.03, t, d * 16, 0.07, 0.25, 0.9);
          ch.lead.frequency.setTargetAtTime(1900 - 900 * Math.cos(bar / 8 * Math.PI), t, 0.6); // the filter opens and closes over 16 bars
        }
        if (!(s & 1)) note(ch.bass, 'sawtooth', deg(root) - (s % 4 ? 0 : 12), t, d * 1.7, 0.3, 0.005, 0.3);
        if (bar > 3 || cyc) note(ch.lead, 'sawtooth', deg(root + 7 + ARP[(s + (cyc & 1) * 3) & 7]), t, d * 1.4, bar > 7 ? 0.06 : 0.1);
        if (bar > 7) tune(ch.lead, 'square', SYNTH[bar - 8], s, t, d, 0.12);
        if (s % 4 === 0) kick(t, 1);
        if (s % 8 === 4) snare(t, 1, 0.24);
        if (fill && dice(n, 1) < 0.75) note(ch.bus, 'sine', 62 - (s - 12) * 4, t, 0.2, 0.5, 0.002, 0.05, 70); // toms
        if (s % 4 === 2) hat(t, 0.9, 0.07); else if (dice(n, 2) < 0.4) hat(t, 0.35);
      } },
    { name: 'LOCALHOST LO-FI', about: 'Slow beats. Nobody outside your network can hear them.', bpm: 76, swing: 0.32, echo: 0.25, bass: 600, pad: 1300, lead: 1700,
      roots: [-4, -5, -6, -3, -4, -5, -2, -2, -6, -3, -5, -2, -6, -3, -7, -7],
      play(n, s, bar, cyc, t, d) {
        const root = this.roots[bar];
        if (s === 0 || (s === 10 && dice(n, 1) < 0.7)) { // soft electric piano, the fingers land one after the other
          for (let i = 0; i < 4; i++) note(ch.pad, 'triangle', deg(root + i * 2), t + i * 0.014, d * (s ? 5 : 9), s ? 0.1 : 0.17, 0.008, 0.15);
          if (!s) note(ch.pad, 'sine', deg(root + 8), t + 0.06, d * 8, 0.09, 0.01, 0.1);
        }
        if (s === 0 || s === 10 || (s === 7 && dice(n, 2) < 0.5)) note(ch.bass, 'triangle', deg(root + (s === 7 ? 4 : 0)) - 12, t, d * (s ? 3 : 6), 0.5, 0.01, 0.4);
        if (bar < 8) tune(ch.lead, 'triangle', LOFI[(bar + (cyc & 1) * 4) & 7], s, t, d, 0.17, 0, 0.25);
        else if (!(s & 1) && dice(n, 3) < 0.3) note(ch.lead, 'triangle', deg(root + 7 + ((dice(n, 4) * 4) | 0) * 2), t, d * 3, 0.13, 0.01, 0.1); // free solo over the chord
        if (s === 0 || s === 10 || (s === 7 && dice(n, 5) < 0.4)) kick(t, s ? 0.6 : 0.8);
        if (s % 8 === 4) snare(t, 0.5, 0.13); else if (s === 15 && dice(n, 6) < 0.35) snare(t, 0.18, 0.06);
        if (!(s & 1)) hat(t, 0.3 + dice(n, 7) * 0.4);
        if (dice(n, 8) < 0.22) hiss(ch.snare, t + d * dice(n, 9), 0.006, 0.12); // dust on the record
      } },
    { name: '8-BIT SLEIGH', about: 'Christmas music from a very small chip.', bpm: 148, swing: 0, echo: 0.15, bass: 1500, pad: 2400, lead: 3200,
      roots: [0, -2, -4, -3, 0, -2, 1, -3, -4, -3, -5, -2, 1, -3, 0, 0],
      play(n, s, bar, cyc, t, d) {
        const root = this.roots[bar], calm = (cyc & 1) && bar < 4;
        note(ch.pad, 'square', deg(root + 7 + ARP[s & 3]), t, d * 0.9, calm ? 0.05 : 0.035);
        if (!(s & 1)) note(ch.bass, 'triangle', deg(root + (s % 8 === 4 ? 4 : 0)) - (s % 4 ? 0 : 12), t, d * 1.6, 0.4, 0.004, 0.5);
        tune(ch.lead, 'square', CHIP[bar], s, t, d, 0.13, 0, 0.35);
        if (bar > 7) tune(ch.lead, 'square', CHIP[bar], s, t, d, 0.045, -2, 0.35); // second voice, a third below
        if (!(s & 1)) sleigh(t, s % 4 ? 0.55 : 1);
        if (calm) return;
        if (s % 8 === 0 || (s === 6 && dice(n, 1) < 0.4)) kick(t, 0.75);
        if (s % 8 === 4) snare(t, 0.5, 0.09);
        else if (bar % 4 === 3 && s > 11 && dice(n, 2) < 0.7) snare(t, 0.3, 0.05);
      } },
    { name: 'OVERCLOCK 174', about: 'Drum and bass. The fan runs at 100%.', bpm: 174, swing: 0, echo: 0.4, bass: 700, pad: 1500, lead: 2600,
      roots: [-2, -2, -4, -4, 1, 1, -5, -5, -2, -2, -3, -3, -4, -4, -5, -5],
      play(n, s, bar, cyc, t, d) {
        const root = this.roots[bar], intro = (cyc & 1) && bar < 4, roll = bar === 15 && s > 7;
        if (s === 0 && !(bar & 1)) for (let i = 0; i < 4; i++) note(ch.pad, i & 1 ? 'triangle' : 'sawtooth', deg(root + i * 2), t, d * 31, 0.06, 0.3, 0.8);
        if (!intro && (s === 0 || s === 6 || s === 11)) { // two saws a little out of tune growl against each other
          const m = deg(root + (s === 11 && (bar & 1) ? 4 : 0)) - 12, len = d * (s === 0 ? 5.5 : s === 6 ? 4.5 : 4);
          note(ch.bass, 'sawtooth', m + 0.14, t, len, 0.24, 0.01, 0.8);
          note(ch.bass, 'sawtooth', m - 0.14, t, len, 0.24, 0.01, 0.8);
          ch.bass.frequency.setTargetAtTime(350 + dice(n, 1) * 1100, t, 0.08);
        }
        if (bar > 7) tune(ch.lead, 'sawtooth', DNB[bar - 8], s, t, d, 0.12);
        else if (dice(n % 32 + (bar >> 2) * 32, 2) < 0.3) note(ch.lead, 'triangle', deg(root + 7 + ((dice(n, 3) * 5) | 0) * 2), t, d * 2.5, 0.15); // small bells
        if (roll) return snare(t, 0.25 + (s - 8) * 0.08, 0.06);
        if (!intro && (s === 0 || s === 10 || (s === 13 && dice(n, 4) < 0.25))) kick(t, 1);
        if (!intro && s % 8 === 4) snare(t, 0.95, 0.14);
        else if ((s === 7 || s === 9 || s === 15) && dice(n, 5) < 0.55) snare(t, 0.2, 0.05);
        hat(t, s & 1 ? 0.2 + dice(n, 6) * 0.2 : 0.65);
      } },
  ];
  const OFF = STATIONS.length;
  let pick = 0;
  try { const v = Number(localStorage.getItem(KEY)); if (v >= 0 && v <= OFF) pick = v | 0; } catch { /* private tab */ }

  // ---------- mixer: channels -> bus -> low-pass -> compressor -> volume -> master of the game ----------
  function start() {
    const st = STATIONS[pick], now = ctx.currentTime, d = 15 / st.bpm;
    if (!noiseBuf || noiseBuf.sampleRate !== ctx.sampleRate) {
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const a = noiseBuf.getChannelData(0);
      for (let i = 0; i < a.length; i++) a[i] = Math.random() * 2 - 1;
    }
    const nodes = [];
    const add = (n, to) => { nodes.push(n); n.connect(to); return n; };
    const gain = (v, to) => { const n = ctx.createGain(); n.gain.value = v; return add(n, to); };
    const filter = (type, f, q, to) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; return add(n, to); };
    live = new Set();
    ch = { st, d, nodes, live, ctx };          // known from here on, so stop() cleans up after an error too
    ch.vol = gain(0, G.audio.out);
    ch.vol.gain.setTargetAtTime(VOL, now, 0.15);
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -20; comp.knee.value = 18; comp.ratio.value = 4; comp.attack.value = 0.006; comp.release.value = 0.18;
    add(comp, ch.vol);
    ch.bus = gain(0.8, filter('lowpass', 8500, 0.5, comp));
    ch.bass = filter('lowpass', st.bass, 1, ch.bus);
    ch.pad = filter('lowpass', st.pad, 0.5, ch.bus);
    ch.lead = filter('lowpass', st.lead, 1.5, ch.bus);
    ch.hat = filter('highpass', 6200, 0.7, ch.bus);
    ch.snare = filter('bandpass', 1900, 0.6, ch.bus);
    ch.bell = filter('bandpass', 6000, 2, ch.bus);
    const delay = ctx.createDelay(1);
    delay.delayTime.value = d * 3;
    add(delay, gain(st.echo, ch.bus));
    delay.connect(gain(0.35, delay));
    ch.lead.connect(delay);
    // The station keeps sending while nobody listens: come back at a later bar, not at the start.
    step = (Math.floor((G.time || 0) / d / 16) % 64) * 16;
    next = now + 0.06; seen = now;
    G.radioOn = true;
  }
  function stop() {
    const old = ch;
    ch = null; G.radioOn = false;
    if (!old) return;
    try {
      const now = old.ctx.currentTime;
      if (old.vol) { old.vol.gain.cancelScheduledValues(now); old.vol.gain.setTargetAtTime(0, now, 0.02); }
      for (const s of old.live) s.stop(now + 0.1);
    } catch { /* the timer below cuts the cable anyway */ }
    setTimeout(() => {
      for (const s of old.live) { try { s.onended = null; s.disconnect(); s.amp.disconnect(); } catch { /* gone */ } }
      for (const n of old.nodes) { try { n.disconnect(); } catch { /* gone */ } }
      old.live.clear();
    }, 140);
  }
  function schedule() {
    const now = ctx.currentTime, { st, d } = ch;
    const until = now + Math.min(0.35, Math.max(0.15, (now - seen) * 1.7)); // slow phones look further ahead
    seen = now;
    if (next < now + 0.005) { const k = Math.ceil((now + 0.03 - next) / d); next += k * d; step += k; } // late: skip the notes, keep the beat
    while (next < until) {
      st.play(step, step & 15, (step >> 4) & 15, step >> 8, next + (step & 1 ? st.swing * d : 0), d);
      next += d; step++;
    }
  }

  // ---------- button and key ----------
  // Free place: left edge, above the steering bar (ends 92 px over the bottom), below the speed text (starts at 238 px),
  // over DRIFT (ends 148 px over the bottom, reaches our column on 320-370 px wide phones), left of HORN and SWAP.
  // Low landscape screens: 104 px and up, below the small map, DRIFT is far to the right there.
  const btn = document.createElement('button');
  btn.type = 'button'; btn.tabIndex = -1; btn.id = 'radio';
  btn.style.cssText = 'position:fixed;left:calc(14px + var(--sl,0px));bottom:calc(clamp(104px,33vh,214px) + var(--sb,0px));z-index:12;display:none;width:134px;height:44px;padding:0 4px;' +
    'border:1px solid #ffffff66;border-radius:22px;background:#0b0e138c;color:#eef1f4;font-size:11px;font-weight:500;letter-spacing:.02em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;' +
    'pointer-events:auto;touch-action:none;cursor:pointer';
  const keyHint = matchMedia('(pointer:coarse)').matches ? '\u266a ' : 'R: ';
  const label = () => {
    btn.textContent = keyHint + (STATIONS[pick]?.name || 'RADIO OFF');
    btn.style.opacity = pick === OFF ? 0.6 : 1;
    btn.setAttribute('aria-label', 'Car radio, ' + (STATIONS[pick]?.name || 'off') + '. Next station');
  };
  function turn() {
    if (!car) return;
    pick = (pick + 1) % (OFF + 1);
    stop(); // update() starts the new station
    label();
    try { localStorage.setItem(KEY, String(pick)); } catch { /* private tab */ }
  }
  // pointerdown, not click: a second finger never makes a click while the first one steers
  btn.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); if (e.button === 0) turn(); });
  btn.addEventListener('click', e => { e.stopPropagation(); btn.blur(); if (e.detail === 0 && !e.pointerType) turn(); }); // turn: screen readers. blur: after a mouse click Space and Enter must not press it again
  // ui.js may already have a plain RADIO button and key R that call G.radio.next(). Then the key is taken care of,
  // and its button is hidden: ours shows the station and does not sit on the steering bar of narrow phones.
  const plain = document.querySelector('#btns .radio');
  if (plain) plain.style.display = 'none';
  else addEventListener('keydown', e => {
    if (e.code !== 'KeyR' || e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.target?.closest?.('input,select,textarea')) return;
    turn();
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });
  let car = null;
  label();
  document.body.appendChild(btn);

  return {
    next: turn,
    update() {
      const p = G.player, now = G.running && p && !p.dead && p.car || null;
      if (now !== car) {
        if (!now !== !car) btn.style.display = now ? 'block' : 'none';
        car = now;
        if (car && pick < OFF) G.toast?.('Radio: ' + STATIONS[pick].name + '. ' + STATIONS[pick].about);
      }
      const a = G.audio;
      if (!car || pick === OFF || document.hidden || !a?.out || a.ctx?.state !== 'running') { if (ch) stop(); return; }
      try {
        if (ch && ch.ctx !== a.ctx) stop();
        ctx = a.ctx;
        if (!ch) start();
        schedule();
      } catch (e) { // a broken radio is off until the next tap, the game goes on
        console.warn('radio', e);
        stop(); pick = OFF; label();
      }
    },
  };
}
