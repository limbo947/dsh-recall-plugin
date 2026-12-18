# dsh v0.3.0-rc.4 升级影响评估

> 类型：dsh 版本升级影响评估（版本快照文档，随版本归档，无完成态流转、不进 plans 状态目录）
> 评估对象：[dsh-v0.3.0-rc.4](https://github.com/deepseek-ai/deepseek-harness/releases/tag/dsh-v0.3.0-rc.4)（prerelease，2026-12-17 发布，release notes 仅 1 条；`dist-tags` 的 `latest` 与 `next` 均指向该版）
> 本地基线：升级前全局实装 `@deepseek-ai/dsh@0.2.3-alpha.3`（2026-11-28 核验）；**跨过未单独核验的 `0.2.3-alpha.4`、`0.3.0-alpha.1`、`0.3.0-rc.1` 至 `rc.3` 五版**，因此按六版合并增量评估（release notes 合计 265 条：alpha.4 62 / alpha.1 44 / rc.1 汇总 147 / rc.2 5 / rc.3 6 / rc.4 1）
> 评估方式：六版 release notes 逐条筛查 + **官方随包升级指南**（`node_modules/@deepseek-ai/dsh/docs/upgrade-guide/`：alpha.4 22 篇、alpha.1 1 篇、rc.2 4 篇）+ 探针直读新版 `.d.ts` / 实现产物 + 消费点逐行核对 + 门禁实跑 + 镜像 13 源重拉
> 总结论：**一处真实破坏（已修，中低影响、无功能失效）+ 三处实现迁移（零行为破坏、探针需跟随官方布局）**；兼容声明必须扩段（已做）：六条 `dsh-*` peer 追加 `>=0.3.0-rc.4 <0.4.0`、`dshReleases` 补 `0.3.0-rc.4`。其余大批 0.3.0 变更（Agent 创建、SessionData/投影、工具注册表、PTC、Computer Use、IM、Office、Cordis 事件分发等）均不落在插件消费面。

## 一、更新日志梳理与初步判断

### 1.1 与插件相关的条目

| 变更 | 版本 | 类别 | 初判 | 核查结果 |
|---|---|---|---|---|
| **`dsh-session` 拆分，`Session.create` 等接口弃用；`SessionStore` 实现移到新包 `dsh-session-store`，`Session` 类不再有 `events` 字段** | alpha.4 + rc.1 | 其他（迁移） | **高相关**——插件读 `live.events`（标题/文本/切点/残留队列） | **真实破坏（已修）**。服务名 `sessions`、`get/list` 语义未变；`Session` 只保留 `snapshotEvents()` 与 `readEvents()`。插件 `src/host/session-info.ts`（`liveTitleFast` / `liveMessageTextFast`）与 `src/host/snapshots.ts`（`resolveCutSeq`）直接读 `live.events` → 新版恒 `undefined`：live 标题/文本快路静默退化成冷读 `readSession`（列表标题短暂空白 + 额外解压 IO），切点计算回落 `sessionQuery`（`readSession`/`observeSession` 仍可用，对话回退功能保留但慢）。`liveEventsOf` 在 `snapshots.ts` 早已探 `snapshotEvents()`，但另外两处未走它。修复：统一经 `snapshotEvents()` 优先 + `events` 旧版兜底（`session-info.ts`、`snapshots.ts`），补充 5 例单测（648） |
| **分支会话创建接口需同时提供完整历史与 `parentSource`** | rc.1（alpha.1 铺垫） | 其他（API） | **高相关**——撤回主链路 `sessions.fork` | **零行为破坏（实现下移，探针需跟）**。公开 `ISessions.fork({ sessionId, atSeq?, increaseTitle?, onCreated?, allowMigration?, origin? })` 签名逐字未变；边界解析 `boundary = atSeq ?? latestCompletedPrefixBoundary(source.events)` 与 `events[boundary]?.seq !== boundary` 校验仍在 `dsh-api-session-controller`；seed 构造下移到新包 `dsh-session-data` 的 `buildForkCreation(source, childId, options)`，经 `source.data.fork(childId, { at: boundary, meta })` 调用，内部仍是 `buildForkSeed(events, at)` + `inheritedEventCount = at + 1` + `parentSource { sessionId, endSeq }`。探针改为双形态（旧内联 / 新委托） |
| **移除 `agent-loop` 工厂方法与声明式 `agents` 配置，统一经 `ctx.agents` 创建/恢复；`sessionProjections` 状态迁入 `SessionData`** | alpha.1 | 其他（Breaking） | 中——插件注入并访问 `ctx.agents` | **零影响**。`ctx.agents` 服务名、`get/list`、`Agent.status`（`idle`/`running`）与 `agent.session` 均在；插件不调 `create/resume`、不读投影、只检查忙态 |
| **工作树改用 `enter_worktree` / `exit_worktree`，移除 `working_directory` 与委派 cwd 参数** | rc.1 | 其他（接口） | 中——插件处理工作树快照根 | **零影响**。移除的是工具参数/工具名，不是 `ctx.workingDirectory` 服务：`get(session): string`、`workspace-root/change` projection 判据、`header.cwd` 不可变注释三条探针全绿 |
| **`SessionOrigin` 放宽 / 侧栏对话（`side`）与 rewind 来源；官方 `dsh-client-ui-rewind` 在 0.3.0-alpha.1 移除** | alpha.4 / rc.1 | 其他（API） | 低——插件只排除 `origin === 'subagent'` | **零影响**。`SessionHeader.origin` 类型为 `'subagent' \| 'side' \| 'rewind'`；`side`/`rewind` 会话照常拍快照（普通会话语义）；已有 `origin: 'rewind'` 会话仍可作为普通会话读取。插件不是官方 rewind 的配套物，不受其移除影响 |
| **`ShellExecutor` 新增只读 `program: ShellProgram \| undefined`（`dialect`/`executable`）** | alpha.4 | 其他（API） | 中——插件按行为探针判方言 | **零影响（可选优化面）**。`resolve(request)` + `execute(spec)` → `result()`、`ShellRunResult` 字段（`exitCode` 可空、`timedOut`、`stdout.truncated`）均未变；行为探针仍判出 `pwsh`。探针从「公开面无方言字段」改为「抽象接缝不变 + `program` 形状可选校验」 |
| **Cordis 升级（`4.1.0` → `4.2.1`）：`ctx.emit()` 改为执行全部监听器后聚合抛 `AggregateError`；服务访问错误生成方式调整；HMR 只读已求值模块；配置前端可读 + volatile 实时同步** | alpha.4 / rc.1 | 其他 | 中——插件发自定义事件、用 `ctx.emit`/`ctx.get`/热更 | **零影响**。插件 `emitEvent` 在 `queueMicrotask` + `try/catch` 内调用并 `recordError`（`routes-core.ts`），不依赖首错即终止；`ctx.on('session/event')` 监听器无同步抛错；`loader/volatile-update` 与 `SettingsForms` 链路探针全绿；插件无跨 apply 状态（HMR 合规 #5）。cordis `4.2.1` 落在既有 peer 段 `>=4.2.0-alpha.1 <4.3.0` |
| **React 模块加载方式调整（支持开发者替换实现）；ui-slots/ui-primitives/ui-dockkit/ui-react 作为可替换插件包** | alpha.4 / rc.1 | 其他 | 中——client 经模块表 `require('react')` | **零影响**。插件 `react` 保持 external、无自带副本；React 19.3.1 运行时组件测试 143/143、`@types/react 19.3.4` 下 `tsc` 0 错误；client 产物与旧版安装逐字节同哈希（`e5bfd0a9d20a11b9`）；五个注册槽与 DOM 标记均在新版客户端产物命中 |
| **`ctx.settings` / `dsh-settings` 保持 `SettingsForms`；`dsh-host-webserver` / `dsh-shell` / `dsh-session-query` / `dsh-api-workspace-controller` / `dsh-workspace` / `dsh-attachment` 契约** | 全部 | 其他 | 高——输入链/归档/设置 | **零破坏**。`SettingsForms` / `entry.options.id` / volatile 门槛、`archiveSession(id, { stopActivity: true })`、`readAttachment` 单参、`createDrafts(sessionId, files, uploadImages)`、`InputActions.setDraft/addAttachments/submit`、`SessionInputShell.actions/snapshot`、`uiWorkspace.openSession/unarchiveSession/archiveSession`、`sessions.list.byId`、`workspaces.list.archivedSessionIds` 全部探针在位 |
| **新增槽：`conversation.chat.user-actions`（用户消息操作扩展）、`conversation.chat.user.before` 等** | alpha.4 / rc.1 | 功能（纯加法） | 低 | **零影响**。插件覆盖 `conversation.chat.node` 自主渲染 user/steering 行与操作按钮，不注册新槽；`conversation.chat.node` / `assistant-actions` / `session.header.actions` / `plugins.bundle.config` 契约与 `ChatNodeOwnerProps` 读取字段均在 |
| **Node.js 要求升至 `^24.22.3 \|\| >=26.13.1`** | rc.1 汇总 | 环境 | 中 | 本机已为 `v24.22.3`，满足；无需动作 |
| **pi-ai 升级、工具注册表（Native/PTC）、`apply_patch` 文件编辑、文件系统 `writeBytes`、Computer Use、IM、Office、CodeMirror 预览、SQLite 会话存储、会话状态迁 `dsh-client-ui-session-status` 等** | alpha.4 / rc.1 | 功能/优化 | 低 | **零交集**。插件不注册工具、不读会话状态（不把它加入 `inject`）、不用 pi-ai、不消费上述新槽/服务；`inject` 仍为 Host `['shell','sessions','agents']`、Client `['slots','sessions','workspaces','uiWorkspace','timer']`。`dsh-client-ui-session-status` 不触插件 |
| **收尾版 dc/rc.4 自身**：rc.2 Computer Use 默认开启与配置修复、rc.3 CUA 预览/Windows 鼠标键盘、rc.4 Bash 工具 `description` 可选 | rc.2–rc.4 | 功能/修复 | 低 | **零影响**。rc.4 唯一改动是 Bash 工具参数兼容性（模型工具层），不触插件 shell 执行接缝或会话/草稿链路 |

### 1.2 升级指南与消费面核对

- 新版随包升级指南共读取与插件可能相关的 5 篇（`session-data-service-binding`、`session-projection-publication`、`session-projection-stopped-units`、`session-state-map`、`projection-cache-cached-snapshot-options`、`working-directory-context-plugin`、`agent-creation-registry`、`declarative-agent-config`、`client-ui-rewind-removed`）：受影响方均为直接构造 `ArraySessionData` / 提供 `sessionData` 服务 / 注册投影状态 / 监听变更通知 / 组合 `cordis.yml` 的插件，或旧 `ctx.agentLoop.createAgent` 调用方；本插件不直接构造这些对象，不改组合（只经 bundle patch 插入一行），不调用 `AgentLoop` 工厂，均不受影响。
- `working-directory-context-plugin` 指南只拆分「模型请求中的 Current working directory 行」，`ctx.workingDirectory` 服务现值读取仍可用（探针三条全绿）。
- `client-ui-rewind-removed` 指南移除官方 `dsh-client-ui-rewind` bundle / `ctx.rewind` / `rewind` Remote；本插件不依赖这些入口，既有 `origin: 'rewind'` 会话仍正常读取（插件只跳过 `subagent`）。
- 镜像 13 源重拉：**9 份逐字节相同、4 份差异**（`01` 导航链接、`09` 架构/`ctx.agents`/getProjections 命名与 `core/session-store` 表项、`11` 设计笔记链接移除、`13` 旧 `sessions.create(id, { seed })` 遥测回放示例行），均不落插件消费面。

## 二、实证核验

### 2.1 门禁实跑（本机 0.3.0-rc.4 实装）

| 门禁 | 结果 |
|---|---|
| `npm run typecheck` | 通过 |
| `npm test`（unit） | **648/648**（51 文件；新增 5 例：session-info 的 snapshotEvents-only/旧 events 兼容/冻结数组，snapshots-cutseq 的 snapshotEvents-only live 不读磁盘、旧 events live 兼容） |
| `npm run test:client` | **143/143**（12 文件，React 18.3.1 运行时） |
| `npm run check:react19` | 通过（临时装 `react 19.3.1` / `react-dom 19.3.1` / `@types/react 19.3.4`；typecheck 0 错误、探针断言运行时 react 版本以 19 开头、组件测试 **143/143**） |
| `npm run test:probe` | **68/68**（新增 2 条：Session 接口/实现的 `snapshotEvents()` 面；fork 新委托与 `ShellExecutor.program` 形状并入既有条目） |
| `npm run verify:host` | 通过（inject=shell,sessions,agents，端点 13 项，agents 桩访问 1 次；方言探针判 `pwsh`） |
| `npm run check:dsh` | 回填镜像/契约版本字段与六条 peer 扩段后全绿（cordis `4.2.1` ✓、schemastery profile `3.19.0` / dsh 随包 `3.20.1` ✓、六条 `dsh-*` 0.3.0-rc.4 ✓） |

### 2.2 消费面核对结论（探针 + 实现 diff）

- **真实破坏点（唯一）**：`Session.events` 移除。所有读 live 会话内存事件的位置已收敛到 `snapshotEvents()` 优先；`snapshots.ts` 的 `liveEventsOf` 与 `session-info.ts` 的新 `liveEventsOf` 行为一致。`observeSession` 租约仍挂 `[Symbol.dispose]`，`disposeLease` 可正常释放。
- **fork 主链路**：`sessions.fork` 公开签名、边界校验、题名递增分支、`archiveSession(id, { stopActivity: true })` 均未变；`source.data.fork` 的 `buildForkCreation` 仍产出 `buildForkSeed(events, at)`、`inheritedEventCount = at + 1` 与 `parentSource`；插件不传 `origin`，子会话仍为普通会话。
- **输入/附件/设置/会话头**：`conversation.input.shell(sessionId)` → `actions.setDraft/addAttachments/submit`、`shell.snapshot.draft`、`createDrafts` 第三参 `uploadImages`、`releaseDraftAttachments`、`binding(sessionId).session.readAttachment(attachment)` 全部在 `dsh-client-ui-conversation` / `dsh-api-session-controller` 新版 `.d.ts` 中；`SettingsForms`、profile entry id 解析、`loader/volatile-update` 派发链仍在；`conversation.session.header.actions` 与 `plugins.bundle.config` / `settings.plugin.item` 槽契约在位。
- **客户端 DOM**：`data-composer-card` / `data-composer-dock`（`dsh-client-ui-conversation/lib/client.js`）、`data-turn-tail` / `data-chat-anchor-key`（`dsh-client-ui-chat/lib/client.js`）、`data-slot`（多包）均命中；插件 client 源码本轮零改动，产物与旧版安装逐字节同哈希，冒烟结论沿用。
- **已做只读冒烟**：`dsh --profile web --no-open --port 0` 真实宿主启动成功（stderr 仅 `recall shell dialect probe: pwsh` 与三个第三方插件兼容性跳过提示），带 token 的页面请求 **200 / 55742 B**，`POST /api/recall/init` 返回 **200** `{ ok: true, root: "D:\\workspace\\dsh-plugin\\dsh-recall-plugin", ... }`；说明 rc.4 可启动、`dsh-recall-plugin` 条目加载、连接路由与初始化读取正常（profile 安装的是 2.6.6，client 产物与当前工作区逐字节同哈希 `e5bfd0a9d20a11b9`；本次工作区修复的是 host 侧 `Session.events` 读取，已由 648 单测覆盖）。
- **未做**：本轮未重跑真实浏览器的撤回确认全链交互回归（上一轮在 0.2.3-alpha.3 已验证）；`dsh-shell` 的 `program` getter 只作为可选新面记录，插件暂不改为读它（保持对 0.2.x/0.3.x 双兼容的行为探针）。
- **环境旁证（非本插件）**：`dsh --profile web --dump-config` 与启动日志显示该 profile 中三个无关第三方插件在 rc.4 被官方兼容门禁跳过：`dshmarket@1.73.11`、`dsh-better-sidebar@0.32.1`、`dsh-connect-trae@4.18.4`（要求范围上限 `<0.3.0` 或旧 minor）；`dsh-recall-plugin` 条目正常保留加载。

## 三、结论与残留项

- **结论**：更新到 `0.3.0-rc.4` 对撤回插件产生 **1 处真实但中低影响的功能破坏（已修复）** 与 **3 处纯实现迁移（零行为破坏）**；无数据丢失、无撤回主链路失效。整体影响为**负向（仅性能/首屏标题短暂缺失）+ 可修**，修复后为正。
- **已改项**：
  1. `src/host/session-info.ts` / `src/host/snapshots.ts` / `src/types/dsh-contract.ts`：live 事件读取统一 `snapshotEvents()` 优先、`events` 旧版兜底；类型放宽为 `readonly SessionEvent[]`；新增 5 例单测。
  2. `tests/probe/api-surface.test.js`：适配 `dsh-session-store` 拆包、fork seed 下移 `dsh-session-data`、`ShellExecutor.program` 新面；新增 Session `snapshotEvents` 探针 2 条（总计 68）。
  3. `package.json` 六条 `dsh-*` peer 追加 `|| >=0.3.0-rc.4 <0.4.0`、`dshReleases` 补 `0.3.0-rc.4`；`package-lock.json` 根 peer 段同步。
  4. `docs/reference/` 13 源按 tag 重拉（4 份覆盖、头部字段更新并追加十五次重拉记录）；`docs/compat-audit.md`、`docs/dsh-contract.md`、`docs/reference/README.md`、`AGENTS.md`（I52）、`CHANGELOG.md`、README 双语同步。
- **观察项处置（2026-12-18，均已落地；单测 657，新增 9 例）**：
  1. **① `program.dialect` 替代行为探针**：`src/host/store.ts` 的 `resolveShellDialect` 先读 `ctx.shell.program?.dialect`（0.3.0-alpha.4+ 公开 getter，实测 `dsh-pwsh-local` / `dsh-bash-local` 及其 sandbox 子类均返回），命中即直接判定，不再发送 `Write-Output` 行为探针命令；`program` 缺席（0.2.x 线）、读取抛错或值非 `bash|pwsh` 时回落既有行为探针。`src/types/dsh-contract.ts` 补 `ShellProgram` 与可选 `program`；`store-shell-dialect` 新增 3 例（pwsh/bash 直判免探针、抛错/非法值回落，该文件 34 例）、`verify-host` shell 桩补 `program` 走新面。
  2. **② `origin: 'rewind'` 历史会话按普通会话快照**：官方指南 `client-ui-rewind-removed` 明言既有 `origin: 'rewind'` 会话及其归档来源继续作为普通会话可读可列（持久化记录 `2026-12-03-session-origin-rewind`）。插件只跳过 `subagent` 是正确语义，不新增过滤；将判定抽成 `shouldSnapshotSessionOrigin`（`src/host/session-info.ts`，index 快照触发器改用），单测锁住 `subagent` 跳过、`side`/`rewind`/缺省照常。
  3. **③ Cordis `ctx.emit()` 的 `AggregateError` 细节保留**：插件既有的 `queueMicrotask` + `try/catch` 已隔断端点反噬；新增 `describeEmitFailure`（`src/host/routes-core.ts`）展开 AggregateError 的内层 `errors[]` 写入 `recordError`（`String(error)` 此前只剩外层文案），`routes-notify` 新增 1 例覆盖聚合抛错仍恒 `{ ok: true }` 且内层监听器原因留痕。
  4. **④ 未来 `snapshotEvents()` 移除的前置兜底**：`Session` 类型补 `readEvents?()`；`liveEventsOf` / 新增 `readLiveEventsOf` 上提到 `session-info.ts` 共享（消除 snapshots 内的重复副本），前者同步探 `snapshotEvents()` 与旧版 `events`，后者在同步面缺席时 `await readEvents()`。`snapshots.ts` 的 `resolveCutSeq` / `resolveStaleQueueItemIds` 已走异步兜底（单测补仅 `readEvents()` 时切点与残留扫描仍走内存不读磁盘、`readEvents()` 抛错回落磁盘）；`session-info` 同步快路遇仅 `readEvents()` 安全返回 `null`（routes 冷读兜底，不抛）。未来 `snapshotEvents()` 被移除时 `test:probe` 的 Session 接口探针先红给出迁移信号，届时再把 `liveTitleFast`/`liveMessageTextFast` 改异步或走投影。
