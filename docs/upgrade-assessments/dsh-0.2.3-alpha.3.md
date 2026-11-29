# dsh v0.2.3-alpha.3 升级影响评估

> 类型：dsh 版本升级影响评估（版本快照文档，随版本归档，无完成态流转、不进 plans 状态目录）
> 评估对象：[dsh-v0.2.3-alpha.3](https://github.com/deepseek-ai/deepseek-harness/releases/tag/dsh-v0.2.3-alpha.3)（prerelease，commit `841f76d`，2026-11-28 发布，26 位贡献者）
> 本地基线：升级前全局实装 `@deepseek-ai/dsh@0.2.3-alpha.1`（该版上游包装损坏、CLI 起不来）；**跨过 `0.2.3-alpha.2`**（其 release notes 仅一条：Node.js 要求提到 24.22.3），为两版合并增量。对照源：[dsh-0.2.3-alpha.1.md](./dsh-0.2.3-alpha.1.md)
> 评估方式：release notes 逐条筛查（alpha.3 共 63 条：5 新增 / 14 优化 / 21 修复 / 23 其他；alpha.2 共 1 条）＋ **官方随包升级指南**（`node_modules/@deepseek-ai/dsh/docs/upgrade-guide/`，alpha.2 目录 29 篇 + alpha.1 目录 1 篇，本版新增的一手迁移说明）＋ **两棵实装树逐文件 SHA256**（旧目录整体改名保留作基线）＋ 消费点逐行 diff ＋ 门禁实跑 ＋ React 19 类型 / 运行时试跑 ＋ 真实浏览器冒烟 ＋ 镜像 13 源重拉
> 总结论：**插件侧功能零破坏、撤回主链路零改码**。必改项只有兼容声明（已做）：cordis 与 schemastery 两条 peer 越界须扩段、`dshReleases` 补 `0.2.3-alpha.3`、react peer 补 `^19.3.1`。两条需知悉但不改码：① 宿主客户端从 React 18.3 换到 **React 19.3**，插件经模块表拿到的即此版本——类型检查与组件测试在 React 19 下均通过，真实页面渲染正常；② alpha.2 起官方要求 **Node.js `^24.22.3 || >=26.13.1`**，本机 24.14.1 低于此线（npm 仅告警、启动器不强制，实测可启动），属环境风险而非插件问题。alpha.1 的上游包装损坏在本版已解除，**活体回归可以做了**。

## 一、更新日志梳理与初步判断

### 1.1 需判断的条目

| 变更 | 类别 | 初判 | 核查结果 |
|---|---|---|---|
| **Web 和桌面客户端升级至 React 19，开发者需适配依赖及类型变化** | 其他（迁移） | **高相关**——插件 client 半经 `require('react')` 用宿主的 React | **零影响（三层实证）**。官方指南（`react-19-client-runtime`）：DSH 不再支持 React 18，模块表提供 React 19.3。插件已满足指南的硬要求——`react` 保持 external、无自带副本；指南点名的已移除 API（`ReactDOM.render` / `findDOMNode` / `unmountComponentAtNode` / `react-dom/test-utils` / 字符串 ref / 旧 context / 函数组件 `defaultProps`·`propTypes`）全仓库 0 处；类型面的坑（无参 `useRef<T>()`、全局 `JSX` 命名空间、`element.ref`）同样 0 处。实证：`@types/react 19.3.3` 全量类型检查 **0 错误**；React 19.3.1 运行时下组件测试 **143/143**（别名指向临时安装的 React 19，反向对照「坏别名 → 解析失败」证明别名生效）；真实页面里撤回行 / 版本翻页器 / 编辑卡 / 确认面板全部正常（§2.2） |
| **Web 插件支持按包启用实验性 JavaScript 与样式隔离** | 其他（迁移） | **中相关**——插件有全局 `document` 查询与 `<style>` 注入 | **零影响（默认关闭）**。隔离是不稳定的按包测试开关：Loader 条目上设 `__unstable_enable_client_isolation: style \| script \| scriptandstyle`（`dsh-client-modules/src/client/manifest.ts`：`ClientIsolation`，注释明写 “Unstable per-package test modes”），缺省 `NO_ISOLATION`。本插件未设置，启动清单里插件条目无 `isolation` 字段（实测）。**不要对本插件开启**，见 §三 观察项 ① |
| **ui-slots / ui-primitives / ui-dockkit 改为插件包，支持包内分片加载** | 其他（迁移） | **高相关**——`ctx.slots` 是插件全部 UI 的入口 | **零影响**。变的是这三个包的加载形态（带 `immediately: true` 的动态插件包，值与类型的推荐写法 `<包名>/client`）；运行时 `ctx.slots` 服务名与 `inject` / `register` / `entries` 未变（探针「keyed slot shadowing priority」「slots.entries 快照与 StoredEntry 形状」全绿）。官方指南点名的受影响方是「在 Node 中运行这些包的测试工具」与「自定义 `cordis.yml` 组合」——本插件两者皆不是：既不 `require` 这三个包，也不是替换内置 Web 组合的自定义配置，只是 bundle patch 插入一行 |
| **list 槽条目新增 `[data-slot-item]` 行根；hoc 层 children 外包 `[data-slot-children]`；Component Factory 新增 `[data-slot-factory]` 根**（三篇指南：list-item-roots / hoc-slot-children-outlet / factory-content-roots） | 其他（迁移） | **中相关**——插件注册了两个 list 槽，编辑卡按 `data-slot` 查 composer | **零影响**。三类新包裹层都是 `display: contents`，只影响跨层级的 `>` / `+` / `~` 选择器与 `firstElementChild` 类遍历。插件 CSS 无任何跨官方 DOM 的组合器（唯一涉及官方 DOM 的规则 `body:has(.dsh-recall-row[data-editing="true"]) [data-composer-dock]` 是后代选择器）；DOM 查询只用 `closest` / 后代查询 / 文本读取（`version-pager.ts` 的 `closest('[data-turn-tail]')`、`recall-node.ts` 的 `card.querySelector('[data-slot="…"]')` 后读 `innerText`）。实测：编辑卡的只读 chip 在新包裹层下仍读到「完全权限」「DeepSeek-V4.1-Flash · x0.06 Xhigh」 |
| **手动排序时新建分支会话落到列表底部的问题修复，分支会话排在来源上方** | 修复 | **中相关**——撤回即 fork | **正向，但不覆盖插件路径**。修复落在 `UiWorkspaceService.fork` 的 `onCreated → placeFork`（官方带 `increaseTitle` 的 fork 入口）；插件直调 `sessions.fork({ sessionId, atSeq })`、不传 `onCreated`，不经过 `placeFork`。插件 fork 出的子会话在手动排序列表里的落位维持旧行为——既有状态、非回归，见 §三 观察项 ③ |
| **fork 新增可选 `origin?: 'side'`；`SessionHeader.origin` 由 `'subagent'` 放宽为 `SessionOrigin = 'subagent' \| 'side'`**（随「侧栏对话插件」引入，代码面变更） | 其他（API） | **高相关**——撤回主链路就是 `sessions.fork` | **零影响（纯加法）**。`ISessions.fork` 签名只在末尾多一个可选项；插件不传。Host 侧 `SessionCommandController.fork` 的切点仍是 `atSeq ?? latestCompletedPrefixBoundary(source.events)`，`buildForkSeed` 所在的 `fork.d.ts` 逐字节相同。插件唯一读 `origin` 的地方是 `src/host/index.ts` 的 `origin === 'subagent'` 早退（跳过子智能体会话的快照）：`side` 是普通用户会话，照常拍快照是正确行为 |
| **fork 的 Workspace 挂载失败时子会话已发布**（`session/workspace-attach-failed`，代码面变更） | 其他（API） | 中 | **零影响**。`ClientSessions.fork` 仍抛 `SessionForkError`，只是额外回调 `onCreated`；插件不传 `onCreated`，失败路径的对外表现不变（抛错 → 插件按 fork 失败处理，不回填不发送） |
| **发送消息等操作失败时返回包含具体原因的错误信息** | 修复 | 低 | **正向**。`prompt rejected: ${reason}` / `generation continuation was not accepted: ${reason}`——编辑重发失败时 toast 文案更有信息量；契约未变 |
| **修复步骤开始前非预期异常可能导致待处理消息丢失**（inbox 投影措辞同步更新） | 修复 | 中——队列清理（G1）依赖 inbox 事件 | **零影响**。插件的 `staleQueueItemIds` 取自会话事件窗口内的入队项，`updateQueue(itemId, { kind: 'remove' })` 所在的 `dsh-shell` 除 `package.json` 外逐字节一致 |
| **完善子智能体的对话输入支持度** | 优化 | 低 | **零影响**。编辑卡依赖的 `data-composer-card` 与 `conversation.input.permission` / `.model` 两个槽容器在位（新旧树出现文件数 14→16 / 12→12 / 18→18，真实页面实测各 1 个） |
| **工作区改动记录的默认 Git 命令超时改为 3 秒**（`workspace-changes.timeoutMs` 30000 → 3000） | 其他 | 中——都跑 git | **零影响**。官方改的是它对**项目自身仓库**的改动卡片快照；插件用独立 `--git-dir` 的影子仓库，两者不共用 index、不共用超时。反向亦无影响：大仓库下官方卡片被跳过，不影响撤回（撤回清单来自插件自己的快照 diff） |
| **同名插件的加载规则调整：bundle 的行加载其 bundle 声明的包** | 其他 | 中——本插件是 bundle | **零影响**。规则只对「bundle 在 `dependencies` / `optionalDependencies` 下声明了同名包」的行生效；本插件对 `@deepseek-ai/dsh-*` 只声明 `peerDependencies`，按指南属「行不变」一类 |
| **新增 `dsh-sandbox-policy-git`（链接工作树授权）** | 其他 | 低 | **零交集**。它只在 `workspace-write` 下为链接 worktree 的 Git 目录授权；插件 shell 请求的是 `danger-full-access` |
| **工具请求低于当前沙箱权限时被拒绝的修复** | 修复 | 低 | **零交集**。插件恒请求最高权限，不走「请求更低权限」分支 |
| **cordis `4.1.0 → 4.2.0-alpha.2`、schemastery `3.19.0 → 3.20.0-alpha.2`**（随 `dsh-settings` 等的依赖变化） | 依赖 | **高相关**——两条 peer | **须扩段（已做），行为面零影响**。`loader/volatile-update` 热更链路探针全绿；`cordis-plugin-include` 的 `applyPatches` 重写后 `insert` 语义未变（仍是 `data.push(...structuredClone(insert))`），插件的 `cordis.patch.yml` 单条 insert 行为不变；`verify:host` 的 settings 接入断言通过 |
| **Node.js 要求 `^24.22.3 \|\| >=26.13.1`**（alpha.2） | 其他（环境） | **高（环境）** | **环境风险，非插件问题**。官方指南（`node-24-22-3`）：这是内置 undici 首次含 2026-11 安全修复的版本，不再支持更早的 24 / 26。评估时本机 24.14.1：`npm install -g` 仅 `EBADENGINE` 告警；启动器无运行时强制（`lib/bin-*.js` 只在诊断报告里记录 `process.version`），`dsh --version` 与 web 宿主均正常启动。**2026-11-29 已升级到 24.22.3**，见 §三 |
| **alpha.1 的上游包装损坏**（`dsh-app-boot` 导入 loader 不存在的导出） | — | — | **已解除**。loader 升到 `1.2.0-alpha.2`，宿主可正常启动，上一轮欠下的活体回归本轮已补（§2.2） |
| **可选 SQLite 会话存储增强（SQL 事件查询等）** | 其他 | 低 | **零影响（默认路径）**。`dsh-session-query` 除 `package.json` 外逐字节一致；alpha.1 的观察项 ② 原样延续（未启用该后端实测） |
| **每个 Slot 组件新增必需标准 prop：`useMediaQuery` / `useMobile` / `useTheme`**（responsive-standard-props / theme-standard-prop） | 其他（迁移） | 低 | **零影响**。影响的是「手工构造完整 `GlobalStandardProps`」的 TypeScript 代码；插件组件不读这些 props，自有类型（`src/types/client-contract.ts`）也不继承官方的 `GlobalStandardProps` |
| **通用设置内置行迁到分组设置行槽** | 其他（迁移） | 低 | **零交集**。插件注册的是 `settings.plugin.item` / `plugins.bundle.config`，不在迁移表内；后者契约除新增可选 props 外未变 |

### 1.2 逐条排除的其余改动

- **语音输入 / 语音朗读 / Office 预览 / IM / 连接器标签页 / Computer Use / LiveShare / SDK 默认组合 / `cordis_inspect` / OpenTelemetry / 自动化任务观测接口 / 执行环境接口 / 文件系统 `writeBytes` / Office 工具改名 / 待办提醒 / `@` 引用插件**：新能力与新页面，插件未注册相关槽或服务。
- **工具扩展接口改为 Native/PTC 注册表**（移除 `dsh-tool-executor-*`、新增 `dsh-tool-registry-*`）：插件不注册工具。
- **文件编辑模式切换为 `apply_patch`**：模型侧写文件方式的改变；快照按消息触发、与编辑工具无关。
- **对话与轨迹按来源显示系统指令更新 / PTC 交互 / 交付与重试行统一 / 时间线报告摘要**：消息区与轨迹的新展示，插件五个注册槽的契约均为纯加法（`inspectRequest`、`stepRunsGrouped` 两个可选 props）。
- **侧栏选中状态 / 会话 ID 复制 / 侧栏行操作按钮 / 排序以外的列表行为 / macOS 全屏 / 插件刷新计数 / 模型设置排序 / 通用设置分组**：侧栏与设置页 UI。
- **插件更新时批准构建脚本 / 插件页失败提示**：插件管理页交互；本插件产物随源码提交、无构建脚本，不受影响。
- **Linux CLI 版本号卡住 / 源码启动扫码登录 / 桌面更新渠道 / 源码启动诊断（堆快照）**：平台与应用层。
- **pi-ai 模型路由 / 无效工具参数可重试 / 账号重登后默认模型**：模型侧。
- **MCP 流式会话 / MCP 条目化**：连接器域。
- **对话气泡间距 / 宽表格留白 / 统计视图滚动跳动**：官方视觉修复；真实页面实测插件气泡与操作区无破版。
- **npm 安装去重 Zod**：正向的安装体积变化（本机实装树 106359 文件 / 1221.6 MB → 42635 文件 / 633.1 MB），不影响运行面。

## 二、实证核验

### 2.1 门禁实跑（本机 0.2.3-alpha.3 实装）

| 门禁 | 结果 |
|---|---|
| `npm run typecheck` | 通过 |
| `npm test`（unit） | **639/639**（51 文件） |
| `npm run test:client` | **143/143**（12 文件，React 18.3.1 运行时） |
| React 19 试跑（临时目录安装，不改仓库依赖） | `@types/react 19.3.3` / `@types/react-dom 19.3.0` 下 `tsc --noEmit` **0 错误**；React 19.3.1 运行时下组件测试 **143/143**；反向对照：别名指向不存在的文件即 `Failed to resolve import "react"`，证明别名确实接管了解析 |
| `npm run test:probe` | **66/66**（61 API 字段探针 + stdin + store-probe，直接读取 alpha.3 实装的 `.d.ts`） |
| `npm run verify:host` | 通过（inject=shell,sessions,agents，端点 13 项） |
| `npm run check:dsh` | 回填前红：镜像 / 契约两处版本字段 + **cordis peer 越界**；扩段与回填后全绿 |

### 2.2 真实浏览器冒烟

环境：`dsh --profile web --no-open --port 0`，Node 24.14.1，外壳 React **19.3.1**（`assets/index-*.js` 内版本串，全文无 `18.3.x`），profile 为 npm 模式（装的是 registry 版 2.6.6，其 `lib/client.js` 与当前工作区产物 SHA256 相同——冒烟结论对工作区的 client 代码同样成立）。全程只读，**未点「确认回退」**。

- **宿主启动**：页面 200（64294 B），stderr 仅插件自己的 `recall shell dialect probe: pwsh` 一行；启动清单 96 个条目，含 `{"id":"dsh-recall-plugin",…}` 且**无 `isolation` 字段**；模块表暴露 `react` / `react-dom` / `react/jsx-runtime` / `react-dom/client`；首页 `[data-slot-item]`×46。
- **页面错误 0**，控制台只有一条第三方插件的 info。
- **会话页**：2 条用户消息各渲染「复制 / 撤回 / 编辑」三个按钮；版本翻页器 3 处；官方标记在线 `[data-turn-tail]`×2、`[data-chat-anchor-key]`×20、`[data-time-hover-root]`×2。
- **编辑卡**：打开正常，只读 chip 读到「完全权限」「DeepSeek-V4.1-Flash · x0.06 Xhigh」，文本预填，`[data-composer-dock]` 被插件的 `body:has()` 规则置为 `display: none`；Esc 干净退出。
- **撤回确认面板**：preview 返回「共 1 个文件将变更（恢复 1）」（`p31-marker.txt`），范围单选在位；点「取消」后会话未变。
- **未在此轮执行**：确认回退全链——不在用户的真实会话上做变更操作；已在专用冒烟工作区补跑，见 §2.3。

### 2.3 撤回确认全链的活体回归（2026-11-29）

环境：`dsh` 0.2.3-alpha.3 + profile 内 npm 模式安装的 2.6.6（`lib/client.js` 与工作区产物同哈希），专用冒烟工作区 `D:\tmp\recall-h0`，宿主 `--profile web --no-open --port 0`，浏览器真实操作。**不碰用户的真实会话**。

- **第一条消息**（会话首条，`cutSeq` 为空）：面板给出「该消息是本会话中第一条用户消息，无法回退对话；确认后仅回退项目文件」，文件清单「修改 a3.txt」——仅文件支路符合预期，取消未执行。
- **第二条消息**（同一会话，模型回合被主动停止以快速收尾）：面板同时给出「回退文件与对话 / 仅撤回对话」两个选项与文件清单（修改 `a3.txt`）。
- **点「确认回退」后的整链观察**：
  - 文件 `a3.txt` 由 `v4`（消息发出后手改）恢复为 `v3`（该消息发送时的内容）；
  - store 多出安全快照 `snap-pre-rollback-1795949138650`，两条消息的 `snap-<消息ID>` tag 在位；
  - 原会话归档（从侧栏分组表面消失），新 fork 会话继承原标题（无「2」递增），消息区顶部出现「以上为继承的历史消息」；
  - 回填草稿 = 被撤回消息原文「第二位：alpha3 全链回归 1130」；
  - 版本翻页器 `‹ 2/2 ›` 出现（会话头入口，家族已记录）；
  - `lineage.json` 新增一条边（child `session-9e8acfc2` ← parent `ae2b73c6`）；
  - 队列槽位为空（无 `conversation.input.queue` 残留）。
- **一处环境事实**：模型回合在「进行中」时点撤回会被 `AGENT_BUSY` 挡住（面板明示「Agent 正在运行中，请先停止后再撤回」）——这是既有护栏，符合设计；测试时用「停止生成」结束回合后重试即可。

### 2.4 两棵实装树对比（证据边界）

旧实装目录整体改名为 `%LOCALAPPDATA%\dsh-baselines\dsh-0.2.3-alpha.1` 作基线，与新版逐文件 SHA256（排除 `*.map` 与包内嵌套 `node_modules`）：

- **除 `package.json` 外逐字节一致的消费包**：`dsh-shell`（12 文件）、`dsh-session-query`（45）、`dsh-settings`（26）、`dsh-host-webserver`（18）、`dsh-workspace`（29）、`dsh-working-directory`（23）、`dsh-api-workspace-controller`（49）、`dsh-client-connection`（54）、`dsh-attachment`（24）、`dsh-host-plugin-inventory`（24）、`dsh-host-frontend-static`（16）；`dsh-sandbox-policy` 的 `lib` 未变（仅 README 加一句链接）。
- **`dsh-session`**：运行时产物只有 1 行——header 校验多接受 `origin: "side"`；`fork.d.ts` 逐字节相同；事件类型集合未变。
- **`dsh-api-session-controller`**（35 文件）：改动集中在 fork 的 `origin` / `side` 分支、`SessionSummary.origin` 类型放宽、两处错误文案带原因，以及登录后默认模型的保留逻辑。
- **客户端**：`dsh-client-ui-chat` 104 文件、`dsh-client-ui-conversation` 71、`dsh-client-ui-workspace` 39、`dsh-client-ui-plugin-manager` 35（+9 新增）、`dsh-client-modules` 17（+4：`chunks.ts`、`isolated-realms.ts`）、`dsh-cordis-client-runner` 4（服务目录里 fork 签名多了 `origin`）；`navigation.d.ts` 的 `openSession` / `archiveSession` / `unarchiveSession` 未动（差异只在 `fork` 助手加 `atSeq` 与 `placeFork`）。
- **框架**：`cordis-plugin-loader` 14 文件、`cordis-plugin-include` 7 文件、`dsh-app-boot` 13 文件；`dsh-app-boot` 的 peer 门禁仍是 `semver.satisfies(runtimeVersion, range, { includePrerelease: true })`。
- **DOM 标记与令牌**：插件依赖的 `data-composer-card` / `data-composer-dock` / `data-turn-tail` / `data-chat-anchor-key`、两个 composer 槽名、五个注册槽名在新旧树中均存在；`css.ts` 引用的 32 个 `--dsw-*` 令牌 31 个在新树存在（`--dsw-font-code` 新旧均为 0，带回退值，属既有状态）。
- **包集合**：`package.json` 条目 702 → 641（去重），包名 608 → 625；移除 4（`dsh-tool-executor-native` / `-ptc`、`dsh-tool-office`、`libreoffice-kit-wasm`），新增 21（`dsh-client-script-realm(-iframe)`、`dsh-client-ui-slots` / `-primitives` / `-dockkit`、`dsh-tool-registry-*`、`dsh-sandbox-policy-git`、语音与 Office 相关等），均不在插件以值导入的面上（插件运行时只 import `dsh-settings` 与 `schemastery`）。

### 2.5 镜像回填

`docs/reference/` 13 个源按 `dsh-v0.2.3-alpha.3` tag 重拉：**11 份逐字节相同，2 份有差异**，均不落插件消费面——`09-architecture.md`（AgentLoop 改为同时捕获模型选择与 `ToolStep`、inbox 投影措辞、`ctx.tools.execute()` 并入工具流水线括注）与 `11-cookbook-conversation-node.md`（View Definition 的焦点声明改为 `accepts` 列表）。记录见 [reference/README.md](../reference/README.md)。

## 三、结论与残留项

- **结论：零破坏、零改码。** 撤回主链路（`sessions.fork` → 切点 → 归档 → 队列清理 → 回填）的官方契约全部未变或有纯加法；client 半在 React 19 下经类型、组件测试、真实页面三层验证通过；确认回退全链已在专用冒烟会话上跑通（§2.3）。
- **必改项（已做）——兼容声明**：① `@deepseek-ai/cordis` 追加 `|| >=4.2.0-alpha.1 <4.3.0`；② `@deepseek-ai/schemastery` 追加 `|| >=3.20.0-alpha.1 <3.21.0`。两条都是 prerelease 线越界：npm 的 prerelease 门槛要求同 tuple 才放行，官方启动门禁因 `includePrerelease: true` 会放行——与 alpha.1 时六条 `dsh-*` peer 的情况同理，不扩段只会在 `npm install` 侧报不满足。扩段还有个实际作用：profile 以 npm 模式安装时 pnpm 会按 peer 范围自动装一份嵌套副本，范围包含 prerelease 线才会取到与宿主同线的版本（见观察项 ②）。③ `dshReleases` 补 `0.2.3-alpha.3`（`alpha.2` 未单独核验，按惯例不列）；六条 `dsh-*` peer 的 `>=0.2.3-alpha.1 <0.3.0` 已覆盖 alpha.3，无需再动。④ `react` peer 由 `^18.2.0` 改为 `^18.2.0 || ^19.3.1`——旧版 dsh（≤0.2.2）仍是 React 18，两条线都已验证。
- **环境（2026-11-29 已处置）**：Node.js 由 24.14.1 升级到 **24.22.3**（winget `OpenJS.NodeJS.24`，满足 dsh alpha.2 起的要求 `^24.22.3 || >=26.13.1`——该下限对应 undici 的 2026-11 安全修复），npm 随之 11.19.1；升级后 `dsh --version`、宿主启动与单测均正常。插件自身的 `engines.node >= 20` 约束的是跑插件 Host 半的进程，即 dsh 的 Node，实际下限随 dsh 走。
- **观察项 ①（不适配，需知悉）**：不要对本插件开启 `__unstable_enable_client_isolation`。`script` 会让插件脚本在专属 iframe 的 Realm 里执行，`document.querySelector('[data-composer-card]')` 查的是 iframe 的文档，编辑卡的只读 chip 会读空；`style` 会把插件样式表包进 `@scope`，`body:has(.dsh-recall-row[data-editing="true"]) [data-composer-dock]` 这条依赖根元素以外祖先的规则失效（官方 README 明说「若选中包的样式依赖根元素以外的祖先，可改用…」）。官方把它标为不稳定的测试开关、不构成安全边界，故不做适配；若未来成为默认，再按 `theme-standard-prop` 那类迁移处理。
- **观察项 ②（既有状态，非本轮引入）**：profile 以 npm 模式安装时，pnpm 会为插件自动装一整套嵌套的 peer 副本，而 dsh 的加载器不会把插件内部的 `@deepseek-ai/*` import 重定向到宿主副本。本机 profile 实测：插件目录下嵌着 `dsh-settings@0.2.0-rc.2`、`schemastery@3.18.4`、`cordis@4.0.4`（安装时各 peer 段能取到的最高版本），宿主自己用的是 `0.2.3-alpha.3` / `3.20.0-alpha.2` / `4.2.0-alpha.2`。也就是说 npm 模式下插件 Host 半的 `SettingsForms` 与 Schemastery 来自一份很旧的副本——能工作是因为这两个消费面（基类 + schema 构造器）跨版本稳定，冒烟里插件的设置行与端点都正常。重装插件后会按新的 peer 段取到更新的嵌套副本。是否改为强制对齐宿主副本（例如装进 profile 时把这类 peer 指向 dsh 安装目录）是独立的课题。
- **观察项 ③（既有行为）**：「分支会话排在来源上方」的修复只覆盖官方 fork 入口；插件直调 `sessions.fork` 创建的子会话不经过 `placeFork`。要跟进的话不能直接改用 `uiWorkspace.fork`——它固定传 `increaseTitle: true`，与插件「新会话继承原标题」的既有取舍相反。
- **观察项 ④（巡检盲区，2026-11-29 已修）**：`npm run check:dsh` 原先对 schemastery 报「本地 3.19.0 在范围内」，读的是 profile 根目录下的副本；dsh 实装树里的是 `3.20.0-alpha.2`，已越界却没被报出。`findPackageVersion` 取第一个命中即返回，不覆盖「dsh 树内副本」这一路。现在新增 `findDshBundledVersion`：报告层对每个 peer 同时校验「插件实际解析到的那份」（installed）与「dsh 实装树内那份」（bundled）——bundled 越界直接判红并提示扩段，两份不同但均在范围内时输出一行 `·` 差异提示（不判红）。本机实测已能报出 `schemastery: dsh 随包 3.20.0-alpha.2 / profile 副本 3.19.0`；新增 4 例单测钉住三种分支（越界判红 / 差异提示 / 相同不吭声）。
- **残留（2026-11-29 处置）**：① 撤回确认全链的活体回归——已补，见 §2.3；② `package-lock.json` 根条目的 `peerDependencies` 已与 `package.json` 逐字同步（含 `peerDependenciesMeta`；用脚本断言两份 JSON 相等），此前的多个轮次都没动它；③ 仓库开发依赖仍是 React 18（保留对旧版 dsh 的 18 线覆盖），React 19 线固化成按需门禁 `npm run check:react19`——临时目录装 React 19 跑 `tsc` 与 client 组件测试，并内置「断言运行时 `react.version` 以 19 开头」的探针防止别名失效造成假绿；装包失败按跳过处理。是否把 devDeps 整体升到 19 仍留作用户取舍（会失去 18 线覆盖）。
- **目录清理（2026-11-29）**：基线实装树 `%LOCALAPPDATA%\dsh-baselines\dsh-0.2.3-alpha.1`（1222 MB）已删——alpha.3 已验证可用，回滚到该版本没有意义；首次安装被中断留下的 npm 临时目录 `.dsh-EBhnoWNL`（41835 文件）也已删。冒烟工作区 `D:\tmp\recall-h0` 与其中的会话、快照保留（历次冒烟的公共测试区）。
