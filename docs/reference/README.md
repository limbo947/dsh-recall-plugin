# 官方文档镜像（docs/reference）

> 用途：dsh 插件开发相关官方文档的本地副本，改代码前优先查这里，避免每次联网翻文档。
>
> 归档日期：2026-12-28，对应 [deepseek-harness](https://github.com/deepseek-ai/deepseek-harness) 仓库 `dsh-v0.4.0-rc.1` tag `docs/` 目录（raw.githubusercontent 按 tag 拉取；直连可用，无需代理）。
>
> 归档 dsh 版本：0.4.0-rc.1（`npm run check:dsh` 的漂移比对基准；重拉镜像后同步更新本字段，见下方「更新方式」）
>
> 在线站点：https://deepseek-harness.github.io/deepseek-harness/ ｜ 每份文件头部都带「来源」注释，可溯回官方原文。

## 文件清单

| 文件 | 主题 | 官方页面 |
|---|---|---|
| [01-quickstart.md](./01-quickstart.md) | 快速开始：Web UI、工作区、运行任务 | [guide/quickstart](https://deepseek-harness.github.io/deepseek-harness/guide/quickstart) |
| [02-basic.md](./02-basic.md) | 第一个插件：入口形态（name + apply）、inject、三种形态 | [develop/basic/](https://deepseek-harness.github.io/deepseek-harness/develop/basic/) |
| [03-basic-tool.md](./03-basic-tool.md) | 开发一个 Tool（工具定义 DSL）——本项目未注册 tool，留作参照 | [develop/basic/tool](https://deepseek-harness.github.io/deepseek-harness/develop/basic/tool) |
| [04-config.md](./04-config.md) | 插件配置：Schema 校验、无硬编码可调参数、配 HMR | [develop/basic/config](https://deepseek-harness.github.io/deepseek-harness/develop/basic/config) |
| [05-publish.md](./05-publish.md) | 打包与安装：bundle/profile 双 manifest、patch 层语义、`engines.dsh` 版本声明（0.2.1-alpha.4 新增段）、git 安装的 prepare 授权 | [develop/basic/publish](https://deepseek-harness.github.io/deepseek-harness/develop/basic/publish) |
| [06-framework.md](./06-framework.md) | 插件与生命周期：Fiber 状态机、自动清理、HMR | [develop/framework/](https://deepseek-harness.github.io/deepseek-harness/develop/framework/) |
| [07-framework-service.md](./07-framework-service.md) | 服务与依赖：Service 类、跨插件提供能力 | [develop/framework/service](https://deepseek-harness.github.io/deepseek-harness/develop/framework/service) |
| [08-framework-events.md](./08-framework-events.md) | 事件系统：事件域、事件映射 | [develop/framework/events](https://deepseek-harness.github.io/deepseek-harness/develop/framework/events) |
| [09-architecture.md](./09-architecture.md) | 架构总览：事件域选择、轮次流程、会话日志、扩展点归属 | [reference/](https://deepseek-harness.github.io/deepseek-harness/reference/) |
| [10-cordis-primer.md](./10-cordis-primer.md) | Cordis 入门：底层框架速览 | [reference/cordis-primer](https://deepseek-harness.github.io/deepseek-harness/reference/cordis-primer) |
| [11-cookbook-conversation-node.md](./11-cookbook-conversation-node.md) | Conversation 组装与业务节点扩展路径（官方 cookbook 版 adding-a-conversation-node 已并入 subsystems/conversation；本项目撤回按钮槽位 `conversation.chat.node` 仍按此文档核验） | [reference/cookbook/adding-a-conversation-node](https://deepseek-harness.github.io/deepseek-harness/reference/cookbook/adding-a-conversation-node)（在线站点构建滞后，仍展示 cookbook 版） |
| [12-cookbook-settings-card.md](./12-cookbook-settings-card.md) | 实操：添加设置卡片（本项目设置页卡片 slot） | [reference/cookbook/adding-a-settings-card](https://deepseek-harness.github.io/deepseek-harness/reference/cookbook/adding-a-settings-card) |
| [13-cookbook-extension.md](./13-cookbook-extension.md) | 扩展实操手册：功能 → 能力映射总表 | [reference/cookbook/extension-cookbook](https://deepseek-harness.github.io/deepseek-harness/reference/cookbook/extension-cookbook) |

## 与 AGENTS.md 合规清单的对应

| 合规条目 | 支撑文档 |
|---|---|
| #1 入口形态 / inject | 02-basic.md、06-framework.md |
| #2 注册即自动清理 | 06-framework.md |
| #3 Config = Schemastery schema / 参数可配置 | 04-config.md |
| #4 bundle patch 按行替换语义 | 05-publish.md |
| #5 HMR 无跨 apply 状态 | 04-config.md、06-framework.md |
| #6 事件域选对（session/event 持久事实） | 09-architecture.md、08-framework-events.md |
| #7 扩展点归位（Chat 节点 / 设置卡片 / fork） | 09-architecture.md、11、12、13 |

## 更新方式

官方源在 deepseek-harness 仓库的 `docs/` 目录。镜像文件头部**没有**「来源」注释（与旧版 README 声称不符，2026-09-01 重拉时确认）；各文件与官方源路径的对应关系如下，重拉时按此表覆盖同名文件（2026-08-31 归档后官方重构过 docs/ 目录，源路径已从 `docs/guide|develop` 迁至 `docs/user/guide|develop` 等新位置）：

| 镜像文件 | 官方源路径（master `docs/`） |
|---|---|
| 01-quickstart.md | `user/guide/index.zh.md` |
| 02-basic.md | `user/develop/basic/index.zh.md` |
| 03-basic-tool.md | `user/develop/basic/tool.zh.md` |
| 04-config.md | `user/develop/basic/config.zh.md` |
| 05-publish.md | `user/develop/basic/publish.zh.md` |
| 06-framework.md | `user/develop/framework/index.zh.md` |
| 07-framework-service.md | `user/develop/framework/service.zh.md` |
| 08-framework-events.md | `user/develop/framework/events.zh.md` |
| 09-architecture.md | `architecture.zh.md` |
| 10-cordis-primer.md | `cordis-primer.zh.md` |
| 11-cookbook-conversation-node.md | `subsystems/conversation.zh.md`（原 cookbook adding-a-conversation-node 并入） |
| 12-cookbook-settings-card.md | `cookbook/adding-a-settings-card.zh.md` |
| 13-cookbook-extension.md | `cookbook/extension-cookbook.zh.md` |

> 重拉后**必须同步更新**本文件头部的「归档日期」与「归档 dsh 版本」两个字段——`npm run check:dsh` 据此检测镜像漂移（版本一致才安静退出）。

```powershell
# 示例：重拉架构总览（其余文件路径见上表）
iwr -UseBasicParsing 'https://raw.githubusercontent.com/deepseek-ai/deepseek-harness/master/docs/architecture.zh.md' -OutFile '.\09-architecture.md'
```

直连失败时加 `-Proxy 'http://127.0.0.1:48046'`。

> 2026-09-24 重拉记录：本机 `Invoke-WebRequest`（直连与官方代理两种通道）均在 TLS 握手阶段失败
> （`The SSL connection could not be established`），改用 `curl.exe`（系统自带，`curl.exe -sS -m 60 -o <文件> <URL>`）
> 直连即成功——个别文件需重试 1–2 次（首次 0 字节）。镜像文件统一 LF、无 BOM，比对时应先归一化 CRLF 再逐字节比较。
>
> 2026-09-24 二次重拉（`dsh-v0.1.7-rc.1` → `dsh-v0.1.7-rc.2`）：13 源中仅 `09-architecture.md` 有实质差异
> （3 处替换、净 +55 字符：「循环发送不可变请求」措辞收紧；「模型可见即已记录」新增「工具变更不依赖能力；
> [Session 工具历史](../packages/core/session/README.zh.md)提供提供方声明」；系统提示词段补「包括同时发生的
> 受支持工具更新」——后两处对应本版新增的工具热更能力），其余 12 份逐字节相同。
>
> 2026-09-29 三次重拉（`dsh-v0.1.7-rc.2` → `dsh-v0.2.0-rc.1`）：13 源中同样只有 `09-architecture.md` 有实质差异
> （新增一行「失败步骤会[记录缺失的工具结果](../packages/core/agent-loop/README.zh.md#understand-the-implementation)。」，
> 净 +121 字节——对应本版「修复工具调度异常后对话无法继续」的 `ToolCallRecovery` 重构），其余 12 份逐字节相同。
>
> 2026-09-29 四次重拉（`dsh-v0.2.0-rc.1` → `dsh-v0.2.0-rc.2`）：13 源中依旧只有 `09-architecture.md` 有实质差异
> （「桌面应用」段重写：桌面端在签名资源内携带精确匹配的 dsh 运行时、`Desktop 与 npm CLI 共享产品数据，但包、启用选择与锁文件保持独立。
> Desktop 内置 CLI 管理其已初始化的插件。」，净 **−173 字符**——对应本版「桌面端可在菜单栏管理/安装 dsh 命令与插件」的新能力，
> 属桌面载体说明的措辞更新），其余 12 份逐字节相同；本轮直连 `raw.githubusercontent` 一次成功，无需代理或重试。
>
> 2026-10-03 五次重拉（`dsh-v0.2.0-rc.2` → `dsh-v0.2.1-alpha.1`）：13 源中 **4 份有实质差异、9 份逐字节相同**——
> 01-quickstart 新增「在反向代理之后发布 Web UI」链接（对应 `--public-url`）；09-architecture 两处：桌面端
> 「默认端口为 `19387`」改「默认监听系统分配的端口」（对应 Windows 保留端口启动修复）、「运行时不变量检查模型请求是否可重建」
> 句改「每个模型请求都必须能从日志重建」（invariant 插件移除的文档同步）；11-cookbook-conversation-node 工具 delta 匹配
> 语义放宽（名称未到达即可按 callId 匹配 start、准备态 Tool 节点延后显示）+ 新增 `ConversationNodeDefinitionInput`
> 表形式注册说明；13-cookbook-extension 两处链接改指 reference 新路径 + 定时任务投递改
> `followup(…, {source: {kind: 'schedule'}})`（对应自动化任务改 Web 内置能力）。本轮直连 `raw.githubusercontent` 一次成功（首轮缺
> 4 文件系执行环境中断，补齐后 13/13 齐），无需代理或重试。
>
> 2026-10-09 六次重拉（`dsh-v0.2.1-alpha.1` → `dsh-v0.2.1-alpha.2`）：13 源中 **仅 `09-architecture.md` 有实质差异、其余 12 份逐字节相同**。
> 该份净 **+68 字节**，五处——① 删去两句冗余导语（「建议使用 agent 探索代码库」「以下是向 Cordis 树贡献内容的部分核心包」）；
> ② patch 层语义扩写：新增「`preset` patch 在目标声明的 `config.plugins` 内应用这些操作，沿用相同的层优先级」；
> ③ 核心包表**移除 `webhook/webhook` 行**（webhook 整族包在本版被删，与全树 diff 的「仅 alpha.1 有」清单互证）；
> ④ AgentLoop 与轮次流程伪代码改写：「project runtime context at fallback」「reconcile retained runtime context」、
> 「每次尝试刷新已注册运行时事实、协调绑定的提示词、仅接纳一次用户消息并恢复被移除的运行时上下文」（对应 pi-ai 路由的动态工具增删与系统提示词更新）；
> ⑤ 新增「[工作目录](subsystems/working-directory.zh.md) 提供用户上下文和执行路径，**不改变原始项目标识、沙箱写入根目录或已有进程目录**」
> —— 此句是本轮对撤回插件的关键澄清（工作目录切换不动写入根，影子仓库范围假设不受影响）；Agent Teams 描述改「持久 roster、任务状态和**直接 inbox 消息**协作」（对应 inbox 直投重构）。
> 本轮直连 `raw.githubusercontent` 一次成功，13/13 齐，无需代理或重试。
>
> 2026-10-14 七次重拉（`dsh-v0.2.1-alpha.2` → `dsh-v0.2.1-alpha.3`）：13 源中 **11 份逐字节相同、2 份有差异**。
> ① `05-publish.md` 净 **+9 字节**（一处）：`--from-default-profile` 语义由「创建 profile」改为「**创建或重置** profile」——
> 对应本版「重建已有自定义配置时会替换该配置及其插件和设置」的行为变化；
> ② `11-cookbook-conversation-node.md` 净 **+1880 字节**（+16 行）：新增 `exclusive: true` 认领语义段（同一 target 上
> 专用 Definition 与通用 Definition 的事件归属，与 `ConversationMatchResult.exclusive` 对偶）与 `groupTree` 行位置声明表
> （exchange/input/turn/process 四档，对应 ui-chat 新增 `contract/group-tree.d.ts`）。
> 本轮改用 Node fetch 直连拉取（PowerShell `Invoke-WebRequest` 未测；首文件 1 次重试后 13/13 齐）。
>
> 2026-10-15 八次重拉（`dsh-v0.2.1-alpha.3` → `dsh-v0.2.1-alpha.4`）：13 源中 **12 份逐字节相同、仅 `05-publish.md` 有差异**
> （净 **+365 字节 / +245 字符（+2 行）**）：新增 **`engines.dsh` 版本声明段**——「组合包用 `engines.dsh` SemVer 范围声明支持的
> DSH 版本（例 `"engines": { "dsh": ">=0.2.0 <0.3.0" }`）；安装和 profile 启动会拒绝当前运行的 DSH 不满足该范围的组合包；
> 没有 `engines.dsh` 时，改为检查其 `@deepseek-ai/dsh*` peer 依赖范围」——对应本版 `dsh-app-boot` 兼容性门禁的
> 「`engines.dsh` 优先判定」变更（本插件未声明 `engines.dsh`，走 peer 路径；核验见
> [upgrade-assessments/dsh-0.2.1-alpha.4.md](../upgrade-assessments/dsh-0.2.1-alpha.4.md)）。本轮 Node fetch 直连一次成功，13/13 齐，无需代理或重试。
>
> 2026-10-17 九次重拉（`dsh-v0.2.1-alpha.4` → `dsh-v0.2.1-rc.2`，跨 `alpha.5` / `rc.1` 两版）：**13 源全部逐字节相同**（归一化 CRLF 后比较，delta 均为 0 B）——首次出现零差异轮次。
> 与代码面证据一致：rc.1 的 release notes 虽汇总了自 v0.2.0-rc.2 以来的全部变更（含大量 Breaking），但插件消费面文档无措辞调整；rc.2 自身只有模型适配与 Search/Fetch API 两条新特性。
> 本轮 Node fetch 直连一次成功，13/13 齐，无需代理或重试，**无文件覆盖**（仅更新头部两字段）。
>
> 2026-10-24 十次重拉（`dsh-v0.2.1-rc.2` → `dsh-v0.2.1-rc.3`）：**13 源再次全部逐字节相同**（归一化 CRLF 后比较，delta 均为 0 B）——连续第二轮零差异。
> 与代码面证据一致：rc.3 只有 6 个 commit（Views/侧栏 More 菜单、新会话草稿修复、API Key 路由模型列表），改动全在 `packages/client/**` 与 `packages/llm/**`，未触及 `docs/`。
> 本轮 Node fetch 直连一次成功，13/13 齐，无需代理或重试，**无文件覆盖**（仅更新头部两字段）。
>
> 2026-10-28 十一次重拉（`dsh-v0.2.1-rc.3` → `dsh-v0.2.2-alpha.2`，跨 rc.4 / alpha.1 / alpha.2 三版）：13 源中 **3 份有实质差异、10 份逐字节相同**。
> 三处差异都印证 release notes 的「插件系统」条目，且**都不落在本插件消费面**（插件不注册工具、不写 `agent/request`、不用会话投影、不调 `agents.create`）：
> ① `08-framework-events.md`（净 −18 B，一处）：事件示例列表删去 `agent/request`——该 hook 本版降级为「不改提供方/模型/推理强度」的控制参数 hook；
> ② `09-architecture.md`（净 +41 B，五处）：AgentLoop 初始化顺序明确为「Session 完成 `session/created` → 工厂 setup → `agent/created`」；
> 提示词组装段重写（组装前把 Session 模型选择快照进 `AssembleContext.modelSelection` / `agent/pre-step.modelSelection`，`agent/request` 标注为已弃用的控制参数 hook）；
> 新增 `ctx.tools.execute()` 行；投影 seam 段改写（领域服务等待注册完成、内部持句柄、`AgentRegistry.turnBoundaryOf(session)`）；
> **fork 配方改为 `ctx.agents.create({ sessionId, seed, inheritedEventCount, meta: { isSeeded: true } })`**——不再写 `parentSession` / `seedLength`（对应本版「普通会话分支独立运行、不再被误识别为子智能体」）；
> ③ `13-cookbook-extension.md`（净 −18 B，一处）：钩子系统的 `agent/request` 同步骤移除。
> 本轮 Node fetch 直连一次成功，13/13 齐，无需代理或重试。
>
> 2026-11-04 十二次重拉（`dsh-v0.2.2-alpha.2` → `dsh-v0.2.2-rc.1`）：**13 源全部逐字节相同**（归一化 CRLF 后比较，delta 均为 0 B）——连续第三轮零差异的前两轮之后再次零差异。
> 与代码面证据一致：rc.1 的插件系统改动（cordis 4.1.0 配置访问、Session API 独立接口、Projection 异步注册、`tools.resolve`/`executable` 迁移）都落在包实现与 `.d.ts`，`docs/` 侧无措辞调整；本插件消费面（fork/附件/草稿/槽/设置）零破坏。
> 本轮 Node fetch 直连一次成功，13/13 齐，无需代理或重试，**无文件覆盖**（仅更新头部两字段）。
>
> 2026-11-12 十三次重拉（`dsh-v0.2.2-rc.1` → `dsh-v0.2.2-rc.2`）：13 源中 **3 份有差异、10 份逐字节相同**（归一化 CRLF 后比较）。
> 三处都对应本版客户端/架构侧的能力更新，**无一落在插件消费面**：
> ① `01-quickstart.md`（+60 B / +1 行）：文档尾部链接「使用其他 CLI 模式」换成「卸载 DSH 桌面端」（`desktop-uninstall-cleanup.zh.md`）——纯导航调整；
> ② `09-architecture.md`（+14 B / +2 行，三处）：事件域导语由「事件就是扩展点，而选对事件域是大多数改动的第一个决定」改为「事件在三个域内提供扩展点」；AgentLoop 段补「关闭时即使队列清理失败，也会取消并等待当前工作，再释放资源」并新增「Subagent Activation 拥有运行时树成员关系」；Agent Teams 段由「实验性 Agent Teams…持久 roster、任务状态和直接 inbox 消息协作」改为「Agent Teams 在根 Session 开启后提供任务策略和共享任务板」——对应本版 AgentTeam 统一具名子代理与 AgentLoop 关停顺序修复；
> ③ `11-cookbook-conversation-node.md`（+678 B / +4 行）：Window 更新路径表新增「增量 flush 失败 → 回到已加载完整窗口重建并替换每个 active view，抛 `rebuilt: true` 的 `ConversationUpdateError`」行与不变量第 9 条，另补 `<a id="window-update-paths">` 锚点——对应本版「聊天更新出错后历史加载与新消息持续卡住」修复。
> 本轮 Node fetch 直连（个别文件需 1–2 次重试），13/13 齐，无需代理；覆盖上述 3 份镜像，其余 10 份未动。评估记录见 [upgrade-assessments/dsh-0.2.2-rc.2.md](../upgrade-assessments/dsh-0.2.2-rc.2.md)。
>
> 2026-11-28 十四次重拉（`dsh-v0.2.3-alpha.1` → `dsh-v0.2.3-alpha.3`，跨 alpha.2）：13 源中 **11 份逐字节相同、2 份有差异**（归一化 CRLF 后比较；Node fetch 直连一次成功，13/13 齐）。
> 两处都落在 AgentLoop / 会话视图内部，**不落插件消费面**（插件不组装提示词、不注册工具、不注册 View）：
> ① `09-architecture.md`（18762 → 18774 B，180 → 178 行）：AgentLoop 改为在组装前同时捕获 Session 模型选择与该 Agent 的 `ToolStep`（重试保留两者），对应工具扩展接口改为 Native/PTC 注册表；
> `inbox` 投影的描述由「待处理输入在没有活跃 Agent 时仍可读取」改为「记录队列和为尚未开启的步骤领取的消息，独立于 Agent 生命周期」（对应「步骤开始前非预期异常可能导致待处理消息丢失」的修复）；
> 末尾独立的 `ctx.tools.execute()` 一句并入「工具流水线」链接的括注。
> ② `11-cookbook-conversation-node.md`（24351 → 24661 B，仅第 28 行）：View Definition 的焦点声明由单一的 `toolCallFocus(callId)` 改为在 `accepts` 中列出接受的焦点类型（`tool-call` / `request`），shell 发送带 `kind` 的 `ConversationFocus`，插件可经声明合并向 `ConversationFocusMap` 加类型——对应「从重试记录直接打开对应请求的轨迹」。
> 覆盖上述 2 份镜像，其余 11 份未动。评估记录见 [upgrade-assessments/dsh-0.2.3-alpha.3.md](../upgrade-assessments/dsh-0.2.3-alpha.3.md)。

> 2026-12-18 十五次重拉（`dsh-v0.2.3-alpha.3` → `dsh-v0.3.0-rc.4`，跨 alpha.4 / 0.3.0-alpha.1 / rc.1 / rc.2 / rc.3 五版）：13 源中 **9 份逐字节相同、4 份有差异**（01 / 09 / 11 / 13，归一化 CRLF 后比较；curl.exe 直连一次成功，13/13 齐，无需代理或重试）。
> 四处均不落插件消费面：`01-quickstart.md` 新增「导入 DeepSeek 对话」「使用自动电脑操作」两条导航链接；`09-architecture.md` 改写组装层与 profile 说明、核心包表标注 `core/session-store` / `core/session-data`（对应 SessionStore/SessionData 拆包）、`ctx.agents` 创建/恢复/fork 与投影 `getProjections()` 命名；`11-cookbook-conversation-node.md` 删去一条设计笔记链接；`13-cookbook-extension.md` 删除一条旧 `sessions.create(id, { seed })` 遥测回放示例行。覆盖上述 4 份镜像，其余 9 份未动。评估记录见 [upgrade-assessments/dsh-0.3.0-rc.4.md](../upgrade-assessments/dsh-0.3.0-rc.4.md)。
>
> 2026-12-28 十六次重拉（`dsh-v0.3.0-rc.4` → `dsh-v0.4.0-rc.1`）：13 源中 **9 份逐字节相同、4 份有差异**（01 / 08 / 09 / 13，归一化 CRLF 后比较；curl.exe 直连成功，3 份首次连接重置后重试齐）。
> 四处都不打破插件依赖的既有契约：`01-quickstart.md`（+648 字符）新增工作区多文件夹与「编辑工作区的文件夹」说明——workspace-write 可改其余文件夹、文件树/Git 面板只显示工作目录（对应本版工作区环境/多目录特性，插件文件快照仅覆盖会话工作目录的已知限制见评估记录）；`08-framework-events.md`（+1 字符）事件示例 `agent/request-error` 改 `agent/request-finish`；`09-architecture.md`（+190 字符）核心包表 agent-loop 描述、关闭顺序、事件图/waterfall 表补 `agent/request-finish`、fork 配方改写为 `parent.session.readonlyView().fork(childId, { at, meta, signal })` + `ctx.agents.createFromData`（Host 内部接口；客户端 `sessions.fork` 契约未变）；`13-cookbook-extension.md`（−176 字符）删除动态工作流行、压缩溢出恢复 `agent/request-error` 改 `agent/request-finish`。覆盖上述 4 份镜像，其余 9 份未动。评估记录见 [upgrade-assessments/dsh-0.4.0-rc.1.md](../upgrade-assessments/dsh-0.4.0-rc.1.md)。
