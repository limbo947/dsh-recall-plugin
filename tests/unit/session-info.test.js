/**
 * session-info.js 纯逻辑单测（R2 拆出）
 *
 * titleFromEvents / messageTextFromEvents 是「两段式」会话标题/文本补全的
 * 核心解析器，被 live 快速查询与冷会话补齐共用。钉住事件序列解析边界，
 * 避免拆 routes 时悄悄破坏标题/文本提取。
 */

import { describe, it, expect } from 'vitest'
import { titleFromEvents, messageTextFromEvents, createSessionInfo, shouldSnapshotSessionOrigin } from '../../src/host/session-info.js'

describe('titleFromEvents', () => {
  it('取最新一条 session/title', () => {
    const events = [
      { type: 'session/title', data: { title: '旧标题' } },
      { type: 'user/message', data: { id: 'm1' } },
      { type: 'session/title', data: { title: '新标题' } },
    ]
    expect(titleFromEvents(events)).toBe('新标题')
  })

  it('无标题事件/非数组/空标题返回 null', () => {
    expect(titleFromEvents([{ type: 'x' }])).toBe(null)
    expect(titleFromEvents(null)).toBe(null)
    expect(titleFromEvents([{ type: 'session/title', data: { title: '' } }])).toBe(null)
  })

  it('畸形事件跳过不抛', () => {
    expect(titleFromEvents([null, {}, { type: 'session/title' }, { type: 'session/title', data: { title: 'ok' } }])).toBe('ok')
  })
})

describe('messageTextFromEvents', () => {
  it('取指定消息的 text 块拼接文本', () => {
    const events = [
      { type: 'user/message', data: { id: 'm1', content: [{ type: 'text', text: '你好' }, { type: 'text', text: '世界' }] } },
      { type: 'user/message', data: { id: 'm2', content: [{ type: 'text', text: '另一条' }] } },
    ]
    expect(messageTextFromEvents(events, 'm1')).toBe('你好世界')
    expect(messageTextFromEvents(events, 'm2')).toBe('另一条')
  })

  it('无文本块/无消息/无 messageId 返回 null', () => {
    expect(messageTextFromEvents([{ type: 'user/message', data: { id: 'm1', content: [{ type: 'image' }] } }], 'm1')).toBe(null)
    expect(messageTextFromEvents([], 'm1')).toBe(null)
    expect(messageTextFromEvents([{ type: 'user/message', data: { id: 'm1' } }], null)).toBe(null)
  })

  it('消息 id 按字符串比较（数字 id 也可命中）', () => {
    expect(messageTextFromEvents([{ type: 'user/message', data: { id: 42, content: [{ type: 'text', text: 'x' }] } }], '42')).toBe('x')
  })
})

describe('createSessionInfo live 快速查询（0.3.0-rc.4：Session 只留 snapshotEvents()）', () => {
  const events = [
    { type: 'user/message', data: { id: 'm1', content: [{ type: 'text', text: '原文' }] } },
    { type: 'session/title', data: { title: '标题' } },
  ]
  it('session 只暴露 snapshotEvents() 时仍能取到标题与消息文本（并缓存）', () => {
    let calls = 0
    const info = createSessionInfo({
      sessions: { get: () => ({ snapshotEvents: () => { calls++; return events } }) },
    })
    expect(info.liveTitleFast('s1')).toBe('标题')
    expect(info.liveMessageTextFast('s1', 'm1')).toBe('原文')
    expect(info.liveTitleFast('s1')).toBe('标题')
    expect(info.liveMessageTextFast('s1', 'm1')).toBe('原文')
    expect(calls).toBe(2)
  })

  it('旧版只有 events 字段时仍兼容', () => {
    const info = createSessionInfo({ sessions: { get: () => ({ events }) } })
    expect(info.liveTitleFast('s1')).toBe('标题')
    expect(info.liveMessageTextFast('s1', 'm1')).toBe('原文')
  })

  it('仅暴露 readEvents()（未来删除 snapshotEvents 后的形态）→ 同步快路安全回落 null', () => {
    const info = createSessionInfo({ sessions: { get: () => ({ readEvents: async () => events }) } })
    expect(info.liveTitleFast('s1')).toBe(null)
    expect(info.liveMessageTextFast('s1', 'm1')).toBe(null)
  })
})

describe('shouldSnapshotSessionOrigin（只跳过 subagent）', () => {
  it('side / rewind / 缺省按普通会话拍快照，subagent 才跳过', () => {
    expect(shouldSnapshotSessionOrigin('subagent')).toBe(false)
    expect(shouldSnapshotSessionOrigin('side')).toBe(true)
    expect(shouldSnapshotSessionOrigin('rewind')).toBe(true)
    expect(shouldSnapshotSessionOrigin(undefined)).toBe(true)
  })
})

describe('冻结事件数组（snapshotEvents 产物）', () => {
  it('冻结事件数组（snapshotEvents 产物）可直接扫描', () => {
    const frozen = Object.freeze([{ seq: 1, type: 'user/message', data: { id: 'a' } }, { seq: 2, type: 'turn/end' }, { seq: 3, type: 'user/message', data: { id: 'b' } }])
    expect(messageTextFromEvents(Object.freeze([{ type: 'user/message', data: { id: 'a', content: [{ type: 'text', text: 'x' }] } }]), 'a')).toBe('x')
    expect(titleFromEvents(frozen)).toBe(null)
  })
})
