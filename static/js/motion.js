// Лента «найти пару»: листаешь вверх как в тиктоке, свайпаешь вбок как в тиндере. Без библиотек.

const calm = matchMedia('(prefers-reduced-motion: reduce)').matches || window.LITE

// --- лента поиска пары ---
const feed = document.getElementById('feed')
if (feed) {
  const SKIP = 'skipped'
  const skipped = new Set(JSON.parse(sessionStorage.getItem(SKIP) || '[]'))
  const unskip = document.getElementById('unskip')

  // тех, кого уже пропустил в этот раз, не показываем снова
  for (const card of feed.querySelectorAll('.swipe-card')) {
    if (skipped.has(card.dataset.id)) card.remove()
    else swipeable(card)
  }
  if (unskip) {
    unskip.hidden = !skipped.size
    unskip.addEventListener('click', () => { sessionStorage.removeItem(SKIP); location.reload() })
  }

  // вернулся в ленту с другой вкладки - открываем ту карточку, на которой остановился.
  // запоминаем вместе с фильтрами: после нового поиска начинаем сначала
  const AT = 'feedAt'
  const at = JSON.parse(sessionStorage.getItem(AT) || '{}')
  const was = at.q === feed.dataset.filters && feed.querySelector(`.swipe-card[data-id="${at.id}"]`)
  if (was) was.scrollIntoView()
  addEventListener('scroll', () => {
    const card = [...feed.querySelectorAll('.swipe-card')].find(c => c.getBoundingClientRect().bottom > innerHeight / 2)
    if (card) sessionStorage.setItem(AT, JSON.stringify({ q: feed.dataset.filters, id: card.dataset.id }))
  }, { passive: true })

  // подсказка про жесты, один раз
  const hint = document.getElementById('hint')
  if (hint && !localStorage.getItem('hint')) {
    hint.hidden = false
    hint.querySelector('button').addEventListener('click', () => {
      localStorage.setItem('hint', '1')
      hint.hidden = true
    })
  }

  function swipeable(card) {
    let x0 = null, dx = 0, drag = false

    card.addEventListener('pointerdown', e => {
      if (e.target.closest('a, button')) return
      x0 = e.clientX
      dx = 0
    })
    card.addEventListener('pointermove', e => {
      if (x0 === null) return
      dx = e.clientX - x0
      // вертикально листает сам браузер (touch-action: pan-y), мы ловим только движение вбок
      if (!drag && Math.abs(dx) > 12) {
        drag = true
        card.setPointerCapture(e.pointerId)
        card.classList.add('drag')
      }
      if (drag) tilt(card, dx)
    })
    const end = () => {
      if (x0 === null) return
      x0 = null
      card.classList.remove('drag')
      if (!drag) return
      drag = false
      const limit = Math.min(120, card.offsetWidth / 4)
      if (dx > limit) yes(card)
      else if (dx < -limit) no(card)
      else tilt(card, 0)
    }
    card.addEventListener('pointerup', end)
    card.addEventListener('pointercancel', end)

    card.querySelector('[data-act=yes]').addEventListener('click', () => yes(card))
    card.querySelector('[data-act=no]').addEventListener('click', () => no(card))
  }

  function tilt(card, dx) {
    card.style.transform = dx ? `translateX(${dx}px) rotate(${dx / 18}deg)` : ''
    // штампы «ЗАЯВКА» / «ПРОПУСК» проявляются по мере свайпа
    card.style.setProperty('--yes', Math.max(0, Math.min(1, dx / 120)))
    card.style.setProperty('--no', Math.max(0, Math.min(1, -dx / 120)))
  }

  function fly(card, dir) {
    card.classList.add('fly')
    tilt(card, dir * innerWidth * 1.2)
    navigator.vibrate?.(15)
  }

  function yes(card) {
    fly(card, 1)
    location.href = card.dataset.go  // уходим сразу, карточка улетает, пока грузится страница
  }

  function no(card) {
    fly(card, -1)
    skipped.add(card.dataset.id)
    sessionStorage.setItem(SKIP, JSON.stringify([...skipped]))
    const next = card.nextElementSibling
    setTimeout(() => {
      card.remove()
      next?.scrollIntoView({ behavior: 'auto' })
      if (unskip) unskip.hidden = false
    }, calm ? 0 : 200)
  }
}

// --- из ленты назад к фильтрам: на самом верху ленты тянешь вниз посильнее ---
if (feed && feed.dataset.filters) {
  const hint = document.getElementById('pull-hint')
  let startY = null
  let pulled = 0
  addEventListener('touchstart', e => {
    startY = scrollY <= feed.offsetTop + 10 ? e.touches[0].clientY : null  // считаем только на первой карточке
  }, { passive: true })
  addEventListener('touchmove', e => {
    if (startY === null) return
    pulled = Math.max(0, e.touches[0].clientY - startY)
    hint.style.setProperty('--pull', Math.min(pulled, 140) + 'px')
    hint.style.opacity = Math.min(1, pulled / 60)
    hint.classList.toggle('ready', pulled > 110)
  }, { passive: true })
  addEventListener('touchend', () => {
    if (pulled > 110) location.href = feed.dataset.filters
    pulled = 0
    startY = null
    hint.style.setProperty('--pull', '0px')
    hint.style.opacity = 0
    hint.classList.remove('ready')
  })
}

// --- свайп по экрану влево/вправо: соседняя вкладка нижнего меню ---
// Палец влево - вкладка левее, вправо - правее (так попросили). Если захочется наоборот, поставить -1.
const SWIPE_DIR = 1
const nav = document.querySelector('.bottom-nav')
if (nav) {
  const tabs = [...nav.querySelectorAll('a')]
  const now = tabs.findIndex(a => a.classList.contains('active'))
  const page = document.querySelector('.page')
  let sx = null, sy = 0, dx = 0, side = false

  addEventListener('touchstart', e => {
    const t = e.touches[0]
    // карточки в ленте свайпаются сами, 3D-грушарика крутят пальцем, в полях двигают курсор
    const busy = e.touches.length > 1 || e.target.closest('.swipe-card, canvas, input, textarea, select, video, .switch, .swipe-hint')
    sx = busy || now < 0 ? null : t.clientX
    sy = t.clientY
    dx = 0
    side = false
  }, { passive: true })

  addEventListener('touchmove', e => {
    if (sx === null) return
    const t = e.touches[0]
    dx = t.clientX - sx
    const dy = t.clientY - sy
    if (!side) {
      if (Math.abs(dy) > 12) { sx = null; return }  // листает вверх-вниз, не мешаем
      if (Math.abs(dx) > 12) side = true
    }
    // крайняя вкладка: дальше ехать некуда, двигаем совсем чуть-чуть
    const can = tabs[now + Math.sign(dx) * SWIPE_DIR]
    if (side) page.style.translate = (can ? dx / 3 : dx / 10) + 'px 0'
  }, { passive: true })

  addEventListener('touchcancel', () => { sx = null; page.style.translate = '' })
  addEventListener('pageshow', () => { page.style.translate = '' })  // вернулись кнопкой «назад»

  addEventListener('touchend', () => {
    if (sx === null || !side) return
    sx = null
    const go = tabs[now + Math.sign(dx) * SWIPE_DIR]
    if (go && Math.abs(dx) > Math.min(90, innerWidth / 4)) {
      navigator.vibrate?.(10)
      location.href = go.href
      return
    }
    page.classList.add('back')
    page.style.translate = ''
    setTimeout(() => page.classList.remove('back'), 200)
  })
}

// на телефонах :active (вдавливание кнопки) срабатывает только если на странице есть обработчик касаний
document.addEventListener('touchstart', () => {}, { passive: true })
