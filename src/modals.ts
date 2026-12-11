import {
  ButtonComponent,
  Modal,
  type App,
} from "obsidian";
import {
  formatBytes,
} from "./paths";
import type { ConflictRow, FolderConflictAction, ConflictAction } from "./types";

/** 通用二次确认弹窗；关闭（ESC / 点遮罩）视为取消。 */
export function askConfirm(
  app: App,
  title: string,
  message: string,
  cta = "确认",
  danger = false,
): Promise<boolean> {
  return new Promise((resolve) => {
    let answered = false;
    const finish = (value: boolean) => {
      if (answered) return;
      answered = true;
      resolve(value);
    };
    const modal = new Modal(app);
    modal.titleEl.setText(title);
    modal.onOpen = () => {
      const body = modal.contentEl.createDiv({ cls: "fileclip-modal-body" });
      body.createDiv({ text: message });
      const actions = modal.contentEl.createDiv({ cls: "fileclip-modal-actions" });
      new ButtonComponent(actions)
        .setButtonText("取消")
        .onClick(() => {
          finish(false);
          modal.close();
        });
      const confirm = new ButtonComponent(actions).setButtonText(cta).onClick(() => {
        finish(true);
        modal.close();
      });
      if (danger) confirm.setWarning();
      else confirm.setCta();
    };
    modal.onClose = () => {
      finish(false);
      modal.contentEl.empty();
    };
    modal.open();
  });
}

const FILE_ACTIONS: Array<[ConflictAction, string]> = [
  ["rename", "改名"],
  ["skip", "跳过"],
  ["overwrite", "覆盖"],
];
const FOLDER_ACTIONS: Array<[FolderConflictAction, string]> = [
  ["overwrite", "覆盖整个文件夹"],
  ["skip", "跳过整个文件夹"],
];

/** P1 批量冲突预览：所有冲突集中展示后一次性提交决策。 */
export function previewConflicts(
  app: App,
  rows: ConflictRow[],
): Promise<ConflictRow[] | null> {
  return new Promise((resolve) => {
    let answered = false;
    const finish = (value: ConflictRow[] | null) => {
      if (answered) return;
      answered = true;
      resolve(value);
    };
    const modal = new Modal(app);
    modal.titleEl.setText(`粘贴冲突预览（${rows.length} 项）`);
    modal.modalEl.addClass("fileclip-wide-modal");
    modal.onOpen = () => {
      const hint = modal.contentEl.createDiv({ cls: "fileclip-modal-body" });
      hint.createDiv({
        text: "单文件可逐项选择改名 / 跳过 / 覆盖；文件夹按整包决策，不做逐文件选择。覆盖前会把同名目标移入回收站。",
      });

      const list = modal.contentEl.createDiv({ cls: "fileclip-conflict-list" });
      const selects: HTMLSelectElement[] = [];
      for (const row of rows) {
        const line = list.createDiv({ cls: "fileclip-conflict-row" });
        const info = line.createDiv({ cls: "fileclip-conflict-info" });
        const kind = row.kind === "folder" ? "文件夹" : "文件";
        info.createEl("strong", { text: `${kind}：${row.displayName}` });
        info.createEl("span", { text: ` → ${row.targetRel || "/"}` });
        const select = line.createEl("select");
        const options = row.kind === "folder" ? FOLDER_ACTIONS : FILE_ACTIONS;
        for (const [value, label] of options) {
          const option = select.createEl("option", { value });
          option.setText(label);
        }
        select.value = row.action;
        selects.push(select);
      }

      const actions = modal.contentEl.createDiv({ cls: "fileclip-modal-actions" });
      new ButtonComponent(actions)
        .setButtonText("取消")
        .onClick(() => {
          finish(null);
          modal.close();
        });
      new ButtonComponent(actions)
        .setButtonText("全部改名")
        .onClick(() => {
          selects.forEach((select, index) => {
            if (rows[index].kind === "file" && FILE_ACTIONS.some(([v]) => v === "rename")) {
              select.value = "rename";
            }
          });
        });
      new ButtonComponent(actions)
        .setButtonText("全部跳过")
        .onClick(() => {
          selects.forEach((select) => (select.value = "skip"));
        });
      new ButtonComponent(actions)
        .setCta()
        .setButtonText("应用并执行")
        .onClick(() => {
          const decided = rows.map((row, index) => ({
            ...row,
            action: selects[index].value as never,
          })) as ConflictRow[];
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

/** P2 递归导入进度；提供后台执行按钮，关闭窗口不中断任务。 */
export function openProgressModal(
  app: App,
  title: string,
  totalFiles: number,
  totalBytes: number,
): {
  update: (done: number, bytes: number, current: string) => void;
  finish: () => void;
  isOpen: () => boolean;
} {
  const modal = new Modal(app);
  modal.titleEl.setText(title);
  let open = true;
  let countEl: HTMLDivElement;
  let barEl: HTMLElement;
  modal.onOpen = () => {
    const body = modal.contentEl.createDiv({ cls: "fileclip-modal-body" });
    countEl = body.createDiv({ text: `准备复制 0 / ${totalFiles} 个文件（0 B / ${formatBytes(totalBytes)}）` });
    const bar = body.createDiv({ cls: "fileclip-progress" });
    barEl = bar.createDiv({ cls: "fileclip-progress-bar" });
    new ButtonComponent(modal.contentEl)
      .setButtonText("后台执行")
      .onClick(() => modal.close());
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
        `已复制 ${done} / ${totalFiles} 个文件（${formatBytes(bytes)} / ${formatBytes(totalBytes)}）\n当前：${current}`,
      );
      const percent = totalBytes > 0 ? Math.min(100, (bytes / totalBytes) * 100) : 0;
      barEl.setCssStyles({ width: `${percent.toFixed(1)}%` });
    },
    finish() {
      if (open) modal.close();
    },
    isOpen: () => open,
  };
}

/** P3 操作日志查看窗。 */
export function openLogModal(app: App, lines: string[]): void {
  const modal = new Modal(app);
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
