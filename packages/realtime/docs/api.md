# @cslug/realtime: API

```ts
import { RealtimeProvider, Realtime, ChannelPublisher, Channels, defineChannels, Hub, Connection, History,
  MemoryHistory, RedisHistory, NoHistory, RealtimeFake, installRealtimeFake, ClientSubscribed, ClientUnsubscribed,
  realtimeRoutes, compareIds, nextId, topicOf, CHANNEL_NAME, type RealtimeConfig, type RealtimeMessage,
  type RealtimeUser, type ChannelAuthorizer, type ChannelRegistrar, type Authorization, type Outgoing } from '@cslug/realtime'
```

| | |
|---|---|
| `RealtimeProvider` | Binds `Realtime`, `Channels`, `Hub`, `History`; loads `routes/channels.ts`; the endpoints |
| `RealtimeConfig` | `{ path?, history?: { size?, ttl? } \| false, maxConnectionTime?, heartbeat?, limits?: { channels?, whispersPerSecond? } }` |
| `defineChannels((c) => …)` | `c.public(pattern)`, `c.private(pattern, (user, params) => boolean \| info)` |
| `Channels` | `load(fn)`, `authorize(name, user)` → `{ allowed, private, info? }` or `{ allowed: false, reason }`, `match(name)`, `patterns` |
| `Realtime` | `channel(name)` → `ChannelPublisher` |
| `ChannelPublisher` | `send(event, data?)` → id; `stream(source, { event?, done?, doneData? })` → count |
| `History` | `append(channel, { event, data })` → id; `since(channel, lastId)`. `MemoryHistory(size, ttlMs)`, `RedisHistory(redis, size, ttlSeconds)`, `NoHistory` |
| `Hub` | `join(channel, listener)` → leave; `size`; `close()` |
| `Connection` | `subscribe(channel, lastId?)`, `unsubscribe(channel)`, `whisper(channel, event, data)`, `close()`, `channels`, `id` |
| `RealtimeMessage` | `{ id, channel, event, data, from?, whisper? }` |
| `ClientSubscribed`, `ClientUnsubscribed` | `{ channel, userId, connectionId, transport: 'sse' \| 'ws' }` |
| `RealtimeFake` | `messages`, `sent()`, `text()`, `assertSent()`, `assertNothingSent()` |

```ts
import { connect, streamPost, readSse, RealtimeClient, ClientChannel, StreamError, type StreamEvent,
  type ChannelMessage, type ConnectOptions, type Status } from '@cslug/realtime/client'
import { useChat, useChannel, sharedClient, type ChatMessage, type UseChatOptions } from '@cslug/realtime/vue'
```

| | |
|---|---|
| `connect(options)` | `RealtimeClient`: `channel(name)`, `leave(name)`, `whisper(channel, event, data)`, `onStatus(fn)`, `status`, `close()`, `suspend()` / `resume()` (done for you on `pagehide` / `pageshow` from the back/forward cache: the connection is dropped, then resumed from the last message id) |
| `ClientChannel` | `on(event, fn)` → off, `whisper(event, data)`, `leave()`, `onState(fn)`, `state`, `reason` |
| `streamPost(url, body, options)`, `readSse(body, signal?)` | Async iterables of `StreamEvent` |
| `useChat(options)` | `{ messages, input, status, error, send, stop }` |
| `useChannel(name, options?)` | `{ on, whisper, last, status, denied }` |
