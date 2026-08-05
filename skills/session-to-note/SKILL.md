---
name: session-to-note
description: This skill converts a session into a note. It takes the session content and generates a structured note that summarizes the key points discussed during the session. The output can be used for documentation, sharing with team members, or personal reference.
---

将用户与AI对话形成的session内容，整理成结构化的笔记。输出可用于文档、与团队成员共享或个人参考。

## workflow

### 步骤1：读取未处理的session文件

基于项目文件夹下已存在的笔记文件，获取sessions/文件夹下尚未结构化处理成笔记文件的session文件。

### 步骤2：总结session内容

对每一份尚未结构化处理的session文件，启动一个子agent。
结合用户的要求，结合原始文件，形成摘要。

按以下格式结构化输出：

```md
# 标题

## 摘要

[总结的摘要内容]

## 问答原始记录

* [session-file](./sessions/[session-file.md])

### 用户

### AI答复

### 用户

### AI答复
```