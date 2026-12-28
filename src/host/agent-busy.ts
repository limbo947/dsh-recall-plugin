/**
 * dsh-recall-plugin — 跨会话忙态检查（P0-1 + I54 多目录）
 *
 * 预览/回退与意图恢复前确认目标目录没有运行中的 agent。旧实现只比对方
 * 会话的主目录；0.4.0 多目录工作区下 agent 还能写工作区环境的其余目录，
 * 因此对每个运行中 agent 取全部覆盖目录（主目录 + 环境其余目录）与目标
 * 目录集合求交。ctx.agents 守卫式访问，服务缺席按不忙（fail-open）。
 */

import type { Runtime } from '../types/state.js'
import type { HostContext } from '../types/dsh-contract.js'

// 路径比较归一化：Windows 大小写不敏感 + 去尾分隔符
export function normalizeWorkdir(path: string, win = process.platform === 'win32'): string {
  if (!path) return ''
  const p = String(path)
  return (win ? p.toLowerCase() : p).replace(/[\\/]+$/, '')
}

export function createAgentBusy(
  ctx: HostContext,
  rt: Pick<Runtime, 'currentDirOf' | 'rootsOfSession'>
): (sessionId: string | null, root: string | null, roots?: readonly string[]) => boolean {
  return function agentBusy(sessionId: string | null, root: string | null, roots?: readonly string[]): boolean {
    let reg = null
    try { reg = ctx.agents } catch (error) { return false } // 服务缺席按不忙（fail-open）
    if (!reg) return false
    const targets = new Set<string>()
    if (root) targets.add(normalizeWorkdir(root))
    if (Array.isArray(roots)) {
      for (const r of roots) if (r) targets.add(normalizeWorkdir(r))
    }
    try {
      if (typeof reg.list === 'function') {
        for (const agent of reg.list()) {
          if (!agent || agent.status !== 'running') continue
          // 发起会话自身的 agent（覆盖最常见场景：本会话 agent 在跑）
          if (sessionId && String(agent.id) === String(sessionId)) return true
          if (!targets.size) continue
          // 跨会话同工作区：取对方会话的全部覆盖目录（主目录 + 多目录环境
          // 其余目录），与目标目录集合求交；workingDirectory 现值优先，
          // 服务缺席回落 header.cwd（沿用 0.2.3+ 语义）
          const sess = agent.session
          if (!sess) continue
          let dirs: string[] = []
          if (typeof rt.rootsOfSession === 'function') {
            try { dirs = rt.rootsOfSession(sess) } catch (error) { dirs = [] }
          }
          if (!dirs.length) {
            const cwd = rt.currentDirOf(sess) || (sess.header && sess.header.cwd) || null
            if (cwd) dirs = [cwd]
          }
          for (const dir of dirs) {
            if (dir && targets.has(normalizeWorkdir(dir))) return true
          }
        }
        return false
      }
      if (sessionId && typeof reg.get === 'function') {
        const agent = reg.get(sessionId)
        return Boolean(agent && agent.status === 'running')
      }
    } catch (error) { /* fail-open */ }
    return false
  }
}
