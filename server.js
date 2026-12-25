'use strict'
// SLOP CITY: static files + realtime relay. Open to the internet, so every client byte is hostile.
// ponytail: positions and hp are client-authoritative; move the simulation here if cheating ever matters.
const http = require('node:http')
const fs = require('node:fs')
const path = require('node:path')
const zlib = require('node:zlib')
const { WebSocketServer, WebSocket } = require('ws')

const HOST = '127.0.0.1'
const PORT = 8778
const PUB = path.join(__dirname, 'public')
const NEXT = path.join(__dirname, 'next')
const BETA = path.join(__dirname, 'work')
const MAX_PLAYERS = 40
const MAX_PER_IP = 8
const MSG_RATE = 40 // messages per second, sustained
const MSG_BURST = 80 // a phone that stalls for some seconds flushes its queue at once
const HITS_PER_SEC = 15
const PLAYER_KILL = 10 // points; the client counts 1 for a pedestrian and 5 for a moderator
const SPAWN_SAFE = 4000 // ms without player damage after joining or respawning
const RESPAWN = 3000 // the client is on the death screen this long
const MAX_BUFFER = 64 * 1024
const JOIN_TIMEOUT = 30000

// ---------- all-time board: survives restarts ----------
const BOARD_FILE = path.join(__dirname, 'board.json')
const board = new Map() // name -> { k: kills, b: best streak }
try {
  for (const row of JSON.parse(fs.readFileSync(BOARD_FILE, 'utf8'))) {
    if (Array.isArray(row) && typeof row[0] === 'string' && row[0] && finite(row[1])) board.set(row[0].slice(0, 24), { k: Math.max(0, Math.floor(row[1])), b: finite(row[2]) ? Math.max(0, Math.floor(row[2])) : 0 })
  }
} catch {}
let boardSave = null
function saveBoard() {
  boardSave = null
  try {
    const tmp = BOARD_FILE + '.tmp'
    fs.writeFileSync(tmp, JSON.stringify([...board].map(([n, v]) => [n, v.k, v.b])))
    fs.renameSync(tmp, BOARD_FILE)
  } catch {}
}
function boardRows() {
  return [...board].map(([n, v]) => ({ n, k: v.k, b: v.b })).sort((a, b) => b.k - a.k || b.b - a.b || a.n.localeCompare(b.n)).slice(0, 8)
}
const boardText = () => JSON.stringify({ t: 'board', b: boardRows() })
function addKill(name, streak, count = 1) {
  const v = board.get(name) || { k: 0, b: 0 }
  v.k += count
  if (streak > v.b) v.b = streak
  board.set(name, v)
  if (board.size > 300) { // keep the file small; only the top 200 ever show
    const keep = [...board].sort((a, b) => b[1].k - a[1].k).slice(0, 200)
    board.clear()
    for (const [n, x] of keep) board.set(n, x)
  }
  if (!boardSave) boardSave = setTimeout(saveBoard, 1500)
  broadcast({ t: 'board', b: boardRows() })
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
  '.mp3': 'audio/mpeg',
}

// ---------- HTTP ----------
let errWindow = 0
let errCount = 0
function logClientError(m) {
  const now = Date.now()
  if (now - errWindow >= 60000) { errWindow = now; errCount = 0 }
  if (!m || errCount >= 20) return
  errCount++
  console.log('[client]', m.slice(0, 300).replace(/[\p{C}\u2028\u2029]/gu, ' '))
}

function plain(res, code, headers) {
  res.writeHead(code, { 'Cache-Control': 'no-cache', ...headers })
  res.end()
}

// Text is brotli/gzip'd once per file and the packed copy sits in RAM, so a phone on bad signal
// downloads about a third as much. Versioned (?v=) URLs are cached for a year on the device.
const COMPRESSIBLE = new Set(['.js', '.mjs', '.html', '.css', '.json', '.svg', '.txt'])
const PACKED_MAX = 16 * 1024 * 1024
const packed = new Map() // file|encoding -> { size, mtimeMs, body }
let packedBytes = 0
function pickEncoding(req) {
  const ae = String(req.headers['accept-encoding'] || '')
  if (/\bbr\b/.test(ae)) return 'br'
  if (/\bgzip\b/.test(ae)) return 'gzip'
  return ''
}
function packedBody(file, st, enc) {
  const key = file + '|' + enc
  const hit = packed.get(key)
  if (hit && hit.size === st.size && hit.mtimeMs === st.mtimeMs) return hit.body
  if (hit) { packed.delete(key); packedBytes -= hit.body.length }
  if (st.size > 4 * 1024 * 1024) return null // too big to keep a second copy of in RAM
  let raw
  try { raw = fs.readFileSync(file) } catch { return null }
  let body
  try {
    body = enc === 'br'
      ? zlib.brotliCompressSync(raw, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: raw.length } })
      : zlib.gzipSync(raw, { level: 6 })
  } catch { return null }
  if (body.length >= raw.length) return null
  packed.set(key, { size: st.size, mtimeMs: st.mtimeMs, body })
  packedBytes += body.length
  while (packedBytes > PACKED_MAX && packed.size > 1) {
    const [k, v] = packed.entries().next().value
    packed.delete(k); packedBytes -= v.body.length
  }
  return body
}

async function onRequest(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return plain(res, 405, { Allow: 'GET, HEAD' })
  let url
  try { url = new URL(req.url, 'http://localhost') } catch { return plain(res, 400) }
  // / (and /next/) is the realistic game in next/, /classic/ is the robot game in public/.
  const sub = /^\/(next|beta|classic)(?=\/)/.exec(url.pathname)
  const dir = sub?.[1] === 'classic' ? PUB : sub?.[1] === 'beta' ? BETA : NEXT
  if (sub) url.pathname = url.pathname.slice(sub[0].length)
  if (url.pathname === '/board') { // the title screen shows it before the player joins
    res.writeHead(200, { 'Content-Type': MIME['.json'], 'Cache-Control': 'no-cache' })
    return res.end(JSON.stringify(boardRows()))
  }
  if (url.pathname === '/err') {
    if (req.method === 'GET') logClientError(url.searchParams.get('m'))
    return plain(res, 204)
  }

  // The request must equal a real file name in that folder. It is never used to build a path otherwise.
  const want = url.pathname === '/' ? 'index.html' : url.pathname.slice(1)
  const entries = await fs.promises.readdir(dir, { withFileTypes: true })
  const entry = entries.find(e => e.isFile() && !e.name.startsWith('.') && e.name === want)
  const type = entry && MIME[path.extname(entry.name).toLowerCase()]
  if (!type) return plain(res, 404)

  const file = path.join(dir, entry.name)
  if (dir !== PUB && want === 'index.html') { // every ?v= becomes the time of the newest module, so phones may cache modules forever
    let newest = 0
    for (const e of entries) if (e.name.endsWith('.js')) newest = Math.max(newest, (await fs.promises.stat(path.join(dir, e.name))).mtimeMs)
    const html = (await fs.promises.readFile(file, 'utf8')).replace(/\?v=\w+/g, '?v=' + Math.floor(newest).toString(36))
    res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' })
    return res.end(req.method === 'HEAD' ? undefined : html)
  }
  const cache = dir === PUB ? 'no-cache' : url.searchParams.has('v') ? 'public, max-age=31536000, immutable' : 'public, max-age=86400'
  const st = await fs.promises.stat(file)
  const etag = `W/"${st.size.toString(36)}-${Math.floor(st.mtimeMs).toString(36)}"`
  const ext = path.extname(entry.name).toLowerCase()
  const enc = COMPRESSIBLE.has(ext) ? pickEncoding(req) : ''
  const tag = enc ? etag.slice(0, -1) + '-' + enc + '"' : etag
  const vary = COMPRESSIBLE.has(ext) ? { Vary: 'Accept-Encoding' } : {}
  if (req.headers['if-none-match'] === tag) return plain(res, 304, { ETag: tag, 'Cache-Control': cache, ...vary })
  const headers = {
    'Content-Type': type,
    'Cache-Control': cache,
    'X-Content-Type-Options': 'nosniff',
    ETag: tag,
    ...vary,
  }
  if (req.method === 'HEAD' || st.size === 0) {
    res.writeHead(200, { ...headers, 'Content-Length': st.size })
    return res.end()
  }
  const body = enc ? packedBody(file, st, enc) : null
  if (body) {
    headers['Content-Encoding'] = enc
    headers['Content-Length'] = body.length
    res.writeHead(200, headers)
    return res.end(body)
  }
  headers['Content-Length'] = st.size
  res.writeHead(200, headers)
  // "end" keeps the body equal to Content-Length if the file grows during a deploy.
  const stream = fs.createReadStream(file, { end: st.size - 1 })
  stream.on('error', () => res.destroy())
  res.on('close', () => stream.destroy())
  stream.pipe(res)
}

const server = http.createServer((req, res) => {
  onRequest(req, res).catch(e => {
    console.error('[http]', e.code || e.message)
    if (res.headersSent) res.destroy()
    else plain(res, 500)
  })
})
server.headersTimeout = 10000
server.requestTimeout = 15000

// ---------- Players ----------
const players = new Map() // id -> joined player
const perIp = new Map() // address -> open sockets, memory only, never logged
let nextId = 1

const KILLS = [
  (k, v) => `${k} sent SIGKILL to ${v}. Exit code 137.`,
  (k, v) => `${k} piped ${v} to /dev/null.`,
  (k, v) => `${k} ran rm -rf on ${v}. No backup was found.`,
  (k, v) => `${k} closed ${v} as "won't fix".`,
  (k, v) => `${k} merged ${v} into the pavement. No review.`,
  (k, v) => `${v} was deprecated by ${k}.`,
  (k, v) => `${k} dropped table ${v}.`,
  (k, v) => `${v} got rate limited by ${k}. Forever.`,
]
const DEATHS = [
  v => `${v} was chosen by the OOM killer.`,
  v => `${v} segfaulted in the snow.`,
  v => `${v} exited with code 137.`,
  v => `${v} divided by zero and lost.`,
  v => `${v} is now a zombie process. Nobody called wait().`,
  v => `${v} had no unit tests. It shows.`,
  v => `${v} was banned from being alive.`,
  v => `${v} freed the same memory twice. The memory was life.`,
]
const LEAVES = [
  n => `${n} was garbage collected.`,
  n => `${n}: connection reset by fear.`,
  n => `${n} logged out. The snow did not notice.`,
]

const pick = a => a[Math.floor(Math.random() * a.length)]
function finite(v) { return typeof v === 'number' && Number.isFinite(v) } // hoisted: the board loads before this line
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))
const r2 = v => Math.round(v * 100) / 100

// Same name in another case or width counts as taken; the later player gets a number.
const nameKey = n => n.normalize('NFKC').toLowerCase()
function uniqueName(raw) {
  const base = cleanName(raw)
  const taken = new Set([...players.values()].map(p => nameKey(p.name)))
  let name = base
  for (let i = 2; taken.has(nameKey(name)); i++) name = [...base].slice(0, 16 - String(i).length).join('') + i
  return name
}

function cleanName(raw) {
  const s = typeof raw === 'string' ? raw : ''
  // Letters, numbers, punctuation, symbols, plain space: no control, bidi or stacked marks.
  const n = [...s.replace(/[^\p{L}\p{N}\p{P}\p{S} ]/gu, '').trim()].slice(0, 16).join('').trim()
  return n || 'SL-' + String(Math.floor(Math.random() * 10000)).padStart(4, '0')
}

// Short plain word, and never an Object.prototype key: clients use it as a lookup key.
function cleanCar(c) {
  return typeof c === 'string' && /^[a-z][a-z0-9 -]{0,19}$/i.test(c) && !(c in Object.prototype) ? c : null
}

function sendRaw(ws, text) {
  if (ws.readyState === WebSocket.OPEN && ws.bufferedAmount < MAX_BUFFER) ws.send(text)
}
function broadcast(msg) {
  const text = JSON.stringify(msg)
  for (const p of players.values()) sendRaw(p.ws, text)
}
const feed = m => broadcast({ t: 'feed', m })

function onMessage(ws, m) {
  if (m === null || typeof m !== 'object') return
  const now = Date.now()

  if (m.t === 'join') {
    if (ws.player) return
    if (players.size >= MAX_PLAYERS) return ws.close(1013, 'city is full')
    clearTimeout(ws.joinTimer)
    // A page reload or a lost signal leaves the old socket open for a while: the same tab key means the same person (without a key: same address and name).
    const key = typeof m.key === 'string' ? m.key.slice(0, 20) : ''
    for (const q of players.values()) if (key ? q.key === key : q.ws.ip === ws.ip && nameKey(q.name) === nameKey(cleanName(m.name))) {
      q.ws.player = null
      players.delete(q.id)
      broadcast({ t: 'left', id: q.id })
      q.ws.terminate()
    }
    const p = ws.player = {
      ws, key, id: nextId++, name: uniqueName(m.name), state: null,
      skin: Number.isInteger(m.skin) && m.skin >= 0 && m.skin <= 10 ? m.skin : 0,
      hitWindow: 0, hits: 0, hitBy: null, hitAt: 0, diedAt: 0,
      kills: 0, npc: null, streak: 0, safeUntil: now + SPAWN_SAFE,
    }
    players.set(p.id, p)
    sendRaw(ws, JSON.stringify({ t: 'you', id: p.id, n: p.name }))
    sendRaw(ws, boardText())
    feed(`${p.name} booted into SLOP CITY.`)
    return
  }

  const p = ws.player
  if (!p) return

  if (m.t === 's') {
    if (![m.x, m.y, m.z, m.h, m.hp].every(finite)) return
    // Pedestrian and moderator kills are counted by the client; growth is capped per message.
    const npc = Number.isInteger(m.nk) ? clamp(m.nk, 0, 1e6) : 0
    if (p.npc !== null && npc > p.npc) addKill(p.name, 0, Math.min(20, npc - p.npc))
    p.npc = npc
    p.state = {
      id: p.id,
      n: p.name,
      k: p.skin,
      x: r2(clamp(m.x, -320, 320)),
      y: r2(clamp(m.y, 0, 60)),
      z: r2(clamp(m.z, -320, 320)),
      h: r2(m.h % (Math.PI * 2)),
      hp: Math.round(clamp(m.hp, 0, 100)),
      c: cleanCar(m.car),
      w: Number.isInteger(m.w) && m.w >= 0 && m.w <= 10 ? m.w : 0,
      kl: p.kills * PLAYER_KILL + npc, // points
      sf: now < p.safeUntil ? 1 : 0,
      cash: finite(m.cash) ? Math.floor(clamp(m.cash, 0, 1e9)) : 0,
    }
  } else if (m.t === 'hit') {
    if (now - p.hitWindow >= 1000) { p.hitWindow = now; p.hits = 0 }
    if (++p.hits > HITS_PER_SEC) return
    const target = players.get(m.id)
    if (!target || target === p || !finite(m.d) || m.d <= 0) return
    const a = p.state
    const b = target.state
    if (!a || !b || b.hp <= 0 || now < target.safeUntil) return
    p.safeUntil = 0 // shooting ends your own protection
    if (Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) > 90) return
    target.hitBy = p.id
    target.hitAt = now
    target.hitW = ['car', 'dogs', 'strike'].includes(m.w) || (Number.isInteger(m.w) && m.w >= 0 && m.w <= 10) ? m.w : 0
    sendRaw(target.ws, JSON.stringify({ t: 'hit', from: p.id, d: Math.min(90, m.d) }))
  } else if (m.t === 'dmg') { // a player drove into a wall: everybody sees the hole
    if (now - (p.dmgAt || 0) < 80 || ![m.x, m.z, m.nx, m.nz, m.f].every(Number.isFinite)) return
    p.dmgAt = now
    broadcast({ t: 'dmg', x: clamp(m.x, -300, 300), z: clamp(m.z, -300, 300), nx: Math.sign(m.nx), nz: Math.sign(m.nz), f: clamp(m.f, 0, 40) })
  } else if (m.t === 'fx') { // streak rewards: the others see the bombs and the dogs, damage still goes through 'hit'
    if (!p.state || (m.k !== 'blast' && m.k !== 'dogs') || ![m.x, m.z].every(Number.isFinite)) return
    if (m.k === 'dogs' ? now - (p.dogsAt || 0) < 15000 : now - (p.blastAt || 0) < 100) return
    if (m.k === 'dogs') p.dogsAt = now; else p.blastAt = now
    broadcast({ t: 'fx', k: m.k, id: p.id, x: clamp(m.x, -300, 300), z: clamp(m.z, -300, 300), r: Number.isFinite(m.r) ? clamp(m.r, 2, 8) : 5 })
  } else if (m.t === 'die') {
    if (now - p.diedAt < 2000) return
    p.diedAt = now
    p.safeUntil = now + RESPAWN + SPAWN_SAFE
    const ended = p.streak
    p.streak = 0
    p.kills = 0 // the score is per life, the all-time board keeps its points
    if (p.state) p.state.hp = 0
    // Credit the kill only when that player really hit this one a moment ago.
    const killer = m.by === p.hitBy && now - p.hitAt < 10000 ? players.get(m.by) : null
    p.hitBy = null
    if (!killer) feed(pick(DEATHS)(p.name))
    else {
      killer.kills++
      killer.streak++
      const a = killer.state, b = p.state, revenge = killer.lostTo === p.id
      p.lostTo = killer.id
      if (revenge) killer.lostTo = null
      broadcast({ t: 'feed', m: pick(KILLS)(killer.name, p.name), k: killer.name, v: p.name, w: p.hitW, s: killer.streak, e: ended, r: revenge,
        d: a && b ? Math.round(Math.hypot(a.x - b.x, a.z - b.z)) : 0, hp: a ? Math.max(0, Math.round(a.hp)) : 0 })
      addKill(killer.name, killer.streak, PLAYER_KILL)
      const loot = 100 + Math.min(500, Math.floor((p.state?.cash || 0) * 0.1))
      sendRaw(killer.ws, JSON.stringify({ t: 'kill', n: p.name, cash: loot, streak: killer.streak }))
      if (killer.streak % 3 === 0) feed(`${killer.name}: ${killer.streak} kills without dying. Somebody kill -9 this process.`)
    }
  }
}

// ---------- WebSocket ----------
const wss = new WebSocketServer({ noServer: true, maxPayload: 1024, perMessageDeflate: false })

function refuse(socket, status) {
  socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`)
}

server.on('upgrade', (req, socket, head) => {
  socket.on('error', () => socket.destroy())
  if (req.url.split('?')[0] !== '/ws') return refuse(socket, '404 Not Found')
  const ip = req.headers['cf-connecting-ip'] || 'local'
  if (wss.clients.size >= MAX_PLAYERS) return refuse(socket, '503 Service Unavailable')
  if ((perIp.get(ip) || 0) >= MAX_PER_IP) return refuse(socket, '429 Too Many Requests')
  wss.handleUpgrade(req, socket, head, ws => onSocket(ws, ip))
})

function onSocket(ws, ip) {
  perIp.set(ip, (perIp.get(ip) || 0) + 1)
  ws.alive = true
  ws.ip = ip // memory only, never logged or sent
  ws.player = null
  ws.joinTimer = setTimeout(() => ws.terminate(), JOIN_TIMEOUT)
  let tokens = MSG_BURST
  let last = Date.now()

  ws.on('pong', () => { ws.alive = true })
  ws.on('error', () => ws.terminate())
  ws.on('message', (data, isBinary) => {
    if (ws.readyState !== WebSocket.OPEN) return
    const now = Date.now()
    tokens = Math.min(MSG_BURST, tokens + Math.max(0, now - last) * MSG_RATE / 1000) - 1
    last = now
    if (tokens < 0) return ws.close(1008, 'too many messages')
    if (isBinary) return
    let m
    try { m = JSON.parse(data.toString()) } catch { return }
    onMessage(ws, m)
  })
  ws.on('close', () => {
    clearTimeout(ws.joinTimer)
    const left = perIp.get(ip) - 1
    if (left > 0) perIp.set(ip, left)
    else perIp.delete(ip)
    const p = ws.player
    if (!p) return
    players.delete(p.id)
    broadcast({ t: 'left', id: p.id })
    feed(pick(LEAVES)(p.name))
  })
}

setInterval(() => {
  if (!players.size) return
  const p = []
  for (const pl of players.values()) if (pl.state) p.push(pl.state)
  broadcast({ t: 'snap', p })
}, 100)

setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.alive) { ws.terminate(); continue }
    ws.alive = false
    ws.ping()
  }
}, 20000)

server.listen(PORT, HOST, () => console.log(`SLOP CITY on http://${HOST}:${PORT}`))
