import { Event } from '@cslug/core'

type Payload = { channel: string; userId: string | null; connectionId: string; transport: 'sse' | 'ws' }

/** A client joined a channel (after its authorization). */
export class ClientSubscribed extends Event<Payload>('realtime.client_subscribed') {}

/** A client left a channel (or disconnected). */
export class ClientUnsubscribed extends Event<Payload>('realtime.client_unsubscribed') {}
