/**
 * I54 多目录工作区覆盖单测（dsh 0.4.0+）
 *
 * 覆盖四层：
 * 1. store 纯逻辑与 Runtime.resolveRoots/rootsOfSession（临时目录 + 假
 *    workspaceRegistry，验证官方 usableDirectories 过滤与默认环境回落）；
 * 2. snapshots 多根捕获/索引往返/合并 diff/合并回退/部分失败跳过；
 * 3. routes-core 多根 execute（安全快照、意图 roots、STALE 指纹、队列锁）；
 * 4. agent-busy、intent-journal 恢复、maintenance 多 store 清理。
 */

import { describe, it, expect, vi, afterEach } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  createRuntime, withinDir, selectUsableEnvironmentDirs, environmentIdFromEvents,
} from '../../src/host/store.js'
import {
  createSnapshots, rescueRollback, rootsOfSnapshot, combineTreeIds,
} from '../../src/host/snapshots.js'
import { createRoutesCore } from '../../src/host/routes-core.js'
import { createAgentBusy } from '../../src/host/agent-busy.js'
import { createIntentJournal } from '../../src/host/intent-journal.js'
import { createMaintenance } from '../../src/host/maintenance.js'
import * as E from '../../src/host/errors.js'

const SID = 's1'
const R1 = '/ws1'
const R2 = '/ws2'
const STORE1 = { dir: '/s1', git: '/s1/git/.git' }
const STORE2 = { dir: '/s2', git: '/s2/git/.git' }

const tempBases = []
afterEach(() => {
  for (const p of tempBases.splice(0)) {
    try { fs.rmSync(p, { recursive: true, force: true }) } catch (error) { /* 清理失败不影响断言 */ }
  }
})

describe('I54 store 纯逻辑：环境目录过滤', () => {
  it('withinDir：包含关系与相似前缀区分', () => {
    expect(withinDir('/ws', '/ws')).toBe(true)
    expect(withinDir('/ws', '/ws/a/b')).toBe(true)
    expect(withinDir('/ws', '/ws2/a')).toBe(false)
    expect(withinDir('/ws', '/other')).toBe(false)
  })

  it('environmentIdFromEvents：取日志最后一条 environment/change', () => {
    expect(environmentIdFromEvents(null)).toBe(null)
    expect(environmentIdFromEvents([
      { type: 'user/message', seq: 0, time: 1 },
      { type: 'environment/change', seq: 1, time: 2, data: { id: 'e1' } },
      { type: 'environment/change', seq: 2, time: 3, data: { id: 'e2' } },
    ])).toBe('e2')
  })

  it('selectUsableEnvironmentDirs：去重/绝对路径/物理目录/主目录排除/嵌套取外层', () => {
    const physical = {
      '/a': '/a', '/main/sub': '/main/sub', '/mainparent': '/mainparent',
      '/nested/deep': '/nested/deep', '/nested': '/nested', '/sym': '/real', '/real': '/real',
    }
    const inspect = (p) => physical[p] ?? null
    const picked = selectUsableEnvironmentDirs([
      '/a', '/a', 'relative/path', '/main/sub', '/mainparent',
      '/nested/deep', '/nested', '/missing', '/sym',
    ], ['/main'], inspect)
    expect(picked).toEqual(['/a', '/mainparent', '/nested'])
  })
})

describe('I54 Runtime.resolveRoots / rootsOfSession（真实目录 + 假 registry）', () => {
  function setup() {
    const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'recall-mr-')))
    tempBases.push(base)
    const mk = (name) => { const p = path.join(base, name); fs.mkdirSync(p, { recursive: true }); return fs.realpathSync(p) }
    const main = mk('main')
    const other = mk('other')
    const outside = mk('outside')
    const nested = mk(path.join('other', 'nested'))
    const insideMain = mk(path.join('main', 'sub'))
    const missing = path.join(base, 'missing')
    const env = {
      id: 'env1',
      resources: [
        { kind: 'dir', path: main },
        { kind: 'dir', path: other },
        { kind: 'dir', path: nested },
        { kind: 'dir', path: insideMain },
        { kind: 'dir', path: outside },
        { kind: 'dir', path: missing },
        { kind: 'file', path: mk('not-a-dir') },
      ],
    }
    const envMap = new Map([['env1', env], ['env2', { id: 'env2', resources: [{ kind: 'dir', path: main }] }]])
    const services = {}
    let liveSession = { id: SID, header: { id: SID, cwd: main }, snapshotEvents: () => [{ type: 'environment/change', seq: 0, time: 1, data: { id: 'env1' } }] }
    let defaultEnv = 'env1'
    const registry = {
      environments: { get: (id) => envMap.get(id) },
      resolveBySession: (id) => (id === SID ? { defaultEnvironmentId: defaultEnv } : undefined),
    }
    const ctx = {
      shell: {},
      sessions: { list: () => [liveSession], get: (id) => (id === SID ? liveSession : null) },
      get: (name) => {
        if (name === 'workspaceRegistry') return services.noRegistry ? null : registry
        if (name === 'workingDirectory') return { get: (s) => s && s.header && s.header.cwd }
        return null
      },
    }
    const rt = createRuntime(ctx, { baseExcludes: [] })
    return { rt, ctx, main, other, outside, nested, insideMain, missing, envMap, setLive: (s) => { liveSession = s }, setNoRegistry: (v) => { services.noRegistry = v }, setDefaultEnv: (id) => { defaultEnv = id } }
  }

  it('resolveRoots：环境其余目录按官方规则过滤（顺序保持、嵌套只留外层、排除主目录与不存在）', async () => {
    const { rt, main, other, outside } = setup()
    const roots = await rt.resolveRoots(SID)
    expect(roots[0]).toBe(main)
    expect(roots.slice(1)).toEqual([other, outside])
  })

  it('resolveRoots：日志未记录环境时回落工作区默认环境；无 registry 仅主目录', async () => {
    const { rt, setLive, setNoRegistry, main, other, outside } = setup()
    setLive({ id: SID, header: { id: SID, cwd: main }, snapshotEvents: () => [] })
    expect(await rt.resolveRoots(SID)).toEqual([main, other, outside])
    setNoRegistry(true)
    expect(await rt.resolveRoots(SID)).toEqual([main])
  })

  it('rootsOfSession：同步取主目录 + 其余目录；从环境非主目录启动的会话反向覆盖主目录', () => {
    const { rt, main, other, outside } = setup()
    const s = { id: SID, header: { id: SID, cwd: main }, snapshotEvents: () => [] }
    expect(rt.rootsOfSession(s)).toEqual([main, other, outside])
    const fromOther = { id: SID, header: { id: SID, cwd: other }, snapshotEvents: () => [] }
    const roots = rt.rootsOfSession(fromOther)
    expect(roots[0]).toBe(other)
    expect(roots).toContain(main)
    expect(roots).toContain(outside)
  })
})

function makeSnapRt(opts = {}) {
  const state = {
    snapshots: new Map(),
    snapFeedback: new Map(),
    indexLoaded: new Set(),
    indexHealthy: new Set(),
    indexTruncated: new Set(),
    stores: new Map(),
    cutSeqCache: new Map(),
    gcLastAt: new Map(),
    gcCount: new Map(),
    gitExe: opts.gitExe === undefined ? 'git-exe' : opts.gitExe,
  }
  const writes = new Map()
  const calls = { snapshot: [], diff: [], rollback: [], ensureGit: [], loadIndex: 0 }
  const stores = new Map(opts.stores || [[R1, STORE1], [R2, STORE2]])
  for (const [root, st] of stores) state.stores.set(root, st)
  const S = {
    stripBom: (t) => String(t == null ? '' : t).replace(/^\uFEFF/, ''),
    indexReadCmd: (dir) => 'READ ' + dir,
    fileReadCmd: (f) => 'FMT ' + f,
    snapshotScript: (root, store, gitExe, id) => 'SNAP ' + root + ' ' + id,
    diffScript: (root, store, gitExe, tag) => 'DIFF ' + root,
    rollbackScript: (root, store, gitExe, tag) => 'ROLLBACK ' + root,
    pruneScript: (store) => 'PRUNE ' + store.dir,
  }
  const rt = {
    state,
    isWin: false,
    scripts: S,
    writes,
    calls,
    resolveRoot: async () => opts.primary || R1,
    resolveRoots: opts.resolveRoots === undefined ? async () => [R1, R2] : opts.resolveRoots,
    resolveStore: async (root) => stores.get(root) || null,
    tryUpgradeToHome: async (root) => stores.get(root) || null,
    ensureGit: async (root, store) => { calls.ensureGit.push(root); return { ok: true, store } },
    recordError: (m) => { calls.lastError = String(m) },
    writeTextViaShell: async (file, text) => { writes.set(String(file), String(text)) },
    runShell: async (cmd) => {
      const c = String(cmd)
      if (c.indexOf('SNAP ') === 0) {
        const [, root, id] = c.split(' ')
        calls.snapshot.push({ root, id })
        if (opts.snapshotImpl) return await opts.snapshotImpl(root, id)
        return 'TREE tree-' + root + '\nSNAP_OK'
      }
      if (c.indexOf('DIFF ') === 0) {
        const root = c.slice(5)
        calls.diff.push({ root })
        if (opts.diffImpl) return await opts.diffImpl(root)
        return `${root === R1 ? 'modified\ta.txt\nadded\tb.txt' : 'restored\tc.txt'}\nTREE tree-${root}`.replace(/\r?\n/g, '\n')
      }
      if (c.indexOf('ROLLBACK ') === 0) {
        const root = c.slice(9)
        calls.rollback.push({ root })
        if (opts.rollbackImpl) return await opts.rollbackImpl(root)
        return root === R1 ? 'ROLLBACK_OK 2 1\n' : 'ROLLBACK_OK 1 0\n'
      }
      if (c.indexOf('FMT ') === 0) return ''
      return ''
    },
    runShellMeta: async (cmd) => {
      const c = String(cmd)
      if (c.indexOf('READ ') === 0) {
        calls.loadIndex++
        return { text: writes.get(c.slice(5) + '/index.json') || '', truncated: false }
      }
      return { text: '', truncated: false }
    },
  }
  return { state, rt, writes, calls }
}

describe('I54 snapshots 多根捕获/索引/diff/回退', () => {
  it('captureSnapshot：两个目录各拍一份，索引在主/其余 store 都写 roots，重启按索引还原多根', async () => {
    const { state, rt, writes, calls } = makeSnapRt()
    const snaps = createSnapshots({ sessions: { get: () => null } }, rt, { baseExcludes: [], snapshotBudgetMs: 0 })
    await snaps.captureSnapshot(SID, 'm1', 1234)

    expect(calls.snapshot).toEqual([{ root: R1, id: 'm1' }, { root: R2, id: 'm1' }])
    expect(state.snapshots.get('m1')).toEqual({ root: R1, time: 1234, sessionId: SID, roots: [R1, R2] })
    const idx1 = JSON.parse(writes.get(STORE1.dir + '/index.json'))
    const idx2 = JSON.parse(writes.get(STORE2.dir + '/index.json'))
    expect(idx1.find((e) => e.id === 'm1')).toMatchObject({ root: R1, roots: [R1, R2] })
    expect(idx2.find((e) => e.id === 'm1')).toMatchObject({ root: R1, roots: [R1, R2] })
    expect(calls.ensureGit).toEqual([R1, R2])

    // 重启：只从主 store 载入就能还原多根；再从其余目录 store 载入同一条不降级
    const fresh = makeSnapRt()
    fresh.state.stores.set(R1, STORE1)
    fresh.rt.runShellMeta = async (cmd) => ({ text: String(cmd).indexOf('READ ') === 0 ? writes.get(STORE1.dir + '/index.json') || '' : '', truncated: false })
    const snaps2 = createSnapshots({ sessions: { get: () => null } }, fresh.rt, { baseExcludes: [] })
    await snaps2.loadIndex(R1, SID)
    expect(fresh.state.snapshots.get('m1')).toMatchObject({ root: R1, roots: [R1, R2] })
    fresh.state.stores.set(R2, STORE2)
    fresh.rt.runShellMeta = async (cmd) => ({ text: String(cmd).indexOf('READ ') === 0 ? writes.get(STORE2.dir + '/index.json') || '' : '', truncated: false })
    await snaps2.loadIndex(R2, SID)
    expect(fresh.state.snapshots.get('m1')).toMatchObject({ root: R1, roots: [R1, R2] })
  })

  it('captureSnapshot：其余目录快照失败/超限只跳过该目录并记 skipped，不推翻主目录快照', async () => {
    const { state, rt } = makeSnapRt({ snapshotImpl: async (root) => (root === R2 ? 'SNAP_LIMIT bytes 999 10' : 'TREE t1\nSNAP_OK') })
    const snaps = createSnapshots({ sessions: { get: () => null } }, rt, { baseExcludes: [], snapshotBudgetMs: 0, maxWorkspaceBytes: 10, scanBudgetMs: 1000 })
    await snaps.captureSnapshot(SID, 'm1', 111)

    expect(state.snapshots.get('m1')).toEqual({ root: R1, time: 111, sessionId: SID })
    expect(state.snapFeedback.get('m1')).toEqual({ skipped: [R2] })
  })

  it('diffFor：合并各目录清单/总数/计数/树指纹，其余目录路径带绝对前缀', async () => {
    const { state, rt } = makeSnapRt()
    state.snapshots.set('m1', { root: R1, time: 1, sessionId: SID, roots: [R1, R2] })
    const snaps = createSnapshots({ sessions: { get: () => null } }, rt, { baseExcludes: [] })
    const d = await snaps.diffFor('m1')
    expect(d.total).toBe(3)
    expect(d.changes).toEqual([
      { kind: 'modified', rel: 'a.txt' },
      { kind: 'added', rel: 'b.txt' },
      { kind: 'restored', rel: R2 + '/c.txt' },
    ])
    expect(d.counts).toEqual({ modified: 1, restored: 1, added: 1 })
    expect(d.treeId).toBe(combineTreeIds(['tree-' + R1, 'tree-' + R2]))
    expect(d.truncated).toBe(false)
  })

  it('diffFor：其余目录 store 惰性解析；不可用时报错而非静默漏目录', async () => {
    const { state, rt } = makeSnapRt()
    state.snapshots.set('m1', { root: R1, time: 1, sessionId: SID, roots: [R1, R2] })
    state.stores.delete(R2)
    rt.resolveStore = async () => null
    const snaps = createSnapshots({ sessions: { get: () => null } }, rt, { baseExcludes: [] })
    await expect(snaps.diffFor('m1')).rejects.toThrow('快照存储不可用')
  })

  it('rollbackFor：逐目录回退并累加计数；其余目录失败返回 partial', async () => {
    const { state, rt, calls } = makeSnapRt()
    state.snapshots.set('m1', { root: R1, time: 1, sessionId: SID, roots: [R1, R2] })
    const snaps = createSnapshots({ sessions: { get: () => null } }, rt, { baseExcludes: [] })
    expect(await snaps.rollbackFor('m1')).toEqual({ ok: true, count: 4 })
    expect(calls.rollback).toEqual([{ root: R1 }, { root: R2 }])

    const bad = makeSnapRt({ rollbackImpl: async (root) => (root === R2 ? 'garbage' : 'ROLLBACK_OK 1 0') })
    bad.state.snapshots.set('m1', { root: R1, time: 1, sessionId: SID, roots: [R1, R2] })
    const snapsBad = createSnapshots({ sessions: { get: () => null } }, bad.rt, { baseExcludes: [] })
    const res = await snapsBad.rollbackFor('m1')
    expect(res.ok).toBe(false)
    expect(res.partial).toBe(true)
    expect(res.error).toContain(R2)
  })

  it('rootsOfSnapshot：旧条目无 roots 等价单根；combineTreeIds：任一根缺指纹返回 null', () => {
    expect(rootsOfSnapshot({ root: R1 })).toEqual([R1])
    expect(rootsOfSnapshot({ root: R1, roots: [R1, R2, R1] })).toEqual([R1, R2])
    expect(combineTreeIds(['t1'])).toBe('t1')
    expect(combineTreeIds(['t1', null])).toBe(null)
    expect(combineTreeIds([])).toBe(null)
  })

  it('rescueRollback：多目录救援逐目标 reset；失败时手动命令只列未恢复目录', async () => {
    const seen = []
    let failR2 = true
    const recordError = vi.fn()
    const res = await rescueRollback({
      runShell: async (cmd) => {
        seen.push(cmd)
        if (cmd.indexOf(R2) >= 0 && failR2) throw new Error('rescue boom')
        return 'RESCUE_OK'
      },
      scripts: { rescueScript: (root, store, gitExe, tag) => 'RESCUE ' + root + ' ' + tag },
      gitExe: 'git-exe',
      recordError,
    }, {
      root: R1, store: STORE1, safetyId: 'pre-rollback-1', safetyOk: true, rollbackError: 'boom',
      targets: [{ root: R1, store: STORE1 }, { root: R2, store: STORE2 }],
    })
    expect(seen).toHaveLength(2)
    expect(res.code).toBe(E.RECALL_ROLLBACK_FAILED)
    expect(res.message).toContain('--work-tree="' + R2 + '"')
    expect(res.message).not.toContain('--work-tree="' + R1 + '"')
    failR2 = false
    const ok = await rescueRollback({
      runShell: async () => 'RESCUE_OK',
      scripts: { rescueScript: () => 'RESCUE' },
      gitExe: 'git-exe',
      recordError,
    }, {
      root: R1, store: STORE1, safetyId: 'pre-rollback-1', safetyOk: true, rollbackError: 'boom',
      targets: [{ root: R1, store: STORE1 }, { root: R2, store: STORE2 }],
    })
    expect(ok.message).toContain('已自动恢复')
  })
})

describe('I54 routes-core 多目录 execute', () => {
  function makeDeps(opts = {}) {
    const state = {
      snapshots: new Map([['m1', { root: R1, time: 1, sessionId: SID, roots: [R1, R2] }]]),
      stores: new Map([[R1, STORE1], [R2, STORE2]]),
      gitExe: 'git-exe',
      errors: [],
    }
    const calls = { snapshot: [], begin: [], advance: [], clear: [], rollback: 0, rescue: null, enqueueMany: null, enqueueFor: 0, guard: [] }
    const deps = {
      rt: {
        state,
        recordError: (m) => state.errors.push(String(m)),
        resolveStore: async (root) => state.stores.get(root) || null,
        runShell: async (cmd) => {
          const c = String(cmd)
          if (c.indexOf('SNAP ') === 0) {
            const [, root] = c.split(' ')
            calls.snapshot.push(root)
            return 'TREE t-' + root + '\nSNAP_OK'
          }
          return ''
        },
        scripts: { snapshotScript: (root) => 'SNAP ' + root },
      },
      snaps: {
        diffFor: async () => ({ changes: [], total: 7, truncated: false, treeId: null }),
        rollbackFor: async () => { calls.rollback++; return opts.rollback || { ok: true, count: 9 } },
        resolveCutSeq: async () => 5,
        resolveStaleQueueItemIds: async () => [],
        guardStoreFormat: async (store) => { calls.guard.push(store.dir); return true },
      },
      intentJournal: {
        begin: async (store, root, fields) => { calls.begin.push({ store, root, fields }) },
        advance: async (store, phase) => { calls.advance.push({ store, phase }) },
        clear: async (store) => { calls.clear.push(store) },
        read: async () => null, file: () => '/s1/recall-intent.json', recover: async () => false,
      },
      state,
      cfg: { baseExcludes: [] },
      supported: true,
      enqueueFor: (_root, task) => { calls.enqueueFor++; return task() },
      enqueueMany: (roots, task) => { calls.enqueueMany = roots.slice(); return task() },
      agentBusy: (_sid, _root, roots) => { calls.busyRoots = roots; return Boolean(opts.busy) },
      rescueRollback: async (_d, o) => { calls.rescue = o; return { ok: false, code: E.RECALL_ROLLBACK_FAILED, message: 'rescue' } },
      E,
    }
    return { deps, state, calls }
  }

  it('execute both：锁全部目录、逐目录安全快照、意图带 roots、STALE 指纹为合并值', async () => {
    const { deps, calls } = makeDeps()
    const routes = createRoutesCore(deps)
    const previewTree = combineTreeIds(['t-' + R1, 't-' + R2])
    const res = await routes.execute({ messageId: 'm1', previewTreeId: previewTree, sessionId: SID })
    expect(res.ok).toBe(true)
    expect(res.count).toBe(9)
    expect(calls.enqueueMany).toEqual([R1, R2])
    expect(calls.enqueueFor).toBe(0)
    expect(calls.snapshot).toEqual([R1, R2])
    expect(calls.begin[0].root).toBe(R1)
    expect(calls.begin[0].fields.roots).toEqual([R1, R2])
    expect(calls.rollback).toBe(1)
    expect(calls.clear.length).toBe(1)
  })

  it('execute both：预览后任一目录变化（合并指纹不符）→ STALE，不进入回退', async () => {
    const { deps, calls } = makeDeps()
    const routes = createRoutesCore(deps)
    const res = await routes.execute({ messageId: 'm1', previewTreeId: combineTreeIds(['t-' + R1, 't-other']), sessionId: SID })
    expect(res.ok).toBe(false)
    expect(res.code).toBe(E.RECALL_STALE)
    expect(calls.rollback).toBe(0)
  })

  it('execute both：其余目录 store 格式拒写 → FORMAT_BLOCKED，零安全快照', async () => {
    const { deps, calls } = makeDeps()
    deps.snaps.guardStoreFormat = async (store) => store.dir !== STORE2.dir
    const routes = createRoutesCore(deps)
    const res = await routes.execute({ messageId: 'm1' })
    expect(res.ok).toBe(false)
    expect(res.code).toBe(E.RECALL_FORMAT_BLOCKED)
    expect(calls.snapshot).toEqual([])
  })

  it('execute both：回退失败时 rescue 收到全部目标目录', async () => {
    const { deps, calls } = makeDeps({ rollback: { ok: false, partial: true, error: 'bad' } })
    const routes = createRoutesCore(deps)
    const res = await routes.execute({ messageId: 'm1' })
    expect(res.ok).toBe(false)
    expect(calls.rescue.targets).toEqual([{ root: R1, store: STORE1 }, { root: R2, store: STORE2 }])
  })

  it('preview：agentBusy 收到多目录清单；队列锁全部目录', async () => {
    const { deps, calls } = makeDeps()
    const routes = createRoutesCore(deps)
    const res = await routes.preview({ messageId: 'm1', sessionId: SID })
    expect(res.ok).toBe(true)
    expect(calls.busyRoots).toEqual([R1, R2])
    expect(calls.enqueueMany).toEqual([R1, R2])
  })
})

describe('I54 agentBusy：跨会话覆盖其余目录', () => {
  function setup(agents, rootsOfSession) {
    const ctx = { agents: { list: () => agents } }
    const rt = { rootsOfSession, currentDirOf: (s) => s && s.header && s.header.cwd }
    return createAgentBusy(ctx, rt)
  }

  it('运行中 agent 的其余目录命中目标目录 → busy；只看主目录会漏判的场景被覆盖', () => {
    const busy = setup([{ id: 'a1', status: 'running', session: { id: 's2', header: { cwd: '/wsA' } } }], () => ['/wsA', R2])
    expect(busy(null, R1, [R2])).toBe(true)
    expect(busy(null, R1, ['/wsB'])).toBe(false)
    expect(busy(null, '/wsA')).toBe(true)
    expect(busy('a1', null)).toBe(true)
  })

  it('非 running 忽略；rootsOfSession 缺席回落 currentDirOf/header.cwd', () => {
    const rt = { currentDirOf: (s) => s && s.header && s.header.cwd }
    const ctx = { agents: { list: () => [
      { id: 'a-idle', status: 'idle', session: { header: { cwd: R1 } } },
      { id: 'a-run', status: 'running', session: { header: { cwd: R1 } } },
    ] } }
    const busy = createAgentBusy(ctx, rt)
    expect(busy(null, R1)).toBe(true)
    expect(busy(null, R2)).toBe(false)
  })
})

describe('I54 intent-journal：多目录记录与恢复', () => {
  it('begin 写入 roots；read/advance 保留；recover 把全部目录交给 bus 与 reset', async () => {
    const files = new Map()
    const calls = { busyRoots: null, resetArgs: null, errors: [] }
    const journal = createIntentJournal({
      runShell: async (cmd) => (String(cmd).startsWith('CAT ') ? files.get(String(cmd).slice(4)) ?? '' : ''),
      writeTextViaShell: async (file, text) => { files.set(String(file), String(text)) },
      scripts: { stripBom: (t) => String(t ?? ''), fileReadCmd: (f) => 'CAT ' + f },
      isWin: false,
      recordError: (m) => calls.errors.push(String(m)),
      workspaceMatchesTag: async () => false,
      resetToSafety: async (store, safetyId, root, roots) => { calls.resetArgs = { safetyId, root, roots }; return true },
      agentBusy: (root, roots) => { calls.busyRoots = { root, roots }; return false },
    })
    await journal.begin(STORE1, R1, { messageId: 'm1', safetyId: 'pre-rollback-1', safetyOk: true, roots: [R1, R2] })
    const onDisk = JSON.parse(files.get('/s1/recall-intent.json'))
    expect(onDisk.roots).toEqual([R1, R2])
    expect((await journal.read(STORE1)).roots).toEqual([R1, R2])
    await journal.advance(STORE1, 'rescue')
    expect(JSON.parse(files.get('/s1/recall-intent.json')).roots).toEqual([R1, R2])

    expect(await journal.recover(STORE1)).toBe(true)
    expect(calls.busyRoots).toEqual({ root: R1, roots: [R1, R2] })
    expect(calls.resetArgs).toEqual({ safetyId: 'pre-rollback-1', root: R1, roots: [R1, R2] })
  })

  it('begin 单根不写 roots 字段（旧形状逐字不变）', async () => {
    const files = new Map()
    const journal = createIntentJournal({
      runShell: async (cmd) => (String(cmd).startsWith('CAT ') ? files.get(String(cmd).slice(4)) ?? '' : ''),
      writeTextViaShell: async (file, text) => { files.set(String(file), String(text)) },
      scripts: { stripBom: (t) => String(t ?? ''), fileReadCmd: (f) => 'CAT ' + f },
      isWin: false, recordError: () => {}, workspaceMatchesTag: async () => false,
      resetToSafety: async () => true, agentBusy: () => false,
    })
    await journal.begin(STORE1, R1, { messageId: 'm1', safetyId: 'pre-rollback-1', safetyOk: true })
    expect(Object.prototype.hasOwnProperty.call(JSON.parse(files.get('/s1/recall-intent.json')), 'roots')).toBe(false)
  })
})

describe('I54 maintenance：多目录清理覆盖全部 store', () => {
  function setup() {
    const state = {
      snapshots: new Map(),
      stores: new Map([[R1, STORE1], [R2, STORE2]]),
      gitExe: 'git-exe',
      gcLastAt: new Map(),
      gcCount: new Map(),
    }
    const purges = []
    const saved = []
    const rt = {
      state,
      resolveStore: async (root) => state.stores.get(root) || null,
      runShell: async (cmd) => { purges.push(String(cmd)); return '' },
      scripts: { purgeTagsScript: (store, git, tags) => 'PURGE ' + store.dir + ' ' + tags.join(','), gcScript: () => 'GC' },
      recordError: () => {},
    }
    const snaps = { saveIndex: async (root) => { saved.push(root) }, guardStoreFormat: async () => true }
    const ctx = { sessions: { get: () => null }, get: () => null }
    const maint = createMaintenance(ctx, rt, snaps, { maxSnapshotsPerWorkspace: 1, retentionDays: 1 })
    return { state, maint, purges, saved }
  }

  it('enforceLimits：多目录过期快照在主/其余 store 都删 tag 并重写索引', async () => {
    const { state, maint, purges, saved } = setup()
    state.snapshots.set('old', { root: R1, time: 1, sessionId: SID, roots: [R1, R2] })
    state.snapshots.set('new', { root: R1, time: 2, sessionId: SID, roots: [R1, R2] })
    const dropped = await maint.enforceLimits()
    expect(dropped).toBe(1)
    expect(purges).toHaveLength(2)
    expect(purges.some((p) => p.indexOf('/s1') >= 0 && p.indexOf('snap-old') >= 0)).toBe(true)
    expect(purges.some((p) => p.indexOf('/s2') >= 0 && p.indexOf('snap-old') >= 0)).toBe(true)
    expect(state.snapshots.has('old')).toBe(false)
    expect(state.snapshots.has('new')).toBe(true)
    expect(saved).toEqual([R1, R2])
  })

  it('enforceRetention：多目录过期快照同样清全部 store', async () => {
    const { state, maint, purges, saved } = setup()
    state.snapshots.set('exp', { root: R1, time: 1, sessionId: SID, roots: [R1, R2] })
    const dropped = await maint.enforceRetention()
    expect(dropped).toBe(1)
    expect(purges).toHaveLength(2)
    expect(saved).toEqual([R1, R2])
  })
})
