/**
 * SHARED ACROSS ALL FOUR ATLASES. Canonical copy: ydna-world-atlas. Run scripts/sync_suite.sh after editing.
 * Pure lineage + URL helpers (no DOM), covered by tests/lineage.test.ts.
 */

export type AtlasId = 'world' | 'r1b' | 'ireland' | 's1194';

export interface LineageSample {
  name: string;
  code: string;
  haplogroup: string;
  ancestors?: string[];
  mrca?: string;
  year_mean: number | null;
  country?: string | null;
}

/** Order a chain root -> leaf. Data files disagree on direction, and some chains are cut short of the root,
 *  so orientation is decided by where the leaf sits, never by looking for the root. */
export function orientRootFirst(chain: string[], leaf: string): string[] {
  return chain.length > 1 && chain[0] === leaf ? [...chain].reverse() : [...chain];
}

/** Extend a truncated root-first chain upward using the atlas's own clade index. */
export function completeChain(rootFirst: string[], fullPathOf: (clade: string) => string[] | undefined): string[] {
  const above = rootFirst.length ? fullPathOf(rootFirst[0]) : undefined;
  return above && above.length > 1 ? [...above.slice(0, -1), ...rootFirst] : rootFirst;
}

/** Burials sharing the most recent (deepest) possible ancestor with the given root-first path. */
export function findNearestBurials<T extends LineageSample>(
  path: string[],
  samples: T[],
  fullPathOf: (clade: string) => string[] | undefined,
  limit = 4,
): { shared: string; samples: T[]; total: number } | null {
  const depthOf = new Map(path.map((c, i) => [c, i]));
  let best = -1;
  let hits: T[] = [];
  for (const s of samples) {
    const own = s.ancestors?.length ? s.ancestors : [s.mrca || s.haplogroup];
    const chain = completeChain(orientRootFirst(own, s.haplogroup), fullPathOf);
    let depth = -1;
    for (const c of chain) depth = Math.max(depth, depthOf.get(c) ?? -1);
    if (depth < 0 || depth < best) continue;
    if (depth > best) {
      best = depth;
      hits = [];
    }
    hits.push(s);
  }
  if (best < 0) return null;
  const sorted = [...hits].sort((a, b) => (a.year_mean ?? 9999) - (b.year_mean ?? 9999));
  return { shared: path[best], samples: sorted.slice(0, limit), total: hits.length };
}

export interface UrlState {
  tab: string | null;
  clade: string | null;
  /** Ancestors (leaf -> root) passed along so a smaller atlas can fall back to one it does contain. */
  via: string[];
}

/** Accepts ?tab=&clade=, the Ireland atlas's old #tab=&clade=, and the R-S1194 atlas's old #phylo links. */
export function parseUrlState(search: string, hash: string): UrlState {
  const q = new URLSearchParams(search);
  const rawHash = hash.replace(/^#/, '');
  const h = new URLSearchParams(rawHash.includes('=') ? rawHash : rawHash ? `tab=${rawHash}` : '');
  const via = q.get('via');
  return {
    tab: q.get('tab') || h.get('tab'),
    clade: q.get('clade') || h.get('clade'),
    via: via ? via.split(',').filter(Boolean).slice(0, 40) : [],
  };
}

export function buildQuery(tab: string | null, clade: string | null, via: string[] = []): string {
  const parts: string[] = [];
  if (tab) parts.push(`tab=${encodeURIComponent(tab)}`);
  if (clade) parts.push(`clade=${encodeURIComponent(clade)}`);
  if (via.length) parts.push(`via=${via.map(encodeURIComponent).join(',')}`);
  return parts.length ? `?${parts.join('&')}` : '';
}

/** R-M222, M222, FT60493 and BT-M42 look like SNPs. Surnames do not. */
export function looksLikeSnp(q: string): boolean {
  return /^([a-z]{1,5}-)?[a-z]{1,5}\d+(_\d+)?$/i.test(q.trim());
}

/** Exact SNP match first, then prefix. Mid-string hits are excluded: "S116" must never suggest R-CTS11638. */
export function matchClades<T extends { clade: string }>(all: T[], query: string, limit = 8): T[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const snp = (c: string) => c.toLowerCase().replace(/^[a-z]+-/, '');
  const exact: T[] = [];
  const prefix: T[] = [];
  for (const c of all) {
    const full = c.clade.toLowerCase();
    if (full === q || snp(c.clade) === q) exact.push(c);
    else if (full.startsWith(q) || snp(c.clade).startsWith(q)) prefix.push(c);
  }
  return [...exact, ...prefix].slice(0, limit);
}
