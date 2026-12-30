---
description: 打开三尺讲台本地工作台，或直接执行一条备课动作
argument-hint: "[动作与参数，留空则打开工作台]"
---

如果 `$ARGUMENTS` 为空：调用 `workbench_url` 获取本机工作台地址，并告诉老师可在 WorkBuddy 内嵌打开，完整使用课程骨架、活教材、思维导图、成绩分析与报告模板设计器。

如果 `$ARGUMENTS` 非空：按 `lesson-prep` 技能的写入安全规则，先读取上下文，再调用 `lesson_workbench` 执行对应 action；涉及修改时先复述将要改什么并等老师确认。
