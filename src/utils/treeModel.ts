/**
 * Turns the Ireland lookup into the tree the zoomable family-tree wheel draws.
 *
 * The lookup holds 1,131 branches, many of them single steps on a long line (A-PR2921 to R-L21 alone is 33 steps).
 * Drawn one ring per step, most rings would be the same full circle with a new name. So a step with exactly one
 * branch below it is folded into that branch, unless it is a named branch people look for (`keep`). Each ring of
 * the wheel is then a real split. Nothing is lost: the folded steps are kept per wedge for the detail panel.
 */

export interface TreeInput {
  clade: string;
  parent: string | null;
  ie_count: number;
}

export interface TreeModel {
  /** The wedge at the centre when the wheel is fully zoomed out. */
  root: string;
  /** Every clade drawn as a wedge. */
  shown: Set<string>;
  /** Drawn parent of each drawn clade except the root. */
  parentOf: Map<string, string>;
  /** Drawn children of each drawn clade, largest first. */
  childrenOf: Map<string, string[]>;
  /** Single-line steps folded between a wedge and its drawn parent, root first. */
  folded: Map<string, string[]>;
  /** Testers who sit at the wedge itself (no deeper branch in the atlas), so wedge sizes add up to its count. */
  ownWeight: Map<string, number>;
  /** The wedge that stands for any clade in the tree (a folded step maps to the branch it was folded into). */
  wedgeOf: (clade: string) => string | undefined;
}

export function buildTreeModel<T extends TreeInput>(
  lookup: T[],
  pathOf: (clade: string) => string[] | undefined,
  keep: Set<string>,
  rootClade = 'A-PR2921',
): TreeModel {
  const by = new Map(lookup.map((c) => [c.clade, c]));
  if (!by.has(rootClade)) throw new Error(`buildTreeModel: ${rootClade} is not in the lookup`);

  // A branch whose parent is missing from the lookup hangs from its nearest ancestor that is present.
  const rawParent = new Map<string, string>();
  for (const c of lookup) {
    if (c.clade === rootClade) continue;
    let p: string | undefined = c.parent && by.has(c.parent) ? c.parent : undefined;
    if (!p) {
      const path = pathOf(c.clade) ?? [];
      for (let i = path.length - 2; i >= 0; i--) {
        if (by.has(path[i]) && path[i] !== c.clade) {
          p = path[i];
          break;
        }
      }
    }
    if (p) rawParent.set(c.clade, p);
  }

  const rawKids = new Map<string, string[]>();
  for (const [c, p] of rawParent) {
    const list = rawKids.get(p);
    if (list) list.push(c);
    else rawKids.set(p, [c]);
  }

  // Only branches that reach the root take part (the lookup has a couple of fragments with no known ancestor).
  const inTree = new Set<string>();
  const stack = [rootClade];
  while (stack.length) {
    const c = stack.pop()!;
    if (inTree.has(c)) continue;
    inTree.add(c);
    for (const k of rawKids.get(c) ?? []) stack.push(k);
  }

  const kidsOf = (c: string) => (rawKids.get(c) ?? []).filter((k) => inTree.has(k));
  const isShown = (c: string) => keep.has(c) || kidsOf(c).length !== 1;

  // Start the wheel at the first real split below the root.
  let root = rootClade;
  while (!isShown(root)) root = kidsOf(root)[0];

  const shown = new Set<string>();
  const parentOf = new Map<string, string>();
  const folded = new Map<string, string[]>();
  const walk = (c: string, drawnParent: string | null, between: string[]) => {
    if (c === root || isShown(c)) {
      shown.add(c);
      if (drawnParent) {
        parentOf.set(c, drawnParent);
        if (between.length) folded.set(c, between);
      }
      for (const k of kidsOf(c)) walk(k, c, []);
    } else {
      for (const k of kidsOf(c)) walk(k, drawnParent, [...between, c]);
    }
  };
  walk(root, null, []);

  const count = (c: string) => Math.max(0, by.get(c)?.ie_count ?? 0);
  const childrenOf = new Map<string, string[]>();
  for (const [c, p] of parentOf) {
    const list = childrenOf.get(p);
    if (list) list.push(c);
    else childrenOf.set(p, [c]);
  }
  for (const list of childrenOf.values()) list.sort((a, b) => count(b) - count(a) || a.localeCompare(b));

  const ownWeight = new Map<string, number>();
  for (const c of shown) {
    const kids = childrenOf.get(c) ?? [];
    const own = count(c) - kids.reduce((s, k) => s + count(k), 0);
    ownWeight.set(c, kids.length ? Math.max(0, own) : Math.max(1, count(c)));
  }

  const wedgeOf = (clade: string): string | undefined => {
    if (!inTree.has(clade)) return undefined;
    let c = clade;
    // Steps above the wheel's centre stand for the centre; folded steps stand for the branch below them.
    if (!shown.has(c) && pathOf(root)?.includes(c)) return root;
    for (let guard = 0; guard < 200 && !shown.has(c); guard++) c = kidsOf(c)[0];
    return shown.has(c) ? c : undefined;
  };

  return { root, shown, parentOf, childrenOf, folded, ownWeight, wedgeOf };
}
