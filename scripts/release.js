/**
 * Publishes the Chrome extension as a GitHub release: `pnpm release`.
 * First bump `version` in package.json, run `pnpm build`, commit and push.
 */
import { execFileSync } from 'node:child_process'
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
// The same name every time, so an update replaces the old folder.
const NAME = 'handshell-chrome-extension'

const run = (command, args, options = {}) =>
  execFileSync(command, args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], ...options }).trim()
function check(isFine, problem) {
  if (isFine) return
  console.error(`Not released: ${problem}`)
  process.exit(1)
}

const { version } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'))
const tag = `v${version}`

check(!run('git', ['status', '--porcelain']), 'commit your changes first.')
run('git', ['fetch', '--quiet', '--tags', 'origin', 'main'])
const commit = run('git', ['rev-parse', 'HEAD'])
check(commit === run('git', ['rev-parse', 'origin/main']), 'this commit is not the latest on GitHub. Push or pull main first.')
check(!run('git', ['tag', '--list', tag]), `${tag} already exists. Bump the version in package.json.`)
// Also checks that dist/ matches the code.
execFileSync('pnpm', ['test'], { cwd: ROOT, stdio: 'inherit' })

const temp = mkdtempSync(join(tmpdir(), 'handshell-release-'))
try {
  cpSync(join(ROOT, 'dist/chrome-extension'), join(temp, NAME), { recursive: true })
  run('zip', ['-qrX', `${NAME}.zip`, NAME, '-x', '*.DS_Store'], { cwd: temp })
  console.log(run('gh', [
    'release', 'create', tag, join(temp, `${NAME}.zip`),
    '--target', commit, '--title', `Handshell ASL ${version}`,
    '--notes-file', join(ROOT, 'scripts/release-notes.md'),
  ]))
} finally {
  rmSync(temp, { recursive: true })
}
