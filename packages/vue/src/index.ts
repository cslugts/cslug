/**
 * @cslug/vue: Vue views rendered on the server, components hydrated as islands (`hydrate="…"`), composables,
 * `<Assets>`, `serialize()` / `Serialized<T>`, and `renderStandalone()` for self-contained HTML files.
 */
/// <reference path="./env.d.ts" />
import './types'

export { buildAssets } from './build'
export { BuildCommand, TypecheckCommand } from './commands'
export { type CompiledSfc, type CompileOptions, compileSfc, componentId, rewriteIslands } from './compiler'
export {
  formatDate,
  formatDuration,
  formatMoney,
  type RequestInfo,
  route,
  sharedData,
  useRequest,
  useRuntime,
  useT,
} from './composables'
export { errorPages } from './error-pages'
export { MakeComponentCommand, MakeViewCommand } from './generators'
export { registerVueLoader } from './loader'
export { mountIslands } from './mount-stub'
export { packageOf, type VuePackage, vuePackages } from './packages'
export { type PageContext, type PageFile, type PageLoader, pageRoutes, scanPages } from './pages'
export { VueProvider } from './provider'
export {
  type AssetManifest,
  Assets,
  CslugIsland,
  onView,
  type RenderOptions,
  type RenderState,
  readManifest,
  renderPage,
  renderStandalone,
  sharePageData,
  ViewResponse,
  view,
} from './render'
export { type Serialized, serialize } from './serialize'
export {
  type ClientSchema,
  type Form,
  type FormCallbacks,
  type FormOptions,
  type SubmitOptions,
  useForm,
} from './shared/form'
export { csrfHeaders, type HttpResult, http, type Progress, type RequestOptions } from './shared/http'
export { defineStore } from './shared/store'
