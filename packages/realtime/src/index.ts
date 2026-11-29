/**
 * @cslug/realtime: channels for browsers over server-sent events or WebSockets. Define who may join in
 * `routes/channels.ts`; publish from any process with `realtime.channel(name).send(event, data)`; clients resume
 * from the last id they saw. Messages go through core's `PubSub` (Redis across processes).
 */

export {
  type Authorization,
  CHANNEL_NAME,
  type ChannelAuthorizer,
  type ChannelRegistrar,
  Channels,
  defineChannels,
  type RealtimeUser,
} from './channels'
export { Connection, type ConnectionLimits, Hub, type Outgoing } from './connection'
export { type EndpointDeps, realtimeRoutes } from './endpoints'
export { ClientSubscribed, ClientUnsubscribed } from './events'
export { installRealtimeFake, RealtimeFake } from './fake'
export {
  compareIds,
  History,
  MemoryHistory,
  NoHistory,
  nextId,
  type RealtimeMessage,
  RedisHistory,
  type RedisLike,
} from './history'
export { type RealtimeConfig, RealtimeProvider } from './provider'
export { ChannelPublisher, Realtime, topicOf } from './realtime'
