# Realtime

Two ways to push to the browser:

- **A streamed reply.** The browser POSTs a message and reads the answer as it is produced, on the same request
  (server-sent events). This is the chatbot: the reply appears word by word, and closing the tab stops the model.
- **Channels.** The browser joins channels (`users.42`, `chats.7`) and receives whatever is published to them, from
  anywhere: a queued job, a scheduled task, another user's request. Over server-sent events, or a WebSocket when the
  browser also sends (typing indicators).

`@cslug/realtime` provides the channels and the browser side of both.

## Setup

```bash
cslug add realtime      # bun add @cslug/realtime; RealtimeProvider; config/realtime.ts; routes/channels.ts
```

Every preset lists `RedisProvider`, so published messages reach every web process, and a job on the worker reaches
the browsers. Without Redis, everything stays in one process.

## A chatbot

An agent (guide 18) answers in plain text:

```ts
// app/agents/assistant-agent.ts
import { inject } from '@cslug/core'
import { Agent } from '@cslug/ai'

@inject()
export class AssistantAgent extends Agent {
  model = 'fast'
  instructions = 'You are a helpful assistant. Answer briefly.'
}
```

The controller streams its reply:

```ts
// app/controllers/chat-controller.ts
import { inject } from '@cslug/core'
import type { HttpContext } from '@cslug/http'
import { sse } from '@cslug/ai'
import { v } from '@cslug/validation'
import { AssistantAgent } from '#app/agents/assistant-agent'

@inject(AssistantAgent)
export class ChatController {
  constructor(private readonly assistant: AssistantAgent) {}

  /** POST /chat { message } → the reply as server-sent events */
  async reply({ request }: HttpContext) {
    const { message } = await request.validate(v.object({ message: v.string().trim().min(1).max(4000) }))
    return sse(this.assistant.stream({ input: message }))
  }
}
```

```ts
// routes/web.ts
import { defineRoutes } from '@cslug/http'
import { throttle } from '@cslug/http/middleware'
import { auth } from '@cslug/auth'
import { ChatController } from '#app/controllers/chat-controller'

export default defineRoutes((r) => {
  r.group({ middleware: [auth()] }, (r) => {
    r.post('/chat', [ChatController, 'reply']).middleware(throttle('20/min')).name('chat.reply')
  })
})
```

The chat box is an island (guide 08):

```vue
<!-- resources/components/chat-box.vue -->
<script setup lang="ts">
import { route } from '@cslug/vue'
import { useChat } from '@cslug/realtime/vue'

const { messages, input, status, error, send, stop } = useChat({ url: route('chat.reply') })
</script>

<template>
  <section class="chat">
    <p v-for="m in messages" :key="m.id" :class="m.role">{{ m.content }}</p>
    <p v-if="error" class="error">{{ error }}</p>
    <form @submit.prevent="send()">
      <input v-model="input" placeholder="Ask anything" :disabled="status === 'streaming'" />
      <button v-if="status === 'streaming'" type="button" @click="stop()">Stop</button>
      <button v-else>Send</button>
    </form>
  </section>
</template>
```

`useChat` posts `{ message }` (with the page's CSRF token), adds the user's message, then appends the assistant's
reply token by token. `status` is `idle`, `streaming` or `error`. `stop()` aborts the request: the server notices,
and the model run stops, so it does not keep spending tokens. `body: (message, messages) => ({ message,
conversation })` posts something else; `initial` shows a conversation loaded with the page. To keep conversations,
use `@cslug/ai`'s `Conversations` in the controller (guide 18): the stream is the same.

## Channels

### Who may join

```ts
// routes/channels.ts
import { defineChannels } from '@cslug/realtime'

export default defineChannels((c) => {
  c.public('status')
  c.private('users.:id', (user, { id }) => String(user.id) === id)
})
```

A channel no pattern matches cannot be joined. `:id` matches one segment (`users.42`) and is passed in `params`. A
private channel needs a signed-in user (session cookie or API token, through the web group's middleware) for whom
the check returns true. The check may be async and query the database:
`c.private('chats.:id', async (user, { id }) => (await chats.find(id))?.ownerId === user.id)`.

### Publishing

```ts
import { resolve } from '@cslug/core'
import { Realtime } from '@cslug/realtime'

const realtime = resolve(Realtime)
await realtime.channel('status').send('deploy', { version: '1.4.0' })
await realtime.channel(`users.${user.id}`).send('notification', { text: 'Your export is ready' })
```

From any process: a request, a queued job, a scheduled task, `cslug repl`. Each message is `{ id, channel, event,
data }`.

### A reply produced by a job

A long answer, or one started by something other than the user, runs in a job and streams to the user's channel:

```ts
// app/jobs/ask-assistant-job.ts
import { inject } from '@cslug/core'
import { Job } from '@cslug/queue'
import { Realtime } from '@cslug/realtime'
import { AssistantAgent } from '#app/agents/assistant-agent'

type Payload = { userId: string; question: string }

@inject(AssistantAgent, Realtime)
export class AskAssistantJob extends Job<Payload> {
  constructor(
    private readonly assistant: AssistantAgent,
    private readonly realtime: Realtime,
  ) {
    super()
  }

  async handle({ userId, question }: Payload) {
    // each token is a `token` event, then `done` (or `error`)
    await this.realtime.channel(`users.${userId}`).stream(this.assistant.stream({ input: question }))
  }
}
```

### In the browser

```vue
<script setup lang="ts">
import { ref } from 'vue'
import { useChannel } from '@cslug/realtime/vue'

const props = defineProps<{ userId: string }>()
const answer = ref('')
const inbox = useChannel(`users.${props.userId}`)
inbox.on('token', (text) => {
  answer.value += String(text)
})
inbox.on('done', () => console.log('finished'))
</script>
```

`useChannel(name)` joins for as long as the component lives. `on(event, fn)` (`'*'` for every event), `last` (the
latest message), `status` (`connecting`, `open`, `closed`), `denied` (why the server refused, or null). All the
channels of a page share one connection.

Without Vue, `@cslug/realtime/client` has the same: `connect().channel('status').on('deploy', fn)`, and
`streamPost(url, body)` for a streamed reply.

### SSE or WebSocket

```ts
import { useChannel } from '@cslug/realtime/vue'

const room = useChannel(`chats.${id}`, { transport: 'ws' })
room.whisper('typing', { name })   // to the channel's other members, not stored
room.on('typing', ({ name }) => showTyping(name))
```

| | Server-sent events (default) | WebSocket (`transport: 'ws'`) |
|---|---|---|
| Direction | Server → browser | Both ways |
| Through proxies and firewalls | Plain HTTP: always | Needs `Upgrade` support (most do) |
| Whispers (typing…) | No | Yes, on private channels, rate limited |
| Reconnect and resume | Yes | Yes |

Choose SSE unless the browser needs to send to the channel.

### Reconnecting

Connections drop: a phone changes network, a deploy restarts the web process, an SSE stream is rotated every hour
(`maxConnectionTime`). The client reconnects on its own (backoff with jitter) and sends the id of the last message
it saw; the server replays what came after it from the channel's history (the last 200 messages for 10 minutes by
default, in Redis), then live messages, none twice. Beyond the history window, reload what the page shows.

## Deployment

- **Proxies** must not buffer `text/event-stream`: the responses carry `X-Accel-Buffering: no` (nginx). Raise idle
  timeouts above the 15-second heartbeat. For WebSockets, forward `Upgrade` and `Connection` headers.
- **Several web processes or servers** need nothing more: Redis carries the messages, so no sticky sessions.
- **Shutting down** closes WebSockets (1001) and ends SSE streams; clients reconnect to the next process.
- Each open connection holds a little memory and one Redis subscription per channel per process. `limits.channels`
  (50) caps the channels per connection.

## Testing

```ts
// tests/feature/chat.test.ts
import { expect, test } from 'bun:test'
import { resolve } from '@cslug/core'
import { testApp } from '@cslug/testing'
import { AssistantAgent } from '#app/agents/assistant-agent'
import { AskAssistantJob } from '#app/jobs/ask-assistant-job'
import { UserFactory } from '#database/factories/user-factory'

const t = testApp({ fakes: ['ai', 'realtime'] })

test('the chat streams the reply', async () => {
  t.ai.respond(AssistantAgent, 'Hello there')
  const user = await UserFactory.create()
  const res = await t.post('/chat').actingAs(user).json({ message: 'Hi' }).assertOk()
  expect(await res.body()).toContain('data: "Hello there"')
})

test('the job streams to the user channel', async () => {
  t.ai.respond(AssistantAgent, 'From the worker')
  await resolve(AskAssistantJob).handle({ userId: 'u1', question: 'Hi' })
  expect(t.realtime.text('users.u1')).toBe('From the worker')
  t.realtime.assertSent('users.u1', 'done')
})
```

`fakes: ['realtime']` records what is published: `sent(channel, event?)`, `text(channel)` (streamed tokens joined),
`assertSent(channel, event?, match?)`, `assertNothingSent()`. Channel authorization and the endpoints are tested in
`@cslug/realtime` itself on a real server; your channel checks are plain functions you can call.

## Reference

```ts
import { defineChannels, Realtime, RealtimeProvider, RealtimeFake, ClientSubscribed, ClientUnsubscribed,
  type RealtimeConfig } from '@cslug/realtime'
import { useChat, useChannel } from '@cslug/realtime/vue'
import { connect, streamPost, readSse } from '@cslug/realtime/client'
import { sse, sseEvent, websocket } from '@cslug/http'
```

| | |
|---|---|
| `defineChannels((c) => …)` | `c.public(pattern)`, `c.private(pattern, (user, params) => boolean)` in `routes/channels.ts` |
| `Realtime` | `channel(name).send(event, data)`, `.stream(asyncIterable, { event?, done? })` |
| `useChat({ url, initial?, body? })` | `messages`, `input`, `status`, `error`, `send(text?)`, `stop()` |
| `useChannel(name, { transport? })` | `on(event, fn)`, `whisper(event, data)`, `last`, `status`, `denied` |
| `connect({ transport?, url? })` | `channel(name)` → `on()`, `whisper()`, `leave()`, `onState()`; `onStatus()`, `close()` |
| `streamPost(url, body, { signal? })` | Async iterable of `{ event, id?, data }` |
| `RealtimeConfig` | `path`, `history`, `maxConnectionTime`, `heartbeat`, `limits` |
| `ClientSubscribed`, `ClientUnsubscribed` | Events, `{ channel, userId, connectionId, transport }` |
| `RealtimeFake` | `fakes: ['realtime']` |
| `sse()`, `websocket()` | One request's stream, one route's socket (guide 05) |

Package docs: [packages/realtime/docs](../packages/realtime/docs/README.md). Decision: D16 in `docs/decisions.md`.
