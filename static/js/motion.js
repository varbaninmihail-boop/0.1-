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

  // после «Начать поиск» сразу прокручиваем к первой карточке
  if ('jump' in feed.dataset) feed.firstElementChild.scrollIntoView({ behavior: calm ? 'auto' : 'smooth' })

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

// на телефонах :active (вдавливание кнопки) срабатывает только если на странице есть обработчик касаний
document.addEventListener('touchstart', () => {}, { passive: true })
