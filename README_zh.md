# FileClip — Obsidian 文件复制 / 剪切 / 粘贴

[English](README.md) | 中文

FileClip 为 Obsidian 增加原生的文件与文件夹复制、剪切、粘贴能力，通过 Windows 系统剪贴板在笔记库与资源管理器之间架起桥梁。

> Windows 10/11 · Obsidian 1.15.x · 仅桌面端

## 三类场景

| 场景 | 方向 | 说明 |
| --- | --- | --- |
| S1 | 资源管理器 → 笔记库 | 在资源管理器中复制或剪切文件/文件夹，在 Obsidian 中右键目标文件夹粘贴。插件负责导入；剪切时经确认后把源对象移入回收站。 |
| S2 | 笔记库 → 资源管理器 | 在 Obsidian 中右键文件或文件夹复制/剪切，插件把真实文件对象与操作标记写入系统剪贴板，由资源管理器执行粘贴。剪切时需在粘贴后执行「确认移动已完成」命令才会删除源文件。 |
| S3 | 笔记库 → 笔记库 | 在库内复制或剪切后粘贴到另一文件夹。文件剪切按 Obsidian 偏好更新链接；文件夹剪切只探测并提示受影响的链接，不改写笔记。 |

## 功能特性

- 文件、文件夹、多选及库根目录的右键菜单
- 原生系统剪贴板文件对象（CF_HDROP）与复制/剪切标记（Preferred DropEffect）
- PowerShell 5.1 剪贴板通道，可选 Electron 快速通道并自动回退
- 批量冲突预览：单文件逐项改名 / 跳过 / 覆盖，文件夹整包覆盖 / 跳过
- 文件夹递归复制并显示进度
- 文件夹移动前进行链接探测，弹窗列出受影响引用
- 所有删除操作均需确认，统一移入回收站
- 大文件与大批量粘贴的可调阈值与二次确认
- 可选 JSONL 操作日志，写入插件配置目录，不写入库内笔记
- 中文路径安全：UTF-8 临时文件 + 纯 ASCII PowerShell 脚本

## 安装方式

**手动安装**

1. 从 Releases 页面下载 `main.js`、`manifest.json`、`styles.css`、`versions.json`。
2. 在库目录创建 `.obsidian/plugins/fileclip/`，将文件放入。
3. 重启 Obsidian，在「设置 → 第三方插件」中启用 FileClip。

**从源码构建**

```bash
git clone https://github.com/dongjinl/obsidian-fileclip.git
cd obsidian-fileclip
npm install
npm run build
```

随后将 `main.js`、`manifest.json`、`styles.css`、`versions.json` 复制到 `<库>/.obsidian/plugins/fileclip/`。

## 使用方法

- 在文件树中**右键文件或文件夹** → 复制 / 剪切 / 粘贴。
- **右键多选文件** → 复制所选 / 剪切所选。
- **命令面板**（`Ctrl/Cmd + P`）：
  - 复制选中文件/文件夹到系统剪贴板
  - 剪切选中文件/文件夹到系统剪贴板
  - 粘贴到当前文件所在文件夹
  - 粘贴到库根目录
  - 确认移动已完成并移除源文件（仅在存在待确认剪切时显示）
  - 清空系统剪贴板
  - 查看最近操作日志（启用日志后显示）

粘贴完成后不会清空剪贴板。重复粘贴剪切内容时，源对象已不存在的条目会被跳过。

## 设置项

| 设置项 | 默认值 | 说明 |
| --- | --- | --- |
| 单文件冲突策略 | 自动改名 | 改名 / 跳过 / 覆盖，粘贴时可在预览窗中逐项修改 |
| 文件夹冲突策略 | 每次询问 | 整包覆盖或整包跳过，不做逐文件决策 |
| 大文件阈值（MB） | 100 | 总体积超过该值时执行前二次确认 |
| 文件数量阈值（个） | 200 | 文件总数超过该值时执行前二次确认 |
| 使用 Electron API 快速读写剪贴板 | 关闭 | 更快的剪贴板访问，失败自动回退 PowerShell |
| 跟随符号链接 / 目录联接点 | 关闭 | 默认跳过特殊对象；隐藏文件始终纳入 |
| 启用操作日志 | 关闭 | 把摘要写入插件目录的 `operation-log.jsonl` |

## 已知限制

- 仅支持 Windows，不支持 macOS 与 Linux。
- 剪切到资源管理器后插件无法感知粘贴完成时机，源文件仅在用户执行「确认移动已完成」后删除。
- 文件夹剪切不更新文件夹内的链接，仅给出探测提示。
- 无撤销栈；所有删除均需确认并进入回收站。
- 无受保护目录清单：库内任意文件和文件夹均可操作。

## 工程结构

```text
src/
  main.ts            插件入口：右键菜单、命令、设置
  operations.ts      S1/S2/S3 流程、冲突处理、进度
  clipboard.ts       PowerShell + Electron 剪贴板网关
  scanner.ts         源扫描与递归文件列举
  paths.ts           路径规范化、Windows 名称校验
  deletion.ts        回收站删除
  link-detector.ts   文件夹移动的链接探测
  modals.ts          确认、冲突预览、进度、日志弹窗
  logger.ts          JSONL 操作日志
  settings.ts        设置页
  types.ts           类型、错误码、默认值
docs/                设计方案与技术架构文档（中文）
```

构建命令：`npm run build`（TypeScript 类型检查 + esbuild 打包）。

## 许可证

MIT — 详见 [LICENSE](LICENSE)。

作者：董金龙（dongjinl）
