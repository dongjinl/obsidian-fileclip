import {
  PluginSettingTab,
  Setting,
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

export class FileClipSettingTab extends PluginSettingTab {
  constructor(
    app: App,
    plugin: Plugin,
    private readonly host: SettingsHost,
  ) {
    super(app, plugin);
  }

  /** 声明式定义，供 Obsidian 1.13+ 设置搜索索引使用。 */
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
    ];
  }

  getControlValue(key: string): unknown {
    return (this.host.settings as unknown as Record<string, unknown>)[key];
  }

  async setControlValue(key: string, value: unknown): Promise<void> {
    (this.host.settings as unknown as Record<string, unknown>)[key] = value;
    await this.host.saveSettings();
    this.display();
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();
    new Setting(containerEl).setName("FileClip").setHeading();

    new Setting(containerEl)
      .setName("单文件冲突策略")
      .setDesc("目标位置已有同名文件时采用的默认动作，粘贴时仍可在预览窗中逐项修改。")
      .addDropdown((dropdown) => {
        dropdown.addOption("rename", "自动改名（追加 (1)）");
        dropdown.addOption("skip", "跳过");
        dropdown.addOption("overwrite", "覆盖（执行前二次确认）");
        dropdown.setValue(this.host.settings.singleConflict);
        dropdown.onChange(async (value) => {
          this.host.settings.singleConflict = value as FileClipSettings["singleConflict"];
          await this.host.saveSettings();
        });
      });

    new Setting(containerEl)
      .setName("文件夹冲突策略")
      .setDesc("同名文件夹按整包覆盖或整包跳过，不做逐文件决策；每次询问会在粘贴时弹出选择。")
      .addDropdown((dropdown) => {
        dropdown.addOption("ask", "每次询问");
        dropdown.addOption("overwrite", "覆盖整个文件夹");
        dropdown.addOption("skip", "跳过整个文件夹");
        dropdown.setValue(this.host.settings.folderConflict);
        dropdown.onChange(async (value) => {
          this.host.settings.folderConflict = value as FileClipSettings["folderConflict"];
          await this.host.saveSettings();
        });
      });

    new Setting(containerEl)
      .setName("大文件阈值（MB）")
      .setDesc("单次粘贴涉及的文件总体积超过该值时，执行前二次确认。默认 100 MB。")
      .addText((text) => {
        text.setPlaceholder("100").setValue(String(this.host.settings.sizeThresholdMB));
        text.onChange(async (value) => {
          const parsed = Number(value);
          if (Number.isFinite(parsed) && parsed >= 0) {
            this.host.settings.sizeThresholdMB = parsed;
            await this.host.saveSettings();
          }
        });
      });

    new Setting(containerEl)
      .setName("文件数量阈值（个）")
      .setDesc("单次粘贴涉及的文件总数超过该值时，执行前二次确认。默认 200 个。")
      .addText((text) => {
        text.setPlaceholder("200").setValue(String(this.host.settings.countThreshold));
        text.onChange(async (value) => {
          const parsed = Number(value);
          if (Number.isFinite(parsed) && parsed >= 0) {
            this.host.settings.countThreshold = Math.floor(parsed);
            await this.host.saveSettings();
          }
        });
      });

    new Setting(containerEl)
      .setName("使用 Electron API 快速读写剪贴板")
      .setDesc(
        "开启后优先从 Electron 直接读取剪贴板文件列表与操作标记，省去启动 PowerShell 子进程的开销；写入时会校验系统剪贴板的 CF_HDROP 视图，失败自动回退 PowerShell。该功能只影响剪贴板读写方式，不改变文件操作逻辑。",
      )
      .addToggle((toggle) => {
        toggle.setValue(this.host.settings.useElectronClipboard);
        toggle.onChange(async (value) => {
          this.host.settings.useElectronClipboard = value;
          await this.host.saveSettings();
        });
      });

    new Setting(containerEl)
      .setName("跟随符号链接 / 目录联接点")
      .setDesc("默认关闭：跳过符号链接与目录联接点并记录提示；开启后按目标对象处理。隐藏文件始终纳入。")
      .addToggle((toggle) => {
        toggle.setValue(this.host.settings.followSymlinks);
        toggle.onChange(async (value) => {
          this.host.settings.followSymlinks = value;
          await this.host.saveSettings();
        });
      });

    new Setting(containerEl)
      .setName("启用操作日志")
      .setDesc("把操作摘要写入插件目录下的 operation-log.jsonl（最多保留 500 条），不写入库内笔记。")
      .addToggle((toggle) => {
        toggle.setValue(this.host.settings.enableLog);
        toggle.onChange(async (value) => {
          this.host.settings.enableLog = value;
          await this.host.saveSettings();
        });
      });

    if (this.host.settings.enableLog) {
      new Setting(containerEl)
        .setName("清空操作日志")
        .setDesc("删除插件目录下的 operation-log.jsonl。")
        .addButton((button) => {
          button.setButtonText("清空").setDestructive().onClick(async () => {
            await this.host.clearLog();
          });
        });
    }
  }
}
