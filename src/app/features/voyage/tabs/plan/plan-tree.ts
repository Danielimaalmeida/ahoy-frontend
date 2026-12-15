import type { PlanRow } from '@domain/plan-outline';

/** One line of a repository's file list: the folder a file sits in, or a file (or component) and what happens to it. */
export interface PlanTreeNode {
  readonly key: string;
  /** 1 for a file under its folder, 0 for a folder and for what is not in one. */
  readonly depth: number;
  /** The folder's whole path, or the file's name. */
  readonly label: string;
  readonly folder: boolean;
  /** What the plan does to it; null for a folder that only holds files. */
  readonly row: PlanRow | null;
  /** The folder it belongs to, its own path for a folder heading; empty for what is not in one. */
  readonly group: string;
  /** For a folder heading, what the plan does to the files in it. */
  readonly files: readonly PlanRow[];
}

function split(name: string): { folder: string; file: string } {
  const parts = name.split('/').filter((part) => part !== '' && part !== '.');
  if (name.endsWith('/') || parts.length <= 1) {
    return { folder: '', file: parts.join('/') || name };
  }
  return { folder: parts.slice(0, -1).join('/'), file: parts.at(-1) ?? name };
}

/**
 * The rows of a repository grouped under the folder each file sits in, shown by its whole path and not folder by folder,
 * in the order the plan names them. What is not in a folder (a component, a function, a folder named whole) comes last.
 */
export function buildPlanTree(rows: readonly PlanRow[]): PlanTreeNode[] {
  const groups = new Map<string, { file: string; row: PlanRow }[]>();
  for (const row of rows) {
    const { folder, file } = split(row.name);
    const group = groups.get(folder) ?? [];
    group.push({ file, row });
    groups.set(folder, group);
  }

  const nodes: PlanTreeNode[] = [];
  const loose = groups.get('') ?? [];
  groups.delete('');
  for (const [folder, files] of groups) {
    nodes.push({
      key: folder,
      depth: 0,
      label: folder,
      folder: true,
      row: null,
      group: folder,
      files: files.map((f) => f.row),
    });
    files.forEach(({ file, row }, index) =>
      nodes.push({
        key: `${folder}/${file}#${index}`,
        depth: 1,
        label: file,
        folder: false,
        row,
        group: folder,
        files: [],
      })
    );
  }
  loose.forEach(({ file, row }, index) =>
    nodes.push({
      key: `#${file}#${index}`,
      depth: 0,
      label: file,
      folder: row.name.endsWith('/'),
      row,
      group: '',
      files: [],
    })
  );
  return nodes;
}
