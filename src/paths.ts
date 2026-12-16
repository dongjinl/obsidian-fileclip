import path from "node:path";
import { normalizePath } from "obsidian";
import type { ErrorCode } from "./types";

/** Windows 路径一律以绝对路径参与比较；统一分隔符、去除尾部斜杠。 */
export function toAbs(p: string): string {
  const resolved = path.resolve(p);
  const parsed = path.parse(resolved);
  if (parsed.root === resolved) return resolved;
  return resolved.replace(/[\\/]+$/, "");
}

export function canonical(p: string): string {
  return toAbs(p).normalize("NFC").toLowerCase();
}

export function samePath(a: string, b: string): boolean {
  return canonical(a) === canonical(b);
}

/** parent 是否为 child 自身或其祖先目录。 */
export function isInside(parent: string, child: string): boolean {
  const p = canonical(parent);
  const c = canonical(child);
  if (p === c) return true;
  return c.startsWith(p.endsWith(path.sep) ? p : p + path.sep);
}

/** 库内绝对路径 → Obsidian 库相对路径；库外返回 null。库根返回空串。 */
export function toVaultRel(abs: string, vaultBase: string): string | null {
  const base = canonical(vaultBase);
  const target = canonical(abs);
  if (target === base) return "";
  if (!target.startsWith(base + path.sep)) return null;
  const rel = path.relative(vaultBase, toAbs(abs));
  if (rel.startsWith("..") || path.isAbsolute(rel)) return null;
  return normalizePath(rel.split(path.sep).join("/"));
}

export function absFromVault(vaultBase: string, rel: string): string {
  return toAbs(path.join(vaultBase, rel.split("/").join(path.sep)));
}

/** Windows 名称预检；返回错误码表示不可用。 */
export function validateWindowsName(name: string): ErrorCode | null {
  if (!name || name === "." || name === "..") return "E_INVALID_NAME";
  if (/[<>:"/\\|?*]/.test(name)) return "E_INVALID_NAME";
  for (const char of name) {
    if (char.charCodeAt(0) < 32) return "E_INVALID_NAME";
  }
  if (/[. ]$/.test(name)) return "E_INVALID_NAME";
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i.test(name)) return "E_INVALID_NAME";
  return null;
}

/** Windows NTFS 传统路径长度限制；长路径开关不可从插件内检测，故保守处理。 */
export function isPathTooLong(absPath: string): boolean {
  return absPath.length > 260;
}

function splitName(name: string): { base: string; ext: string } {
  const ext = path.extname(name);
  return ext ? { base: name.slice(0, -ext.length), ext } : { base: name, ext };
}

/** 冲突自动改名：扩展名前追加 (1)、(2)…，上限 9999。occupied 使用规范化键。 */
export function uniqueName(desired: string, occupied: Set<string>): string | null {
  const key = (value: string) => value.normalize("NFC").toLowerCase();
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

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const idx = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const value = bytes / Math.pow(1024, idx);
  return `${value.toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
}

/** 将库相对路径安全拼接为目标子路径。 */
export function joinVaultPath(folderRel: string, name: string): string {
  const prefix = folderRel && folderRel !== "/" ? folderRel.replace(/^\/+|\/+$/g, "") : "";
  return normalizePath(prefix ? `${prefix}/${name}` : name);
}
