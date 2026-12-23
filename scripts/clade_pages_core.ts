/**
 * SHARED ACROSS ALL FOUR ATLASES. Canonical copy: ydna-world-atlas. Run scripts/sync_suite.sh after editing.
 * Generates rich, self-contained static HTML pages (dist/clade/<CLADE>/index.html), a shared stylesheet
 * (dist/clade/clade.css), an A–Z / branch-grouped directory (dist/clade/index.html), and dist/sitemap.xml
 * for every subclade in an atlas dataset. Zero PII: only aggregate counts and published ancient DNA records.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import {
  PALEOCLIMATE_HORIZONS,
  SNP_ALIASES,
  getAncientCitation,
  yfullUrl,
} from '../src/utils/editorialAtlas.ts';
import { orientRootFirst, type AtlasId, type LineageSample } from '../src/utils/lineage.ts';

export interface AtlasPageConfig {
  atlasId: AtlasId;
  siteUrl: string;
  atlasTitle: string;
  atlasShort: string;
  rootClade: string;
  discoverVersion: string;
  generatedDate: string;
  totalTesters: number;
  totalTestersLabel: string;
  primaryMetricLabel: string;
  footerHtml: string;
  groupBy: 'prefix' | 'majorClade';
  accentLight?: string;
  accentDark?: string;
  accentSoftLight?: string;
  accentSoftDark?: string;
  includePosterInSitemap?: boolean;
}

export interface CladeCountryRow {
  country: string;
  count: number;
  prevalencePct: number | null;
  ciLow?: number | null;
  ciHigh?: number | null;
  shareOfKnownPct?: number | null;
  estLivingMen?: number | null;
  enrichment?: number | null;
  enrichmentLabel?: string;
  isDiaspora?: boolean;
}

export interface CladeAncientSample extends LineageSample {
  site?: string | null;
  culture?: string | null;
  time_period?: string | null;
  mtdna?: string | null;
  pub?: string | null;
  doi?: string | null;
  c14_date?: string | null;
  date_method?: string | null;
  discover_url?: string | null;
  color?: string | null;
}

export interface CladePageModel {
  clade: string;
  parent: string | null;
  title?: string;
  subtitle?: string;
  groupLabel: string;
  groupColor: string;
  majorClade?: string;
  majorCladeLabel?: string;
  isMajorClade?: boolean;
  isStarburst?: boolean;
  isBottleneck?: boolean;
  testers: number;
  testersLabel: string;
  secondaryTesters?: { value: string; label: string };
  shareStat?: { value: string; label: string };
  formedMean: number | null;
  tmrcaMean: number | null;
  tmrcaOldest?: number | null;
  tmrcaYoungest?: number | null;
  bottleneckYrs: number | null;
  variantsCount?: number | null;
  childCount: number;
  depth?: number;
  ancestors: string[];
  countries: { ofClade: string; isInherited: boolean; rows: CladeCountryRow[] } | null;
  projects?: { name: string; url: string; scope?: string; summary?: string }[];
  extraKpis?: { value: string; label: string }[];
  extraAction?: { label: string; href: string };
  deepAtlasUrl?: string | null;
  discoverUrl: string;
}

export interface BurialMatch<T extends LineageSample> {
  shared: string;
  samples: T[];
  total: number;
}

export interface BurialIndex<T extends LineageSample> {
  nearest: (path: string[], limit?: number) => BurialMatch<T> | null;
}

export interface SuiteAtlasMeta {
  id: AtlasId;
  slug: string;
  short: string;
  blurb: string;
}

const SUITE_ATLASES: SuiteAtlasMeta[] = [
  { id: 'world', slug: 'ydna-world-atlas', short: 'World', blurb: 'every major haplogroup' },
  { id: 'r1b', slug: 'r1b-macro-atlas', short: 'R1b', blurb: 'the main R1b branches' },
  { id: 'ireland', slug: 'ireland-ydna-atlas', short: 'Ireland', blurb: 'Irish counts and projects to join' },
  { id: 's1194', slug: 'r-s1194-atlas', short: 'R-S1194', blurb: 'every R-S1194 branch' },
];

export function isSafeCladeName(clade: string): boolean {
  if (!clade || clade.includes('..')) return false;
  return /^[A-Za-z0-9](?:[A-Za-z0-9_.-]*[A-Za-z0-9])?$/.test(clade);
}

export function esc(s: string): string {
  return s.replace(/[&<>"']/g, (ch) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!,
  );
}

export function escJsonLd(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c');
}

export function fmtYear(y: number | null | undefined): string {
  if (y === null || y === undefined || !Number.isFinite(y)) return 'undated';
  const r = Math.round(y);
  if (r < 0) return `${Math.abs(r).toLocaleString('en')} BCE`;
  return `${r.toLocaleString('en')} CE`;
}

export function fmtYearShort(y: number): string {
  const r = Math.round(y);
  const abs = Math.abs(r);
  if (abs >= 10000) return `${(abs / 1000).toFixed(abs % 1000 === 0 ? 0 : 1)}k ${r < 0 ? 'BCE' : 'CE'}`;
  return `${abs.toLocaleString('en')} ${r < 0 ? 'BCE' : 'CE'}`;
}

export function fmtPct(p: number | null | undefined): string {
  if (p === null || p === undefined || !Number.isFinite(p)) return '—';
  if (p >= 10) return `${p.toFixed(1)}%`;
  if (p >= 1) return `${p.toFixed(1)}%`;
  if (p >= 0.01) return `${p.toFixed(2)}%`;
  if (p > 0) return '<0.01%';
  return '0%';
}

export function fmtCompact(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1)}M`;
  if (n >= 10_000) return `${(n / 1_000).toFixed(n >= 100_000 ? 0 : 1)}k`;
  return Math.round(n).toLocaleString('en');
}

export function cladeNickname(label: string | undefined): string | undefined {
  if (!label) return undefined;
  return /\((.+)\)\s*$/.exec(label)?.[1];
}

export function classifyEra(year: number | null | undefined): string {
  if (year === null || year === undefined || !Number.isFinite(year)) return 'Undated';
  if (year <= -10000) return 'Ice Age & Paleolithic';
  if (year <= -4000) return 'Mesolithic';
  if (year <= -2500) return 'Neolithic & Steppe';
  if (year <= -1500) return 'Bell Beaker & Early Bronze';
  if (year <= -500) return 'Later Bronze Age';
  if (year <= 400) return 'Iron Age & Roman';
  if (year <= 1000) return 'Early Medieval';
  return 'Medieval & Later';
}

/**
 * Normalize every clade's ancestor chain to root -> leaf, extend truncated chains upward via byClade,
 * and slice away pre-root labels (e.g. A0000 / A000-T) above A-PR2921 when present.
 */
export function buildFullPaths(
  items: { clade: string; ancestors: string[] }[],
  rootMarker = 'A-PR2921',
): Map<string, string[]> {
  const normalized = new Map<string, string[]>();
  for (const item of items) {
    const raw = item.ancestors.length ? orientRootFirst(item.ancestors, item.clade) : [item.clade];
    const chain = raw.at(-1) === item.clade ? raw : [...raw, item.clade];
    normalized.set(item.clade, chain);
  }
  const out = new Map<string, string[]>();
  for (const item of items) {
    let chain = [...(normalized.get(item.clade) ?? [item.clade])];
    for (let guard = 0; guard < 20; guard++) {
      const seen = new Set(chain);
      const above = (normalized.get(chain[0]) ?? []).filter((a) => !seen.has(a));
      if (!above.length) break;
      chain = [...above, ...chain];
    }
    const rootIdx = chain.indexOf(rootMarker);
    out.set(item.clade, rootIdx > 0 ? chain.slice(rootIdx) : chain);
  }
  return out;
}

/** Invert SNP_ALIASES into canonical clade -> sorted alias list (excluding the canonical SNP suffix itself). */
export function buildAliasMap(): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const [alias, canonical] of Object.entries(SNP_ALIASES)) {
    const canonSnp = canonical.toLowerCase().replace(/^[a-z]+-/, '');
    if (alias.toLowerCase() === canonSnp || alias.toLowerCase() === canonical.toLowerCase()) continue;
    const upper = alias.toUpperCase();
    const list = out.get(canonical) ?? [];
    if (!list.includes(upper)) list.push(upper);
    out.set(canonical, list);
  }
  for (const list of out.values()) list.sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  return out;
}

/**
 * O(S * D) precomputed index returning the same deepest shared clade, oldest-first order, and total count
 * as findNearestBurials() in src/utils/lineage.ts.
 */
export function buildBurialIndex<T extends LineageSample>(
  samples: T[],
  fullPathOf: (clade: string) => string[] | undefined,
): BurialIndex<T> {
  const buckets = new Map<string, T[]>();
  for (const s of samples) {
    const own = s.ancestors?.length ? s.ancestors : [s.mrca || s.haplogroup];
    const rootFirst = orientRootFirst(own, s.haplogroup);
    const above = rootFirst.length ? fullPathOf(rootFirst[0]) : undefined;
    const chain = above && above.length > 1 ? [...above.slice(0, -1), ...rootFirst] : rootFirst;
    const unique = new Set(chain);
    for (const clade of unique) {
      let arr = buckets.get(clade);
      if (!arr) {
        arr = [];
        buckets.set(clade, arr);
      }
      arr.push(s);
    }
  }
  for (const arr of buckets.values()) {
    arr.sort((a, b) => (a.year_mean ?? 9999) - (b.year_mean ?? 9999));
  }
  return {
    nearest(path: string[], limit = 8): BurialMatch<T> | null {
      for (let i = path.length - 1; i >= 0; i--) {
        const clade = path[i];
        const hits = buckets.get(clade);
        if (hits && hits.length > 0) {
          return {
            shared: clade,
            samples: hits.slice(0, limit),
            total: hits.length,
          };
        }
      }
      return null;
    },
  };
}

export function coversAtlas(id: AtlasId, path: string[]): boolean {
  if (id === 'world' || id === 'ireland') return true;
  if (id === 's1194') return path.includes('R-S1194');
  return (
    path.includes('R-M343') ||
    path.includes('R-M269') ||
    path.includes('R-L151') ||
    path.includes('R-P312') ||
    path.includes('R-L21') ||
    path.includes('R-S1194')
  );
}

export function otherAtlasLinks(
  currentAtlasId: AtlasId,
  clade: string,
  path: string[],
): { atlas: SuiteAtlasMeta; url: string }[] {
  const via = [...path]
    .reverse()
    .filter((c) => c !== clade)
    .slice(0, 25);
  const query = `?clade=${encodeURIComponent(clade)}${via.length ? `&via=${via.map(encodeURIComponent).join(',')}` : ''}`;
  return SUITE_ATLASES.filter((a) => a.id !== currentAtlasId && coversAtlas(a.id, path)).map((atlas) => ({
    atlas,
    url: `https://davrock.github.io/${atlas.slug}/${query}`,
  }));
}

export function buildStylesheet(config: AtlasPageConfig): string {
  const accentL = config.accentLight ?? '#1d4ed8';
  const accentD = config.accentDark ?? '#7da6ff';
  const softL = config.accentSoftLight ?? '#eff6ff';
  const softD = config.accentSoftDark ?? '#1f2b44';
  return `:root{color-scheme:light dark;--bg:#faf9f6;--surface:#ffffff;--surface-alt:#f4f3ef;--border:#e2e8f0;--border-strong:#cbd5e1;--ink:#0f172a;--ink-muted:#475569;--ink-faint:#5a6672;--accent:${accentL};--accent-soft:${softL};--warn-bg:#fef3c7;--warn-fg:#92400e;--warn-line:#f59e0b;--font-serif:Georgia,"Iowan Old Style","Palatino Linotype",serif;--font-sans:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;--font-mono:ui-monospace,SFMono-Regular,Menlo,monospace}
@media(prefers-color-scheme:dark){:root{--bg:#16181d;--surface:#1e2128;--surface-alt:#252932;--border:#2e3440;--border-strong:#3e4554;--ink:#e6e2da;--ink-muted:#b6b3aa;--ink-faint:#9a978f;--accent:${accentD};--accent-soft:${softD};--warn-bg:#382b12;--warn-fg:#fcd34d;--warn-line:#d97706}}
*,*::before,*::after{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.6 var(--font-sans);-webkit-font-smoothing:antialiased}
a{color:var(--accent);text-underline-offset:2px}
a:hover{text-decoration-thickness:2px}
code{font-family:var(--font-mono);font-size:.9em}
.suite-bar{background:var(--surface);border-bottom:1px solid var(--border);font-size:.82rem}
.suite-inner,.wrap{max-width:920px;margin:0 auto;padding:0 1.25rem}
.suite-inner{display:flex;align-items:center;justify-content:space-between;gap:.75rem;min-height:42px;flex-wrap:wrap;padding-block:.35rem}
.suite-links{display:flex;align-items:center;gap:.45rem;flex-wrap:wrap}
.suite-label{font-weight:700;color:var(--ink-faint);margin-right:.25rem}
.suite-links a,.suite-cur{padding:.2rem .5rem;border-radius:6px;text-decoration:none;white-space:nowrap}
.suite-links a{color:var(--ink-muted)}
.suite-links a:hover{background:var(--surface-alt);color:var(--ink)}
.suite-cur{background:var(--accent-soft);color:var(--accent);font-weight:600}
.crumbs{padding:1rem 0 .25rem;font-size:.85rem;color:var(--ink-muted);display:flex;flex-wrap:wrap;gap:.3rem;align-items:center}
.crumbs a{color:var(--ink-muted);text-decoration:none}
.crumbs a:hover{color:var(--accent);text-decoration:underline}
.hero{padding:.75rem 0 1.25rem;border-bottom:1px solid var(--border)}
.badges{display:flex;flex-wrap:wrap;gap:.4rem;margin-bottom:.6rem;align-items:center}
.badge{display:inline-flex;align-items:center;gap:.35rem;font-size:.76rem;font-weight:600;padding:.18rem .58rem;border-radius:999px;background:var(--surface-alt);color:var(--ink-muted);border:1px solid var(--border)}
.badge-dot{width:.5rem;height:.5rem;border-radius:50%;flex:none}
.badge-accent{background:var(--accent-soft);color:var(--accent);border-color:transparent}
.badge-warn{background:var(--warn-bg);color:var(--warn-fg);border-color:transparent}
h1{font:700 clamp(1.75rem,4vw,2.45rem)/1.15 var(--font-serif);margin:.15rem 0 .35rem;letter-spacing:-.015em}
h2{font:700 1.25rem/1.3 var(--font-serif);margin:0 0 .65rem}
h3{font:600 1rem/1.3 var(--font-sans);margin:0 0 .45rem}
.subtitle{margin:0 0 .4rem;font-size:1.05rem;color:var(--ink-muted)}
.aliases{margin:0 0 .65rem;font-size:.86rem;color:var(--ink-faint)}
.lead{margin:.4rem 0 1rem;max-width:74ch;font-size:1.02rem;line-height:1.62}
.actions{display:flex;flex-wrap:wrap;gap:.5rem;margin-top:.8rem}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:.35rem;min-height:40px;padding:.5rem .95rem;border-radius:8px;font:600 .9rem/1.2 var(--font-sans);text-decoration:none;border:1px solid var(--border-strong);background:var(--surface);color:var(--ink)}
.btn:hover{background:var(--surface-alt)}
.btn-primary{background:var(--accent);color:#fff;border-color:transparent}
@media(prefers-color-scheme:dark){.btn-primary{color:#0f172a}}
.btn-primary:hover{filter:brightness(1.06);background:var(--accent)}
.btn-ghost{background:transparent;border-color:var(--border);color:var(--accent)}
.kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:.65rem;margin:1.25rem 0}
.kpi{background:var(--surface);border:1px solid var(--border);border-radius:10px;padding:.75rem .9rem}
.kpi-val{font-size:1.22rem;font-weight:700;font-variant-numeric:tabular-nums;line-height:1.25;color:var(--ink)}
.kpi-lbl{font-size:.78rem;color:var(--ink-faint);margin-top:.15rem}
.panel{background:var(--surface);border:1px solid var(--border);border-radius:12px;padding:1.15rem 1.25rem;margin:1.1rem 0}
.panel-head{display:flex;justify-content:space-between;align-items:baseline;gap:.75rem;flex-wrap:wrap;margin-bottom:.6rem}
.panel-head h2{margin:0}
.muted{color:var(--ink-muted);font-size:.9rem}
.faint{color:var(--ink-faint);font-size:.82rem}
.note{background:var(--accent-soft);border-left:3px solid var(--accent);border-radius:6px;padding:.55rem .8rem;font-size:.88rem;margin:.6rem 0}
.note-warn{background:var(--warn-bg);color:var(--warn-fg);border-left:3px solid var(--warn-line)}
.svg-wrap{width:100%;overflow-x:auto;margin:.35rem 0 .25rem}
.svg-wrap svg{display:block;width:100%;height:auto;max-width:680px;font-family:var(--font-sans)}
.svg-bg{fill:var(--surface-alt)}
.svg-line{stroke:var(--border-strong)}
.svg-text{fill:var(--ink)}
.svg-muted{fill:var(--ink-faint)}
.svg-horizon{opacity:.22}
.scroll-x{overflow-x:auto;-webkit-overflow-scrolling:touch}
table{width:100%;border-collapse:collapse;font-size:.9rem}
th,td{padding:.48rem .55rem .48rem 0;border-bottom:1px solid var(--border);text-align:left;vertical-align:middle}
th{font-size:.78rem;text-transform:uppercase;letter-spacing:.03em;color:var(--ink-faint);font-weight:600}
td.num,th.num{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
tr:last-child td{border-bottom:none}
.bar-cell{width:30%;min-width:110px;padding-right:.75rem}
.bar-track{height:9px;background:var(--surface-alt);border-radius:5px;overflow:hidden}
.bar-fill{height:100%;border-radius:5px;background:var(--accent)}
.chain{font-family:var(--font-mono);font-size:.88rem;line-height:1.9;overflow-wrap:anywhere;margin:.2rem 0}
.chain a{text-decoration:none;padding:.08rem .28rem;border-radius:4px;background:var(--surface-alt)}
.chain a:hover{background:var(--accent-soft)}
.chain strong{padding:.08rem .32rem;border-radius:4px;background:var(--accent-soft);color:var(--accent)}
.chain .sep{color:var(--ink-faint);margin:0 .12rem}
details{margin-top:.55rem}
summary{cursor:pointer;color:var(--accent);font-weight:600;font-size:.88rem;min-height:28px}
.chips{display:flex;flex-wrap:wrap;gap:.4rem;margin-top:.4rem}
.chip{display:inline-flex;align-items:center;gap:.35rem;padding:.24rem .6rem;border-radius:999px;border:1px solid var(--border);background:var(--surface-alt);color:var(--ink);font-size:.84rem;text-decoration:none}
.chip:hover{border-color:var(--accent);color:var(--accent)}
.chip span{color:var(--ink-faint);font-variant-numeric:tabular-nums;font-size:.78rem}
.burial-list,.proj-list{list-style:none;margin:.5rem 0 0;padding:0}
.burial-list li,.proj-list li{padding:.65rem 0;border-bottom:1px solid var(--border)}
.burial-list li:last-child,.proj-list li:last-child{border-bottom:none}
.burial-top,.proj-top{display:flex;justify-content:space-between;align-items:baseline;gap:.75rem;flex-wrap:wrap}
.burial-meta{font-size:.85rem;color:var(--ink-muted);margin-top:.15rem}
.burial-cite{font-size:.8rem;color:var(--ink-faint);margin-top:.12rem}
.also-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:.65rem;margin-top:.45rem}
.also-card{display:block;padding:.7rem .85rem;border:1px solid var(--border);border-radius:8px;text-decoration:none;background:var(--surface-alt);color:var(--ink)}
.also-card:hover{border-color:var(--accent)}
.also-card strong{display:block;color:var(--accent);font-size:.94rem}
.also-card span{display:block;font-size:.82rem;color:var(--ink-muted);margin-top:.12rem}
.idx-controls{display:flex;flex-wrap:wrap;gap:.75rem;align-items:center;margin:1rem 0}
.idx-controls input[type="search"]{flex:1 1 260px;max-width:480px;min-height:44px;padding:.5rem .9rem;border:2px solid var(--accent);border-radius:9px;background:var(--surface);color:var(--ink);font:500 .98rem var(--font-sans)}
.idx-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(195px,1fr));gap:.42rem;list-style:none;margin:.5rem 0 0;padding:0}
.idx-grid a{display:flex;justify-content:space-between;align-items:baseline;gap:.4rem;padding:.36rem .58rem;border:1px solid var(--border);border-radius:7px;background:var(--surface);text-decoration:none;color:var(--ink);font-size:.86rem}
.idx-grid a:hover{border-color:var(--accent);background:var(--accent-soft)}
.idx-grid a strong{color:var(--accent);font-family:var(--font-mono);font-size:.84rem;overflow-wrap:anywhere}
.idx-grid a span{color:var(--ink-faint);font-size:.76rem;font-variant-numeric:tabular-nums;white-space:nowrap}
.idx-group{margin:1.5rem 0}
.idx-group[hidden],.idx-grid li[hidden]{display:none}
footer{margin-top:2.25rem;padding:1.2rem 0 2.5rem;border-top:1px solid var(--border);font-size:.82rem;color:var(--ink-faint)}
footer a{color:var(--accent)}
@media(max-width:640px){
  .suite-inner,.wrap{padding:0 .9rem}
  .panel{padding:.95rem}
  .actions .btn{flex:1 1 46%}
  .bar-cell{width:24%;min-width:72px}
  .kpis{grid-template-columns:repeat(2,minmax(0,1fr))}
}`;
}

function renderTimelineSvg(
  m: CladePageModel,
  parentTmrca: number | null,
): { svg: string; horizonNotes: string[] } {
  if (m.formedMean === null && m.tmrcaMean === null) return { svg: '', horizonNotes: [] };
  const pts: number[] = [];
  if (m.formedMean !== null) pts.push(m.formedMean);
  if (m.tmrcaMean !== null) pts.push(m.tmrcaMean);
  if (m.tmrcaOldest !== null && m.tmrcaOldest !== undefined) pts.push(m.tmrcaOldest);
  if (m.tmrcaYoungest !== null && m.tmrcaYoungest !== undefined) pts.push(m.tmrcaYoungest);
  if (parentTmrca !== null && m.formedMean !== null && parentTmrca <= m.formedMean) pts.push(parentTmrca);

  const minRaw = Math.min(...pts);
  const maxRaw = Math.max(...pts);
  const coreSpan = Math.max(600, maxRaw - minRaw);
  const extendToPresent = minRaw >= -12000 && 2000 - minRaw <= Math.max(4000, coreSpan * 4.5);
  const padL = coreSpan * 0.14;
  const domMin = minRaw - padL;
  const domMax = extendToPresent ? 2026 : maxRaw + coreSpan * 0.18;
  const xOf = (y: number) => 42 + ((y - domMin) / Math.max(1, domMax - domMin)) * 596;

  const trackY = 66;
  const horizons = PALEOCLIMATE_HORIZONS.filter((h) => {
    if (h.end < domMin || h.start > domMax) return false;
    if (h.globalOnly && minRaw > -6000) return false;
    return true;
  });
  const horizonNotes = horizons
    .filter(
      (h) =>
        (m.formedMean !== null && m.formedMean >= h.start - 250 && m.formedMean <= h.end + 250) ||
        (m.tmrcaMean !== null && m.tmrcaMean >= h.start - 250 && m.tmrcaMean <= h.end + 250),
    )
    .map((h) => `${h.label}: ${h.note}`);

  const parts: string[] = [];
  parts.push(
    `<svg viewBox="0 0 680 128" role="img" aria-labelledby="tl-title tl-desc">`,
    `<title id="tl-title">Estimated age and bottleneck timeline for ${esc(m.clade)}</title>`,
    `<desc id="tl-desc">Formed around ${esc(fmtYear(m.formedMean))}, shared ancestor around ${esc(fmtYear(m.tmrcaMean))}.</desc>`,
    `<rect x="42" y="${trackY - 18}" width="596" height="36" rx="6" class="svg-bg"/>`,
  );

  for (const h of horizons) {
    const x1 = Math.max(42, xOf(h.start));
    const x2 = Math.min(638, xOf(h.end));
    if (x2 - x1 < 2) continue;
    parts.push(`<rect x="${x1.toFixed(1)}" y="${trackY - 18}" width="${(x2 - x1).toFixed(1)}" height="36" fill="${esc(h.stroke)}" class="svg-horizon"><title>${esc(h.label)}</title></rect>`);
  }

  parts.push(`<line x1="42" y1="${trackY}" x2="638" y2="${trackY}" stroke-width="2" class="svg-line"/>`);

  if (!extendToPresent) {
    parts.push(
      `<line x1="622" y1="${trackY}" x2="652" y2="${trackY}" stroke-width="1.5" stroke-dasharray="3 3" class="svg-line"/>`,
      `<text x="656" y="${trackY + 4}" font-size="10" class="svg-muted">Now</text>`,
    );
  } else {
    const xNow = xOf(2026);
    parts.push(
      `<line x1="${xNow.toFixed(1)}" y1="${trackY - 14}" x2="${xNow.toFixed(1)}" y2="${trackY + 14}" stroke-width="1.5" class="svg-line"/>`,
      `<text x="${xNow.toFixed(1)}" y="${trackY + 30}" text-anchor="end" font-size="10" class="svg-muted">Present</text>`,
    );
  }

  const labelLeft = fmtYearShort(domMin);
  parts.push(`<text x="42" y="109" text-anchor="start" font-size="10" class="svg-muted">${esc(labelLeft)}</text>`);
  if (extendToPresent) {
    parts.push(`<text x="340" y="109" text-anchor="middle" font-size="10" class="svg-muted">${esc(fmtYearShort((domMin + domMax) / 2))}</text>`);
  } else {
    parts.push(`<text x="638" y="109" text-anchor="end" font-size="10" class="svg-muted">${esc(fmtYearShort(domMax))}</text>`);
  }

  const gap = m.formedMean !== null && m.tmrcaMean !== null ? Math.max(0, m.tmrcaMean - m.formedMean) : 0;
  if (m.formedMean !== null && m.tmrcaMean !== null) {
    const xf = xOf(m.formedMean);
    const xt = xOf(m.tmrcaMean);
    const spanW = Math.max(2, xt - xf);
    parts.push(
      `<rect x="${xf.toFixed(1)}" y="${trackY - 6}" width="${spanW.toFixed(1)}" height="12" rx="4" fill="${esc(m.groupColor)}" opacity="${gap >= 600 ? '0.45' : '0.32'}"/>`,
    );
    if (gap >= 600 && spanW > 56) {
      parts.push(
        `<text x="${((xf + xt) / 2).toFixed(1)}" y="${trackY - 11}" text-anchor="middle" font-size="10" font-weight="600" class="svg-text">${esc(fmtCompact(gap))} yr gap</text>`,
      );
    }
  }

  if (m.tmrcaOldest !== null && m.tmrcaOldest !== undefined && m.tmrcaYoungest !== null && m.tmrcaYoungest !== undefined) {
    const xl = xOf(Math.min(m.tmrcaOldest, m.tmrcaYoungest));
    const xh = xOf(Math.max(m.tmrcaOldest, m.tmrcaYoungest));
    parts.push(
      `<line x1="${xl.toFixed(1)}" y1="${trackY + 14}" x2="${xh.toFixed(1)}" y2="${trackY + 14}" stroke="${esc(m.groupColor)}" stroke-width="2.5" stroke-linecap="round"/>`,
      `<line x1="${xl.toFixed(1)}" y1="${trackY + 10}" x2="${xl.toFixed(1)}" y2="${trackY + 18}" stroke="${esc(m.groupColor)}" stroke-width="2"/>`,
      `<line x1="${xh.toFixed(1)}" y1="${trackY + 10}" x2="${xh.toFixed(1)}" y2="${trackY + 18}" stroke="${esc(m.groupColor)}" stroke-width="2"/>`,
    );
  }

  if (m.formedMean !== null) {
    const xf = xOf(m.formedMean);
    const tooClose = m.tmrcaMean !== null && Math.abs(xOf(m.tmrcaMean) - xf) < 92;
    const anchor = xf < 105 ? 'start' : tooClose ? 'end' : 'middle';
    const labelY = 26;
    parts.push(
      `<circle cx="${xf.toFixed(1)}" cy="${trackY}" r="6" fill="var(--surface)" stroke="${esc(m.groupColor)}" stroke-width="2.5"/>`,
      `<line x1="${xf.toFixed(1)}" y1="${trackY - 7}" x2="${xf.toFixed(1)}" y2="${labelY + 5}" stroke="${esc(m.groupColor)}" stroke-width="1" stroke-dasharray="2 2"/>`,
      `<text x="${xf.toFixed(1)}" y="${labelY}" text-anchor="${anchor}" font-size="11" font-weight="600" class="svg-text">Formed ${esc(fmtYearShort(m.formedMean))}</text>`,
    );
  }

  if (m.tmrcaMean !== null) {
    const xt = xOf(m.tmrcaMean);
    const tooClose = m.formedMean !== null && Math.abs(xt - xOf(m.formedMean)) < 92;
    const anchor = xt > 575 ? 'end' : tooClose ? 'start' : 'middle';
    const labelY = tooClose ? 40 : 26;
    parts.push(
      `<circle cx="${xt.toFixed(1)}" cy="${trackY}" r="6.5" fill="${esc(m.groupColor)}" stroke="var(--surface)" stroke-width="2"/>`,
      `<line x1="${xt.toFixed(1)}" y1="${trackY - 7}" x2="${xt.toFixed(1)}" y2="${labelY + 5}" stroke="${esc(m.groupColor)}" stroke-width="1" stroke-dasharray="2 2"/>`,
      `<text x="${xt.toFixed(1)}" y="${labelY}" text-anchor="${anchor}" font-size="11" font-weight="700" class="svg-text">TMRCA ${esc(fmtYearShort(m.tmrcaMean))}</text>`,
    );
  }

  parts.push(`</svg>`);
  return { svg: parts.join(''), horizonNotes };
}

function renderBurialTimelineSvg(samples: CladeAncientSample[], shared: string, accentColor: string): string {
  const dated = samples.filter((s) => s.year_mean !== null && Number.isFinite(s.year_mean));
  if (dated.length < 2) return '';
  const years = dated.map((s) => s.year_mean!);
  const minY = Math.min(...years);
  const maxY = Math.max(...years);
  const span = Math.max(200, maxY - minY);
  const domMin = minY - span * 0.08;
  const domMax = maxY + span * 0.08;
  const xOf = (y: number) => 42 + ((y - domMin) / Math.max(1, domMax - domMin)) * 596;

  const dots = dated
    .map((s) => {
      const cx = xOf(s.year_mean!).toFixed(1);
      const fill = s.color || accentColor;
      return `<circle cx="${cx}" cy="30" r="6" fill="${esc(fill)}" stroke="var(--surface)" stroke-width="1.8" opacity="0.9"><title>${esc(s.name)} (${esc(fmtYear(s.year_mean))}${s.country ? `, ${esc(s.country)}` : ''})</title></circle>`;
    })
    .join('');

  return `<div class="svg-wrap"><svg viewBox="0 0 680 64" role="img" aria-label="Timeline of oldest ancient burials sharing ${esc(shared)}">
<rect x="42" y="16" width="596" height="28" rx="6" class="svg-bg"/>
<line x1="42" y1="30" x2="638" y2="30" stroke-width="1.5" class="svg-line"/>
${dots}
<text x="42" y="58" text-anchor="start" font-size="10" class="svg-muted">${esc(fmtYearShort(minY))}</text>
<text x="340" y="58" text-anchor="middle" font-size="10" class="svg-muted">Oldest mapped burials sharing ${esc(shared)}</text>
<text x="638" y="58" text-anchor="end" font-size="10" class="svg-muted">${esc(fmtYearShort(maxY))}</text>
</svg></div>`;
}

function renderSuiteBar(currentAtlasId: AtlasId, clade: string | null, path: string[], upPrefix: string): string {
  const links = SUITE_ATLASES.map((a) => {
    if (a.id === currentAtlasId) {
      return `<span class="suite-cur" aria-current="page">${esc(a.short)}</span>`;
    }
    const via = clade ? [...path].reverse().filter((c) => c !== clade).slice(0, 25) : [];
    const qs =
      clade && coversAtlas(a.id, path)
        ? `?clade=${encodeURIComponent(clade)}${via.length ? `&via=${via.map(encodeURIComponent).join(',')}` : ''}`
        : '';
    return `<a href="https://davrock.github.io/${a.slug}/${qs}">${esc(a.short)}</a>`;
  }).join('');
  return `<div class="suite-bar"><div class="suite-inner"><nav class="suite-links" aria-label="Y-DNA Atlas Suite"><span class="suite-label">Y-DNA Atlases</span>${links}</nav><a href="${upPrefix === '../../' ? '../' : './'}" style="text-decoration:none;font-weight:600;">All subclades</a></div></div>`;
}

function renderShell(opts: {
  config: AtlasPageConfig;
  title: string;
  description: string;
  canonicalPath: string;
  cssHref: string;
  upPrefix: string;
  suiteClade: string | null;
  suitePath: string[];
  body: string;
  jsonLd?: unknown;
  extraScript?: string;
}): string {
  const canonicalUrl = `${opts.config.siteUrl}/${opts.canonicalPath}`;
  const ldTag = opts.jsonLd ? `<script type="application/ld+json">${escJsonLd(opts.jsonLd)}</script>` : '';
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(opts.title)}</title>
<meta name="description" content="${esc(opts.description)}">
<link rel="canonical" href="${esc(canonicalUrl)}">
<meta property="og:type" content="article">
<meta property="og:title" content="${esc(opts.title)}">
<meta property="og:description" content="${esc(opts.description)}">
<meta property="og:url" content="${esc(canonicalUrl)}">
<meta property="og:image" content="${esc(opts.config.siteUrl)}/og.png">
<meta name="twitter:card" content="summary_large_image">
<link rel="stylesheet" href="${esc(opts.cssHref)}">
${ldTag}
</head>
<body>
${renderSuiteBar(opts.config.atlasId, opts.suiteClade, opts.suitePath, opts.upPrefix)}
<main class="wrap">
${opts.body}
</main>
<footer><div class="wrap">${opts.config.footerHtml}</div></footer>
${opts.extraScript ?? ''}
</body>
</html>
`;
}

function cladeHref(clade: string): string {
  return `../${encodeURIComponent(clade)}/`;
}

function cladeLink(clade: string, hasPage: Set<string>, label?: string): string {
  const text = esc(label ?? clade);
  return hasPage.has(clade) ? `<a href="${cladeHref(clade)}">${text}</a>` : `<span>${text}</span>`;
}

export function renderCladePageHtml<T extends CladeAncientSample>(args: {
  config: AtlasPageConfig;
  model: CladePageModel;
  path: string[];
  parentTmrca: number | null;
  children: CladePageModel[];
  siblings: CladePageModel[];
  hasPage: Set<string>;
  aliases: string[];
  nearest: BurialMatch<T> | null;
}): string {
  const { config, model: m, path, parentTmrca, children, siblings, hasPage, aliases, nearest } = args;
  const pageTitle = m.title
    ? `${m.title} · ${config.atlasShort} Y-DNA Atlas`
    : `${m.clade} · ${config.atlasShort} Y-DNA Atlas`;
  const nick = m.subtitle || '';
  const descBits = [
    `${m.clade}${nick ? ` (${nick})` : ''}`,
    `${m.testers.toLocaleString('en')} ${m.testersLabel.toLowerCase()}`,
    `TMRCA ~${fmtYear(m.tmrcaMean)}`,
    m.formedMean !== null ? `formed ~${fmtYear(m.formedMean)}` : '',
    nearest ? `${nearest.total} ancient burials sharing ${nearest.shared}` : '',
  ].filter(Boolean);
  const description = `${descBits.join(' · ')}. Explore lineage, timeline, geography and subclades in ${config.atlasTitle}.`;

  // Badges
  const badges: string[] = [
    `<span class="badge"><span class="badge-dot" style="background:${esc(m.groupColor)}"></span>${esc(m.groupLabel)}</span>`,
  ];
  if (m.isMajorClade) badges.push(`<span class="badge badge-accent">Major Branch</span>`);
  if (m.isStarburst) badges.push(`<span class="badge badge-accent">Founder Starburst</span>`);
  if (m.isBottleneck || (m.bottleneckYrs ?? 0) >= 1500) {
    badges.push(`<span class="badge badge-warn">Deep Bottleneck</span>`);
  }
  const era = classifyEra(m.tmrcaMean ?? m.formedMean);
  if (era !== 'Undated') badges.push(`<span class="badge">${esc(era)}</span>`);

  // Lead sentence
  const leadParts: string[] = [];
  leadParts.push(
    `<strong>${m.testers.toLocaleString('en')}</strong> ${esc(m.testersLabel.toLowerCase())} belong to <strong>${esc(m.clade)}</strong>`,
  );
  if (m.shareStat) leadParts[0] += ` (${esc(m.shareStat.value)} ${esc(m.shareStat.label.toLowerCase())}).`;
  else leadParts[0] += '.';
  if (m.formedMean !== null) leadParts.push(`It split from its parent line around <strong>${esc(fmtYear(m.formedMean))}</strong>.`);
  if (m.tmrcaMean !== null) {
    const ci =
      m.tmrcaOldest !== null && m.tmrcaOldest !== undefined && m.tmrcaYoungest !== null && m.tmrcaYoungest !== undefined
        ? ` (likely ${esc(fmtYear(m.tmrcaOldest))} to ${esc(fmtYear(m.tmrcaYoungest))})`
        : '';
    leadParts.push(`All tested men in it today descend from one man who lived around <strong>${esc(fmtYear(m.tmrcaMean))}</strong>${ci}.`);
  }
  const gap = m.bottleneckYrs ?? (m.formedMean !== null && m.tmrcaMean !== null ? Math.max(0, m.tmrcaMean - m.formedMean) : null);
  const gapCaution =
    gap !== null && gap >= 600
      ? `<p class="note note-warn"><strong>Bottleneck caution:</strong> ${gap.toLocaleString('en')} years separate formation from the shared ancestor, leaving only one surviving tested line in between. The older formation date does not indicate when this branch entered a particular country.</p>`
      : '';

  // KPIs
  const kpis: { value: string; label: string }[] = [
    { value: m.testers.toLocaleString('en'), label: m.testersLabel },
  ];
  if (m.shareStat) kpis.push(m.shareStat);
  if (m.secondaryTesters) kpis.push(m.secondaryTesters);
  kpis.push({ value: fmtYear(m.formedMean), label: 'Formed from parent' });
  kpis.push({
    value: fmtYear(m.tmrcaMean),
    label:
      m.tmrcaOldest !== null && m.tmrcaOldest !== undefined && m.tmrcaYoungest !== null && m.tmrcaYoungest !== undefined
        ? `TMRCA (${fmtYearShort(m.tmrcaOldest)}–${fmtYearShort(m.tmrcaYoungest)})`
        : 'Shared ancestor (TMRCA)',
  });
  if (gap !== null && gap > 0) kpis.push({ value: `${gap.toLocaleString('en')} yrs`, label: 'Bottleneck span' });
  kpis.push({ value: m.childCount.toLocaleString('en'), label: 'Direct sub-branches' });
  if (m.variantsCount !== null && m.variantsCount !== undefined && m.variantsCount > 0) {
    kpis.push({ value: m.variantsCount.toLocaleString('en'), label: 'Defining SNPs' });
  }
  if (m.extraKpis?.length) kpis.push(...m.extraKpis);

  // Timeline SVG
  const { svg: timelineSvg, horizonNotes } = renderTimelineSvg(m, parentTmrca);

  // Geographic footprint
  let geoSection = '';
  if (m.countries && m.countries.rows.length > 0) {
    const sorted = [...m.countries.rows]
      .filter((r) => r.count > 0)
      .sort((a, b) => {
        if (b.prevalencePct !== null || a.prevalencePct !== null) {
          return (b.prevalencePct ?? -1) - (a.prevalencePct ?? -1);
        }
        return b.count - a.count;
      })
      .slice(0, 10);
    if (sorted.length > 0) {
      const hasPrev = sorted.some((r) => r.prevalencePct !== null);
      const hasLiving = sorted.some((r) => r.estLivingMen !== null && r.estLivingMen !== undefined && r.estLivingMen > 0);
      const hasEnrich = sorted.some((r) => r.enrichment !== null && r.enrichment !== undefined);
      const enrichLabel = sorted.find((r) => r.enrichmentLabel)?.enrichmentLabel ?? 'Enrichment';
      const maxVal = Math.max(
        ...sorted.map((r) => (hasPrev ? r.prevalencePct ?? 0 : r.count)),
        0.0001,
      );
      const inheritedNote = m.countries.isInherited
        ? `<p class="note">Country breakdown is shown for the parent major branch <strong>${cladeLink(m.countries.ofClade, hasPage)}</strong>, because finer regional counts are aggregated at that level in this atlas.</p>`
        : '';
      const rowsHtml = sorted
        .map((r) => {
          const val = hasPrev ? r.prevalencePct ?? 0 : r.count;
          const pctW = Math.max(2, (100 * val) / maxVal).toFixed(1);
          const prevCell = hasPrev
            ? `<td class="num">${fmtPct(r.prevalencePct)}${
                r.ciLow !== null && r.ciLow !== undefined && r.ciHigh !== null && r.ciHigh !== undefined
                  ? ` <span class="faint">(${fmtPct(r.ciLow)}–${fmtPct(r.ciHigh)})</span>`
                  : ''
              }</td>`
            : '';
          const extraCell = hasLiving
            ? `<td class="num">${r.estLivingMen ? fmtCompact(r.estLivingMen) : '—'}</td>`
            : hasEnrich
              ? `<td class="num">${r.enrichment !== null && r.enrichment !== undefined ? `${r.enrichment.toFixed(2)}×` : '—'}</td>`
              : '';
          return `<tr>
<td>${esc(r.country)}${r.isDiaspora ? ' <span class="faint">(diaspora)</span>' : ''}</td>
<td class="bar-cell"><div class="bar-track"><div class="bar-fill" style="width:${pctW}%;background:${esc(m.groupColor)}"></div></div></td>
<td class="num">${r.count.toLocaleString('en')}</td>
${prevCell}${extraCell}
</tr>`;
        })
        .join('');
      geoSection = `<section class="panel" aria-labelledby="sec-geo">
<div class="panel-head"><h2 id="sec-geo">Where ${esc(m.countries.ofClade)} is most common</h2><span class="faint">Top ${sorted.length} countries</span></div>
${inheritedNote}
<div class="scroll-x"><table>
<thead><tr><th>Country</th><th aria-hidden="true"></th><th class="num">Tested</th>${hasPrev ? '<th class="num">Share of country</th>' : ''}${hasLiving ? '<th class="num">Est. living men</th>' : hasEnrich ? `<th class="num">${esc(enrichLabel)}</th>` : ''}</tr></thead>
<tbody>${rowsHtml}</tbody>
</table></div>
</section>`;
    }
  }

  // Lineage ladder
  const renderChain = (list: string[]) =>
    list
      .map((c) => (c === m.clade ? `<strong>${esc(c)}</strong>` : cladeLink(c, hasPage)))
      .join('<span class="sep">&rsaquo;</span>');
  const lineageHtml =
    path.length > 10
      ? `<p class="chain">${cladeLink(path[0], hasPage)}<span class="sep">&rsaquo;</span><span class="faint">&hellip;</span><span class="sep">&rsaquo;</span>${renderChain(path.slice(-8))}</p>
<details><summary>Show all ${path.length} lineage steps</summary><p class="chain">${renderChain(path)}</p></details>`
      : `<p class="chain">${renderChain(path)}</p>`;

  // Direct sub-branches
  let childrenSection = '';
  if (children.length > 0) {
    const parentMax = Math.max(m.testers, ...children.map((c) => c.testers), 1);
    const renderChildRow = (c: CladePageModel) => {
      const share = Math.min(100, (100 * c.testers) / parentMax);
      return `<tr>
<td><strong>${cladeLink(c.clade, hasPage)}</strong>${c.isMajorClade ? ' <span class="badge badge-accent">Major</span>' : ''}${c.isStarburst ? ' <span class="badge">Starburst</span>' : ''}</td>
<td class="bar-cell"><div class="bar-track"><div class="bar-fill" style="width:${Math.max(2, share).toFixed(1)}%;background:${esc(c.groupColor)}"></div></div></td>
<td class="num">${c.testers.toLocaleString('en')}</td>
<td class="num">${esc(fmtYear(c.tmrcaMean))}</td>
<td class="num">${c.childCount.toLocaleString('en')}</td>
</tr>`;
    };
    const visible = children.slice(0, 24);
    const rest = children.slice(24);
    childrenSection = `<section class="panel" aria-labelledby="sec-kids">
<div class="panel-head"><h2 id="sec-kids">Direct sub-branches (${children.length})</h2><span class="faint">Sorted by tester count</span></div>
<div class="scroll-x"><table>
<thead><tr><th>Branch</th><th aria-hidden="true"></th><th class="num">Tested</th><th class="num">TMRCA</th><th class="num">Sub-branches</th></tr></thead>
<tbody>${visible.map(renderChildRow).join('')}</tbody>
</table></div>
${
  rest.length
    ? `<details><summary>Show ${rest.length} more sub-branches</summary><div class="scroll-x"><table><tbody>${rest.map(renderChildRow).join('')}</tbody></table></div></details>`
    : ''
}
</section>`;
  }

  // Siblings strip
  const siblingHtml =
    siblings.length > 0 && m.parent
      ? `<div style="margin-top:1rem;"><h3 class="muted">Other branches under ${cladeLink(m.parent, hasPage)}</h3><div class="chips">${siblings
          .slice(0, 8)
          .map((s) => `<a class="chip" href="${cladeHref(s.clade)}">${esc(s.clade)}<span>${fmtCompact(s.testers)}</span></a>`)
          .join('')}</div></div>`
      : '';

  // Closest ancient burials
  let ancientSection = '';
  if (nearest && nearest.samples.length > 0) {
    const timelineStrip = renderBurialTimelineSvg(nearest.samples, nearest.shared, m.groupColor);
    const listHtml = nearest.samples
      .map((s) => {
        const cite = getAncientCitation({
          code: s.code,
          name: s.name,
          site: s.site,
          culture: s.culture,
          pub: s.pub ?? undefined,
          doi: s.doi ?? undefined,
        });
        const metaBits = [
          fmtYear(s.year_mean),
          s.c14_date ? `14C: ${s.c14_date}` : '',
          s.site || '',
          s.country || '',
          s.culture || s.time_period || '',
          s.mtdna ? `mtDNA ${s.mtdna}` : '',
        ].filter(Boolean);
        return `<li>
<div class="burial-top"><strong>${esc(s.name)}</strong><span class="faint">${esc(s.haplogroup)}</span></div>
<div class="burial-meta">${metaBits.map((b) => esc(b)).join(' &middot; ')}</div>
<div class="burial-cite">${esc(cite.citation)} &middot; <a href="${esc(cite.doiUrl)}" target="_blank" rel="noopener">DOI ${esc(cite.doi)}</a></div>
</li>`;
      })
      .join('');
    ancientSection = `<section class="panel" aria-labelledby="sec-ancient">
<div class="panel-head"><h2 id="sec-ancient">Closest ancient DNA burials</h2><span class="faint">${nearest.total.toLocaleString('en')} mapped</span></div>
<p class="muted" style="margin:0 0 .5rem;">${nearest.total.toLocaleString('en')} published ${nearest.total === 1 ? 'burial shares' : 'burials share'} <strong>${cladeLink(nearest.shared, hasPage)}</strong> with ${esc(m.clade)}.${nearest.total > nearest.samples.length ? ` Showing the oldest ${nearest.samples.length}:` : ''}</p>
${timelineStrip}
<ul class="burial-list">${listHtml}</ul>
</section>`;
  } else {
    ancientSection = `<section class="panel" aria-labelledby="sec-ancient">
<h2 id="sec-ancient">Closest ancient DNA burials</h2>
<p class="muted" style="margin:0;">No published ancient DNA burial in this atlas shares an ancestor with ${esc(m.clade)}.</p>
</section>`;
  }

  // Projects (Ireland)
  const projectsSection =
    m.projects && m.projects.length > 0
      ? `<section class="panel" aria-labelledby="sec-projects">
<h2 id="sec-projects">FTDNA group projects to join</h2>
<ul class="proj-list">${m.projects
          .map(
            (p) => `<li>
<div class="proj-top"><a href="${esc(p.url)}" target="_blank" rel="noopener"><strong>${esc(p.name)}</strong></a>${p.scope ? `<span class="badge">${esc(p.scope)}</span>` : ''}</div>
${p.summary ? `<div class="burial-meta">${esc(p.summary)}</div>` : ''}
</li>`,
          )
          .join('')}</ul>
</section>`
      : '';

  // Cross-atlas & external references
  const otherAtlases = otherAtlasLinks(config.atlasId, m.clade, path);
  const alsoCards = otherAtlases
    .map(
      ({ atlas, url }) =>
        `<a class="also-card" href="${esc(url)}"><strong>${esc(atlas.short)} Y-DNA Atlas &rarr;</strong><span>${esc(atlas.blurb)}</span></a>`,
    )
    .join('');

  const body = `<nav class="crumbs" aria-label="Breadcrumb">
<a href="../../">${esc(config.atlasTitle)}</a><span>&rsaquo;</span><a href="../">All subclades</a><span>&rsaquo;</span><span>${esc(m.clade)}</span>
</nav>
<header class="hero">
<div class="badges">${badges.join('')}</div>
<h1>${esc(m.title || m.clade)}</h1>
${nick ? `<p class="subtitle">${esc(nick)}</p>` : ''}
${aliases.length ? `<p class="aliases">Also known as: ${aliases.map((a) => `<code>${esc(a)}</code>`).join(', ')}</p>` : ''}
<p class="lead">${leadParts.join(' ')}</p>
${gapCaution}
<div class="actions">
<a class="btn btn-primary" href="../../?clade=${encodeURIComponent(m.clade)}">Open in interactive atlas</a>
${m.extraAction ? `<a class="btn" href="${esc(m.extraAction.href)}">${esc(m.extraAction.label)}</a>` : ''}
${m.deepAtlasUrl ? `<a class="btn" href="${esc(m.deepAtlasUrl)}">Deep subclade atlas &rarr;</a>` : ''}
<a class="btn btn-ghost" href="${esc(m.discoverUrl)}" target="_blank" rel="noopener">FTDNA Discover &nearr;</a>
<a class="btn btn-ghost" href="${esc(yfullUrl(m.clade))}" target="_blank" rel="noopener">YFull &nearr;</a>
</div>
</header>

<section class="kpis" aria-label="Key metrics">
${kpis.map((k) => `<div class="kpi"><div class="kpi-val">${esc(k.value)}</div><div class="kpi-lbl">${esc(k.label)}</div></div>`).join('')}
</section>

${
  timelineSvg
    ? `<section class="panel" aria-labelledby="sec-time">
<div class="panel-head"><h2 id="sec-time">Age &amp; bottleneck timeline</h2><span class="faint">${esc(era)}</span></div>
<div class="svg-wrap">${timelineSvg}</div>
${horizonNotes.map((n) => `<p class="faint" style="margin:.45rem 0 0;">${esc(n)}</p>`).join('')}
</section>`
    : ''
}

${geoSection}

<section class="panel" aria-labelledby="sec-lineage">
<div class="panel-head"><h2 id="sec-lineage">Lineage</h2>${m.depth !== undefined ? `<span class="faint">Depth ${m.depth}</span>` : ''}</div>
${lineageHtml}
${siblingHtml}
</section>

${childrenSection}
${ancientSection}
${projectsSection}

<section class="panel" aria-labelledby="sec-also">
<h2 id="sec-also">Explore ${esc(m.clade)} across the suite</h2>
<div class="also-grid">
${alsoCards}
<a class="also-card" href="../"><strong>Browse all ${esc(config.atlasShort)} subclades</strong><span>Full directory &amp; quick filter</span></a>
</div>
</section>`;

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: config.atlasTitle, item: `${config.siteUrl}/` },
          { '@type': 'ListItem', position: 2, name: 'All subclades', item: `${config.siteUrl}/clade/` },
          { '@type': 'ListItem', position: 3, name: m.clade, item: `${config.siteUrl}/clade/${encodeURIComponent(m.clade)}/` },
        ],
      },
      {
        '@type': 'WebPage',
        name: pageTitle,
        description,
        url: `${config.siteUrl}/clade/${encodeURIComponent(m.clade)}/`,
        dateModified: config.generatedDate,
      },
    ],
  };

  return renderShell({
    config,
    title: pageTitle,
    description,
    canonicalPath: `clade/${encodeURIComponent(m.clade)}/`,
    cssHref: '../clade.css',
    upPrefix: '../../',
    suiteClade: m.clade,
    suitePath: path,
    body,
    jsonLd,
  });
}

export function renderIndexPageHtml(args: {
  config: AtlasPageConfig;
  models: CladePageModel[];
  aliasMap: Map<string, string[]>;
}): string {
  const { config, models, aliasMap } = args;
  const groups = new Map<string, { id: string; title: string; subtitle?: string; items: CladePageModel[]; sortTesters: number }>();

  if (config.groupBy === 'majorClade') {
    for (const m of models) {
      const key = m.majorClade || m.groupLabel || config.rootClade;
      let g = groups.get(key);
      if (!g) {
        const title = m.majorCladeLabel && m.majorCladeLabel !== key ? `${m.majorCladeLabel} (${key})` : key;
        g = { id: `g-${key.replace(/[^A-Za-z0-9_-]/g, '-')}`, title, items: [], sortTesters: 0 };
        groups.set(key, g);
      }
      g.items.push(m);
      g.sortTesters = Math.max(g.sortTesters, m.testers);
    }
  } else {
    for (const m of models) {
      const prefix = m.clade.split('-')[0] || m.clade;
      let g = groups.get(prefix);
      if (!g) {
        g = { id: `g-${prefix.replace(/[^A-Za-z0-9_-]/g, '-')}`, title: `Haplogroup ${prefix}`, items: [], sortTesters: 0 };
        groups.set(prefix, g);
      }
      g.items.push(m);
      g.sortTesters += m.testers;
    }
  }

  const orderedGroups = [...groups.values()].sort((a, b) =>
    config.groupBy === 'majorClade'
      ? b.sortTesters - a.sortTesters || a.title.localeCompare(b.title, 'en', { numeric: true })
      : a.title.localeCompare(b.title, 'en', { numeric: true }),
  );
  for (const g of orderedGroups) {
    g.items.sort((a, b) => a.clade.localeCompare(b.clade, 'en', { numeric: true }));
  }

  const jumpChips = orderedGroups
    .map((g) => `<a class="chip" href="#${esc(g.id)}">${esc(g.title.replace(/^Haplogroup /, ''))}<span>${g.items.length}</span></a>`)
    .join('');

  const sectionsHtml = orderedGroups
    .map(
      (g) => `<section class="idx-group" id="${esc(g.id)}">
<h2>${esc(g.title)} <span class="faint">(${g.items.length})</span></h2>
<ul class="idx-grid">${g.items
        .map((m) => {
          const al = aliasMap.get(m.clade) ?? [];
          const q = [m.clade, m.subtitle ?? '', ...al].join(' ').toLowerCase();
          const tmrcaLbl = m.tmrcaMean !== null && Number.isFinite(m.tmrcaMean) ? fmtYearShort(m.tmrcaMean) : 'undated';
          return `<li data-q="${esc(q)}"><a href="./${encodeURIComponent(m.clade)}/"><strong>${esc(m.clade)}</strong><span>${fmtCompact(m.testers)} &middot; ${esc(tmrcaLbl)}</span></a></li>`;
        })
        .join('')}</ul>
</section>`,
    )
    .join('');

  const body = `<nav class="crumbs" aria-label="Breadcrumb">
<a href="../">${esc(config.atlasTitle)}</a><span>&rsaquo;</span><span>All subclades</span>
</nav>
<header class="hero">
<h1>${esc(config.atlasTitle)} — All ${models.length.toLocaleString('en')} Subclades</h1>
<p class="lead">Every branch in this atlas dataset has its own static page with an age &amp; bottleneck timeline, geographic distribution, lineage ladder, direct sub-branches, and closest published ancient DNA burials.</p>
<div class="idx-controls">
<input id="clade-filter" type="search" placeholder="Filter by SNP or alias (e.g. R-M222, S116, DF13)…" aria-label="Filter subclades">
<span id="filter-count" class="faint">${models.length.toLocaleString('en')} branches</span>
</div>
<div class="chips" aria-label="Jump to group">${jumpChips}</div>
</header>
${sectionsHtml}`;

  const extraScript = `<script>
(function(){var i=document.getElementById('clade-filter'),c=document.getElementById('filter-count');if(!i)return;
var gs=[].slice.call(document.querySelectorAll('.idx-group'));
i.addEventListener('input',function(){var q=i.value.trim().toLowerCase(),tot=0;
gs.forEach(function(g){var vis=0;[].forEach.call(g.querySelectorAll('li[data-q]'),function(li){
var ok=!q||li.getAttribute('data-q').indexOf(q)!==-1;li.hidden=!ok;if(ok){vis++;tot++;}});g.hidden=vis===0;});
if(c)c.textContent=tot.toLocaleString('en')+' branch'+(tot===1?'':'es');});})();
</script>`;

  return renderShell({
    config,
    title: `All ${models.length.toLocaleString('en')} subclades · ${config.atlasTitle}`,
    description: `Browse every Y-DNA subclade page (${models.length.toLocaleString('en')} branches) in the ${config.atlasTitle}, with ages, geography, ancient DNA burials and lineage trees.`,
    canonicalPath: 'clade/',
    cssHref: './clade.css',
    upPrefix: '../',
    suiteClade: null,
    suitePath: [],
    body,
    extraScript,
  });
}

export function renderSitemapXml(config: AtlasPageConfig, clades: string[]): string {
  const urls = ['', ...(config.includePosterInSitemap ? ['poster.html'] : []), 'clade/'];
  for (const clade of clades) {
    urls.push(`clade/${encodeURIComponent(clade)}/`);
  }
  const day = config.generatedDate.slice(0, 10);
  const body = urls
    .map((u) => `  <url><loc>${esc(`${config.siteUrl}/${u}`)}</loc><lastmod>${esc(day)}</lastmod></url>`)
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`;
}

export function generateAtlasCladePages<T extends CladeAncientSample>(args: {
  config: AtlasPageConfig;
  models: CladePageModel[];
  ancientSamples: T[];
  fullPaths: Map<string, string[]>;
  outDir?: string;
}): { count: number; sitemapUrls: number } {
  const { config, models, ancientSamples, fullPaths, outDir = 'dist' } = args;
  const seenLower = new Set<string>();
  for (const m of models) {
    if (!isSafeCladeName(m.clade)) {
      throw new Error(`Unsafe clade name for filesystem path: ${m.clade}`);
    }
    const lower = m.clade.toLowerCase();
    if (seenLower.has(lower)) {
      throw new Error(`Case-insensitive clade collision detected: ${m.clade}`);
    }
    seenLower.add(lower);
  }

  const sorted = [...models].sort((a, b) => a.clade.localeCompare(b.clade, 'en', { numeric: true }));
  const hasPage = new Set(sorted.map((m) => m.clade));
  const byClade = new Map(sorted.map((m) => [m.clade, m]));
  const childrenByParent = new Map<string, CladePageModel[]>();
  for (const m of sorted) {
    if (!m.parent) continue;
    let arr = childrenByParent.get(m.parent);
    if (!arr) {
      arr = [];
      childrenByParent.set(m.parent, arr);
    }
    arr.push(m);
  }
  for (const arr of childrenByParent.values()) {
    arr.sort((a, b) => b.testers - a.testers || a.clade.localeCompare(b.clade, 'en', { numeric: true }));
  }

  const aliasMap = buildAliasMap();
  const burialIndex = buildBurialIndex(ancientSamples, (c) => fullPaths.get(c));

  const cladeRoot = `${outDir}/clade`;
  mkdirSync(cladeRoot, { recursive: true });
  writeFileSync(`${cladeRoot}/clade.css`, buildStylesheet(config));

  for (const m of sorted) {
    const path = fullPaths.get(m.clade) ?? [m.clade];
    const parentTmrca = m.parent ? (byClade.get(m.parent)?.tmrcaMean ?? null) : null;
    const children = childrenByParent.get(m.clade) ?? [];
    const siblings = m.parent ? (childrenByParent.get(m.parent) ?? []).filter((s) => s.clade !== m.clade) : [];
    const nearest = burialIndex.nearest(path, 8);
    const aliases = aliasMap.get(m.clade) ?? [];
    const dir = `${cladeRoot}/${m.clade}`;
    mkdirSync(dir, { recursive: true });
    writeFileSync(
      `${dir}/index.html`,
      renderCladePageHtml({ config, model: m, path, parentTmrca, children, siblings, hasPage, aliases, nearest }),
    );
  }

  writeFileSync(`${cladeRoot}/index.html`, renderIndexPageHtml({ config, models: sorted, aliasMap }));
  const sitemapXml = renderSitemapXml(
    config,
    sorted.map((m) => m.clade),
  );
  writeFileSync(`${outDir}/sitemap.xml`, sitemapXml);
  const sitemapUrls = sorted.length + 2 + (config.includePosterInSitemap ? 1 : 0);
  console.log(`Wrote ${sorted.length} clade pages, clade.css, A-Z index, and sitemap.xml (${sitemapUrls} URLs)`);
  return { count: sorted.length, sitemapUrls };
}
