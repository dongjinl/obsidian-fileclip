import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import type { App, TAbstractFile } from "obsidian";
import { FileClipError } from "./types";

const execFileAsync = promisify(execFile);

const RECYCLE_SCRIPT = `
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

/** 删除统一走回收站：库内优先 Obsidian 回收站，库外走 Windows 回收站。 */
export class DeletionService {
  async recycleExternal(absPath: string): Promise<void> {
    const scriptPath = path.join(os.tmpdir(), `fileclip-recycle-${randomUUID()}.ps1`);
    try {
      await fs.writeFile(scriptPath, RECYCLE_SCRIPT, "utf8");
      await execFileAsync(
        "powershell.exe",
        [
          "-NoProfile",
          "-NonInteractive",
          "-STA",
          "-ExecutionPolicy",
          "Bypass",
          "-File",
          scriptPath,
          absPath,
        ],
        { windowsHide: true, timeout: 30000, maxBuffer: 1024 * 1024 },
      );
    } catch (error) {
      throw new FileClipError(
        "E_DELETE_SOURCE_FAILED",
        (error as Error)?.message?.slice(0, 120),
      );
    } finally {
      await fs.rm(scriptPath, { force: true }).catch(() => undefined);
    }
  }

  async recycleVault(app: App, object: TAbstractFile): Promise<void> {
    await app.fileManager.trashFile(object);
  }
}
