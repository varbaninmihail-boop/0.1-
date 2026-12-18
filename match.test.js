import { test } from 'node:test'
import assert from 'node:assert'
import { readFileSync } from 'node:fs'
import { scorePair, findMatches } from '../src/match.js'

const students = JSON.parse(readFileSync(new URL('../src/data/students_base.json', import.meta.url)))
const byId = id => students.find(s => s.id === id)

test('пример из кейса: 6 и 37 дают 100 баллов', () => {
  assert.equal(scorePair(byId(6), byId(37)).score, 100)
  assert.equal(scorePair(byId(37), byId(6)).score, 100)
})

test('себя не подбираем', () => {
  assert.equal(scorePair(byId(1), byId(1)), null)
})

test('очно и онлайн не совпадают', () => {
  const a = { ...byId(6), format: 'очно' }
  const b = { ...byId(37), format: 'онлайн' }
  assert.equal(scorePair(a, b), null)
  assert.ok(scorePair(a, { ...b, format: 'очно / онлайн' }))
})

test('сортировка: балл, потом рейтинг, потом id', () => {
  for (const me of students) {
    const list = findMatches(me, students)
    for (let i = 1; i < list.length; i++) {
      const prev = list[i - 1]
      const cur = list[i]
      const ok =
        prev.score > cur.score ||
        (prev.score === cur.score && prev.student.rating > cur.student.rating) ||
        (prev.score === cur.score && prev.student.rating === cur.student.rating && prev.student.id < cur.student.id)
      assert.ok(ok, `${me.id}: ${prev.student.id} перед ${cur.student.id}`)
    }
  }
})
