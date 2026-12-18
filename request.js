import { getUser, findStudent, getMeetings, saveMeetings, addPoints, esc } from '../store.js'
import { scorePair, commonFormats } from '../match.js'

const PLACES = ['В школе (кабинет или библиотека)', 'Городская библиотека', 'Коворкинг / ИТ-парк']

// Экран заявки: что учим, когда и где
export function requestScreen(app, id) {
  const me = getUser()
  const other = findStudent(id)
  const pair = other && scorePair(me, other)

  if (!pair) {
    app.innerHTML = '<p>С этим человеком пара не складывается. <a href="#/match">Назад к подбору</a></p>'
    return
  }

  const topicOptions = other.can_help
    .filter(item => pair.useful.includes(item.subject))
    .map(item => `<option value="${esc(item.subject)}">${esc(item.subject)}: ${esc(item.topic)}</option>`)
    .join('')

  const formatOptions = commonFormats(me, other)
    .map((f, i) => `<label class="check"><input type="radio" name="format" value="${f}" ${i === 0 ? 'checked' : ''}> ${f}</label>`)
    .join('')

  app.innerHTML = `
    <a href="#/match">← назад</a>
    <h1>Заявка для ${esc(other.name)}</h1>

    <form id="form">
      <label>С чем нужна помощь</label>
      <select name="subject">${topicOptions}</select>

      ${
        pair.mutual.length
          ? `<label class="check">
               <input type="checkbox" name="exchange" checked>
               Обмен: я тоже помогу с предметом «${esc(pair.mutual[0])}» (сразу два занятия)
             </label>`
          : ''
      }

      <label>Формат</label>
      ${formatOptions}

      <div id="place-box">
        <label>Где встретимся</label>
        <select name="place">${PLACES.map(p => `<option>${p}</option>`).join('')}</select>
      </div>

      <div class="tip">
        Встречайтесь только в школе или в людных местах: библиотека, коворкинг.
        Не зовите домой и не давайте свой адрес. Скажите родителям, куда идёте.
      </div>

      <label>Когда</label>
      <input type="text" name="when" required placeholder="${esc(other.available_days)}">

      <div class="row">
        <button class="wide">Отправить заявку</button>
      </div>
    </form>
  `

  const form = app.querySelector('#form')
  const placeBox = app.querySelector('#place-box')

  // место нужно только для очной встречи
  function togglePlace() {
    placeBox.classList.toggle('hidden', form.format.value !== 'очно')
  }
  form.addEventListener('change', togglePlace)
  togglePlace()

  form.addEventListener('submit', e => {
    e.preventDefault()

    const lessons = [{ teacher: other.id, student: me.id, subject: form.subject.value }]
    const exchange = form.exchange?.checked
    if (exchange) {
      lessons.push({ teacher: me.id, student: other.id, subject: pair.mutual[0] })
    }

    const meetings = getMeetings()
    meetings.push({
      id: Date.now(),
      from: me.id,
      to: other.id,
      lessons,
      exchange: Boolean(exchange),
      format: form.format.value,
      place: form.format.value === 'очно' ? form.place.value : 'Онлайн-комната',
      when: form.when.value.trim(),
      status: 'wait',
    })
    saveMeetings(meetings)
    addPoints(me.id, 5, 'Заявка на занятие')

    location.hash = '#/meetings'
  })
}
