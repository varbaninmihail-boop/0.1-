// Полянка группы: грушарики сами по себе иногда обнимаются, машут и прыгают.
// Нажал на грушарика - он обнимает соседа (а если один, прыгает)
(() => {
  const field = document.getElementById('buddies')
  if (!field) return
  const pets = [...field.querySelectorAll('.buddy')]

  function fx(emoji, el) {
    const s = document.createElement('i')
    s.className = 'fx'
    s.textContent = emoji
    s.style.left = el.offsetLeft + el.offsetWidth / 2 + 'px'
    field.append(s)
    setTimeout(() => s.remove(), 1600)
  }

  function act(el, cls, ms = 1200) {
    el.classList.add(cls)
    setTimeout(() => el.classList.remove(cls), ms)
  }

  function hug(i) {
    const a = pets[i], b = pets[i + 1] || pets[i - 1]
    if (!b) return jump(a)
    const [left, right] = pets.indexOf(b) > i ? [a, b] : [b, a]
    act(left, 'hug-r')
    act(right, 'hug-l')
    fx(['💚', '💛', '💕', '🤗'][Math.floor(Math.random() * 4)], right.offsetLeft > left.offsetLeft ? right : left)
  }

  function jump(el) {
    act(el, 'jump', 700)
    fx('✨', el)
  }

  function wave(el) {
    act(el, 'wave-hi', 1200)
    fx('👋', el)
  }

  pets.forEach((el, i) => el.querySelector('.pet-3d').addEventListener('click', () => hug(i)))

  setInterval(() => {
    if (document.hidden) return
    const i = Math.floor(Math.random() * pets.length)
    const r = Math.random()
    if (r < 0.5 && pets.length > 1) hug(i)
    else if (r < 0.75) wave(pets[i])
    else jump(pets[i])
  }, 2500)
})()
