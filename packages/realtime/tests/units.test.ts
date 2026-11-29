import { expect, test } from 'bun:test'
import { Channels, compareIds, MemoryHistory, nextId } from '../src'

test('channels: public, private with params and info; undefined, invalid and guest are refused', async () => {
  const channels = new Channels().load((c) => {
    c.public('status')
    c.private('chats.:chatId', (user, { chatId }) => (chatId === '1' ? { name: `user ${String(user.id)}` } : false))
    c.private('users.:id', (user, { id }) => String(user.id) === id)
  })
  const ada = { id: 7 }
  expect(await channels.authorize('status', null)).toEqual({ allowed: true, private: false })
  expect(await channels.authorize('chats.1', ada)).toEqual({ allowed: true, private: true, info: { name: 'user 7' } })
  expect(await channels.authorize('chats.2', ada)).toEqual({ allowed: false, reason: 'forbidden' })
  expect(await channels.authorize('chats.1', null)).toEqual({ allowed: false, reason: 'unauthenticated' })
  expect(await channels.authorize('users.7', ada)).toEqual({ allowed: true, private: true })
  expect(await channels.authorize('chats.1.extra', ada)).toEqual({ allowed: false, reason: 'unknown_channel' })
  expect(await channels.authorize('chats/1', ada)).toEqual({ allowed: false, reason: 'invalid_name' })
  expect(channels.match('chats.abc')?.params).toEqual({ chatId: 'abc' })
})

test('ids order by time then sequence; the memory history keeps the last N and returns what came after an id', async () => {
  const a = nextId(1000)
  const b = nextId(1000)
  const c = nextId(999) // a clock step back still moves forward
  expect(compareIds(a, b)).toBeLessThan(0)
  expect(compareIds(b, c)).toBeLessThan(0)
  const history = new MemoryHistory(3, 60_000)
  const ids: string[] = []
  for (const n of [1, 2, 3, 4]) ids.push(await history.append('ch', { event: 'e', data: n }))
  expect((await history.since('ch', '0-0')).map((m) => m.data)).toEqual([2, 3, 4]) // capped at 3
  expect((await history.since('ch', ids[2] as string)).map((m) => m.data)).toEqual([4])
  expect(await history.since('other', '0-0')).toEqual([])
})

test('RealtimeFake records sends and streams', async () => {
  const { Application } = await import('@cslug/core')
  const { installRealtimeFake } = await import('../src')
  const app = new Application({ root: '/nonexistent', configs: {} })
  const fake = installRealtimeFake(app)
  fake.assertNothingSent()
  await fake.channel('chats.1').send('message', { text: 'hi' })
  await fake.channel('chats.1').stream(
    (async function* () {
      yield 'Hel'
      yield 'lo'
    })(),
  )
  fake.assertSent('chats.1', 'message', (d) => (d as { text: string }).text === 'hi')
  expect(fake.text('chats.1')).toBe('Hello')
  expect(fake.sent('chats.1', 'done')).toHaveLength(1)
  expect(() => fake.assertSent('chats.2')).toThrow('Expected a message on chats.2')
  expect(() => fake.assertNothingSent('chats.1')).toThrow('got 4')
})
