// Звонок в группе без медиасервера: каждый соединяется с каждым напрямую (mesh).
// Сервер раз в 1.5 секунды говорит, кто в звонке, и передаёт записки offer/answer.
// Чтобы двое не звонили друг другу одновременно, первым всегда звонит тот, у кого id меньше
const box = document.getElementById('gcall')
const csrf = box.querySelector('[name=csrfmiddlewaretoken]').value
const video = box.dataset.video === '1'
const tiles = document.getElementById('tiles')
const statusText = document.getElementById('status')
const ICE = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }]
const peers = {}  // id друга -> { pc, tile }
let me = null
let stream = null
let timer = null
let left = false

function post(url, data = {}) {
  const form = new FormData()
  form.append('csrfmiddlewaretoken', csrf)
  for (const k in data) form.append(k, data[k])
  return fetch(url, { method: 'POST', body: form }).then(r => r.json())
}

function gathered(pc) {
  return new Promise(done => {
    if (pc.iceGatheringState === 'complete') return done()
    pc.addEventListener('icegatheringstatechange', () => pc.iceGatheringState === 'complete' && done())
    setTimeout(done, 4000)
  })
}

function connect(id, name) {
  const pc = new RTCPeerConnection({ iceServers: ICE })
  stream.getTracks().forEach(t => pc.addTrack(t, stream))
  const tile = document.createElement('div')
  tile.className = 'tile novideo'  // пока не пришла картинка, показываем микрофон
  const v = document.createElement('video')
  v.autoplay = v.playsInline = true
  const label = document.createElement('span')
  label.textContent = name  // textContent - имя не может подсунуть HTML
  tile.append(v, label)
  tiles.append(tile)
  pc.ontrack = e => {
    if (e.track.kind === 'video') tile.classList.remove('novideo')
    v.srcObject = e.streams[0]
    v.play().catch(() => statusText.textContent = 'Нажми на экран, чтобы слышать')
  }
  pc.onconnectionstatechange = () => {
    tile.classList.toggle('bad', pc.connectionState === 'failed')
    if (pc.connectionState === 'failed') label.textContent = name + ' (нет связи)'
  }
  peers[id] = { pc, tile }
  return pc
}

function drop(id) {
  peers[id].pc.close()
  peers[id].tile.remove()
  delete peers[id]
}

async function call(id, name) {
  const pc = connect(id, name)
  await pc.setLocalDescription(await pc.createOffer())
  await gathered(pc)
  post(box.dataset.signal, { to: id, kind: 'offer', sdp: JSON.stringify(pc.localDescription) })
}

async function handle(s, names) {
  if (s.kind === 'offer') {
    if (peers[s.from]) drop(s.from)  // переподключился - начинаем заново
    const pc = connect(s.from, names[s.from] || 'Участник')
    await pc.setRemoteDescription(JSON.parse(s.sdp))
    await pc.setLocalDescription(await pc.createAnswer())
    await gathered(pc)
    post(box.dataset.signal, { to: s.from, kind: 'answer', sdp: JSON.stringify(pc.localDescription) })
  } else if (s.kind === 'answer' && peers[s.from]) {
    await peers[s.from].pc.setRemoteDescription(JSON.parse(s.sdp))
  }
}

let busy = false
async function poll() {
  if (busy) return  // прошлый опрос ещё возится с соединениями
  busy = true
  try {
    await pollOnce()
  } finally {
    busy = false
  }
}

async function pollOnce() {
  const r = await fetch(box.dataset.poll, { method: 'POST', headers: { 'X-CSRFToken': csrf } })
  const d = await r.json()
  if (d.error) {
    statusText.textContent = d.error
    clearInterval(timer)
    return
  }
  me = d.me
  const names = Object.fromEntries(d.peers.map(p => [p.id, p.name]))
  for (const s of d.signals) await handle(s, names)
  for (const p of d.peers) if (!peers[p.id] && me < p.id) call(p.id, p.name)
  for (const id in peers) if (!(id in names)) drop(id)  // вышел из звонка
  const n = d.peers.length
  statusText.textContent = n ? `В звонке: ${n + 1}` : 'Ждём остальных…'
}

async function start() {
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: video ? { facingMode: 'user' } : false })
  } catch (e) {
    statusText.textContent = 'Нет доступа к микрофону'
    return
  }
  document.getElementById('local').srcObject = stream
  await poll()
  timer = setInterval(() => poll().catch(() => {}), 1500)
}

function leave() {
  if (left) return
  left = true
  clearInterval(timer)
  Object.keys(peers).forEach(drop)
  stream?.getTracks().forEach(t => t.stop())
  const form = new FormData()
  form.append('csrfmiddlewaretoken', csrf)
  navigator.sendBeacon(box.dataset.leave, form)
}

document.getElementById('hangup').onclick = () => {
  leave()
  location.href = box.dataset.back
}
document.getElementById('mute').onclick = e => {
  const t = stream.getAudioTracks()[0]
  t.enabled = !t.enabled
  e.currentTarget.classList.toggle('off', !t.enabled)
}
if (video) document.getElementById('cam').onclick = e => {
  const t = stream.getVideoTracks()[0]
  t.enabled = !t.enabled
  e.currentTarget.classList.toggle('off', !t.enabled)
}
box.addEventListener('click', () => tiles.querySelectorAll('video').forEach(v => v.paused && v.srcObject && v.play()))
addEventListener('pagehide', leave)
document.getElementById('join').onclick = e => {
  e.currentTarget.remove()
  statusText.textContent = 'Подключаемся…'
  start()
}
