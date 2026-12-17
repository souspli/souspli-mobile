import { expect, it } from 'vitest'
import { HOME, Trail, type Place } from '../src/ui/trail.js'

const item = (hash: string): Place => ({ tab: 'forum', route: { page: 'item', hash } })
const submit: Place = { tab: 'forum', route: { page: 'submit' } }
const newest: Place = { tab: 'forum', route: { page: 'new' } }
const you: Place = { tab: 'you' }

const backFrom = (...went: Place[]): Place[] => {
  const t = new Trail()
  for (const p of went) t.go(p)
  const out: Place[] = []
  for (let p = t.back(); p; p = t.back()) out.push(p)
  return out
}

it('goes back from a post to the list it was opened from', () => {
  expect(backFrom(newest, item('a'))).toEqual([newest, HOME])
  expect(backFrom(item('a'))).toEqual([HOME])
})

it('does not return to a form that was sent, or replay the tabs', () => {
  // Posting leads to the newest list.
  expect(backFrom(you, HOME, submit, newest, item('a'))).toEqual([newest, HOME])
  expect(backFrom(submit, you, HOME)).toEqual([])
  expect(backFrom(item('a'), you)).toEqual([HOME])
})

it('does not count staying put', () => {
  expect(backFrom(item('a'), item('a'))).toEqual([HOME])
})
