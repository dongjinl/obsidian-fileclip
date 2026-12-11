import fs from "node:fs/promises";
import path from "node:path";
import { canonical, toAbs, toVaultRel } from "./paths";
import type { ErrorCode, RecursiveFile, ScannedSource } from "./types";

async function walkFiles(
  root: string,
  followSymlinks: boolean,
): Promise<RecursiveFile[]> {
  const result: RecursiveFile[] = [];
  const visited = new Set<string>();

  async function visit(dir: string): Promise<void> {
    const key = canonical(dir);
    if (visited.has(key)) return;
    visited.add(key);
    const entries = await fs.readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isSymbolicLink()) {
        if (!followSymlinks) continue;
        const stat = await fs.stat(full).catch(() => null);
        if (!stat) continue;
        if (stat.isDirectory()) {
          await visit(full);
        } else {
          result.push({
            absPath: toAbs(full),
            relPath: path.relative(root, full).split(path.sep).join("/"),
            bytes: stat.size,
          });
        }
        continue;
      }
      if (entry.isDirectory()) {
        await visit(full);
      } else if (entry.isFile()) {
        const stat = await fs.stat(full);
        result.push({
          absPath: toAbs(full),
          relPath: path.relative(root, full).split(path.sep).join("/"),
          bytes: stat.size,
        });
      }
    }
  }

  await visit(root);
  return result;
}

/** 扫描剪贴板路径，得到类型、体积与库内映射；符号链接默认跳过。 */
export async function scanSource(
  rawAbs: string,
  followSymlinks: boolean,
  vaultBase: string,
): Promise<ScannedSource> {
  const absPath = toAbs(rawAbs);
  const base: ScannedSource = {
    absPath,
    name: path.basename(absPath),
    isDir: false,
    symlink: false,
    fileCount: 0,
    bytes: 0,
    vaultRel: toVaultRel(absPath, vaultBase),
  };

  let stat;
  try {
    stat = await fs.lstat(absPath);
  } catch {
    return { ...base, skipReason: "E_SOURCE_GONE" };
  }

  if (stat.isSymbolicLink()) {
    if (!followSymlinks) {
      return { ...base, symlink: true, skipReason: "E_SOURCE_UNREADABLE" };
    }
    const target = await fs.stat(absPath).catch(() => null);
    if (!target) return { ...base, symlink: true, skipReason: "E_SOURCE_GONE" };
    if (target.isDirectory()) {
      const files = await walkFiles(absPath, true).catch(() => []);
      return {
        ...base,
        isDir: true,
        symlink: true,
        fileCount: files.length,
        bytes: files.reduce((sum, item) => sum + item.bytes, 0),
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
      bytes: files.reduce((sum, item) => sum + item.bytes, 0),
    };
  }
  if (stat.isFile()) {
    return { ...base, fileCount: 1, bytes: stat.size };
  }
  return { ...base, skipReason: "E_SOURCE_UNREADABLE" };
}

/** 列举目录内全部普通文件，供递归复制与进度显示使用；符号链接按设置处理。 */
export async function listFilesRecursive(
  dirAbs: string,
  followSymlinks: boolean,
): Promise<RecursiveFile[]> {
  return walkFiles(toAbs(dirAbs), followSymlinks);
}

export function firstSkipReason(items: ScannedSource[]): ErrorCode | undefined {
  return items.find((item) => item.skipReason)?.skipReason;
}
