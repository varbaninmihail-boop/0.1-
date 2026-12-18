// Чат без перезагрузки (личка и группы): отправляем через fetch,
// новые сообщения спрашиваем у сервера раз в 2 секунды
const box = document.getElementById('messages')
const form = document.getElementById('send')
const group = 'group' in box.dataset  // в группе подписываем, кто написал
let last = Number([...box.querySelectorAll('[data-id]')].pop()?.dataset.id || 0)

function add(m) {
  if (m.id <= last) return  // уже показали (своё могло прийти и из ответа, и из опроса)
  last = m.id
  document.getElementById('empty')?.remove()
  const div = document.createElement('div')
  div.className = 'msg' + (m.mine ? ' mine' : '')
  if (group && !m.mine) {
    const who = document.createElement('b')
    who.textContent = m.author
    div.append(who)
  }
  div.append(m.text)  // как текст, а не HTML - чтобы никто не вставил скрипт
  const small = document.createElement('small')
  small.textContent = m.time
  div.append(small)
  box.append(div)
  window.scrollTo(0, document.body.scrollHeight)
}

form.addEventListener('submit', e => {
  e.preventDefault()
  const data = new FormData(form)
  form.text.value = ''
  fetch('', { method: 'POST', body: data }).then(r => r.json()).then(add).catch(() => alert('Не отправилось, проверь интернет'))
})

setInterval(() => {
  fetch('?after=' + last).then(r => r.json()).then(d => d.messages.forEach(add)).catch(() => {})
}, 2000)
window.scrollTo(0, document.body.scrollHeight)
