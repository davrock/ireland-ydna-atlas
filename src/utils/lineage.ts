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
  a?: string | null;
  b?: string | null;
  sample?: string | null;
}

/** Accepts ?tab=&clade=, the Ireland atlas's old #tab=&clade=, and the R-S1194 atlas's old #phylo links. */
export function parseUrlState(search: string, hash: string): UrlState {
  const q = new URLSearchParams(search);
  const rawHash = hash.replace(/^#/, '');
  const h = new URLSearchParams(rawHash.includes('=') ? rawHash : rawHash ? `tab=${rawHash}` : '');
  const via = q.get('via');
  const out: UrlState = {
    tab: q.get('tab') || h.get('tab'),
    clade: q.get('clade') || h.get('clade'),
    via: via ? via.split(',').filter(Boolean).slice(0, 40) : [],
  };
  const a = q.get('a') || h.get('a');
  const b = q.get('b') || h.get('b');
  const sample = q.get('sample') || h.get('sample');
  if (a) out.a = a;
  if (b) out.b = b;
  if (sample) out.sample = sample;
  return out;
}

export function buildQuery(
  tab: string | null,
  clade: string | null,
  via: string[] = [],
  extra?: { a?: string | null; b?: string | null; sample?: string | null },
): string {
  const parts: string[] = [];
  if (tab) parts.push(`tab=${encodeURIComponent(tab)}`);
  if (clade) parts.push(`clade=${encodeURIComponent(clade)}`);
  if (via.length) parts.push(`via=${via.map(encodeURIComponent).join(',')}`);
  if (extra?.a) parts.push(`a=${encodeURIComponent(extra.a)}`);
  if (extra?.b) parts.push(`b=${encodeURIComponent(extra.b)}`);
  if (extra?.sample) parts.push(`sample=${encodeURIComponent(extra.sample)}`);
  return parts.length ? `?${parts.join('&')}` : '';
}

export type MrcaRelationship = 'SAME_CLADE' | 'A_IS_ANCESTOR' | 'B_IS_ANCESTOR' | 'BRANCHING';

export interface MrcaNodeInfo {
  clade: string;
  tmrca_mean: number | null;
  formed_mean?: number | null;
  testers?: number;
}

export interface MrcaDivergenceResult<N extends MrcaNodeInfo = MrcaNodeInfo> {
  cladeA: string;
  cladeB: string;
  mrca: string;
  mrcaNode: N | null;
  pathA: string[];
  pathB: string[];
  pathFromMrcaToA: string[];
  pathFromMrcaToB: string[];
  relationship: MrcaRelationship;
  divergenceYbp: number | null;
  tmrcaMean: number | null;
  generations: number | null;
  tmrcaDiffYrs: number | null;
}

/**
 * Compute deepest shared ancestor (MRCA), divergence age (~30 yrs/gen), and parallel lineage paths
 * between any two clades in a dataset. Handles sibling divergence, direct ancestor-descendant, and identical clades.
 */
export function computeMrcaDivergence<N extends MrcaNodeInfo>(
  cladeA: string,
  cladeB: string,
  pathOf: (clade: string) => string[],
  nodeOf: (clade: string) => N | undefined,
  refYear = 2026,
): MrcaDivergenceResult<N> | null {
  const rawA = pathOf(cladeA);
  const rawB = pathOf(cladeB);
  const pathA = rawA.length ? orientRootFirst(rawA, cladeA) : [];
  const pathB = rawB.length ? orientRootFirst(rawB, cladeB) : [];
  if (!pathA.length || !pathB.length) return null;

  let mrcaIdxA = -1;
  let mrcaIdxB = -1;
  const minLen = Math.min(pathA.length, pathB.length);
  for (let i = 0; i < minLen; i++) {
    if (pathA[i] === pathB[i]) {
      mrcaIdxA = i;
      mrcaIdxB = i;
    } else {
      break;
    }
  }
  if (mrcaIdxA < 0) {
    const idxB = new Map(pathB.map((c, j) => [c, j]));
    for (let i = pathA.length - 1; i >= 0; i--) {
      const j = idxB.get(pathA[i]);
      if (j !== undefined) {
        mrcaIdxA = i;
        mrcaIdxB = j;
        break;
      }
    }
  }
  if (mrcaIdxA < 0 || mrcaIdxB < 0) return null;

  const mrca = pathA[mrcaIdxA];
  const mrcaNode = nodeOf(mrca) ?? null;
  const nodeA = nodeOf(cladeA);
  const nodeB = nodeOf(cladeB);
  const tmrcaMean = mrcaNode?.tmrca_mean ?? null;
  const divergenceYbp =
    tmrcaMean !== null && Number.isFinite(tmrcaMean) ? Math.max(0, Math.round(refYear - tmrcaMean)) : null;
  const generations = divergenceYbp !== null ? Math.max(1, Math.round(divergenceYbp / 30)) : null;
  const tmrcaDiffYrs =
    nodeA?.tmrca_mean !== null &&
    nodeA?.tmrca_mean !== undefined &&
    Number.isFinite(nodeA.tmrca_mean) &&
    nodeB?.tmrca_mean !== null &&
    nodeB?.tmrca_mean !== undefined &&
    Number.isFinite(nodeB.tmrca_mean)
      ? Math.round(Math.abs(nodeA.tmrca_mean - nodeB.tmrca_mean))
      : null;

  const relationship: MrcaRelationship =
    cladeA === cladeB
      ? 'SAME_CLADE'
      : mrca === cladeA
        ? 'A_IS_ANCESTOR'
        : mrca === cladeB
          ? 'B_IS_ANCESTOR'
          : 'BRANCHING';

  return {
    cladeA,
    cladeB,
    mrca,
    mrcaNode,
    pathA,
    pathB,
    pathFromMrcaToA: pathA.slice(mrcaIdxA),
    pathFromMrcaToB: pathB.slice(mrcaIdxB),
    relationship,
    divergenceYbp,
    tmrcaMean,
    generations,
    tmrcaDiffYrs,
  };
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

/** Pick a non-identical default partner for MRCA comparison when only Clade A is provided. */
export function selectDefaultPartner(cladeA: string, defaultA: string, defaultB: string): string {
  const cleanA = cladeA.trim().toLowerCase();
  if (cleanA && cleanA === defaultB.trim().toLowerCase()) return defaultA;
  return defaultB;
}

/** RFC 4180 CSV cell formatter with Excel formula-injection neutralization. */
export function csvCell(value: string | number | boolean | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** Builds a UTF-8 RFC 4180 CSV string with LF line endings and a trailing newline. */
export function buildCsv(headers: string[], rows: (string | number | boolean | null | undefined)[][]): string {
  return [headers.map(csvCell).join(','), ...rows.map((r) => r.map(csvCell).join(','))].join('\n') + '\n';
}

export interface AggregateJsonMeta {
  atlas: string;
  discoverVersion: string;
  snapshotDate: string;
  url: string;
  scope: string;
}

/** Wraps aggregate research data with standardized zero-PII provenance metadata. */
export function buildAggregateJson(meta: AggregateJsonMeta, data: unknown): Record<string, unknown> {
  return {
    _provenance: {
      atlas: meta.atlas,
      discover_version: meta.discoverVersion,
      snapshot_date: meta.snapshotDate,
      url: meta.url,
      scope: meta.scope,
      zero_pii: true,
      non_affiliation: 'Independent community visualization; not affiliated with FamilyTreeDNA / Gene by Gene, Ltd.',
    },
    data,
  };
}

export interface AncientInsightSample {
  code: string;
  name: string;
  haplogroup: string;
  groupKey: string;
  groupLabel: string;
  color: string;
  year_mean: number | null;
  country?: string | null;
  site?: string | null;
  culture?: string | null;
  mtdna?: string | null;
  lat?: number | null;
  lon?: number | null;
  ancestors?: string[];
  mrca?: string;
}

export interface AncientSiteSummary {
  siteKey: string;
  site: string;
  country: string;
  totalSamples: number;
  distinctGroups: number;
  distinctHaplogroups: number;
  minYear: number | null;
  maxYear: number | null;
  groups: { key: string; label: string; color: string; count: number }[];
  cultures: string[];
  mtdnaCount: number;
  geocodedSampleCode: string;
  sampleCodes: string[];
  topCompareClades: string[];
}

const UNKNOWN_SITE_RE = /^(unknown|n\/a|na|none|—|-|\?)$/i;

function normalizeSitePart(val: string | null | undefined): string {
  return (val ?? '').trim();
}

export function resolveNearestCladeForBurial(
  sample: { haplogroup: string; mrca?: string; ancestors?: string[] },
  availableClades: Set<string>,
): string | null {
  if (sample.haplogroup && availableClades.has(sample.haplogroup)) return sample.haplogroup;
  if (sample.mrca && availableClades.has(sample.mrca)) return sample.mrca;
  if (sample.ancestors && sample.ancestors.length) {
    const chain = orientRootFirst(sample.ancestors, sample.haplogroup);
    for (let i = chain.length - 1; i >= 0; i--) {
      if (availableClades.has(chain[i])) return chain[i];
    }
  }
  return null;
}

/**
 * Groups ancient DNA burials by archaeological (site, country) to surface multi-burial
 * and multi-clade cemeteries, co-occurrence breakdowns, and MRCA comparison pairs.
 */
export function analyzeAncientSites(
  samples: AncientInsightSample[],
  opts: { minSamples?: number; multiCladeOnly?: boolean; limit?: number; availableClades?: Set<string> } = {},
): AncientSiteSummary[] {
  const minSamples = opts.minSamples ?? 2;
  const multiCladeOnly = opts.multiCladeOnly ?? false;
  const limit = opts.limit ?? 24;
  const available = opts.availableClades;

  const grouped = new Map<string, { site: string; country: string; items: AncientInsightSample[] }>();
  for (const s of samples) {
    const site = normalizeSitePart(s.site);
    if (!site || UNKNOWN_SITE_RE.test(site)) continue;
    const country = normalizeSitePart(s.country) || 'Unspecified';
    const key = `${site.toLowerCase()}||${country.toLowerCase()}`;
    let bucket = grouped.get(key);
    if (!bucket) {
      bucket = { site, country, items: [] };
      grouped.set(key, bucket);
    }
    bucket.items.push(s);
  }

  const out: AncientSiteSummary[] = [];
  for (const [siteKey, { site, country, items }] of grouped) {
    if (items.length < minSamples) continue;
    const sorted = [...items].sort((a, b) => (a.year_mean ?? 99999) - (b.year_mean ?? 99999));

    const groupCounts = new Map<string, { key: string; label: string; color: string; count: number }>();
    const hgs = new Set<string>();
    const cultCounts = new Map<string, number>();
    const mtdnas = new Set<string>();
    const years: number[] = [];
    const compareCounts = new Map<string, number>();

    for (const s of sorted) {
      if (s.haplogroup) hgs.add(s.haplogroup);
      if (s.year_mean !== null && Number.isFinite(s.year_mean)) years.push(s.year_mean);
      const gk = s.groupKey || s.haplogroup || 'Other';
      const existing = groupCounts.get(gk);
      if (existing) existing.count += 1;
      else groupCounts.set(gk, { key: gk, label: s.groupLabel || gk, color: s.color || '#64748b', count: 1 });
      const cult = normalizeSitePart(s.culture);
      if (cult && !UNKNOWN_SITE_RE.test(cult)) cultCounts.set(cult, (cultCounts.get(cult) ?? 0) + 1);
      const mt = normalizeSitePart(s.mtdna);
      if (mt && !UNKNOWN_SITE_RE.test(mt)) mtdnas.add(mt);

      let cmpKey: string | null = null;
      if (available) {
        if (available.has(s.groupKey)) cmpKey = s.groupKey;
        else cmpKey = resolveNearestCladeForBurial(s, available);
      } else if (s.groupKey) {
        cmpKey = s.groupKey;
      } else if (s.haplogroup) {
        cmpKey = s.haplogroup;
      }
      if (cmpKey) compareCounts.set(cmpKey, (compareCounts.get(cmpKey) ?? 0) + 1);
    }

    const groups = [...groupCounts.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
    if (multiCladeOnly && hgs.size < 2 && groups.length < 2) continue;

    const cultures = [...cultCounts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 3)
      .map(([c]) => c);

    const geoSample = sorted.find(
      (s) => typeof s.lat === 'number' && Number.isFinite(s.lat) && typeof s.lon === 'number' && Number.isFinite(s.lon),
    );
    const topCompareClades = [...compareCounts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 2)
      .map(([c]) => c);

    out.push({
      siteKey,
      site,
      country,
      totalSamples: sorted.length,
      distinctGroups: groups.length,
      distinctHaplogroups: hgs.size,
      minYear: years.length ? Math.min(...years) : null,
      maxYear: years.length ? Math.max(...years) : null,
      groups,
      cultures,
      mtdnaCount: mtdnas.size,
      geocodedSampleCode: (geoSample ?? sorted[0]).code,
      sampleCodes: sorted.map((s) => s.code),
      topCompareClades,
    });
  }

  out.sort(
    (a, b) =>
      b.totalSamples - a.totalSamples ||
      b.distinctGroups - a.distinctGroups ||
      b.distinctHaplogroups - a.distinctHaplogroups ||
      a.site.localeCompare(b.site),
  );
  return out.slice(0, limit);
}

export interface AncientEraBucket {
  id: 'paleolithic' | 'mesolithic' | 'neolithic' | 'bronze' | 'iron' | 'medieval';
  label: string;
  count: number;
  jumpYear: number;
  minYear: number;
  maxYear: number;
  topGroupLabel: string;
  topGroupColor: string;
}

const ERA_DEFS: { id: AncientEraBucket['id']; label: string; min: number; max: number; jumpYear: number }[] = [
  { id: 'paleolithic', label: 'Paleolithic', min: -Infinity, max: -10000, jumpYear: -10000 },
  { id: 'mesolithic', label: 'Mesolithic', min: -10000, max: -4000, jumpYear: -4000 },
  { id: 'neolithic', label: 'Neolithic', min: -4000, max: -2500, jumpYear: -2500 },
  { id: 'bronze', label: 'Bronze Age', min: -2500, max: -800, jumpYear: -800 },
  { id: 'iron', label: 'Iron Age', min: -800, max: 400, jumpYear: 400 },
  { id: 'medieval', label: 'Medieval & Later', min: 400, max: Infinity, jumpYear: 1600 },
];

/** Bins dated ancient burials into 6 archaeological eras with dominant Y-DNA lineage labels. */
export function summarizeAncientEras(samples: AncientInsightSample[]): AncientEraBucket[] {
  const buckets = new Map<AncientEraBucket['id'], AncientInsightSample[]>();
  for (const s of samples) {
    if (s.year_mean === null || !Number.isFinite(s.year_mean)) continue;
    const def = ERA_DEFS.find((d) => s.year_mean! > d.min && s.year_mean! <= d.max);
    if (!def) continue;
    let arr = buckets.get(def.id);
    if (!arr) {
      arr = [];
      buckets.set(def.id, arr);
    }
    arr.push(s);
  }

  const out: AncientEraBucket[] = [];
  for (const def of ERA_DEFS) {
    const arr = buckets.get(def.id);
    if (!arr || !arr.length) continue;
    const counts = new Map<string, { label: string; color: string; count: number }>();
    let minY = Infinity;
    let maxY = -Infinity;
    for (const s of arr) {
      const y = s.year_mean!;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      const gk = s.groupKey || s.haplogroup;
      const prev = counts.get(gk);
      if (prev) prev.count += 1;
      else counts.set(gk, { label: s.groupLabel || gk, color: s.color || '#64748b', count: 1 });
    }
    const top = [...counts.values()].sort((a, b) => b.count - a.count)[0];
    out.push({
      id: def.id,
      label: def.label,
      count: arr.length,
      jumpYear: def.jumpYear,
      minYear: minY,
      maxYear: maxY,
      topGroupLabel: top ? top.label : '—',
      topGroupColor: top ? top.color : '#64748b',
    });
  }
  return out;
}

export interface UniversalSearchBurial {
  code: string;
  name: string;
  haplogroup: string;
  year_mean: number | null;
  country?: string | null;
  site?: string | null;
  culture?: string | null;
  mtdna?: string | null;
}

export interface UniversalSearchCountry {
  country: string;
  topClade?: string;
  testers?: number;
}

export interface UniversalSearchResults<
  C extends { clade: string },
  B extends UniversalSearchBurial,
  G extends UniversalSearchCountry,
> {
  clades: C[];
  burials: B[];
  countries: G[];
}

/**
 * Categorized instant search across SNPs/clades (with optional alias canonicalization),
 * ancient DNA burials (ID, name, site, culture, country, haplogroup, mtDNA), and countries.
 */
export function matchUniversalSearch<
  C extends { clade: string },
  B extends UniversalSearchBurial,
  G extends UniversalSearchCountry,
>(
  query: string,
  clades: C[],
  burials: B[],
  countries: G[],
  aliasCanonical?: string | null,
  limits: { clades?: number; burials?: number; countries?: number } = {},
): UniversalSearchResults<C, B, G> {
  const q = query.trim().toLowerCase();
  if (!q) return { clades: [], burials: [], countries: [] };

  const cladeLim = limits.clades ?? 6;
  const burialLim = limits.burials ?? 5;
  const countryLim = limits.countries ?? 4;

  const cladeHits = matchClades(clades, aliasCanonical || q, cladeLim);

  const burialExact: B[] = [];
  const burialPrefix: B[] = [];
  const burialSub: B[] = [];
  for (const b of burials) {
    const codeL = b.code.toLowerCase();
    const nameL = b.name.toLowerCase();
    const siteL = (b.site || '').toLowerCase();
    const cultL = (b.culture || '').toLowerCase();
    const countryL = (b.country || '').toLowerCase();
    const hgL = b.haplogroup.toLowerCase();
    const mtL = (b.mtdna || '').toLowerCase();
    if (codeL === q || nameL === q) {
      burialExact.push(b);
    } else if (
      codeL.startsWith(q) ||
      nameL.startsWith(q) ||
      siteL.startsWith(q) ||
      cultL.startsWith(q)
    ) {
      burialPrefix.push(b);
    } else if (
      q.length >= 2 &&
      (codeL.includes(q) ||
        nameL.includes(q) ||
        siteL.includes(q) ||
        cultL.includes(q) ||
        countryL.includes(q) ||
        hgL === q ||
        mtL === q)
    ) {
      burialSub.push(b);
    }
  }
  const sortOldest = (x: B, y: B) => (x.year_mean ?? 9999) - (y.year_mean ?? 9999);
  burialPrefix.sort(sortOldest);
  burialSub.sort(sortOldest);
  const burialHits = [...burialExact, ...burialPrefix, ...burialSub].slice(0, burialLim);

  const countryExact: G[] = [];
  const countryPrefix: G[] = [];
  for (const g of countries) {
    const cL = g.country.toLowerCase();
    if (cL === q) countryExact.push(g);
    else if (q.length >= 2 && cL.startsWith(q)) countryPrefix.push(g);
  }
  const countryHits = [...countryExact, ...countryPrefix].slice(0, countryLim);

  return { clades: cladeHits, burials: burialHits, countries: countryHits };
}
