/**
 * Server side of @cslug/vue-components: `VueComponentsProvider` (the `ui:*` commands), the registry and the theme
 * presets. Not imported by the components, so browser bundles never include it.
 */
import { ServiceProvider } from '@cslug/core'
import { UiAddCommand, UiDiffCommand, UiThemeCommand } from './commands'

export { copySource, lineDiff, themeCss, UI_DIR, UiAddCommand, UiDiffCommand, UiThemeCommand } from './commands'
export { type RegistryEntry, registry, withDependencies } from './registry'
export { type ThemePreset, themes } from './themes'

/** Registers `cslug ui:add`, `ui:diff` and `ui:theme`. `cslug add vue-components` lists it. */
export class VueComponentsProvider extends ServiceProvider {
  register() {
    this.commands([UiAddCommand, UiDiffCommand, UiThemeCommand])
  }
}
