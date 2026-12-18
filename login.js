import { students, setUser, esc } from '../store.js'

// Регистрации пока нет: просто выбираем себя из базы
export function loginScreen(app) {
  app.innerHTML = `
    <h1>Привет! Кто ты?</h1>
    <p class="muted">Выбери свой профиль из базы школьников, чтобы найти напарника для учёбы.</p>
    <input type="search" id="search" placeholder="Имя или школа">
    <ul class="people" id="people"></ul>
  `

  const list = app.querySelector('#people')
  const search = app.querySelector('#search')

  function showList() {
    const q = search.value.trim().toLowerCase()
    const found = students.filter(s => (s.name + ' ' + s.school).toLowerCase().includes(q))

    list.innerHTML = found
      .map(s => `
        <li>
          <button data-id="${s.id}">
            ${esc(s.name)}, ${s.grade} класс
            <small>${esc(s.school)}</small>
          </button>
        </li>`)
      .join('')

    if (!found.length) list.innerHTML = '<p class="muted">Никого не нашли</p>'
  }

  search.addEventListener('input', showList)

  list.addEventListener('click', e => {
    const btn = e.target.closest('button')
    if (!btn) return
    setUser(btn.dataset.id)
    location.hash = '#/match'
  })

  showList()
}
