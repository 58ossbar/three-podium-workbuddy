---
name: lesson-prep
description: 三尺讲台备课工作流。仅在备课场景下使用：基于本机课程骨架、教材正文、班级进度、作业库、试卷库、资料库和本校模板库备课；离线、本地优先，写入前确认并留快照。不用于联网检索、学生端或云同步。
version: 1.0.0
author: 三尺讲台
---

# 三尺讲台备课工作流（WorkBuddy 版）

本技能只服务于本机 MCP 工具 `lesson_workbench` 里的数据，以及本地 Web App 打开的工作台。不要联网找资料，不要引入外部教材版本或题库。资料不够时，明确列出缺口，交给老师补充。

需要给老师展示完整图形界面时，先调用 `workbench_url` 获取本机地址（默认 `http://127.0.0.1:17890/`），用 iframe / MCP Apps 内嵌；若该地址不可达，提示老师在终端运行 `npm start`。

## 一、先拿上下文，再动手

1. `action=list` 找课程；`action=get` 取完整课程，**记下 `course.revision`**。
2. 用 `packs` / `artifact` / `node` 看骨架和教材正文；用 `classes` 看各班级进度；用 `assignment` / `homework` / `exam` 看作业与试卷；用 `library` / `templates` / `reporttemplates` 看资料与本校模板。
3. 回答前先说清：本次依据的是哪门课、哪一节、哪些本机资料。

## 二、常见备课任务

### 写教案 / 任务单
- 基于目标节点的正文、学时和班级进度，产出可直接使用的教学实施方案、教案或任务单草案。
- 结构建议：教学目标 → 重点难点 → 课时安排 → 教学活动 → 资料引用 → 评价方式。
- 默认只给草案；老师确认后再写入 `artifact` 或 `node`。

### 组卷 / 布置作业
- 题目来源必须是本课正文和已有题库。用 `exam` 生成试卷时给出题干、答案、评分点和分值。
- 学生版导出用 `homeworkexport` 的 `mode: "student"`，不含答案与评分点；教师版才保留。
- 截止日期按课程 `startDate` + 周次 + 星期 + 附加天数计算，不清就先问老师。
- 超星学习通导入用 `chaoxingexport`，格式 `docx` 或 `txt`。

### 成绩分析与学校报告
- `gradebookimport` 导入 `.xls/.xlsx/.csv` 成绩表（base64），同一次考核的多个班是多条成绩记录。
- `gradebookconclusion` 生成 5 项分析结论；`mode=ai` 使用 WorkBuddy 已配置的模型并在失败时回退本地结论。
- `gradebookreport` 输出三份学校材料：`exam-analysis`（课程考核试卷分析表）、`comprehensive-test`（课程综合测试试卷分析报告）、`teaching-summary`（课程教学总结）。
- 老师自建模板后传 `templateId`，即可按自定义模板填充同一批成绩。

### 活教材思维导图
- 思维导图直接由课程骨架派生，不另存一套脑图数据；Web App 中活教材与教学预览均可一键打开。
- Agent 只读安全边界禁止调用 `mindmapexport`，请引导老师在界面中导出 SVG / PNG / PDF / MD。

### 多班进度核对
- 用 `classes` 查看各班 `nodeId`；需要调整时用 `classes` 的 `progress` 动作，列出要标记的班级。
- 只改进度，不改骨架；不要因为一个班进度不同而隐藏或删除章节。

### 资料与模板
- 资料重命名/移动用 `libraryrename` / `librarymove`，课程里的引用仍然有效；不要直接改磁盘文件名。
- 本校 Word 模板用 `templateuse` 复制到当前课程资料库，再据此新建文档。

## 三、写入安全（硬规则）

1. 任何写入都必须带 `baseRevision`，值来自刚 `get` 到的 `course.revision`。
2. 遇到 `revision-conflict`：重新 `get`，说明“有人改过”，不要盲目重试。
3. 写入前先用 `versionsave` 留快照；破坏性的 `purge` / `delete` / `restore` 一律先向老师复述后果，确认后才做。
4. 备份打包必须设置密码，导出加密 `.dshbak`；密码标准化为全角转半角、去首尾空格，但忘记无法找回。
5. 课程包（含学生版）导出必须设置密码，强制加密为 `.dshbak`（AES-256-GCM），不提供明文 zip 导出；导出后提醒老师核对 `manifest.json` 校验和 `changelog.md`，导入/恢复时必须输入同一密码；旧明文 zip 仅作历史兼容读取。
6. 恢复备份、采用共享课程包、覆盖同名课程，执行前都要老师确认。
7. Agent 不能修改安全设置、清空安全日志、修改或导出学校报告模板、导出思维导图；这些操作请在本地 Web App 中由老师本人完成。

## 四、边界

- 不做学生端、在线提交与批改；用回执表或导出文件替代。
- 不做实时多人协作；通过课程包和变更日志交换。
- 不强制联网；所有核心备课动作离线可用。
- 默认导出到 `<数据目录>/exports/`，不覆盖同名旧文件；固定备份目录可指向云盘客户端同步文件夹，但不存任何云盘账号。
