import { CslugError } from '@cslug/core'

/** A signed-in user, as `ctx.auth.userOrNull()` returns it (anything with an `id`). */
export type RealtimeUser = { id: unknown }

/** May this user join? `true`/`false`, or a value kept as the subscriber's info (shown to others later). */
export type ChannelAuthorizer = (
  user: RealtimeUser,
  params: Record<string, string>,
) => boolean | Record<string, unknown> | Promise<boolean | Record<string, unknown>>

type Definition = { pattern: string; regex: RegExp; private: boolean; authorize?: ChannelAuthorizer }

/** A channel name: letters, digits and `_ - . : = @`, at most 200 characters. */
export const CHANNEL_NAME = /^[A-Za-z0-9_\-.:=@]{1,200}$/

/** What `routes/channels.ts` receives. */
export type ChannelRegistrar = {
  /** Anyone may listen (status pages, public feeds). */
  public(pattern: string): void
  /** Only signed-in users for whom `authorize` says yes. `:name` segments become `params`. */
  private(pattern: string, authorize: ChannelAuthorizer): void
}

/** `export default defineChannels((c) => { c.private('chats.:chatId', …) })` in `routes/channels.ts`. */
export const defineChannels = (fn: (c: ChannelRegistrar) => void) => fn

export type Authorization =
  | { allowed: true; private: boolean; info?: Record<string, unknown> }
  | { allowed: false; reason: 'unknown_channel' | 'unauthenticated' | 'forbidden' | 'invalid_name' }

/** The channels an app defines, and who may join them. Undefined channels cannot be joined. */
export class Channels {
  private readonly definitions: Definition[] = []

  load(fn: (c: ChannelRegistrar) => void): this {
    fn({
      public: (pattern) => this.add(pattern, false),
      private: (pattern, authorize) => this.add(pattern, true, authorize),
    })
    return this
  }

  private add(pattern: string, isPrivate: boolean, authorize?: ChannelAuthorizer) {
    const source = pattern
      .split('.')
      .map((part) => (part.startsWith(':') ? `(?<${part.slice(1)}>[^.]+)` : part.replace(/[\\^$*+?()[\]{}|]/g, '\\$&')))
      .join('\\.')
    if (!CHANNEL_NAME.test(pattern.replace(/:/g, 'x')))
      throw new CslugError('realtime.bad_pattern', `Channel pattern "${pattern}" has characters a channel cannot have`)
    this.definitions.push({ pattern, regex: new RegExp(`^${source}$`), private: isPrivate, authorize })
  }

  get patterns(): { pattern: string; private: boolean }[] {
    return this.definitions.map((d) => ({ pattern: d.pattern, private: d.private }))
  }

  /** The definition and params for a channel name. */
  match(name: string): { definition: Definition; params: Record<string, string> } | undefined {
    for (const definition of this.definitions) {
      const m = definition.regex.exec(name)
      if (m) return { definition, params: { ...m.groups } }
    }
    return undefined
  }

  /** May `user` (null: a guest) join `name`? */
  async authorize(name: string, user: RealtimeUser | null): Promise<Authorization> {
    if (!CHANNEL_NAME.test(name)) return { allowed: false, reason: 'invalid_name' }
    const found = this.match(name)
    if (!found) return { allowed: false, reason: 'unknown_channel' }
    if (!found.definition.private) return { allowed: true, private: false }
    if (!user) return { allowed: false, reason: 'unauthenticated' }
    const result = await (found.definition.authorize as ChannelAuthorizer)(user, found.params)
    if (!result) return { allowed: false, reason: 'forbidden' }
    return { allowed: true, private: true, ...(typeof result === 'object' ? { info: result } : {}) }
  }
}
