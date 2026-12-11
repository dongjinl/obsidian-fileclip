import type { App } from "obsidian";

export interface LinkProbe {
  count: number;
  samples: string[];
}

function normalize(value: string): string {
  return value.normalize("NFC").toLowerCase().replace(/^\/+|\/+$/g, "");
}

/** D8：只探测、不改写。判断链接目标是否落在待移动文件夹内。 */
export function probeLinks(app: App, folderRel: string): LinkProbe {
  const prefix = normalize(folderRel);
  if (!prefix) return { count: 0, samples: [] };
  const samples: string[] = [];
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
