# @cslug/vue-components

Themed Vue components for cslug apps, server first: most render as plain HTML; the few that need behaviour in the
browser (a dismissible alert, the theme toggle, and later dialogs and menus) ask for one small script on the pages
that use them, and work in server views with any slot content. Inside an island they are ordinary reactive Vue.
Import them from the package, or copy one into your app with `cslug ui:add` to change it.

Part of [cslug](https://github.com/cslugts/cslug). Guide: [32, UI components](../../guides/32-ui-components.md).
Docs: [docs/README.md](docs/README.md), [docs/api.md](docs/api.md). Icons from [Lucide](https://lucide.dev) (ISC, see
`LICENSE-icons`).
