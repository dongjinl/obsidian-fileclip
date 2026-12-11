import fs from "node:fs/promises";
import path from "node:path";
import {
  FileSystemAdapter,
  Notice,
  TAbstractFile,
  TFile,
  TFolder,
  type App,
} from "obsidian";
import { ClipboardGateway } from "./clipboard";
import { DeletionService } from "./deletion";
import { probeLinks } from "./link-detector";
import { OperationLogger } from "./logger";
import { askConfirm, openLogModal, openProgressModal, previewConflicts } from "./modals";
import {
  absFromVault,
  canonical,
  formatBytes,
  isInside,
  isPathTooLong,
  joinVaultPath,
  samePath,
  toVaultRel,
  uniqueName,
  validateWindowsName,
} from "./paths";
import { listFilesRecursive, scanSource } from "./scanner";
import type {
  ConflictAction,
  ConflictRow,
  ErrorCode,
  FileClipSettings,
  FolderConflictAction,
  PasteResult,
  PendingCut,
  ScannedSource,
} from "./types";
import {
  EFFECT_COPY,
  EFFECT_MOVE,
  ERROR_MESSAGES,
  FileClipError,
} from "./types";

interface ProgressHandle {
  update: (done: number, bytes: number, current: string) => void;
  finish: () => void;
  isOpen: () => boolean;
}

/** 三类场景的调度与执行：S1 外部导入、S2 导出到资源管理器、S3 库内移动/复制。 */
export class FileOperations {
  private pending: PendingCut | null = null;
  private busy = false;
  private progress: ProgressHandle | null = null;
  private progressDone = 0;
  private progressBytes = 0;

  constructor(
    private readonly app: App,
    private readonly clipboard: ClipboardGateway,
    private readonly deletion: DeletionService,
    private readonly logger: OperationLogger,
    private readonly getSettings: () => FileClipSettings,
  ) {}

  private get base(): string {
    return (this.app.vault.adapter as FileSystemAdapter).getBasePath();
  }

  get hasPendingCut(): boolean {
    return this.pending !== null;
  }

  private notifyError(error: unknown): void {
    if (error instanceof FileClipError) {
      new Notice(ERROR_MESSAGES[error.code]);
    } else {
      const message = (error as Error)?.message ?? String(error);
      new Notice(`FileClip 操作失败：${message}`);
    }
    console.error("[fileclip]", error);
  }

  /** S2 / S3 的写剪贴板阶段。剪切时先做文件夹链接探测，取消则不写剪贴板。 */
  async writeSelection(objects: TAbstractFile[], isCut: boolean): Promise<void> {
    if (this.busy) {
      new Notice("已有文件操作正在执行，请稍后重试。");
      return;
    }
    if (objects.length === 0) {
      new Notice("请先选中文件或文件夹。");
      return;
    }
    this.busy = true;
    try {
      if (isCut) {
        for (const object of objects) {
          if (!(object instanceof TFolder)) continue;
          const probe = probeLinks(this.app, object.path);
          if (probe.count === 0) continue;
          const detail = probe.samples.length ? `\n示例：\n${probe.samples.join("\n")}` : "";
          const ok = await askConfirm(
            this.app,
            "文件夹剪切：链接探测",
            `检测到 ${probe.count} 处链接指向「${object.path}」内的文件。本次移动不会更新链接。${detail}\n\n是否继续？`,
            "继续剪切",
            true,
          );
          if (!ok) return;
        }
      }

      const paths = objects.map((object) =>
        absFromVault(this.base, object.path === "/" ? "" : object.path),
      );
      await this.clipboard.write(paths, isCut, this.getSettings());
      const effect = isCut ? EFFECT_MOVE : EFFECT_COPY;
      if (isCut) {
        this.pending = {
          fingerprint: this.clipboard.fingerprint(paths, effect),
          paths,
          createdAt: Date.now(),
        };
      }
      const verb = isCut ? "剪切" : "复制";
      new Notice(
        `已将 ${objects.length} 个对象${verb}到系统剪贴板。${isCut ? "源文件未删除，请在粘贴完成后确认移动。" : ""}`,
      );
      await this.logger.append({
        scene: "S2",
        operation: isCut ? "cut" : "copy",
        sources: paths,
        target: "系统剪贴板",
        decisions: "-",
        result: "成功",
      });
    } catch (error) {
      this.notifyError(error);
    } finally {
      this.busy = false;
    }
  }

  /** S1 / S3 的粘贴入口。 */
  async paste(targetFolder: TFolder): Promise<void> {
    if (this.busy) {
      new Notice("已有文件操作正在执行，请稍后重试。");
      return;
    }
    if (!targetFolder || !(targetFolder instanceof TFolder)) {
      new Notice(ERROR_MESSAGES.E_TARGET_INVALID);
      return;
    }
    this.busy = true;
    const settings = this.getSettings();
    const result: PasteResult = { succeeded: 0, skipped: 0, failed: 0, problems: [] };
    const externalCutSources: string[] = [];
    try {
      const payload = await this.clipboard.read(settings);
      if (payload.paths.length === 0) throw new FileClipError("E_NO_FILES_IN_CLIPBOARD");
      if (payload.unknownEffect) new Notice(ERROR_MESSAGES.E_DROP_EFFECT_UNKNOWN);
      const isCut = payload.isCut;

      const targetRel = targetFolder.path === "/" ? "" : targetFolder.path;
      const targetAbs = absFromVault(this.base, targetRel);
      const scanned = await Promise.all(
        payload.paths.map((item) => scanSource(item, settings.followSymlinks, this.base)),
      );
      for (const item of scanned) {
        if (item.skipReason) {
          result.skipped++;
          result.problems.push(`${item.name}：${ERROR_MESSAGES[item.skipReason]}`);
        }
      }
      const valid = scanned.filter((item) => !item.skipReason);
      if (valid.length === 0) {
        throw new FileClipError(scanned[0]?.skipReason ?? "E_SOURCE_GONE");
      }

      const actionable: ScannedSource[] = [];
      for (const item of valid) {
        if (item.isDir && isInside(item.absPath, targetAbs)) {
          result.skipped++;
          result.problems.push(`${item.name}：${ERROR_MESSAGES.E_CYCLE_TARGET}`);
          continue;
        }
        const sourceDir = path.dirname(item.absPath);
        const sameDir = samePath(sourceDir, targetAbs);
        if (isCut && sameDir) {
          result.skipped++;
          result.problems.push(`${item.name}：源与目标相同，剪切为空操作`);
          continue;
        }
        actionable.push(item);
      }
      if (actionable.length === 0) {
        this.report(result, "没有可执行的对象");
        return;
      }

      const totalBytes = actionable.reduce((sum, item) => sum + item.bytes, 0);
      const totalFiles = actionable.reduce((sum, item) => sum + item.fileCount, 0);
      if (totalBytes > settings.sizeThresholdMB * 1024 * 1024 || totalFiles > settings.countThreshold) {
        const ok = await askConfirm(
          this.app,
          "大批量粘贴确认",
          `本次操作涉及 ${totalFiles} 个文件、约 ${formatBytes(totalBytes)}，超过设定阈值。是否继续？`,
          "继续粘贴",
          true,
        );
        if (!ok) return;
      }

      const rows = await this.buildConflicts(actionable, targetAbs);
      let decisions = rows;
      if (rows.length > 0) {
        const chosen = await previewConflicts(this.app, rows);
        if (chosen === null) return;
        decisions = chosen;
      }
      const decisionMap = new Map(decisions.map((row) => [row.key, row]));
      const reserved = new Set<string>();
      const existing = new Set<string>();
      for (const entry of await fs.readdir(targetAbs).catch(() => [])) {
        existing.add(entry.normalize("NFC").toLowerCase());
      }

      const hasFolder = actionable.some((item) => item.isDir);
      if (hasFolder) {
        this.progress = openProgressModal(
          this.app,
          "正在复制文件夹",
          totalFiles,
          totalBytes,
        );
        this.progressDone = 0;
        this.progressBytes = 0;
      }

      for (const item of actionable) {
        const sameDirCopy = samePath(path.dirname(item.absPath), targetAbs);
        try {
          const decision = decisionMap.get(canonical(item.absPath));
          if (item.vaultRel !== null) {
            await this.pasteVaultSource(
              item,
              targetFolder,
              targetRel,
              decision,
              sameDirCopy,
              isCut,
              reserved,
              existing,
              result,
            );
          } else {
            const imported = await this.pasteExternalSource(
              item,
              targetRel,
              decision,
              sameDirCopy,
              reserved,
              existing,
              result,
            );
            if (isCut && imported) externalCutSources.push(item.absPath);
          }
        } catch (error) {
          result.failed++;
          result.problems.push(`${item.name}：${(error as Error)?.message ?? String(error)}`);
        }
      }

      if (isCut && externalCutSources.length > 0) {
        const ok = await askConfirm(
          this.app,
          "移除外部剪切源",
          `已成功导入 ${externalCutSources.length} 个对象。是否将剪贴板中的源对象移入 Windows 回收站？`,
          "移入回收站",
          true,
        );
        if (ok) {
          for (const source of externalCutSources) {
            try {
              await this.deletion.recycleExternal(source);
            } catch (error) {
              result.failed++;
              result.problems.push(`${path.basename(source)}：${ERROR_MESSAGES.E_DELETE_SOURCE_FAILED}`);
            }
          }
        }
      }

      this.report(result, "粘贴完成");
      await this.logger.append({
        scene: actionable.some((item) => item.vaultRel === null) ? "S1" : "S3",
        operation: isCut ? "cut" : "copy",
        sources: actionable.map((item) => item.absPath),
        target: targetFolder.path,
        decisions: decisions.map((row) => `${row.displayName}:${row.action}`).join(", ") || "无冲突",
        result: `成功 ${result.succeeded}，跳过 ${result.skipped}，失败 ${result.failed}`,
        error: result.problems.slice(0, 5).join(" | "),
      });
    } catch (error) {
      this.notifyError(error);
    } finally {
      this.progress?.finish();
      this.progress = null;
      this.busy = false;
    }
  }

  private report(result: PasteResult, title: string): void {
    const summary = `${title}：成功 ${result.succeeded}，跳过 ${result.skipped}，失败 ${result.failed}。`;
    new Notice(summary);
    if (result.problems.length > 3) {
      new Notice(`${summary}\n详情：${result.problems.slice(0, 3).join("；")}…`, 10000);
    } else if (result.problems.length > 0) {
      new Notice(result.problems.join("\n"), 8000);
    }
  }

  private async buildConflicts(
    sources: ScannedSource[],
    targetAbs: string,
  ): Promise<ConflictRow[]> {
    const settings = this.getSettings();
    const rows: ConflictRow[] = [];
    for (const item of sources) {
      if (samePath(path.dirname(item.absPath), targetAbs)) continue; // 同目录复制统一改名
      const destAbs = path.join(targetAbs, item.name);
      if (!(await fs.stat(destAbs).catch(() => null))) continue;

      if (item.isDir) {
        const files = await listFilesRecursive(item.absPath, settings.followSymlinks);
        let overlapping = false;
        for (const file of files) {
          if (await fs.stat(path.join(destAbs, file.relPath)).catch(() => null)) {
            overlapping = true;
            break;
          }
        }
        if (!overlapping) continue; // 目标同名文件夹但无同名文件：合并，不算冲突
        const action: FolderConflictAction =
          settings.folderConflict === "ask" ? "skip" : settings.folderConflict;
        rows.push({
          kind: "folder",
          key: canonical(item.absPath),
          sourceAbs: item.absPath,
          displayName: item.name,
          targetRel: item.name,
          action,
        });
      } else {
        rows.push({
          kind: "file",
          key: canonical(item.absPath),
          sourceAbs: item.absPath,
          displayName: item.name,
          targetRel: item.name,
          action: settings.singleConflict,
        });
      }
    }
    return rows;
  }

  private resolveName(
    desired: string,
    action: ConflictAction | FolderConflictAction | undefined,
    reserved: Set<string>,
    existing: Set<string>,
  ): string {
    const key = desired.normalize("NFC").toLowerCase();
    // 覆盖只避开同一批次内已占用的名字；目标目录原有同名项会被先移入回收站。
    if (action === "overwrite" && !reserved.has(key)) {
      reserved.add(key);
      return desired;
    }
    const candidates = new Set([...existing, ...reserved]);
    const name = uniqueName(desired, candidates);
    if (!name) throw new FileClipError("E_NAME_CONFLICT");
    reserved.add(name.normalize("NFC").toLowerCase());
    return name;
  }

  private async removeVaultTarget(rel: string): Promise<void> {
    const object = this.app.vault.getAbstractFileByPath(rel);
    if (object) await this.deletion.recycleVault(this.app, object);
  }

  private async copyFileIntoVault(
    sourceAbs: string,
    destRel: string,
  ): Promise<void> {
    const invalid = validateWindowsName(path.basename(destRel));
    if (invalid) throw new FileClipError(invalid);
    if (isPathTooLong(absFromVault(this.base, destRel))) {
      throw new FileClipError("E_PATH_TOO_LONG");
    }
    const adapter = this.app.vault.adapter;
    const parent = path.posix.dirname(destRel);
    if (parent && parent !== "." && parent !== "/") {
      await adapter.mkdir(parent);
    }
    const bytes = await fs.readFile(sourceAbs);
    const buffer = bytes.buffer.slice(
      bytes.byteOffset,
      bytes.byteOffset + bytes.byteLength,
    ) as ArrayBuffer;
    await adapter.writeBinary(destRel, buffer);
    this.progressDone++;
    this.progressBytes += bytes.byteLength;
    this.progress?.update(this.progressDone, this.progressBytes, path.basename(destRel));
  }

  private async copyDirectoryIntoVault(
    sourceAbs: string,
    destRel: string,
  ): Promise<void> {
    const adapter = this.app.vault.adapter;
    await adapter.mkdir(destRel);
    const files = await listFilesRecursive(sourceAbs, this.getSettings().followSymlinks);
    for (const file of files) {
      const targetRel = joinVaultPath(destRel, file.relPath);
      await this.copyFileIntoVault(file.absPath, targetRel);
    }
  }

  /** S1：外部文件或文件夹导入库内。 */
  private async pasteExternalSource(
    item: ScannedSource,
    targetRel: string,
    decision: ConflictRow | undefined,
    sameDirCopy: boolean,
    reserved: Set<string>,
    existing: Set<string>,
    result: PasteResult,
  ): Promise<boolean> {
    const action = decision?.action;
    if (action === "skip") {
      result.skipped++;
      return false;
    }
    const name = this.resolveName(
      item.name,
      sameDirCopy ? "rename" : action,
      reserved,
      existing,
    );
    const destRel = joinVaultPath(targetRel, name);

    if (item.isDir) {
      if (action === "overwrite") await this.removeVaultTarget(destRel);
      await this.copyDirectoryIntoVault(item.absPath, destRel);
    } else {
      if (action === "overwrite") await this.removeVaultTarget(destRel);
      await this.copyFileIntoVault(item.absPath, destRel);
    }
    result.succeeded++;
    return true;
  }

  /** S3：库内文件或文件夹复制 / 移动。 */
  private async pasteVaultSource(
    item: ScannedSource,
    targetFolder: TFolder,
    targetRel: string,
    decision: ConflictRow | undefined,
    sameDirCopy: boolean,
    isCut: boolean,
    reserved: Set<string>,
    existing: Set<string>,
    result: PasteResult,
  ): Promise<void> {
    const vaultRel = item.vaultRel;
    if (vaultRel === null) throw new FileClipError("E_TARGET_INVALID");
    const object = this.app.vault.getAbstractFileByPath(vaultRel);
    if (!object) throw new FileClipError("E_SOURCE_GONE");
    const action = decision?.action;
    if (action === "skip") {
      result.skipped++;
      return;
    }
    const name = this.resolveName(
      item.name,
      sameDirCopy ? "rename" : action,
      reserved,
      existing,
    );
    const destRel = joinVaultPath(targetRel, name);

    if (!item.isDir) {
      if (!isCut) {
        if (!(object instanceof TFile)) throw new FileClipError("E_SOURCE_UNREADABLE");
        await this.app.vault.copy(object, destRel);
        result.succeeded++;
        return;
      }
      if (action === "overwrite") await this.removeVaultTarget(destRel);
      if (object instanceof TFile) {
        await this.app.fileManager.renameFile(object, destRel);
      } else {
        await this.app.vault.rename(object, destRel);
      }
      result.succeeded++;
      return;
    }

    if (!isCut) {
      if (action === "overwrite") await this.removeVaultTarget(destRel);
      await this.copyDirectoryIntoVault(item.absPath, destRel);
      result.succeeded++;
      return;
    }

    // D8：文件夹剪切不更新链接，先探测并提示。
    const probe = probeLinks(this.app, object.path);
    if (probe.count > 0) {
      const detail = probe.samples.length ? `\n示例：\n${probe.samples.join("\n")}` : "";
      const ok = await askConfirm(
        this.app,
        "文件夹剪切：链接探测",
        `检测到 ${probe.count} 处链接指向「${object.path}」内的文件。本次移动不会更新链接。${detail}\n\n是否继续？`,
        "继续移动",
        true,
      );
      if (!ok) {
        result.skipped++;
        return;
      }
    }
    if (action === "overwrite") await this.removeVaultTarget(destRel);
    await this.app.vault.rename(object, destRel);
    result.succeeded++;
  }

  /** S2 的收尾：资源管理器粘贴完成后，由用户确认再删除源对象。 */
  async confirmPendingMove(): Promise<void> {
    if (!this.pending) {
      new Notice(ERROR_MESSAGES.E_EXTERNAL_MOVE_PENDING);
      return;
    }
    try {
      const payload = await this.clipboard.read(this.getSettings());
      const fingerprint = this.clipboard.fingerprint(
        payload.paths,
        payload.isCut ? EFFECT_MOVE : EFFECT_COPY,
      );
      if (fingerprint !== this.pending.fingerprint || !payload.isCut) {
        new Notice("系统剪贴板内容已变化，无法确认之前的剪切批次。请重新剪切后再试。");
        return;
      }
      const ok = await askConfirm(
        this.app,
        "确认移动已完成",
        `确认资源管理器已成功粘贴这 ${this.pending.paths.length} 个对象？确认后源文件将移入回收站。`,
        "确认并移除源",
        true,
      );
      if (!ok) return;

      const problems: string[] = [];
      let removed = 0;
      for (const abs of this.pending.paths) {
        const rel = toVaultRel(abs, this.base);
        if (rel === null) {
          try {
            await this.deletion.recycleExternal(abs);
            removed++;
          } catch {
            problems.push(path.basename(abs));
          }
          continue;
        }
        const object = this.app.vault.getAbstractFileByPath(rel);
        if (!object) continue; // 已被资源管理器移动，无需删除
        try {
          await this.deletion.recycleVault(this.app, object);
          removed++;
        } catch {
          problems.push(path.basename(abs));
        }
      }
      this.pending = null;
      new Notice(`已将 ${removed} 个源对象移入回收站。${problems.length ? `失败 ${problems.length} 个：${problems.join("、")}` : ""}`);
      await this.logger.append({
        scene: "S2",
        operation: "confirm-move",
        sources: problems,
        target: "回收站",
        decisions: "-",
        result: `移除 ${removed} 个，失败 ${problems.length} 个`,
      });
    } catch (error) {
      this.notifyError(error);
    }
  }

  async clearClipboard(): Promise<void> {
    try {
      await this.clipboard.clear();
      new Notice("已清空系统剪贴板。");
    } catch (error) {
      this.notifyError(error);
    }
  }

  async viewLog(): Promise<void> {
    if (!this.getSettings().enableLog) {
      new Notice("操作日志未启用，可在插件设置中开启。");
      return;
    }
    openLogModal(this.app, await this.logger.readLines());
  }
}
