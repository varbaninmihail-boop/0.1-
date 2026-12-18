import { getUser, findStudent, getPoints, getPointsLog, getLevel, logout, resetAll, reviewsAbout, topTags, averageStars, esc } from '../store.js'

export function profileScreen(app) {
  const me = getUser()
  const points = getPoints(me.id)
  const level = getLevel(points)
  const log = getPointsLog(me.id).slice(-10).reverse()
  const reviews = reviewsAbout(me.id).reverse()

  const list = items => items.map(i => `<b>${esc(i.subject)}</b>: ${esc(i.topic)}`).join('<br>')

  app.innerHTML = `
    <h1>${esc(me.name)}</h1>
    <p class="muted">${me.grade} класс, ${esc(me.school)} · ★ ${me.rating}</p>

    <div class="card">
      <div class="card-head">
        <h3>Уровень ${level.number}: ${level.name}</h3>
        <span class="score">${points}</span>
      </div>
      <div class="progress"><div style="width: ${level.progress}%"></div></div>
      <p class="muted">До следующего уровня ${100 - level.progress} очков</p>
    </div>

    <div class="card">
      <h3>Могу помочь</h3>
      <p>${list(me.can_help)}</p>
      <h3>Нужна помощь</h3>
      <p>${list(me.need_help)}</p>
      <p class="muted">${esc(me.format)} · ${esc(me.available_days)}</p>
    </div>

    <h2>Отзывы обо мне</h2>
    <div class="card">
      ${
        reviews.length
          ? `<p><b>${averageStars(me.id)}★</b> · ${reviews.length} отз.</p>
             <div>${topTags(me.id, 5).map(t => `<span class="badge tag">${esc(t.tag)} ×${t.n}</span>`).join('')}</div>
             ${reviews
               .filter(r => r.text)
               .map(r => `<p>«${esc(r.text)}» <span class="muted">— ${esc(findStudent(r.author).name)}</span></p>`)
               .join('')}`
          : '<p class="muted">Отзывов пока нет. Они появятся после первых занятий.</p>'
      }
    </div>

    <h2>Откуда очки</h2>
    <div class="card">
      ${
        log.length
          ? log.map(p => `<p>+${p.amount} · ${esc(p.reason)}</p>`).join('')
          : '<p class="muted">Очки дают за заявки, встречи и отзывы. Начни с подбора!</p>'
      }
    </div>

    <div class="row">
      <button class="secondary" id="logout">Сменить профиль</button>
      <button class="danger" id="reset">Сбросить демо</button>
    </div>
  `

  app.querySelector('#logout').onclick = () => {
    logout()
    location.hash = '#/login'
  }

  app.querySelector('#reset').onclick = () => {
    if (!confirm('Удалить все заявки, встречи, отзывы и очки?')) return
    resetAll()
    location.hash = '#/login'
  }
}
