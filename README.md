# FileClip — Copy / Cut / Paste for Obsidian

[中文](README_zh.md) | English

FileClip adds native file and folder copy, cut, and paste operations to Obsidian, bridging the vault with Windows Explorer through the Windows system clipboard.

> Windows 10/11 · Obsidian 1.15.x · Desktop only

## What it does

| Scene | Direction | How it works |
| --- | --- | --- |
| S1 | Explorer → Vault | Copy or cut files/folders in Explorer, then right-click a folder in Obsidian and paste. The plugin imports them into the vault; cut sources go to the Recycle Bin after confirmation. |
| S2 | Vault → Explorer | Right-click a file/folder in Obsidian and copy or cut. The plugin writes real file objects and the copy/cut marker to the system clipboard; Explorer performs the paste. For cut, source deletion requires the "Confirm move completed" command after pasting. |
| S3 | Vault → Vault | Copy or cut inside Obsidian and paste into another folder. File cuts update links via Obsidian; folder cuts only detect and warn about affected links. |

## Features

- Right-click menu on files, folders, multiple selections, and the vault root
- Native system clipboard file objects (CF_HDROP) with copy/cut state (Preferred DropEffect)
- PowerShell 5.1 clipboard channel with optional Electron fast path and automatic fallback
- Batch conflict preview: per-file rename / skip / overwrite, whole-folder overwrite / skip
- Recursive folder copy with progress display
- Link detection before folder moves, with a warning listing affected references
- Recycle Bin deletion with explicit confirmation for all destructive operations
- Configurable size and file-count thresholds for large paste confirmation
- Optional JSONL operation log stored in the plugin config directory (never in the vault)
- Chinese-path safe: UTF-8 temp files and ASCII-only PowerShell scripts

## Installation

**Manual install**

1. Download `main.js`, `manifest.json`, `styles.css`, and `versions.json` from the Releases page.
2. Create `<vault>/.obsidian/plugins/fileclip/` and place the files there.
3. Restart Obsidian and enable **FileClip** under Settings → Community plugins.

**From source**

```bash
git clone https://github.com/dongjinl/obsidian-fileclip.git
cd obsidian-fileclip
npm install
npm run build
```

Then copy `main.js`, `manifest.json`, `styles.css`, and `versions.json` into `<vault>/.obsidian/plugins/fileclip/`.

## Usage

- **Right-click a file or folder** in the file explorer → Copy / Cut / Paste.
- **Right-click multiple files** → Copy selected / Cut selected.
- **Command palette** (`Ctrl/Cmd + P`):
  - Copy selected files/folders to system clipboard
  - Cut selected files/folders to system clipboard
  - Paste into the current file's folder
  - Paste into vault root
  - Confirm move completed and remove source files (only visible when a cut is pending)
  - Clear system clipboard
  - View recent operation log (visible when logging is enabled)

Paste never clears the clipboard. Pasting a cut item twice will skip entries whose source no longer exists.

## Settings

| Setting | Default | Description |
| --- | --- | --- |
| Single-file conflict strategy | Rename | Rename / skip / overwrite; can be changed per item in the preview dialog |
| Folder conflict strategy | Ask | Whole-folder overwrite or skip, no per-file decisions |
| Large file threshold (MB) | 100 | Confirm before paste when total size exceeds this value |
| File count threshold | 200 | Confirm before paste when file count exceeds this value |
| Use Electron API for clipboard | Off | Faster clipboard access; falls back to PowerShell on failure |
| Follow symlinks / junctions | Off | Skip special objects by default; hidden files are always included |
| Enable operation log | Off | Write operation summaries to `operation-log.jsonl` in the plugin directory |

## Limitations

- Windows only; macOS and Linux are not supported.
- Cut to Explorer cannot automatically detect when the paste finishes — the source is deleted only after you run "Confirm move completed".
- Folder cuts do not update links inside the moved folder; a detection warning is shown instead.
- No undo stack. All deletions go to the Recycle Bin and require confirmation.
- No protected directory list: any file or folder in the vault can be operated on.

## Project structure

```text
src/
  main.ts            Plugin entry: menus, commands, settings
  operations.ts      S1/S2/S3 workflows, conflict handling, progress
  clipboard.ts       PowerShell + Electron clipboard gateway
  scanner.ts         Source scanning and recursive file listing
  paths.ts           Path normalization, Windows name validation
  deletion.ts        Recycle Bin deletion
  link-detector.ts   Link detection for folder moves
  modals.ts          Confirmation, conflict preview, progress, log modals
  logger.ts          JSONL operation log
  settings.ts        Settings tab
  types.ts           Types, error codes, defaults
docs/                Design specification and architecture guide (Chinese)
```

Build: `npm run build` (TypeScript check + esbuild bundle).

## License

MIT — see [LICENSE](LICENSE).

Author: 董金龙 (dongjinl)
