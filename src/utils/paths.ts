/** Pure helpers shared by the app and scripts/build_clade_pages.ts. */

/** Full root-first lineage per clade: the data keeps only the last ten steps, so follow the index upward. */
export function buildPaths(lookup: { clade: string; ancestors: string[] }[]): Map<string, string[]> {
  const byClade = new Map(lookup.map((c) => [c.clade, c]));
  const out = new Map<string, string[]>();
  for (const c of lookup) {
    let chain = c.ancestors.at(-1) === c.clade ? [...c.ancestors] : [...c.ancestors, c.clade];
    for (let guard = 0; guard < 20; guard++) {
      const seen = new Set(chain);
      const add = (byClade.get(chain[0])?.ancestors ?? []).filter((a) => !seen.has(a));
      if (!add.length) break;
      chain = [...add, ...chain];
    }
    const root = chain.indexOf('A-PR2921');
    out.set(c.clade, root > 0 ? chain.slice(root) : chain);
  }
  return out;
}

/** "R-M222 (U\u00ed N\u00e9ill / Connachta)" -> "U\u00ed N\u00e9ill / Connachta" */
export function cladeNickname(label: string): string | undefined {
  return /\((.+)\)\s*$/.exec(label)?.[1];
}
