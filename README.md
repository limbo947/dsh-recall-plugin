# dsh-recall-plugin [![awesome · DSH plugin](https://awesome-dsh-plugin.com/badge.svg)](https://awesome-dsh-plugin.com/zh/p/limbo947/dsh-recall-plugin/)

简体中文 | [English](README.en.md)

[![npm version](https://img.shields.io/npm/v/dsh-recall-plugin?style=flat-square&label=npm&color=3178C6)](https://www.npmjs.com/package/dsh-recall-plugin)
[![npm downloads](https://img.shields.io/npm/dm/dsh-recall-plugin?style=flat-square&label=downloads&color=1F883D)](https://www.npmjs.com/package/dsh-recall-plugin)
![License](https://img.shields.io/badge/license-MIT-blue)
[![DSH](https://img.shields.io/badge/DSH-0.4.0--rc.1-blue)](https://github.com/deepseek-ai/deepseek-harness/releases/tag/dsh-v0.4.0-rc.1)

在任意一条你发过的消息下方点「↶ 撤回」——**工作区文件和对话历史一起回到那条消息发出之前的状态**。

每条消息发送时，工作区先被快照进一个独立的影子 git 仓库（不碰项目自身的 git）；撤回时按快照恢复文件，并经 DSH 官方 `sessions.fork` 把对话切回该消息之前的 turn 边界，原会话归档保留、随时可找回。被撤回消息的文本与附件自动放回输入框，改完即可重发；也可以点消息旁的「✎ 编辑」就地改完直接重发（不动文件），同一段对话的多个版本经 `‹ X/N ›` 翻页器来回切换。快照存储默认落在 `$DSH_HOME` 下。最主要的边界：快照只在**消息发送时**创建，插件启用前的历史消息没有快照、不显示撤回按钮。

[更新日志](CHANGELOG.md)

## 目录

- [界面预览](#界面预览)
- [功能亮点](#功能亮点)
- [技术栈与依赖](#技术栈与依赖)
- [已知限制](#已知限制)
- [安装](#安装)
- [使用](#使用)
- [配置项](#配置项)
- [快照维护与清理](#快照维护与清理)
- [常见问题](#常见问题)
- [工作原理](#工作原理)
- [事件契约（供同宿主插件监听）](#事件契约供同宿主插件监听)
- [参与贡献](#参与贡献)
- [License](#license)

## 界面预览

| 撤回按钮 | 确认面板 · 变更文件清单 |
| --- | --- |
| ![悬停出现撤回按钮](docs/screenshots/recall-button.png) | ![确认面板 · 变更文件清单](docs/screenshots/confirm-panel-1.png) |

- 设置页 · 插件配置卡片（配置表单 / 排除表 / 快照管理，保存即热生效）

![设置页](docs/screenshots/settings-exclude-2.png)

## 功能亮点

带括号版本号的能力需要该版本或更高；其余无特殊版本要求。

- **文件 + 对话，整段回退**：撤回的不只是聊天记录，agent 改过的文件也一并回到原样；不受项目 `.gitattributes` 转换影响，换行与二进制内容字节级保真（2.1.1+）。
- **只想重来对话？文件可以不动**（2.3.24+）：确认面板可二选一撤回范围——默认「回退文件与对话」为完整回退；「仅撤回对话」则项目文件一个字节都不动（也不打安全快照），适合对回复不满意、但文件改动正是想要内容的场景。
- **不碰项目自身的 git，目录保持干净**：快照存在独立的影子 git 仓库，分支、暂存区、未提交改动统统不受影响；存储默认落在 `$DSH_HOME` 下，快照命令以宿主身份执行、不借用会话沙箱（workspace-write / read-only 会话照常工作）。**home 真的写不进去时自动降级**到项目内 `.dsh-recall-snapshots` 并在页面提示——判据是「能不能在目录里建出子项」而不是「目录在不在」，所以 Windows 沙箱拒绝新建子项这种情况也能正确降级。
- **先看清单再动手，可反复后悔**：撤回前展示将变更的文件清单（修改 / 恢复 / 删除），确认后才执行；撤回后还能再撤到更早，被覆盖的文件一直找得回来。
- **撤回完就能重发**（2.3.15+）：消息的文本与附件（图片、文件）一起放回输入框，改完直接发送，不必重新挑一遍附件。
- **只改一个字也不用三连**（2.5.0+）：消息旁的「✎ 编辑」在该消息位置长出一张与官方输入框同款的编辑卡（预填原文、随内容增高），**底部输入框保持原样**；卡内可改字、粘贴/拖入附件，按 Enter 或点发送即新建会话、把改后的文本自动发出（原会话照常归档可找回），但**只回退对话、不动项目文件**。原消息附件以可移除的标签显示，权限以只读标签展示，模型与推理等级可在卡内按官方同款菜单切换（同步到底部输入框）；`Esc` 取消。不想立刻发可在设置里关掉「编辑后自动发送」，改为只回填输入框。
- **同一句话的多个版本可以来回翻**（2.5.0+）：每次撤回或编辑重发都会 fork 出新会话，最后一轮回答的操作区出现 `‹ X/N ›`——点一下切到别的版本，侧栏始终只留当前那个（其余自动归档），切回时视口停回原位置。消息区因模型插件缺失等原因无法渲染时，会话头仍保留同一组翻页按钮；切换失败不会把当前版本困在归档区。
- **撤回全程有防护**（2.0+，救援 2.1+）：预览后出现新快照会强制重新预览；执行前自动打「回退前」安全快照，回退失败自动救援，救援失败给出可直接复制执行的手动恢复命令。
- **磁盘友好、自动维护**：快照走 git delta 增量压缩，大文件自动跳过（阈值可配）；定期无损 `git gc`、会话删除联动清理、按条数与保留天数自动清理；设置页提供**工作区 → 会话 → 快照**三级树形管理，支持搜索与分级删除。
- **失败不静默、能自愈**（自愈 2.1+）：失败按根因分类（git 缺失 / 磁盘满 / 无权限 / 锁冲突 / 目录冲突）给出可行动提示，同类故障 10 分钟只打扰一次，原因进设置卡片「最近错误」；自动清理残骸、连续 3 次失败指数退避、多实例按心跳互让；无法索引的路径跳过并告知，不中断整条快照（撤回时也不触碰它们）。

## 技术栈与依赖

本插件是 DSH bundle 形态：host 半跑在 DSH 进程内（Node ESM），client 半跑在浏览器会话页内，两侧同出一个 npm 包，包本体零运行时 dependencies。

- **运行时**：Node.js ≥ 20、git CLI；Windows 走 PowerShell 5.1/7，Linux/macOS 走 bash（按平台自动分叉）。
- **语言与构建**：TypeScript + ESM；`npm run build` 经 esbuild 产出 `lib/`（host 逐文件转译、client 打包为单文件），产物随源码提交。
- **测试与门禁**：vitest（纯逻辑单测、jsdom client 组件测试、官方 API 字段探针）+ `tsc --noEmit` 类型门禁 + 装配门禁脚本，详见「参与贡献 → 测试」。
- **宿主依赖**（peerDependencies，随 DSH 安装提供，无需单独安装）：`@deepseek-ai/cordis` 4、`@deepseek-ai/dsh-*`（host-webserver / sandbox-policy / session / session-query / settings / shell）、`@deepseek-ai/schemastery` 3.18；`react` 18 / 19 为可选 peer（client 由宿主注入——DSH 0.2.3-alpha.2 起宿主提供的是 React 19）。

## 已知限制

设计上接受的边界与尚未覆盖的极端情形，使用前值得先确认。

- 快照在**消息发送时**创建：插件启用前的历史消息没有快照，不显示撤回按钮。
- 快照是**尽力捕获**：从收到消息到 `git add` 之间有约 0.5–1.5 秒窗口（Windows 上仅一次 PowerShell 启动就占约 0.4 秒）。秒级任务若在这个窗口内改完文件，该快照会连带捕获本轮改动——撤回时文件回退成为空操作（预览面板显示「共 0 个文件将变更」），对话回退不受影响。
- 会话第一条用户消息无法回退对话（仅文件回退），因为 fork 需要更早的 turn 边界；「编辑并重发」同样受此限制——没有更早的切点时会明确拒绝，而不是静默降级成只回填。
- 版本翻页器只识别本插件产生的版本（撤回 / 编辑重发）；会话列表里手动 fork 出来的会话不计入家族。版本登记存在浏览器 `localStorage`，换浏览器或清缓存后翻页器不再显示历史版本（会话本身与归档不受影响）。会话头兜底入口能找回版本，但若目标会话内容依赖已卸载的模型 provider，恢复该 provider 前内容仍无法正常显示。
- 目标工作区的 agent 正在运行时无法发起撤回（防护设计，先停止 agent 再撤回）。
- 支持 Windows（PowerShell 5.1/7 + git CLI）与 Linux/macOS（bash + git CLI）。Windows 真机验证充分；Linux 已在 WSL2（Ubuntu 26.04，bash 5.3 + git 2.53）实测全流程（含中文路径、home 降级、会话清理、gc）；macOS 侧脚本按 bash 3.2 兼容编写，尚未真机实测。
- 工作区内嵌套的其他 git 仓库（子目录自带 `.git`）无法索引：其余部分快照照常（fail-open，页面会提示跳过了哪些路径），但其内容不参与回退。
- Windows 保留设备名（如 `nul`、`aux`、`con`、`com1`，含扩展名形式）无法由 Git 索引，默认不参与快照与回退；这些路径保持原样，也不会反复产生跳过提示。此排除仅适用于 Windows。
- **工作区根路径自身超过 260 字符**时不支持撤回：这是 Windows `MAX_PATH` 的硬限制——git 拒绝索引这类目录（`\\?\` 扩展路径只能救工作区**内部**的深文件，救不了根前缀本身；实测根长 259 字符起就失败）。这种工作区的快照会失败，「最近错误」里提示把项目移到更短的路径。工作区内的深文件（根短、文件路径超 260）不受影响，照常快照与回退。
- 工作区内的**目录重解析点**（junction / 目录符号链接）默认不参与快照：它们指向的子树不会被索引，因此那部分内容不参与回退。win32 上这是必需的——git for Windows 把 junction 当普通目录递归，自引用 junction 会让索引膨胀到 Windows 的 31 层重解析点上限（实测 2 个文件的工作区产出 64 条索引）；POSIX 侧符号链接照常进快照（git 记成 `120000` 条目，不递归进目标）。确需把某个**良性** junction（指向工作区外、非自引用）纳入快照时，可在排除配置里追加 `!路径/`（如 `!ext-link/`）反选恢复——用户排除行在机器生成行之后生效；**切勿对自引用 junction 使用**（爆炸根因）。
- 文件名含换行/TAB 的极端情形超出 diff 清单的解析能力（概率可忽略）。
- **与多目录工作区（DSH 0.4.0+）的交互**：工作区可配置多个本地目录（由官方 `session-environment` 授权 Agent 写入主目录外的其余目录）。本插件会跟随会话日志最新 `environment/change` 所记录的环境（日志尚无记录时用所属工作区默认环境），按与官方 `usableDirectories` 相同的规则过滤出其余可用目录（现存物理目录、去重、不嵌套重复、排除主目录内部），并把每个目录作为独立影子仓库纳入覆盖：快照、预览、回退、救援、意图崩溃恢复与跨会话忙态检查都覆盖主目录与全部其余目录，其余目录的文件在预览清单里以绝对路径显示。旧版 dsh 或单目录工作区行为不变；若运行环境缺少 `workspaceRegistry` 服务，也会自动回落为只覆盖主目录。
- **与 dsh-routing-suite（渐进式工具披露路由）的交互**：同时启用其 router-standard 预设时，撤回经 `sessions.fork` 出新会话会把路由阶段重置为默认（工具面临时收窄）。现象、成因与解决方案见 [docs/routing-interplay.md](docs/routing-interplay.md)。
- **与 Forge / Worktree 模式的交互**：快照根跟随会话的**当前目录**（dsh 0.2.3 起经 `enter_worktree` 进入的工作树，插件按 `workingDirectory` 现值解析），因此在工作树里发的消息撤回时回退的是该工作树；进入工作树之前发的消息仍挂原检出目录的快照，撤回它们回退的是原检出。宿主重启后、会话尚未打开时插件只能按会话 header 里记录的原项目解析，工作树里的快照要等该会话打开（或下一条消息）后才重新出现。归档侧：撤回会把原会话归档，DSH 0.2.2-rc.2 起官方归档默认清理「本会话创建且未被占用」的工作树目录（分支与提交保留）——需要保留该目录时，在 Worktree 设置里关闭归档清理，或撤回后先解档原会话（版本翻页器切换目标时会自动解档）。
- **与 dsh_session_log 增量上传的交互（issue #38）**：撤回经 `sessions.fork` 生成新会话后，该会话的 `dsh_session_log` 上传水位必然从 `afterSeq=-1` 起——官方 `acceptedThrough()` 按 `sessionId` 严格过滤，fork 种子虽带过来父会话的「已接受」记录，但那些记录的 `sessionId` 是父会话的，全部被跳过。**这是官方 fork 的既定语义，与哪个插件触发 fork 无关**（官方自己的会话分支同样如此）。长会话（数千条事件）首轮全量重传可达数 MB，若出口侧（如第三方上下文插件）把该字段计入模型窗口计量，就会整包超窗被拦、水位永不前进，表现为「重试任意次都失败」。缓解：在 profile 的 patch 层给 `session-log-deepseek` 调低 `maxBytes`（默认 8MB，如 `262144` = 256KB）——官方 `prepare()` 本就按它分片，首轮压到窗口以内后水位会逐轮爬到末尾。细节与实证见 [issue #38](https://github.com/limbo947/dsh-recall-plugin/issues/38)。

## 安装

前置：

- git CLI：未安装时撤回按钮不出现（页面顶部会提示安装 git），不影响 DSH 运行。
- shell：Windows 上 PowerShell 5.1 / 7 均可；Linux/macOS 需 bash。
- DSH 版本：`0.1.2-alpha.1` 至 `0.4.0-rc.1`（0.4.0 线以 rc.1 为核验基线）；已核验 minor 线内的后续正式版自动放行，未核验的新 minor 线会被启动期兼容门禁拦截（开窗机制见下方折叠块）。`0.2.3-alpha.1` 是上游装坏的一版（`dsh` CLI 启动即 `SyntaxError`），`0.2.3-alpha.3` 已修复；`0.4.0-rc.1` 正常。另外，DSH 自 `0.2.3-alpha.2` 起要求 Node.js `^24.22.3 || >=26.13.1`——这是 DSH 对运行环境的要求，与本插件的 Node ≥ 20 无关。
- **0.1.7-alpha.1 是破坏性版本**（shell 执行与 settings 面接口更换），插件内置双分支共存适配：同一发布同时兼容 0.1.2–0.1.6 各线与 0.1.7+，老版本 DSH 上行为不变。
- `0.1.1-rc.2` 及更早不支持：那条线的客户端运行时没有 `sessions`/`workspaces`/`uiWorkspace` 服务，插件 UI 会静默不渲染。

<details>
<summary>peer 版本开窗机制（升级 dsh 前可看）</summary>

peerDependencies 按 minor 版本线开窗，与 `dsh.compatibility.dshReleases` 声明一致：

```
>=0.1.2-alpha.1 <0.1.3 || >=0.1.3-alpha.1 <0.1.4 || >=0.1.5-alpha.1 <0.1.6 || >=0.1.6-alpha.1 <0.1.7 || >=0.1.7-alpha.1 <0.1.8 || >=0.2.0-rc.1 <0.2.1 || >=0.2.1-alpha.1 <0.3.0 || >=0.2.2-alpha.1 <0.3.0 || >=0.2.3-alpha.1 <0.3.0 || >=0.3.0-rc.4 <0.4.0 || >=0.4.0-rc.1 <0.5.0
```

每条线以首个核验版本为下限、上界开到下一 minor（0.2.1 / 0.2.2 / 0.2.3 / 0.3.0 / 0.4.0 段上限均放宽到下一 minor，对应线全线正式版自动放行），同线内后续 prerelease/正式版自动放行、无需改 peer 声明。0.2.0 / 0.2.1 / 0.2.2 / 0.2.3 / 0.3.0 / 0.4.0 每条线都必须显式开窗：npm 的 prerelease 门槛要求同 tuple 且带 prerelease 的比较器，既有 `<0.1.8` 段放行不了 `0.2.0-rc.1`、`<0.2.1` 段放行不了 `0.2.1-alpha.1`，`>=0.2.2-alpha.1 <0.3.0` 同样放行不了 `0.2.3-alpha.1`（2026-11-22），既有 `<0.3.0` 段也放行不了 `0.3.0-rc.4`（首个 0.3.0 核验版本，2026-12-18），既有 `<0.4.0` 段也放行不了 `0.4.0-rc.1`（首个 0.4.0 核验版本，2026-12-28）。DSH 自身的启动门禁用 `semver.satisfies(..., { includePrerelease: true })`，比 npm 宽——同一份范围在门禁侧放行、在 `npm install` 侧会报 peer 不满足，故仍须按线开窗。

</details>

安装与验证：

- 官方命令安装（按所用前端选 profile），安装后自动挂载进该 profile：

  ```powershell
  dsh plugin --profile web add dsh-recall-plugin      # Web UI
  dsh plugin --profile desktop add dsh-recall-plugin  # Desktop
  ```

- 也可从 git 直接安装：

  ```powershell
  dsh plugin --profile web add github:limbo947/dsh-recall-plugin
  ```

- 重启 DSH 进程（按你的启动方式选择）：

  ```powershell
  dsh web                      # 前台运行
  pm2 restart <你的-dsh-名称>  # pm2 托管时
  ```

- 验证：重启后硬刷新页面（Ctrl+Shift+R），悬停任意一条插件启用后发送的用户消息——复制按钮旁出现「↶」即生效。没有按钮？九成是没重启 DSH 进程，或 git CLI 不在 PATH 里。
- 卸载（同时移除依赖与挂载）：

  ```powershell
  dsh plugin --profile web remove dsh-recall-plugin
  ```

  快照数据保留在 home 下 `dsh-recall-snapshots/`，想彻底清除手动删掉该目录即可。

## 使用

对一条插件启用后发送的用户消息做完整撤回，流程如下：

1. 鼠标悬停该消息（含 agent 运行中插入的转向指令消息），复制按钮左侧出现「↶ 撤回」。
2. 点击 → 确认面板展示将变更的文件清单（修改 / 恢复 / 删除），并可选撤回范围：「回退文件与对话」（默认）或「仅撤回对话」（文件保持当前状态）。
3. 点「确认回退」（或「确认撤回对话」）→ 文件恢复到该消息发送前的状态（仅撤回对话时文件不动）；视图切到新会话（该消息及之后的对话移除），原会话归档、随时可找回。

只想改文字重发，点同一行的「✎ 编辑」：该消息位置出现同款编辑卡并预填原文，改完按 Enter（或点发送）——新建会话并把改后的消息发出（项目文件不动，附件一并带过去）；`Esc` 取消。第一条用户消息没有可回退的对话切点，编辑会被明确拒绝。

撤回或编辑重发之后，最后一轮回答的操作区出现 `‹ X/N ›`：左右切换即在该段对话的各版本间跳转（当前版本自动归档、目标版本自动恢复，侧栏只留一个）。

## 配置项

全部配置可在「**设置 → 插件配置 → 撤回插件**」卡片可视化修改（保存即热生效，无需重启），也可在 profile 的 `cordis.patch.yml` 按 `id: recall` 重述 insert 行改写；env 变量仅覆盖 gc 两项且优先级最高（设了 env 的字段在卡片里锁定）。

| 配置项 | 默认值 | 说明 |
| --- | --- | --- |
| `gcSnaps` | 50 | 每积累多少条快照触发一次 `git gc`（env `DSH_RECALL_GC_SNAPS` 可强制覆盖） |
| `gcHours` | 24 | 距上次 gc 超过多少小时触发（与条数先到先触发；env `DSH_RECALL_GC_HOURS`） |
| `maxFileBytes` | 8388608（8MB） | 超过该大小的文件不进快照、不被回退触碰；在 `git add` 之前就按清单剔除，不写对象（旧 git 退回「先加后剔」） |
| `maxWorkspaceBytes` | 268435456（256MB） | 单工作区可纳入快照的文件总量上限，口径与 `git add` 一致（`.gitignore`、`.git/info/exclude`、全局 excludesFile 都算数）。超过时**停用该工作区快照**（不截断——截断快照回退时会误删未纳入的文件），并在最近消息上提示；调大该值或补充排除表后自动恢复；0 = 不限制 |
| `scanBudgetMs` | 10000（10 秒） | 快照前统计纳入总量的时间预算。超过时停用本次快照并提示（防病态大目录拖死启动）；0 = 不限制 |
| `snapshotBudgetMs` | 180000（3 分钟） | 单次快照从扫描到写入的总时限，超时即中止本次快照并记入「最近错误」；0 = 不限制 |
| `maxSnapshotsPerWorkspace` | 500 | 每个工作区保留的最大快照数，超限自动删除最旧的；0 = 不限制 |
| `retentionDays` | 0 | 按天数保留快照，超期自动删除；0 = 不启用（与条数上限各自独立生效） |
| `baseExcludes` | `.git`、`node_modules/`、`.dsh-recall-snapshots/`、`dsh-recall-snapshots/`、`target/`、`dist/`、`build/`、`out/`、`coverage/`、`.next/`、`.nuxt/`、`.output/`、`.cache/`、`.gradle/`、`*.exe`、`*.dll`、`*.pdb`、`*.so`、`*.dylib`、`*.msi`、`*.zip`、`*.7z`、`*.rar`、`*.tar`、`*.tar.gz`、`*.iso` | 基础排除表（gitignore 语法，优先级低于 exclude.txt）；被排除的大目录整棵子树不进快照扫描。其中「目录形态」项（如 `target/`）另有一层含义：**工作区根自身的路径段命中时，该工作区不启用快照**——在构建产物目录里开会话时排除表本来就管不到它自己（模式是相对该 root 的），这类目录也没有回退价值；删掉对应项即恢复 |
| `refillDraft` | true | 撤回后把被撤回的消息（文本与附件）回填到输入框 |
| `snapshotEnabled` | true | 快照总开关（关闭只冻结新建，已有快照仍可撤回） |
| `messageOnly` | false | 只回退消息：每条用户消息仍登记撤回记录（按钮与对话回退照常），但不写文件快照——适合 gitignore 过滤后仍上 GB 的超大工作区。按消息生效：开启前的旧快照仍可完整回退文件；这类条目在快照管理里标「仅消息」，删除后不可从 tag 恢复 |
| `archiveOriginal` | true | 撤回后归档原会话（关闭后原会话保留在会话列表中） |
| `editSubmitsImmediately` | true | 「编辑并重发」提交后自动发出改后的消息；关闭则只回填输入框，由你按回车发送 |
| `locale` | auto | 界面语言：`auto` 跟随系统（`navigator.language` 以 `zh` 开头用中文，否则英文）、`zh` / `en` 显式锁定。见下方「界面语言」 |
| `storeRoot` | `''`（空） | 快照存储根目录（绝对路径）。留空＝放在 `$DSH_HOME` 下；填了就整个快照库改到该目录（如 Windows 沙箱下 home 不可写时）。每个工作区仍按路径哈希分子目录；保存即生效，且**新根为空库时会把 home 下同工作区的既有快照整仓搬过去**（两边都有则用新根）。相对路径会被忽略并记入「最近错误」 |

设置卡片另提供「恢复默认」（一键重置全部字段）与「最近错误」查看/清空。

### 界面语言

插件自绘的界面（撤回按钮与确认面板、toast 提示、设置卡片三张卡、快照管理树、最近错误）全部双语，由 `locale` 控制：在配置卡片的「界面」分组下拉切换、保存即生效（设置页立刻切换；聊天页的会话文案在下次刷新页面后跟进）。

两项明示限制：① 宿主官方设置表单自己渲染的字段说明（即 `Schema.description()` 文本）仍是中文，插件无法本地化——插件自绘的配置卡片不受影响；② 带动态细节的宿主侧错误（回退失败的救援结果、具体校验失败原因、原始异常文本）在错误面板与「最近错误」里原样展示宿主返回的中文/英文原文，不套本地化短句——宁可中英混排，也不吞掉排障需要的细节。

## 快照维护与清理

插件自动控制磁盘占用，无需手动管理：

- **定期 gc**：每 50 条快照或距上次 gc 24 小时（先到先触发，阈值可配），后台执行 `git gc` 把 loose 对象压成 pack——无损操作，所有快照照常可回退。节流凭据写在影子仓库内的 `gc.stamp`，重启 DSH 不会重置周期。
- **条数上限与保留天数**：每工作区默认上限 500 条（超限清最旧），`retentionDays` 按保留天数清理；两者独立触发，都可在配置卡片调整或关闭。
- **会话删除联动清理**：会话被彻底删除（会话日志从磁盘消失）后，下一次维护会自动删除该会话的全部快照并释放空间。**归档不算删除**——撤回功能归档的原会话日志仍在，快照保留、随时可从归档找回。判断很保守：会话只是冷着（不在内存）不会误清；无法核实日志状态时宁可不清。
- **用户自定义排除**：打开「**设置 → 插件配置 → 撤回插件**」卡片（默认收起，点卡片头展开）即可可视化编辑快照排除项——输入路径或模式回车即加、常用模式（`dist/`、`*.log`、`.env` 等）一键追加、保存后下一次快照/回退立即生效，无需重启。也可以直接编辑 `$DSH_HOME/dsh-recall-snapshots/exclude.txt`（未设置时为 `~/.dsh/dsh-recall-snapshots/exclude.txt`；UTF-8）：一行一条 gitignore 风格 pattern（`#` 开头为注释），两种方式编辑的是同一份配置。例如：

  ```gitignore
  # 构建产物不进快照
  dist/
  build/
  *.log
  ```

  对所有项目生效（home 不可写而降级到项目内存储时，该工作区有独立的排除配置，设置页会分卡片列出）。新增排除只影响之后的快照；**回退到更早的快照时，当时尚未排除的文件仍会被恢复**（回到当时的状态，这正是回退语义）。想彻底清掉已进快照的目录，可手动删除 home 下 `dsh-recall-snapshots/` 里对应项目的哈希目录。
- **树形快照管理**：打开「**设置 → 插件配置 → 撤回插件 → 快照管理**」可看到三级树——工作区（文件夹名）→ 会话（会话标题，撤回链聚成版本家族）→ 快照（时间 + 消息内容摘要，悬停看完整内容）。支持搜索与「加载更多」，工作区与会话节点可展开/折叠；每一级右侧都有删除按钮，删除前二次确认——删工作区 = 清掉该工作区全部快照，删会话 = 清掉该会话全部快照，删叶子 = 只删那一条；顶部另有带确认的「全部删除」。

## 常见问题

使用中最常遇到的几类问题与排查路径；更完整的设计边界见上文「已知限制」，环境类失败（git 缺失 / 磁盘满 / 无权限等）的原因在设置卡片「最近错误」里可查。

**消息旁没有「↶ 撤回」按钮？** 按概率排查：① 装完没重启 DSH 进程——重启后硬刷新页面（Ctrl+Shift+R）；② git CLI 不在 PATH——页面顶部会有安装提示；③ 该消息发送于插件启用之前——快照只在消息发送时创建，历史消息无快照；④ 该工作区被停用快照——工作区开在 `dist/`、`target/` 这类命中基础排除表目录形态的位置，或超出 `maxWorkspaceBytes` / `scanBudgetMs` 护栏，或快照前的范围统计本身失败（`git ls-files` 报错，原因见「最近错误」，10 分钟后自动重试）；最近消息上会给出恢复提示（调大上限或补充排除表后自动恢复）。

**提示「快照目录写入被拒」，但目录权限看着完全正常？** Windows 沙箱（restricted token / 低完整性）会在 ACL 无可挑剔的情况下拒绝在 home 下新建子项——`icacls` 显示全是继承的完全控制，却连 `New-Item` 一个新目录都失败。插件会检测到这种「目录在、写不进」的情况并自动降级到项目内 `.dsh-recall-snapshots`，页面同时给出降级提示，撤回照常可用；如果降级后仍失败（工作区本身只读），二选一：在「设置 → 插件配置 → 撤回插件 → 高级设置」把「快照存储根目录」填成可写路径（保存即生效，不必重启），或把 `DSH_HOME` 指到可写位置后重启 DSH。判据细节见「最近错误」里的 store 探测记录。

**撤回后个别文件没有恢复？** 该文件不在快照里：超过 `maxFileBytes`（默认 8MB）、命中排除表（含 Windows 保留设备名），或位于嵌套 git 仓库 / win32 目录重解析点内（见「已知限制」）。撤回前确认面板的清单就是实际回退范围，以它为准。

**快照占用磁盘太多？** 打开「设置 → 插件配置 → 撤回插件 → 快照管理」查看各工作区占用，可「立即 gc」或按工作区 / 会话 / 单条分级删除；长期可压低 `maxSnapshotsPerWorkspace`、设置 `retentionDays`，或把大目录补进排除表。

**如何彻底删除全部快照数据？** 卸载插件后手动删除 home 下 `dsh-recall-snapshots/`（即 `$DSH_HOME/dsh-recall-snapshots/`，未设置时为 `~/.dsh/dsh-recall-snapshots/`）；曾降级存储的工作区另删项目内 `.dsh-recall-snapshots/`。

**会话第一条消息能撤回或编辑吗？** 文件可以回退，对话不能——fork 需要该消息之前的 turn 边界；「编辑并重发」对首条消息会被明确拒绝（原消息还在，补发即成重复消息）。

**撤回后会话列表多出一个会话，能不能不新建？** 不能，这是平台能力边界而非配置项：DSH 提供的「回到某条消息之前」唯一通道是 `sessions.fork`，fork 必然产生新会话——客户端会话面只有 fork / open / list / binding，没有删除或就地截断会话的动词。插件能控制的是**原会话**的去留（`archiveOriginal`，默认归档到「已归档」、可恢复），不是「是否新建」。若你说的「分支」指的是 git 分支：插件从不创建分支，快照只打 `snap-<消息ID>` tag，不碰项目自身的 git 状态。

## 工作原理

每条用户消息发送时（agent 动文件之前），工作区被快照进一个独立的影子 git 仓库；撤回时先打「回退前」安全快照、再用 `git archive` 恢复文件、通过 DSH 官方 `sessions.fork` 机制把会话切到该消息之前。二进制与换行符安全，全程不触碰项目自身的 git 状态。

- 快照存储：home 下 `dsh-recall-snapshots/<SHA256(项目绝对路径)>/`（配了「快照存储根目录」时改成 `<storeRoot>/dsh-recall-snapshots/<SHA256>/`），内含影子 git 仓库（`git/`，tag 名为 `snap-<消息ID>`）、索引文件 `index.json`（消息 ID → 快照时间 / 会话）与撤回链 `lineage.json`。Windows 上脚本走 PowerShell，Linux/macOS 走 bash（按平台自动分叉）。
- **Windows 上宿主把 shell 配成 bash 也照常工作**（2.3.22+）：官方 shell 由 profile 注册，win32 上可以只启用 `bash-sandbox`——此时 pwsh 脚本会被 bash 执行而全盘失败。插件首次执行命令前会先探测执行器能否跑 pwsh（哨兵命令），确认是 bash 后改用系统 PowerShell 5.1 直连执行，快照与撤回不受影响；`ctx.shell` 即 pwsh 的常规部署行为不变（探测一次、判为 pwsh 后一切照旧）。
- 想直接翻历史快照：

  ```powershell
  git --git-dir="<store>\git\.git" tag -l
  git --git-dir="<store>\git\.git" ls-tree -r --name-only snap-<消息ID>
  ```

- 存储目录里每个文件（索引、撤回链、格式标记、意图记录等）的格式与版本兼容约定见 [docs/format.md](docs/format.md)。

## 事件契约（供同宿主插件监听）

撤回到达终态时，插件经 cordis 事件广播两个公开事件（2.4.8+），同宿主任意插件可直接监听——例如长时记忆插件据此清理「被撤回回合」写入的记忆：

```js
// 同宿主插件内
ctx.on('dsh-recall/complete', (e) => {
  if (e.chatReverted) memory.purgeTurn(e.root, e.sessionId, e.cutSeq)
})
ctx.on('dsh-recall/failed', (e) => {
  if (e.stage === 'fork') log.warn('文件已回退但对话未回退', e)
})
```

`dsh-recall/complete`——撤回成功终态：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `version` | `1` | 契约版本（演进规则见下） |
| `sessionId` | `string` | 被撤回的原会话 |
| `childSessionId` | `string \| null` | fork 出的新会话；纯文件回退时为 `null` |
| `scope` | `'both' \| 'session-only'` | 撤回范围 |
| `cutSeq` | `number \| null` | 对话回退切点；该消息是会话首条时为 `null` |
| `messageId` | `string` | 被撤回消息 ID（快照主键） |
| `root` | `string \| null` | 工作区根路径；host 解析失败为 `null` |
| `count` | `number` | 回退文件数（`session-only` 恒 `0`） |
| `chatReverted` | `boolean` | 对话是否真的回退（下游清理判据，见下） |
| `archiveRequested` | `boolean` | 原会话归档是否已发起（fire-and-forget，不代表已落定） |
| `time` | `number` | host 收到上报的时间（ms） |

`dsh-recall/failed`——撤回失败终态：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `version` | `1` | 契约版本 |
| `stage` | `'execute' \| 'fork'` | 失败阶段：文件回退被拒/异常，或文件已回退但对话回退失败 |
| `sessionId` | `string \| null` | 被撤回的原会话 |
| `messageId` | `string` | 被撤回消息 ID |
| `scope` | `'both' \| 'session-only'` | 撤回范围 |
| `cutSeq` | `number \| null` | client 已知的对话切点（可能尚未使用） |
| `root` | `string \| null` | 工作区根路径；解析失败为 `null` |
| `code` | `string?` | 仅 `stage='execute'`：透传 host 错误码（`AGENT_BUSY` / `NO_SNAPSHOT` 等） |
| `error` | `string` | 错误描述 |
| `time` | `number` | host 收到上报的时间（ms） |

语义要点（下游必读）：

- **只有终态才发事件**。撤回确认后「预览已过期、自动重新拉清单」（STALE）是中间态，不发任何事件；用户取消、面板关闭同样不发。
- **fork 失败只发 `failed(stage:'fork')`，绝不发 `complete`**——此刻文件已回退但对话未回退，若发 `complete` 会导致下游误清该回合记忆。判断「对话确实回退了」请以 `complete` 事件的 `chatReverted` 为准（纯文件回退的 `complete` 是 `chatReverted:false`）。
- `failed(stage:'execute')` 若来自执行异常（而非护栏拒绝），**文件是否已回退不确定**，下游宜保守处理。
- 重复撤回/重试可能对同一 `(sessionId, messageId, cutSeq)` 三元组多次发事件，下游按三元组做幂等。
- payload 不含消息正文，只有 ID / seq / 路径；事件只对同宿主插件可见。

版本演进：首发即稳定公共契约（非 experimental）。新增字段（additive）走 minor；破坏性变更走 major 且 `version` 升 `2`，下游可按 `version` 分流。

版本错位：旧版插件前端（<2.4.8）不上报、事件永不触发；新版前端 + 旧版 host（<2.4.8）时上报端点不存在，前端静默忽略，撤回功能不受任何影响。

## 参与贡献

### 环境要求

- Node.js ≥ 20（Windows / Linux / macOS 均可开发），git CLI；
- 本机安装 DSH（≥ 0.1.2-alpha.1）：`npm run test:probe` 与 `npm run verify:host` 依赖真实 dsh 安装；没有 dsh 时探针自动跳过，不阻塞其余开发与测试。

### 本地联调（无需发布）

先克隆并构建一次（peer 依赖是私有 `@deepseek-ai/*` 包，`--legacy-peer-deps` 跳过、只装 devDependencies——构建与测试工具链齐备）：

```powershell
git clone https://github.com/limbo947/dsh-recall-plugin.git
cd dsh-recall-plugin
npm install --legacy-peer-deps   # 安装构建/测试工具链（esbuild、vitest、typescript 等）
npm run build                    # 生成 lib/ 产物（link 模式加载的就是它）
npm test                         # 可选：跑一遍单测验证基线
```

再把 profile 对本包的依赖改成 `link:` 指向克隆目录；DSH 加载的是工作区 `lib/` 构建产物（源码在 `src/`），改 `src/` 后先 `npm run build` 再重启 DSH 生效，无需复制或发布：

```powershell
# 1. 编辑 $env:USERPROFILE\.dsh\profiles\web\package.json：
#    "dependencies" 里 "dsh-recall-plugin": "link:<你的克隆路径>\dsh-recall-plugin"
#    "dsh.profile.bundles" 已含 "dsh-recall-plugin"（官方命令装过一次即可）
# 2. 在 profile 目录安装并重启
cd $env:USERPROFILE\.dsh\profiles\web
pnpm install
# 3. 重启 DSH + 硬刷新页面（Ctrl+Shift+R）
```

### 源码结构与构建

全部源码在 `src/`：Host（Node ESM TypeScript）在 `src/host/`、浏览器端在 `src/client/`、跨域共享类型在 `src/types/`；`lib/` 是纯构建产物目录——`npm run build` 经 esbuild 生成（逐文件转译 host 产物 + 打包 `lib/client.js`），产物随源码提交。**改任何 `src/` 后必须跑 `npm run build`**，否则运行的是旧产物（CI 有产物新鲜度统一校验）。

### 测试

- `npm test`：纯逻辑单测（vitest，41 个文件 524 例，无 DSH 依赖，CI 与本地同跑）——配置解析、快照解析器、救援编排、错误分类、磁盘格式守卫、操作意图 journal、撤回终态事件上报组装、i18n 词典与 key 漏配扫描、脚本模板同名导出契约、执行通道双分支与失败分级、settings 双代桥接、产物 root 与快照总量护栏、撤回 scope 分流、客户端纯函数、发布包内容布局、快照索引持久化、存储上限与保留天数等；
- `npm run test:client`：client 组件测试（vitest + jsdom，9 个文件 121 例，CI 同跑）——撤回节点主链（preview→execute→fork→回填）与终态事件上报、编辑卡提交链与官方内容投影、版本家族登记与翻页、快照管理树与删除流、配置/排除卡片错误路径、logger 开关矩阵、zh/en 双语渲染链；断言只锁行为与结构（className / aria / 请求载荷），不锁文案字面量；
- `npm run test:probe`：官方 API 字段探针（3 个文件 68 例，依赖本机 dsh 安装；dsh 升级后本地必跑）——钉住 `renderMessageImages`/`node`/`cwd`、`sessions.fork` 的 `atSeq`/`increaseTitle` 与切点锚点、`listSessions` 记录结构、`AgentRegistry`、shell 执行接缝（`execute`/`ShellExecution.result`）、settings 面（`SettingsForms`/profile 条目 id/volatile 门槛）、输入区写入链（`setDraft`/`addAttachments`/`submit`/`snapshot`/`createDrafts`）与 `loader/volatile-update`/`Fiber.entry` 形状等字段，违反即红；
- `npm run verify:host`：装配门禁（依赖本机 dsh 安装）——用真实 cordis 起插件跑两个 pass（旧面桩 + 只给新面的桩），断言 inject 声明、端点注册、Config schema、卸载清理与 settings 面分派，装配回归发版前即可拦截；
- `npm run typecheck`：`tsc --noEmit` 全量类型检查（含 `tests/types` 编译期契约断言，CI 中置于单测之前）；
- `npm run build`：host+client 全量打包（改任何 `src/` 后必跑）；`npm run check:dsh`：dsh 版本巡检（发布前）；`npm run check:upgrade`：dsh 升级一键核验门禁（串联 check:dsh + test:probe + verify:host，dsh 升级后必跑）；`npm run check:react19`：React 19 线核验（临时目录装 React 19 跑类型检查与组件测试，不动仓库依赖；dsh 升级后、改 client 后建议跑）。
- CI（GitHub Actions）跑 `npm ci --legacy-peer-deps` + `npm run typecheck` + `npm test` + `npm run test:client` + 产物新鲜度统一校验（`npm run build && git diff --exit-code lib/`；探针与装配门禁只在有 dsh 的机器跑）。

### 提交规范（摘要）

- 提交信息遵循 Conventional Commits（`feat:` / `fix:` / `docs:` / `test:` / `ci:` / `chore:` 前缀 + 中文摘要）；修复 bump patch、新功能 bump minor；
- 行为变更同步更新 [CHANGELOG.md](CHANGELOG.md)（Keep a Changelog 格式）与 README 双语（[中文](README.md) / [English](README.en.md)）；
- 对 dsh 官方 API 的字段假设发生变化时，同步 [docs/compat-audit.md](docs/compat-audit.md) 台账；
- 完整的架构地图、开发流程、官方文档合规清单与已知坑见 [AGENTS.md](AGENTS.md)——面向 AI 编码代理与深度维护者的项目操作手册。

## License

MIT
