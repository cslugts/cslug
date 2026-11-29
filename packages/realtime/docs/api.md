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
