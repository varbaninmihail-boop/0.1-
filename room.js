import { getUser, findStudent, findMeeting, getRoom, saveRoom, esc } from '../store.js'

let tick = null

function formatTime(seconds) {
  const m = String(Math.floor(seconds / 60)).padStart(2, '0')
  const s = String(seconds % 60).padStart(2, '0')
  return `${m}:${s}`
}

// Онлайн-комната для занятия.
// Пока всё лежит в localStorage, так что видно только на этом устройстве.
export function roomScreen(app, id) {
  const me = getUser()
  const meeting = findMeeting(id)

  if (!meeting || (meeting.from !== me.id && meeting.to !== me.id)) {
    app.innerHTML = '<p>Комната не найдена. <a href="#/meetings">К встречам</a></p>'
    return
  }

  const people = [findStudent(meeting.from), findStudent(meeting.to)]
  const room = getRoom(meeting.id)
  const subjects = meeting.lessons.map(l => esc(l.subject)).join(' и ')

  app.innerHTML = `
    <a href="#/meetings">← к встречам</a>
    <h1>Комната</h1>
    <p class="muted">${people.map(p => esc(p.name)).join(' и ')} · ${subjects}</p>

    <div class="card timer">
      <div class="time" id="time"></div>
      <div class="row">
        <button class="secondary" data-min="15">15 мин</button>
        <button class="secondary" data-min="25">25 мин</button>
        <button class="secondary" data-min="45">45 мин</button>
      </div>
      <div class="row">
        <button id="start" class="wide"></button>
      </div>
    </div>

    <h2>Общие заметки</h2>
    <textarea id="notes" placeholder="Формулы, ссылки, что разобрали...">${esc(room.notes)}</textarea>
    <p class="muted" id="saved">&nbsp;</p>

    <h2>Задачи друг другу</h2>
    <div id="tasks"></div>
    <form id="task-form" class="card">
      <input type="text" name="text" placeholder="Например: решить №5 из варианта" required>
      <div class="row">
        <select name="forWho">
          ${people.map(p => `<option value="${p.id}">для: ${p.id === me.id ? 'меня' : esc(p.name)}</option>`).join('')}
        </select>
        <button>Добавить</button>
      </div>
    </form>
  `

  // --- таймер ---
  const timeEl = app.querySelector('#time')
  const startBtn = app.querySelector('#start')

  function secondsLeft() {
    if (!room.timerEnd) return room.timerLeft
    return Math.max(0, Math.round((room.timerEnd - Date.now()) / 1000))
  }

  function drawTimer() {
    const left = secondsLeft()
    timeEl.textContent = formatTime(left)
    startBtn.textContent = room.timerEnd ? 'Пауза' : 'Старт'

    if (room.timerEnd && left === 0) {
      room.timerEnd = null
      room.timerLeft = 0
      saveRoom(meeting.id, room)
      startBtn.textContent = 'Старт'
      navigator.vibrate?.(500)
      alert('Время вышло! Сделайте перерыв 🙂')
    }
  }

  startBtn.onclick = () => {
    if (room.timerEnd) {
      room.timerLeft = secondsLeft()
      room.timerEnd = null
    } else if (room.timerLeft > 0) {
      room.timerEnd = Date.now() + room.timerLeft * 1000
    }
    saveRoom(meeting.id, room)
    drawTimer()
  }

  app.querySelectorAll('[data-min]').forEach(btn => {
    btn.onclick = () => {
      room.timerLeft = Number(btn.dataset.min) * 60
      room.timerEnd = null
      saveRoom(meeting.id, room)
      drawTimer()
    }
  })

  clearInterval(tick)
  tick = setInterval(() => {
    // ушли с экрана комнаты — выключаем
    if (!document.body.contains(timeEl)) return clearInterval(tick)
    drawTimer()
  }, 1000)
  drawTimer()

  // --- заметки ---
  const savedEl = app.querySelector('#saved')
  app.querySelector('#notes').addEventListener('input', e => {
    room.notes = e.target.value
    saveRoom(meeting.id, room)
    savedEl.textContent = 'Сохранено'
  })

  // --- задачи ---
  const tasksEl = app.querySelector('#tasks')

  function drawTasks() {
    tasksEl.innerHTML = room.tasks
      .map((t, i) => `
        <label class="check card">
          <input type="checkbox" data-i="${i}" ${t.done ? 'checked' : ''}>
          <span>${t.done ? `<s>${esc(t.text)}</s>` : esc(t.text)}
            <br><small class="muted">для: ${t.forWho === me.id ? 'меня' : esc(findStudent(t.forWho).name)}</small>
          </span>
        </label>`)
      .join('')
  }

  tasksEl.addEventListener('change', e => {
    const task = room.tasks[e.target.dataset.i]
    task.done = e.target.checked
    saveRoom(meeting.id, room)
    drawTasks()
  })

  const form = app.querySelector('#task-form')
  form.addEventListener('submit', e => {
    e.preventDefault()
    room.tasks.push({ text: form.text.value.trim(), forWho: Number(form.forWho.value), done: false })
    saveRoom(meeting.id, room)
    form.text.value = ''
    drawTasks()
  })

  drawTasks()
}
