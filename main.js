"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/main.ts
var main_exports = {};
__export(main_exports, {
  default: () => FileClipPlugin
});
module.exports = __toCommonJS(main_exports);
var import_obsidian5 = require("obsidian");

// src/clipboard.ts
var import_node_child_process = require("node:child_process");
var import_node_crypto = require("node:crypto");
var import_promises = __toESM(require("node:fs/promises"));
var import_node_os = __toESM(require("node:os"));
var import_node_path2 = __toESM(require("node:path"));
var import_node_url = require("node:url");
var import_node_util = require("node:util");

// src/paths.ts
var import_node_path = __toESM(require("node:path"));
var import_obsidian = require("obsidian");
function toAbs(p) {
  const resolved = import_node_path.default.resolve(p);
  const parsed = import_node_path.default.parse(resolved);
  if (parsed.root === resolved) return resolved;
  return resolved.replace(/[\\/]+$/, "");
}
function canonical(p) {
  return toAbs(p).normalize("NFC").toLowerCase();
}
function samePath(a, b) {
  return canonical(a) === canonical(b);
}
function isInside(parent, child) {
  const p = canonical(parent);
  const c = canonical(child);
  if (p === c) return true;
  return c.startsWith(p.endsWith(import_node_path.default.sep) ? p : p + import_node_path.default.sep);
}
function toVaultRel(abs, vaultBase) {
  const base = canonical(vaultBase);
  const target = canonical(abs);
  if (target === base) return "";
  if (!target.startsWith(base + import_node_path.default.sep)) return null;
  const rel = import_node_path.default.relative(vaultBase, toAbs(abs));
  if (rel.startsWith("..") || import_node_path.default.isAbsolute(rel)) return null;
  return (0, import_obsidian.normalizePath)(rel.split(import_node_path.default.sep).join("/"));
}
function absFromVault(vaultBase, rel) {
  return toAbs(import_node_path.default.join(vaultBase, rel.split("/").join(import_node_path.default.sep)));
}
function validateWindowsName(name) {
  if (!name || name === "." || name === "..") return "E_INVALID_NAME";
  if (/[<>:"/\\|?*]/.test(name)) return "E_INVALID_NAME";
  for (const char of name) {
    if (char.charCodeAt(0) < 32) return "E_INVALID_NAME";
  }
  if (/[. ]$/.test(name)) return "E_INVALID_NAME";
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i.test(name)) return "E_INVALID_NAME";
  return null;
}
function isPathTooLong(absPath) {
  return absPath.length > 260;
}
function splitName(name) {
  const ext = import_node_path.default.extname(name);
  return ext ? { base: name.slice(0, -ext.length), ext } : { base: name, ext };
}
function uniqueName(desired, occupied) {
  const key = (value) => value.normalize("NFC").toLowerCase();
  if (!occupied.has(key(desired))) {
    occupied.add(key(desired));
    return desired;
  }
  const { base, ext } = splitName(desired);
  for (let i = 1; i <= 9999; i++) {
    const candidate = `${base} (${i})${ext}`;
    if (!occupied.has(key(candidate))) {
      occupied.add(key(candidate));
      return candidate;
    }
  }
  return null;
}
function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const idx = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const value = bytes / Math.pow(1024, idx);
  return `${value.toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
}
function joinVaultPath(folderRel, name) {
  const prefix = folderRel && folderRel !== "/" ? folderRel.replace(/^\/+|\/+$/g, "") : "";
  return (0, import_obsidian.normalizePath)(prefix ? `${prefix}/${name}` : name);
}

// src/types.ts
var ERROR_MESSAGES = {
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
  E_EXTERNAL_MOVE_PENDING: "源文件尚未删除，请在资源管理器粘贴成功后执行「确认移动已完成」。"
};
var FileClipError = class extends Error {
  constructor(code, detail) {
    super(detail ? `${ERROR_MESSAGES[code]}（${detail}）` : ERROR_MESSAGES[code]);
    this.code = code;
    this.name = "FileClipError";
  }
  code;
};
var EFFECT_COPY = 5;
var EFFECT_MOVE = 2;
function isCutEffect(effect) {
  return (effect & EFFECT_MOVE) !== 0;
}
function isKnownEffect(effect) {
  return effect === 1 || effect === 2 || effect === 4 || effect === 5;
}
var DEFAULT_SETTINGS = {
  singleConflict: "rename",
  folderConflict: "ask",
  sizeThresholdMB: 100,
  countThreshold: 200,
  useElectronClipboard: false,
  followSymlinks: false,
  enableLog: false
};

// src/clipboard.ts
var execFileAsync = (0, import_node_util.promisify)(import_node_child_process.execFile);
var READ_SCRIPT = `
param([string]$OutFile)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
$effect = 0
try {
  $dataObj = [System.Windows.Forms.Clipboard]::GetDataObject()
  if ($null -ne $dataObj -and $dataObj.GetDataPresent('Preferred DropEffect')) {
    $value = $dataObj.GetData('Preferred DropEffect')
    if ($value -is [System.IO.MemoryStream]) {
      $value.Position = 0
      $reader = New-Object System.IO.BinaryReader($value)
      $effect = $reader.ReadInt32()
      $reader.Dispose()
    } elseif ($value -is [byte[]] -and $value.Length -ge 4) {
      $effect = [System.BitConverter]::ToInt32($value, 0)
    }
  }
} catch { $effect = 0 }
$collection = [System.Windows.Forms.Clipboard]::GetFileDropList()
$lines = New-Object System.Collections.Generic.List[string]
$lines.Add("EFFECT=$effect")
foreach ($item in $collection) { $lines.Add([string]$item) }
[System.IO.File]::WriteAllLines($OutFile, $lines, (New-Object System.Text.UTF8Encoding($false)))
`;
var WRITE_SCRIPT = `
param([string]$PathsFile, [int]$Effect, [string]$VerifyFile)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
$lines = [System.IO.File]::ReadAllLines($PathsFile, [System.Text.Encoding]::UTF8)
$collection = New-Object System.Collections.Specialized.StringCollection
foreach ($line in $lines) {
  if (-not [string]::IsNullOrWhiteSpace($line)) { [void]$collection.Add($line) }
}
if ($collection.Count -eq 0) { throw 'NoPaths' }

$dataObject = New-Object System.Windows.Forms.DataObject
$dataObject.SetFileDropList($collection)
$stream = New-Object System.IO.MemoryStream
$writer = New-Object System.IO.BinaryWriter($stream)
$writer.Write([int]$Effect)
$writer.Flush()
$dataObject.SetData('Preferred DropEffect', $stream)
[System.Windows.Forms.Clipboard]::SetDataObject($dataObject, $true)

$checkPaths = @()
$checkError = ''
try {
  $drop = [System.Windows.Forms.Clipboard]::GetFileDropList()
  foreach ($p in $drop) { $checkPaths += [string]$p }
} catch { $checkError = $_.Exception.Message }
$checkEffect = 0
try {
  $verify = [System.Windows.Forms.Clipboard]::GetDataObject()
  if ($null -ne $verify -and $verify.GetDataPresent('Preferred DropEffect')) {
    $value = $verify.GetData('Preferred DropEffect')
    if ($value -is [System.IO.MemoryStream]) {
      $value.Position = 0
      $reader = New-Object System.IO.BinaryReader($value)
      $checkEffect = $reader.ReadInt32()
      $reader.Dispose()
    } elseif ($value -is [byte[]] -and $value.Length -ge 4) {
      $checkEffect = [System.BitConverter]::ToInt32($value, 0)
    }
  }
} catch { $checkError = $checkError + '|' + $_.Exception.Message }
$out = New-Object System.Collections.Generic.List[string]
$out.Add("COUNT=$($checkPaths.Count)")
$out.Add("EFFECT=$checkEffect")
$out.Add("ERROR=$checkError")
foreach ($p in $checkPaths) { $out.Add($p) }
[System.IO.File]::WriteAllLines($VerifyFile, $out, (New-Object System.Text.UTF8Encoding($false)))
$writer.Dispose()
`;
var CLEAR_SCRIPT = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
[System.Windows.Forms.Clipboard]::Clear()
`;
function isClipboardLockError(error) {
  const text = String(error?.message ?? error ?? "");
  return /0x800401D0|CLIPBRD_E_CANT_OPEN|Clipboard|剪贴板|OpenClipboard/i.test(text);
}
var ClipboardGateway = class {
  async runScript(script, args) {
    const id = (0, import_node_crypto.randomUUID)();
    const scriptPath = import_node_path2.default.join(import_node_os.default.tmpdir(), `fileclip-${id}.ps1`);
    try {
      await import_promises.default.writeFile(scriptPath, script, "utf8");
      const { stdout } = await execFileAsync(
        "powershell.exe",
        [
          "-NoProfile",
          "-NonInteractive",
          "-STA",
          "-ExecutionPolicy",
          "Bypass",
          "-File",
          scriptPath,
          ...args
        ],
        { windowsHide: true, timeout: 2e4, maxBuffer: 16 * 1024 * 1024 }
      );
      return stdout;
    } catch (error) {
      const failed = error;
      const detail = [failed?.message, failed?.stderr].filter(Boolean).join(" | ");
      if (isClipboardLockError(detail)) {
        throw new FileClipError("E_CLIPBOARD_LOCKED", detail.slice(0, 600));
      }
      throw new Error(detail || String(error));
    } finally {
      await import_promises.default.rm(scriptPath, { force: true }).catch(() => void 0);
    }
  }
  async readPowerShell() {
    const outFile = import_node_path2.default.join(import_node_os.default.tmpdir(), `fileclip-read-${(0, import_node_crypto.randomUUID)()}.txt`);
    try {
      await this.runScript(READ_SCRIPT, [outFile]);
      const text = await import_promises.default.readFile(outFile, "utf8");
      const lines = text.split(/\r?\n/);
      const effectLine = lines.shift() ?? "EFFECT=0";
      const effect = Number(effectLine.replace(/^EFFECT=/i, "").trim()) || 0;
      const paths = lines.map((line) => line.trim()).filter(Boolean).map(toAbs);
      return {
        paths,
        effect,
        isCut: isCutEffect(effect),
        unknownEffect: !isKnownEffect(effect),
        channel: "powershell"
      };
    } catch (error) {
      if (error instanceof FileClipError) throw error;
      throw new FileClipError("E_CLIPBOARD_LOCKED");
    } finally {
      await import_promises.default.rm(outFile, { force: true }).catch(() => void 0);
    }
  }
  async writePowerShell(paths, effect) {
    const id = (0, import_node_crypto.randomUUID)();
    const listFile = import_node_path2.default.join(import_node_os.default.tmpdir(), `fileclip-paths-${id}.txt`);
    const verifyFile = import_node_path2.default.join(import_node_os.default.tmpdir(), `fileclip-verify-${id}.txt`);
    try {
      await import_promises.default.writeFile(listFile, paths.join("\r\n"), "utf8");
      await this.runScript(WRITE_SCRIPT, [listFile, String(effect), verifyFile]);
      const lines = (await import_promises.default.readFile(verifyFile, "utf8")).split(/\r?\n/);
      const count = Number((lines.shift() ?? "").replace(/^COUNT=/i, "")) || 0;
      const readEffect = Number((lines.shift() ?? "").replace(/^EFFECT=/i, "")) || 0;
      const verifyError = (lines.shift() ?? "").replace(/^ERROR=/i, "").trim();
      if (verifyError || count !== paths.length || readEffect !== effect) {
        throw new FileClipError(
          "E_CLIPBOARD_WRITE_FAILED",
          `回读得到 ${count} 个文件对象、标记 ${readEffect}${verifyError ? `，读取错误：${verifyError}` : ""}`
        );
      }
    } catch (error) {
      if (error instanceof FileClipError && error.code === "E_CLIPBOARD_WRITE_FAILED") throw error;
      throw new FileClipError(
        "E_CLIPBOARD_WRITE_FAILED",
        error?.message?.slice(0, 600)
      );
    } finally {
      await import_promises.default.rm(listFile, { force: true }).catch(() => void 0);
      await import_promises.default.rm(verifyFile, { force: true }).catch(() => void 0);
    }
  }
  async readElectron() {
    try {
      const { clipboard } = await import("electron");
      const formats = clipboard.availableFormats();
      let paths = [];
      if (formats.some((format) => /FileNameW/i.test(format))) {
        const buffer = clipboard.readBuffer("FileNameW");
        if (buffer && buffer.length > 0) {
          paths = buffer.toString("utf16le").split("\0").map((item) => item.trim()).filter(Boolean).map(toAbs);
        }
      }
      if (paths.length === 0 && formats.some((format) => /uri-list/i.test(format))) {
        paths = clipboard.readText("text/uri-list").split(/\r?\n/).map((line) => line.trim()).filter((line) => line && !line.startsWith("#") && /^file:\/\//i.test(line)).map((line) => {
          try {
            return toAbs((0, import_node_url.fileURLToPath)(line));
          } catch {
            return "";
          }
        }).filter(Boolean);
      }
      if (paths.length === 0) return null;
      let effect;
      try {
        const buffer = clipboard.readBuffer("Preferred DropEffect");
        if (buffer && buffer.length >= 4) effect = buffer.readInt32LE(0);
      } catch {
        effect = void 0;
      }
      if (effect === void 0) return null;
      return {
        paths,
        effect,
        isCut: isCutEffect(effect),
        unknownEffect: !isKnownEffect(effect),
        channel: "electron"
      };
    } catch {
      return null;
    }
  }
  async writeElectron(paths, effect) {
    const { clipboard } = await import("electron");
    const chunks = [];
    for (const item of paths) {
      chunks.push(Buffer.from(item, "ucs2"), Buffer.from([0, 0]));
    }
    clipboard.writeBuffer("FileNameW", Buffer.concat(chunks));
    const effectBuffer = Buffer.alloc(4);
    effectBuffer.writeInt32LE(effect, 0);
    clipboard.writeBuffer("Preferred DropEffect", effectBuffer);
  }
  async read(settings) {
    if (settings.useElectronClipboard) {
      const fast = await this.readElectron();
      if (fast && fast.paths.length > 0) return fast;
    }
    return this.readPowerShell();
  }
  async write(paths, isCut, settings) {
    const effect = isCut ? EFFECT_MOVE : EFFECT_COPY;
    if (settings.useElectronClipboard) {
      try {
        await this.writeElectron(paths, effect);
        const verify = await this.readPowerShell();
        if (verify.paths.length === paths.length && verify.paths.every((item, index) => samePath(item, paths[index]))) {
          return;
        }
      } catch {
      }
    }
    await this.writePowerShell(paths, effect);
  }
  async clear() {
    await this.runScript(CLEAR_SCRIPT, []);
  }
  /** 易失指纹：仅用于校验「确认移动已完成」时剪贴板是否仍是本插件写出的批次。 */
  fingerprint(paths, effect) {
    return [...paths].map(canonical).sort().join("|") + `#${effect}`;
  }
};

// src/deletion.ts
var import_node_child_process2 = require("node:child_process");
var import_node_crypto2 = require("node:crypto");
var import_promises2 = __toESM(require("node:fs/promises"));
var import_node_os2 = __toESM(require("node:os"));
var import_node_path3 = __toESM(require("node:path"));
var import_node_util2 = require("node:util");
var execFileAsync2 = (0, import_node_util2.promisify)(import_node_child_process2.execFile);
var RECYCLE_SCRIPT = `
param([string]$Target)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName Microsoft.VisualBasic
if ([System.IO.Directory]::Exists($Target)) {
  [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteDirectory(
    $Target,
    [Microsoft.VisualBasic.FileIO.UIOption]::OnlyErrorDialogs,
    [Microsoft.VisualBasic.FileIO.RecycleOption]::SendToRecycleBin)
} elseif ([System.IO.File]::Exists($Target)) {
  [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteFile(
    $Target,
    [Microsoft.VisualBasic.FileIO.UIOption]::OnlyErrorDialogs,
    [Microsoft.VisualBasic.FileIO.RecycleOption]::SendToRecycleBin)
} else {
  throw 'TargetNotFound'
}
`;
var DeletionService = class {
  async recycleExternal(absPath) {
    const scriptPath = import_node_path3.default.join(import_node_os2.default.tmpdir(), `fileclip-recycle-${(0, import_node_crypto2.randomUUID)()}.ps1`);
    try {
      await import_promises2.default.writeFile(scriptPath, RECYCLE_SCRIPT, "utf8");
      await execFileAsync2(
        "powershell.exe",
        [
          "-NoProfile",
          "-NonInteractive",
          "-STA",
          "-ExecutionPolicy",
          "Bypass",
          "-File",
          scriptPath,
          absPath
        ],
        { windowsHide: true, timeout: 3e4, maxBuffer: 1024 * 1024 }
      );
    } catch (error) {
      throw new FileClipError(
        "E_DELETE_SOURCE_FAILED",
        error?.message?.slice(0, 120)
      );
    } finally {
      await import_promises2.default.rm(scriptPath, { force: true }).catch(() => void 0);
    }
  }
  async recycleVault(app, object) {
    await app.fileManager.trashFile(object);
  }
};

// src/logger.ts
var import_promises3 = __toESM(require("node:fs/promises"));
var import_node_path4 = __toESM(require("node:path"));
var MAX_LINES = 500;
var OperationLogger = class {
  constructor(app, plugin, getSettings) {
    this.app = app;
    this.plugin = plugin;
    this.getSettings = getSettings;
  }
  app;
  plugin;
  getSettings;
  get filePath() {
    const base = this.app.vault.adapter.getBasePath();
    return import_node_path4.default.join(
      base,
      this.app.vault.configDir,
      "plugins",
      this.plugin.manifest.id,
      "operation-log.jsonl"
    );
  }
  async append(entry) {
    if (!this.getSettings().enableLog) return;
    try {
      const file = this.filePath;
      await import_promises3.default.mkdir(import_node_path4.default.dirname(file), { recursive: true });
      const previous = await import_promises3.default.readFile(file, "utf8").catch(() => "");
      const lines = previous.split(/\r?\n/).filter(Boolean);
      lines.push(JSON.stringify({ ...entry, time: entry.time ?? (/* @__PURE__ */ new Date()).toISOString() }));
      await import_promises3.default.writeFile(file, lines.slice(-MAX_LINES).join("\n") + "\n", "utf8");
    } catch (error) {
      console.error("[fileclip] 写入操作日志失败", error);
    }
  }
  async readLines() {
    try {
      const text = await import_promises3.default.readFile(this.filePath, "utf8");
      return text.split(/\r?\n/).filter(Boolean).slice(-100);
    } catch {
      return [];
    }
  }
  async clear() {
    await import_promises3.default.rm(this.filePath, { force: true }).catch(() => void 0);
  }
};

// src/operations.ts
var import_promises5 = __toESM(require("node:fs/promises"));
var import_node_path6 = __toESM(require("node:path"));
var import_obsidian3 = require("obsidian");

// src/link-detector.ts
function normalize(value) {
  return value.normalize("NFC").toLowerCase().replace(/^\/+|\/+$/g, "");
}
function probeLinks(app, folderRel) {
  const prefix = normalize(folderRel);
  if (!prefix) return { count: 0, samples: [] };
  const samples = [];
  let count = 0;
  const maps = [app.metadataCache.resolvedLinks, app.metadataCache.unresolvedLinks];
  for (const map of maps) {
    for (const [source, targets] of Object.entries(map ?? {})) {
      for (const [target, occurrences] of Object.entries(targets ?? {})) {
        const normalizedTarget = normalize(target);
        if (normalizedTarget !== prefix && !normalizedTarget.startsWith(prefix + "/")) continue;
        const occurrencesNumber = typeof occurrences === "number" ? occurrences : 1;
        count += occurrencesNumber;
        if (samples.length < 10) samples.push(`${source} → ${target}`);
      }
    }
  }
  return { count, samples };
}

// src/modals.ts
var import_obsidian2 = require("obsidian");
function askConfirm(app, title, message, cta = "确认", danger = false) {
  return new Promise((resolve) => {
    let answered = false;
    const finish = (value) => {
      if (answered) return;
      answered = true;
      resolve(value);
    };
    const modal = new import_obsidian2.Modal(app);
    modal.titleEl.setText(title);
    modal.onOpen = () => {
      const body = modal.contentEl.createDiv({ cls: "fileclip-modal-body" });
      body.createDiv({ text: message });
      const actions = modal.contentEl.createDiv({ cls: "fileclip-modal-actions" });
      new import_obsidian2.ButtonComponent(actions).setButtonText("取消").onClick(() => {
        finish(false);
        modal.close();
      });
      const confirm = new import_obsidian2.ButtonComponent(actions).setButtonText(cta).onClick(() => {
        finish(true);
        modal.close();
      });
      if (danger) confirm.setDestructive();
      else confirm.setCta();
    };
    modal.onClose = () => {
      finish(false);
      modal.contentEl.empty();
    };
    modal.open();
  });
}
var FILE_ACTIONS = [
  ["rename", "改名"],
  ["skip", "跳过"],
  ["overwrite", "覆盖"]
];
var FOLDER_ACTIONS = [
  ["overwrite", "覆盖整个文件夹"],
  ["skip", "跳过整个文件夹"]
];
function previewConflicts(app, rows) {
  return new Promise((resolve) => {
    let answered = false;
    const finish = (value) => {
      if (answered) return;
      answered = true;
      resolve(value);
    };
    const modal = new import_obsidian2.Modal(app);
    modal.titleEl.setText(`粘贴冲突预览（${rows.length} 项）`);
    modal.modalEl.addClass("fileclip-wide-modal");
    modal.onOpen = () => {
      const hint = modal.contentEl.createDiv({ cls: "fileclip-modal-body" });
      hint.createDiv({
        text: "单文件可逐项选择改名 / 跳过 / 覆盖；文件夹按整包决策，不做逐文件选择。覆盖前会把同名目标移入回收站。"
      });
      const list = modal.contentEl.createDiv({ cls: "fileclip-conflict-list" });
      const dropdowns = [];
      for (const row of rows) {
        const line = list.createDiv({ cls: "fileclip-conflict-row" });
        const info = line.createDiv({ cls: "fileclip-conflict-info" });
        const kind = row.kind === "folder" ? "文件夹" : "文件";
        info.createEl("strong", { text: `${kind}：${row.displayName}` });
        info.createEl("span", { text: ` → ${row.targetRel || "/"}` });
        const dropdown = new import_obsidian2.DropdownComponent(line);
        const options = row.kind === "folder" ? FOLDER_ACTIONS : FILE_ACTIONS;
        for (const [value, label] of options) dropdown.addOption(value, label);
        dropdown.setValue(row.action);
        dropdowns.push(dropdown);
      }
      const actions = modal.contentEl.createDiv({ cls: "fileclip-modal-actions" });
      new import_obsidian2.ButtonComponent(actions).setButtonText("取消").onClick(() => {
        finish(null);
        modal.close();
      });
      new import_obsidian2.ButtonComponent(actions).setButtonText("全部改名").onClick(() => {
        dropdowns.forEach((dropdown, index) => {
          if (rows[index].kind === "file") dropdown.setValue("rename");
        });
      });
      new import_obsidian2.ButtonComponent(actions).setButtonText("全部跳过").onClick(() => {
        dropdowns.forEach((dropdown) => dropdown.setValue("skip"));
      });
      new import_obsidian2.ButtonComponent(actions).setCta().setButtonText("应用并执行").onClick(() => {
        const decided = rows.map((row, index) => ({
          ...row,
          action: dropdowns[index].getValue()
        }));
        finish(decided);
        modal.close();
      });
    };
    modal.onClose = () => {
      finish(null);
      modal.contentEl.empty();
    };
    modal.open();
  });
}
function openProgressModal(app, title, totalFiles, totalBytes) {
  const modal = new import_obsidian2.Modal(app);
  modal.titleEl.setText(title);
  let open = true;
  let countEl;
  let barEl;
  modal.onOpen = () => {
    const body = modal.contentEl.createDiv({ cls: "fileclip-modal-body" });
    countEl = body.createDiv({ text: `准备复制 0 / ${totalFiles} 个文件（0 B / ${formatBytes(totalBytes)}）` });
    const bar = body.createDiv({ cls: "fileclip-progress" });
    barEl = bar.createDiv({ cls: "fileclip-progress-bar" });
    new import_obsidian2.ButtonComponent(modal.contentEl).setButtonText("后台执行").onClick(() => modal.close());
  };
  modal.onClose = () => {
    open = false;
    modal.contentEl.empty();
  };
  modal.open();
  return {
    update(done, bytes, current) {
      if (!open || !countEl || !barEl) return;
      countEl.setText(
        `已复制 ${done} / ${totalFiles} 个文件（${formatBytes(bytes)} / ${formatBytes(totalBytes)}）
当前：${current}`
      );
      const percent = totalBytes > 0 ? Math.min(100, bytes / totalBytes * 100) : 0;
      barEl.setCssStyles({ width: `${percent.toFixed(1)}%` });
    },
    finish() {
      if (open) modal.close();
    },
    isOpen: () => open
  };
}
function openLogModal(app, lines) {
  const modal = new import_obsidian2.Modal(app);
  modal.titleEl.setText("FileClip 操作日志（最近 500 条）");
  modal.modalEl.addClass("fileclip-wide-modal");
  modal.onOpen = () => {
    const body = modal.contentEl.createDiv({ cls: "fileclip-modal-body" });
    if (lines.length === 0) {
      body.createDiv({ text: "暂无日志记录。" });
      return;
    }
    body.createEl("pre", { cls: "fileclip-log" }).setText(lines.join("\n"));
  };
  modal.onClose = () => modal.contentEl.empty();
  modal.open();
}

// src/scanner.ts
var import_promises4 = __toESM(require("node:fs/promises"));
var import_node_path5 = __toESM(require("node:path"));
async function walkFiles(root, followSymlinks) {
  const result = [];
  const visited = /* @__PURE__ */ new Set();
  async function visit(dir) {
    const key = canonical(dir);
    if (visited.has(key)) return;
    visited.add(key);
    const entries = await import_promises4.default.readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      const full = import_node_path5.default.join(dir, entry.name);
      if (entry.isSymbolicLink()) {
        if (!followSymlinks) continue;
        const stat = await import_promises4.default.stat(full).catch(() => null);
        if (!stat) continue;
        if (stat.isDirectory()) {
          await visit(full);
        } else {
          result.push({
            absPath: toAbs(full),
            relPath: import_node_path5.default.relative(root, full).split(import_node_path5.default.sep).join("/"),
            bytes: stat.size
          });
        }
        continue;
      }
      if (entry.isDirectory()) {
        await visit(full);
      } else if (entry.isFile()) {
        const stat = await import_promises4.default.stat(full);
        result.push({
          absPath: toAbs(full),
          relPath: import_node_path5.default.relative(root, full).split(import_node_path5.default.sep).join("/"),
          bytes: stat.size
        });
      }
    }
  }
  await visit(root);
  return result;
}
async function scanSource(rawAbs, followSymlinks, vaultBase) {
  const absPath = toAbs(rawAbs);
  const base = {
    absPath,
    name: import_node_path5.default.basename(absPath),
    isDir: false,
    symlink: false,
    fileCount: 0,
    bytes: 0,
    vaultRel: toVaultRel(absPath, vaultBase)
  };
  let stat;
  try {
    stat = await import_promises4.default.lstat(absPath);
  } catch {
    return { ...base, skipReason: "E_SOURCE_GONE" };
  }
  if (stat.isSymbolicLink()) {
    if (!followSymlinks) {
      return { ...base, symlink: true, skipReason: "E_SOURCE_UNREADABLE" };
    }
    const target = await import_promises4.default.stat(absPath).catch(() => null);
    if (!target) return { ...base, symlink: true, skipReason: "E_SOURCE_GONE" };
    if (target.isDirectory()) {
      const files = await walkFiles(absPath, true).catch(() => []);
      return {
        ...base,
        isDir: true,
        symlink: true,
        fileCount: files.length,
        bytes: files.reduce((sum, item) => sum + item.bytes, 0)
      };
    }
    return { ...base, symlink: true, bytes: target.size, fileCount: 1 };
  }
  if (stat.isDirectory()) {
    const files = await walkFiles(absPath, followSymlinks).catch(() => []);
    return {
      ...base,
      isDir: true,
      fileCount: files.length,
      bytes: files.reduce((sum, item) => sum + item.bytes, 0)
    };
  }
  if (stat.isFile()) {
    return { ...base, fileCount: 1, bytes: stat.size };
  }
  return { ...base, skipReason: "E_SOURCE_UNREADABLE" };
}
async function listFilesRecursive(dirAbs, followSymlinks) {
  return walkFiles(toAbs(dirAbs), followSymlinks);
}

// src/operations.ts
var FileOperations = class {
  constructor(app, clipboard, deletion, logger, getSettings) {
    this.app = app;
    this.clipboard = clipboard;
    this.deletion = deletion;
    this.logger = logger;
    this.getSettings = getSettings;
  }
  app;
  clipboard;
  deletion;
  logger;
  getSettings;
  pending = null;
  busy = false;
  progress = null;
  progressDone = 0;
  progressBytes = 0;
  get base() {
    return this.app.vault.adapter.getBasePath();
  }
  get hasPendingCut() {
    return this.pending !== null;
  }
  notifyError(error) {
    if (error instanceof FileClipError) {
      new import_obsidian3.Notice(ERROR_MESSAGES[error.code]);
    } else {
      const message = error?.message ?? String(error);
      new import_obsidian3.Notice(`FileClip 操作失败：${message}`);
    }
    console.error("[fileclip]", error);
  }
  /** S2 / S3 的写剪贴板阶段。剪切时先做文件夹链接探测，取消则不写剪贴板。 */
  async writeSelection(objects, isCut) {
    if (this.busy) {
      new import_obsidian3.Notice("已有文件操作正在执行，请稍后重试。");
      return;
    }
    if (objects.length === 0) {
      new import_obsidian3.Notice("请先选中文件或文件夹。");
      return;
    }
    this.busy = true;
    try {
      if (isCut) {
        for (const object of objects) {
          if (!(object instanceof import_obsidian3.TFolder)) continue;
          const probe = probeLinks(this.app, object.path);
          if (probe.count === 0) continue;
          const detail = probe.samples.length ? `
示例：
${probe.samples.join("\n")}` : "";
          const ok = await askConfirm(
            this.app,
            "文件夹剪切：链接探测",
            `检测到 ${probe.count} 处链接指向「${object.path}」内的文件。本次移动不会更新链接。${detail}

是否继续？`,
            "继续剪切",
            true
          );
          if (!ok) return;
        }
      }
      const paths = objects.map(
        (object) => absFromVault(this.base, object.path === "/" ? "" : object.path)
      );
      await this.clipboard.write(paths, isCut, this.getSettings());
      const effect = isCut ? EFFECT_MOVE : EFFECT_COPY;
      if (isCut) {
        this.pending = {
          fingerprint: this.clipboard.fingerprint(paths, effect),
          paths,
          createdAt: Date.now()
        };
      }
      const verb = isCut ? "剪切" : "复制";
      new import_obsidian3.Notice(
        `已将 ${objects.length} 个对象${verb}到系统剪贴板。${isCut ? "源文件未删除，请在粘贴完成后确认移动。" : ""}`
      );
      await this.logger.append({
        scene: "S2",
        operation: isCut ? "cut" : "copy",
        sources: paths,
        target: "系统剪贴板",
        decisions: "-",
        result: "成功"
      });
    } catch (error) {
      this.notifyError(error);
    } finally {
      this.busy = false;
    }
  }
  /** S1 / S3 的粘贴入口。 */
  async paste(targetFolder) {
    if (this.busy) {
      new import_obsidian3.Notice("已有文件操作正在执行，请稍后重试。");
      return;
    }
    if (!targetFolder || !(targetFolder instanceof import_obsidian3.TFolder)) {
      new import_obsidian3.Notice(ERROR_MESSAGES.E_TARGET_INVALID);
      return;
    }
    this.busy = true;
    const settings = this.getSettings();
    const result = { succeeded: 0, skipped: 0, failed: 0, problems: [] };
    const externalCutSources = [];
    try {
      const payload = await this.clipboard.read(settings);
      if (payload.paths.length === 0) throw new FileClipError("E_NO_FILES_IN_CLIPBOARD");
      if (payload.unknownEffect) new import_obsidian3.Notice(ERROR_MESSAGES.E_DROP_EFFECT_UNKNOWN);
      const isCut = payload.isCut;
      const targetRel = targetFolder.path === "/" ? "" : targetFolder.path;
      const targetAbs = absFromVault(this.base, targetRel);
      const scanned = await Promise.all(
        payload.paths.map((item) => scanSource(item, settings.followSymlinks, this.base))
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
      const actionable = [];
      for (const item of valid) {
        if (item.isDir && isInside(item.absPath, targetAbs)) {
          result.skipped++;
          result.problems.push(`${item.name}：${ERROR_MESSAGES.E_CYCLE_TARGET}`);
          continue;
        }
        const sourceDir = import_node_path6.default.dirname(item.absPath);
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
          true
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
      const reserved = /* @__PURE__ */ new Set();
      const existing = /* @__PURE__ */ new Set();
      for (const entry of await import_promises5.default.readdir(targetAbs).catch(() => [])) {
        existing.add(entry.normalize("NFC").toLowerCase());
      }
      const hasFolder = actionable.some((item) => item.isDir);
      if (hasFolder) {
        this.progress = openProgressModal(
          this.app,
          "正在复制文件夹",
          totalFiles,
          totalBytes
        );
        this.progressDone = 0;
        this.progressBytes = 0;
      }
      for (const item of actionable) {
        const sameDirCopy = samePath(import_node_path6.default.dirname(item.absPath), targetAbs);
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
              result
            );
          } else {
            const imported = await this.pasteExternalSource(
              item,
              targetRel,
              decision,
              sameDirCopy,
              reserved,
              existing,
              result
            );
            if (isCut && imported) externalCutSources.push(item.absPath);
          }
        } catch (error) {
          result.failed++;
          result.problems.push(`${item.name}：${error?.message ?? String(error)}`);
        }
      }
      if (isCut && externalCutSources.length > 0) {
        const ok = await askConfirm(
          this.app,
          "移除外部剪切源",
          `已成功导入 ${externalCutSources.length} 个对象。是否将剪贴板中的源对象移入 Windows 回收站？`,
          "移入回收站",
          true
        );
        if (ok) {
          for (const source of externalCutSources) {
            try {
              await this.deletion.recycleExternal(source);
            } catch {
              result.failed++;
              result.problems.push(`${import_node_path6.default.basename(source)}：${ERROR_MESSAGES.E_DELETE_SOURCE_FAILED}`);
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
        error: result.problems.slice(0, 5).join(" | ")
      });
    } catch (error) {
      this.notifyError(error);
    } finally {
      this.progress?.finish();
      this.progress = null;
      this.busy = false;
    }
  }
  report(result, title) {
    const summary = `${title}：成功 ${result.succeeded}，跳过 ${result.skipped}，失败 ${result.failed}。`;
    new import_obsidian3.Notice(summary);
    if (result.problems.length > 3) {
      new import_obsidian3.Notice(`${summary}
详情：${result.problems.slice(0, 3).join("；")}…`, 1e4);
    } else if (result.problems.length > 0) {
      new import_obsidian3.Notice(result.problems.join("\n"), 8e3);
    }
  }
  async buildConflicts(sources, targetAbs) {
    const settings = this.getSettings();
    const rows = [];
    for (const item of sources) {
      if (samePath(import_node_path6.default.dirname(item.absPath), targetAbs)) continue;
      const destAbs = import_node_path6.default.join(targetAbs, item.name);
      if (!await import_promises5.default.stat(destAbs).catch(() => null)) continue;
      if (item.isDir) {
        const files = await listFilesRecursive(item.absPath, settings.followSymlinks);
        let overlapping = false;
        for (const file of files) {
          if (await import_promises5.default.stat(import_node_path6.default.join(destAbs, file.relPath)).catch(() => null)) {
            overlapping = true;
            break;
          }
        }
        if (!overlapping) continue;
        const action = settings.folderConflict === "ask" ? "skip" : settings.folderConflict;
        rows.push({
          kind: "folder",
          key: canonical(item.absPath),
          sourceAbs: item.absPath,
          displayName: item.name,
          targetRel: item.name,
          action
        });
      } else {
        rows.push({
          kind: "file",
          key: canonical(item.absPath),
          sourceAbs: item.absPath,
          displayName: item.name,
          targetRel: item.name,
          action: settings.singleConflict
        });
      }
    }
    return rows;
  }
  resolveName(desired, action, reserved, existing) {
    const key = desired.normalize("NFC").toLowerCase();
    if (action === "overwrite" && !reserved.has(key)) {
      reserved.add(key);
      return desired;
    }
    const candidates = /* @__PURE__ */ new Set([...existing, ...reserved]);
    const name = uniqueName(desired, candidates);
    if (!name) throw new FileClipError("E_NAME_CONFLICT");
    reserved.add(name.normalize("NFC").toLowerCase());
    return name;
  }
  async removeVaultTarget(rel) {
    const object = this.app.vault.getAbstractFileByPath(rel);
    if (object) await this.deletion.recycleVault(this.app, object);
  }
  async copyFileIntoVault(sourceAbs, destRel) {
    const invalid = validateWindowsName(import_node_path6.default.basename(destRel));
    if (invalid) throw new FileClipError(invalid);
    if (isPathTooLong(absFromVault(this.base, destRel))) {
      throw new FileClipError("E_PATH_TOO_LONG");
    }
    const adapter = this.app.vault.adapter;
    const parent = import_node_path6.default.posix.dirname(destRel);
    if (parent && parent !== "." && parent !== "/") {
      await adapter.mkdir(parent);
    }
    const bytes = await import_promises5.default.readFile(sourceAbs);
    await adapter.writeBinary(destRel, Uint8Array.from(bytes).buffer);
    this.progressDone++;
    this.progressBytes += bytes.byteLength;
    this.progress?.update(this.progressDone, this.progressBytes, import_node_path6.default.basename(destRel));
  }
  async copyDirectoryIntoVault(sourceAbs, destRel) {
    const adapter = this.app.vault.adapter;
    await adapter.mkdir(destRel);
    const files = await listFilesRecursive(sourceAbs, this.getSettings().followSymlinks);
    for (const file of files) {
      const targetRel = joinVaultPath(destRel, file.relPath);
      await this.copyFileIntoVault(file.absPath, targetRel);
    }
  }
  /** S1：外部文件或文件夹导入库内。 */
  async pasteExternalSource(item, targetRel, decision, sameDirCopy, reserved, existing, result) {
    const action = decision?.action;
    if (action === "skip") {
      result.skipped++;
      return false;
    }
    const name = this.resolveName(
      item.name,
      sameDirCopy ? "rename" : action,
      reserved,
      existing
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
  async pasteVaultSource(item, targetFolder, targetRel, decision, sameDirCopy, isCut, reserved, existing, result) {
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
      existing
    );
    const destRel = joinVaultPath(targetRel, name);
    if (!item.isDir) {
      if (!isCut) {
        if (!(object instanceof import_obsidian3.TFile)) throw new FileClipError("E_SOURCE_UNREADABLE");
        await this.app.vault.copy(object, destRel);
        result.succeeded++;
        return;
      }
      if (action === "overwrite") await this.removeVaultTarget(destRel);
      if (object instanceof import_obsidian3.TFile) {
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
    const probe = probeLinks(this.app, object.path);
    if (probe.count > 0) {
      const detail = probe.samples.length ? `
示例：
${probe.samples.join("\n")}` : "";
      const ok = await askConfirm(
        this.app,
        "文件夹剪切：链接探测",
        `检测到 ${probe.count} 处链接指向「${object.path}」内的文件。本次移动不会更新链接。${detail}

是否继续？`,
        "继续移动",
        true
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
  async confirmPendingMove() {
    if (!this.pending) {
      new import_obsidian3.Notice(ERROR_MESSAGES.E_EXTERNAL_MOVE_PENDING);
      return;
    }
    try {
      const payload = await this.clipboard.read(this.getSettings());
      const fingerprint = this.clipboard.fingerprint(
        payload.paths,
        payload.isCut ? EFFECT_MOVE : EFFECT_COPY
      );
      if (fingerprint !== this.pending.fingerprint || !payload.isCut) {
        new import_obsidian3.Notice("系统剪贴板内容已变化，无法确认之前的剪切批次。请重新剪切后再试。");
        return;
      }
      const ok = await askConfirm(
        this.app,
        "确认移动已完成",
        `确认资源管理器已成功粘贴这 ${this.pending.paths.length} 个对象？确认后源文件将移入回收站。`,
        "确认并移除源",
        true
      );
      if (!ok) return;
      const problems = [];
      let removed = 0;
      for (const abs of this.pending.paths) {
        const rel = toVaultRel(abs, this.base);
        if (rel === null) {
          try {
            await this.deletion.recycleExternal(abs);
            removed++;
          } catch {
            problems.push(import_node_path6.default.basename(abs));
          }
          continue;
        }
        const object = this.app.vault.getAbstractFileByPath(rel);
        if (!object) continue;
        try {
          await this.deletion.recycleVault(this.app, object);
          removed++;
        } catch {
          problems.push(import_node_path6.default.basename(abs));
        }
      }
      this.pending = null;
      new import_obsidian3.Notice(`已将 ${removed} 个源对象移入回收站。${problems.length ? `失败 ${problems.length} 个：${problems.join("、")}` : ""}`);
      await this.logger.append({
        scene: "S2",
        operation: "confirm-move",
        sources: problems,
        target: "回收站",
        decisions: "-",
        result: `移除 ${removed} 个，失败 ${problems.length} 个`
      });
    } catch (error) {
      this.notifyError(error);
    }
  }
  async clearClipboard() {
    try {
      await this.clipboard.clear();
      new import_obsidian3.Notice("已清空系统剪贴板。");
    } catch (error) {
      this.notifyError(error);
    }
  }
  async viewLog() {
    if (!this.getSettings().enableLog) {
      new import_obsidian3.Notice("操作日志未启用，可在插件设置中开启。");
      return;
    }
    openLogModal(this.app, await this.logger.readLines());
  }
};

// src/settings.ts
var import_obsidian4 = require("obsidian");
var FileClipSettingTab = class extends import_obsidian4.PluginSettingTab {
  constructor(app, plugin, host) {
    super(app, plugin);
    this.host = host;
  }
  host;
  /** 声明式定义，供 Obsidian 1.13+ 设置搜索索引使用。 */
  getSettingDefinitions() {
    return [
      {
        name: "单文件冲突策略",
        desc: "目标位置已有同名文件时采用的默认动作。",
        control: {
          type: "dropdown",
          key: "singleConflict",
          options: { rename: "自动改名", skip: "跳过", overwrite: "覆盖" }
        }
      },
      {
        name: "文件夹冲突策略",
        desc: "同名文件夹整包覆盖或整包跳过。",
        control: {
          type: "dropdown",
          key: "folderConflict",
          options: { ask: "每次询问", overwrite: "覆盖整个文件夹", skip: "跳过整个文件夹" }
        }
      },
      {
        name: "大文件阈值（MB）",
        desc: "单次粘贴总体积超过该值时二次确认。",
        control: { type: "text", key: "sizeThresholdMB", placeholder: "100" }
      },
      {
        name: "文件数量阈值（个）",
        desc: "单次粘贴文件数超过该值时二次确认。",
        control: { type: "text", key: "countThreshold", placeholder: "200" }
      },
      {
        name: "使用 Electron API 快速读写剪贴板",
        desc: "开启后优先使用 Electron 读取剪贴板，失败自动回退 PowerShell。",
        control: { type: "toggle", key: "useElectronClipboard" }
      },
      {
        name: "跟随符号链接 / 目录联接点",
        desc: "默认跳过符号链接与目录联接点。",
        control: { type: "toggle", key: "followSymlinks" }
      },
      {
        name: "启用操作日志",
        desc: "把操作摘要写入插件目录的 operation-log.jsonl。",
        control: { type: "toggle", key: "enableLog" }
      }
    ];
  }
  getControlValue(key) {
    return this.host.settings[key];
  }
  async setControlValue(key, value) {
    this.host.settings[key] = value;
    await this.host.saveSettings();
    this.display();
  }
  display() {
    const { containerEl } = this;
    containerEl.empty();
    new import_obsidian4.Setting(containerEl).setName("FileClip").setHeading();
    new import_obsidian4.Setting(containerEl).setName("单文件冲突策略").setDesc("目标位置已有同名文件时采用的默认动作，粘贴时仍可在预览窗中逐项修改。").addDropdown((dropdown) => {
      dropdown.addOption("rename", "自动改名（追加 (1)）");
      dropdown.addOption("skip", "跳过");
      dropdown.addOption("overwrite", "覆盖（执行前二次确认）");
      dropdown.setValue(this.host.settings.singleConflict);
      dropdown.onChange(async (value) => {
        this.host.settings.singleConflict = value;
        await this.host.saveSettings();
      });
    });
    new import_obsidian4.Setting(containerEl).setName("文件夹冲突策略").setDesc("同名文件夹按整包覆盖或整包跳过，不做逐文件决策；每次询问会在粘贴时弹出选择。").addDropdown((dropdown) => {
      dropdown.addOption("ask", "每次询问");
      dropdown.addOption("overwrite", "覆盖整个文件夹");
      dropdown.addOption("skip", "跳过整个文件夹");
      dropdown.setValue(this.host.settings.folderConflict);
      dropdown.onChange(async (value) => {
        this.host.settings.folderConflict = value;
        await this.host.saveSettings();
      });
    });
    new import_obsidian4.Setting(containerEl).setName("大文件阈值（MB）").setDesc("单次粘贴涉及的文件总体积超过该值时，执行前二次确认。默认 100 MB。").addText((text) => {
      text.setPlaceholder("100").setValue(String(this.host.settings.sizeThresholdMB));
      text.onChange(async (value) => {
        const parsed = Number(value);
        if (Number.isFinite(parsed) && parsed >= 0) {
          this.host.settings.sizeThresholdMB = parsed;
          await this.host.saveSettings();
        }
      });
    });
    new import_obsidian4.Setting(containerEl).setName("文件数量阈值（个）").setDesc("单次粘贴涉及的文件总数超过该值时，执行前二次确认。默认 200 个。").addText((text) => {
      text.setPlaceholder("200").setValue(String(this.host.settings.countThreshold));
      text.onChange(async (value) => {
        const parsed = Number(value);
        if (Number.isFinite(parsed) && parsed >= 0) {
          this.host.settings.countThreshold = Math.floor(parsed);
          await this.host.saveSettings();
        }
      });
    });
    new import_obsidian4.Setting(containerEl).setName("使用 Electron API 快速读写剪贴板").setDesc(
      "开启后优先从 Electron 直接读取剪贴板文件列表与操作标记，省去启动 PowerShell 子进程的开销；写入时会校验系统剪贴板的 CF_HDROP 视图，失败自动回退 PowerShell。该功能只影响剪贴板读写方式，不改变文件操作逻辑。"
    ).addToggle((toggle) => {
      toggle.setValue(this.host.settings.useElectronClipboard);
      toggle.onChange(async (value) => {
        this.host.settings.useElectronClipboard = value;
        await this.host.saveSettings();
      });
    });
    new import_obsidian4.Setting(containerEl).setName("跟随符号链接 / 目录联接点").setDesc("默认关闭：跳过符号链接与目录联接点并记录提示；开启后按目标对象处理。隐藏文件始终纳入。").addToggle((toggle) => {
      toggle.setValue(this.host.settings.followSymlinks);
      toggle.onChange(async (value) => {
        this.host.settings.followSymlinks = value;
        await this.host.saveSettings();
      });
    });
    new import_obsidian4.Setting(containerEl).setName("启用操作日志").setDesc("把操作摘要写入插件目录下的 operation-log.jsonl（最多保留 500 条），不写入库内笔记。").addToggle((toggle) => {
      toggle.setValue(this.host.settings.enableLog);
      toggle.onChange(async (value) => {
        this.host.settings.enableLog = value;
        await this.host.saveSettings();
      });
    });
    if (this.host.settings.enableLog) {
      new import_obsidian4.Setting(containerEl).setName("清空操作日志").setDesc("删除插件目录下的 operation-log.jsonl。").addButton((button) => {
        button.setButtonText("清空").setDestructive().onClick(async () => {
          await this.host.clearLog();
        });
      });
    }
  }
};

// src/main.ts
var MENU_CACHE_TTL = 5 * 60 * 1e3;
var FileClipPlugin = class extends import_obsidian5.Plugin {
  settings = { ...DEFAULT_SETTINGS };
  clipboard;
  deletion;
  logger;
  operations;
  lastMenuTarget = null;
  async onload() {
    await this.loadSettings();
    this.clipboard = new ClipboardGateway();
    this.deletion = new DeletionService();
    this.logger = new OperationLogger(this.app, this, () => this.settings);
    this.operations = new FileOperations(
      this.app,
      this.clipboard,
      this.deletion,
      this.logger,
      () => this.settings
    );
    this.registerEvent(
      this.app.workspace.on("file-menu", (menu, file, source) => {
        if (!this.isFileExplorerSource(source)) return;
        this.lastMenuTarget = { file, at: Date.now() };
        this.addObjectMenuItems(menu, file);
      })
    );
    this.registerEvent(
      this.app.workspace.on("files-menu", (menu, files, source) => {
        if (!this.isFileExplorerSource(source)) return;
        if (files.length === 0) return;
        const objects = [...files];
        this.lastMenuTarget = { file: objects[0], at: Date.now() };
        menu.addItem((item) => {
          item.setTitle("复制所选到系统剪贴板").setIcon("copy").setSection("fileclip").onClick(() => void this.operations.writeSelection(objects, false));
        });
        menu.addItem((item) => {
          item.setTitle("剪切所选到系统剪贴板").setIcon("scissors").setSection("fileclip").onClick(() => void this.operations.writeSelection(objects, true));
        });
      })
    );
    this.addCommand({
      id: "copy-selection",
      name: "复制选中文件/文件夹到系统剪贴板",
      callback: () => this.writeContextSelection(false)
    });
    this.addCommand({
      id: "cut-selection",
      name: "剪切选中文件/文件夹到系统剪贴板",
      callback: () => this.writeContextSelection(true)
    });
    this.addCommand({
      id: "paste-active-folder",
      name: "粘贴到当前文件所在文件夹",
      callback: () => {
        const target = this.activeFolder();
        if (!target) {
          new import_obsidian5.Notice("当前没有活动文件，请使用右键菜单或「粘贴到库根目录」。");
          return;
        }
        void this.operations.paste(target);
      }
    });
    this.addCommand({
      id: "paste-root",
      name: "粘贴到库根目录",
      callback: () => {
        const root = this.app.vault.getRoot();
        if (root instanceof import_obsidian5.TFolder) void this.operations.paste(root);
      }
    });
    this.addCommand({
      id: "confirm-external-move",
      name: "确认移动已完成并移除源文件",
      checkCallback: (checking) => {
        if (!this.operations.hasPendingCut) return false;
        if (!checking) void this.operations.confirmPendingMove();
        return true;
      }
    });
    this.addCommand({
      id: "clear-system-clipboard",
      name: "清空系统剪贴板",
      callback: () => void this.operations.clearClipboard()
    });
    this.addCommand({
      id: "view-operation-log",
      name: "查看最近操作日志",
      checkCallback: (checking) => {
        if (!this.settings.enableLog) return false;
        if (!checking) void this.operations.viewLog();
        return true;
      }
    });
    this.addSettingTab(new FileClipSettingTab(this.app, this, this));
  }
  onunload() {
    this.lastMenuTarget = null;
  }
  async loadSettings() {
    const saved = await this.loadData();
    this.settings = { ...DEFAULT_SETTINGS, ...saved ?? {} };
  }
  async saveSettings() {
    await this.saveData(this.settings);
  }
  async clearLog() {
    await this.logger?.clear();
  }
  isFileExplorerSource(source) {
    return source.includes("file-explorer") || source.includes("vault") || source === "root";
  }
  addObjectMenuItems(menu, file) {
    const isFolder = file instanceof import_obsidian5.TFolder;
    menu.addItem((item) => {
      item.setTitle(isFolder ? "复制文件夹到系统剪贴板" : "复制文件到系统剪贴板").setIcon("copy").setSection("fileclip").onClick(() => void this.operations.writeSelection([file], false));
    });
    menu.addItem((item) => {
      item.setTitle(isFolder ? "剪切文件夹到系统剪贴板" : "剪切文件到系统剪贴板").setIcon("scissors").setSection("fileclip").onClick(() => void this.operations.writeSelection([file], true));
    });
    const root = this.app.vault.getRoot();
    const target = file instanceof import_obsidian5.TFolder ? file : file.parent ?? (root instanceof import_obsidian5.TFolder ? root : null);
    if (!target) return;
    menu.addItem((item) => {
      item.setTitle(isFolder ? "粘贴到此文件夹" : "粘贴到所在文件夹").setIcon("clipboard").setSection("fileclip").onClick(() => void this.operations.paste(target));
    });
  }
  cachedTarget() {
    if (!this.lastMenuTarget) return null;
    if (Date.now() - this.lastMenuTarget.at > MENU_CACHE_TTL) {
      this.lastMenuTarget = null;
      return null;
    }
    return this.lastMenuTarget.file;
  }
  writeContextSelection(isCut) {
    const target = this.cachedTarget() ?? this.app.workspace.getActiveFile();
    if (!target) {
      new import_obsidian5.Notice("未找到选中对象：请先在文件树中右键目标，或打开一个文件。");
      return;
    }
    void this.operations.writeSelection([target], isCut);
  }
  activeFolder() {
    const cached = this.cachedTarget();
    if (cached instanceof import_obsidian5.TFolder) return cached;
    const active = this.app.workspace.getActiveFile();
    if (active?.parent) return active.parent;
    return null;
  }
};
