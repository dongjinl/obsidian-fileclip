import {
  PluginSettingTab,
  type App,
  type Plugin,
  type SettingDefinitionItem,
} from "obsidian";
import type { FileClipSettings } from "./types";

export interface SettingsHost {
  settings: FileClipSettings;
  saveSettings(): Promise<void>;
  clearLog(): Promise<void>;
}

/**
 * 纯声明式设置页。Obsidian 1.13+ 依据 getSettingDefinitions() 渲染并索引设置，
 * 因此不再覆盖已弃用的 display()。
 */
export class FileClipSettingTab extends PluginSettingTab {
  constructor(
    app: App,
    plugin: Plugin,
    private readonly host: SettingsHost,
  ) {
    super(app, plugin);
  }

  getSettingDefinitions(): SettingDefinitionItem[] {
    return [
      {
        name: "单文件冲突策略",
        desc: "目标位置已有同名文件时采用的默认动作。",
        control: {
          type: "dropdown",
          key: "singleConflict",
          options: { rename: "自动改名", skip: "跳过", overwrite: "覆盖" },
        },
      },
      {
        name: "文件夹冲突策略",
        desc: "同名文件夹整包覆盖或整包跳过。",
        control: {
          type: "dropdown",
          key: "folderConflict",
          options: { ask: "每次询问", overwrite: "覆盖整个文件夹", skip: "跳过整个文件夹" },
        },
      },
      {
        name: "大文件阈值（MB）",
        desc: "单次粘贴总体积超过该值时二次确认。",
        control: { type: "text", key: "sizeThresholdMB", placeholder: "100" },
      },
      {
        name: "文件数量阈值（个）",
        desc: "单次粘贴文件数超过该值时二次确认。",
        control: { type: "text", key: "countThreshold", placeholder: "200" },
      },
      {
        name: "使用 Electron API 快速读写剪贴板",
        desc: "开启后优先使用 Electron 读取剪贴板，失败自动回退 PowerShell。",
        control: { type: "toggle", key: "useElectronClipboard" },
      },
      {
        name: "跟随符号链接 / 目录联接点",
        desc: "默认跳过符号链接与目录联接点。",
        control: { type: "toggle", key: "followSymlinks" },
      },
      {
        name: "启用操作日志",
        desc: "把操作摘要写入插件目录的 operation-log.jsonl。",
        control: { type: "toggle", key: "enableLog" },
      },
      {
        name: "清空操作日志",
        desc: "删除插件目录下的 operation-log.jsonl。",
        visible: () => this.host.settings.enableLog,
        action: () => {
          void this.host.clearLog();
        },
      },
    ];
  }

  getControlValue(key: string): unknown {
    return (this.host.settings as unknown as Record<string, unknown>)[key];
  }

  async setControlValue(key: string, value: unknown): Promise<void> {
    (this.host.settings as unknown as Record<string, unknown>)[key] = value;
    await this.host.saveSettings();
    this.update();
  }
}
