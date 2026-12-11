import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { canonical, samePath, toAbs } from "./paths";
import {
  EFFECT_COPY,
  EFFECT_MOVE,
  FileClipError,
  isCutEffect,
  isKnownEffect,
  type ClipboardPayload,
  type FileClipSettings,
} from "./types";

const execFileAsync = promisify(execFile);

const READ_SCRIPT = `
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

// 注意：脚本内容必须保持纯 ASCII。PowerShell 5.1 读取无 BOM 的 UTF-8 .ps1 时按 ANSI 解码，
// 中文注释会导致解析失败。DropEffect 与 FileDrop 必须写入同一个 DataObject，
// 否则后一次 Clipboard.SetData 会整体替换剪贴板，FileDrop 格式丢失。
const WRITE_SCRIPT = `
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

const CLEAR_SCRIPT = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
[System.Windows.Forms.Clipboard]::Clear()
`;

function isClipboardLockError(error: unknown): boolean {
  const text = String((error as Error)?.message ?? error ?? "");
  return /0x800401D0|CLIPBRD_E_CANT_OPEN|Clipboard|剪贴板|OpenClipboard/i.test(text);
}

/** Windows 系统剪贴板网关：PowerShell(5.1) 主通道 + Electron 可选快速通道。 */
export class ClipboardGateway {
  private async runScript(script: string, args: string[]): Promise<string> {
    const id = randomUUID();
    const scriptPath = path.join(os.tmpdir(), `fileclip-${id}.ps1`);
    try {
      await fs.writeFile(scriptPath, script, "utf8");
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
          ...args,
        ],
        { windowsHide: true, timeout: 20000, maxBuffer: 16 * 1024 * 1024 },
      );
      return stdout;
    } catch (error) {
      const failed = error as { message?: string; stderr?: string };
      const detail = [failed?.message, failed?.stderr].filter(Boolean).join(" | ");
      if (isClipboardLockError(detail)) {
        throw new FileClipError("E_CLIPBOARD_LOCKED", detail.slice(0, 600));
      }
      throw new Error(detail || String(error));
    } finally {
      await fs.rm(scriptPath, { force: true }).catch(() => undefined);
    }
  }

  private async readPowerShell(): Promise<ClipboardPayload> {
    const outFile = path.join(os.tmpdir(), `fileclip-read-${randomUUID()}.txt`);
    try {
      await this.runScript(READ_SCRIPT, [outFile]);
      const text = await fs.readFile(outFile, "utf8");
      const lines = text.split(/\r?\n/);
      const effectLine = lines.shift() ?? "EFFECT=0";
      const effect = Number(effectLine.replace(/^EFFECT=/i, "").trim()) || 0;
      const paths = lines.map((line) => line.trim()).filter(Boolean).map(toAbs);
      return {
        paths,
        effect,
        isCut: isCutEffect(effect),
        unknownEffect: !isKnownEffect(effect),
        channel: "powershell",
      };
    } catch (error) {
      if (error instanceof FileClipError) throw error;
      throw new FileClipError("E_CLIPBOARD_LOCKED");
    } finally {
      await fs.rm(outFile, { force: true }).catch(() => undefined);
    }
  }

  private async writePowerShell(paths: string[], effect: number): Promise<void> {
    const id = randomUUID();
    const listFile = path.join(os.tmpdir(), `fileclip-paths-${id}.txt`);
    const verifyFile = path.join(os.tmpdir(), `fileclip-verify-${id}.txt`);
    try {
      await fs.writeFile(listFile, paths.join("\r\n"), "utf8");
      await this.runScript(WRITE_SCRIPT, [listFile, String(effect), verifyFile]);
      const lines = (await fs.readFile(verifyFile, "utf8")).split(/\r?\n/);
      const count = Number((lines.shift() ?? "").replace(/^COUNT=/i, "")) || 0;
      const readEffect = Number((lines.shift() ?? "").replace(/^EFFECT=/i, "")) || 0;
      const verifyError = (lines.shift() ?? "").replace(/^ERROR=/i, "").trim();
      if (verifyError || count !== paths.length || readEffect !== effect) {
        throw new FileClipError(
          "E_CLIPBOARD_WRITE_FAILED",
          `回读得到 ${count} 个文件对象、标记 ${readEffect}${verifyError ? `，读取错误：${verifyError}` : ""}`,
        );
      }
    } catch (error) {
      if (error instanceof FileClipError && error.code === "E_CLIPBOARD_WRITE_FAILED") throw error;
      throw new FileClipError(
        "E_CLIPBOARD_WRITE_FAILED",
        (error as Error)?.message?.slice(0, 600),
      );
    } finally {
      await fs.rm(listFile, { force: true }).catch(() => undefined);
      await fs.rm(verifyFile, { force: true }).catch(() => undefined);
    }
  }

  private async readElectron(): Promise<ClipboardPayload | null> {
    try {
      const { clipboard } = await import("electron");
      const formats = clipboard.availableFormats();
      let paths: string[] = [];

      if (formats.some((format) => /FileNameW/i.test(format))) {
        const buffer = clipboard.readBuffer("FileNameW");
        if (buffer && buffer.length > 0) {
          paths = buffer
            .toString("utf16le")
            .split("\u0000")
            .map((item) => item.trim())
            .filter(Boolean)
            .map(toAbs);
        }
      }
      if (paths.length === 0 && formats.some((format) => /uri-list/i.test(format))) {
        paths = clipboard
          .readText("text/uri-list")
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter((line) => line && !line.startsWith("#") && /^file:\/\//i.test(line))
          .map((line) => {
            try {
              return toAbs(fileURLToPath(line));
            } catch {
              return "";
            }
          })
          .filter(Boolean);
      }
      if (paths.length === 0) return null;

      let effect: number | undefined;
      try {
        const buffer = clipboard.readBuffer("Preferred DropEffect");
        if (buffer && buffer.length >= 4) effect = buffer.readInt32LE(0);
      } catch {
        effect = undefined;
      }
      if (effect === undefined) return null;

      return {
        paths,
        effect,
        isCut: isCutEffect(effect),
        unknownEffect: !isKnownEffect(effect),
        channel: "electron",
      };
    } catch {
      return null;
    }
  }

  private async writeElectron(paths: string[], effect: number): Promise<void> {
    const { clipboard } = await import("electron");
    const chunks: Buffer[] = [];
    for (const item of paths) {
      chunks.push(Buffer.from(item, "ucs2"), Buffer.from([0, 0]));
    }
    clipboard.writeBuffer("FileNameW", Buffer.concat(chunks));
    const effectBuffer = Buffer.alloc(4);
    effectBuffer.writeInt32LE(effect, 0);
    clipboard.writeBuffer("Preferred DropEffect", effectBuffer);
  }

  async read(settings: FileClipSettings): Promise<ClipboardPayload> {
    if (settings.useElectronClipboard) {
      const fast = await this.readElectron();
      if (fast && fast.paths.length > 0) return fast;
    }
    return this.readPowerShell();
  }

  async write(paths: string[], isCut: boolean, settings: FileClipSettings): Promise<void> {
    const effect = isCut ? EFFECT_MOVE : EFFECT_COPY;
    if (settings.useElectronClipboard) {
      try {
        await this.writeElectron(paths, effect);
        // FileNameW 不保证被资源管理器识别为 CF_HDROP，因此必须校验系统剪贴板视图。
        const verify = await this.readPowerShell();
        if (
          verify.paths.length === paths.length &&
          verify.paths.every((item, index) => samePath(item, paths[index]))
        ) {
          return;
        }
      } catch {
        // 快速通道失败时静默回退，不打断用户操作。
      }
    }
    await this.writePowerShell(paths, effect);
  }

  async clear(): Promise<void> {
    await this.runScript(CLEAR_SCRIPT, []);
  }

  /** 易失指纹：仅用于校验「确认移动已完成」时剪贴板是否仍是本插件写出的批次。 */
  fingerprint(paths: string[], effect: number): string {
    return [...paths].map(canonical).sort().join("|") + `#${effect}`;
  }
}
