// Заставка «двойная планета»: две груши крутятся вокруг общей точки, разгоняются,
// сходятся и встают в лого, орбита дорисовывается, потом кусь со звуком.
// Всё считается от времени t в frame(t), поэтому одну и ту же анимацию можно и
// проиграть в браузере, и покадрово отрендерить в видео.
// Звук без нажатия браузер не даёт. Если он заблокирован, груши крутят ровный круг
// и висит кнопка «Нажми, чтобы начать», а по нажатию едут дальше уже со звуком.

const splash = document.getElementById('splash')
const tapBtn = document.getElementById('splash-tap')
const $ = id => document.getElementById(id)

// тайминги в секундах
const T_LOOP = 0.6            // груши появились, дальше один ровный круг (его крутим, пока ждём нажатия)
const LOOP = 0.625            // сколько длится этот круг
const T_GO = T_LOOP + LOOP    // отсюда разгон
const T_LOCK = T_GO + 0.9     // на пике скорости груши встают на места
const T_BITE = T_LOCK + 0.5
const T_OUT = T_BITE + 0.85   // заставка начинает исчезать
const T_END = T_OUT + 0.4

const W_LOOP = 2 * Math.PI / LOOP   // скорость на ровном круге, рад/с
const W_MAX = 2 * Math.PI * 5       // на пике 5 оборотов в секунду
const SETTLE = 0.45                 // за сколько пружиной встают на место
const K_END = 0.31                  // наклон орбиты как на лого (во сколько раз она сплюснута)
const DEPTH = 0.14                  // насколько ближняя груша больше дальней
const BITE = [[-31, -8, 15], [-38, 13, 12]]  // круги укуса на большой груше: x, y, радиус

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x))
const lerp = (a, b, k) => a + (b - a) * k
const prog = (t, a, b) => clamp((t - a) / (b - a))   // 0..1, пока t идёт от a до b
const smooth = k => k * k * (3 - 2 * k)
const outCubic = k => 1 - (1 - k) ** 3
const outBack = k => 1 + 2.7 * (k - 1) ** 3 + 1.7 * (k - 1) ** 2   // с перелётом

// где груши стоят на готовом лого: переводим координаты лого в радиус и угол на орбите
function polar(x, y) {
  const r = 14 * Math.PI / 180, dx = x - 100, dy = y - 112
  const ox = dx * Math.cos(r) - dy * Math.sin(r)
  const oy = (dx * Math.sin(r) + dy * Math.cos(r)) / K_END
  return { R: Math.hypot(ox, oy), a: Math.atan2(oy, ox) }
}
const BIG_END = polar(78, 108), SMALL_END = polar(124, 118)
// на лого груши стоят не ровно напротив друг друга, под конец доворачиваем большую на эту разницу
const BIG_SHIFT = Math.atan2(Math.sin(BIG_END.a - SMALL_END.a - Math.PI), Math.cos(BIG_END.a - SMALL_END.a - Math.PI))

// угол поворота пары. плавно разгоняемся, крутим ровный круг, разгоняемся до пика,
// а потом пружиной встаём на место с небольшим перелётом
function rawAngle(t) {
  const ramp = T_LOOP - 0.15, up = T_LOCK - T_GO
  if (t < 0.15) return 0
  if (t < T_LOOP) { const k = (t - 0.15) / ramp; return W_LOOP * ramp * (k ** 3 - k ** 4 / 2) }
  let a = W_LOOP * ramp / 2
  if (t < T_GO) return a + W_LOOP * (t - T_LOOP)
  a += 2 * Math.PI
  if (t < T_LOCK) { const k = (t - T_GO) / up; return a + W_LOOP * up * k + (W_MAX - W_LOOP) * up * k ** 3.2 / 3.2 }
  a += W_LOOP * up + (W_MAX - W_LOOP) * up / 3.2
  const k = Math.min(1, (t - T_LOCK) / SETTLE)
  const spring = k < 1 ? 1 - Math.exp(-6 * k) * Math.cos(8 * k) : 1
  return a + W_MAX * SETTLE / 6 * spring   // скорость на стыке совпадает, рывка нет
}
const PHASE = SMALL_END.a - rawAngle(T_END)   // чтобы в конце маленькая груша оказалась ровно на своём месте
const angle = t => rawAngle(t) + PHASE
const speed = t => (angle(t) - angle(t - 0.004)) / 0.004

// радиус орбиты: груши вылетают из точки, потом по спирали сходятся к своим местам на лого
function radius(t, end) {
  if (t < T_GO) return 66 * outCubic(prog(t, 0.15, T_LOOP))
  return lerp(66, end, smooth(prog(t, T_GO, T_LOCK + 0.2)))
}

const orbit = $('s-orbit'), ringPath = $('sring-path'), ringLen = ringPath.getTotalLength()
const pears = [
  { el: $('s-big'), end: BIG_END, size: 1, shift: BIG_SHIFT },
  { el: $('s-small'), end: SMALL_END, size: 0.8, shift: 0 },
]
for (const p of pears) {
  p.pear = p.el.querySelector('.s-pear')
  p.haze = p.el.querySelector('.s-haze')
  p.trail = p.el.querySelector('.s-trail')
  p.ghosts = p.el.querySelectorAll('.s-ghost')
}
const skinCuts = document.querySelectorAll('.sbite-skin'), fleshCuts = document.querySelectorAll('.sbite-flesh')
BITE.forEach(([x, y], i) => {
  for (const c of [skinCuts[i], fleshCuts[i]]) { c.setAttribute('cx', x); c.setAttribute('cy', y); c.setAttribute('r', 0) }
})

// капли сока из укуса. случайность своя с зерном, чтобы каждый раз летели одинаково
const drops = []
{
  const rnd = random(5), colors = ['#C9F05A', '#8FD94A', '#E4F8A0']
  for (let i = 0; i < 8; i++) {
    const a = Math.PI - 0.3 + rnd() * 1.4, v = 55 + rnd() * 85
    const el = document.createElementNS('http://www.w3.org/2000/svg', 'ellipse')
    el.setAttribute('fill', colors[i % 3])
    $('s-drops').appendChild(el)
    drops.push({ el, vx: Math.cos(a) * v, vy: -Math.abs(Math.sin(a)) * v * (rnd() < 0.7 ? 1 : -0.4), r: 1.3 + rnd() * 1.8 })
  }
}

// название по буквам, чтобы они выпрыгивали по очереди
const letters = []
{
  const name = $('splash-name'), text = name.textContent
  name.textContent = ''
  for (const ch of text) {
    const s = document.createElement('span')
    s.textContent = ch
    name.appendChild(s)
    letters.push(s)
  }
}

const set = (el, attrs) => { for (const k in attrs) el.setAttribute(k, attrs[k]) }
const f = x => x.toFixed(2)

// позиция груши на орбите. rot - наклон всей орбиты, его компенсируем, чтобы груша стояла ровно
function place(el, ang, R, k, rot, scale, bank = 0, sx = 1, sy = 1) {
  el.setAttribute('transform', `translate(${f(R * Math.cos(ang))} ${f(k * R * Math.sin(ang))}) rotate(${f(bank - rot)}) scale(${(scale * sx).toFixed(4)} ${(scale * sy).toFixed(4)})`)
}

// шлейф за грушей: дуга по орбите, к хвосту сужается в ноль
function trailPath(ang, R, k, len, width, ox, oy) {
  const top = [], bottom = []
  for (let i = 0; i <= 12; i++) {
    const a = ang - len + len * i / 12, w = width * (i / 12) ** 1.4
    const x = R * Math.cos(a) + ox, y = k * R * Math.sin(a) + oy
    const nx = -k * Math.cos(a), ny = -Math.sin(a), n = Math.hypot(nx, ny) || 1
    top.push(`${f(x + nx / n * w)} ${f(y + ny / n * w)}`)
    bottom.unshift(`${f(x - nx / n * w)} ${f(y - ny / n * w)}`)
  }
  return 'M' + top.concat(bottom).join(' ') + 'Z'
}

const halfEllipse = (rx, ry, back) => back
  ? `M${f(-rx)} 0A${f(rx)} ${f(ry)} 0 0 1 ${f(rx)} 0`
  : `M${f(rx)} 0A${f(rx)} ${f(ry)} 0 0 1 ${f(-rx)} 0`

let order = ''

function frame(t) {
  const w = speed(t), sp = clamp(Math.abs(w) / W_MAX)    // как быстро крутимся, 0..1
  const lock = smooth(prog(t, T_LOCK - 0.15, T_LOCK + 0.3)) // 0 - летают, 1 - встали в лого
  const cam = smooth(prog(t, T_GO, T_LOCK))                // камера: сначала смотрим сверху, потом как на лого
  const k = lerp(0.42, K_END, cam), rot = lerp(-4, -14, cam), r = rot * Math.PI / 180
  const a = angle(t)
  // пока летают, груши маленькие, как планеты. по спирали подлетают ближе и вырастают до размера лого
  const grow = outBack(prog(t, 0.12, 0.5)) * lerp(0.58, 1, smooth(prog(t, T_GO + 0.25, T_LOCK + 0.1)))
  orbit.setAttribute('transform', `translate(100 112) rotate(${f(rot)})`)

  const layers = []
  for (const p of pears) {
    const ang = a + (p.size === 1 ? Math.PI : 0) + p.shift * lock
    const R = radius(t, p.end.R)
    const base = p.size / (1 + DEPTH * Math.sin(p.end.a))   // к концу размер выйдет ровно как на лого
    const scale = base * (1 + DEPTH * Math.sin(ang)) * grow
    const bank = -12 * Math.sin(ang) * clamp(w / W_MAX * 1.5, -1, 1)   // наклон в сторону полёта
    let sx = 1, sy = 1
    if (p.size === 1 && t > T_BITE) {   // от укуса груша чуть сплющивается и пружинит
      const q = 0.05 * Math.exp(-10 * (t - T_BITE)) * Math.cos(22 * (t - T_BITE))
      sx = 1 + q; sy = 1 - q
    }
    place(p.pear, ang, R, k, rot, scale, bank, sx, sy)
    p.haze.setAttribute('opacity', f(0.3 * Math.max(0, -Math.sin(ang)) * (1 - lock)))   // дальняя груша бледнее

    // на скорости рисуем за грушей несколько полупрозрачных копий, получается смаз как на видео
    p.ghosts.forEach((g, j) => {
      const ga = ang - (j + 1) * w * 0.005
      place(g, ga, R, k, rot, base * (1 + DEPTH * Math.sin(ga)) * grow, bank)
      g.setAttribute('opacity', f(0.3 * clamp((sp - 0.3) / 0.7) * (1 - j / p.ghosts.length)))
    })
    const d = 14 * scale   // шлейф идёт от середины груши, а не от черенка
    p.trail.setAttribute('d', sp > 0.01 ? trailPath(ang, R, k, 1.3 * sp, 12 * sp * scale, d * Math.sin(r), d * Math.cos(r)) : '')
    p.trail.setAttribute('opacity', f(0.45 * sp))
    layers.push([Math.sin(ang), p.el])
  }

  // точка, вокруг которой крутятся, и круг от неё в начале
  const rr = 3 + 30 * outCubic(prog(t, 0.05, T_LOOP))
  set($('s-ripple'), { rx: f(rr), ry: f(rr * k), opacity: f(0.6 * (1 - prog(t, 0.05, T_LOOP))) })
  $('s-core').setAttribute('r', f(3 * outBack(prog(t, 0.02, 0.22)) * (1 - smooth(prog(t, T_LOCK - 0.12, T_LOCK + 0.05)))))
  layers.push([0.001, $('s-dot')])

  // тонкая линия орбиты, по которой летают
  const gr = (radius(t, BIG_END.R) + radius(t, SMALL_END.R)) / 2, guide = f(0.4 * smooth(prog(t, 0.2, T_LOOP)) * (1 - lock))
  set($('s-guide-back'), { d: halfEllipse(gr, gr * k, true), opacity: guide })
  set($('s-guide-front'), { d: halfEllipse(gr, gr * k, false), opacity: guide })
  layers.push([0, $('s-guide-front')])

  // орбита лого дорисовывается, впереди летит искра
  const ring = outCubic(prog(t, T_LOCK - 0.05, T_LOCK + 0.4))
  ringPath.setAttribute('stroke-dasharray', `${f(ring * 100)} 200`)
  const spark = ringPath.getPointAtLength(ring * ringLen)
  set($('s-spark'), {
    transform: `translate(${f(spark.x)} ${f(spark.y)})`,
    opacity: f(smooth(prog(t, T_LOCK - 0.05, T_LOCK + 0.02)) * (1 - smooth(prog(ring, 0.8, 1)))),
  })
  layers.push([spark.y / 26, $('s-spark')])

  // кто ближе, тот рисуется позже. переставляем, только если порядок поменялся
  layers.sort((x, y) => x[0] - y[0])
  const now = layers.map(l => l[1].id).join()
  if (now !== order) {
    order = now
    orbit.append(...layers.map(l => l[1]))
  }

  // волна и вспышка в момент, когда груши встали
  const kw = prog(t, T_LOCK, T_LOCK + 0.7), wr = 45 + 110 * outCubic(kw)
  set($('s-wave'), { rx: f(wr), ry: f(wr * K_END), 'stroke-width': f(2.5 * (1 - kw) + 0.2), opacity: f(kw > 0 ? 0.5 * (1 - kw) : 0) })
  const after = Math.max(0, t - T_LOCK)
  const flash = t > T_LOCK ? 0.5 * Math.exp(-5 * after) : 0
  const glow = 0.3 * smooth(prog(t, 0, T_LOOP)) + 0.4 * cam * (1 - smooth(prog(t, T_LOCK, T_LOCK + 0.8))) + flash
  $('s-glow').setAttribute('opacity', f(glow * (1 - prog(t, T_OUT, T_END))))

  // камера: в начале чуть ближе, на разгоне наезжает, в момент сцепки толчок назад
  let zoom = t < T_LOCK
    ? 1.1 - 0.1 * outCubic(prog(t, 0, T_LOOP)) + 0.05 * cam
    : 1 + 0.05 * Math.exp(-7 * after) * Math.cos(13 * after)
  zoom *= 1 + 0.08 * smooth(prog(t, T_OUT, T_END))
  const b = Math.max(0, t - T_BITE), shake = t > T_BITE ? Math.exp(-22 * b) : 0   // от укуса лёгкая тряска
  const dx = 1.5 * shake * Math.sin(95 * b), dy = shake * Math.sin(73 * b + 1)
  $('s-cam').setAttribute('transform', `translate(${f(100 + dx)} ${f(112 + dy)}) scale(${zoom.toFixed(4)}) translate(-100 -112)`)

  // кусь
  const kb = outCubic(prog(t, T_BITE, T_BITE + 0.07))
  BITE.forEach(([, , cr], i) => {
    skinCuts[i].setAttribute('r', f((cr + 2.2) * kb))
    fleshCuts[i].setAttribute('r', f(cr * kb))
  })
  for (const d of drops) {
    const tau = t - T_BITE, life = tau / 0.6
    if (tau < 0 || life > 1) { d.el.setAttribute('opacity', 0); continue }
    const vy = d.vy + 300 * tau, v = Math.hypot(d.vx, vy), stretch = 1 + v * 0.008, rad = d.r * (1 - 0.5 * life)
    set(d.el, {
      rx: f(rad * stretch), ry: f(rad / Math.sqrt(stretch)), opacity: f(1 - life * life),
      transform: `translate(${f(42 + d.vx * tau)} ${f(110 + d.vy * tau + 150 * tau * tau)}) rotate(${f(Math.atan2(vy, d.vx) * 180 / Math.PI)})`,
    })
  }

  // название выпрыгивает по буквам
  letters.forEach((s, i) => {
    const kl = prog(t, T_LOCK + 0.15 + i * 0.035, T_LOCK + 0.6 + i * 0.035)
    s.style.transform = `translateY(${f((1 - outBack(kl)) * 22)}px)`
    s.style.opacity = f(clamp(kl * 2))
  })

  splash.style.opacity = f(1 - smooth(prog(t, T_OUT, T_END)))
}

// ---- звук. всё синтезом прямо в браузере, никаких файлов ----

function random(seed) {   // свой генератор с зерном: звук и капли каждый раз одинаковые
  return () => (seed = seed * 16807 % 2147483647) / 2147483647
}

function noise(ctx, sec, seed) {
  const rnd = random(seed), buf = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * sec), ctx.sampleRate)
  const d = buf.getChannelData(0)
  for (let i = 0; i < d.length; i++) d[i] = rnd() * 2 - 1
  return buf
}

// at - время в аудио-контексте, которое соответствует T_GO (началу разгона)
function playSounds(ctx, at) {
  const out = ctx.createDynamicsCompressor()   // чтобы на телефоне не хрипело, если всё сложится в пик
  out.threshold.value = -12
  out.ratio.value = 6
  out.attack.value = 0.002
  out.release.value = 0.2
  out.connect(ctx.destination)

  // немного комнаты, без неё синтез звучит как из коробки
  const room = ctx.createConvolver(), wet = ctx.createGain()
  const ir = ctx.createBuffer(2, Math.floor(ctx.sampleRate * 0.4), ctx.sampleRate), rnd = random(77)
  for (let c = 0; c < 2; c++) {
    const d = ir.getChannelData(c)
    for (let i = 0; i < d.length; i++) d[i] = (rnd() * 2 - 1) * Math.exp(-i / ctx.sampleRate * 14)
  }
  room.buffer = ir
  wet.gain.value = 0.25
  room.connect(wet).connect(out)

  whoosh(ctx, at, out)
  lockHit(ctx, at + T_LOCK - T_GO, out)
  biteSound(ctx, at + T_BITE - T_GO, out, room)
}

// «вжух» разгона: громкость и высота идут за скоростью груш,
// и два раза за оборот погромче, когда каждая груша пролетает спереди
function whoosh(ctx, at, out) {
  const dur = T_LOCK + 0.3 - T_GO, n = Math.ceil(dur * 200)
  const freq = new Float32Array(n), gain = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const t = T_GO + i / 200, sp = clamp(Math.abs(speed(t)) / W_MAX)
    freq[i] = 300 + 2600 * sp ** 1.5
    gain[i] = 0.7 * Math.min(1, i / 30) * sp ** 1.3 * (0.4 + 0.6 * Math.sin(angle(t)) ** 2)
  }
  const src = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), g = ctx.createGain()
  src.buffer = noise(ctx, dur + 0.1, 11)
  bp.type = 'bandpass'
  bp.Q.value = 1.4
  bp.frequency.setValueCurveAtTime(freq, at, dur)
  g.gain.setValueCurveAtTime(gain, at, dur)
  src.connect(bp).connect(g).connect(out)
  src.start(at)
}

// груши встали: мягкий низкий «бум» и «шшух», пока дорисовывается орбита
function lockHit(ctx, at, out) {
  const osc = ctx.createOscillator(), g = ctx.createGain()
  osc.frequency.setValueAtTime(130, at)
  osc.frequency.exponentialRampToValueAtTime(45, at + 0.25)
  g.gain.setValueAtTime(0.0001, at)
  g.gain.exponentialRampToValueAtTime(0.3, at + 0.008)
  g.gain.exponentialRampToValueAtTime(0.001, at + 0.35)
  osc.connect(g).connect(out)
  osc.start(at)
  osc.stop(at + 0.4)

  const src = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), sg = ctx.createGain()
  src.buffer = noise(ctx, 0.6, 23)
  bp.type = 'bandpass'
  bp.Q.value = 0.9
  bp.frequency.setValueAtTime(3500, at)
  bp.frequency.exponentialRampToValueAtTime(700, at + 0.45)
  sg.gain.setValueAtTime(0.0001, at)
  sg.gain.exponentialRampToValueAtTime(0.22, at + 0.04)
  sg.gain.exponentialRampToValueAtTime(0.001, at + 0.5)
  src.connect(bp).connect(sg).connect(out)
  src.start(at)
}

// кусь: щелчок кожуры, хруст волокон, пузырьки сока, мокрое «хлюп» и немного челюсти
function biteSound(ctx, at, out, room) {
  const sr = ctx.sampleRate, buf = ctx.createBuffer(1, Math.ceil(sr * 0.6), sr), d = buf.getChannelData(0)
  const rnd = random(2024)
  const add = (t0, len, fn) => {
    const s = Math.floor(t0 * sr)
    for (let i = 0; i < len * sr && s + i < d.length; i++) d[s + i] += 0.7 * fn(i / sr)
  }
  // зубы прокусывают кожуру: короткий резкий щелчок
  add(0, 0.015, t => (rnd() * 2 - 1) * Math.exp(-t * 400))
  // хруст: волокна рвутся десятками мелких щелчков, сначала часто, потом реже.
  // вторая пачка попозже - это кусок отрывается
  for (let i = 0; i < 80; i++) {
    const tear = i >= 60
    const t0 = tear ? 0.15 + rnd() * 0.12 : 0.004 + Math.min(0.3, -Math.log(1 - rnd()) * 0.05)
    const amp = (0.2 + 0.8 * rnd()) * (tear ? 0.45 : Math.exp(-t0 * 6))
    const fr = 1500 + rnd() * 4500, decay = 600 + rnd() * 1400, ph = rnd() * 6.28
    add(t0, 0.008, t => amp * Math.exp(-t * decay) * (0.7 * Math.sin(6.283 * fr * t + ph) + 0.5 * (rnd() * 2 - 1)))
  }
  // сок: пузырьки, у каждого частота быстро ползёт вверх, так звучит капля
  for (let i = 0; i < 9; i++) {
    const t0 = 0.03 + rnd() * 0.3, len = 0.01 + rnd() * 0.025, f0 = 600 + rnd() * 1000
    const amp = (0.15 + 0.25 * rnd()) * Math.exp(-t0 * 3)
    let ph = 0
    add(t0, len, t => {
      ph += 6.283 * f0 * (1 + 2 * t / len) / sr
      const x = t / len
      return amp * Math.sin(ph) * Math.sin(Math.PI * x) * Math.exp(-3 * x)
    })
  }
  const crunch = ctx.createBufferSource(), hp = ctx.createBiquadFilter()
  crunch.buffer = buf
  hp.type = 'highpass'
  hp.frequency.value = 700
  crunch.connect(hp)
  hp.connect(out)
  hp.connect(room)
  crunch.start(at)

  // мокрое «хлюп»: шум через два узких фильтра, частоты съезжают вниз
  const juice = ctx.createBufferSource(), jg = ctx.createGain()
  juice.buffer = noise(ctx, 0.5, 99)
  jg.gain.setValueAtTime(0.0001, at)
  jg.gain.exponentialRampToValueAtTime(1, at + 0.03)
  jg.gain.exponentialRampToValueAtTime(0.001, at + 0.4)
  for (const [from, to] of [[1300, 380], [2300, 900]]) {
    const bp = ctx.createBiquadFilter()
    bp.type = 'bandpass'
    bp.Q.value = 6
    bp.frequency.setValueAtTime(from, at)
    bp.frequency.exponentialRampToValueAtTime(to, at + 0.35)
    juice.connect(bp).connect(jg)
  }
  jg.connect(out)
  jg.connect(room)
  juice.start(at + 0.01)

  // челюсть: короткий глухой толчок снизу
  const jaw = ctx.createOscillator(), jawG = ctx.createGain()
  jaw.frequency.setValueAtTime(150, at)
  jaw.frequency.exponentialRampToValueAtTime(70, at + 0.08)
  jawG.gain.setValueAtTime(0.0001, at)
  jawG.gain.exponentialRampToValueAtTime(0.35, at + 0.005)
  jawG.gain.exponentialRampToValueAtTime(0.001, at + 0.12)
  jaw.connect(jawG).connect(out)
  jaw.start(at)
  jaw.stop(at + 0.15)
}

// ---- запуск ----

function finish(ctx) {
  document.documentElement.classList.remove('splash-on')
  if (ctx) ctx.close()
}

function run() {
  frame(0)
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {   // без анимации: сразу готовое лого
    frame(T_OUT)
    sessionStorage.setItem('splash', '1')
    setTimeout(finish, 900)
    return
  }

  const ctx = new (window.AudioContext || window.webkitAudioContext)()
  let ready = ctx.state === 'running'   // звук уже разрешён, ждать нажатия не надо
  ctx.onstatechange = () => { if (ctx.state === 'running') ready = true }
  splash.addEventListener('click', () => {
    ctx.resume()   // звук можно включить только прямо в обработчике нажатия
    setTimeout(() => { ready = true }, 600)   // если resume завис, едем дальше хотя бы без звука
    tapBtn.hidden = true
  }, { once: true })

  let t = 0, last = performance.now(), started = false
  requestAnimationFrame(function tick(now) {
    t += Math.min(0.05, (now - last) / 1000)   // если вкладка подвисла, не прыгаем вперёд
    last = now
    if (!started && t > T_GO - 0.1) {
      if (ready) {
        started = true
        sessionStorage.setItem('splash', '1')
        if (ctx.state === 'running') playSounds(ctx, ctx.currentTime + Math.max(0, T_GO - t))
      } else {
        tapBtn.hidden = false
        if (t >= T_GO) t -= LOOP   // ждём нажатия и крутим тот же круг
      }
    }
    frame(t)
    if (t < T_END) requestAnimationFrame(tick)
    else finish(ctx)
  })
}

if (document.documentElement.classList.contains('splash-on')) run()
