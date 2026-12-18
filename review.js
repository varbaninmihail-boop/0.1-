import { getUser, findStudent, findMeeting, getReviews, addReview, addPoints, REVIEW_TAGS, esc } from '../store.js'

export function reviewScreen(app, id) {
  const me = getUser()
  const meeting = findMeeting(id)

  if (!meeting || meeting.status !== 'done' || (meeting.from !== me.id && meeting.to !== me.id)) {
    app.innerHTML = '<p>Отзыв можно оставить только после занятия. <a href="#/meetings">К встречам</a></p>'
    return
  }

  const other = findStudent(meeting.from === me.id ? meeting.to : meeting.from)
  const already = getReviews().some(r => r.meetingId === meeting.id && r.author === me.id)
  if (already) {
    app.innerHTML = '<p>Ты уже оставил(а) отзыв, спасибо! <a href="#/meetings">К встречам</a></p>'
    return
  }

  let stars = 0
  const chosenTags = new Set()

  app.innerHTML = `
    <a href="#/meetings">← к встречам</a>
    <h1>Как прошло занятие?</h1>
    <p class="muted">Отзыв про ${esc(other.name)}. Его увидят другие ученики.</p>

    <label>Оценка</label>
    <div class="stars" id="stars">
      ${[1, 2, 3, 4, 5].map(n => `<button type="button" data-n="${n}">★</button>`).join('')}
    </div>

    <label>Что понравилось</label>
    <div id="tags">
      ${REVIEW_TAGS.map(t => `<button type="button" class="tag-btn" data-tag="${t}">${t}</button>`).join('')}
    </div>

    <label>Пару слов (необязательно)</label>
    <textarea id="text" placeholder="Например: разобрали теорию вероятностей, стало понятнее"></textarea>

    <div class="row">
      <button id="send" class="wide" disabled>Отправить отзыв</button>
    </div>
  `

  const starButtons = app.querySelectorAll('#stars button')
  const sendBtn = app.querySelector('#send')

  starButtons.forEach(btn => {
    btn.onclick = () => {
      stars = Number(btn.dataset.n)
      starButtons.forEach(b => b.classList.toggle('on', Number(b.dataset.n) <= stars))
      sendBtn.disabled = false
    }
  })

  app.querySelectorAll('.tag-btn').forEach(btn => {
    btn.onclick = () => {
      const tag = btn.dataset.tag
      if (chosenTags.has(tag)) chosenTags.delete(tag)
      else chosenTags.add(tag)
      btn.classList.toggle('on', chosenTags.has(tag))
    }
  })

  sendBtn.onclick = () => {
    addReview({
      meetingId: meeting.id,
      author: me.id,
      about: other.id,
      stars,
      tags: [...chosenTags],
      text: app.querySelector('#text').value.trim(),
    })
    addPoints(me.id, 5, 'Отзыв после занятия')
    location.hash = '#/meetings'
  }
}
