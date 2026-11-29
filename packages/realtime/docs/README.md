# @cslug/realtime

## Setup

`RealtimeProvider` (after `HttpProvider`; with `@cslug/redis` for several processes) and `config/realtime.ts`:

```ts
import { defineConfig } from '@cslug/core'

export default defineConfig({
  path: '/realtime',            // /realtime/sse and /realtime/ws; false: no endpoints (a worker-only app)
  history: { size: 200, ttl: '10m' }, // per channel, for resuming; false: none
  maxConnectionTime: '1h',      // an SSE stream ends and the browser reconnects (proxies, deploys)
  heartbeat: 15_000,            // ms, SSE comments that keep proxies from closing idle streams
  limits: { channels: 50, whispersPerSecond: 10 },
})
```

## Channels

`routes/channels.ts` (loaded at boot):

```ts
import { defineChannels } from '@cslug/realtime'

export default defineChannels((c) => {
  c.public('status')
  c.private('chats.:chatId', async (user, { chatId }) => (await chats.find(chatId))?.userId === user.id)
})
```

Names are letters, digits and `_ - . : = @` (200 at most); `:name` segments of a pattern match one dot-separated
segment and become `params`. A channel that matches no pattern cannot be joined (`unknown_channel`). A private
channel needs a signed-in user (`unauthenticated`) for whom the authorizer returns true or an object
(`forbidden` otherwise); the object is kept as the subscriber's info.

## Publishing

`resolve(Realtime).channel(name)`:
- `send(event, data)` → the message id. Stored in the history, then published on `PubSub` topic `realtime:<name>`.
- `stream(asyncIterable, { event = 'token', done = 'done', doneData })` sends each item, then `done`; on a failure,
  an `error` event `{ message }`, and the error is thrown again. Returns the count.

Messages: `{ id, channel, event, data }`. Ids are `<ms>-<seq>` (Redis stream ids with Redis), ordered.

## History

With `@cslug/redis` bound: `XADD <prefix>realtime:history:<channel> MAXLEN ~ size`, expiring `ttl` after the last
message, shared by every process. Without: an in-process ring per channel (one web process). A client that sends
`Last-Event-ID` (SSE does it on reconnect) or `lastId` (WebSocket subscribe) gets the messages after it, then live
ones, none twice.

## Endpoints

With the web group's middleware (`session()`, `csrf()`, and what packages add, such as `@cslug/auth`'s
`authenticate()`), so a session cookie or a Bearer token identifies the user.

**`GET /realtime/sse?channels=a,b`**: events `connected` `{ id }` (with `retry: 2000`), `subscribed` /
`denied` `{ channel, reason }` per channel, then `message` with `id` and `{ channel, event, data }`. Heartbeat
comments; ends after `maxConnectionTime`.

**`GET /realtime/ws`**: the client sends JSON `{ type: 'subscribe', channel, lastId? }`, `{ type: 'unsubscribe',
channel }`, `{ type: 'whisper', channel, event, data }`, `{ type: 'ping' }`; the server sends `connected`,
`subscribed`, `unsubscribed`, `denied`, `message` `{ message }`, `pong`, `error` `{ reason }` (`invalid_json`,
`unknown_message`, `whisper_not_allowed`, `too_many_whispers`).

A **whisper** is a client event (typing…) relayed to the channel's other subscribers: only on a private channel the
connection joined, at most `whispersPerSecond`, never stored, `whisper: true` on the message.

At most `limits.channels` channels per connection (`too_many_channels`).

## Each process

`Hub` holds one `PubSub` subscription per channel with local subscribers, shared, dropped with the last one.
`ClientSubscribed` / `ClientUnsubscribed` `{ channel, userId, connectionId, transport }`. Subscriptions, denials,
publishes and whispers are reported to `Instrumentation` as `realtime` (`/_inspector`).

## Testing

`fakes: ['realtime']` → `RealtimeFake`: nothing is published; `messages`, `sent(channel, event?)`, `text(channel,
event = 'token')` (streamed tokens joined), `assertSent(channel, event?, match?)`, `assertNothingSent(channel?)`.

## Browser

**`@cslug/realtime/client`** (no framework, no server imports):
- `readSse(body, signal?)`: `{ event, id?, data }` from a `text/event-stream` body (`data` parsed as JSON when it is).
- `streamPost(url, body, { signal?, headers?, fetch? })`: POST JSON (with `<meta name="csrf-token">` as
  `X-CSRF-Token`) and read the answer as events; `StreamError` (status, message) for an error response.
- `connect({ url = '/realtime', transport = 'sse' | 'ws', backoff, origin, fetch, WebSocket })` → `RealtimeClient`:
  `channel(name)` → `ClientChannel` (`on(event | '*', fn)`, `whisper()`, `leave()`, `onState()`, `state`, `reason`);
  `onStatus()`, `status`, `close()`. One connection for all channels: SSE reopens with the new set (debounced),
  WebSocket subscribes on the open socket. On a drop or an ended stream it reconnects (doubling backoff with jitter)
  and resumes from the last message id.

**`@cslug/realtime/vue`** (vue is an optional peer; safe in server rendering, connects in the browser only, cleans up
with the component's scope):
- `useChat({ url, initial?, body?, fetch? })` → `messages` (`{ id, role, content }`), `input`, `status` (`idle`,
  `streaming`, `error`), `error`, `send(text?)`, `stop()`. Reads `message` / `token` events as text, `done` ends,
  `error` sets `error`. Works with `@cslug/ai`'s `sse()` and `@cslug/http`'s.
- `useChannel(name, connectOptions?)` → `on`, `whisper`, `last`, `status`, `denied`. `sharedClient(options)` is the
  page's client for these options.
