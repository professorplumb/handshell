import { cp, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { context } from 'esbuild'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const { version } = JSON.parse(await readFile(join(ROOT, 'package.json'), 'utf8'))

/**
 * One entry per thing people install. `code` is bundled, so shared code from
 * src/common ends up inside. `pageScripts` are too, but wrapped in a function,
 * because Chrome can run them twice in one page. `files` are copied as they are.
 * To add a target: make src/<name>/ and list it here.
 */
export const TARGETS = {
  'claude-plugin': {
    code: ['hooks/register.ts'],
    files: ['.claude-plugin/plugin.json', 'hooks/hooks.json'],
  },
  'codex-plugin': {
    code: ['hooks/hook.js', 'hooks/bridge.js'],
    platform: 'node',
    files: ['.codex-plugin/plugin.json', 'hooks/hooks.json', 'skills/handshell/SKILL.md'],
    async finish(out, src) {
      const manifest = JSON.parse(await readFile(join(src, '.codex-plugin/plugin.json'), 'utf8'))
      await writeFile(join(out, '.codex-plugin/plugin.json'), JSON.stringify({ ...manifest, version }, null, 2) + '\n')
      // Node must know these are modules, wherever Codex copies them.
      await writeFile(join(out, 'package.json'), '{ "type": "module" }\n')
    },
  },
  'chrome-extension': {
    code: ['background.js', 'panel.js', 'panel.css', 'permission.js'],
    pageScripts: ['content.js'],
    files: ['panel.html', 'permission.html', ...[16, 32, 48, 128].map(size => `icons/${size}.png`)],
    async finish(out, src) {
      const manifest = JSON.parse(await readFile(join(src, 'manifest.json'), 'utf8'))
      await writeFile(join(out, 'manifest.json'), JSON.stringify({ ...manifest, version }, null, 2) + '\n')
      await cp(join(ROOT, 'src/common/icon.svg'), join(out, 'icon.svg'))
      // Chrome doesn't let extensions download code, so the hand detector goes along.
      for (const file of ['vision_wasm_internal.js', 'vision_wasm_internal.wasm', 'gesture_recognizer.task', 'LICENSE', 'atkinson.woff2', 'atkinson-LICENSE.txt']) {
        await cp(join(ROOT, 'src/vendor', file), join(out, 'vendor', file))
      }
    },
  },
}

export async function build({ outDir = join(ROOT, 'dist'), watch = false } = {}) {
  for (const [name, { code, pageScripts = [], files, finish, platform = 'browser' }] of Object.entries(TARGETS)) {
    const src = join(ROOT, 'src', name)
    const out = join(outDir, name)
    const copy = async () => {
      for (const file of files) await cp(join(src, file), join(out, file))
      await finish?.(out, src)
    }
    // Watching keeps the folder, so a running Claude Code or Chrome doesn't lose it.
    if (!watch) for (const file of [...[...code, ...pageScripts].map(f => f.replace(/\.ts$/, '.js')), ...files]) await rm(join(out, file), { force: true })
    for (const [format, entries] of [['esm', code], ['iife', pageScripts]]) {
      if (!entries.length) continue
      const bundler = await context({
        absWorkingDir: ROOT,
        entryPoints: entries.map(file => join(src, file)),
        outdir: out,
        outbase: src,
        bundle: true,
        external: ['*.woff2'],
        format,
        platform,
        target: 'es2023',
        charset: 'utf8',
        logLevel: 'warning',
        tsconfigRaw: '{}', // The real one needs types that Claude Code writes.
        plugins: [{ name: 'copy', setup: b => { b.onEnd(copy) } }],
      })
      if (watch) await bundler.watch()
      else {
        await bundler.rebuild()
        await bundler.dispose()
      }
    }
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const watch = process.argv.includes('--watch')
  await build({ watch })
  console.log(watch ? 'Watching src/ (restart after changing html, css or json files)' : 'Built dist/')
}
