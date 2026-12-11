import fs from "node:fs/promises";
import path from "node:path";
import { FileSystemAdapter, type App, type Plugin } from "obsidian";
import type { FileClipSettings, LogEntry } from "./types";

const MAX_LINES = 500;

/** P3：日志写入插件配置目录，绝不写入库内笔记。 */
export class OperationLogger {
  constructor(
    private readonly app: App,
    private readonly plugin: Plugin,
    private readonly getSettings: () => FileClipSettings,
  ) {}

  private get filePath(): string {
    const base = (this.app.vault.adapter as FileSystemAdapter).getBasePath();
    return path.join(
      base,
      this.app.vault.configDir,
      "plugins",
      this.plugin.manifest.id,
      "operation-log.jsonl",
    );
  }

  async append(entry: LogEntry): Promise<void> {
    if (!this.getSettings().enableLog) return;
    try {
      const file = this.filePath;
      await fs.mkdir(path.dirname(file), { recursive: true });
      const previous = await fs.readFile(file, "utf8").catch(() => "");
      const lines = previous.split(/\r?\n/).filter(Boolean);
      lines.push(JSON.stringify({ ...entry, time: entry.time ?? new Date().toISOString() }));
      await fs.writeFile(file, lines.slice(-MAX_LINES).join("\n") + "\n", "utf8");
    } catch (error) {
      console.error("[fileclip] 写入操作日志失败", error);
    }
  }

  async readLines(): Promise<string[]> {
    try {
      const text = await fs.readFile(this.filePath, "utf8");
      return text.split(/\r?\n/).filter(Boolean).slice(-100);
    } catch {
      return [];
    }
  }

  async clear(): Promise<void> {
    await fs.rm(this.filePath, { force: true }).catch(() => undefined);
  }
}
