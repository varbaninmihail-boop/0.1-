import { students, getUser, getMeetings, topTags, averageStars, esc } from '../store.js'
import { findMatches } from '../match.js'

// темы, с которыми кандидат может помочь именно мне
function helpTopics(student, subjects) {
  return student.can_help
    .filter(item => subjects.includes(item.subject))
    .map(item => `<b>${esc(item.subject)}</b>: ${esc(item.topic)}`)
    .join('<br>')
}

// частые теги из отзывов: «Понятно объясняет ×3»
function tagsLine(id) {
  const tags = topTags(id)
  if (!tags.length) return ''
  return `<div>
    <span class="muted">По отзывам (${averageStars(id)}★):</span>
    ${tags.map(t => `<span class="badge tag">${esc(t.tag)} ×${t.n}</span>`).join('')}
  </div>`
}

export function matchScreen(app) {
  const me = getUser()
  const matches = findMatches(me, students)
  const meetings = getMeetings()

  // с кем уже есть активная заявка или встреча
  const busyWith = meetings
    .filter(m => m.status === 'wait' || m.status === 'ok')
    .map(m => (m.from === me.id ? m.to : m.from))

  const needs = me.need_help.map(n => esc(n.subject)).join(', ')

  app.innerHTML = `
    <h1>Подбор</h1>
    <p class="muted">Тебе нужна помощь: ${needs}. Нашли ${matches.length} чел.</p>
    <div id="list"></div>
  `

  app.querySelector('#list').innerHTML = matches
    .map(({ student, score, useful, mutual }) => `
      <div class="card">
        <div class="card-head">
          <div>
            <h3>${esc(student.name)}</h3>
            <span class="muted">${student.grade} класс, ${esc(student.school)}</span>
          </div>
          <span class="score">${score}</span>
        </div>
        <p>${helpTopics(student, useful)}</p>
        <div>
          ${mutual.length ? `<span class="badge exchange">⇄ обмен: ${esc(mutual.join(', '))}</span>` : ''}
          <span class="badge">★ ${student.rating}</span>
          <span class="badge">${esc(student.format)}</span>
        </div>
        ${tagsLine(student.id)}
        <p class="muted">${esc(student.available_days)}</p>
        ${
          busyWith.includes(student.id)
            ? '<a class="btn secondary wide" href="#/meetings">Уже есть заявка</a>'
            : `<a class="btn wide" href="#/request/${student.id}">Позвать заниматься</a>`
        }
      </div>`)
    .join('')

  if (!matches.length) {
    app.querySelector('#list').innerHTML = '<p class="muted">Пока никого не нашли. Загляни позже!</p>'
  }
}
