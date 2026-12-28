# dsh v0.4.0-rc.1 升级影响评估

> 类型：dsh 版本升级影响评估（版本快照文档，随版本归档，无完成态流转、不进 plans 状态目录）
> 评估对象：[dsh-v0.4.0-rc.1](https://github.com/deepseek-ai/deepseek-harness/releases/tag/dsh-v0.4.0-rc.1)（prerelease，2026-12-26 发布；`dist-tags` 的 `latest` / `next` 均指向该版）
> 本地基线：升级前全局实装 `@deepseek-ai/dsh@0.3.0-rc.4`（2026-12-18 核验）；**跨过 `0.3.0-rc.5`（仅 pwsh 工具 `description` 可选与前台命令超时转后台状态显示）及 `0.4.0-alpha.1` / `alpha.2` / `alpha.3` 三版**。0.4.0-rc.1 release notes 汇总自 `0.3.0-rc.5` 以来共 70 条（新增 3 / 优化 13 / 修复 22 / 其他 32）。
> 评估方式：release notes 逐条筛查 + 官方随包升级指南 28 篇（`alpha.1` 12 / `alpha.2` 15 / `alpha.3` 1）+ 升级前后两棵实装树逐文件 SHA256 对比（排除 `*.map`：31,294 → 31,764 文件；新增 804 / 删除 334 / 变更 4,097）+ 探针直读新版 `.d.ts` / 实现产物 + 消费点逐行核对 + 门禁实跑 + 真实宿主与无头浏览器冒烟 + 镜像 13 源重拉
> 总结论：**存在真实影响**。① **一处高影响破坏（已修复）**：0.4.0-alpha.2 起客户端 `timer` 服务键迁到 `std:timer`，插件 client `inject` 声明的旧 `'timer'` 令整个 client fiber 永远 pending，**页面所有插件 UI 静默消失**；改为移除该依赖、使用原生 `setTimeout` 后恢复，并补探针与组件测试。② **一处功能覆盖限制（新增 I54，已补全）**：工作区支持多个本地目录且官方会授权 Agent 写其余目录；插件已扩展为多根覆盖（跟随 `environment/change` / 默认环境解析全部可用目录，逐目录独立影子仓库与同名 tag，快照/预览/回退/救援/意图恢复/忙态检查/维护清理均覆盖多目录），并补 24 例单测、2 条探针、真实 git 脚本多目录集成与浏览器全链验证。③ 其余 70 条变更（含 `sessions.fork` 切点实现重构）对插件**零行为破坏**；官方 Windows 并发创建 Session 列表读取修复对插件为正向。兼容声明必须扩段（已做）：六条 `dsh-*` peer 追加 `|| >=0.4.0-rc.1 <0.5.0`，`dshReleases` 补 `0.4.0-rc.1`。

## 一、更新日志梳理与初步判断

### 1.1 与插件相关的条目

| 变更 | 版本 | 类别 | 初判 | 核查结果 |
|---|---|---|---|---|
| **Cordis 4.3 `timer` 服务键迁到 `std:timer`，`ctx.timer` 移除；仍注入 `timer` 的插件不再激活** | alpha.2 | 其他（Breaking） | **高相关**——client `inject` 含 `'timer'`、`recall-node` 读 `ctx.timer` | **真实破坏（已修，高影响）**。旧键注册消失后，插件 client fiber 因未满足 inject 永远 pending：撤回按钮、编辑卡、版本翻页器、设置卡片整页消失且无报错；Host 快照与 `/api/recall/*` 端点不受影响。修复见 §2.1（新增 I53） |
| **`sessions.fork` 接口重构，统一分支会话创建流程，修复崩溃后 Session 创建分支包含崩溃轮次** | rc.1 | 其他（接口） | **高相关**——撤回主链路 `sessions.fork({ sessionId, atSeq })` | **公开契约未变、实现重构（零行为破坏，探针适配）**。`ISessions.fork` 签名与 `{ sessionId, atSeq? }` 语义逐字未变；Host 改为 `ForkCut` union（显式 `atSeq` → `exact`，省略 → `latest-completed-turn` + `throughStandaloneTail`），`forkSession` 只从**已存储事件**（`readEvents(0, persistedEventCount ?? cursor+1)`）选切点，`buildForkCreation` 校验 `at < events.length` / `at < stored` / `events[at].seq === at`，`endSeq = at + 1` 复用给 `inheritedEventCount` 与 `parentSource.endSeq`；子会话经 `forkWorkspace` 自动 attach 回来源工作区。插件 `cutSeq` 取自目标消息之前真实 `turn/end` 的 seq（正常会话均为已存储事件），fork 失败仍降级「仅文件回退」；3 条 fork 探针改钉新实现形态并保留旧线分支 |
| **工作区支持配置多个本地目录；`workspace` 存储域 v3、`Workspace.path/status()` 移除、`environment/change` 事件、`session-environment` 额外可写目录** | alpha.1 / rc.1 | 功能 | **中高相关**——插件按单目录解析快照根并做跨会话忙态检查 | **功能覆盖限制已补全（I54）**。原实现只覆盖主目录；现 `resolveRoots` / `rootsOfSession` 按会话日志最新 `environment/change`（缺省回落 `workspaceRegistry.resolveBySession(...).defaultEnvironmentId`）读取环境，其余目录按官方 `usableDirectories` 同规过滤后逐目录独立 store/影子仓库；快照、预览合并 diff、回退/救援/意图恢复、`agentBusy`、maintenance/manage 清理全部覆盖多目录；仅旧版 dsh 或单目录工作区回落单根（行为不变）。工作区服务面（`workspaces.list.archivedSessionIds`、`archiveSession` / `unarchiveSession`、`uiWorkspace.openSession`）本身未变 |
| **Cordis 关联服务键由 `.` 改 `:`；`ctx.on()` / `ctx.once()` 仅接受 `EventOptions` 对象；`Fiber.signal` / `task()`** | alpha.1 / rc.1 | 其他 | 中——插件用 `ctx.on` / `ctx.get` / 可选 `ctx.inject` | **零影响**。插件服务名均为普通键（`shell` / `sessions` / `agents` / `connection` / `settings` / `slots` / `sessions` / `workspaces` / `uiWorkspace`），无关联服务键；`ctx.on('session/event', fn)` / `ctx.on('loader/volatile-update', fn)` 只用两参不传布尔第三参，签名兼容；Cordis `4.3.0` 命中既有 `^4.0.1` peer 段 |
| **`agent/request-error` → `agent/request-finish`；`agents.create` 替代 `AgentLoop.create`；`AgentFactory.start`；移除 `agentCarrier` / `parentAgentOptionsForDelegation` 导出** | rc.1 | 其他（Breaking） | 中——插件 inject `agents` 做忙态检查 | **零影响**。插件不监听模型请求事件、不创建/恢复 Agent、不 import `dsh-agent` 那些导出；只经 `ctx.agents.list()/get()` 读 `status === 'running'` 与 `agent.session`，`AgentRegistry` / `AgentStatus` 探针在位 |
| **SessionPersistence 新增 `capabilities` / `reserveDeletion`；删除指定 Workspace 所有会话；`workspace/session-stop` 载荷由 `{ sessionId }` 改 `{ sessionIds }`** | rc.1 | 其他（接口） | 中——插件调 `archiveSession(id, { stopActivity: true })` | **零影响**。`archiveSession` 客户端签名/选项未变；`workspace/session-stop` 只影响监听方（jobs / subagent / agent 等提供方），插件不监听它；删除会话后 `sweepDeletedSessions` 仍以 `sessionQuery.listSessions` 判定，旧快照按既有 gc 路径回收 |
| **上下文压缩/输出上限调整：推迟压缩、直接生成摘要，以检查点 `user/message` 替换已应答历史** | rc.1 | 其他（行为） | 中——插件监听 `session/event` 的 `user/message` 并扫描日志 | **零影响**。检查点消息 source 为 `{ kind: 'compact-checkpoint' }`，插件快照触发要求 `source.kind === 'user'` 不误触发；摘要替换只在 surface 层（日志追加 `compaction/*` 与替换事件，原始 `user/message` 保留），插件按 message id 取文本、按 `turn/end` 取 cutSeq 均不变；Session 日志格式仍 V4 |
| **自定义消息来源 `MessageSourceMap` 等声明改合并到 `@deepseek-ai/dsh-llm/types`** | alpha.3 | 其他（类型） | 低——插件有自定义事件但无 LLM 消息来源声明 | **零影响**。插件无 `declare module '@deepseek-ai/dsh-llm'`；`typecheck` 0 错误 |
| **移除 workflow / Ralph 工具；移除子代理结构化输出协议；自定义预设/插件改直接声明原生或 PTC 工具注册表，移除 `dsh-agent-tool-presentation`；`tools:sdk` 提示词结构调整；PTC 统一 `scoped-repl`** | rc.1 | 其他（Breaking） | 低——插件不注册工具、不用 PTC | **零影响**。插件不注册 tool、不消费工具注册表 / PTC 运行时 / 子代理结果协议 |
| **Forge 拆为 `status/actions/code/review/discussion/viewer` 六子服务；工作树逻辑独立** | rc.1 | 其他（接口） | 低——插件不涉及 Forge | **零影响**。插件不调用 `ctx.forge`，也不使用官方工作树快照；会话目录移动仍走 `workingDirectory` |
| **升级 pi-ai 依赖至 1.11.0（实装 1.12.0）；模型设置默认值调整；改进会话全文搜索与辅助模型** | rc.1 | 功能 / 依赖 | 低——插件不直接用 pi-ai / 辅助模型 | **零影响**。插件只经官方 `ctx.modelDirectories` 读模型目录（探针/单测覆盖），不直接依赖 pi-ai |
| **修复 Windows 上并发创建 Session 时 Session 列表偶发读取失败** | rc.1 | 修复 | 低—中（正向） | **正向**。插件预热与 `sweepDeletedSessions` 依赖 `sessionQuery.listSessions()`、设置页依赖 `sessions.list` 快照，Windows 并发建会话时不再偶发读错 |
| **修复工作区变更快照非预期触发仓库 Git 过滤器、钩子和文件监视器** | rc.1 | 修复 | 低——插件另有独立影子 git 仓库 | **零交集**。该修复针对官方 `workspace-changes` 快照机制；插件影子仓库用自己的 `--git-dir` 且不接触项目 `.git` 索引/钩子，快照脚本的 `.gitattributes` 保真语义（I26）未受此改动影响 |
| **修复 Fork 子代理未包含当次轮次上下文；LiveShare / CUA / IM / MCP / 插件管理 UI / CodeMirror 预览 / 桌面更新等** | rc.1 | 功能 / 修复 | 低 | **零影响**。`fork` 子代理修复只影响 subagent fork（插件走普通 `sessions.fork`）；其余均为未消费面（插件不注册工具、不读会话状态、不渲染文件预览、无长连接） |
| **Node.js 要求 `^24.22.3 \|\| >=26.13.1`；默认 TypeScript 编译器 7.1；`react` 仍由宿主提供 19.x** | rc.1 | 环境 | 低 | **零影响**。本机 Node `v24.22.3` 满足；插件构建工具链仍是 TS 5.9.3 / esbuild，运行时 React 由宿主模块表提供（`check:react19` 通过） |

### 1.2 升级指南核对

- `alpha.2/cordis-std-timer`：明确「`timer` 服务键改为 `std:timer`；注入 `timer` 的插件不再激活，`ctx.timer` 由 `ctx.std.timer` 取代」——直接命中插件 client `inject`，是本次唯一的真实破坏来源（修复见 §2.1）。
- `alpha.1/cordis-associate-colon`、`cordis-event-options`：插件无关联服务键、`ctx.on` 只用两参，不受影响。
- `alpha.1/workspace-environment`、`workspace-client-environments`、`workspace-identity-by-id`、`alpha.2/explicit-hostid-workspace-files`：涉及工作区 `Workspace.path/status()` 移除、`IWorkspaces` 增 `environments/updateEnvironment`、Workspace Files RPC 改 `WorkspaceLocation`；插件只读 `workspaces.list().archivedSessionIds` 并用 `archiveSession/unarchiveSession`、`uiWorkspace.openSession`，这些接口均在位；多目录的可写目录语义已按下文 2.3 补全多目录覆盖（I54）。
- `alpha.1/agent-carrier`、`subagent-parent-options`、`alpha.2/agent-loop-create`、`subagent-fork-step`：插件不调 `AgentLoop` / subagent 工厂、不读这些导出，不受影响。
- `alpha.1/compaction-pressure-trigger`、`alpha.2/transcript-width-variables`、`conversation-scroll-marks`、`alpha.3/llm-type-map-declarations`：插件 CSS 未使用 `--dsh-chat-content-width` / `--dsh-composer-card-max-width`，未设置 Conversation 滚动标记，无 LLM 映射表声明，不受影响。
- 其余指南（`auxiliary-models`、`job-registry-detach`、`new-file-preview-removal`、`pi-ai-1-11-model-catalog`、`client-commands`、`cua-helper-build`、`forge-service-domains`、`input-trigger`、`ptc-remove-execution-mode`、`session-search-*`、`team-menu-default`、`workspace-session-stop-session-ids`）均不触插件消费面（插件不实现 JobRegistry/ForgeProvider/目录选择器/输入触发服务，不监听 `workspace/session-stop`）。

## 二、详细变更与关联分析

### 2.1 真实破坏：客户端 `timer` 服务键迁到 `std:timer`（I53）

- **代码实现变更**：`@deepseek-ai/cordis-plugin-timer@1.4.0` 的 `TimerService` 构造函数由 `super(ctx, "timer")` 改为 `super(ctx, "std:timer")`；Cordis 4.3 服务解析按新键注册，`ctx.timer` 不再存在。`ctx.on()`/`ctx.once()` 同时不再接受布尔 `prepend` 简写（插件未用布尔形态，无影响）。
- **接口/参数调整**：插件调用点只有两处——
  1. `src/client/entry.ts` 的 client 插件对象 `inject: ['slots', 'sessions', 'workspaces', 'uiWorkspace', 'timer']`；
  2. `src/client/recall-node.ts` 的 `onCopy`：`const timer = ctx.timer; timer.timeout(() => setCopied(false), 1200)`（有 `setTimeout` 回落分支）。
- **关联性与失效机制**：Cordis 对未满足的 `inject` 不会报错，只会让插件 fiber 保持 pending（本项目 I10 / I29 已有同类实证）。因此 0.4.0 上即使 Host 侧逻辑全好，浏览器端插件 `apply()` 根本不会执行：五个 slot 全部不注册、CSS 不注入，用户表现为「撤回按钮、编辑卡、版本翻页记录、插件设置卡片全部消失」，控制台无插件相关报错，排查噪音大。该依赖只用于复制成功提示 1.2 秒后复位，完全没有必要绑定宿主服务。
- **修复（已做）**：
  - `src/client/entry.ts`：`inject` 去掉 `'timer'`，**也不声明 `'std:timer'`**——后者在 0.4.0 前各线不存在，声明会让旧版 fiber pending；保持四服务清单 `['slots','sessions','workspaces','uiWorkspace']`，对 0.4.0 前后所有 peer 线同源兼容。
  - `src/client/recall-node.ts`：改为原生 `setTimeout(() => setCopied(false), 1200)`。
  - `src/types/client-contract.ts` 与测试桩 `tests/client/helpers.ts` / `tests/client/app.test.ts`：移除 `timer` 属性。
  - 回归：`tests/client/app.test.ts` 新增入口 inject 断言（动态 import `entry.ts` 捕获模块注册，断言恰为四服务、不含 `timer` / `std:timer`，client 案例 143 → 144）；`tests/probe/api-surface.test.js` 新增官方 `super(ctx, "std:timer")` 与插件入口不含 timer 键探针（探针 68 → 69）。

### 2.2 `sessions.fork` 切点实现重构（公开契约不变，探针适配）

- **代码实现变更**（`dsh-api-session-controller/lib/index.js` 与 `dsh-session-data/lib/index.js`）：
  - Host 新增 `ForkCut` union 与 `resolveForkBoundary(stored, cut)`：`fork(request)` 把显式 `atSeq` 映射为 `{ kind: 'exact', seq }`，省略映射为 `{ kind: 'latest-completed-turn' }`（在最后一条 `turn/end` 后接 `throughStandaloneTail`，包含轮次后独立事件，并新增 `message-before` 切点供消息前分支）；`exact` 要求 `stored[cut.seq]?.seq === cut.seq` 否则 `session/fork-unavailable`。
  - `forkSession(sessionId, plan)` 统一分支创建流程，只从 `source.data.readEvents(0, persistedEventCount ?? cursor + 1)` 读取**已存储事件**（排除冷读取为崩溃会话补出的内存 `interrupted` `turn/end`），经 `source.data.fork(childId, { at: boundary, signal, meta })` 创建子数据，再 `agents.createFromData` 发布并 `workspace.attachSession(childId)` 挂回来源工作区（失败为 `session/workspace-attach-failed`，child 已发布）。
  - `buildForkCreation` 校验 `at < events.length`、`at < persistedEventCount`、`events[at].seq === at`（`SessionForkError` 码 `INVALID_BOUNDARY`），`endSeq = SessionLogOffset(at + 1)` 同时用于 `inheritedEventCount` 与 `parentSource.endSeq`，seed 仍 `buildForkSeed(events, at)`。
- **接口/参数调整**：Client `ISessions.fork` 签名仍为 `{ sessionId, atSeq?, increaseTitle?, onCreated?, allowMigration? } → Promise<SessionId>`，不变；`SessionForkError` 新增/细化错误码仍由插件按普通异常捕获。
- **关联性与评估**：插件 `resolveCutSeq` 取的是「目标用户消息之前最近一条 `turn/end` 的 seq」，显式传 `atSeq` 即走 `exact`；在已完成轮次的正常会话里该 `turn/end` 必为已存储事件，语义与旧版 `events[boundary].seq === boundary` 等价。崩溃会话若尚未恢复，冷读补出的 `interrupted` `turn/end` 不会被插件选为撤回目标之前的历史切点（选中消息的前序 `turn/end` 是已存储的；首条消息本就 cutSeq 为 null 不 fork）。即使极端情形 fork 被拒，插件既有降级是「仅文件回退 + 面板报错 + notify failed(fork)」，不会误报成功。子会话自动 attach 回来源工作区对插件是正向（`uiWorkspace.openSession(childId)` 导航后仍在原工作区可见）。
- **探针适配**：`tests/probe/api-surface.test.js` 的 3 条 fork 切点探针更新为：识别 `resolveForkBoundary` 形态时断言 `exact` 映射、`stored[cut.seq]?.seq === cut.seq`、只读 stored events、`source.data.fork(childId, { at: boundary`、`endSeq = SessionLogOffset(at + 1)` 复用及 `buildForkCreation` 三重边界校验；旧内联/0.3.x 分支保留。

### 2.3 工作区多本地目录（I54，已补全多目录覆盖）

- **变更**：`workspace` 存储域升 v3，工作区拥有 `environments`（`defaultEnvironmentId` + 一组目录资源）；`Workspace.path`/`status()` 从 Host 模型移除（传输视图 `WorkspaceView.path` 仍表示默认环境主目录）；`dsh-session-environment` 在每轮开始时为会话写入 `environment/change` 事件，并把工作区其余目录注册为该会话的 workspace-write 可写根、在模型上下文列出；文件树/Git 面板仍只显示当前工作目录（官方 01 quickstart 新章节「编辑工作区的文件夹」）。
- **原始关联**：`src/host/store.ts` 的 `resolveRoot` 通过 `workingDirectory.get(session)`（回退 `header.cwd`）解析单根；快照脚本 `--work-tree` 指向该根，`storeRoot`/index/lineage 均以单 root 为键；`agentBusy` 的跨会话检查也按该 root 匹配。多目录工作区中其余目录的改动此前既不进快照，也不会在撤回时被重置。
- **补全实现（本轮）**：
  - `store.ts` 新增 `resolveRoots(sessionId)` / `rootsOfSession(session)`：从会话日志最新 `environment/change` 取环境 id（日志尚无记录时回落 `workspaceRegistry.resolveBySession(id)?.defaultEnvironmentId`），再取 `environments.get(id).resources` 目录并按官方 `usableDirectories` 同规过滤（绝对路径/现存物理目录/去重/不为主目录或其内/嵌套只留外层），额外排除包含主目录的祖先（影子仓库按目录独立，重叠树会互相回退）；旧版 dsh 无 `workspaceRegistry` 时回落单根。
  - 每个覆盖目录独立 store（按目录哈希）与影子仓库、同名 `snap-<messageId>` tag；`SnapshotInfo`/`IndexEntry` 新增可选 `roots`（仅多于一个目录时赋值/落盘，旧条目缺省等价单根）；主/其余 store 索引都写同一条目（带权威 root/roots），`loadIndex` 还原多根且不被另一 store 单根旧条目降级。
  - `snapshots.ts`：主目录沿用既有熔断/限流/构建产物早退/反馈；其余目录失败/超限/熔断只 `recordError` 并加入 `skipped`，不推翻主目录快照；`diffFor` 合并清单（其余目录 `rel` 用绝对路径）、总数/分类计数求和、`treeId` 用 `combineTreeIds`（单根原样；多根按序 SHA-256）；`rollbackFor` 逐目录回退累加计数，任一失败返回 `partial:true`；`rescueRollback` 支持 `targets` 逐目录 reset，手动命令仅列未恢复目录；`feedbackFor` 检查全部覆盖目录熔断。
  - `routes-core.ts`：多目录快照预览/执行用 `enqueueMany` 锁全部覆盖目录队列；`execute` 逐目录解析 store、过格式守卫、打安全快照（合并指纹用于 STALE 判定）、`intentJournal.begin` 带 `roots`、失败救援带全部 targets；`intent-journal.ts` 持久化/解析 `roots` 并在恢复时对全部目录做忙态检查与 reset。
  - `agent-busy.ts`（新模块，接入 `HOST_ENTRIES`）：对运行中 agent 取 `rootsOfSession` 全部覆盖目录与目标目录（主 + 其余）求交；`maintenance.ts` / `routes-manage.ts` / `index.ts` 的删除、保留/上限清理、gc、磁盘枚举/定位/记录合并、批量删除、空仓回收均按快照 roots 覆盖全部 store。
- **验证**：`tests/unit/multi-root.test.js`（24 例）；`tests/probe/api-surface.test.js` 新增 `workspaceRegistry.environments` / `resolveBySession` / 环境资源与 `environment/change` 声明探针（probe 71）；真实 git 脚本多目录集成（捕获两目录 → 修改/新增 → 合并 diff 3 项 → 回退计数 3 且两目录文件恢复/新增删除）；真实浏览器全链见 3.2。
- **处置**：已完成代码、单测、探针与文档；README 双语「与多目录工作区交互」说明已改为覆盖行为。

### 2.4 依赖库与包树变化

| 包 | 0.3.0-rc.4 | 0.4.0-rc.1 | 对插件的影响 |
|---|---|---|---|
| `@deepseek-ai/cordis` | 4.2.1 | **4.3.0** | `timer` 服务键迁 `std:timer`（真实破坏，已修）；`ctx.on/once` EventOptions 对象（插件两参调用不受影响）；关联服务键 `:`（不涉及）；`Fiber.signal/task()`（插件未读） |
| `@deepseek-ai/schemastery` | profile 3.19.0 / dsh 随包 3.20.1 | profile 3.19.0 / dsh 随包 **3.21.0** | 插件 Config 的 `.volatile()` 特征探测与既有 `^3.18.1` peer 段覆盖，无需改码 |
| `@earendil-works/pi-ai` | 1.10.x | **1.12.0**（release notes 记 1.11.0 目录调整，实装已到 1.12.0） | 插件不直接用 pi-ai |
| `@deepseek-ai/dsh-*`（六个 peer） | 0.3.0-rc.4 | **0.4.0-rc.1** | 六条 peer 追加 `>=0.4.0-rc.1 <0.5.0`；`dshReleases` 补 `0.4.0-rc.1`；`package-lock.json` 根 peer 段同步 |
| Node / React | `^24.22.3 \|\| >=26.13.1` / 宿主 React 19.3 | 不变 | 本机 Node 24.22.3；`check:react19`（react 19.3.1 / @types/react 19.3.4）通过 |

包树 diff（实装全局树，排除 `*.map`）：文件 31,294 → 31,764（新增 804 / 删除 334 / 变更 4,097），变更集中在 404 个顶层包；新增包含 `dsh-session-search-sqlite`、`dsh-client-ui-code-viewer`、`dsh-client-ui-worktree`、`dsh-auxiliary-model`、`dsh-exec-host-policy`、`dsh-session-environment`、`dsh-progress-updates`、`dsh-client-input-trigger` 等（均不在插件消费面）。`dsh-session` 日志格式仍 V4，事件全集由 63 种增至 **66** 种（新增/补齐 `action-cards/decision`、`environment/change`、`workspace-root/change`），插件扫描面仅 `user/message` + `turn/end`，不受影响。

### 2.5 其余确认零影响面

- 契约稳定的官方消费面（探针/类型逐项在位）：`ISessions.fork` / `binding` / `list.byId`、`archiveSession(id, { stopActivity: true })`、`readAttachment` 单参、`createDrafts(sessionId, files, uploadImages)` / `releaseDraftAttachments`、输入链 `setDraft/addAttachments/submit` 与 `shell.snapshot.draft`、`SettingsForms` + `entry.options.id` + `loader/volatile-update`、`plugins.bundle.config` / `settings.plugin.item` / `conversation.chat.node` / `conversation.chat.assistant-actions` / `conversation.session.header.actions` 五槽、`data-composer-card` / `data-composer-dock` / `data-turn-tail` / `data-chat-anchor-key` / `data-slot` 标记、`workingDirectory.get(session)` 与 `workspace-root/change`、`Session.snapshotEvents()` / `readEvents()`、`SessionStore` 内存 Map 与 `get/list`、`sessionQuery.listSessions/readSession/observeSession`、`AgentRegistry.list/get` 与 `AgentStatus`、`ShellExecutor.resolve/execute/result` + `program.dialect`、连接 `fetch.register`。
- 官方包客户端产物仍为 `__ModuleLoader__.load({id, factory})` 单行包裹；插件客户端继续以同名形态装载，React 保持 external。
- 其它 release notes 条目（辅助模型配置、会话全文搜索、聊天引用 Markdown、插件管理双栏、推荐卡、输入框统计、CUA、IM/QQ/飞书、桌面更新、Forge 变更视图、侧栏 PDF/Office/CodeMirror 等）均不落在插件消费面，逐条核对结论见 §1.1。

### 2.6 官方文档镜像重拉

13 源按 `dsh-v0.4.0-rc.1` tag 重拉，**9 份逐字节相同、4 份有差异**（01 / 08 / 09 / 13，归一化 CRLF 后比较）：`01-quickstart.md` 新增多文件夹工作区与「编辑工作区的文件夹」（座实 I54 语义）；`08-framework-events.md` / `09-architecture.md` / `13-cookbook-extension.md` 为事件示例改名 `agent/request-finish`、agent-loop 描述/关闭顺序、fork 配方改写（Host 内部 `parent.session.readonlyView().fork` + `createFromData`，客户端 `sessions.fork` 契约未变）及删除动态工作流示例行。均已覆盖并更新 `docs/reference/README.md` 头部与第十六次重拉记录。

## 三、实证核验

### 3.1 门禁实跑（本机 0.4.0-rc.1 实装）

| 门禁 | 结果 |
|---|---|
| `npm run typecheck` | 通过（含新 dsh-settings 0.4.0-rc.1 类型） |
| `npm test`（unit） | **681/681**（52 文件；新增 `tests/unit/multi-root.test.js` 24 例覆盖 I54） |
| `npm run test:client` | **144/144**（12 文件；新增 1 例：client 入口 inject 不含旧 timer / std:timer） |
| `npm run test:probe` | **71/71**（3 文件；fork 3 条适配新实现 + timer 键 1 条 + 工作区多目录环境/事件 2 条） |
| `npm run verify:host` | 通过（inject=shell,sessions,agents、端点 13 项、agents 桩访问 1 次） |
| `npm run check:react19` | 通过（react 19.3.1 / react-dom 19.3.1 / @types/react 19.3.4；typecheck 0 错误、client 144/144） |
| `npm run check:dsh` | 全部一致（六条 dsh-* peer 对 0.4.0-rc.1 ✓；cordis 4.3.0 / schemastery 3.19.0 与随包 3.21.0 均命中既有段） |
| `npm run check:upgrade` | 串联三层门禁通过 |

### 3.2 真实宿主与无头浏览器冒烟

- 临时把工作区构建（`lib/` + 更新 peer 的 `package.json`）覆盖到本机 web profile 的 `dsh-recall-plugin` 安装（验证后已恢复原 2.6.10 安装、profile 的 `dsh-settings` junction 以及 `storages`/`sessions`/`dsh-recall-snapshots` 备份），运行 `dsh --profile web --no-open --port 0`：真实宿主启动成功，日志出现 `recall shell dialect probe: pwsh`；`dsh-recall-plugin` 未被兼容门禁跳过（同时官方照旧跳过三个无关第三方插件 `dshmarket` / `dsh-better-sidebar` / `dsh-connect-trae`，均要求旧 minor）。
- 页面 `GET /?token=…`（带 cookie 跟随重定向）返回 **200 / 56,888 B**，页面 HTML 含 `dsh-recall-plugin` 引用；`POST /api/recall/init` 返回 **200** `{ ok: true, root: "d:\\workspace\\dsh-plugin\\dsh-recall-plugin", ... }`。
- 无头 Chromium（Playwright）打开页面：页面正常渲染，`style[data-plugin="dsh-recall-plugin"]` 注入成功（计数 1）——证明 **client 插件在 0.4.0-rc.1 上确实激活并执行了 `apply()`**（若仍声明旧 `timer` 则不会出现该 style）；控制台仅有一条官方 `[connection] generation is still not ready after 3000ms` 时序告警，无插件错误。
- **真实浏览器点击式撤回全链（npm 模式 web profile，临时部署工作区构建）**：打开工作区已有会话，消息行 `.dsh-recall-row` 出现「撤回」按钮 → 点击打开确认面板，显示「整段回退 / 共 2 个文件将变更（修改 1 · 删除 1）：修改 a3.txt、删除 alpha.txt」→ 点击「确认回退」→ 面板出现「回退完成 / 项目已恢复到发送该消息时的状态」，磁盘核对 `a3.txt` 从 `full-chain v3 (after message)` 恢复为 `full-chain v2 (after message)`、`alpha.txt` 被删除（6 → 5 文件），浏览器控制台无插件错误；验证后恢复 profile 与测试数据。
- **多目录真实脚本集成（I54）**：用构建产物 `lib/store.js` + `lib/snapshots.js` 配真实 PowerShell/git 与假 `workspaceRegistry`（临时 `main` + `extra` 两目录）执行 `captureSnapshot` → 修改两目录文件并新增文件 → `diffFor` 得 3 项合并变更（其余目录绝对路径）→ `rollbackFor` 返回 `{ok:true,count:3}`，两目录文件恢复原内容且新增文件被删除；`roots` 记录两目录，零错误。

## 四、结论与残留项

- **是否产生影响**：**是**。本次升级对撤回插件存在 **1 处真实且高影响的破坏（负向，已修复）**，以及 **1 处新功能带来的覆盖限制（负向，已补全）**；其余变更零行为破坏，个别官方修复对插件为弱正向。
- **影响程度与具体表现**：
  1. **客户端 `timer` 服务键迁移（高影响、负向、已修复）**：未修复时 0.4.0 上插件 Host 侧照常（快照/端点/预热都在），但浏览器端 **所有 UI 入口全部静默消失**（撤回按钮、编辑卡、版本翻页器、设置卡片），且零报错，属「功能完全不可用」级别；仅需去掉定时器服务依赖即可完全恢复，对旧版 dsh 零回归。
  2. **多目录工作区（中低影响、负向、已补全）**：官方多目录可写语义带来的覆盖缺口已通过多根实现补全（见 2.3）：快照、预览/回退/救援/意图恢复、忙态检查与维护清理覆盖全部可用目录；旧版 dsh 或单目录工作区行为不变。
  3. **`sessions.fork` 重构（零行为影响）**：公开契约与插件用法不变，仅探针适配新实现（exact cut 只认已存储事件 / `endSeq` 复用 / 子会话自动 attach 工作区）。
  4. **正向项**：Windows 并发创建 Session 列表读取修复降低插件预热/列表/快照管理的偶发抖动；子会话自动挂回来源工作区契合撤回后的导航预期。
- **已改项**：
  1. `src/client/entry.ts` / `src/client/recall-node.ts` / `src/types/client-contract.ts`：移除 client `timer` 服务依赖，复制提示改原生 `setTimeout`。
  2. `src/host/store.ts` / `snapshots.ts` / `routes-core.ts` / `routes-manage.ts` / `index.ts` / `maintenance.ts` / `intent-journal.ts` / `agent-busy.ts`（新增）/ `src/types/*`：I54 多目录覆盖实现（目录解析与过滤、逐目录 store/索引/diff/回退/救援/意图恢复、`agentBusy`、维护与删除、队列锁）。
  3. `tests/client/app.test.ts` / `tests/client/helpers.ts`：入口 inject 回归测试与桩同步（client 144）。
  4. `tests/unit/multi-root.test.js`：I54 24 例单测。
  5. `tests/probe/api-surface.test.js`：fork 切点探针适配 0.4.0 实现（保留旧线分支）+ timer 服务键探针 + 工作区多目录环境/事件探针（probe 71）。
  6. `package.json` / `package-lock.json`：六条 `dsh-*` peer 追加 `|| >=0.4.0-rc.1 <0.5.0`，`dshReleases` 补 `0.4.0-rc.1`。
  7. 文档同步：`docs/reference/` 4 份覆盖 + `README.md` 头部/重拉记录；`docs/dsh-contract.md`；`docs/compat-audit.md`（头部 0.4.0-rc.1 段 + I53/I54 + I6/I7 复核注）；`AGENTS.md`（I53/I54）；`README.md` / `README.en.md`（DSH 徽章/支持版本/peer 段/多目录覆盖说明）；`CHANGELOG.md`。
- **残留项处理结果**：
  1. 多目录工作区覆盖（I54）：**已实现并验证**（代码、24 例单测、2 条探针、真实 git 脚本多目录集成、文档同步）。
  2. npm 模式 profile 真实浏览器撤回全链：**2.7.0 已发布**（npm latest，GitHub Release `v2.7.0`），web profile `pnpm update dsh-recall-plugin` 实装 2.7.0 后无头浏览器点击全链（预览 2 文件变更 → 确认回退 → 回退完成，磁盘恢复/删除正确、无插件错误）通过（见 3.2）；发布前另已用临时部署工作区构建完成同链路验证。
