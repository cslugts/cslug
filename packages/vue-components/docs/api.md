# @cslug/vue-components: API

```ts
import { Alert, Avatar, Badge, Button, Card, Icon, Kbd, Separator, Skeleton, Spinner, ThemeScript, ThemeToggle,
  VisuallyHidden, variants, cx, initials, icons, toggleTheme, storedTheme, applyStoredTheme,
  type IconName, type Theme } from '@cslug/vue-components'
import { VueComponentsProvider, registry, themes, copySource, lineDiff, themeCss } from '@cslug/vue-components/provider'
import { onClick, delegated } from '@cslug/vue-components/runtime'
```

| Component | Props | Slots | Script |
|---|---|---|---|
| `Button` | `variant` (`primary`, `secondary`, `outline`, `ghost`, `danger`, `link`), `size` (`sm`, `md`, `lg`, `icon`), `href`, `type`, `loading`, `disabled` | default | |
| `Badge` | `variant` (`default`, `secondary`, `outline`, `success`, `warning`, `danger`, `info`) | default | |
| `Card` | `title`, `description` | default, `header`, `actions`, `footer` | |
| `Alert` | `variant` (`info`, `success`, `warning`, `danger`), `title`, `dismissible`; event `dismiss` | default | when `dismissible` |
| `Avatar` | `src`, `name` (initials without a picture), `size` (`sm`, `md`, `lg` or a CSS length) | | |
| `Icon` | `name` (`IconName`), `size`, `label`, `strokeWidth` | | |
| `Spinner` | `size`, `label` (`''`: hidden from screen readers) | | |
| `Separator` | `orientation`, `decorative` | | |
| `Skeleton`, `Kbd`, `VisuallyHidden` | | | |
| `ThemeToggle` | `label` | | yes |
| `ThemeScript` | | | (inline, with the CSP nonce) |

| | |
|---|---|
| `variants(base, map, defaults?)` | `(choice?) => string`: classes for the chosen values plus `class` |
| `cx(...parts)` | Class names without the empty ones |
| `toggleTheme()`, `storedTheme()`, `applyStoredTheme()` | Light/dark in the browser |
| `VueComponentsProvider` | `cslug ui:add <names\|all> [--force]`, `ui:diff [name]`, `ui:theme <preset>` |
| `registry`, `withDependencies(names)` | What `ui:add` copies |
| `themes` | Presets: `neutral`, `zinc`, `slate`, `blue`, `green`, `rose`, `violet` |
| `onClick(selector, handler)` | In the browser script: one more delegated click behaviour |
| `@cslug/vue-components/theme.css`, `/tailwind.css` | The tokens and base layer; the Tailwind preset |
