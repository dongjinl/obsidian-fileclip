import type { TAbstractFile, TFile, TFolder } from "obsidian";

/** 设计文档第 7 节定义的错误码。 */
export type ErrorCode =
  | "E_NO_FILES_IN_CLIPBOARD"
  | "E_CLIPBOARD_LOCKED"
  | "E_CLIPBOARD_WRITE_FAILED"
  | "E_DROP_EFFECT_UNKNOWN"
  | "E_SOURCE_GONE"
  | "E_SOURCE_UNREADABLE"
  | "E_TARGET_INVALID"
  | "E_CYCLE_TARGET"
  | "E_NAME_CONFLICT"
  | "E_INVALID_NAME"
  | "E_PATH_TOO_LONG"
  | "E_WRITE_FAILED"
  | "E_DELETE_SOURCE_FAILED"
  | "E_EXTERNAL_MOVE_PENDING";

export const ERROR_MESSAGES: Record<ErrorCode, string> = {
  E_NO_FILES_IN_CLIPBOARD: "系统剪贴板中没有文件或文件夹。请先在资源管理器或笔记库中复制/剪切。",
  E_CLIPBOARD_LOCKED: "无法读取系统剪贴板，可能被其他程序占用。请稍后重试。",
  E_CLIPBOARD_WRITE_FAILED: "无法把文件对象写入系统剪贴板，可能被其他程序占用或写入校验失败。请稍后重试。",
  E_DROP_EFFECT_UNKNOWN: "无法确定剪贴板是复制还是剪切，已按复制执行。如需移动请手动删除源对象。",
  E_SOURCE_GONE: "剪贴板中的某个文件或文件夹已不存在。请重新复制/剪切。",
  E_SOURCE_UNREADABLE: "源文件无法读取或已被跳过（符号链接）。请检查文件权限。",
  E_TARGET_INVALID: "粘贴目标无效，不是当前库内的文件夹。请选择库内文件夹。",
  E_CYCLE_TARGET: "不能把文件夹粘贴到它自己或它的子目录中。",
  E_NAME_CONFLICT: "存在同名文件且无法生成新名称。请手动重命名。",
  E_INVALID_NAME: "名称包含 Windows 不允许的字符或保留名称。请重命名源文件。",
  E_PATH_TOO_LONG: "路径过长，无法完成操作。请缩短路径层级。",
  E_WRITE_FAILED: "写入失败，可能被同步软件或权限策略阻止。请暂停同步 / 检查权限后重试。",
  E_DELETE_SOURCE_FAILED: "文件已导入，但源对象移入回收站失败。请手动删除源对象。",
  E_EXTERNAL_MOVE_PENDING: "源文件尚未删除，请在资源管理器粘贴成功后执行「确认移动已完成」。",
};

export class FileClipError extends Error {
  constructor(
    public readonly code: ErrorCode,
    detail?: string,
  ) {
    super(detail ? `${ERROR_MESSAGES[code]}（${detail}）` : ERROR_MESSAGES[code]);
    this.name = "FileClipError";
  }
}

/** Preferred DropEffect：1=复制，2=移动，4=链接，5=复制+链接（资源管理器常见复制值）。 */
export const EFFECT_COPY = 5;
export const EFFECT_MOVE = 2;

export function isCutEffect(effect: number): boolean {
  return (effect & EFFECT_MOVE) !== 0;
}

export function isKnownEffect(effect: number): boolean {
  return effect === 1 || effect === 2 || effect === 4 || effect === 5;
}

export interface ClipboardPayload {
  paths: string[];
  effect: number;
  isCut: boolean;
  unknownEffect: boolean;
  channel: "electron" | "powershell";
}

export interface FileClipSettings {
  /** 单文件冲突默认策略。 */
  singleConflict: "rename" | "skip" | "overwrite";
  /** 文件夹冲突默认策略：整包覆盖 / 整包跳过 / 每次询问。 */
  folderConflict: "ask" | "overwrite" | "skip";
  sizeThresholdMB: number;
  countThreshold: number;
  useElectronClipboard: boolean;
  followSymlinks: boolean;
  enableLog: boolean;
}

export const DEFAULT_SETTINGS: FileClipSettings = {
  singleConflict: "rename",
  folderConflict: "ask",
  sizeThresholdMB: 100,
  countThreshold: 200,
  useElectronClipboard: false,
  followSymlinks: false,
  enableLog: false,
};

export type ConflictAction = "rename" | "skip" | "overwrite";
export type FolderConflictAction = "overwrite" | "skip";

export interface FileConflictRow {
  kind: "file";
  key: string;
  sourceAbs: string;
  displayName: string;
  targetRel: string;
  action: ConflictAction;
}

export interface FolderConflictRow {
  kind: "folder";
  key: string;
  sourceAbs: string;
  displayName: string;
  targetRel: string;
  action: FolderConflictAction;
}

export type ConflictRow = FileConflictRow | FolderConflictRow;

export interface ScannedSource {
  absPath: string;
  name: string;
  isDir: boolean;
  symlink: boolean;
  /** 目录递归统计：文件数与总字节数；单文件即自身大小。 */
  fileCount: number;
  bytes: number;
  /** 库内对象的库相对路径；库外对象为 null。 */
  vaultRel: string | null;
  /** 符号链接等被过滤对象的原因。 */
  skipReason?: ErrorCode;
}

export interface PasteResult {
  succeeded: number;
  skipped: number;
  failed: number;
  problems: string[];
}

export interface PendingCut {
  fingerprint: string;
  paths: string[];
  createdAt: number;
}

export interface LogEntry {
  time?: string;
  scene: "S1" | "S2" | "S3";
  operation: "copy" | "cut" | "paste" | "confirm-move";
  sources: string[];
  target: string;
  decisions: string;
  result: string;
  error?: string;
}

export type VaultFile = TFile;
export type VaultFolder = TFolder;
export type VaultObject = TAbstractFile;

/** 待确认剪切命令使用的右键对象缓存（命令面板无法直接读取文件树选区）。 */
export interface MenuTargetCache {
  file: TAbstractFile;
  at: number;
}

export interface RecursiveFile {
  absPath: string;
  relPath: string;
  bytes: number;
}
