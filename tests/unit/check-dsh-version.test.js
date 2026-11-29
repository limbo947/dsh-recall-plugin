/**
 * P2-5 dsh 版本巡检脚本 — 纯函数单测（进 npm test，CI 同跑）
 *
 * 钉住 scripts/check-dsh-version.mjs 的语义：版本解析/比较、^~/精确范围
 * 匹配（含 prerelease）、报告组装（各差异分支的文案与 exit code）。
 * IO 胶水（npm 子进程、全局树探测）不在单测范围——与其他模块一致，
 * 环境相关逻辑靠真实运行验证。
 */

import { describe, it, expect } from 'vitest'
import {
  parseVersion, compareVersions, parseRange, parseRangeSet, satisfiesRange,
  buildReport, parseMirrorVersion, parseContractVersion, newestVersion,
} from '../../scripts/check-dsh-version.mjs'

describe('parseVersion', () => {
  it('解析正式版与 rc 预发布版', () => {
    expect(parseVersion('0.1.1-rc.2')).toEqual({ major: 0, minor: 1, patch: 1, pre: 'rc.2' })
    expect(parseVersion('1.2.3')).toEqual({ major: 1, minor: 2, patch: 3, pre: null })
    expect(parseVersion('v1.2.3')).toEqual({ major: 1, minor: 2, patch: 3, pre: null })
    expect(parseVersion('0.1.1-alpha.1.beta')).toEqual({ major: 0, minor: 1, patch: 1, pre: 'alpha.1.beta' })
  })

  it('非法输入返回 null（不抛错）', () => {
    for (const bad of ['1.2', 'x.y.z', '', null, undefined, '1.2.3.4', 'latest']) {
      expect(parseVersion(bad), JSON.stringify(bad)).toBeNull()
    }
  })
})

describe('compareVersions', () => {
  it('按 major/minor/patch 递增比较', () => {
    expect(compareVersions(parseVersion('1.0.0'), parseVersion('1.0.1'))).toBeLessThan(0)
    expect(compareVersions(parseVersion('0.2.0'), parseVersion('0.10.0'))).toBeLessThan(0)
    expect(compareVersions(parseVersion('2.0.0'), parseVersion('1.9.9'))).toBeGreaterThan(0)
    expect(compareVersions(parseVersion('1.2.3'), parseVersion('1.2.3'))).toBe(0)
  })

  it('正式版大于同序号的预发布版', () => {
    expect(compareVersions(parseVersion('0.1.1'), parseVersion('0.1.1-rc.2'))).toBeGreaterThan(0)
    expect(compareVersions(parseVersion('0.1.1-rc.2'), parseVersion('0.1.1'))).toBeLessThan(0)
  })

  it('prerelease 标识符：数字段按数值、数字 < 非数字', () => {
    expect(compareVersions(parseVersion('1.0.0-rc.10'), parseVersion('1.0.0-rc.2'))).toBeGreaterThan(0)
    expect(compareVersions(parseVersion('1.0.0-rc.2'), parseVersion('1.0.0-rc.2'))).toBe(0)
    expect(compareVersions(parseVersion('1.0.0-1'), parseVersion('1.0.0-alpha'))).toBeLessThan(0)
    expect(compareVersions(parseVersion('1.0.0-rc.2'), parseVersion('1.0.0-rc.2.1'))).toBeLessThan(0)
  })
})

describe('parseRange', () => {
  it('解析 ^ / ~ / 精确 三种形态', () => {
    expect(parseRange('^0.1.1-rc.2')).toEqual({ op: '^', base: { major: 0, minor: 1, patch: 1, pre: 'rc.2' } })
    expect(parseRange('~1.2.3')).toEqual({ op: '~', base: { major: 1, minor: 2, patch: 3, pre: null } })
    expect(parseRange('1.2.3')).toEqual({ op: '=', base: { major: 1, minor: 2, patch: 3, pre: null } })
  })

  it('解析复合区间 >=x.y.z <x.y.z（含 prerelease 与 v 前缀）', () => {
    const r = parseRange('>=0.1.1-rc.2 <0.2.0')
    expect(r).toEqual({
      op: 'compound',
      lower: { major: 0, minor: 1, patch: 1, pre: 'rc.2' },
      upper: { major: 0, minor: 2, patch: 0, pre: null },
      upperInclusive: false,
    })
    // 前后空白、v 前缀、prerelease 上限也识别
    expect(parseRange('  >=v0.1.1-rc.2  <v0.2.0-alpha.1  ')).toEqual({
      op: 'compound',
      lower: { major: 0, minor: 1, patch: 1, pre: 'rc.2' },
      upper: { major: 0, minor: 2, patch: 0, pre: 'alpha.1' },
      upperInclusive: false,
    })
  })

  it('复合区间 <= 上限：默认不含转含，窗口顶精确含入 prerelease', () => {
    const r = parseRange('>=0.1.1-rc.2 <=0.1.3-alpha.1')
    expect(r).toEqual({
      op: 'compound',
      lower: { major: 0, minor: 1, patch: 1, pre: 'rc.2' },
      upper: { major: 0, minor: 1, patch: 3, pre: 'alpha.1' },
      upperInclusive: true,
    })
  })

  it('不支持的范围形态返回 null（fail-open）', () => {
    // 单条 >= 不带 < / <=、孤立 <=、反向或三段叠加都是失败：区间语义要求
    // lower >= 与 upper < / <= 成对出现且顺序正确
    for (const bad of ['>=1.0.0', '<=1.0.0', '*', '^1.2', '1.2.x', '1.x', 'latest', '', null, '<0.2.0 >=0.1.0', '>=0.1.0 >=0.2.0', '>=0.1.0 <0.2.0 <0.3.0']) {
      expect(parseRange(bad), JSON.stringify(bad)).toBeNull()
    }
  })
})

describe('parseRangeSet', () => {
  it('单条范围返回单段', () => {
    expect(parseRangeSet('^0.1.1-rc.2')).toHaveLength(1)
    expect(parseRangeSet('>=0.1.1-rc.2 <0.2.0')[0].op).toBe('compound')
  })

  it('|| 并成多段：各段独立解析，空白环绕容忍', () => {
    const set = parseRangeSet('>=0.1.1-rc.2 <=0.1.3-alpha.1 || >=0.1.2-alpha.1 <=0.1.3-alpha.1 || 0.1.3-alpha.1')
    expect(set).toHaveLength(3)
    expect(set[0].upperInclusive).toBe(true)
    expect(set[2].op).toBe('=')
  })

  it('无法解析的段被丢弃；整条全无法解析返回 []（fail-open）', () => {
    expect(parseRangeSet('>=1.0.0 || ^1.2.3')).toHaveLength(1)
    expect(parseRangeSet('abc || **')).toEqual([])
    expect(parseRangeSet('')).toEqual([])
    expect(parseRangeSet(null)).toEqual([])
  })
})

describe('satisfiesRange', () => {
  it('^0.1.1-rc.2：锁 0.x 次版本线，下限含 rc 预发布', () => {
    expect(satisfiesRange('0.1.1-rc.2', '^0.1.1-rc.2')).toBe(true) // 等于下限
    expect(satisfiesRange('0.1.1', '^0.1.1-rc.2')).toBe(true) // 正式版大于 rc
    expect(satisfiesRange('0.1.9', '^0.1.1-rc.2')).toBe(true)
    expect(satisfiesRange('0.1.1-rc.1', '^0.1.1-rc.2')).toBe(false) // 早于下限
    expect(satisfiesRange('0.2.0', '^0.1.1-rc.2')).toBe(false) // 越 minor 上界
  })

  it('^ 语义：主版本 >0 锁主版本，^0.0.x 锁补丁', () => {
    expect(satisfiesRange('1.2.4', '^1.2.3')).toBe(true)
    expect(satisfiesRange('1.9.9', '^1.2.3')).toBe(true)
    expect(satisfiesRange('2.0.0', '^1.2.3')).toBe(false)
    expect(satisfiesRange('0.0.3', '^0.0.3')).toBe(true)
    expect(satisfiesRange('0.0.4', '^0.0.3')).toBe(false)
  })

  it('~ 锁次版本、精确匹配', () => {
    expect(satisfiesRange('1.2.9', '~1.2.3')).toBe(true)
    expect(satisfiesRange('1.3.0', '~1.2.3')).toBe(false)
    expect(satisfiesRange('1.2.3', '1.2.3')).toBe(true)
    expect(satisfiesRange('1.2.4', '1.2.3')).toBe(false)
  })

  it('复合区间 >=x <y：下含上不含；prerelease 需同 tuple 门槛（npm 实况）', () => {
    const r = '>=0.1.1-rc.2 <0.2.0'
    expect(satisfiesRange('0.1.1-rc.2', r)).toBe(true)   // 等于下限，同 tuple 门槛放行
    expect(satisfiesRange('0.1.1-rc.1', r)).toBe(false)  // 早于下限
    expect(satisfiesRange('0.1.9', r)).toBe(true)        // 中段正式版（无门槛限制）
    expect(satisfiesRange('0.1.2', r)).toBe(true)        // 0.1.2 正式版同样放行
    // prerelease 门槛（node-semver 实测）：0.1.2-alpha.4 tuple=(0,1,2)，本区间
    // 只有 (0,1,1) lower 与 (0,2,0) upper 带 prerelease → 不放行；0.2.0-alpha.1
    // 同理被 upper（tuple 相同但 upper 自身 pre=null）拒之门外——曾误测为 true
    expect(satisfiesRange('0.1.2-alpha.4', r)).toBe(false)
    expect(satisfiesRange('0.2.0-alpha.1', r)).toBe(false)
    expect(satisfiesRange('0.2.0', r)).toBe(false)       // 触上界
    expect(satisfiesRange('v0.1.5', r)).toBe(true)       // v 前缀
  })

  it('DSH-Store 兼容窗口（0.1.1-rc.2 ～ 0.1.3-alpha.1，逐 tuple OR）：全目标命中、未验证线拒绝', () => {
    const window = '>=0.1.1-rc.2 <=0.1.3-alpha.1 || >=0.1.2-alpha.1 <=0.1.3-alpha.1 || >=0.1.3-alpha.1 <=0.1.3-alpha.1'
    // 声明的兼容版本全命中
    expect(satisfiesRange('0.1.1-rc.2', window)).toBe(true)
    expect(satisfiesRange('0.1.2-alpha.1', window)).toBe(true)
    expect(satisfiesRange('0.1.2-alpha.4', window)).toBe(true)
    expect(satisfiesRange('0.1.2-rc.1', window)).toBe(true)
    expect(satisfiesRange('0.1.3-alpha.1', window)).toBe(true)
    // 窗口内顺带放行（>=0.1.2-alpha.1 段含同 tuple prerelease 比较器）
    expect(satisfiesRange('0.1.2', window)).toBe(true)
    // 窗口外拒绝：下界前、窗口顶之后、0.2.0 全线
    expect(satisfiesRange('0.1.1-rc.1', window)).toBe(false)
    expect(satisfiesRange('0.1.3-rc.1', window)).toBe(false)
    expect(satisfiesRange('0.1.3', window)).toBe(false)
    expect(satisfiesRange('0.1.5', window)).toBe(false)
    expect(satisfiesRange('0.2.0', window)).toBe(false)
    expect(satisfiesRange('0.2.0-alpha.1', window)).toBe(false)
  })

  it('单段长区间写不全 prerelease 窗口：0.1.2-alpha.x 被门槛拒绝（改回单段会复发）', () => {
    // 防回归：把窗口并回单段长区间（如误以为 <=0.1.3-alpha.1 即覆盖 0.1.2 线），
    // prerelease 门槛会让 0.1.2-alpha.4 判定越界——与 node-semver/npm install 一致
    const single = '>=0.1.1-rc.2 <=0.1.3-alpha.1'
    expect(satisfiesRange('0.1.2-alpha.4', single)).toBe(false)
    expect(satisfiesRange('0.1.1-rc.2', single)).toBe(true)
  })

  it('非法输入/不支持范围返回 null（fail-open）', () => {
    expect(satisfiesRange('abc', '^1.0.0')).toBeNull()
    expect(satisfiesRange('1.0.0', '>=1.0.0')).toBeNull()
  })
})

describe('parseMirrorVersion', () => {
  it('从 README 头部文本提取归档 dsh 版本（冒号中英文均识别）', () => {
    const text = [
      '# 官方文档镜像（reference）',
      '> 归档日期：2026-08-25，对应 deepseek-harness 仓库 master 分支 docs/ 目录。',
      '> 归档 dsh 版本：0.1.1-rc.2（npm run check:dsh 的漂移比对基准）',
    ].join('\n')
    expect(parseMirrorVersion(text)).toBe('0.1.1-rc.2')
    expect(parseMirrorVersion(text.replace('版本：', '版本:'))).toBe('0.1.1-rc.2')
  })

  it('字段缺失/非法输入返回 null（不抛错）', () => {
    expect(parseMirrorVersion('# 无版本字段的文本')).toBeNull()
    expect(parseMirrorVersion('')).toBeNull()
    expect(parseMirrorVersion(null)).toBeNull()
    expect(parseMirrorVersion(undefined)).toBeNull()
  })
})

describe('parseContractVersion', () => {
  it('从 dsh-contract.md 头部文本提取对应版本（双星号包裹 + dsh 前缀）', () => {
    const text = [
      '# DSH 契约文档（dsh-contract）',
      '> * 对应版本：**dsh 0.1.2-alpha.2**（tag `dsh-v0.1.2-alpha.2`，commit `0a53fb5`）',
    ].join('\n')
    expect(parseContractVersion(text)).toBe('0.1.2-alpha.2')
  })

  it('冒号中英文均识别、版本号后无多余字符', () => {
    const text = '> * 对应版本: **dsh 0.1.1-rc.2**（tag `dsh-v0.1.1-rc.2`）'
    expect(parseContractVersion(text)).toBe('0.1.1-rc.2')
  })

  it('字段缺失/非法输入返回 null（不抛错）', () => {
    expect(parseContractVersion('# 无对应版本字段的文本')).toBeNull()
    expect(parseContractVersion('')).toBeNull()
    expect(parseContractVersion('> * 对应版本：**dshell 0.1.0**')).toBeNull()
    expect(parseContractVersion(null)).toBeNull()
    expect(parseContractVersion(undefined)).toBeNull()
  })
})

describe('buildReport', () => {
  const peers = [{ name: '@deepseek-ai/dsh-shell', range: '^0.1.1-rc.2', installed: '0.1.1-rc.2' }]

  it('全部一致：exit 0 且无差异标记', () => {
    const r = buildReport({ local: '0.1.1-rc.2', mirror: '0.1.1-rc.2', contract: '0.1.1-rc.2', latest: '0.1.1-rc.2', peers })
    expect(r.ok).toBe(true)
    expect(r.exitCode).toBe(0)
    expect(r.lines.join('\n')).toContain('全部一致')
    expect(r.lines.join('\n')).not.toMatch(/[⚠✗✘]/)
  })

  it('镜像漂移：本地 ≠ reference 记录，输出重拉提醒并 exit 1', () => {
    const r = buildReport({ local: '0.1.2', mirror: '0.1.1-rc.2', contract: '0.1.1-rc.2', latest: '0.1.1-rc.2', peers })
    expect(r.ok).toBe(false)
    expect(r.exitCode).toBe(1)
    expect(r.lines.join('\n')).toContain('镜像漂移')
    expect(r.lines.join('\n')).toContain('重拉 docs/reference/ 镜像')
  })

  it('peer 越界：npm 最新 dsh 超出 peer 范围，输出扩范围提醒并 exit 1', () => {
    const r = buildReport({ local: '0.1.1-rc.2', mirror: '0.1.1-rc.2', contract: '0.1.1-rc.2', latest: '0.2.0', peers })
    expect(r.ok).toBe(false)
    expect(r.exitCode).toBe(1)
    expect(r.lines.join('\n')).toContain('不覆盖 npm 最新 dsh 0.2.0')
    expect(r.lines.join('\n')).toContain('扩 peer 范围')
  })

  it('本地实装版本越界：按子包报 ✗', () => {
    const bad = [{ name: '@deepseek-ai/dsh-shell', range: '^0.1.1-rc.2', installed: '0.2.0' }]
    const r = buildReport({ local: '0.1.1-rc.2', mirror: '0.1.1-rc.2', contract: '0.1.1-rc.2', latest: '0.1.1-rc.2', peers: bad })
    expect(r.ok).toBe(false)
    expect(r.lines.join('\n')).toContain('本地已装 0.2.0 不在 peer 范围')
  })

  it('peer 包未装于全局/profile 树：跳过实装校验，不算差异', () => {
    const uninstalled = [{ name: '@deepseek-ai/dsh-settings', range: '^0.1.1-rc.2', installed: null }]
    const r = buildReport({ local: '0.1.1-rc.2', mirror: '0.1.1-rc.2', contract: '0.1.1-rc.2', latest: '0.1.1-rc.2', peers: uninstalled })
    expect(r.ok).toBe(true)
    expect(r.lines.join('\n')).toContain('跳过实装校验')
  })

  it('无法解析的范围：警告并跳过，不误报差异', () => {
    const weird = [{ name: '@deepseek-ai/x', range: '>=1.0.0', installed: '1.2.3' }]
    const r = buildReport({ local: '0.1.1-rc.2', mirror: '0.1.1-rc.2', contract: '0.1.1-rc.2', latest: '0.1.1-rc.2', peers: weird })
    expect(r.ok).toBe(true)
    expect(r.lines.join('\n')).toContain('无法解析')
  })

  it('OR 窗口（0.1.1-rc.2 ～ 0.1.3-alpha.1）不误报"无法解析"且 prerelease 实装命中', () => {
    // 现状：peer 范围是逐 tuple OR 窗口，早期解析器只认 ^/~ 精确/单段会报警
    const window = [
      { name: '@deepseek-ai/dsh-shell', range: '>=0.1.1-rc.2 <=0.1.3-alpha.1 || >=0.1.2-alpha.1 <=0.1.3-alpha.1 || >=0.1.3-alpha.1 <=0.1.3-alpha.1', installed: '0.1.2-rc.1' },
      { name: '@deepseek-ai/dsh-settings', range: '>=0.1.1-rc.2 <=0.1.3-alpha.1 || >=0.1.2-alpha.1 <=0.1.3-alpha.1 || >=0.1.3-alpha.1 <=0.1.3-alpha.1', installed: null },
    ]
    const r = buildReport({ local: '0.1.3-alpha.1', mirror: '0.1.3-alpha.1', contract: '0.1.3-alpha.1', latest: '0.1.3-alpha.1', peers: window })
    expect(r.ok).toBe(true)
    expect(r.lines.join('\n')).not.toContain('无法解析')
    expect(r.lines.join('\n')).toContain('0.1.2-rc.1 在范围内')
    expect(r.lines.join('\n')).toContain('跳过实装校验')
  })

  it('窗口顶之外的最新版：报越界并 exit 1（未验证线必须拦）', () => {
    // npm 已发 0.1.4-alpha.1（未核验）：peer 窗口顶 0.1.3-alpha.1 必须报越界
    const windowPeer = [{ name: '@deepseek-ai/dsh-shell', range: '>=0.1.1-rc.2 <=0.1.3-alpha.1 || >=0.1.2-alpha.1 <=0.1.3-alpha.1 || >=0.1.3-alpha.1 <=0.1.3-alpha.1', installed: '0.1.3-alpha.1' }]
    const r = buildReport({ local: '0.1.3-alpha.1', mirror: '0.1.3-alpha.1', contract: '0.1.3-alpha.1', latest: '0.1.4-alpha.1', peers: windowPeer })
    expect(r.ok).toBe(false)
    expect(r.exitCode).toBe(1)
    expect(r.lines.join('\n')).toContain('不覆盖 npm 最新 dsh 0.1.4-alpha.1')
  })

  it('单段长区间 peer 对 prerelease 实装判越界：门槛防回归', () => {
    // 若有人把窗口误并回单段 >=x <=y（upperInclusive），0.1.2-alpha.4 必须按 npm
    // 语义判越界而不是被宽松放行——本用例是「假修复复发」的哨兵
    const single = [{ name: '@deepseek-ai/dsh-shell', range: '>=0.1.1-rc.2 <=0.1.3-alpha.1', installed: '0.1.2-alpha.4' }]
    const r = buildReport({ local: '0.1.3-alpha.1', mirror: '0.1.3-alpha.1', contract: '0.1.3-alpha.1', latest: '0.1.3-alpha.1', peers: single })
    expect(r.ok).toBe(false)
    expect(r.lines.join('\n')).toContain('本地已装 0.1.2-alpha.4 不在 peer 范围')
  })

  it('非 dsh 线 peer（cordis/schemastery 独立版本线）：不做 npm 最新对比，仅本地实装校验', () => {
    // dsh 主包 0.1.1-rc.2 与 cordis ^4.0.1 是两套版本线，用主包版本号比对
    // 会永远误报越界——必须跳过 latest 对比
    const cordis = [{ name: '@deepseek-ai/cordis', range: '^4.0.1', installed: '4.1.0' }]
    const r = buildReport({ local: '0.1.1-rc.2', mirror: '0.1.1-rc.2', contract: '0.1.1-rc.2', latest: '0.1.1-rc.2', peers: cordis })
    expect(r.ok).toBe(true)
    expect(r.lines.join('\n')).not.toContain('不覆盖 npm 最新')
    expect(r.lines.join('\n')).toContain('4.1.0 在范围内')
  })

  it('找不到本地 dsh：✗ 且 exit 1', () => {
    const r = buildReport({ local: null, mirror: '0.1.1-rc.2', contract: '0.1.1-rc.2', latest: '0.1.1-rc.2', peers: [] })
    expect(r.ok).toBe(false)
    expect(r.lines.join('\n')).toContain('未找到本地已装 dsh')
  })

  it('reference 未记录归档版本：⚠ 提醒且 exit 1（无法确认一致）', () => {
    const r = buildReport({ local: '0.1.1-rc.2', mirror: null, contract: '0.1.1-rc.2', latest: '0.1.1-rc.2', peers: [] })
    expect(r.ok).toBe(false)
    expect(r.lines.join('\n')).toContain('未记录「归档 dsh 版本」')
  })

  it('npm 最新获取失败（离线）：降级为仅本地比对，不误报差异', () => {
    const r = buildReport({ local: '0.1.1-rc.2', mirror: '0.1.1-rc.2', contract: '0.1.1-rc.2', latest: null, peers: [] })
    expect(r.ok).toBe(true)
    expect(r.lines.join('\n')).toContain('无法获取 npm 最新 dsh')
  })

  it('npm 最新版比本地新：提示可升级（不 fail，镜像基准由漂移层捕获）', () => {
    const r = buildReport({ local: '0.1.1-rc.2', mirror: '0.1.1-rc.2', contract: '0.1.1-rc.2', latest: '0.1.2', peers })
    expect(r.ok).toBe(true)
    expect(r.lines.join('\n')).toContain('npm 最新 dsh 0.1.2 > 本地 0.1.1-rc.2')
  })

  it('契约文档漂移：本地 dsh ≠ dsh-contract.md 记录，输出重核提醒并 exit 1', () => {
    const r = buildReport({ local: '0.1.2', mirror: '0.1.1-rc.2', contract: '0.1.1-rc.2', latest: '0.1.1-rc.2', peers })
    expect(r.ok).toBe(false)
    expect(r.exitCode).toBe(1)
    expect(r.lines.join('\n')).toContain('契约文档漂移')
    expect(r.lines.join('\n')).toContain('按 docs/dsh-contract.md 第七节指引重核契约')
  })

  it('契约文档未记录对应版本：⚠ 提醒且 exit 1（升级后须按第七节补写）', () => {
    const r = buildReport({ local: '0.1.1-rc.2', mirror: '0.1.1-rc.2', contract: null, latest: '0.1.1-rc.2', peers: [] })
    expect(r.ok).toBe(false)
    expect(r.exitCode).toBe(1)
    expect(r.lines.join('\n')).toContain('未记录「对应版本」')
  })

  it('契约版本一致：✓ 且不影响 exit code', () => {
    const r = buildReport({ local: '0.1.1-rc.2', mirror: '0.1.1-rc.2', contract: '0.1.1-rc.2', latest: '0.1.1-rc.2', peers: [] })
    expect(r.ok).toBe(true)
    expect(r.lines.join('\n')).toContain('与本地 dsh 一致')
  })

  it('dist-tags 分线：latest 落后 next 时注明判定依据（避免误读成「无新版本」）', () => {
    // rc 线发在 next 上的常态：latest 停 rc.2、next 已 rc.3，基准取较新者
    const r = buildReport({
      local: '0.2.1-rc.3', mirror: '0.2.1-rc.3', contract: '0.2.1-rc.3',
      latest: '0.2.1-rc.3', distTags: { latest: '0.2.1-rc.2', next: '0.2.1-rc.3' }, peers: [],
    })
    const text = r.lines.join('\n')
    expect(text).toContain('✓ npm 最新 dsh: 0.2.1-rc.3')
    expect(text).toContain('dist-tags: latest 0.2.1-rc.2 / next 0.2.1-rc.3，按较新者判定')
    expect(r.ok).toBe(true)
  })

  it('dist-tags 两标签相同时不输出判定说明（无噪音）', () => {
    const r = buildReport({
      local: '0.2.1-rc.3', mirror: '0.2.1-rc.3', contract: '0.2.1-rc.3',
      latest: '0.2.1-rc.3', distTags: { latest: '0.2.1-rc.3', next: '0.2.1-rc.3' }, peers: [],
    })
    expect(r.lines.join('\n')).not.toContain('dist-tags:')
  })

  // 0.2.3-alpha.3 的实测教训：profile 里 pnpm 按旧范围自动装的嵌套副本先命中
  // （schemastery 3.19.0），宿主树里已是 3.20.0-alpha.2——只查前者时越界不漏报。
  it('dsh 随包副本越界：即使 profile 副本在范围内也要判红', () => {
    const peer = { name: '@deepseek-ai/schemastery', range: '^3.19.0', installed: '3.19.0', bundled: '3.20.0-alpha.2' }
    const r = buildReport({ local: '0.2.3-alpha.3', mirror: '0.2.3-alpha.3', contract: '0.2.3-alpha.3', latest: '0.2.3-alpha.3', peers: [peer] })
    expect(r.ok).toBe(false)
    expect(r.exitCode).toBe(1)
    const text = r.lines.join('\n')
    expect(text).toContain('dsh 随包副本 3.20.0-alpha.2 不在 peer 范围')
    expect(text).toContain('宿主加载的是 dsh 树内的副本')
  })

  it('两份副本不同但都在范围内：只提示差异，不判红', () => {
    const peer = { name: '@deepseek-ai/schemastery', range: '^3.18.1 || >=3.20.0-alpha.1 <3.21.0', installed: '3.19.0', bundled: '3.20.0-alpha.2' }
    const r = buildReport({ local: '0.2.3-alpha.3', mirror: '0.2.3-alpha.3', contract: '0.2.3-alpha.3', latest: '0.2.3-alpha.3', peers: [peer] })
    expect(r.ok).toBe(true)
    expect(r.lines.join('\n')).toContain('dsh 随包 3.20.0-alpha.2 / profile 副本 3.19.0（均在范围内）')
  })

  it('两份副本相同：不产生差异提示（无噪音）', () => {
    const peer = { name: '@deepseek-ai/cordis', range: '^4.0.1 || >=4.2.0-alpha.1 <4.3.0', installed: '4.2.0-alpha.2', bundled: '4.2.0-alpha.2' }
    const r = buildReport({ local: '0.2.3-alpha.3', mirror: '0.2.3-alpha.3', contract: '0.2.3-alpha.3', latest: '0.2.3-alpha.3', peers: [peer] })
    expect(r.ok).toBe(true)
    expect(r.lines.join('\n')).not.toContain('随包')
  })

  it('老形状 peer（无 bundled 字段）：行为与改动前一致', () => {
    const r = buildReport({
      local: '0.1.1-rc.2', mirror: '0.1.1-rc.2', contract: '0.1.1-rc.2', latest: '0.1.1-rc.2',
      peers: [{ name: '@deepseek-ai/dsh-shell', range: '>=0.1.1-rc.1 <0.1.2', installed: '0.1.1-rc.2' }],
    })
    expect(r.ok).toBe(true)
    expect(r.lines.join('\n')).not.toContain('随包')
  })
})

describe('newestVersion（dist-tags 取较新者）', () => {
  it('同 tuple 的 prerelease 逐级比较', () => {
    expect(newestVersion('0.2.1-rc.2', '0.2.1-rc.3')).toBe('0.2.1-rc.3')
    expect(newestVersion('0.2.1-rc.3', '0.2.1-rc.2')).toBe('0.2.1-rc.3')
  })

  it('正式版高于同序号 prerelease（latest 追平后不再被 next 压制）', () => {
    expect(newestVersion('0.2.1', '0.2.1-rc.3')).toBe('0.2.1')
    expect(newestVersion('0.2.1-rc.3', '0.2.1')).toBe('0.2.1')
  })

  it('一侧缺失/不可解析时让位给可解析的一侧', () => {
    expect(newestVersion(null, '0.2.1-rc.3')).toBe('0.2.1-rc.3')
    expect(newestVersion('0.2.1-rc.3', null)).toBe('0.2.1-rc.3')
    expect(newestVersion('garbage', '0.2.1-rc.3')).toBe('0.2.1-rc.3')
    expect(newestVersion(null, null)).toBeNull()
  })
})
