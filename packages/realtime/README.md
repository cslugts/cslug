# @cslug/realtime

Channels for browsers, over server-sent events or WebSockets. Declare who may join in `routes/channels.ts`, publish
from anywhere (a request, a queued job, a scheduled task) with `realtime.channel('chats.42').send('message', data)`
or `.stream(agent.stream({ input }))`, and the browsers subscribed to that channel get it, on whichever web process
they are connected to (Redis pub/sub with `@cslug/redis`). A client that reconnects resumes from the last message it
saw. In the browser, `useChat()` streams a chatbot's reply and `useChannel()` joins a channel
(`@cslug/realtime/vue`), or `@cslug/realtime/client` without Vue.

Part of [cslug](https://github.com/cslugts/cslug). Docs: [docs/README.md](docs/README.md), [docs/api.md](docs/api.md).
