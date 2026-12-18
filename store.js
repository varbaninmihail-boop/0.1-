// Всё хранение в localStorage. Сервера пока нет, поэтому демо работает на одном устройстве.
import students from './data/students_base.json'

export { students }

export function findStudent(id) {
  return students.find(s => s.id === Number(id))
}

function load(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback
  } catch {
    return fallback
  }
}

function save(key, value) {
  localStorage.setItem(key, JSON.stringify(value))
}

// --- кто сейчас вошёл ---

export function getUser() {
  return findStudent(load('p2p_user', 0)) || null
}

export function setUser(id) {
  save('p2p_user', Number(id))
}

export function logout() {
  localStorage.removeItem('p2p_user')
}

// --- встречи ---

export function getMeetings() {
  return load('p2p_meetings', [])
}

export function saveMeetings(list) {
  save('p2p_meetings', list)
}

export function findMeeting(id) {
  return getMeetings().find(m => m.id === Number(id))
}

export function updateMeeting(id, changes) {
  const list = getMeetings().map(m => (m.id === Number(id) ? { ...m, ...changes } : m))
  saveMeetings(list)
}

// --- очки ---
// храним историю начислений, а сумму считаем на лету

export function addPoints(studentId, amount, reason) {
  const log = load('p2p_points', [])
  log.push({ who: studentId, amount, reason, date: Date.now() })
  save('p2p_points', log)
}

export function getPointsLog(studentId) {
  return load('p2p_points', []).filter(p => p.who === studentId)
}

export function getPoints(studentId) {
  return getPointsLog(studentId).reduce((sum, p) => sum + p.amount, 0)
}

const LEVELS = ['Новичок', 'Помощник', 'Наставник', 'Мастер', 'Легенда']

// каждые 100 очков — новый уровень
export function getLevel(points) {
  const index = Math.min(Math.floor(points / 100), LEVELS.length - 1)
  return { name: LEVELS[index], number: index + 1, progress: points % 100 }
}

// чтобы текст от пользователя не ломал разметку
export function esc(text) {
  return String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

export function resetAll() {
  Object.keys(localStorage)
    .filter(k => k.startsWith('p2p_'))
    .forEach(k => localStorage.removeItem(k))
}

// --- онлайн-комната: таймер, заметки, задачи ---

export function getRoom(meetingId) {
  return load('p2p_room_' + meetingId, { notes: '', tasks: [], timerLeft: 25 * 60, timerEnd: null })
}

export function saveRoom(meetingId, room) {
  save('p2p_room_' + meetingId, room)
}

// --- отзывы ---

export const REVIEW_TAGS = [
  'Понятно объясняет',
  'Терпеливый',
  'Много примеров',
  'Пунктуальный',
  'Хорошо готовится',
  'Дружелюбный',
  'Мотивирует',
]

export function getReviews() {
  return load('p2p_reviews', [])
}

export function addReview(review) {
  const list = getReviews()
  list.push({ ...review, date: Date.now() })
  save('p2p_reviews', list)
}

export function reviewsAbout(studentId) {
  return getReviews().filter(r => r.about === studentId)
}

// самые частые теги — их видно на карточке в подборе
export function topTags(studentId, count = 3) {
  const counter = {}
  for (const r of reviewsAbout(studentId)) {
    for (const tag of r.tags) counter[tag] = (counter[tag] || 0) + 1
  }
  return Object.entries(counter)
    .sort((a, b) => b[1] - a[1])
    .slice(0, count)
    .map(([tag, n]) => ({ tag, n }))
}

export function averageStars(studentId) {
  const list = reviewsAbout(studentId)
  if (!list.length) return null
  return (list.reduce((sum, r) => sum + r.stars, 0) / list.length).toFixed(1)
}
