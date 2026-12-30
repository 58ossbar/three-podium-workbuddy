# 三尺讲台 · WorkBuddy 版

把 DSH 版「三尺讲台」完整迁到 WorkBuddy：业务内核 100% 复用，图形界面原样保留，宿主层改为本地 MCP 连接器 + 本地 Web App。

## 目录结构

```text
.
├── .codebuddy-plugin/plugin.json  # WorkBuddy Code 插件清单
├── mcp.json                       # 插件 MCP 配置（stdio）
├── connector/                     # 开放平台 Connector 提审包
│   ├── connector-meta.json
│   ├── mcp.json
│   ├── icon.svg
│   └── skills/lesson-prep/SKILL.md
├── agents/lesson-prep.md          # 「备课模式」专家/子代理
├── commands/lesson.md             # /lesson 命令
├── skills/lesson-prep/SKILL.md    # 备课工作流技能
├── bin/mcp.js                     # MCP stdio Server（lesson_workbench + workbench_url）
├── bin/serve.js                   # 本地 Web App（127.0.0.1，静态 UI + /api/lesson）
├── bin/runtime.js                 # 服务与模型/另存对话框注入
├── src/host.js                    # DSH 宿主适配层（slots / remote / module loader）
├── src/index.html                 # Web App 入口
├── scripts/sync-core.mjs          # 从 ../dsh-edu-three-podium 同步内核
├── scripts/build-vendor.mjs       # 本地打包 React + ReactDOM（无 CDN）
└── test/workbuddy.test.mjs        # MCP / HTTP / 资产清单测试
```

## 本地启动

```bash
npm install --include=dev
npm run build      # 同步内核 + 打包本地 React
npm test
npm start          # 打开 http://127.0.0.1:17890/
```

MCP Server 可单独调试：

```bash
npm run mcp
```

环境变量（全部可选）：

| 变量 | 说明 |
|---|---|
| `THREE_PODIUM_DATA_ROOT` | 数据目录，默认 `~/Documents/备课工作台`，与 DSH 版一致可直接复用 |
| `WORKBUDDY_MODEL_BASE_URL` / `WORKBUDDY_MODEL_API_KEY` / `WORKBUDDY_MODEL_NAME` | AI 成绩结论使用的 OpenAI 兼容模型，未设置时自动回退本地结论 |
| `PORT` | Web App 端口，默认 `17890` |

## 功能对照

- `lesson_workbench` MCP 工具覆盖内核全部 84 个 action（课程骨架、正文、资料库、作业/试卷库、超星导入、成绩分析、三份学校材料、报告模板配置器、备份加密、脱敏审计、思维导图导出等），与 Web App 调用同一个 `LessonService`。
- `workbench_url` 返回本地 Web App 地址，可在 Buddy 应用 / MCP Apps 中用 iframe 内嵌完整图形界面（活教材、教学预览、思维导图、成绩分析向导、报告模板设计器）。
- Agent 只读安全边界与 DSH 版一致：禁止修改安全设置、清空安全日志、修改/导出学校报告模板、导出思维导图。
- 另存文件默认落到 `<数据目录>/exports/`，不覆盖同名旧文件；不调用 PowerShell 原生保存对话框。
- 数据目录与 DSH 版同为纯本地 JSON，整体拷贝即可迁移，不改动 DSH 版代码或数据。

## 安装到本机 WorkBuddy 桌面版

```bash
npm run install:local
```

脚本会把本插件原地更新到三处（不删除目录，避免 WorkBuddy 占用导致的 EBUSY，也不触碰已安装的 `sanchi-jiangtai`）：

- `~/.workbuddy/plugins/marketplaces/workbuddy-plugins-local/three-podium-workbuddy/` — 本地插件市场条目
- `~/.workbuddy/plugins/cache/workbuddy-plugins-local/three-podium-workbuddy/1.0.0/` — 运行缓存，提供 MCP `lesson_workbench` 与 `workbench_url`
- `~/.workbuddy/extensions-dev/three-podium-workbuddy/` — 左侧导航扩展入口与后台服务（自动拉起 `http://127.0.0.1:17890/`）

重启 WorkBuddy 桌面版（或在插件管理中重新加载）后即可看到「三尺讲台 · WorkBuddy 版」。MCP 连接器启动时也会自动拉起本地 Web App；端口已占用时复用现有服务，可用 `THREE_PODIUM_PORT` 修改。

## 分发给其他用户

三种方式，按场景选：

### 方式 1：开放平台提审（推荐，用户市场一键安装）

1. 在 https://www.npmjs.com/signup 注册 npm 官方账号并验证邮箱，然后登录并发布（本机默认源是只读的 npmmirror，所以 `publishConfig.registry` 已固定为官方源）：
   ```bash
   npm login --registry=https://registry.npmjs.org
   npm publish
   npm view three-podium-workbuddy version --registry=https://registry.npmjs.org
   ```
   包体约 1.4 MB，`bin` 入口为 `bin/mcp.js`；`npm publish --dry-run` 可预演。发布后 npmmirror 会自动同步（几分钟到几小时），因此 `connector/mcp.json` 的 `npmRegistry` 保留 `https://registry.npmmirror.com` 供国内用户高速拉取；若需提审时立即可用，可临时改为 `https://registry.npmjs.org`。
2. 生成提审包：`npm run dist` 产出 `dist-release/three-podium-connector-1.0.0.zip`（即 `connector/` 目录，含 `connector-meta.json`、`mcp.json`、`icon.svg`、`skills/lesson-prep/SKILL.md`）。
3. 在 WorkBuddy 开放平台 → 能力管理 → 连接器 → 新建 Connector，上传该 zip 并提交审核。`source` 为 `three-podium`，`mcp.json` 仅含一个 stdio Server，通过 `npx -y three-podium-workbuddy@1.0.0` 由 WorkBuddy 的 Node 运行时自动拉起，无需用户手动下载或预装 Node。
4. 审核通过后点击「发布」，其他用户在 WorkBuddy 连接器市场搜索「三尺讲台」安装即可；连接启动后 MCP 自动拉起 `http://127.0.0.1:17890/` 完整界面，`workbench_url` 返回该地址。
5. 可再配一个 Buddy 应用：工作模式绑定 `lesson-prep` 技能与 `agents/lesson-prep.md` 专家，内嵌功能指向本地 Web App，形成开箱即用的垂直工作台。

### 方式 2：离线一键安装包（适合同事、校内、无网络环境）

```bash
npm run dist
```

生成 `dist-release/three-podium-workbuddy-1.0.0.zip`（约 28 MB，含全部运行时与依赖，同时生成 Connector 提审包）。其他用户解压后：

1. 双击 `install.cmd`（需已安装 Node.js 18+；会自动写入其 `~/.workbuddy/plugins/` 与 `~/.workbuddy/extensions-dev/`）。
2. 完全退出并重启 WorkBuddy 桌面版，左侧导航出现「三尺讲台」。

不使用 `install.cmd` 也可以手动在工作区执行 `npm install --include=dev && npm run install:local`。

### 方式 3：内网/私有 npm 源

把 `npm pack` 产出的 `three-podium-workbuddy-1.0.0.tgz` 推到内网 npm 源，再把 `connector/mcp.json` 里的 `npmRegistry` 与包名版本改为内网地址，走方式 1 的 Connector 流程。

## 数据与安全边界

- 所有用户的数据都留在其本机 `~/Documents/备课工作台`（可用 `THREE_PODIUM_DATA_ROOT` 指定其他目录），不上传、不联网；AI 成绩分析仅在配置了 `WORKBUDDY_MODEL_*` 且安全设置允许时向兼容模型发送脱敏统计，失败自动回退本地结论。
- Agent 只读安全边界与 DSH 版一致：不能修改安全设置、清空安全日志、修改/导出学校报告模板、导出思维导图。
- 已实测 headless Edge/Chrome 生成中文文件名 PDF（`pdfsave` 动作），本机另存文件落到 `<数据目录>/exports/` 且不覆盖同名旧文件。
