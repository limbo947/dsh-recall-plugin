/**
 * 会话当前目录解析单测（dsh 0.2.3 `enter_worktree` 观察项）
 *
 * 官方把「会话目录」从 header 里拆了出来：`header.cwd` 是不可变的原项目，
 * `enter_worktree` / `exit_worktree` 只经 `ctx.workingDirectory.set` 提交
 * `workspace-root/change`，现值只在该服务的 projection 里。插件此前只读
 * header.cwd，工作树里的消息会把**原检出目录**快照进 store——写入与回退都
 * 不是用户正在编辑的那棵树。本文件钉四件事：
 * 1) 服务在位时按现值解析；2) 服务缺席/抛错回落 header.cwd；
 * 3) 目录再次移动后不吃旧缓存；4) 冷会话仍按持久化 header 解析。
 */

import { describe, it, expect } from 'vitest'
import { createRuntime } from '../../src/host/store.js'

function makeRuntime({ live, wd, query, sandboxRoot } = {}) {
  const services = {
    workingDirectory: wd === undefined ? null : wd,
    sessionQuery: query || null,
    sandboxPolicy: sandboxRoot ? { workspaceRoot: sandboxRoot } : null,
  }
  return createRuntime(
    {
      shell: {},
      sessions: { list: () => (live ? [live] : []), get: () => live },
      get: (name) => services[name] ?? null,
    },
    { baseExcludes: [] }
  )
}

const headerOnly = (cwd) => ({ id: 's1', header: { cwd } })

describe('resolveRoot 跟随会话当前目录（workingDirectory 服务）', () => {
  it('服务在位：返回现值（工作树），不是 header.cwd', async () => {
    const rt = makeRuntime({ live: headerOnly('/ws/repo'), wd: { get: () => '/ws/wt-fix' } })
    expect(await rt.resolveRoot('s1')).toBe('/ws/wt-fix')
  })

  it('服务缺席（旧版 dsh）：回落 header.cwd', async () => {
    const rt = makeRuntime({ live: headerOnly('/ws/repo') })
    expect(await rt.resolveRoot('s1')).toBe('/ws/repo')
  })

  it('服务抛错：回落 header.cwd，不冒泡', async () => {
    const rt = makeRuntime({ live: headerOnly('/ws/repo'), wd: { get: () => { throw new Error('inactive context') } } })
    expect(await rt.resolveRoot('s1')).toBe('/ws/repo')
  })

  it('目录再次移动：第二次解析跟到新目录（不返回缓存旧值）', async () => {
    let current = '/ws/wt-a'
    const rt = makeRuntime({ live: headerOnly('/ws/repo'), wd: { get: () => current } })
    expect(await rt.resolveRoot('s1')).toBe('/ws/wt-a')
    current = '/ws/wt-b'
    expect(await rt.resolveRoot('s1')).toBe('/ws/wt-b')
  })

  it('服务返回空串：视为不可用，回落 header.cwd', async () => {
    const rt = makeRuntime({ live: headerOnly('/ws/repo'), wd: { get: () => '' } })
    expect(await rt.resolveRoot('s1')).toBe('/ws/repo')
  })

  it('冷会话（未 live）：按持久化 header 解析', async () => {
    const rt = makeRuntime({
      live: undefined,
      wd: { get: () => '/ws/wt-fix' },
      query: { listSessions: async () => [{ header: { id: 's1', cwd: '/ws/cold' } }] },
    })
    expect(await rt.resolveRoot('s1')).toBe('/ws/cold')
  })

  it('只能回退 sandboxPolicy 时不进缓存（供后续 live 解析覆盖）', async () => {
    const rt = makeRuntime({ live: undefined, sandboxRoot: '/ws/launch' })
    expect(await rt.resolveRoot('s1')).toBe('/ws/launch')
    expect(rt.state.roots.has('s1')).toBe(false)
  })
})
