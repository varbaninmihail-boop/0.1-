// Звонок через WebRTC. Подключается как module, чтобы имена не путались с splash.js.
// Голос/видео идут напрямую между телефонами,
// а через наш сервер передаём только «рукопожатие» (offer и answer), опросом раз в 1.5 секунды.
// Вебсокетов на бесплатном PythonAnywhere нет, поэтому так.
const box = document.getElementById('call')
const csrf = box.querySelector('[name=csrfmiddlewaretoken]').value
const video = box.dataset.video === '1'
const statusText = document.getElementById('status')
const remote = document.getElementById('remote')
const local = document.getElementById('local')
let callId = box.dataset.call
let stream = null
let poller = null
let ended = false

// STUN подсказывает телефону его внешний адрес. Без своего TURN-сервера
// часть сетей (некоторые мобильные операторы, школьный wi-fi) соединиться не даст
const pc = new RTCPeerConnection({
  iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }]
})

function say(text) { statusText.textContent = text }

function post(url, data = {}) {
  const form = new FormData()
  form.append('csrfmiddlewaretoken', csrf)
  for (const k in data) form.append(k, data[k])
  return fetch(url, { method: 'POST', body: form }).then(r => r.json())
}

// ждём, пока телефон соберёт все свои адреса, и шлём их одним куском, а не по одному
function gathered() {
  return new Promise(done => {
    if (pc.iceGatheringState === 'complete') return done()
    pc.addEventListener('icegatheringstatechange', () => pc.iceGatheringState === 'complete' && done())
    setTimeout(done, 4000)  // на некоторых сетях сбор тянется долго, хватит и того, что есть
  })
}

// дорожки собираем в свой поток: у пустой видео-дорожки (для экрана) своего потока нет
const remoteStream = new MediaStream()
remote.srcObject = remoteStream
pc.ontrack = e => {
  remoteStream.addTrack(e.track)
  if (e.track.kind === 'video') {
    // картинка пошла (камера или чужой экран) - показываем видео на весь экран
    e.track.onunmute = () => box.classList.add('remote-video')
    e.track.onmute = () => box.classList.remove('remote-video')
  }
  remote.play().catch(() => say('Нажми на экран, чтобы слышать'))
}
box.addEventListener('click', () => remote.paused && remote.srcObject && remote.play())

let seconds = 0
let clock = null
pc.onconnectionstatechange = () => {
  if (pc.connectionState === 'connected') {
    box.classList.add('talking', video ? 'with-video' : 'voice')
    clock = setInterval(() => {
      seconds++
      say(Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0'))
    }, 1000)
  }
  if (pc.connectionState === 'failed') say('Не получилось соединиться напрямую. Попробуйте с другого интернета')
}

async function getMedia() {
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: video ? { facingMode: 'user' } : false })
  } catch (e) {
    say('Нет доступа к микрофону' + (video ? ' или камере' : ''))
    throw e
  }
  local.srcObject = stream
  stream.getTracks().forEach(t => pc.addTrack(t, stream))
  document.getElementById('mute').hidden = false
  if (video) document.getElementById('cam').hidden = false
  // на телефонах показ экрана браузер не умеет, кнопку показываем только где можно
  if (navigator.mediaDevices.getDisplayMedia) document.getElementById('screen').hidden = false
}

// видео-канал, через который пойдёт экран. В голосовом звонке он сначала пустой,
// зато потом экран можно включить без повторного «рукопожатия»
function videoSender() {
  return pc.getTransceivers().find(t => t.receiver.track.kind === 'video').sender
}

async function callFriend() {
  await getMedia()
  if (!video) pc.addTransceiver('video', { direction: 'sendrecv' })
  await pc.setLocalDescription(await pc.createOffer())
  await gathered()
  const r = await post(box.dataset.start, { offer: JSON.stringify(pc.localDescription), video: video ? '1' : '' })
  callId = r.id
  say('Звоним…')
  poll()
}

async function pickUp() {
  document.getElementById('pick').remove()
  say('Соединяем…')
  await getMedia()
  const s = await fetch(`/call/${callId}/state/`).then(r => r.json())
  if (s.status !== 'ring') return finish('Звонок уже закончился')
  await pc.setRemoteDescription(JSON.parse(s.offer))
  pc.getTransceivers().forEach(t => t.direction = 'sendrecv')  // чтобы мы тоже могли показать экран
  await pc.setLocalDescription(await pc.createAnswer())
  await gathered()
  await post(`/call/${callId}/answer/`, { answer: JSON.stringify(pc.localDescription) })
  poll()
}

function poll() {
  poller = setInterval(async () => {
    const s = await fetch(`/call/${callId}/state/`).then(r => r.json()).catch(() => null)
    if (!s) return
    if (s.status === 'talk' && s.answer && !pc.remoteDescription) {
      say('Соединяем…')
      await pc.setRemoteDescription(JSON.parse(s.answer))
    }
    if (s.status === 'end') finish(pc.connectionState === 'connected' ? 'Звонок завершён' : 'Не отвечает')
  }, 1500)
}

function finish(text) {
  if (ended) return
  ended = true
  screen?.stop()
  clearInterval(poller)
  clearInterval(clock)
  stream?.getTracks().forEach(t => t.stop())
  pc.close()
  say(text)
  setTimeout(() => location.href = box.dataset.back, 1500)
}

document.getElementById('hangup').onclick = () => {
  if (callId) post(`/call/${callId}/end/`)
  finish('Звонок завершён')
}

document.getElementById('mute').onclick = e => {
  const track = stream.getAudioTracks()[0]
  track.enabled = !track.enabled
  e.currentTarget.classList.toggle('off', !track.enabled)
}

if (video) document.getElementById('cam').onclick = e => {
  const track = stream.getVideoTracks()[0]
  track.enabled = !track.enabled
  e.currentTarget.classList.toggle('off', !track.enabled)
}

let screen = null
document.getElementById('screen').onclick = async e => {
  const btn = e.currentTarget
  const camera = video ? stream.getVideoTracks()[0] : null
  if (screen) {
    screen.stop()
    screen.onended()  // stop() сам onended не вызывает
    return
  }
  try {
    screen = (await navigator.mediaDevices.getDisplayMedia({ video: true })).getVideoTracks()[0]
  } catch (err) {
    return  // передумал или запретил
  }
  videoSender().replaceTrack(screen)
  btn.classList.add('on')
  // «Прекратить доступ» в браузере или повторное нажатие - возвращаем камеру
  screen.onended = () => {
    videoSender().replaceTrack(camera)
    btn.classList.remove('on')
    screen = null
  }
}

// закрыли вкладку или приложение - кладём трубку
window.addEventListener('pagehide', () => {
  if (!callId || ended) return
  const form = new FormData()
  form.append('csrfmiddlewaretoken', csrf)
  navigator.sendBeacon(`/call/${callId}/end/`, form)
})

if (callId) document.getElementById('pick').onclick = pickUp
else callFriend().catch(() => {})
