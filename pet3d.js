// 3D-грушарик на three.js.
// Большого (data-live) рисуем вживую, его можно крутить пальцем.
// Маленьких в магазине и в профиле рисуем один раз в картинку: десяток живых WebGL телефон не потянет.
// Если WebGL нет или three не загрузился, остаётся обычная SVG-груша, она лежит внутри блока.

let THREE

const boxes = [...document.querySelectorAll('.pet-3d')]
if (boxes.length) start()

async function start() {
  try {
    THREE = await import('./vendor/three.min.js')
  } catch (e) {
    return
  }
  if (!webglOk()) return

  for (const box of boxes.filter(b => 'live' in b.dataset)) live(box)

  const small = boxes.filter(b => !('live' in b.dataset))
  if (small.length) snapshots(small)
}

function webglOk() {
  try {
    const gl = document.createElement('canvas').getContext('webgl2')
    // проверочный контекст сразу отдаём: у телефона их мало, а лишний может выбить живого грушарика
    gl?.getExtension('WEBGL_lose_context')?.loseContext()
    return !!gl
  } catch (e) {
    return false
  }
}

// ---------- сцена ----------

function makeRenderer(options = {}) {
  // на слабом телефоне без сглаживания и в обычном разрешении, иначе всё подтормаживает
  const renderer = new THREE.WebGLRenderer({ antialias: !window.LITE, alpha: true, ...options })
  renderer.setPixelRatio(window.LITE ? 1 : Math.min(devicePixelRatio, 2))
  renderer.toneMapping = THREE.NeutralToneMapping
  const pmrem = new THREE.PMREMGenerator(renderer)
  renderer.petEnv = pmrem.fromScene(new THREE.RoomEnvironment(), 0.04).texture
  return renderer
}

function makeScene(renderer, cfg) {
  const scene = new THREE.Scene()
  scene.environment = renderer.petEnv
  scene.environmentIntensity = 0.8

  const sun = new THREE.DirectionalLight('#fff', 1.6)
  sun.position.set(2, 5, 4)
  scene.add(sun, new THREE.HemisphereLight('#fff', '#cfe8c8', 0.6))

  const pet = buildPet(cfg)
  scene.add(pet, groundShadow(cfg.b))

  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50)
  camera.position.set(0, cfg.H * 0.78, 7.8)
  const target = new THREE.Vector3(0, cfg.H * 0.52, 0)
  camera.lookAt(target)
  return { scene, camera, pet, target }
}

function live(box) {
  const cfg = { ...JSON.parse(box.dataset.pet), live: true }
  const renderer = makeRenderer()
  const { scene, camera, pet, target } = makeScene(renderer, cfg)

  box.replaceChildren(renderer.domElement)
  box.classList.add('ready')
  // телефон может отобрать WebGL (свернули приложение, мало памяти) - тогда рисуем заново, а не оставляем пустоту
  renderer.domElement.addEventListener('webglcontextlost', e => {
    e.preventDefault()
    renderer.setAnimationLoop(null)
    setTimeout(() => live(box), 300)
  }, { once: true })

  const controls = new THREE.OrbitControls(camera, renderer.domElement)
  controls.target.copy(target)
  controls.enableZoom = false
  controls.enablePan = false
  controls.enableDamping = true
  controls.minPolarAngle = Math.PI / 2 - 0.6
  controls.maxPolarAngle = Math.PI / 2 + 0.15

  function resize() {
    const w = box.clientWidth, h = box.clientHeight
    renderer.setSize(w, h)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
  }
  resize()
  new ResizeObserver(resize).observe(box)

  renderer.setAnimationLoop(ms => {
    const t = ms / 1000
    pet.userData.tick(t)
    controls.update()
    renderer.render(scene, camera)
  })
}

// Маленьких рисуем по очереди одним общим рендерером. Кто сейчас не виден (нулевой размер:
// в закрытой вкладке, ещё не свёрстан), того дорисуем, как только он появится, а не бросаем SVG
const queue = []
let shotRenderer = null
let drawing = false
const waitSize = new ResizeObserver(entries => {
  for (const e of entries) {
    if (e.contentRect.width && e.contentRect.height) {
      waitSize.unobserve(e.target)
      queue.push(e.target)
    }
  }
  drawQueue()
})

function snapshots(list) {
  for (const box of list) {
    if (box.clientWidth && box.clientHeight) queue.push(box)
    else waitSize.observe(box)
  }
  drawQueue()
}

async function drawQueue() {
  if (drawing) return
  drawing = true
  while (queue.length) {
    const box = queue.shift()
    try {
      snap(box)
    } catch (e) {
      // сломался рендерер (отобрали WebGL) - создадим новый и попробуем этого ещё раз
      shotRenderer = null
      if (!box.dataset.retried) {
        box.dataset.retried = '1'
        queue.push(box)
      }
    }
    await new Promise(requestAnimationFrame)  // по одной за кадр, чтобы страница не подвисала
  }
  drawing = false
}

function snap(box) {
  if (!shotRenderer || shotRenderer.getContext().isContextLost()) shotRenderer = makeRenderer({ preserveDrawingBuffer: true })
  const renderer = shotRenderer
  const w = box.clientWidth, h = box.clientHeight
  const cfg = JSON.parse(box.dataset.pet)
  const { scene, camera, pet } = makeScene(renderer, cfg)
  pet.userData.tick(0.35)  // поза как будто в прыжке, чтобы было живее
  renderer.setSize(w, h, false)
  camera.aspect = w / h
  camera.updateProjectionMatrix()
  renderer.render(scene, camera)

  const img = new Image()
  img.src = renderer.domElement.toDataURL('image/png')
  img.alt = ''
  box.replaceChildren(img)
  box.classList.add('ready')
  dispose(scene)
}

function dispose(scene) {
  scene.traverse(o => {
    if (o.geometry) o.geometry.dispose()
    if (o.material) {
      for (const key of ['map', 'alphaMap', 'bumpMap']) if (o.material[key]) o.material[key].dispose()
      o.material.dispose()
    }
  })
}

// ---------- форма груши ----------

function pearProfile(H, b, n, mod) {
  // контур справа снизу вверх: [радиус, доля высоты]
  let pts = [[0, 0], [b * 0.6, 0.015], [b * 0.93, 0.12], [b, 0.3], [b * 0.9, 0.46],
    [(b + n) / 2, 0.6], [n, 0.74], [n * 0.82, 0.87], [n * 0.45, 0.96], [0, 1]]
  if (mod === 'heart') pts = [[0, 0], [b * 0.25, 0.06], [b * 0.65, 0.28], [b, 0.58], [b * 0.97, 0.78], [b * 0.62, 0.95], [0, 1]]
  if (mod === 'diamond') pts = [[0, 0], [b * 0.35, 0.05], [b * 0.85, 0.3], [b, 0.45], [n * 1.2, 0.75], [n * 0.5, 0.95], [0, 1]]
  const curve = new THREE.SplineCurve(pts.map(([r, y]) => new THREE.Vector2(r, y * H)))
  const points = curve.getPoints(90)
  for (const p of points) p.x = Math.max(p.x, 0.001)  // сплайн может чуть уйти в минус у краёв
  points[0].set(0.001, 0)
  points[points.length - 1].set(0.001, H)
  return points
}

// во сколько раз радиус больше обычного в этом направлении: так из круглой груши получаются облачко, кристалл и т.д.
function shapeMod(mod, a, y, H) {
  const facets = k => {
    const seg = (Math.PI * 2) / k
    const f = ((((a + seg / 2) % seg) + seg) % seg) - seg / 2  // ровная грань смотрит вперёд, ребро не идёт по лицу
    return Math.cos(seg / 2) / Math.cos(f) * 1.04
  }
  if (mod === 'pill') return 1 / Math.hypot(Math.sin(a) / 1.3, Math.cos(a))
  if (mod === 'cloud') return 1 + 0.03 * Math.cos(5 * a) + 0.06 * Math.cos(5 * a) * Math.cos((y / H) * Math.PI * 3)
  if (mod === 'scallop') return 1 + 0.05 * Math.cos(14 * a)
  if (mod === 'crystal') return facets(6)
  if (mod === 'diamond') return facets(4)
  return 1
}

// у сердечка верх продавлен посередине, получаются две половинки
function heartDip(mod, x, y, H, b) {
  if (mod !== 'heart' || y < H * 0.6) return 0
  const k = Math.min((y - H * 0.6) / (H * 0.4), 1)
  return -0.3 * H * Math.exp(-((x / (b * 0.38)) ** 2)) * k * k
}

function pearGeometry(points, H, b, mod) {
  const geometry = new THREE.LatheGeometry(points, 96, Math.PI)  // шов сзади, а не по лицу
  if (!mod || mod === 'ears') return geometry

  const pos = geometry.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i)
    const k = shapeMod(mod, Math.atan2(x, z), y, H)
    pos.setXYZ(i, x * k, y + heartDip(mod, x * k, y, H, b), z * k)
  }
  geometry.computeVertexNormals()

  // на шве (там, где круг замыкается) точки дублируются, и без этого там видна полоска
  const sum = new Map()
  const nor = geometry.attributes.normal
  const key = i => `${pos.getX(i).toFixed(4)},${pos.getY(i).toFixed(4)},${pos.getZ(i).toFixed(4)}`
  for (let i = 0; i < pos.count; i++) {
    const v = sum.get(key(i)) || new THREE.Vector3()
    sum.set(key(i), v.add(new THREE.Vector3(nor.getX(i), nor.getY(i), nor.getZ(i))))
  }
  for (let i = 0; i < pos.count; i++) {
    const v = sum.get(key(i)).clone().normalize()
    nor.setXYZ(i, v.x, v.y, v.z)
  }
  return geometry
}

function radiusAt(points, y) {
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], c = points[i]
    if (y <= c.y) return a.x + (c.x - a.x) * ((y - a.y) / (c.y - a.y || 1))
  }
  return 0.001
}

// ---------- материалы ----------

const FUR = {
  plush: { len: 0.06, layers: 20, repeat: [5, 2.5] },
  fluffy: { len: 0.14, layers: 28, repeat: [3, 1.5] },
}

function bodyMaterial(kind, color) {
  if (kind === 'ceramic') return new THREE.MeshPhysicalMaterial({ color, roughness: 0.35, clearcoat: 0.7, clearcoatRoughness: 0.2 })
  if (kind === 'gloss') return new THREE.MeshPhysicalMaterial({ color, roughness: 0.1, clearcoat: 1, clearcoatRoughness: 0.03 })
  if (kind === 'dots') return new THREE.MeshPhysicalMaterial({ color, map: specklesTexture(), roughness: 0.6, clearcoat: 0.25 })
  const light = new THREE.Color(color).lerp(new THREE.Color('#fff'), 0.35)
  if (kind === 'clay') return new THREE.MeshPhysicalMaterial({ color, roughness: 0.95, bumpMap: smoothNoise(), bumpScale: 4 })
  if (kind === 'knit') {
    const ribs = knitTexture()
    ribs.repeat.set(30, 1)
    return new THREE.MeshPhysicalMaterial({ color, roughness: 0.95, sheen: 1, sheenColor: light, bumpMap: ribs, bumpScale: 3 })
  }
  if (kind === 'velvet') return new THREE.MeshPhysicalMaterial({ color: new THREE.Color(color).multiplyScalar(0.75), roughness: 1, sheen: 1, sheenColor: light, sheenRoughness: 0.3 })
  // мармелад: полупрозрачный и блестящий. transmission не берём, на прозрачном фоне он выходит тёмным
  if (kind === 'jelly') return new THREE.MeshPhysicalMaterial({ color, roughness: 0.15, clearcoat: 1, sheen: 1, sheenColor: '#fff', transparent: true, opacity: 0.85, emissive: color, emissiveIntensity: 0.3 })
  if (kind === 'pearl') return new THREE.MeshPhysicalMaterial({ color: light, roughness: 0.25, clearcoat: 1, iridescence: 1, iridescenceIOR: 1.6, iridescenceThicknessRange: [200, 700] })
  if (kind === 'chrome') return new THREE.MeshStandardMaterial({ color: light, metalness: 1, roughness: 0.07 })
  // матовый: как мягкий силикон
  return new THREE.MeshPhysicalMaterial({ color, roughness: 0.8, sheen: 0.5, sheenColor: '#ffffff', sheenRoughness: 0.6 })
}

// Мех как у плюшевой игрушки: одну и ту же форму рисуем слоями, каждый чуть дальше от поверхности,
// и в каждом следующем слое остаётся меньше «ворсинок» (через шум и alphaTest)
function fur(geometry, color, kind) {
  const { len, repeat } = FUR[kind]
  const layers = window.LITE ? Math.ceil(FUR[kind].layers / 3) : FUR[kind].layers  // меньше слоёв меха
  const noise = noiseTexture(repeat)
  const group = new THREE.Group()
  for (let i = 0; i <= layers; i++) {
    const t = i / layers
    const material = new THREE.MeshStandardMaterial({
      color: new THREE.Color(color).multiplyScalar(0.5 + 0.5 * t),  // у корней темнее
      roughness: 1,
      alphaMap: i ? noise : null,
      alphaTest: i ? 0.08 + t * 0.85 : 0,
    })
    material.onBeforeCompile = shader => {
      shader.uniforms.furOffset = { value: t * len }
      shader.vertexShader = 'uniform float furOffset;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\ntransformed += normal * furOffset;\ntransformed.y -= furOffset * furOffset * 1.5;',
      )
    }
    group.add(new THREE.Mesh(geometry, material))
  }
  return group
}

function canvasTexture(w, h, draw) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  draw(canvas.getContext('2d'), w, h)
  const texture = new THREE.CanvasTexture(canvas)
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  return texture
}

function noiseTexture(repeat) {
  const texture = canvasTexture(128, 128, (ctx, w, h) => {
    const img = ctx.createImageData(w, h)
    for (let i = 0; i < img.data.length; i += 4) {
      const v = Math.random() * 255
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v
      img.data[i + 3] = 255
    }
    ctx.putImageData(img, 0, 0)
  })
  texture.repeat.set(...repeat)
  // без сглаживания: иначе ворсинки усредняются в серую кашу и мех пропадает
  texture.magFilter = texture.minFilter = THREE.NearestFilter
  texture.generateMipmaps = false
  return texture
}

function smoothNoise() {
  // мягкие бугорки как от пальцев на пластилине
  const texture = canvasTexture(256, 128, (ctx, w, h) => {
    ctx.fillStyle = '#808080'
    ctx.fillRect(0, 0, w, h)
    for (let i = 0; i < 160; i++) {
      const x = Math.random() * w, y = Math.random() * h, r = 4 + Math.random() * 10
      const g = ctx.createRadialGradient(x, y, 0, x, y, r)
      const v = Math.random() < 0.5 ? 0 : 255
      g.addColorStop(0, `rgba(${v},${v},${v},.35)`)
      g.addColorStop(1, `rgba(${v},${v},${v},0)`)
      ctx.fillStyle = g
      ctx.fillRect(x - r, y - r, r * 2, r * 2)
    }
  })
  texture.repeat.set(3, 2)
  return texture
}

function specklesTexture() {
  const texture = canvasTexture(512, 256, (ctx, w, h) => {
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = 'rgba(90, 70, 30, .45)'
    for (let i = 0; i < 260; i++) {
      ctx.beginPath()
      ctx.ellipse(Math.random() * w, Math.random() * h, 1 + Math.random() * 2.5, 1 + Math.random() * 1.5, 0, 0, Math.PI * 2)
      ctx.fill()
    }
  })
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

function knitTexture() {
  // вертикальные рубчики для шапки и шарфа, идёт в bumpMap
  const texture = canvasTexture(64, 8, (ctx, w) => {
    const g = ctx.createLinearGradient(0, 0, w, 0)
    for (let i = 0; i <= 4; i++) g.addColorStop(i / 4, i % 2 ? '#000' : '#fff')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, w, 8)
  })
  texture.repeat.set(10, 1)
  return texture
}

function groundShadow(b) {
  const texture = canvasTexture(128, 128, (ctx, w) => {
    const g = ctx.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2)
    g.addColorStop(0, 'rgba(0,0,0,.35)')
    g.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, w, w)
  })
  const mesh = new THREE.Mesh(
    new THREE.CircleGeometry(b * 1.5, 48),
    new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false }),
  )
  mesh.rotation.x = -Math.PI / 2
  mesh.position.y = 0.003
  return mesh
}

const mat = {
  black: () => new THREE.MeshPhysicalMaterial({ color: '#151515', roughness: 0.15, clearcoat: 1 }),
  fabric: color => new THREE.MeshPhysicalMaterial({ color, roughness: 0.85, sheen: 1, sheenColor: '#ffffff', sheenRoughness: 0.5 }),
  knit: color => new THREE.MeshPhysicalMaterial({ color, roughness: 0.9, sheen: 1, sheenColor: '#ffffff', bumpMap: knitTexture(), bumpScale: 2 }),
  gold: () => new THREE.MeshStandardMaterial({ color: '#FFC83D', metalness: 1, roughness: 0.25 }),
  shiny: color => new THREE.MeshPhysicalMaterial({ color, roughness: 0.25, clearcoat: 1 }),
  mouth: () => new THREE.MeshPhysicalMaterial({ color: '#3a1018', roughness: 0.3, clearcoat: 1 }),
}

function makeEye(kind) {
  const g = new THREE.Group()
  const line = pts => new THREE.Mesh(new THREE.TubeGeometry(
    new THREE.CatmullRomCurve3(pts.map(([x, y]) => new THREE.Vector3(x, y, 0))), 12, 0.022, 8), mat.black())

  if (kind === 'dot' || kind === 'big' || kind === 'half') {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.1, 24, 16), mat.black())
    eye.scale.set(1, 1.25, 0.55)
    const glint = new THREE.Mesh(new THREE.SphereGeometry(0.028, 12, 8), new THREE.MeshBasicMaterial({ color: '#fff' }))
    glint.position.set(0.03, 0.05, 0.05)
    eye.add(glint)
    g.add(eye)
    if (kind === 'big') {
      eye.scale.multiplyScalar(1.3)
      const glint2 = glint.clone()
      glint2.position.set(-0.03, -0.04, 0.05)
      glint2.scale.setScalar(0.6)
      eye.add(glint2)
    }
    if (kind === 'half') {
      // прикрытые веки: глаз пониже и сплюснут, сверху ровная линия
      eye.scale.y = 0.75
      eye.position.y = -0.02
      g.add(line([[-0.11, 0.045], [0, 0.05], [0.11, 0.045]]))
    }
  }
  if (kind === 'arc') g.add(line([[-0.09, -0.03], [0, 0.05], [0.09, -0.03]]))
  if (kind === 'closed') g.add(line([[-0.09, 0.02], [0, -0.04], [0.09, 0.02]]))
  if (kind === 'heart') g.add(new THREE.Mesh(heartGeometry(0.13, 0.03), mat.shiny('#E5484D')))
  if (kind === 'x') {
    for (const r of [1, -1]) {
      const bar = new THREE.Mesh(new THREE.CapsuleGeometry(0.022, 0.16, 4, 8), mat.black())
      bar.rotation.z = r * Math.PI / 4
      g.add(bar)
    }
  }
  return g
}

function heartGeometry(size, depth) {
  const p = (x, y) => [x * size, y * size]
  const shape = new THREE.Shape()
  shape.moveTo(...p(0, -1))
  shape.bezierCurveTo(...p(-0.2, -0.7), ...p(-1, -0.4), ...p(-1, 0.2))
  shape.bezierCurveTo(...p(-1, 0.75), ...p(-0.4, 1), ...p(0, 0.55))
  shape.bezierCurveTo(...p(0.4, 1), ...p(1, 0.75), ...p(1, 0.2))
  shape.bezierCurveTo(...p(1, -0.4), ...p(0.2, -0.7), ...p(0, -1))
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth, bevelEnabled: true, bevelThickness: depth / 2, bevelSize: size * 0.12, bevelSegments: 3, curveSegments: 16,
  })
  geometry.center()
  return geometry
}

// ---------- сам грушарик ----------

function buildPet(cfg) {
  const { H, b, n, mood, mod } = cfg
  const dead = mood === 'dead'
  const color = dead ? '#9AA09C' : cfg.color
  const points = pearProfile(H, b, n, mod)
  const skin = FUR[cfg.material] ? FUR[cfg.material].len * 0.9 : 0  // насколько мех торчит над кожей

  // время берём с телефона: утром зевает, ночью спит. Только у живого большого, в превью не надо
  const hour = new Date().getHours()
  const sleeping = cfg.live && !dead && (hour >= 23 || hour < 6)
  const morning = cfg.live && !dead && mood !== 'sad' && hour >= 6 && hour < 10
  const emo = mood === 'sad' || dead ? mood : sleeping ? 'sleep' : cfg.emotion || 'calm'

  const root = new THREE.Group()
  const body = new THREE.Group()  // всё, что прыгает вместе с телом
  root.add(body)

  const skinMesh = geometry => FUR[cfg.material] ? fur(geometry, color, cfg.material) : new THREE.Mesh(geometry, bodyMaterial(cfg.material, color))
  body.add(skinMesh(pearGeometry(points, H, b, mod)))

  // точка на поверхности: высота y, угол a (0 = смотрит на нас), out = насколько над кожей
  const at = (y, a, out = 0) => {
    const r = radiusAt(points, y) * shapeMod(mod, a, y, H) + skin + out
    const x = r * Math.sin(a)
    return new THREE.Vector3(x, y + heartDip(mod, x, y, H, b), r * Math.cos(a))
  }
  const normal = (y, a) => {
    const e = 0.01
    const along = at(y + e, a).sub(at(y - e, a))
    const around = at(y, a + e).sub(at(y, a - e))
    return around.cross(along).normalize()
  }
  // поставить вещь на поверхность лицом наружу
  const stick = (obj, y, a, out = 0) => {
    obj.position.copy(at(y, a, out))
    obj.lookAt(obj.position.clone().add(normal(y, a)))
    body.add(obj)
    return obj
  }
  // самый широкий радиус на этой высоте, для колец (повязка, шапки)
  const widest = y => Math.max(...Array.from({ length: 24 }, (_, i) => radiusAt(points, y) * shapeMod(mod, (i / 24) * Math.PI * 2, y, H))) + skin

  const eyeY = H * 0.45
  const eyeA = 0.33
  const mouthY = eyeY - 0.27
  const top = widest(H * 0.86)
  const ticks = []

  if (mod === 'ears') {
    for (const side of [-1, 1]) {
      const ear = skinMesh(new THREE.SphereGeometry(0.5, 32, 16))
      ear.scale.set(0.5, 0.72, 0.26)
      ear.position.copy(at(H * 0.8, side * 0.7, -0.08))
      ear.position.y += 0.28
      ear.rotation.z = -side * 0.5
      const inside = new THREE.Mesh(new THREE.SphereGeometry(0.5, 24, 12), mat.fabric('#FFB3C1'))
      inside.scale.set(0.6, 0.65, 0.3)
      inside.position.z = 0.32
      ear.add(inside)
      body.add(ear)
    }
  }

  // --- глаза ---
  const eyes = []
  const eyeKinds = {
    calm: ['dot', 'dot'], sly: ['arc', 'arc'], wink: ['arc', 'dot'], wow: ['big', 'big'], love: ['heart', 'heart'],
    cool: ['half', 'half'], sassy: ['half', 'dot'], sad: ['dot', 'dot'], dead: ['x', 'x'], sleep: ['closed', 'closed'],
  }[emo] || ['dot', 'dot']
  eyeKinds.forEach((kind, i) => {
    const eye = makeEye(kind)
    stick(eye, eyeY, i ? eyeA : -eyeA, kind === 'heart' ? 0.03 : 0.01)
    eyes.push(eye)
  })

  // --- рот ---
  const curveMouth = (width, lift, shift = 0) => {
    const pts = []
    for (let i = 0; i <= 12; i++) {
      const s = i / 6 - 1  // от -1 до 1
      pts.push(at(mouthY + lift(s), shift + s * width, 0.005))
    }
    return new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.026, 8), mat.black())
  }
  const big = s => -0.1 * (1 - s * s)
  const mouths = {
    calm: () => mood === 'happy' ? curveMouth(0.2, big) : curveMouth(0.12, s => -0.04 * (1 - s * s)),
    sly: () => curveMouth(0.22, s => -0.12 * (1 - s * s)),
    wink: () => curveMouth(0.2, big),
    love: () => curveMouth(0.2, big),
    cool: () => curveMouth(0.1, s => -0.01 * (1 - s * s) + 0.015 * s, 0.03),
    sassy: () => curveMouth(0.14, s => -0.05 * (1 - s * s) + 0.045 * s, 0.05),
    sad: () => curveMouth(0.14, s => 0.06 * (1 - s * s) - 0.05),
    dead: () => curveMouth(0.17, s => 0.025 * Math.sin(s * Math.PI * 2)),
    sleep: () => curveMouth(0.06, s => -0.02 * (1 - s * s)),
  }
  let mouth
  if (emo === 'wow') {
    mouth = new THREE.Mesh(new THREE.SphereGeometry(0.075, 24, 16), mat.mouth())
    mouth.scale.set(1, 1.25, 0.35)
    stick(mouth, mouthY - 0.02, 0, 0)
  } else {
    mouth = mouths[emo]()
    body.add(mouth)
  }

  if (mood === 'happy' && ['calm', 'sly', 'wink', 'love'].includes(emo)) {
    for (const a of [-0.6, 0.6]) {
      const blush = new THREE.Mesh(new THREE.CircleGeometry(0.11, 24),
        new THREE.MeshBasicMaterial({ color: '#FF8FA3', transparent: true, opacity: 0.55, depthWrite: false }))
      stick(blush, eyeY - 0.15, a, 0.012)
    }
  }

  // брови: у грустного обе домиком, у дерзкого одна поднята
  const brow = (a, tilt) => {
    const g = new THREE.Group()
    const line = new THREE.Mesh(new THREE.CapsuleGeometry(0.018, 0.13, 4, 8), mat.black())
    line.rotation.z = Math.PI / 2 + tilt
    g.add(line)
    stick(g, eyeY + 0.2, a, 0.01)
  }
  if (emo === 'sad') for (const a of [-eyeA, eyeA]) brow(a, Math.sign(a) * 0.35)
  if (emo === 'sassy') {
    brow(eyeA, -0.35)
    brow(-eyeA, 0.05)
    const sticker = new THREE.Mesh(heartGeometry(0.07, 0.02), mat.shiny('#E5484D'))
    stick(sticker, eyeY - 0.17, -0.62, 0.01)
  }

  if (emo === 'sad') {
    const tear = new THREE.Mesh(new THREE.SphereGeometry(0.045, 16, 12),
      new THREE.MeshPhysicalMaterial({ color: '#6EC6FF', roughness: 0.05, clearcoat: 1, transparent: true }))
    tear.scale.set(1, 1.5, 1)
    body.add(tear)
    ticks.push(t => {
      const p = (t % 2.4) / 2.4
      tear.position.copy(at(eyeY - 0.1 - p * 0.45, -eyeA - 0.07, 0.03))
      tear.material.opacity = 1 - p
    })
  }

  // утром раз в 7 секунд сладко зевает: рот буквой О, глаза щурятся
  if (morning) {
    const yawn = new THREE.Mesh(new THREE.SphereGeometry(0.09, 24, 16), mat.mouth())
    stick(yawn, mouthY - 0.03, 0, 0)
    ticks.push(t => {
      const p = (t % 7) / 7
      const k = p < 0.3 ? Math.sin((p / 0.3) * Math.PI) : 0
      yawn.scale.set(k * 1.2 + 0.001, k * 1.6 + 0.001, 0.35)
      mouth.visible = k < 0.2
      for (const eye of eyes) eye.scale.y = 1 - 0.75 * k
    })
  }

  // ночью спит, над головой летят «z»
  if (sleeping) {
    const texture = canvasTexture(64, 64, ctx => {
      ctx.font = 'bold 52px sans-serif'
      ctx.fillStyle = '#0B5D33'
      ctx.textAlign = 'center'
      ctx.fillText('z', 32, 48)
    })
    for (let i = 0; i < 3; i++) {
      const z = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true }))
      root.add(z)
      ticks.push(t => {
        const p = ((t / 3) + i / 3) % 1
        z.position.set(0.45 + p * 0.5, H + 0.1 + p * 0.7, 0.2)
        z.scale.setScalar(0.15 + p * 0.2)
        z.material.opacity = Math.sin(p * Math.PI)
      })
    }
  }

  // --- голова: хвостик, листик, шапки ---
  const hat = cfg.hat
  const peak = at(H - 0.001, 0).y - 0.05  // у сердечка макушка продавлена, хвостик ставим туда
  if (!hat || hat === 'leaf') {
    const stem = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, peak - 0.05, 0), new THREE.Vector3(0.02, peak + 0.14 + skin, 0), new THREE.Vector3(0.1, peak + 0.28 + skin, 0),
    ])
    body.add(new THREE.Mesh(new THREE.TubeGeometry(stem, 12, 0.035, 8), new THREE.MeshStandardMaterial({ color: '#7A5230', roughness: 0.7 })))
  }
  if (hat === 'leaf') {
    const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.5, 32, 16), mat.shiny('#5CC46C'))
    leaf.scale.set(0.5, 0.06, 0.24)
    leaf.position.set(0.32, peak + 0.24 + skin, 0.05)
    leaf.rotation.set(0.5, -0.4, 0.35)
    body.add(leaf)
  }
  if (hat === 'cap') {
    const r = Math.max(top * 1.2, 0.42)
    const dome = new THREE.Mesh(new THREE.SphereGeometry(r, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2), mat.fabric('#2D6CDF'))
    dome.scale.y = 0.8
    dome.position.y = H * 0.85
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.95, r * 0.95, 0.04, 40, 1, false, -Math.PI / 2, Math.PI), mat.fabric('#2D6CDF'))
    brim.scale.z = 1.6
    brim.position.set(0, H * 0.85 + 0.01, 0)
    brim.rotation.set(0.3, 0.35, 0)
    const button = new THREE.Mesh(new THREE.SphereGeometry(0.05, 16, 12), mat.fabric('#1F4FA8'))
    button.position.y = H * 0.85 + r * 0.8
    body.add(dome, brim, button)
  }
  if (hat === 'crown') {
    const r = top * 1.02 + 0.03
    const y = H * 0.86 + 0.06
    const band = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.06, r, 0.2, 48, 1, true), mat.gold())
    band.material.side = THREE.DoubleSide
    band.position.y = y
    body.add(band)
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.2, 16), mat.gold())
      spike.position.set(Math.sin(a) * r * 1.05, y + 0.19, Math.cos(a) * r * 1.05)
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 8), mat.gold())
      ball.position.set(spike.position.x, y + 0.3, spike.position.z)
      body.add(spike, ball)
    }
    const gem = new THREE.Mesh(new THREE.SphereGeometry(0.055, 16, 12), mat.shiny('#E5484D'))
    gem.position.set(0, y, r * 1.04)
    body.add(gem)
  }
  if (hat === 'beanie') {
    const r = top * 1.12 + 0.04
    const dome = new THREE.Mesh(new THREE.SphereGeometry(r, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2), mat.knit('#E5484D'))
    dome.scale.y = 1.05
    dome.position.y = H * 0.8
    const rim = new THREE.Mesh(new THREE.TorusGeometry(r, 0.075, 16, 48), mat.knit('#F7C6C8'))
    rim.rotation.x = Math.PI / 2
    rim.position.y = H * 0.8
    const pompom = fur(new THREE.SphereGeometry(0.13, 32, 16), '#ffffff', 'plush')
    pompom.position.y = H * 0.8 + r * 1.05 + 0.08
    body.add(dome, rim, pompom)
  }

  // --- очки ---
  if (cfg.face === 'glasses' || cfg.face === 'shades' || cfg.face === 'hearts') {
    const dark = cfg.face === 'shades'
    for (const a of [-eyeA, eyeA]) {
      const lens = new THREE.Group()
      if (cfg.face === 'hearts') {
        lens.add(new THREE.Mesh(heartGeometry(0.19, 0.03), new THREE.MeshPhysicalMaterial({ color: '#7A1430', roughness: 0.35, clearcoat: 0.5, clearcoatRoughness: 0.3 })))
      } else if (dark) {
        const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.04, 32), new THREE.MeshPhysicalMaterial({ color: '#111', roughness: 0.05, clearcoat: 1 }))
        glass.rotation.x = Math.PI / 2
        glass.scale.set(1.15, 1, 0.8)
        lens.add(glass)
      } else {
        lens.add(new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.022, 12, 40), mat.black()))
        lens.add(new THREE.Mesh(new THREE.CircleGeometry(0.16, 32),
          new THREE.MeshPhysicalMaterial({ color: '#fff', transparent: true, opacity: 0.18, roughness: 0, depthWrite: false })))
      }
      stick(lens, eyeY, a, 0.07)
    }
    const bridge = new THREE.CatmullRomCurve3([at(eyeY, -eyeA * 0.45, 0.08), at(eyeY + 0.03, 0, 0.09), at(eyeY, eyeA * 0.45, 0.08)])
    body.add(new THREE.Mesh(new THREE.TubeGeometry(bridge, 8, 0.02, 6), mat.black()))
  }

  // --- на шее ---
  if (cfg.neck === 'bow') {
    const bow = new THREE.Group()
    for (const side of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.26, 24), mat.fabric('#E5484D'))
      wing.rotation.z = side * Math.PI / 2
      wing.position.x = side * 0.13
      wing.scale.z = 0.5
      bow.add(wing)
    }
    bow.add(new THREE.Mesh(new THREE.SphereGeometry(0.065, 16, 12), mat.fabric('#B8343A')))
    stick(bow, mouthY - 0.2, 0, 0.05)
  }
  if (cfg.neck === 'band') {
    // спортивная повязка на лбу, концы завязаны сбоку
    const y = H * 0.64
    // кольцо идёт ровно по поверхности, так оно садится и на круглую, и на кристалл
    const around = Array.from({ length: 48 }, (_, i) => at(y, (i / 48) * Math.PI * 2, 0.02 - skin * 0.4))
    body.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(around, true), 96, 0.065, 12, true), mat.knit('#E5484D')))
    for (const tilt of [0.5, 1.1]) {
      const end = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.22, 6, 12), mat.knit('#C83A3F'))
      end.scale.z = 0.5
      stick(end, y - 0.12, 1.35, 0.05)
      end.rotateZ(tilt)
    }
  }
  if (cfg.neck === 'medal') {
    for (const side of [-1, 1]) {
      const ribbon = new THREE.CatmullRomCurve3([at(mouthY - 0.02, side * 0.42, 0.01), at(mouthY - 0.22, side * 0.16, 0.02), at(mouthY - 0.33, 0, 0.03)])
      body.add(new THREE.Mesh(new THREE.TubeGeometry(ribbon, 12, 0.03, 6), mat.fabric('#2D6CDF')))
    }
    const coin = new THREE.Group()
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.04, 40), mat.gold())
    disc.rotation.x = Math.PI / 2
    const star = new THREE.Mesh(new THREE.ShapeGeometry(starShape(0.08, 0.035)), new THREE.MeshStandardMaterial({ color: '#fff' }))
    star.position.z = 0.022
    coin.add(disc, star)
    stick(coin, mouthY - 0.42, 0, 0.05)
  }

  // нимб у засохшего
  if (dead) {
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.035, 16, 48),
      new THREE.MeshStandardMaterial({ color: '#FFC83D', emissive: '#FFB400', emissiveIntensity: 0.6, metalness: 0.5, roughness: 0.3 }))
    halo.rotation.x = Math.PI / 2
    root.add(halo)
    ticks.push(t => { halo.position.y = H + 0.55 + Math.sin(t * 2) * 0.05 })
  }

  // как двигается от настроения
  ticks.push(t => {
    body.rotation.y = Math.sin(t * 0.5) * 0.2
    if (sleeping) {
      body.scale.y = 1 + Math.sin(t * 1.3) * 0.015  // дышит во сне
    } else if (mood === 'happy') {
      const jump = Math.abs(Math.sin(t * 2.4))
      body.position.y = jump * 0.14
      body.scale.set(1 + (1 - jump) * 0.03, 1 - (1 - jump) * 0.05, 1 + (1 - jump) * 0.03)
    } else if (mood === 'ok') {
      body.rotation.z = Math.sin(t * 1.5) * 0.04
    } else if (mood === 'sad') {
      body.rotation.x = 0.12
      body.scale.y = 0.95 + Math.sin(t * 1.2) * 0.01
    }
  })
  root.userData.tick = t => ticks.forEach(f => f(t))
  return root
}

function starShape(outer, inner) {
  const shape = new THREE.Shape()
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? inner : outer
    const a = (i / 10) * Math.PI * 2
    const x = Math.sin(a) * r, y = Math.cos(a) * r
    i ? shape.lineTo(x, y) : shape.moveTo(x, y)
  }
  return shape
}
