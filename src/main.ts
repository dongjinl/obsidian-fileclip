import {
  Notice,
  Plugin,
  TAbstractFile,
  TFolder,
  type Menu,
} from "obsidian";
import { ClipboardGateway } from "./clipboard";
import { DeletionService } from "./deletion";
import { OperationLogger } from "./logger";
import { FileOperations } from "./operations";
import { FileClipSettingTab, type SettingsHost } from "./settings";
import { DEFAULT_SETTINGS, type FileClipSettings, type MenuTargetCache } from "./types";

const MENU_CACHE_TTL = 5 * 60 * 1000;

export default class FileClipPlugin extends Plugin implements SettingsHost {
  settings: FileClipSettings = { ...DEFAULT_SETTINGS };
  private clipboard!: ClipboardGateway;
  private deletion!: DeletionService;
  private logger!: OperationLogger;
  private operations!: FileOperations;
  private lastMenuTarget: MenuTargetCache | null = null;

  async onload(): Promise<void> {
    await this.loadSettings();

    this.clipboard = new ClipboardGateway();
    this.deletion = new DeletionService();
    this.logger = new OperationLogger(this.app, this, () => this.settings);
    this.operations = new FileOperations(
      this.app,
      this.clipboard,
      this.deletion,
      this.logger,
      () => this.settings,
    );

    this.registerEvent(
      this.app.workspace.on("file-menu", (menu, file, source) => {
        if (!this.isFileExplorerSource(source)) return;
        this.lastMenuTarget = { file, at: Date.now() };
        this.addObjectMenuItems(menu, file);
      }),
    );

    this.registerEvent(
      this.app.workspace.on("files-menu", (menu, files, source) => {
        if (!this.isFileExplorerSource(source)) return;
        if (files.length === 0) return;
        const objects = [...files];
        this.lastMenuTarget = { file: objects[0], at: Date.now() };
        menu.addItem((item) => {
          item
            .setTitle("复制所选到系统剪贴板")
            .setIcon("copy")
            .setSection("fileclip")
            .onClick(() => void this.operations.writeSelection(objects, false));
        });
        menu.addItem((item) => {
          item
            .setTitle("剪切所选到系统剪贴板")
            .setIcon("scissors")
            .setSection("fileclip")
            .onClick(() => void this.operations.writeSelection(objects, true));
        });
      }),
    );

    this.addCommand({
      id: "copy-selection",
      name: "复制选中文件/文件夹到系统剪贴板",
      callback: () => this.writeContextSelection(false),
    });
    this.addCommand({
      id: "cut-selection",
      name: "剪切选中文件/文件夹到系统剪贴板",
      callback: () => this.writeContextSelection(true),
    });
    this.addCommand({
      id: "paste-active-folder",
      name: "粘贴到当前文件所在文件夹",
      callback: () => {
        const target = this.activeFolder();
        if (!target) {
          new Notice("当前没有活动文件，请使用右键菜单或「粘贴到库根目录」。");
          return;
        }
        void this.operations.paste(target);
      },
    });
    this.addCommand({
      id: "paste-root",
      name: "粘贴到库根目录",
      callback: () => {
        const root = this.app.vault.getRoot();
        if (root instanceof TFolder) void this.operations.paste(root);
      },
    });
    this.addCommand({
      id: "confirm-external-move",
      name: "确认移动已完成并移除源文件",
      checkCallback: (checking) => {
        if (!this.operations.hasPendingCut) return false;
        if (!checking) void this.operations.confirmPendingMove();
        return true;
      },
    });
    this.addCommand({
      id: "clear-system-clipboard",
      name: "清空系统剪贴板",
      callback: () => void this.operations.clearClipboard(),
    });
    this.addCommand({
      id: "view-operation-log",
      name: "查看最近操作日志",
      checkCallback: (checking) => {
        if (!this.settings.enableLog) return false;
        if (!checking) void this.operations.viewLog();
        return true;
      },
    });

    this.addSettingTab(new FileClipSettingTab(this.app, this, this));
  }

  onunload(): void {
    this.lastMenuTarget = null;
  }

  async loadSettings(): Promise<void> {
    const saved = (await this.loadData()) as Partial<FileClipSettings> | null;
    this.settings = { ...DEFAULT_SETTINGS, ...(saved ?? {}) };
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
  }

  async clearLog(): Promise<void> {
    await this.logger?.clear();
  }

  private isFileExplorerSource(source: string): boolean {
    return (
      source.includes("file-explorer") ||
      source.includes("vault") ||
      source === "root"
    );
  }

  private addObjectMenuItems(menu: Menu, file: TAbstractFile): void {
    const isFolder = file instanceof TFolder;
    menu.addItem((item) => {
      item
        .setTitle(isFolder ? "复制文件夹到系统剪贴板" : "复制文件到系统剪贴板")
        .setIcon("copy")
        .setSection("fileclip")
        .onClick(() => void this.operations.writeSelection([file], false));
    });
    menu.addItem((item) => {
      item
        .setTitle(isFolder ? "剪切文件夹到系统剪贴板" : "剪切文件到系统剪贴板")
        .setIcon("scissors")
        .setSection("fileclip")
        .onClick(() => void this.operations.writeSelection([file], true));
    });
    const root = this.app.vault.getRoot();
    const target = file instanceof TFolder ? file : (file.parent ?? (root instanceof TFolder ? root : null));
    if (!target) return;
    menu.addItem((item) => {
      item
        .setTitle(isFolder ? "粘贴到此文件夹" : "粘贴到所在文件夹")
        .setIcon("clipboard")
        .setSection("fileclip")
        .onClick(() => void this.operations.paste(target));
    });
  }

  private cachedTarget(): TAbstractFile | null {
    if (!this.lastMenuTarget) return null;
    if (Date.now() - this.lastMenuTarget.at > MENU_CACHE_TTL) {
      this.lastMenuTarget = null;
      return null;
    }
    return this.lastMenuTarget.file;
  }

  private writeContextSelection(isCut: boolean): void {
    const target = this.cachedTarget() ?? this.app.workspace.getActiveFile();
    if (!target) {
      new Notice("未找到选中对象：请先在文件树中右键目标，或打开一个文件。");
      return;
    }
    void this.operations.writeSelection([target], isCut);
  }

  private activeFolder(): TFolder | null {
    const cached = this.cachedTarget();
    if (cached instanceof TFolder) return cached;
    const active = this.app.workspace.getActiveFile();
    if (active?.parent) return active.parent;
    return null;
  }
}
