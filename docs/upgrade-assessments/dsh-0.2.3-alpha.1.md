# dsh v0.2.3-alpha.1 升级影响评估

> 类型：dsh 版本升级影响评估（版本快照文档，随版本归档，无完成态流转、不进 plans 状态目录）
> 评估对象：[dsh-v0.2.3-alpha.1](https://github.com/deepseek-ai/deepseek-harness/releases/tag/dsh-v0.2.3-alpha.1)（prerelease，0.2.3 线首个 alpha，commit `d98f5d6`，2026-11-22 发布，29 位贡献者）
> 本地基线：升级前全局实装 `@deepseek-ai/dsh@0.2.2-rc.3`；本轮**跨过 `0.2.2-rc.4` / `rc.5` 两个未核验候选版**，为三版合并增量。对照源：[dsh-0.2.2-rc.3.md](./dsh-0.2.2-rc.3.md)
> 评估方式：release notes 逐条筛查（9 新增 / 19 优化 / 23 修复 / 24 其他）＋ 消费面 `.d.ts` 与实现字面量核对 ＋ 门禁实跑 ＋ 镜像 13 源重拉
> 总结论：**插件侧功能零破坏，撤回主链路零改码**；两处落地动作——① 兼容声明必须扩 peer 段（`>=0.2.2-alpha.1 <0.3.0` 在 npm 的严格 prerelease 门槛下放行不了 `0.2.3-alpha.1`，不扩段会让 `npm install` 报 peer 不满足；DSH 启动门禁因 `includePrerelease: true` 仍放行，两条判据不一致）；② 会话目录被 `enter_worktree` 移动后，快照根必须跟 `workingDirectory` 现值而不是不可变的 `header.cwd`（观察项 ①，本轮已修）。
> **但这一版宿主本身装坏了**：`dsh-app-boot` 导入的 4 个 `cordis-plugin-loader` 导出在唯一满足 peer `~1.1.0` 的 1.1.0 里全部不存在，`dsh` CLI 启动即 `SyntaxError`（§三 阻塞项，registry tarball 双向复核）。因此本轮的「兼容性」结论只覆盖 API 面，实际可用性等上游补发 loader 后再验。

## 一、更新日志梳理与初步判断

本版 75 条改动里，按插件消费面筛出 14 条需要判断的，其余（代码审阅 / 连接器 / 桌面安装器 / Computer Use / Office / 已读未读 / 推荐插件）与插件零交集，逐条排除见 §1.2。

### 1.1 需判断的条目

| 变更 | 类别 | 初判 | 核查结果 |
|---|---|---|---|
| **分支会话创建接口调整：自定义 fork 调用需同时提供完整历史与 `parentSource`** | 其他（迁移） | **高相关**——撤回主链路就是 `sessions.fork` | **零影响**。变更是**持久化层内部 seam**：`SessionPersistence.create(header, { parentSource: { sessionId, endSeq, events } })`（`dsh-session-persistence/lib/types/index.d.ts:59-66`），调用方是 Host 的 `sessions.fork` 实现，它自己按 `request.sessionId` + `atSeq` 边界构造 `parentSource` 与 `seed`（`dsh-api-session-controller/lib/index.js:861-872`）。**公开面逐字未变**：`ISessions.fork({ sessionId, atSeq?, increaseTitle?, onCreated?, allowMigration? }) => Promise<SessionId>`（`dsh-api-session-controller/lib/types/client/contract/sessions.d.ts:146-153`），探针「sessions.fork 签名」与「切点语义」两组全绿 |
| **会话状态迁到新包 `dsh-client-ui-session-status`，读取会话状态的插件须在 `inject` 中声明** | 其他（迁移） | **高相关**——`inject` 缺项会让 fiber 永久 pending、UI 静默消失（I10） | **零影响**。插件不读会话状态（忙碌/未读/运行态），`inject` 仍是 `['slots','sessions','workspaces','uiWorkspace','timer']`；五个服务在 0.2.3-alpha.1 全部在位（`sessions` 见 `contract/sessions.d.ts:61`、`workspaces` 见 `dsh-api-workspace-controller/lib/types/client/index.d.ts:19`、`uiWorkspace` 见 `dsh-client-ui-workspace/lib/types/client/navigation.d.ts:119-124`、`timer` 见 cordis-client-runner 的 `TimerService`、`slots` 由探针钉住） |
| **客户端插件产物结构：样式改由框架在挂载时安装，CSS Modules 类名格式变化** | 其他（迁移） | **中相关**——插件自带样式表 | **零影响**。官方所说的「框架安装样式」是**动态插件 runner** 的 `DynamicCordisStyles`（`dsh-cordis-client-runner/lib/types/client/evaluator.d.ts:35-49`，`evaluateClientHalf(..., styles)`），作用于运行时创建的 Cordis 插件，不是已安装 bundle 的加载路径；官方 bundle 仍以 `window.__ModuleLoader__.load({id, factory})` 首行注册（`dsh-api-session-controller/lib/client.js:1`），与本插件产物形态一致。插件 CSS 只用自建 `.dsh-recall-*` 类名 + `--dsw-*` 设计令牌（`src/client/css.ts`），**零处引用官方 CSS Modules 类名** |
| **模块导出入口规范化：移除测试专用导出与旧子路径，类型改从 `/types` 或包根导入** | 其他（迁移） | **中相关**——插件静态 import 两个官方包 | **零影响**。运行时只有两处 import：`@deepseek-ai/dsh-settings`（包根，`exports` 的 `"."` 仍在）与 `@deepseek-ai/schemastery`；`dsh-settings` 根面运行时导出只剩 `redactSecrets` 与 `SettingsForms`（含默认导出），`installSettingsSection` / `installSection` 均已不存在——插件的两代面分流正是判它们的缺席（`settings-bridge.ts:74`），落进新面分支（`describe`/`update` + `loader/volatile-update`），行为与 rc.3 一致 |
| **同步 Cordis 上游至 4.0.0-rc.12，调整 loader / YAML 解析 / 配置校验** | 其他（迁移） | **中高相关**——`inject`、patch 层、volatile 热更都在 Cordis | **零影响**。实装 cordis `4.1.0`（落进 peer `^4.0.1`）；`loader/volatile-update` 仍按 fiber 派发且 ref 先行提交（探针 I39 断言 `fiber.ctx.emit(self, "loader/volatile-update", paths)` 命中）；`cordis.patch.yml` 的单条 `insert`（`id: recall`）语义未变，`verify:host` 装配断言全过 |
| **系统指令改为按来源增量更新、压缩后重建** | 其他（消息处理） | **中相关**——消息处理机制变更 | **零影响**。落地为 `system/message` 事件的提交策略（`09-architecture.md` 本轮更新段：systemUpdates / 压缩后重建 system head）；插件只消费 `user/message`、`turn/end`、`agent/inbox/spliced`，不读 `system/message`，也不读 `seq`/`surface` |
| **各类工具失败结果统一携带结构化错误名与错误码，部分既有错误码改名** | 其他（API） | 低 | 零交集——插件不消费工具结果；`diagnostics.ts` 的 git/磁盘分类来自 shell 输出而非官方错误码 |
| **`list_agents` 同时返回并发占用、上限与成员列表，读取结构化结果的调用方改从 `agents` 字段查** | 其他（工具） | 低 | 零交集——改的是**工具**返回值；插件读的是 `agents` **服务**的 `list()`（P0-1 运行中拦截），探针「AgentRegistry / AgentStatus」全绿 |
| **移除 `working_directory` 与委派 cwd 参数，工作树改用 `enter_worktree` / `exit_worktree`；旧会话恢复到原项目** | 其他（运行时） | **高相关**——快照根此前只读 `header.cwd` | **已修（见 §三 观察项 ①）**。官方把会话目录拆出了 header：`header.cwd` 是**不可变的原项目**，`enter_worktree` / `exit_worktree` 只经 `ctx.workingDirectory.set` 提交 `workspace-root/change`，现值在服务的 projection 里（`dsh-working-directory/lib/types/index.d.ts`：「the immutable Session header retains the original project」）。插件原先只读 header，于是工作树里的消息会把**原检出目录**快照进 store，回退也落在原检出上。现在 `resolveRoot` 优先取 `workingDirectory.get(session)`，服务缺席/抛错回落 header.cwd（旧版 dsh 行为不变） |
| **会话存储支持实验性 SQLite 后端（需手动配置，默认仍 JSONL）** | 其他（存储） | **中相关**——`readSession` / `observeSession` 是 cutSeq 兜底链 | **零影响（默认路径）**。`dsh-session-persistence-sqlite` 与 jsonl 后端同实现 `SessionPersistence` 抽象，`sessionQuery` 的 `listSessions` / `readSession` / `observeSession` 签名未变（探针 + `.d.ts` 核对）；仅在用户显式切换后端时才走新实现，未实测 → 观察项 ② |
| **`fileAddressFor` 改为返回携带绝对路径的地址，依赖相对地址的插件需适配** | 修复（生态） | 低 | 零交集——全仓库检索 `fileAddressFor` **0 处消费** |
| **空白输入框按 ↑ 召回本会话已发送消息，不覆盖正在编辑的草稿** | 优化 | **中相关**——与草稿回填同一条输入态 | **正向**。插件回填写的是草稿（`setDraft`），该召回明确「不覆盖草稿」，两者不争同一状态；草稿为空时 ↑ 召回恰好是有用的补充 |
| **修复切换会话时草稿附件丢失，上传与预览也保留** | 修复 | **中相关**——回填附件跨会话 | **正向**。撤回后附件重新登记发生在子会话上，官方草稿生命周期的这次修复直接加固该链路 |
| **改善分支会话阅读与创建体验，继承历史与新消息之间显示分隔线** | 优化 | 低 | **正向**——fork 子会话的可读性改善，与版本翻页器的 `‹ X/N ›` 体验同向 |

### 1.2 逐条排除的其余改动

- **代码审阅 / Forge 扩展 / GitLab 合并**：新页面与扩展 API（`13-cookbook-extension.md` 本轮新增 Forge 评审段），插件未注册相关槽或服务。
- **插件市场 Git 仓库源、连接器账号（Linear / Notion / 飞书 / 企微 / 腾讯会议 / 钉钉）、MCP OAuth**：插件分发与账号域，零交集。
- **会话状态区域、已读未读、时间线插件、个性化推荐默认开启**：侧栏与消息区的新 UI；插件注册的五个槽（`conversation.chat.node` / `conversation.chat.assistant-actions` / `conversation.session.header.actions` / `settings.plugin.item` / `plugins.bundle.config`）均未改动。
- **`ctx.deepseekAuth` 收敛、SDK `permissionMode`、Python PTC 移除、Node PTC 变量保留、MCP 按需加载、Computer Use、Office `/office`、图片上传重试**：模型侧与工具侧，插件零消费。
- **桌面版菜单 / Cmd+W / 安装器 / 剪贴板 / Home·End**：应用层，不进 npm 包。

## 二、实证核验

### 2.1 门禁实跑（本机 0.2.3-alpha.1 实装）

| 门禁 | 结果 |
|---|---|
| `npm run typecheck` | 通过 |
| `npm test`（unit） | **639/639**（51 文件；含本轮新增 `store-working-directory.test.js` 7 例） |
| `npm run test:client` | **143/143**（12 文件） |
| `npm run test:probe` | **66/66**（61 API 字段探针 + stdin + store-probe，直接读取 0.2.3-alpha.1 实装的 `.d.ts`；含本轮新增 workingDirectory 3 条） |
| `npm run verify:host` | 通过（inject=shell,sessions,agents，端点 13 项） |
| `npm run check:dsh` | 修复前红：镜像/契约两处版本字段 + **六条 dsh-* peer 越界**；扩段与回填后全绿（cordis `4.1.0` / schemastery `3.19.0` 在范围内） |

### 2.2 不变量复核

- **`sessions.fork`**：公开签名与切点语义未变（§1.1 第 1 行）；`buildForkSeed(events, boundary)` 仍是「保留继承前缀 + 合成收尾事件」（`dsh-session/lib/types/fork.d.ts`）。插件只传 `{ sessionId, atSeq }`，不传 `increaseTitle` / `onCreated` / `allowMigration`。
- **事件集**：`user/message`、`turn/start`、`turn/end`、`agent/inbox/spliced`、`session/end-seed`、`session/title` 在 `dsh-session/lib/index.js` 中全部命中；`KNOWN_SESSION_EVENT_TYPES` 的「表外类型需带 `ignorable` 才可读」规则不变（插件不写 session 记录，无影响）。
- **归档**：`uiWorkspace.archiveSession(sessionId, { stopActivity? })` 与 `workspaces.archiveSession` 签名未变（`navigation.d.ts:67-69`）；归档集合 `archivedSessionIds` 仍在 `workspaces.list` 快照面上（版本翻页器「切换」闸门依据）。
- **队列清理**：`session` 面 `updateQueue(itemId, { kind: 'remove' })` 仍在（`client-contract.ts` 的 G1 链），未改名。
- **输入链**：`setDraft` / `addAttachments` / `submit()` / `createDrafts` / `releaseDraftAttachments` 由探针 I34 逐项钉住，全绿。
- **附件回读**：`binding(sessionId).session.readAttachment(...)` 的两代入参探测（B1）全绿。
- **DOM 标记**（编辑卡的上下文 chip 与锚点恢复依赖）：`data-composer-card`、`data-slot`（含 `conversation.input.permission` / `conversation.input.model`）、`data-turn-tail`、`data-chat-anchor-key` 在新版客户端产物中均有命中。
- **设置面**：新面仍是 `SettingsForms`（`describe`/`update` 在、`installSection`/`register` 不在），`isLegacySettingsFace` 判据不变，插件走 `loader/volatile-update` 热更分支。

### 2.3 与 rc.3 基线的差异范围（证据边界）

本轮为**就地覆盖升级**，旧实装树已不在，未做「两棵实装树逐文件 SHA256」——这是与 rc.1/rc.2/rc.3 三轮评估的方法学差异，故证据改用三重锚点：① 58 条 API 字段探针直接读新版 `.d.ts`；② 消费点逐个 `.d.ts` / 实现字面量核对（本文 §1.1、§2.2 每行都给出文件与符号）；③ 门禁实跑。包集合由 rc.3 的 337 增至 **349**（增量跨 rc.4 / rc.5 / alpha.1 三版，未逐版拆分）；`dsh` 主包 `engines.node >= 24.9.0` 未变。

### 2.4 镜像回填

`docs/reference/` 13 个源按 `dsh-v0.2.3-alpha.1` tag 重拉：**9 份逐字节相同，4 份有差异**，均不落插件消费面：

- `01-quickstart.md`：仅新增一条指向 `session-control.zh.md` 的链接；
- `09-architecture.md`：fork 配方由 `ctx.agents.create({ sessionId, seed, … })` 改为 `{ sessionId, source, inheritedEventCount, … }`（即 §1.1 第 1 条的文档侧对偶），外加系统提示词增量提交/压缩后重建的描述；
- `12-cookbook-settings-card.md`：文档链接改指 `ui-plugin-manager` 的配置页说明；
- `13-cookbook-extension.md`：新增 Forge 评审扩展（`forgePanel.registerLens`）与文档导航。

## 三、结论与残留项

- **阻塞（上游缺陷，非插件缺陷）：`dsh@0.2.3-alpha.1` 装上后 CLI 无法启动**。`dsh-app-boot@0.2.3-alpha.1/lib/index.js:7` 从 `@deepseek-ai/cordis-plugin-loader` 导入 `EntryValidationError` / `formatIssues` / `relocate` / `validateOptions`，而唯一满足其 peer `~1.1.0` 的发布版 loader 是 **1.1.0**，这四个导出一个都没有（`export { Entry, EntryGroup, EntryTree, GlobalRealm, Group, Loader, LocalRealm, ModuleLoader, Realm, evaluate, interpolate, isJsExpr }`）。实证：`npm pack` 直接取 registry tarball 复核，app-boot tarball 头部确有该 import、loader 1.1.0 tarball 确无这些符号，loader 已发布版本上限就是 1.1.0（`dist-tags.latest = 1.1.0`）。`dsh --help` 立刻 `SyntaxError: ... does not provide an export named 'EntryValidationError'`。结论：**本版宿主起不来，等上游补发 loader（或 alpha.2）；插件侧无法绕过**。同时 `@deepseek-ai/dsh` 的 `dist-tags` 仍是 `latest/next = 0.2.2-rc.5`、`alpha = 0.2.3-alpha.1`，说明这版尚未被标为可用。建议：保持 `0.2.2-rc.5` 为日常环境，`0.2.3-alpha.1` 仅在修复后复验。
- **撤回主链路零改码**：`sessions.fork` / 快照 / 回退 / 队列清理 / 输入链全部未动；本轮唯一代码改动是根解析跟随会话当前目录（观察项 ①），`lib/index.js` 与 `lib/store.js` 随之重建。
- **必须扩 peer 段（已做）**：六条 `@deepseek-ai/dsh-*` 追加 `|| >=0.2.3-alpha.1 <0.3.0`；`dsh.compatibility.dshReleases` 补 `0.2.3-alpha.1: compatible`。原因不是功能不兼容，而是 **npm 的 prerelease 门槛**要求同 tuple 且带预发布的比较器——`semver.satisfies('0.2.3-alpha.1', '>=0.2.2-alpha.1 <0.3.0')` 为 false，加 `includePrerelease: true` 才为 true。官方启动门禁（`dsh-app-boot` 的 `unmetRequirements`）用的正是 `includePrerelease: true`，所以门禁会放行；不扩段只会在 `npm install` 侧报 peer 不满足。两侧判据不一致这件事已写入 README 双语的开窗说明。
- **观察项 ①（已修，本轮唯一代码改动）**：`enter_worktree` 把会话目录移进工作树后，插件此前只读 `session.header.cwd`（原项目），于是**在工作树里发的消息快照的是原检出目录**，回退也改写原检出——写的树与用户正在编辑的树不是同一棵。现在 `rt.resolveRoot` 优先取 `workingDirectory.get(session)`（纯内存读，无 IO），服务缺席或抛错回落 header.cwd；跨会话「同工作区有 agent 在跑」的忙碌判定（`agentBusy`）同样改用该现值。**回落即旧行为**：没有目录移动的会话，服务返回值就是 header.cwd，行为逐字不变。副作用：会话的多个 store 会并存（原检出 + 各工作树），`preview`/`execute` 本就按快照记录里的 `root` 定位 store，故跨根撤回仍回退到该快照所属的树。残留：宿主重启后、会话尚未 live 时 `init` 只能按持久化 header 解析（`workingDirectory.get` 需要 Session 对象），工作树里的快照要等该会话 live（打开对话）或下一条消息触发索引载入才重新可见。回归钉：`tests/unit/store-working-directory.test.js` 7 例 + 探针 3 条。
- **观察项 ②（已核对实现，风险降级）**：实验性 SQLite 会话存储后端可替换 `sessionPersistence` 实现，而 `sessionQuery` 只依赖抽象面——`readColdSessionLog` 走 `persistence.open(sessionId, 'read', ...)`、`observeSession` 走 `_observations.read(...)`、`listSessions` 走 `_corpus`，`dsh-session-query` 全实现里零处 `sqlite` / `jsonl` 字面量分支，故换后端不改插件侧契约。未做「真启用后端 + 撤回」的活体复验（见阻塞项：本版宿主起不来），启用该后端后仍按 [compat-audit.md](../compat-audit.md) I35 重跑一轮切片复查。
- **观察项 ③（阻塞，非「未做」）**：真实浏览器活体回归**无法执行**——`dsh` 0.2.3-alpha.1 的 CLI 在本机直接抛 `SyntaxError`（见上方阻塞项），宿主进程起不来，网页与 `/api/recall/*` 都无从访问。等上游补发后按 [smoke-checklist-records.md](../plans/completed/smoke-checklist-records.md) 补跑一轮撤回全链；本轮以静态面（消费点逐项 + 66 条探针 + 装配断言 + 639 单测）支撑结论。
