import './style.css'
import { getUser } from './store.js'
import { loginScreen } from './screens/login.js'
import { matchScreen } from './screens/match.js'
import { requestScreen } from './screens/request.js'
import { meetingsScreen } from './screens/meetings.js'
import { profileScreen } from './screens/profile.js'
import { roomScreen } from './screens/room.js'
import { reviewScreen } from './screens/review.js'

const app = document.getElementById('app')
const nav = document.getElementById('nav')
const meLink = document.getElementById('me')

// адрес вида #/room/12 -> экран room, параметр 12
const screens = {
  login: loginScreen,
  match: matchScreen,
  request: requestScreen,
  meetings: meetingsScreen,
  profile: profileScreen,
  room: roomScreen,
  review: reviewScreen,
}

function render() {
  let [page, param] = location.hash.replace('#/', '').split('/')
  const user = getUser()

  if (!user) page = 'login'
  if (!screens[page]) page = 'match'

  nav.classList.toggle('hidden', page === 'login')
  meLink.textContent = user ? user.name : ''
  nav.querySelectorAll('a').forEach(a => a.classList.toggle('active', a.dataset.page === page))

  window.scrollTo(0, 0)
  app.onclick = null // обработчик от прошлого экрана больше не нужен
  screens[page](app, param)
}

window.addEventListener('hashchange', render)
render()

// в режиме разработки service worker только мешает (кэширует старое)
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register('./sw.js')
}
