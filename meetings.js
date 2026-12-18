import { getUser, findStudent, getMeetings, updateMeeting, addPoints, getReviews, esc } from '../store.js'

function nameOf(id, me) {
  return id === me.id ? 'ты' : esc(findStudent(id).name)
}

// "Айтал Н. объясняет тебе: Математика"
function lessonsText(meeting, me) {
  return meeting.lessons
    .map(l => `${nameOf(l.teacher, me)} → ${nameOf(l.student, me)}: <b>${esc(l.subject)}</b>`)
    .join('<br>')
}

function meetingCard(m, me, buttons) {
  const other = findStudent(m.from === me.id ? m.to : m.from)
  return `
    <div class="card">
      <div class="card-head">
        <h3>${esc(other.name)}</h3>
        ${m.exchange ? '<span class="badge exchange">⇄ обмен</span>' : ''}
      </div>
      <p>${lessonsText(m, me)}</p>
      <p class="muted">${esc(m.when)} · ${esc(m.place)}</p>
      ${buttons ? `<div class="row">${buttons}</div>` : ''}
    </div>`
}

function finishMeeting(m) {
  updateMeeting(m.id, { status: 'done' })
  for (const l of m.lessons) {
    addPoints(l.teacher, 30, `Объяснение: ${l.subject}`)
    addPoints(l.student, 10, `Занятие: ${l.subject}`)
  }
  if (m.exchange) {
    addPoints(m.from, 15, 'Бонус за обмен знаниями')
    addPoints(m.to, 15, 'Бонус за обмен знаниями')
  }
}

export function meetingsScreen(app) {
  const me = getUser()
  const mine = getMeetings().filter(m => m.from === me.id || m.to === me.id)

  const incoming = mine.filter(m => m.status === 'wait' && m.to === me.id)
  const outgoing = mine.filter(m => m.status === 'wait' && m.from === me.id)
  const planned = mine.filter(m => m.status === 'ok')
  const done = mine.filter(m => m.status === 'done')
  const reviewed = getReviews().filter(r => r.author === me.id).map(r => r.meetingId)

  let html = '<h1>Встречи</h1>'

  if (!mine.length) {
    html += '<p class="muted">Пока пусто. Найди напарника во вкладке «Подбор».</p>'
  }

  if (incoming.length) {
    html += '<h2>Тебя зовут</h2>'
    html += incoming
      .map(m => meetingCard(m, me, `
        <button data-action="accept" data-id="${m.id}">Принять</button>
        <button class="danger" data-action="decline" data-id="${m.id}">Отказаться</button>`))
      .join('')
  }

  if (outgoing.length) {
    html += '<h2>Ждут ответа</h2>'
    html += outgoing.map(m => meetingCard(m, me, '<span class="badge wait">ждём подтверждения</span>')).join('')
    html += '<p class="muted">Для демо: зайди под профилем напарника и подтверди заявку.</p>'
  }

  if (planned.length) {
    html += '<h2>Запланированы</h2>'
    html += planned
      .map(m => meetingCard(m, me, `
        ${m.format === 'онлайн' ? `<a class="btn" href="#/room/${m.id}">Открыть комнату</a>` : ''}
        <button class="secondary" data-action="done" data-id="${m.id}">Занятие прошло</button>`))
      .join('')
  }

  if (done.length) {
    html += '<h2>Прошедшие</h2>'
    html += done
      .map(m => meetingCard(m, me, reviewed.includes(m.id)
        ? '<span class="badge">отзыв оставлен</span>'
        : `<a class="btn" href="#/review/${m.id}">Оставить отзыв</a>`))
      .join('')
  }

  app.innerHTML = html

  app.onclick = e => {
    const btn = e.target.closest('button[data-action]')
    if (!btn) return
    const m = mine.find(x => x.id === Number(btn.dataset.id))

    if (btn.dataset.action === 'accept') {
      updateMeeting(m.id, { status: 'ok' })
      addPoints(m.from, 10, 'Встреча подтверждена')
      addPoints(m.to, 10, 'Встреча подтверждена')
    }
    if (btn.dataset.action === 'decline') {
      updateMeeting(m.id, { status: 'no' })
    }
    if (btn.dataset.action === 'done') {
      finishMeeting(m)
      location.hash = '#/review/' + m.id
      return
    }

    meetingsScreen(app)
  }
}
