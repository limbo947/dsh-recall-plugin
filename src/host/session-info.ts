/**
 * dsh-recall-plugin — 会话信息域（R2 从 index.js 拆出）
 *
 * 会话标题/消息文本的「两段式」读取：纯函数（titleFromEvents /
 * messageTextFromEvents）模块级导出供单测与工厂共用；live 快速查询
 * （liveTitleFast / liveMessageTextFast）带 apply 级跨请求缓存（sessionTitles /
 * messageTexts Map），由 createSessionInfo 工厂生产——无模块级可变状态（HMR 假设）。
 *
 * 冷会话标题/文本要 readSession 整日志解压（10 秒级），列表首屏只查 live/缓存
 * （同步、瞬时），冷数据由 Client 拿到列表后异步调 titles/messages 端点补齐。
 */

import type { SessionEvent, Session } from '../types/dsh-contract.js'

// 读 live 会话内存事件的公共形态：0.3.0-rc.4 起 Session 无 events 字段，只留
// snapshotEvents()（同步、已废弃）与 readEvents()（异步）。同步快路先探
// snapshotEvents() 与旧版 events；异步调用链在同步面缺席时再等 readEvents()。
// 都拿不到返回 null，调用方据此落磁盘/sessionQuery 降级链。
export interface LiveEventSource {
  snapshotEvents?(): readonly SessionEvent[]
  readEvents?(): Promise<readonly SessionEvent[]>
  events?: readonly SessionEvent[]
}

export function liveEventsOf(live: LiveEventSource | undefined): readonly SessionEvent[] | null {
  if (!live) return null
  if (typeof live.snapshotEvents === 'function') {
    try {
      const events = live.snapshotEvents()
      if (Array.isArray(events)) return events
    } catch (error) { /* 读取失败落旧字段与调用方降级链 */ }
  }
  return Array.isArray(live.events) ? live.events : null
}

export async function readLiveEventsOf(live: LiveEventSource | undefined): Promise<readonly SessionEvent[] | null> {
  const sync = liveEventsOf(live)
  if (sync) return sync
  if (live && typeof live.readEvents === 'function') {
    try {
      const events = await live.readEvents()
      if (Array.isArray(events)) return events
    } catch (error) { /* 读取失败落调用方降级链 */ }
  }
  return null
}

// 会话来源过滤：仅子智能体会话不拍快照（其消息是父会话的子链，不是用户对话）。
// side（侧栏对话）与 rewind（官方 rewind 插件已移除，既有会话按官方说明继续作为
// 普通会话读取）都照常拍快照——除非官方未来把 rewind 改为非普通会话语义。
export function shouldSnapshotSessionOrigin(origin: unknown): boolean {
  return origin !== 'subagent'
}

// 工厂 ctx 依赖面最小组化：本工厂只消费 sessions.get（live 快查），
// sessionQuery 冷读由 routes-manage 侧显式取用，不在此声明
export interface SessionInfoCtx {
  sessions: { get(id: string): Session | undefined }
}

export interface SessionInfoApi {
  sessionTitles: Map<string, string | null>
  messageTexts: Map<string, string | null>
  liveTitleFast(sessionId: string): string | null
  liveMessageTextFast(sessionId: string | null | undefined, messageId: string | null | undefined): string | null
}

// 从事件序列里取最新一条 session/title（倒序，标题事件通常靠后）
export function titleFromEvents(events: readonly SessionEvent[] | null | undefined): string | null {
  if (!Array.isArray(events)) return null
  const list = events as readonly SessionEvent[]
  for (let i = list.length - 1; i >= 0; i--) {
    const e = list[i]
    if (e && e.type === 'session/title' && e.data && typeof e.data.title === 'string' && e.data.title) return e.data.title
  }
  return null
}

// 从事件序列里取指定用户消息的纯文本（text 块拼接）
export function messageTextFromEvents(events: readonly SessionEvent[] | null | undefined, messageId: string | null | undefined): string | null {
  if (!Array.isArray(events) || !messageId) return null
  const list = events as readonly SessionEvent[]
  for (const e of list) {
    if (e && e.type === 'user/message' && e.data && String(e.data.id) === String(messageId)) {
      const blocks = Array.isArray(e.data.content) ? e.data.content : []
      const text = blocks
        .filter((b) => b && b.type === 'text' && typeof b.text === 'string')
        .map((b) => b.text)
        .join('')
      return text || null
    }
  }
  return null
}

export function createSessionInfo(ctx: SessionInfoCtx): SessionInfoApi {
  // 会话标题缓存：值为 null 表示「查过、确实没有」（已删除会话），同样命中缓存
  const sessionTitles = new Map()
  // 消息文本缓存：null 也缓存（避免无文本消息每次刷新重复解压冷日志）
  const messageTexts = new Map()

  function liveMessageTextFast(sessionId: string | null | undefined, messageId: string | null | undefined): string | null {
    if (!sessionId || !messageId) return null
    const key = String(sessionId) + '\u0000' + String(messageId)
    if (messageTexts.has(key)) return messageTexts.get(key)
    let text = null
    try {
      const events = liveEventsOf(ctx.sessions.get(sessionId))
      if (events) text = messageTextFromEvents(events, messageId)
    } catch (error) { text = null } // 读取抛错按无文本且不缓存（下次刷新重试）
    if (text !== null) messageTexts.set(key, text)
    return text
  }

  function liveTitleFast(sessionId: string): string | null {
    if (!sessionId) return null
    if (sessionTitles.has(sessionId)) return sessionTitles.get(sessionId)
    let t = null
    try {
      const events = liveEventsOf(ctx.sessions.get(sessionId))
      if (events) t = titleFromEvents(events)
    } catch (error) { t = null } // 读取抛错按无标题且不缓存（下次刷新重试）
    if (t !== null) sessionTitles.set(sessionId, t)
    return t
  }

  return { sessionTitles, messageTexts, liveTitleFast, liveMessageTextFast }
}
