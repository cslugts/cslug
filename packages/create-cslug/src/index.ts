/** create-cslug: the `bun create cslug` scaffolder (presets api, web, full; optional auth and Tailwind). */
export {
  type AppPackageJson,
  type Layer,
  layers,
  names,
  type Preset,
  packageJson,
  type ScaffoldOptions,
  scaffold,
  VERSION,
} from './scaffold'
export { isNewer, latestRelease, newerRelease } from './update'
