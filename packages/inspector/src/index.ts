/**
 * @cslug/inspector: a development-only dashboard. Records what the app does, through core's `Instrumentation`, in
 * `.cslug/inspector.sqlite`; does nothing at all unless `APP_ENV=development`.
 */

export {
  InspectorClearCommand,
  type InspectorConfig,
  InspectorProvider,
  InspectorPruneCommand,
  inspectorEnabled,
  openStore,
  pruneStore,
} from './provider'
export { IGNORED_PATHS, Recorder, type RecorderOptions } from './recorder'
export { redact } from './redact'
export { inspectorRoutes, KINDS, MUTATION_HEADER } from './routes'
export { type Entry, type EntryQuery, InspectorStore } from './store'
export { describeEntry } from './summary'
