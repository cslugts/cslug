import { afterEach, expect, test } from 'bun:test'
import { EventBus } from '@cslug/core'
import { ClientSubscribed, Hub } from '../src'
import { type Served, serve, sseClient, until, wsClient } from './support'

const opened: Served[] = []
const cleanups: (() => unknown)[] = []
afterEach(async () => {
  for (const c of cleanups.splice(0)) await c()
  for (const s of opened.splice(0)) await s.stop()
})
const start = async (options?: Parameters<typeof serve>[0]) => {
  const s = await serve(options)
  opened.push(s)
  return s
}

test('SSE: one stream for several channels, each authorized; published messages arrive with their ids', async () => {
  const s = await start()
  const joined: string[] = []
  s.app.resolve(EventBus).on(ClientSubscribed, ({ channel, userId, transport }) => {
    joined.push(`${transport}:${userId}:${channel}`)
  })
  const client = await sseClient(`http://${s.base}/realtime/sse?channels=status,chats.1,chats.2,nope&user=1`)
  cleanups.push(client.close)
  expect(client.res.headers.get('content-type')).toContain('text/event-stream')
  await client.until(() => client.frames.filter((f) => f.event === 'denied').length === 2)
  expect(client.frames.filter((f) => f.event === 'subscribed').map((f) => f.data.channel)).toEqual([
    'status',
    'chats.1',
  ])
  expect(client.frames.filter((f) => f.event === 'denied').map((f) => [f.data.channel, f.data.reason])).toEqual([
    ['chats.2', 'forbidden'],
    ['nope', 'unknown_channel'],
  ])
  expect(joined).toEqual(['sse:1:status', 'sse:1:chats.1'])

  const id = await s.realtime.channel('chats.1').send('message', { text: 'hi' })
  await s.realtime.channel('chats.2').send('message', { text: 'not for you' })
  await client.until(() => client.messages().length === 1)
  const frame = client.frames.find((f) => f.event === 'message')
  expect(frame).toEqual({ event: 'message', id, data: { channel: 'chats.1', event: 'message', data: { text: 'hi' } } })
})

test('SSE: a guest is refused private channels; a reconnect with Last-Event-ID gets what it missed, once', async () => {
  const s = await start()
  const guest = await sseClient(`http://${s.base}/realtime/sse?channels=chats.1`)
  cleanups.push(guest.close)
  await guest.until(() => guest.frames.some((f) => f.event === 'denied'))
  expect(guest.frames.find((f) => f.event === 'denied')?.data.reason).toBe('unauthenticated')

  const chat = s.realtime.channel('chats.1')
  const first = await chat.send('token', 'Hel')
  await chat.send('token', 'lo')
  await chat.send('token', '!')
  const back = await sseClient(`http://${s.base}/realtime/sse?channels=chats.1&user=1`, { 'last-event-id': first })
  cleanups.push(back.close)
  await back.until(() => back.messages().length === 2)
  await chat.send('done', {})
  await back.until(() => back.messages().length === 3)
  expect(back.messages().map((m) => m.data)).toEqual(['lo', '!', {}])
})

test('SSE: the stream ends after maxConnectionTime (the browser reconnects); leaving frees the subscription', async () => {
  const s = await start({ config: { maxConnectionTime: 150 } })
  const client = await sseClient(`http://${s.base}/realtime/sse?channels=status`)
  await client.until(() => client.frames.some((f) => f.event === 'subscribed'))
  expect(s.app.resolve(Hub).size).toBe(1)
  await until(() => client.ended, 2000)
  await until(() => s.app.resolve(Hub).size === 0)
})

test('WebSocket: subscribe, messages, unsubscribe; whispers reach the others only, on private channels, rate limited', async () => {
  const s = await start({ config: { limits: { whispersPerSecond: 2 } } })
  const ada = await wsClient(`ws://${s.base}/realtime/ws?user=1`)
  const tab = await wsClient(`ws://${s.base}/realtime/ws?user=1`)
  cleanups.push(ada.close, tab.close)
  for (const c of [ada, tab]) c.send({ type: 'subscribe', channel: 'chats.1' })
  ada.send({ type: 'subscribe', channel: 'status' })
  ada.send({ type: 'subscribe', channel: 'chats.2' })
  await until(() => ada.frames.filter((f) => f.type === 'subscribed' || f.type === 'denied').length === 3)
  await until(() => tab.frames.some((f) => f.type === 'subscribed'))
  expect(ada.frames.find((f) => f.type === 'denied')).toMatchObject({ channel: 'chats.2', reason: 'forbidden' })

  await s.realtime.channel('chats.1').send('message', { text: 'hello' })
  await until(() => ada.messages().length === 1 && tab.messages().length === 1)

  ada.send({ type: 'whisper', channel: 'chats.1', event: 'typing', data: { on: true } })
  await until(() => tab.messages().length === 2)
  expect(tab.messages()[1]).toMatchObject({ event: 'typing', data: { on: true }, whisper: true })
  await Bun.sleep(30)
  expect(ada.messages()).toHaveLength(1) // not echoed to the sender

  ada.send({ type: 'whisper', channel: 'status', event: 'x' })
  // 2 per second: one sent above, one more passes, the next two are refused
  for (let i = 0; i < 3; i++) ada.send({ type: 'whisper', channel: 'chats.1', event: 'typing' })
  await until(() => ada.frames.filter((f) => f.type === 'error').length === 3)
  expect(ada.frames.filter((f) => f.type === 'error').map((f) => f.reason)).toEqual([
    'whisper_not_allowed',
    'too_many_whispers',
    'too_many_whispers',
  ])

  tab.send({ type: 'unsubscribe', channel: 'chats.1' })
  await until(() => tab.frames.some((f) => f.type === 'unsubscribed'))
  await s.realtime.channel('chats.1').send('message', { text: 'after' })
  await until(() => ada.messages().length === 2)
  await Bun.sleep(30)
  expect(tab.messages().filter((m) => m.event === 'message')).toHaveLength(1) // the 'after' one did not arrive

  tab.send({ type: 'ping' })
  tab.ws.send('not json')
  await until(() => tab.frames.some((f) => f.type === 'pong') && tab.frames.some((f) => f.reason === 'invalid_json'))
})

test('a connection may join at most limits.channels channels', async () => {
  const s = await start({ config: { limits: { channels: 1 } } })
  const client = await sseClient(`http://${s.base}/realtime/sse?channels=status,chats.1&user=1`)
  cleanups.push(client.close)
  await client.until(() => client.frames.some((f) => f.event === 'denied'))
  expect(client.frames.find((f) => f.event === 'denied')?.data.reason).toBe('too_many_channels')
})

test('stream(): each item is an event, then done; a failure sends error and throws', async () => {
  const s = await start()
  const client = await sseClient(`http://${s.base}/realtime/sse?channels=chats.1&user=1`)
  cleanups.push(client.close)
  await client.until(() => client.frames.some((f) => f.event === 'subscribed'))
  const tokens = (async function* () {
    yield 'Hel'
    yield 'lo'
  })()
  expect(await s.realtime.channel('chats.1').stream(tokens)).toBe(2)
  await client.until(() => client.messages().length === 3)
  expect(client.messages().map((m) => [m.event, m.data])).toEqual([
    ['token', 'Hel'],
    ['token', 'lo'],
    ['done', {}],
  ])
  const failing = (async function* () {
    yield 'a'
    throw new Error('model down')
  })()
  await expect(s.realtime.channel('chats.1').stream(failing)).rejects.toThrow('model down')
  await client.until(() => client.messages().length === 5)
  expect(client.messages()[4]).toMatchObject({ event: 'error', data: { message: 'model down' } })
})

test('an invalid channel name cannot be published to', async () => {
  const s = await start()
  expect(() => s.realtime.channel('chats/1')).toThrow('is not a channel name')
})

const redisUrl = process.env.REDIS_URL
test.skipIf(!redisUrl)(
  'across processes (Redis): published by a worker, received on a web process; history shared',
  async () => {
    const prefix = `cslug-realtime-test-${process.pid}-${Date.now()}:`
    const web = await start({ redis: redisUrl, prefix })
    const worker = await start({ redis: redisUrl, prefix, config: { path: false } })
    const sse = await sseClient(`http://${web.base}/realtime/sse?channels=chats.1&user=1`)
    const ws = await wsClient(`ws://${web.base}/realtime/ws?user=1`)
    cleanups.push(sse.close, ws.close)
    ws.send({ type: 'subscribe', channel: 'chats.1' })
    await sse.until(() => sse.frames.some((f) => f.event === 'subscribed'))
    await until(() => ws.frames.some((f) => f.type === 'subscribed'))

    const first = await worker.realtime.channel('chats.1').send('token', 'from the worker')
    await sse.until(() => sse.messages().length === 1)
    await until(() => ws.messages().length === 1)
    expect(sse.messages()[0]).toMatchObject({ event: 'token', data: 'from the worker' })
    expect(first).toMatch(/^\d+-\d+$/) // a Redis stream id

    await worker.realtime.channel('chats.1').send('token', 'missed')
    const back = await sseClient(`http://${web.base}/realtime/sse?channels=chats.1&user=1`, { 'last-event-id': first })
    cleanups.push(back.close)
    await back.until(() => back.messages().length === 1)
    expect(back.messages()[0]).toMatchObject({ data: 'missed' })
  },
)
