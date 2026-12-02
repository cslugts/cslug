#!/usr/bin/env bun
/**
 * `bun create cslug <dir> [--api | --web | --full] [--auth] [--tailwind] [--no-install] [--no-git]`
 */
import { parseArgs } from 'node:util'
import { type Preset, scaffold, VERSION } from './scaffold'
import { newerRelease } from './update'

const USAGE = `Usage: bun create cslug <dir> [options]

  --web          pages and Vue islands, no database or Redis needed (default)
  --api          a JSON API: no views, no Vue
  --full         web + auth, queue, scheduler, mail and storage
  --auth         add users, register / log in / two-factor and a dashboard (with --web)
  --tailwind     add Tailwind CSS (with --web or --full)
  --no-install   do not run bun install
  --no-git       do not run git init
  --no-update-check
                 use this version even if a newer create-cslug is on npm`

const { values, positionals } = parseArgs({
  args: Bun.argv.slice(2),
  allowPositionals: true,
  allowNegative: true,
  options: {
    api: { type: 'boolean' },
    web: { type: 'boolean' },
    full: { type: 'boolean' },
    auth: { type: 'boolean' },
    tailwind: { type: 'boolean' },
    install: { type: 'boolean', default: true },
    git: { type: 'boolean', default: true },
    'update-check': { type: 'boolean', default: true },
    help: { type: 'boolean', short: 'h' },
  },
})

const presets = (['api', 'web', 'full'] as const).filter((p) => values[p])
const dir = positionals[0]
if (values.help || !dir || presets.length > 1) {
  console.log(USAGE)
  process.exit(values.help ? 0 : 1)
}
const preset: Preset = presets[0] ?? 'web'

// Bun may run a create-cslug it cached long ago: the app would be pinned to that old release
if (values['update-check']) {
  const latest = await newerRelease(VERSION)
  if (latest) {
    console.log(`create-cslug ${VERSION} is not the latest release: running ${latest}`)
    const child = Bun.spawn([process.execPath, 'x', `create-cslug@${latest}`, ...Bun.argv.slice(2)], {
      stdin: 'inherit',
      stdout: 'inherit',
      stderr: 'inherit',
      env: { ...process.env, CSLUG_NO_UPDATE_CHECK: '1' },
    })
    process.exit(await child.exited)
  }
}

try {
  const files = await scaffold({ dir, preset, auth: values.auth, tailwind: values.tailwind })
  const extras = [values.auth && preset === 'web' && 'auth', values.tailwind && 'tailwind'].filter(Boolean)
  console.log(`✔ ${dir}: ${files.length} files (${[preset, ...extras].join(' + ')})`)
} catch (error) {
  console.error(`✗ ${(error as Error).message}`)
  process.exit(1)
}

const run = async (cmd: string[]) =>
  (await Bun.spawn(cmd, { cwd: dir, stdout: 'inherit', stderr: 'inherit' }).exited) === 0
if (values.install && !(await run(['bun', 'install']))) console.error('✗ bun install failed: run it in the app')
if (values.git) await run(['git', 'init', '--quiet'])

// a --web app without --auth runs without PostgreSQL and Redis (bootstrap/providers.ts has them commented out)
const services = preset !== 'web' || values.auth
console.log(
  [
    '\nNext:',
    `  cd ${dir}`,
    services && '  docker compose up -d',
    !values.install && '  bun install',
    services && '  bunx cslug migrate',
    '  bunx cslug dev',
  ]
    .filter(Boolean)
    .join('\n'),
)
