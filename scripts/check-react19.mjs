// React 19 兼容核验（npm run check:react19）
//
// 为什么需要它：dsh 0.2.3-alpha.2 起宿主换到 React 19 且不再支持 React 18，但仓库的
// devDependencies 固定在 React 18——CI 的 typecheck / test:client 只验证 18 线。若把
// devDeps 升到 19 就等于放弃对旧版 dsh 的覆盖，两头都保的办法是「按需在临时目录装
// 一份 React 19，用 paths / resolve.alias 把类型与运行时指过去跑一遍」，不动仓库依赖
// 也不动 lockfile。0.2.3-alpha.3 升级时这套手法手工跑过（tsc 0 错误、组件测试全过），
// 本脚本把它固化，升级 dsh 或改 client 后复跑一次即可。
//
// 约定：安装失败视为「跳过」（离线机器不该因此变红，与 check:dsh 的降级口径一致）；
// 类型检查或测试失败才是真红（exit 1）。

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const CACHE = path.join(os.tmpdir(), 'dsh-recall-react19')
const REACT_RANGE = '^19.3.1'
const TYPES_RANGE = '^19.3.0'
const REACT_PKGS = ['react', 'react-dom', '@types/react', '@types/react-dom']

const stripAnsi = (s) => s.replace(/\u001b\[[0-9;]*m/g, '')

/** win32 上 npm 是 .cmd 批处理，直接 execFile 会 ENOENT——与 check-dsh 同款手法：
 * 探测 npm-cli.js 用 node 直跑，失败再 shell 回退。 */
function runNpm(args, cwd, timeoutMs) {
  let cmd = 'npm'
  let argv = args
  if (process.platform === 'win32') {
    const candidates = [
      path.join(process.env.ProgramFiles || 'C:\\Program Files', 'nodejs', 'node_modules', 'npm', 'bin', 'npm-cli.js'),
      path.join(process.env.APPDATA || '', 'npm', 'node_modules', 'npm', 'bin', 'npm-cli.js'),
    ]
    const cli = candidates.find((c) => fs.existsSync(c))
    if (cli) { cmd = process.execPath; argv = [cli, ...args] }
  }
  return execFileSync(cmd, argv, {
    cwd, encoding: 'utf8', timeout: timeoutMs || 180000, shell: cmd === 'npm',
    stdio: ['ignore', 'pipe', 'pipe'],
  })
}

function installedVersions() {
  const out = {}
  for (const name of REACT_PKGS) {
    try {
      out[name] = JSON.parse(fs.readFileSync(path.join(CACHE, 'node_modules', name, 'package.json'), 'utf8')).version
    } catch {
      return null
    }
  }
  return out
}

function ensureReact19() {
  fs.mkdirSync(CACHE, { recursive: true })
  // 独立 package.json 挡住 npm 向上找到仓库根，避免污染仓库依赖
  const pkgFile = path.join(CACHE, 'package.json')
  if (!fs.existsSync(pkgFile)) {
    fs.writeFileSync(pkgFile, JSON.stringify({ name: 'dsh-recall-react19-check', private: true }, null, 2) + '\n')
  }
  const existing = installedVersions()
  if (existing && existing.react && existing.react.startsWith('19.')) return existing
  try {
    runNpm(['install', '--no-audit', '--no-fund', '--no-save', '--ignore-scripts',
      `react@${REACT_RANGE}`, `react-dom@${REACT_RANGE}`, `@types/react@${TYPES_RANGE}`, `@types/react-dom@${TYPES_RANGE}`], CACHE)
  } catch (error) {
    return { error: stripAnsi(String(error.stdout || error.message)).trim().split('\n').slice(-3).join(' | ') }
  }
  return installedVersions()
}

function writeTsconfig(mods) {
  const typesDir = path.join(CACHE, 'node_modules', '@types')
  const config = {
    extends: path.join(ROOT, 'tsconfig.json').replace(/\\/g, '/'),
    compilerOptions: {
      // NodeNext 解析：把 react 指到临时装的 @types，仓库自带的 18 类型不再参与
      baseUrl: path.join(CACHE, 'node_modules').replace(/\\/g, '/'),
      paths: {
        react: [path.join('@types', 'react').replace(/\\/g, '/')],
        'react/*': [path.join('@types', 'react', '*').replace(/\\/g, '/')],
        'react-dom': [path.join('@types', 'react-dom').replace(/\\/g, '/')],
        'react-dom/*': [path.join('@types', 'react-dom', '*').replace(/\\/g, '/')],
      },
      typeRoots: [
        path.join(ROOT, 'node_modules', '@types').replace(/\\/g, '/'),
        typesDir.replace(/\\/g, '/'),
      ],
    },
  }
  const file = path.join(CACHE, 'tsconfig.react19.json')
  fs.writeFileSync(file, JSON.stringify(config, null, 2) + '\n')
  return file
}

function aliasBlock() {
  const mods = path.join(CACHE, 'node_modules').replace(/\\/g, '/') + '/'
  return `[
      { find: /^react$/, replacement: ${JSON.stringify(mods + 'react/index.js')} },
      { find: /^react\\/(.*)$/, replacement: ${JSON.stringify(mods + 'react/')} + '$1' },
      { find: /^react-dom$/, replacement: ${JSON.stringify(mods + 'react-dom/index.js')} },
      { find: /^react-dom\\/(.*)$/, replacement: ${JSON.stringify(mods + 'react-dom/')} + '$1' },
    ]`
}

function writeVitestConfig() {
  const config = `// 由 scripts/check-react19.mjs 生成：把 react 系列别名到临时目录的 React 19
export default {
  root: ${JSON.stringify(ROOT.replace(/\\/g, '/'))},
  test: { environment: 'jsdom', include: ['tests/client/**/*.test.ts'] },
  resolve: { alias: ${aliasBlock()} },
}
`
  const file = path.join(CACHE, 'vitest.react19.config.mjs')
  fs.writeFileSync(file, config)
  return file
}

/** 反向对照：同一套别名跑一个只断言「react.version 是 19」的探针。
 * 若别名将来失效（配置形态变了），主测试仍会在 React 18 下全绿——那才是假绿。 */
function writeProbe() {
  const probe = `import { describe, expect, it } from 'vitest'
import { version } from 'react'

describe('react19 alias probe', () => {
  it('测试运行时加载的是 React 19', () => {
    expect(version.startsWith('19.')).toBe(true)
  })
})
`
  fs.writeFileSync(path.join(CACHE, 'probe.test.mjs'), probe)
  const config = `// 由 scripts/check-react19.mjs 生成：别名反向对照（root 指向缓存目录，不碰仓库文件）
export default {
  root: ${JSON.stringify(CACHE.replace(/\\/g, '/'))},
  test: { environment: 'node', include: ['probe.test.mjs'] },
  resolve: { alias: ${aliasBlock()} },
}
`
  const file = path.join(CACHE, 'vitest.probe.config.mjs')
  fs.writeFileSync(file, config)
  return file
}

function run(label, cmd, args, cwd) {
  try {
    const out = stripAnsi(String(execFileSync(cmd, args, { cwd, encoding: 'utf8', timeout: 300000, stdio: ['ignore', 'pipe', 'pipe'] })))
    return { label, ok: true, out }
  } catch (error) {
    const text = stripAnsi(`${error.stdout || ''}${error.stderr || ''}`)
    const tail = text.trim().split('\n').slice(-30).join('\n')
    return { label, ok: false, out: tail || stripAnsi(String(error.message)) }
  }
}

function main() {
  const lines = []
  let ok = true
  lines.push('[dsh-recall-plugin] React 19 兼容核验（npm run check:react19）')

  const mods = ensureReact19()
  if (!mods || mods.error) {
    // 跳过而不是失败：这条门禁依赖联网装包，离线机器上不该把仓库判红
    lines.push(`  ⚠ 无法在临时目录安装 React 19（离线？）：${(mods && mods.error) || '未知错误'}`)
    lines.push('      → 跳过本轮核验；联网后重跑 npm run check:react19')
    for (const line of lines) console.log(line)
    return
  }
  lines.push(`  · 临时依赖: react ${mods.react} / react-dom ${mods['react-dom']} / @types/react ${mods['@types/react']}（位于 ${CACHE}）`)

  const tsc = run('typecheck', process.execPath,
    [path.join(ROOT, 'node_modules', 'typescript', 'bin', 'tsc'), '--noEmit', '-p', writeTsconfig(mods)], ROOT)
  lines.push(`  ${tsc.ok ? '✓' : '✗'} typecheck（@types/react ${mods['@types/react']}）`)
  if (!tsc.ok) { ok = false; lines.push(tsc.out) }

  // 先跑反向对照：别名失效时下面的主测试会在 React 18 下全绿，先把这个假绿堵掉
  const probe = run('probe', process.execPath,
    [path.join(ROOT, 'node_modules', 'vitest', 'vitest.mjs'), 'run', '--config', writeProbe()], ROOT)
  lines.push(`  ${probe.ok ? '✓' : '✗'} 别名反向对照（断言运行时 react.version 以 19 开头）`)
  if (!probe.ok) { ok = false; lines.push(probe.out) }

  const vitest = run('test:client', process.execPath,
    [path.join(ROOT, 'node_modules', 'vitest', 'vitest.mjs'), 'run', '--config', writeVitestConfig()], ROOT)
  const summary = (vitest.out.match(/Tests\s+(\d+) passed/) || [])[1]
  lines.push(`  ${vitest.ok ? '✓' : '✗'} client 组件测试（React ${mods.react} 运行时）${summary ? `：${summary} passed` : ''}`)
  if (!vitest.ok) { ok = false; lines.push(vitest.out) }

  lines.push(ok ? '  ✔ React 19 线通过' : '  ✘ React 19 线未通过，请按上方输出修正')
  for (const line of lines) console.log(line)
  process.exitCode = ok ? 0 : 1
}

main()
