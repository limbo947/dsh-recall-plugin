/**
 * createApp 的槽注册接线测试：官方 slots 用最小桩捕获注册，不渲染宿主 UI。
 * 这里钉版本入口的双注册面，防止组件存在但装配漏接。
 */
import * as React from 'react'
import { describe, it, expect, afterEach } from 'vitest'
import { createApp } from '../../src/client/app.js'
import type { ClientContext, SlotsService } from '../../src/types/client-contract.js'
import { stubSessions, stubWorkspaces, stubUiWorkspace, renderIntoDocument } from './helpers.js'

interface CapturedRegistration {
  name: string
  id?: string
  component: unknown
}

const cleanups: Array<() => void> = []
afterEach(() => { for (const cleanup of cleanups.splice(0)) cleanup() })

function applyAppWithSlotStub(): CapturedRegistration[] {
  const registrations: CapturedRegistration[] = []
  const slots: SlotsService = {
    inject: (name, factory) => factory(),
    register: (opts, component) => {
      registrations.push({ name: opts.name, id: opts.id, component })
      return { name: opts.name }
    },
    entries: () => [],
  }
  const ctx: ClientContext = {
    slots,
    sessions: stubSessions().service,
    workspaces: stubWorkspaces().service,
    uiWorkspace: stubUiWorkspace().service,
    get: () => undefined,
  }
  createApp(React)(ctx)
  return registrations
}

describe('client 装配：版本入口注册', () => {
  it('同时注册回合操作区与会话头版本入口', () => {
    const registrations = applyAppWithSlotStub()
    const names = registrations.map((it) => it.name + ':' + String(it.id))
    expect(names).toContain('conversation.chat.assistant-actions:recall-version-pager')
    expect(names).toContain('conversation.session.header.actions:recall-version-header')
    const header = registrations.find((it) => it.name === 'conversation.session.header.actions') || null
    expect(typeof (header && header.component)).toBe('function')
  })

  it('会话头组件在无消息 DOM 时仍按显式 sessionId 渲染', async () => {
    localStorage.setItem('dsh-recall:versions:s1', JSON.stringify(['s1', 's2']))
    const registrations = applyAppWithSlotStub()
    const header = registrations.find((it) => it.name === 'conversation.session.header.actions')
    const Header = (header && header.component) as (props: { sessionId?: string }) => React.ReactNode
    const handle = await renderIntoDocument(React.createElement(Header, { sessionId: 's1' }))
    cleanups.push(handle.unmount)
    expect(handle.container.querySelectorAll('.dsh-recall-pager-btn').length).toBe(2)
  })
})

describe('client 入口 inject 声明', () => {
  it('不声明已迁到 std:timer 的旧 timer 服务键（否则 0.4.0-alpha.2+ fiber 永不激活）', async () => {
    let captured: { id: string; factory: (req: (name: string) => unknown) => { inject: string[] } } | null = null
    const prev = window.__ModuleLoader__
    window.__ModuleLoader__ = {
      load: (opts) => { captured = opts as typeof captured; return opts },
    }
    try {
      // entry.ts 在模块求值时调用 __ModuleLoader__.load 注册插件，动态导入保证桩先就位
      await import('../../src/client/entry.js')
    } finally {
      window.__ModuleLoader__ = prev
    }
    expect(captured).toBeTruthy()
    expect(captured!.id).toBe('dsh-recall-plugin')
    const plugin = captured!.factory((name) => {
      if (name === 'react') return React
      throw new Error('unexpected require: ' + name)
    })
    expect(plugin.inject).toEqual(['slots', 'sessions', 'workspaces', 'uiWorkspace'])
    expect(plugin.inject).not.toContain('timer')
    expect(plugin.inject).not.toContain('std:timer')
  })
})
