/**
 * SHARED ACROSS ALL FOUR ATLASES. Canonical copy: ydna-world-atlas. Run scripts/sync_suite.sh after editing.
 * Generates rich, self-contained static HTML pages (dist/clade/<CLADE>/index.html), a shared stylesheet
 * (dist/clade/clade.css), an A–Z / branch-grouped directory (dist/clade/index.html), and dist/sitemap.xml
 * for every subclade in an atlas dataset. Zero PII: only aggregate counts and published ancient DNA records.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import * as d3 from 'd3';
import { feature } from 'topojson-client';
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
  lat?: number | null;
  lon?: number | null;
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
  projectCoveragePct?: number | null;
  extraAction?: { label: string; href: string };
  deepAtlasUrl?: string | null;
  discoverUrl: string;
}

export interface BurialMatch<T extends LineageSample> {
  shared: string;
  samples: T[];
  geocodedSamples?: T[];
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

/** RFC 4180 CSV cell formatter with Excel formula-injection neutralization. */
export function formatCsvCell(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function escJsonLd(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c');
}

const PRESERVED_TERMS = /\b(FTDNA|Big Y|Irish|R1b|R-S1194|Y-DNA|DNA|SNP|SNPs|STR|TMRCA|MRCA|AADR)\b/g;

export function lowercasePreservingAcronyms(s: string): string {
  const saved: string[] = [];
  const placeholder = s.replace(PRESERVED_TERMS, (m) => {
    const idx = saved.length;
    saved.push(m);
    return `\uE000${idx}\uE001`;
  });
  return placeholder.toLowerCase().replace(/\uE000(\d+)\uE001/g, (_, idx) => saved[Number(idx)] ?? '');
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

export function hasValidCoords(s: CladeAncientSample): boolean {
  return (
    s.lat !== null &&
    s.lat !== undefined &&
    Number.isFinite(s.lat) &&
    s.lon !== null &&
    s.lon !== undefined &&
    Number.isFinite(s.lon)
  );
}

/**
 * O(S * D) precomputed index returning the same deepest shared clade, oldest-first order, and total count
 * as findNearestBurials() in src/utils/lineage.ts.
 */
export function buildBurialIndex<T extends CladeAncientSample>(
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
          const top = hits.slice(0, limit);
          const hasTopCoords = top.some(hasValidCoords);
          const geocodedSamples = hasTopCoords
            ? top.filter(hasValidCoords)
            : hits.slice(limit).filter(hasValidCoords).slice(0, limit);
          return {
            shared: clade,
            samples: top,
            geocodedSamples,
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
const duskVars = `--bg:#16181d;--surface:#1e2128;--surface-alt:#252932;--border:#2e3440;--border-strong:#3e4554;--ink:#e6e2da;--ink-muted:#b6b3aa;--ink-faint:#9a978f;--accent:${accentD};--accent-soft:${softD};--warn-bg:#382b12;--warn-fg:#fcd34d;--warn-line:#d97706;--mm-ocean:#19202b;--mm-land:#2b303a;--mm-border:#475569;--ok-bg:#143326;--ok-fg:#6ee7b7`;
  return `:root{color-scheme:light;--bg:#faf9f6;--surface:#ffffff;--surface-alt:#f4f3ef;--border:#e2e8f0;--border-strong:#cbd5e1;--ink:#0f172a;--ink-muted:#475569;--ink-faint:#5a6672;--accent:${accentL};--accent-soft:${softL};--warn-bg:#fef3c7;--warn-fg:#92400e;--warn-line:#f59e0b;--mm-ocean:#edf3f8;--mm-land:#e5e2d9;--mm-border:#cbd5e1;--ok-bg:#dcfce7;--ok-fg:#166534;--font-serif:Georgia,"Iowan Old Style","Palatino Linotype",serif;--font-sans:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;--font-mono:ui-monospace,SFMono-Regular,Menlo,monospace}
html[data-theme="dusk"]{color-scheme:dark;${duskVars}}
@media(prefers-color-scheme:dark){html:not([data-theme="light"]){color-scheme:dark;${duskVars}}}
*,*::before,*::after{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.6 var(--font-sans);-webkit-font-smoothing:antialiased}
a{color:var(--accent);text-underline-offset:2px}
a:hover{text-decoration-thickness:2px}
a:focus-visible,button:focus-visible,summary:focus-visible,input:focus-visible,select:focus-visible,[tabindex]:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
code{font-family:var(--font-mono);font-size:.9em}
.suite-bar{background:var(--surface);border-bottom:1px solid var(--border);font-size:.82rem}
.suite-inner,.wrap{max-width:920px;margin:0 auto;padding:0 1.25rem}
.suite-inner{display:flex;align-items:center;justify-content:space-between;gap:.75rem;min-height:42px;flex-wrap:wrap;padding-block:.35rem}
.suite-links,.suite-actions{display:flex;align-items:center;gap:.45rem;flex-wrap:wrap}
.suite-label{font-weight:700;color:var(--ink-faint);margin-right:.25rem}
.suite-links a,.suite-cur,.suite-dir{padding:.2rem .5rem;border-radius:6px;text-decoration:none;white-space:nowrap}
.suite-links a,.suite-dir{color:var(--ink-muted)}
.suite-dir{font-weight:600}
.suite-links a:hover,.suite-dir:hover{background:var(--surface-alt);color:var(--ink)}
.suite-cur{background:var(--accent-soft);color:var(--accent);font-weight:600}
.theme-btn{display:inline-flex;align-items:center;gap:.25rem;min-height:32px;padding:.2rem .6rem;border-radius:6px;border:1px solid var(--border-strong);background:var(--surface-alt);color:var(--ink);font:600 .8rem/1.2 var(--font-sans);cursor:pointer;white-space:nowrap}
.theme-btn:hover{border-color:var(--accent);color:var(--accent)}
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
.cite-actions{display:flex;flex-wrap:wrap;align-items:center;gap:.45rem;margin-top:.6rem}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:.35rem;min-height:40px;padding:.5rem .95rem;border-radius:8px;font:600 .9rem/1.2 var(--font-sans);text-decoration:none;border:1px solid var(--border-strong);background:var(--surface);color:var(--ink)}
.btn:hover{background:var(--surface-alt)}
.btn-primary{background:var(--accent);color:#fff;border-color:transparent}
html[data-theme="dusk"] .btn-primary{color:#0f172a}
@media(prefers-color-scheme:dark){html:not([data-theme="light"]) .btn-primary{color:#0f172a}}
.btn-primary:hover{filter:brightness(1.06);background:var(--accent)}
.btn-ghost{background:transparent;border-color:var(--border);color:var(--accent)}
.btn-tool{display:inline-flex;align-items:center;justify-content:center;min-height:38px;padding:.38rem .75rem;border-radius:7px;border:1px solid var(--border-strong);background:var(--surface-alt);color:var(--ink);font:600 .83rem/1.2 var(--font-sans);cursor:pointer}
.btn-tool:hover{border-color:var(--accent);color:var(--accent)}
.copy-status{font-size:.82rem;font-weight:600;color:var(--accent);min-height:1.2em}
.research-panel .era-summary{margin:0 0 .5rem;font-size:.94rem}
.guidance-list{margin:.35rem 0 0;padding-left:1.2rem;font-size:.92rem}
.guidance-list li{margin:.28rem 0;color:var(--ink-muted)}
.kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:.65rem;margin:1.25rem 0}
.kpis[data-kpi-count="4"]{grid-template-columns:repeat(4,minmax(0,1fr))}
.kpis[data-kpi-count="5"]{grid-template-columns:repeat(5,minmax(0,1fr))}
.kpis[data-kpi-count="6"]{grid-template-columns:repeat(3,minmax(0,1fr))}
.kpis[data-kpi-count="7"]{grid-template-columns:repeat(7,minmax(0,1fr))}
.kpi{background:var(--surface);border:1px solid var(--border);border-radius:10px;padding:.75rem .9rem;min-width:0}
.kpis[data-kpi-count="7"] .kpi{padding:.7rem .65rem}
.kpi-val{font-size:1.22rem;font-weight:700;font-variant-numeric:tabular-nums;line-height:1.25;color:var(--ink)}
.kpis[data-kpi-count="7"] .kpi-val{font-size:clamp(1.02rem,1.7vw,1.2rem)}
.kpi-lbl{font-size:.78rem;color:var(--ink-faint);margin-top:.15rem}
.kpi-sub{font-size:.76rem;color:var(--ink-muted);margin-top:.12rem;line-height:1.25}
.panel{background:var(--surface);border:1px solid var(--border);border-radius:12px;padding:1.15rem 1.25rem;margin:1.1rem 0}
.panel-head{display:flex;justify-content:space-between;align-items:baseline;gap:.75rem;flex-wrap:wrap;margin-bottom:.6rem}
.panel-head h2{margin:0}
.muted{color:var(--ink-muted);font-size:.9rem}
.faint{color:var(--ink-faint);font-size:.82rem}
.note{background:var(--accent-soft);border-left:3px solid var(--accent);border-radius:6px;padding:.55rem .8rem;font-size:.88rem;margin:.6rem 0}
.note-warn{background:var(--warn-bg);color:var(--warn-fg);border-left:3px solid var(--warn-line)}
.svg-wrap{width:100%;overflow-x:auto;margin:.35rem 0 .25rem}
.svg-wrap svg{display:block;width:100%;height:auto;max-width:100%;font-family:var(--font-sans)}
.svg-bg{fill:var(--surface-alt)}
.svg-line{stroke:var(--border-strong)}
.svg-text{fill:var(--ink)}
.svg-muted{fill:var(--ink-faint)}
.svg-horizon{opacity:.24}
.horizon-legend{display:flex;flex-wrap:wrap;gap:.35rem .55rem;margin:.55rem 0 .25rem}
.horizon-chip{display:inline-flex;align-items:center;gap:.35rem;padding:.18rem .52rem;border-radius:999px;border:1px solid var(--border);background:var(--surface-alt);font-size:.78rem;color:var(--ink-muted);line-height:1.3}
.horizon-swatch{width:.62rem;height:.62rem;border-radius:2px;flex:none;opacity:.78}
.tree-wrap{margin-top:.85rem}
.tree-box{fill:var(--surface-alt);stroke:var(--border-strong);stroke-width:1.1}
.tree-box-cur{fill:var(--accent-soft);stroke:var(--accent);stroke-width:2}
.tree-box-muted{fill:var(--surface-alt);stroke:var(--border-strong);stroke-width:1;stroke-dasharray:4 3}
.tree-link{text-decoration:none;cursor:pointer}
.tree-link:hover .tree-box{stroke:var(--accent);stroke-width:1.6}
.tree-edge{fill:none;stroke:var(--border-strong);stroke-width:1.5}
.tree-edge-cur{fill:none;stroke:var(--accent);stroke-width:2;opacity:.75}
.tree-bar-track{fill:var(--border);opacity:.65}
.mm-ocean{fill:var(--mm-ocean)}
.mm-land{fill:var(--mm-land);stroke:var(--mm-border);stroke-width:.7;stroke-linejoin:round}
.map-key{margin:.35rem 0 .5rem;line-height:1.45}
.map-fallback{padding:.6rem .8rem;border-radius:8px;background:var(--surface-alt);border:1px solid var(--border);margin:.4rem 0 .6rem;font-size:.88rem}
.burial-num{display:inline-flex;align-items:center;justify-content:center;min-width:1.45rem;height:1.35rem;padding:0 .35rem;border-radius:999px;background:var(--accent-soft);color:var(--accent);font-size:.74rem;font-weight:700;font-variant-numeric:tabular-nums;margin-right:.4rem;vertical-align:middle}
.geo-callouts{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:.6rem;margin:.45rem 0 .85rem}
.geo-callout{background:var(--surface-alt);border:1px solid var(--border);border-radius:9px;padding:.6rem .8rem}
.geo-callout-lbl{font-size:.72rem;text-transform:uppercase;letter-spacing:.04em;color:var(--ink-faint);font-weight:700}
.geo-callout-val{font-size:1rem;font-weight:700;color:var(--ink);margin-top:.12rem;line-height:1.25}
.geo-callout-sub{font-size:.78rem;color:var(--ink-muted);margin-top:.12rem}
.geo-pill{display:inline-block;margin-left:.38rem;padding:.08rem .42rem;border-radius:999px;font-size:.7rem;font-weight:600;vertical-align:middle}
.geo-pill-homeland{background:var(--ok-bg);color:var(--ok-fg)}
.geo-pill-diaspora{background:var(--surface-alt);color:var(--ink-muted);border:1px solid var(--border)}
.enrich-badge{display:inline-block;padding:.08rem .42rem;border-radius:6px;background:var(--accent-soft);color:var(--accent);font-weight:700}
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
.chip-pair{display:inline-flex;align-items:stretch;border-radius:999px;border:1px solid var(--border);background:var(--surface-alt);overflow:hidden}
.chip-pair:hover{border-color:var(--accent)}
.chip-pair a{display:inline-flex;align-items:center;gap:.32rem;padding:.24rem .55rem;color:var(--ink);font-size:.84rem;text-decoration:none}
.chip-pair a:hover{color:var(--accent);background:var(--accent-soft)}
.chip-pair a span{color:var(--ink-faint);font-variant-numeric:tabular-nums;font-size:.78rem}
.chip-pair .chip-vs{padding:.24rem .48rem;border-left:1px solid var(--border);color:var(--accent);font-size:.74rem;font-weight:700;letter-spacing:.02em;text-transform:uppercase}
.vs-link{display:inline-flex;align-items:center;justify-content:center;padding:.12rem .42rem;border-radius:6px;border:1px solid var(--border);background:var(--surface-alt);color:var(--accent);font-size:.75rem;font-weight:700;text-decoration:none;text-transform:uppercase;letter-spacing:.02em}
.vs-link:hover{border-color:var(--accent);background:var(--accent-soft)}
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
.idx-controls{display:flex;flex-wrap:wrap;gap:.55rem;align-items:center;margin:1rem 0 .65rem}
.idx-controls input[type="search"]{flex:1 1 240px;max-width:420px;min-height:42px;padding:.45rem .85rem;border:2px solid var(--accent);border-radius:9px;background:var(--surface);color:var(--ink);font:500 .95rem var(--font-sans)}
.idx-controls select{min-height:42px;padding:.4rem .65rem;border:1px solid var(--border-strong);border-radius:9px;background:var(--surface);color:var(--ink);font:500 .88rem var(--font-sans);cursor:pointer}
.idx-controls select:focus-visible,.idx-controls input[type="search"]:focus-visible,.trait-btn:focus-visible,.vs-link:focus-visible,.chip-pair a:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.idx-traits{display:flex;flex-wrap:wrap;gap:.4rem;margin:0 0 .75rem;align-items:center}
.trait-btn{min-height:32px;padding:.22rem .72rem;border-radius:999px;border:1px solid var(--border-strong);background:var(--surface);color:var(--ink-muted);font:600 .8rem/1.2 var(--font-sans);cursor:pointer}
.trait-btn:hover{border-color:var(--accent);color:var(--accent)}
.trait-btn[aria-pressed="true"]{background:var(--accent-soft);border-color:var(--accent);color:var(--accent)}
.idx-jump-wrap{margin-top:.35rem}
.idx-jump-wrap[hidden],.idx-ranked[hidden]{display:none}
.idx-ranked{margin:1.25rem 0}
.ranked-grid{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.55rem}
.ranked-card{display:flex;align-items:center;gap:.65rem;padding:.55rem .72rem;border:1px solid var(--border);border-radius:9px;background:var(--surface);text-decoration:none;color:var(--ink);min-width:0}
.ranked-card:hover{border-color:var(--accent);background:var(--accent-soft)}
.rank-num{flex:none;min-width:2.3rem;text-align:center;font:700 .78rem var(--font-mono);color:var(--ink-faint);background:var(--surface-alt);border-radius:6px;padding:.2rem .35rem;font-variant-numeric:tabular-nums}
.ranked-body{flex:1 1 auto;min-width:0;display:flex;flex-direction:column;gap:.12rem}
.ranked-top{display:flex;align-items:baseline;gap:.45rem;min-width:0}
.ranked-top strong{color:var(--accent);font-family:var(--font-mono);font-size:.9rem;overflow-wrap:anywhere}
.ranked-sub{font-size:.78rem;color:var(--ink-muted);line-height:1.3;overflow-wrap:anywhere}
.metric-pill{flex:none;padding:.2rem .52rem;border-radius:999px;background:var(--accent-soft);color:var(--accent);font:700 .76rem var(--font-sans);font-variant-numeric:tabular-nums;white-space:nowrap}
.idx-empty{padding:1.25rem;border:1px dashed var(--border-strong);border-radius:10px;background:var(--surface-alt);color:var(--ink-muted);text-align:center;font-size:.94rem}
.idx-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(195px,1fr));gap:.42rem;list-style:none;margin:.5rem 0 0;padding:0}
.idx-grid a{display:flex;justify-content:space-between;align-items:baseline;gap:.4rem;padding:.36rem .58rem;border:1px solid var(--border);border-radius:7px;background:var(--surface);text-decoration:none;color:var(--ink);font-size:.86rem}
.idx-grid a:hover{border-color:var(--accent);background:var(--accent-soft)}
.idx-grid a strong{color:var(--accent);font-family:var(--font-mono);font-size:.84rem;overflow-wrap:anywhere}
.idx-grid a span{color:var(--ink-faint);font-size:.76rem;font-variant-numeric:tabular-nums;white-space:nowrap}
.idx-group{margin:1.5rem 0}
.idx-group[hidden],.idx-grid li[hidden]{display:none}
footer{margin-top:2.25rem;padding:1.2rem 0 2.5rem;border-top:1px solid var(--border);font-size:.82rem;color:var(--ink-faint)}
footer a{color:var(--accent)}
@media(max-width:820px){
  .kpis[data-kpi-count="5"],.kpis[data-kpi-count="7"]{grid-template-columns:repeat(4,minmax(0,1fr))}
}
@media(max-width:640px){
  .suite-inner,.wrap{padding:0 .9rem}
  .panel{padding:.95rem}
  .actions .btn{flex:1 1 46%}
  .cite-actions .btn-tool{flex:1 1 45%}
  .idx-controls input[type="search"]{flex:1 1 100%;max-width:none}
  .idx-controls select{flex:1 1 46%;min-width:0}
  .ranked-grid{grid-template-columns:minmax(0,1fr)}
  .bar-cell{width:24%;min-width:72px}
  .kpis,.kpis[data-kpi-count]{grid-template-columns:repeat(2,minmax(0,1fr))}
  .kpis[data-kpi-count="5"] .kpi:last-child,.kpis[data-kpi-count="7"] .kpi:last-child{grid-column:1 / -1}
}
@page{size:auto;margin:11mm}
@media print{
  :root,html[data-theme="dusk"],html[data-theme="light"]{color-scheme:light;--bg:#ffffff;--surface:#ffffff;--surface-alt:#f6f6f4;--border:#cbd5e1;--border-strong:#94a3b8;--ink:#0f172a;--ink-muted:#334155;--ink-faint:#475569;--accent:${accentL};--accent-soft:${softL};--warn-bg:#fef3c7;--warn-fg:#92400e;--warn-line:#f59e0b;--mm-ocean:#edf3f8;--mm-land:#e5e2d9;--mm-border:#cbd5e1;--ok-bg:#dcfce7;--ok-fg:#166534}
  body{background:#fff;color:#0f172a;font-size:10pt;line-height:1.4}
  a{color:#0f172a;text-decoration:none}
  .suite-bar,.crumbs,.actions,.cite-actions,.idx-controls,.idx-traits,.vs-link,.chip-vs,.also-grid,[aria-labelledby="sec-also"],details summary,footer{display:none!important}
  .wrap{max-width:100%;padding:0}
  .hero{padding:0 0 .5rem}
  h1{font-size:18pt;margin:0 0 .2rem}
  h2{font-size:12pt;margin:0 0 .35rem}
  .lead{font-size:9.8pt;margin:.2rem 0 .45rem}
  .kpis{margin:.5rem 0;gap:.35rem;break-inside:avoid}
  .kpi{padding:.4rem .55rem;border-radius:6px}
  .kpi-val{font-size:11.5pt}
  .panel{padding:.6rem .75rem;margin:.5rem 0;border-radius:6px;break-inside:avoid}
  .svg-wrap,.research-panel,.geo-callouts{break-inside:avoid}
}`;
}

export function snapshotRefYear(generatedDate: string): number {
  const y = Number(generatedDate.slice(0, 4));
  return Number.isFinite(y) && y >= 2000 ? y : 2026;
}

export function estimateGenerations(tmrcaMean: number | null | undefined, refYear = 2026): number | null {
  if (tmrcaMean === null || tmrcaMean === undefined || !Number.isFinite(tmrcaMean)) return null;
  return Math.max(1, Math.round((refYear - tmrcaMean) / 30));
}

function describeEraContext(era: string): string {
  switch (era) {
    case 'Ice Age & Paleolithic':
      return 'Deep pre-agricultural hunter-gatherer dispersal across Eurasia and early human refugia.';
    case 'Mesolithic':
      return 'Post-glacial recolonization of northern Eurasia prior to the spread of farming.';
    case 'Neolithic & Steppe':
      return 'Agricultural expansion and Pontic-Caspian Steppe pastoralist migrations.';
    case 'Bell Beaker & Early Bronze':
      return 'Rapid Bell Beaker and Early Bronze Age metalworking networks across Atlantic and Central Europe.';
    case 'Later Bronze Age':
      return 'Middle-to-Late Bronze Age regional consolidation and pre-Collapse societies.';
    case 'Iron Age & Roman':
      return 'Classical Antiquity, Celtic/Germanic/Italic Iron Age tribes, and Roman provincial mobility.';
    case 'Early Medieval':
      return 'Migration Period, Insular medieval kingdoms, and early surname or clan formation horizons.';
    case 'Medieval & Later':
      return 'High-to-Late Medieval and early modern genealogical and surname timeframe.';
    default:
      return 'TMRCA is not yet resolved in this snapshot; additional Big Y or WGS testers help refine age estimates.';
  }
}

export function buildResearchGuidance(m: CladePageModel, config: AtlasPageConfig): string[] {
  const tips: string[] = [];
  const gap =
    m.bottleneckYrs ??
    (m.formedMean !== null && m.tmrcaMean !== null ? Math.max(0, m.tmrcaMean - m.formedMean) : null);
  if (gap !== null && gap >= 1500) {
    tips.push(
      `Deep bottleneck (${gap.toLocaleString('en')} yrs between formation and TMRCA): only one tested male line survived across this span, so the older formation date does not pinpoint when the branch entered a modern region.`,
    );
  } else if (gap !== null && gap >= 600) {
    tips.push(
      `Multi-century bottleneck (${gap.toLocaleString('en')} yrs): ancient DNA or closer cousin testing is needed to narrow where this line resided between ${fmtYear(m.formedMean)} and ${fmtYear(m.tmrcaMean)}.`,
    );
  }
  if (m.childCount === 0) {
    const snpNote =
      m.variantsCount !== null && m.variantsCount !== undefined && m.variantsCount > 0
        ? ` (${m.variantsCount.toLocaleString('en')} defining SNPs)`
        : '';
    tips.push(
      `Terminal leaf in this snapshot${snpNote}: no downstream sub-branches are yet named here. Big Y-700 or WGS testing by a known patrilineal cousin can split this leaf into new subclades.`,
    );
  } else if (m.isStarburst || m.childCount >= 8) {
    tips.push(
      `Multi-branch expansion (${m.childCount.toLocaleString('en')} direct sub-branches): high-resolution SNP testing (Big Y-700 or WGS) rather than STR markers alone is recommended to place kits into the right daughter clade.`,
    );
  }
  if (m.projectCoveragePct !== null && m.projectCoveragePct !== undefined && m.projectCoveragePct < 35) {
    tips.push(
      `Low FTDNA project coverage (${m.projectCoveragePct.toFixed(0)}% of known Big Y kits): joining the ${config.atlasShort} FTDNA group project pools private variants and sharpens downstream branching.`,
    );
  } else if (m.projects && m.projects.length > 0) {
    tips.push(
      `Relevant FTDNA group projects available (${m.projects.length} listed below): joining a regional or haplogroup project pools private SNP discoveries and STR modal comparisons.`,
    );
  } else if (m.testers < 25) {
    tips.push(
      `Small tested sample (${m.testers.toLocaleString('en')} ${lowercasePreservingAcronyms(m.testersLabel)}): recruiting known patrilineal relatives or surname-project matches to upgrade to Big Y-700 improves age bounds and downstream resolution.`,
    );
  }
  if (tips.length === 0) {
    tips.push(
      `Compare Big Y private variants and STR markers against closest matches in FTDNA Discover or ${config.atlasShort} group projects to uncover sub-branches younger than ${fmtYear(m.tmrcaMean)}.`,
    );
  }
  return tips;
}

export function buildCitationText(m: CladePageModel, config: AtlasPageConfig, hasAncient: boolean): string {
  const canonicalUrl = `${config.siteUrl}/clade/${encodeURIComponent(m.clade)}/`;
  const aadr = hasAncient ? ' with Allen Ancient DNA Resource (AADR v66.p1, doi:10.7910/DVN/FFIDCW)' : '';
  return `${m.clade} — ${config.atlasTitle}, snapshot of FTDNA Discover v${config.discoverVersion} (${config.generatedDate})${aadr}. ${canonicalUrl} (Aggregate data only; zero PII.)`;
}

export function buildForumSummary(
  m: CladePageModel,
  config: AtlasPageConfig,
  path: string[],
  format: 'markdown' | 'bbcode',
  refYear: number,
  nearest?: BurialMatch<CladeAncientSample> | null,
): string {
  const canonicalUrl = `${config.siteUrl}/clade/${encodeURIComponent(m.clade)}/`;
  const nick = m.subtitle || '';
  const gens = estimateGenerations(m.tmrcaMean, refYear);
  const era = classifyEra(m.tmrcaMean ?? m.formedMean);
  const sharePart = m.shareStat ? ` (${m.shareStat.value} ${lowercasePreservingAcronyms(m.shareStat.label)})` : '';
  const ageBits = [
    m.formedMean !== null ? `Formed ~${fmtYear(m.formedMean)}` : '',
    `TMRCA ~${fmtYear(m.tmrcaMean)}`,
    gens !== null ? `~${gens.toLocaleString('en')} gen at 30 yrs/gen` : '',
    era !== 'Undated' ? era : '',
  ]
    .filter(Boolean)
    .join(' · ');
  const shortPath = path.length > 6 ? `${path[0]} › … › ${path.slice(-5).join(' › ')}` : path.join(' › ');
  const topCountries = (m.countries?.rows ?? [])
    .filter((r) => r.count > 0)
    .sort((a, b) => (b.prevalencePct ?? -1) - (a.prevalencePct ?? -1) || b.count - a.count)
    .slice(0, 3)
    .map((r) =>
      r.prevalencePct !== null ? `${r.country} (${fmtPct(r.prevalencePct)})` : `${r.country} (${r.count.toLocaleString('en')})`,
    );
  const ancientLine = nearest
    ? `${nearest.total.toLocaleString('en')} ${nearest.total === 1 ? 'burial' : 'burials'} sharing ${nearest.shared}`
    : '';

  if (format === 'bbcode') {
    const lines = [
      `[b]${m.clade}[/b]${nick ? ` (${nick})` : ''} — ${config.atlasTitle}`,
      `[list]`,
      `[*][b]Testers:[/b] ${m.testers.toLocaleString('en')} ${lowercasePreservingAcronyms(m.testersLabel)}${sharePart}`,
      `[*][b]Age:[/b] ${ageBits}`,
      `[*][b]Lineage:[/b] ${shortPath}`,
    ];
    if (topCountries.length) {
      lines.push(`[*][b]Top regions${m.countries?.isInherited ? ` (${m.countries.ofClade})` : ''}:[/b] ${topCountries.join(', ')}`);
    }
    if (ancientLine) lines.push(`[*][b]Closest ancient DNA:[/b] ${ancientLine}`);
    lines.push(`[*][b]Source:[/b] [url=${canonicalUrl}]${config.atlasShort} Atlas (FTDNA Discover v${config.discoverVersion})[/url]`);
    lines.push(`[/list]`);
    return lines.join('\n');
  }

  const lines = [
    `**${m.clade}**${nick ? ` (${nick})` : ''} — ${config.atlasTitle}`,
    `- **Testers:** ${m.testers.toLocaleString('en')} ${lowercasePreservingAcronyms(m.testersLabel)}${sharePart}`,
    `- **Age:** ${ageBits}`,
    `- **Lineage:** ${shortPath}`,
  ];
  if (topCountries.length) {
    lines.push(`- **Top regions${m.countries?.isInherited ? ` (${m.countries.ofClade})` : ''}:** ${topCountries.join(', ')}`);
  }
  if (ancientLine) lines.push(`- **Closest ancient DNA:** ${ancientLine}`);
  lines.push(`- **Source:** [${config.atlasShort} Atlas · FTDNA Discover v${config.discoverVersion}](${canonicalUrl})`);
  return lines.join('\n');
}

function renderTimelineSvg(
  m: CladePageModel,
  parentTmrca: number | null,
): { svg: string; horizonNotes: string[]; renderedHorizons: typeof PALEOCLIMATE_HORIZONS } {
  if (m.formedMean === null && m.tmrcaMean === null) {
    return { svg: '', horizonNotes: [], renderedHorizons: [] };
  }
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
  const xMin = 36;
  const xMax = 804;
  const trackW = xMax - xMin;
  const xOf = (y: number) => xMin + ((y - domMin) / Math.max(1, domMax - domMin)) * trackW;

  const trackY = 74;
  const axisY = 130;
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
    `<svg viewBox="0 0 840 148" role="img" aria-labelledby="tl-title tl-desc">`,
    `<title id="tl-title">Estimated age and bottleneck timeline for ${esc(m.clade)}</title>`,
    `<desc id="tl-desc">Formed around ${esc(fmtYear(m.formedMean))}, shared ancestor around ${esc(fmtYear(m.tmrcaMean))}.</desc>`,
    `<rect x="${xMin}" y="${trackY - 18}" width="${trackW}" height="36" rx="6" class="svg-bg"/>`,
  );

  const renderedHorizons: typeof PALEOCLIMATE_HORIZONS = [];
  for (const h of horizons) {
    const x1 = Math.max(xMin, xOf(h.start));
    const x2 = Math.min(xMax, xOf(h.end));
    if (x2 - x1 < 2) continue;
    renderedHorizons.push(h);
    parts.push(`<rect x="${x1.toFixed(1)}" y="${trackY - 18}" width="${(x2 - x1).toFixed(1)}" height="36" fill="${esc(h.stroke)}" class="svg-horizon"><title>${esc(h.label)}</title></rect>`);
  }

  parts.push(`<line x1="${xMin}" y1="${trackY}" x2="${xMax}" y2="${trackY}" stroke-width="2" class="svg-line"/>`);

  if (!extendToPresent) {
    parts.push(
      `<line x1="792" y1="${trackY}" x2="808" y2="${trackY}" stroke-width="1.5" stroke-dasharray="3 3" class="svg-line"/>`,
      `<text x="834" y="${trackY + 4}" text-anchor="end" font-size="10.5" class="svg-muted">Now</text>`,
    );
  } else {
    const xNow = xOf(2026);
    parts.push(
      `<line x1="${xNow.toFixed(1)}" y1="${trackY - 16}" x2="${xNow.toFixed(1)}" y2="${trackY + 18}" stroke-width="1.5" class="svg-line"/>`,
      `<text x="${xNow.toFixed(1)}" y="${axisY}" text-anchor="end" font-size="10.5" class="svg-muted">Present</text>`,
    );
  }

  const labelLeft = fmtYearShort(domMin);
  parts.push(`<text x="${xMin}" y="${axisY}" text-anchor="start" font-size="10.5" class="svg-muted">${esc(labelLeft)}</text>`);
  if (extendToPresent) {
    parts.push(`<text x="${((xMin + xMax) / 2).toFixed(1)}" y="${axisY}" text-anchor="middle" font-size="10.5" class="svg-muted">${esc(fmtYearShort((domMin + domMax) / 2))}</text>`);
  } else {
    parts.push(`<text x="${xMax}" y="${axisY}" text-anchor="end" font-size="10.5" class="svg-muted">${esc(fmtYearShort(domMax))}</text>`);
  }

  const gap = m.formedMean !== null && m.tmrcaMean !== null ? Math.max(0, m.tmrcaMean - m.formedMean) : 0;
  if (m.formedMean !== null && m.tmrcaMean !== null) {
    const xf = xOf(m.formedMean);
    const xt = xOf(m.tmrcaMean);
    const spanW = Math.max(2, xt - xf);
    parts.push(
      `<rect x="${xf.toFixed(1)}" y="${trackY - 6}" width="${spanW.toFixed(1)}" height="12" rx="4" fill="${esc(m.groupColor)}" opacity="${gap >= 600 ? '0.45' : '0.32'}"/>`,
    );
    if (gap >= 600 && spanW > 76) {
      parts.push(
        `<text x="${((xf + xt) / 2).toFixed(1)}" y="${trackY - 10}" text-anchor="middle" font-size="10" font-weight="600" class="svg-text">${esc(fmtCompact(gap))} yr gap</text>`,
      );
    }
  }

  if (m.tmrcaOldest !== null && m.tmrcaOldest !== undefined && m.tmrcaYoungest !== null && m.tmrcaYoungest !== undefined) {
    const xl = xOf(Math.min(m.tmrcaOldest, m.tmrcaYoungest));
    const xh = xOf(Math.max(m.tmrcaOldest, m.tmrcaYoungest));
    parts.push(
      `<line x1="${xl.toFixed(1)}" y1="${trackY + 15}" x2="${xh.toFixed(1)}" y2="${trackY + 15}" stroke="${esc(m.groupColor)}" stroke-width="2.5" stroke-linecap="round"/>`,
      `<line x1="${xl.toFixed(1)}" y1="${trackY + 11}" x2="${xl.toFixed(1)}" y2="${trackY + 19}" stroke="${esc(m.groupColor)}" stroke-width="2"/>`,
      `<line x1="${xh.toFixed(1)}" y1="${trackY + 11}" x2="${xh.toFixed(1)}" y2="${trackY + 19}" stroke="${esc(m.groupColor)}" stroke-width="2"/>`,
    );
  }

  const hasFormed = m.formedMean !== null;
  const hasTmrca = m.tmrcaMean !== null;
  const xfRaw = hasFormed ? xOf(m.formedMean!) : 0;
  const xtRaw = hasTmrca ? xOf(m.tmrcaMean!) : 0;
  const tooClose = hasFormed && hasTmrca && Math.abs(xtRaw - xfRaw) < 165;

  let formedLblX = xfRaw;
  let formedLblY = 24;
  let formedAnchor = 'middle';
  let tmrcaLblX = xtRaw;
  let tmrcaLblY = 24;
  let tmrcaAnchor = 'middle';

  if (tooClose) {
    if (xfRaw < 150) {
      formedLblY = 20;
      formedAnchor = 'start';
      formedLblX = Math.max(16, xfRaw);
      tmrcaLblY = 44;
      tmrcaAnchor = 'start';
      tmrcaLblX = Math.min(824, Math.max(xtRaw, formedLblX + 10));
    } else if (xtRaw > 690) {
      tmrcaLblY = 20;
      tmrcaAnchor = 'end';
      tmrcaLblX = Math.min(824, xtRaw);
      formedLblY = 44;
      formedAnchor = 'end';
      formedLblX = Math.max(16, Math.min(xfRaw, tmrcaLblX - 10));
    } else {
      formedLblY = 20;
      formedAnchor = 'end';
      formedLblX = Math.max(16, xfRaw);
      tmrcaLblY = 44;
      tmrcaAnchor = 'start';
      tmrcaLblX = Math.min(824, Math.max(xtRaw, xfRaw + 8));
    }
  } else {
    if (hasFormed) {
      formedAnchor = xfRaw < 120 ? 'start' : xfRaw > 720 ? 'end' : 'middle';
      formedLblX = Math.max(16, Math.min(824, xfRaw));
    }
    if (hasTmrca) {
      tmrcaAnchor = xtRaw < 120 ? 'start' : xtRaw > 720 ? 'end' : 'middle';
      tmrcaLblX = Math.max(16, Math.min(824, xtRaw));
    }
  }

  if (hasFormed) {
    parts.push(
      `<circle cx="${xfRaw.toFixed(1)}" cy="${trackY}" r="6" fill="var(--surface)" stroke="${esc(m.groupColor)}" stroke-width="2.5"/>`,
      `<line x1="${xfRaw.toFixed(1)}" y1="${trackY - 7}" x2="${formedLblX.toFixed(1)}" y2="${formedLblY + 5}" stroke="${esc(m.groupColor)}" stroke-width="1" stroke-dasharray="2 2"/>`,
      `<text x="${formedLblX.toFixed(1)}" y="${formedLblY}" text-anchor="${formedAnchor}" font-size="11" font-weight="600" class="svg-text">Formed ${esc(fmtYearShort(m.formedMean!))}</text>`,
    );
  }

  if (hasTmrca) {
    parts.push(
      `<circle cx="${xtRaw.toFixed(1)}" cy="${trackY}" r="6.5" fill="${esc(m.groupColor)}" stroke="var(--surface)" stroke-width="2"/>`,
      `<line x1="${xtRaw.toFixed(1)}" y1="${trackY - 7}" x2="${tmrcaLblX.toFixed(1)}" y2="${tmrcaLblY + 5}" stroke="${esc(m.groupColor)}" stroke-width="1" stroke-dasharray="2 2"/>`,
      `<text x="${tmrcaLblX.toFixed(1)}" y="${tmrcaLblY}" text-anchor="${tmrcaAnchor}" font-size="11" font-weight="700" class="svg-text">TMRCA ${esc(fmtYearShort(m.tmrcaMean!))}</text>`,
    );
  }

  parts.push(`</svg>`);
  return { svg: parts.join(''), horizonNotes, renderedHorizons };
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
  const xOf = (y: number) => 36 + ((y - domMin) / Math.max(1, domMax - domMin)) * 768;

  const dots = dated
    .map((s) => {
      const cx = xOf(s.year_mean!).toFixed(1);
      const fill = s.color || accentColor;
      return `<circle cx="${cx}" cy="30" r="6" fill="${esc(fill)}" stroke="var(--surface)" stroke-width="1.8" opacity="0.9"><title>${esc(s.name)} (${esc(fmtYear(s.year_mean))}${s.country ? `, ${esc(s.country)}` : ''})</title></circle>`;
    })
    .join('');

  return `<div class="svg-wrap"><svg viewBox="0 0 840 68" role="img" aria-label="Timeline of oldest ancient burials sharing ${esc(shared)}">
<rect x="36" y="16" width="768" height="28" rx="6" class="svg-bg"/>
<line x1="36" y1="30" x2="804" y2="30" stroke-width="1.5" class="svg-line"/>
${dots}
<text x="36" y="60" text-anchor="start" font-size="10.5" class="svg-muted">${esc(fmtYearShort(minY))}</text>
<text x="420" y="60" text-anchor="middle" font-size="10.5" class="svg-muted">Oldest mapped burials sharing ${esc(shared)}</text>
<text x="804" y="60" text-anchor="end" font-size="10.5" class="svg-muted">${esc(fmtYearShort(maxY))}</text>
</svg></div>`;
}

let cachedWorldCountries: d3.GeoPermissibleObjects | null | undefined;
const featureBoundsCache = new WeakMap<object, [[number, number], [number, number]]>();

export function loadWorldCountriesGeoJson(): d3.GeoPermissibleObjects {
  if (cachedWorldCountries) return cachedWorldCountries;
  const req = createRequire(import.meta.url);
  const jsonPath = req.resolve('world-atlas/countries-110m.json');
  const topo = JSON.parse(readFileSync(jsonPath, 'utf8')) as Parameters<typeof feature>[0] & {
    objects: { countries: Parameters<typeof feature>[1] };
  };
  cachedWorldCountries = feature(topo, topo.objects.countries) as unknown as d3.GeoPermissibleObjects;
  return cachedWorldCountries;
}

function getFeatureBounds(f: object): [[number, number], [number, number]] {
  let b = featureBoundsCache.get(f);
  if (!b) {
    b = d3.geoBounds(f as d3.GeoPermissibleObjects);
    featureBoundsCache.set(f, b);
  }
  return b;
}

function filterWorldForBounds(
  world: d3.GeoPermissibleObjects,
  minLon: number,
  maxLon: number,
  minLat: number,
  maxLat: number,
): d3.GeoPermissibleObjects {
  const fc = world as { type?: string; features?: object[] };
  if (fc.type !== 'FeatureCollection' || !Array.isArray(fc.features)) return world;
  const vMinLon = minLon - 30;
  const vMaxLon = maxLon + 30;
  const vMinLat = minLat - 20;
  const vMaxLat = maxLat + 20;
  const kept = fc.features.filter((f) => {
    const [[bMinLon, bMinLat], [bMaxLon, bMaxLat]] = getFeatureBounds(f);
    if (bMaxLat < vMinLat || bMinLat > vMaxLat) return false;
    if (bMinLon > bMaxLon) return true;
    return bMaxLon >= vMinLon && bMinLon <= vMaxLon;
  });
  return { type: 'FeatureCollection', features: kept } as unknown as d3.GeoPermissibleObjects;
}

function roundSvgPath(d: string | null | undefined): string {
  if (!d) return '';
  return d.replace(/-?\d+\.\d+/g, (m) => Number(m).toFixed(1));
}

function truncTreeLabel(name: string, maxLen = 22): string {
  return name.length > maxLen ? `${name.slice(0, maxLen - 1)}…` : name;
}

export function renderMiniTreeSvg(args: {
  model: CladePageModel;
  parentModel: CladePageModel | null;
  siblings: CladePageModel[];
  children: CladePageModel[];
  hasPage: Set<string>;
}): string {
  const { model: m, parentModel, siblings, children, hasPage } = args;
  const shownSiblings = siblings.slice(0, 4);
  const extraSiblings = Math.max(0, siblings.length - shownSiblings.length);
  const col2Nodes = [m, ...shownSiblings];
  const shownChildren = children.slice(0, 5);
  const extraChildren = Math.max(0, children.length - shownChildren.length);

  const nodeH = 46;
  const gapY = 10;
  const stepY = nodeH + gapY;
  const topY = 34;

  const col2H = col2Nodes.length * nodeH + Math.max(0, col2Nodes.length - 1) * gapY + (extraSiblings > 0 ? 24 : 0);
  const col3Count = Math.max(1, shownChildren.length);
  const col3H = col3Count * nodeH + Math.max(0, col3Count - 1) * gapY + (extraChildren > 0 ? 24 : 0);
  const bodyH = Math.max(col2H, col3H, 58);
  const svgH = topY + bodyH + 14;

  const col1X = 16;
  const col1W = 210;
  const col2X = 305;
  const col2W = 230;
  const col3X = 614;
  const col3W = 210;

  const allNodes = [m, ...(parentModel ? [parentModel] : []), ...shownSiblings, ...shownChildren];
  const maxTesters = Math.max(1, ...allNodes.map((n) => n.testers));

  const renderNodeCard = (
    node: CladePageModel,
    x: number,
    y: number,
    w: number,
    isCurrent: boolean,
  ): string => {
    const barTrackW = w - 18;
    const barW = node.testers > 0 ? Math.max(4, Math.round((barTrackW * node.testers) / maxTesters)) : 4;
    const tmrcaStr =
      node.tmrcaMean !== null && Number.isFinite(node.tmrcaMean) ? ` · ${fmtYearShort(node.tmrcaMean)}` : '';
    const sub = `${fmtCompact(node.testers)} ${node.testers === 1 ? 'tester' : 'testers'}${tmrcaStr}`;
    const boxCls = isCurrent ? 'tree-box-cur' : 'tree-box';
    const titleFill = isCurrent ? 'var(--accent)' : 'var(--ink)';
    const inner = `<rect x="${x}" y="${y}" width="${w}" height="${nodeH}" rx="8" class="${boxCls}"/>
<title>${esc(node.clade)} (${node.testers.toLocaleString('en')} ${node.testers === 1 ? 'tester' : 'testers'})</title>
<text x="${x + 10}" y="${y + 18}" font-size="11.5" font-weight="700" fill="${titleFill}">${esc(truncTreeLabel(node.clade))}</text>
<text x="${x + 10}" y="${y + 32}" font-size="9.8" class="svg-muted">${esc(sub)}</text>
<rect x="${x + 9}" y="${y + 38}" width="${barTrackW}" height="4" rx="2" class="tree-bar-track"/>
<rect x="${x + 9}" y="${y + 38}" width="${barW}" height="4" rx="2" fill="${esc(node.groupColor)}" opacity="${node.testers > 0 ? '0.9' : '0.35'}"/>`;
    if (!isCurrent && hasPage.has(node.clade)) {
      return `<a href="${cladeHref(node.clade)}" class="tree-link">${inner}</a>`;
    }
    return inner;
  };

  const parts: string[] = [
    `<div class="svg-wrap tree-wrap"><svg viewBox="0 0 840 ${svgH}" role="img" aria-label="Local phylogeny mini-tree around ${esc(m.clade)}">`,
    `<text x="${col1X}" y="20" font-size="10" font-weight="700" class="svg-muted">PARENT</text>`,
    `<text x="${col2X}" y="20" font-size="10" font-weight="700" class="svg-muted">${shownSiblings.length ? 'CLADE &amp; SIBLINGS' : 'CURRENT CLADE'}</text>`,
    `<text x="${col3X}" y="20" font-size="10" font-weight="700" class="svg-muted">SUB-BRANCHES</text>`,
  ];

  const parentY = topY + Math.max(0, Math.round((col2Nodes.length * nodeH + Math.max(0, col2Nodes.length - 1) * gapY - nodeH) / 2));
  const parentMidY = parentY + nodeH / 2;
  const curMidY = topY + nodeH / 2;

  // Edges Parent -> Col 2
  col2Nodes.forEach((_, idx) => {
    const ny = topY + idx * stepY;
    const nMidY = ny + nodeH / 2;
    const x1 = col1X + col1W;
    const x2 = col2X;
    const cx = (x1 + x2) / 2;
    parts.push(
      `<path d="M ${x1} ${parentMidY} C ${cx} ${parentMidY}, ${cx} ${nMidY}, ${x2} ${nMidY}" class="${idx === 0 ? 'tree-edge-cur' : 'tree-edge'}"/>`,
    );
  });

  // Edges Current -> Col 3
  if (shownChildren.length > 0) {
    shownChildren.forEach((_, idx) => {
      const cy = topY + idx * stepY;
      const cMidY = cy + nodeH / 2;
      const x1 = col2X + col2W;
      const x2 = col3X;
      const cx = (x1 + x2) / 2;
      parts.push(`<path d="M ${x1} ${curMidY} C ${cx} ${curMidY}, ${cx} ${cMidY}, ${x2} ${cMidY}" class="tree-edge-cur"/>`);
    });
  } else {
    parts.push(`<line x1="${col2X + col2W}" y1="${curMidY}" x2="${col3X}" y2="${curMidY}" class="tree-edge" stroke-dasharray="4 3"/>`);
  }

  // Col 1: Parent
  if (parentModel) {
    parts.push(renderNodeCard(parentModel, col1X, parentY, col1W, false));
  } else if (m.parent) {
    const pLink = hasPage.has(m.parent);
    const pBox = `<rect x="${col1X}" y="${parentY}" width="${col1W}" height="${nodeH}" rx="8" class="tree-box-muted"/>
<text x="${col1X + 10}" y="${parentY + 19}" font-size="11.5" font-weight="700" class="svg-text">${esc(truncTreeLabel(m.parent))}</text>
<text x="${col1X + 10}" y="${parentY + 33}" font-size="9.8" class="svg-muted">Parent branch</text>`;
    parts.push(pLink ? `<a href="${cladeHref(m.parent)}" class="tree-link">${pBox}</a>` : pBox);
  } else {
    parts.push(
      `<rect x="${col1X}" y="${parentY}" width="${col1W}" height="${nodeH}" rx="8" class="tree-box-muted"/>`,
      `<text x="${col1X + 10}" y="${parentY + 19}" font-size="11" font-weight="600" class="svg-muted">Root of atlas</text>`,
      `<text x="${col1X + 10}" y="${parentY + 33}" font-size="9.8" class="svg-muted">No parent in dataset</text>`,
    );
  }

  // Col 2: Current + Siblings
  col2Nodes.forEach((n, idx) => {
    parts.push(renderNodeCard(n, col2X, topY + idx * stepY, col2W, idx === 0));
  });
  if (extraSiblings > 0) {
    const sy = topY + col2Nodes.length * stepY + 12;
    parts.push(
      `<a href="#sec-siblings" class="tree-link"><text x="${col2X + 4}" y="${sy}" font-size="10.5" font-weight="600" fill="var(--accent)">+${extraSiblings.toLocaleString('en')} more siblings ↓</text></a>`,
    );
  }

  // Col 3: Direct sub-branches or Terminal leaf
  if (shownChildren.length > 0) {
    shownChildren.forEach((c, idx) => {
      parts.push(renderNodeCard(c, col3X, topY + idx * stepY, col3W, false));
    });
    if (extraChildren > 0) {
      const ky = topY + shownChildren.length * stepY + 12;
      parts.push(
        `<a href="#sec-kids" class="tree-link"><text x="${col3X + 4}" y="${ky}" font-size="10.5" font-weight="600" fill="var(--accent)">+${extraChildren.toLocaleString('en')} more sub-branches ↓</text></a>`,
      );
    }
  } else {
    parts.push(
      `<rect x="${col3X}" y="${topY}" width="${col3W}" height="${nodeH}" rx="8" class="tree-box-muted"/>`,
      `<text x="${col3X + 10}" y="${topY + 19}" font-size="11" font-weight="600" class="svg-muted">Terminal leaf</text>`,
      `<text x="${col3X + 10}" y="${topY + 33}" font-size="9.8" class="svg-muted">0 sub-branches in dataset</text>`,
    );
  }

  parts.push(`</svg></div>`);
  return parts.join('');
}

export function renderMiniMapSvg<T extends CladeAncientSample>(args: {
  nearest: BurialMatch<T> | null;
  accentColor: string;
  worldFeatures?: d3.GeoPermissibleObjects | null;
}): { html: string; fallbackMode: boolean } {
  const { nearest, accentColor } = args;
  if (!nearest || nearest.total === 0) return { html: '', fallbackMode: false };

  const listedPins: { sample: T; label: string }[] = [];
  nearest.samples.forEach((s, idx) => {
    if (hasValidCoords(s)) listedPins.push({ sample: s, label: String(idx + 1) });
  });

  const usingFallback = listedPins.length === 0 && (nearest.geocodedSamples?.length ?? 0) > 0;
  const pins = usingFallback
    ? nearest.geocodedSamples!.map((s, idx) => ({ sample: s, label: `G${idx + 1}` }))
    : listedPins;

  if (pins.length === 0) {
    return {
      html: `<p class="map-fallback muted">No geocoded ancient DNA coordinates recorded at or below <strong>${esc(nearest.shared)}</strong> yet &mdash; ${nearest.total.toLocaleString('en')} pending-coordinate ${nearest.total === 1 ? 'record is' : 'records are'} listed below.</p>`,
      fallbackMode: false,
    };
  }

  const world = args.worldFeatures === undefined ? loadWorldCountriesGeoJson() : args.worldFeatures;
  const lons = pins.map((p) => p.sample.lon!);
  const lats = pins.map((p) => p.sample.lat!);
  const rawMinLon = Math.min(...lons);
  const rawMaxLon = Math.max(...lons);
  const rawMinLat = Math.min(...lats);
  const rawMaxLat = Math.max(...lats);
  const lonSpan = rawMaxLon - rawMinLon;
  const latSpan = rawMaxLat - rawMinLat;

  let projection: d3.GeoProjection;
  let scopedWorld = world;
  if (lonSpan > 180) {
    const globalMultiPoint: d3.GeoPermissibleObjects = {
      type: 'Feature',
      geometry: {
        type: 'MultiPoint',
        coordinates: [
          [-175, -55],
          [175, 76],
          [-175, 76],
          [175, -55],
        ],
      },
      properties: {},
    };
    projection = d3.geoNaturalEarth1().fitExtent(
      [
        [18, 18],
        [822, 282],
      ],
      globalMultiPoint,
    );
  } else {
    const padLon = Math.max(14, lonSpan * 0.28);
    const padLat = Math.max(9, latSpan * 0.28);
    const minLon = Math.max(-179.9, rawMinLon - padLon);
    const maxLon = Math.min(179.9, rawMaxLon + padLon);
    const minLat = Math.max(-60, rawMinLat - padLat);
    const maxLat = Math.min(82, rawMaxLat + padLat);
    if (world) scopedWorld = filterWorldForBounds(world, minLon, maxLon, minLat, maxLat);
    const bboxMultiPoint: d3.GeoPermissibleObjects = {
      type: 'Feature',
      geometry: {
        type: 'MultiPoint',
        coordinates: [
          [minLon, minLat],
          [maxLon, maxLat],
          [minLon, maxLat],
          [maxLon, minLat],
        ],
      },
      properties: {},
    };
    projection = d3.geoNaturalEarth1().fitExtent(
      [
        [18, 18],
        [822, 282],
      ],
      bboxMultiPoint,
    );
  }

  const pathGen = d3.geoPath(projection);
  const landPathD = scopedWorld ? roundSvgPath(pathGen(scopedWorld)) : '';

  const placed: [number, number][] = [];
  const pinMarkup: string[] = [];
  for (const p of pins) {
    const pt = projection([p.sample.lon!, p.sample.lat!]);
    if (!pt || !Number.isFinite(pt[0]) || !Number.isFinite(pt[1])) continue;
    const rawX = Math.max(28, Math.min(812, pt[0]));
    const rawY = Math.max(28, Math.min(272, pt[1]));
    let px = rawX;
    let py = rawY;
    for (let step = 0; step < 16; step++) {
      const collides = placed.some(([ox, oy]) => Math.hypot(px - ox, py - oy) < 19);
      if (!collides) break;
      const angle = step * 2.399963229728653;
      const dist = 16 + Math.floor(step / 4) * 8;
      px = Math.max(30, Math.min(810, rawX + Math.cos(angle) * dist));
      py = Math.max(30, Math.min(270, rawY + Math.sin(angle) * dist));
    }
    placed.push([px, py]);
    const color = p.sample.color || accentColor;
    const shifted = Math.hypot(px - rawX, py - rawY) > 10;
    const leader = shifted
      ? `<circle cx="${rawX.toFixed(1)}" cy="${rawY.toFixed(1)}" r="2.5" fill="${esc(color)}"/><line x1="${rawX.toFixed(1)}" y1="${rawY.toFixed(1)}" x2="${px.toFixed(1)}" y2="${py.toFixed(1)}" stroke="${esc(color)}" stroke-width="1" stroke-dasharray="2 2"/>`
      : '';
    const tip = `${p.label}: ${p.sample.name} (${fmtYear(p.sample.year_mean)}${p.sample.site ? `, ${p.sample.site}` : ''}${p.sample.country ? `, ${p.sample.country}` : ''})`;
    pinMarkup.push(
      `${leader}<g><title>${esc(tip)}</title><circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="9.5" fill="var(--surface)" stroke="${esc(color)}" stroke-width="2.4"/><text x="${px.toFixed(1)}" y="${(py + 3.4).toFixed(1)}" text-anchor="middle" font-size="9.2" font-weight="700" class="svg-text">${esc(p.label)}</text></g>`,
    );
  }

  const keyHtml = usingFallback
    ? `<p class="map-key faint">Map shows geocoded burials sharing ${esc(nearest.shared)} (${pins
        .map((p) => `${esc(p.label)}: ${esc(p.sample.name)}${p.sample.country ? ` (${esc(p.sample.country)})` : ''}`)
        .join('; ')}) because the oldest ${nearest.samples.length} listed below are awaiting coordinates.</p>`
    : '';

  const svg = `<div class="svg-wrap"><svg viewBox="0 0 840 300" role="img" aria-label="Regional map of ancient DNA burials sharing ${esc(nearest.shared)}">
<defs><clipPath id="mm-clip"><rect x="18" y="18" width="804" height="264" rx="6"/></clipPath></defs>
<rect x="18" y="18" width="804" height="264" rx="6" class="mm-ocean"/>
<g clip-path="url(#mm-clip)">${landPathD ? `<path d="${landPathD}" class="mm-land"/>` : ''}${pinMarkup.join('')}</g>
<rect x="18" y="18" width="804" height="264" rx="6" fill="none" class="svg-line" stroke-width="1"/>
</svg></div>${keyHtml}`;

  return { html: svg, fallbackMode: usingFallback };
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
  return `<div class="suite-bar"><div class="suite-inner"><nav class="suite-links" aria-label="Y-DNA Atlas Suite"><span class="suite-label">Y-DNA Atlases</span>${links}</nav><div class="suite-actions"><a class="suite-dir" href="${upPrefix === '../../' ? '../' : './'}">All subclades</a><button type="button" id="theme-toggle-btn" class="theme-btn" aria-pressed="false" title="Switch to Soft Dusk low-glare reading theme">◐ Dusk</button></div></div></div>`;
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
  const themeInitScript = `<script>(function(){try{var t=localStorage.getItem('ydna-atlas-theme');if(t==='dusk'||t==='light')document.documentElement.setAttribute('data-theme',t);}catch(e){}})();</script>`;
  const themeToggleScript = `<script>(function(){var r=document.documentElement,b=document.getElementById('theme-toggle-btn');if(!b)return;var m=window.matchMedia&&window.matchMedia('(prefers-color-scheme:dark)');function cur(){var a=r.getAttribute('data-theme');if(a==='dusk'||a==='light')return a;return m&&m.matches?'dusk':'light';}function apply(mode){r.setAttribute('data-theme',mode);b.textContent=mode==='dusk'?'☀ Paper':'◐ Dusk';b.setAttribute('aria-pressed',String(mode==='dusk'));b.setAttribute('title',mode==='dusk'?'Switch to Warm Paper daytime theme':'Switch to Soft Dusk low-glare reading theme');}apply(cur());b.addEventListener('click',function(){var next=cur()==='dusk'?'light':'dusk';apply(next);try{localStorage.setItem('ydna-atlas-theme',next);}catch(e){}});})();</script>`;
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
${themeInitScript}
<link rel="stylesheet" href="${esc(opts.cssHref)}">
${ldTag}
</head>
<body>
${renderSuiteBar(opts.config.atlasId, opts.suiteClade, opts.suitePath, opts.upPrefix)}
<main class="wrap">
${opts.body}
</main>
<footer><div class="wrap">${opts.config.footerHtml}</div></footer>
${themeToggleScript}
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
  parentModel?: CladePageModel | null;
  children: CladePageModel[];
  siblings: CladePageModel[];
  hasPage: Set<string>;
  aliases: string[];
  nearest: BurialMatch<T> | null;
  worldFeatures?: d3.GeoPermissibleObjects | null;
}): string {
  const { config, model: m, path, parentTmrca, parentModel = null, children, siblings, hasPage, aliases, nearest, worldFeatures } = args;
  const pageTitle = m.title
    ? `${m.title} · ${config.atlasShort} Y-DNA Atlas`
    : `${m.clade} · ${config.atlasShort} Y-DNA Atlas`;
  const nick = m.subtitle || '';
  const descBits = [
    `${m.clade}${nick ? ` (${nick})` : ''}`,
    `${m.testers.toLocaleString('en')} ${lowercasePreservingAcronyms(m.testersLabel)}`,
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
    `<strong>${m.testers.toLocaleString('en')}</strong> ${esc(lowercasePreservingAcronyms(m.testersLabel))} belong to <strong>${esc(m.clade)}</strong>`,
  );
  if (m.shareStat) leadParts[0] += ` (${esc(m.shareStat.value)} ${esc(lowercasePreservingAcronyms(m.shareStat.label))}).`;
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

  // KPIs (fold shareStat into primary Testers KPI card for a balanced grid)
  const kpis: { value: string; label: string; sub?: string }[] = [
    {
      value: m.testers.toLocaleString('en'),
      label: m.testersLabel,
      sub: m.shareStat ? `${m.shareStat.value} ${lowercasePreservingAcronyms(m.shareStat.label)}` : undefined,
    },
  ];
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
  const { svg: timelineSvg, horizonNotes, renderedHorizons } = renderTimelineSvg(m, parentTmrca);
  const horizonLegendHtml = renderedHorizons.length
    ? `<div class="horizon-legend" aria-label="Paleoclimate horizons">${renderedHorizons
        .map(
          (h) =>
            `<span class="horizon-chip" title="${esc(h.label)}"><i class="horizon-swatch" style="background:${esc(h.stroke)}" aria-hidden="true"></i><span>${esc(h.shortLabel)}</span> <span class="faint">(${esc(fmtYearShort(h.start))}–${esc(fmtYearShort(h.end))})</span></span>`,
        )
        .join('')}</div>`
    : '';

  // Geographic footprint + Homeland/Diaspora & Enrichment callouts
  let geoSection = '';
  if (m.countries && m.countries.rows.length > 0) {
    const allPositive = m.countries.rows.filter((r) => r.count > 0);
    const sorted = [...allPositive]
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
      const hasDiasporaFlag = allPositive.some((r) => r.isDiaspora !== undefined);
      const hasEnrich = allPositive.some((r) => r.enrichment !== null && r.enrichment !== undefined);
      const enrichLabel = allPositive.find((r) => r.enrichmentLabel)?.enrichmentLabel ?? 'Enrichment';

      const callouts: string[] = [];
      if (hasDiasporaFlag) {
        const homeRows = allPositive
          .filter((r) => !r.isDiaspora)
          .sort((a, b) => (b.prevalencePct ?? -1) - (a.prevalencePct ?? -1) || b.count - a.count);
        const topHome = homeRows[0];
        if (topHome) {
          const homeSubParts = [
            topHome.prevalencePct !== null
              ? `${fmtPct(topHome.prevalencePct)} prevalence`
              : `${topHome.count.toLocaleString('en')} testers`,
            topHome.enrichment !== null && topHome.enrichment !== undefined
              ? `${topHome.enrichment.toFixed(1)}× ${topHome.enrichmentLabel ?? 'avg'}`
              : '',
          ].filter(Boolean);
          callouts.push(
            `<div class="geo-callout"><div class="geo-callout-lbl">Top Homeland</div><div class="geo-callout-val">${esc(topHome.country)}</div><div class="geo-callout-sub">${esc(homeSubParts.join(' · '))}</div></div>`,
          );
        }
      }
      if (hasEnrich) {
        const topEnrich = [...allPositive]
          .filter((r) => r.enrichment !== null && r.enrichment !== undefined && r.enrichment >= 1.2)
          .sort((a, b) => (b.enrichment ?? 0) - (a.enrichment ?? 0))[0];
        if (topEnrich) {
          callouts.push(
            `<div class="geo-callout"><div class="geo-callout-lbl">Peak Enrichment</div><div class="geo-callout-val">${esc(topEnrich.country)} (${topEnrich.enrichment!.toFixed(1)}×)</div><div class="geo-callout-sub">${esc(topEnrich.enrichmentLabel ?? 'vs. atlas avg')}${topEnrich.isDiaspora ? ' · diaspora' : ''}</div></div>`,
          );
        }
      }
      if (hasDiasporaFlag) {
        const diasporaRows = allPositive.filter((r) => r.isDiaspora === true);
        const diasporaCount = diasporaRows.reduce((s, r) => s + r.count, 0);
        const totalCount = allPositive.reduce((s, r) => s + r.count, 0);
        const totalKnownShare = allPositive.reduce((s, r) => s + (r.shareOfKnownPct ?? 0), 0);
        const diasporaPct =
          totalKnownShare > 0
            ? diasporaRows.reduce((s, r) => s + (r.shareOfKnownPct ?? 0), 0)
            : totalCount > 0
              ? (100 * diasporaCount) / totalCount
              : 0;
        callouts.push(
          `<div class="geo-callout"><div class="geo-callout-lbl">Diaspora Share</div><div class="geo-callout-val">${esc(fmtPct(diasporaPct))}</div><div class="geo-callout-sub">${diasporaRows.length ? `${diasporaRows.length} diaspora ${diasporaRows.length === 1 ? 'country' : 'countries'} (${diasporaCount.toLocaleString('en')} testers)` : 'Concentrated in homeland countries'}</div></div>`,
        );
      }
      const calloutsHtml = callouts.length ? `<div class="geo-callouts">${callouts.join('')}</div>` : '';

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
              ? `<td class="num">${
                  r.enrichment !== null && r.enrichment !== undefined
                    ? r.enrichment >= 1.5
                      ? `<span class="enrich-badge">${r.enrichment.toFixed(2)}×</span>`
                      : `${r.enrichment.toFixed(2)}×`
                    : '—'
                }</td>`
              : '';
          const originPill = hasDiasporaFlag
            ? r.isDiaspora
              ? ' <span class="geo-pill geo-pill-diaspora">Diaspora</span>'
              : ' <span class="geo-pill geo-pill-homeland">Homeland</span>'
            : '';
          return `<tr>
<td>${esc(r.country)}${originPill}</td>
<td class="bar-cell"><div class="bar-track"><div class="bar-fill" style="width:${pctW}%;background:${esc(m.groupColor)}"></div></div></td>
<td class="num">${r.count.toLocaleString('en')}</td>
${prevCell}${extraCell}
</tr>`;
        })
        .join('');
      geoSection = `<section class="panel" aria-labelledby="sec-geo">
<div class="panel-head"><h2 id="sec-geo">Where ${esc(m.countries.ofClade)} is most common</h2><span class="faint">Top ${sorted.length} countries</span></div>
${inheritedNote}
${calloutsHtml}
<div class="scroll-x"><table>
<thead><tr><th>Country</th><th aria-hidden="true"></th><th class="num">Tested</th>${hasPrev ? '<th class="num">Share of country</th>' : ''}${hasLiving ? '<th class="num">Est. living men</th>' : hasEnrich ? `<th class="num">${esc(enrichLabel)}</th>` : ''}</tr></thead>
<tbody>${rowsHtml}</tbody>
</table></div>
</section>`;
    }
  }

  // Lineage ladder & mini-tree
  const renderChain = (list: string[]) =>
    list
      .map((c) => (c === m.clade ? `<strong>${esc(c)}</strong>` : cladeLink(c, hasPage)))
      .join('<span class="sep">&rsaquo;</span>');
  const lineageHtml =
    path.length > 10
      ? `<p class="chain">${cladeLink(path[0], hasPage)}<span class="sep">&rsaquo;</span><span class="faint">&hellip;</span><span class="sep">&rsaquo;</span>${renderChain(path.slice(-8))}</p>
<details><summary>Show all ${path.length} lineage steps</summary><p class="chain">${renderChain(path)}</p></details>`
      : `<p class="chain">${renderChain(path)}</p>`;
  const miniTreeHtml = renderMiniTreeSvg({ model: m, parentModel, siblings, children, hasPage });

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
<td class="num"><a class="vs-link" href="../../?tab=compare&amp;a=${encodeURIComponent(m.clade)}&amp;b=${encodeURIComponent(c.clade)}" title="Compare ${esc(m.clade)} vs ${esc(c.clade)} MRCA">vs</a></td>
</tr>`;
    };
    const visible = children.slice(0, 24);
    const rest = children.slice(24);
    childrenSection = `<section class="panel" aria-labelledby="sec-kids">
<div class="panel-head"><h2 id="sec-kids">Direct sub-branches (${children.length})</h2><span class="faint">Sorted by tester count</span></div>
<div class="scroll-x"><table>
<thead><tr><th>Branch</th><th aria-hidden="true"></th><th class="num">Tested</th><th class="num">TMRCA</th><th class="num">Sub-branches</th><th class="num">Compare</th></tr></thead>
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
      ? `<div id="sec-siblings" style="margin-top:1rem;"><h3 class="muted">Other branches under ${cladeLink(m.parent, hasPage)}</h3><div class="chips">${siblings
          .slice(0, 8)
          .map(
            (s) =>
              `<span class="chip-pair"><a href="${cladeHref(s.clade)}">${esc(s.clade)}<span>${fmtCompact(s.testers)}</span></a><a class="chip-vs" href="../../?tab=compare&amp;a=${encodeURIComponent(m.clade)}&amp;b=${encodeURIComponent(s.clade)}" title="Compare ${esc(m.clade)} vs ${esc(s.clade)} MRCA" aria-label="Compare ${esc(m.clade)} vs ${esc(s.clade)}">vs</a></span>`,
          )
          .join('')}</div></div>`
      : '';

  // Closest ancient burials
  let ancientSection = '';
  if (nearest && nearest.samples.length > 0) {
    const miniMap = renderMiniMapSvg({ nearest, accentColor: m.groupColor, worldFeatures });
    const timelineStrip = renderBurialTimelineSvg(nearest.samples, nearest.shared, m.groupColor);
    const listHtml = nearest.samples
      .map((s, idx) => {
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
        const pendingTag = !hasValidCoords(s) ? ' <span class="badge">Pending coords</span>' : '';
        return `<li>
<div class="burial-top"><span><span class="burial-num" aria-label="Map marker ${idx + 1}">#${idx + 1}</span><strong>${esc(s.name)}</strong>${pendingTag}</span><span class="faint">${esc(s.haplogroup)}</span></div>
<div class="burial-meta">${metaBits.map((b) => esc(b)).join(' &middot; ')}</div>
<div class="burial-cite">${esc(cite.citation)} &middot; <a href="${esc(cite.doiUrl)}" target="_blank" rel="noopener">DOI ${esc(cite.doi)}</a></div>
</li>`;
      })
      .join('');
    ancientSection = `<section class="panel" aria-labelledby="sec-ancient">
<div class="panel-head"><h2 id="sec-ancient">Closest ancient DNA burials</h2><span class="faint">${nearest.total.toLocaleString('en')} mapped</span></div>
<p class="muted" style="margin:0 0 .5rem;">${nearest.total.toLocaleString('en')} published ${nearest.total === 1 ? 'burial shares' : 'burials share'} <strong>${cladeLink(nearest.shared, hasPage)}</strong> with ${esc(m.clade)}.${nearest.total > nearest.samples.length ? ` Showing the oldest ${nearest.samples.length}:` : ''}</p>
${miniMap.html}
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

  // Research context, generations & copy/export payloads
  const refYear = snapshotRefYear(config.generatedDate);
  const gens = estimateGenerations(m.tmrcaMean, refYear);
  const guidanceItems = buildResearchGuidance(m, config);
  const researchSection = `<section class="panel research-panel" aria-labelledby="sec-research">
<div class="panel-head"><h2 id="sec-research">Research context &amp; next steps</h2><span class="faint">${gens !== null ? `~${gens.toLocaleString('en')} generations to MRCA (~30 yrs/gen)` : 'Age estimate pending'}</span></div>
<p class="era-summary"><strong>${esc(era)}</strong> &mdash; ${esc(describeEraContext(era))}</p>
<ul class="guidance-list">${guidanceItems.map((tip) => `<li>${esc(tip)}</li>`).join('')}</ul>
</section>`;

  const jsonRecord = {
    clade: m.clade,
    parent: m.parent,
    title: m.title ?? m.clade,
    subtitle: m.subtitle ?? null,
    group: m.groupLabel,
    testers: m.testers,
    testers_label: m.testersLabel,
    formed_mean: m.formedMean,
    tmrca_mean: m.tmrcaMean,
    tmrca_oldest: m.tmrcaOldest ?? null,
    tmrca_youngest: m.tmrcaYoungest ?? null,
    bottleneck_yrs: gap,
    child_count: m.childCount,
    variants_count: m.variantsCount ?? null,
    era,
    estimated_generations: gens,
    lineage: path,
    top_countries: m.countries?.rows.slice(0, 10).map((r) => ({ country: r.country, count: r.count, prevalence_pct: r.prevalencePct, is_diaspora: r.isDiaspora ?? null })) ?? [],
    closest_burials: nearest
      ? {
          shared_clade: nearest.shared,
          total: nearest.total,
          samples: nearest.samples.map((s) => ({ code: s.code, name: s.name, haplogroup: s.haplogroup, year_mean: s.year_mean, country: s.country ?? null, site: s.site ?? null, doi: s.doi ?? null })),
        }
      : null,
    _provenance: {
      atlas: config.atlasId,
      discover_version: config.discoverVersion,
      snapshot_date: config.generatedDate,
      url: `${config.siteUrl}/clade/${encodeURIComponent(m.clade)}/`,
      zero_pii: true,
    },
  };
  const copyPayload = {
    citation: buildCitationText(m, config, Boolean(nearest && nearest.total > 0)),
    markdown: buildForumSummary(m, config, path, 'markdown', refYear, nearest),
    bbcode: buildForumSummary(m, config, path, 'bbcode', refYear, nearest),
    json: jsonRecord,
  };
  const copyScript = `<script type="application/json" id="clade-copy-data">${escJsonLd(copyPayload)}</script>
<script>(function(){var dEl=document.getElementById('clade-copy-data'),st=document.getElementById('copy-status'),pBtn=document.getElementById('print-dossier-btn'),jBtn=document.getElementById('download-json-btn');if(pBtn){pBtn.addEventListener('click',function(){window.print();});}if(!dEl)return;var payload={};try{payload=JSON.parse(dEl.textContent||'{}');}catch(e){return;}var timer=null;function say(msg){if(!st)return;st.textContent=msg;if(timer)clearTimeout(timer);timer=setTimeout(function(){st.textContent='';},2600);}if(jBtn&&payload.json){jBtn.addEventListener('click',function(){var blob=new Blob([JSON.stringify(payload.json,null,2)+'\\n'],{type:'application/json;charset=utf-8;'});var u=URL.createObjectURL(blob);var a=document.createElement('a');a.href=u;a.download=(payload.json.clade||'clade')+'-atlas.json';document.body.appendChild(a);a.click();document.body.removeChild(a);setTimeout(function(){URL.revokeObjectURL(u);},2000);say('Downloaded JSON');});}function fallbackCopy(txt){var ta=document.createElement('textarea');ta.value=txt;ta.setAttribute('readonly','');ta.style.position='fixed';ta.style.opacity='0';document.body.appendChild(ta);ta.select();var ok=false;try{ok=document.execCommand('copy');}catch(e){}document.body.removeChild(ta);return ok;}[].forEach.call(document.querySelectorAll('[data-copy-key]'),function(btn){btn.addEventListener('click',function(){var key=btn.getAttribute('data-copy-key'),txt=payload[key];if(!txt)return;var label=key==='citation'?'Copied citation':key==='markdown'?'Copied Markdown summary':'Copied BBCode summary';if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(txt).then(function(){say(label);},function(){say(fallbackCopy(txt)?label:'Copy failed');});}else{say(fallbackCopy(txt)?label:'Copy unavailable');}});});})();</script>`;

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
<a class="btn" href="../../?tab=compare&amp;a=${encodeURIComponent(m.clade)}">Compare MRCA</a>
${m.extraAction ? `<a class="btn" href="${esc(m.extraAction.href)}">${esc(m.extraAction.label)}</a>` : ''}
${m.deepAtlasUrl ? `<a class="btn" href="${esc(m.deepAtlasUrl)}">Deep subclade atlas &rarr;</a>` : ''}
<a class="btn btn-ghost" href="${esc(m.discoverUrl)}" target="_blank" rel="noopener">FTDNA Discover &nearr;</a>
<a class="btn btn-ghost" href="${esc(yfullUrl(m.clade))}" target="_blank" rel="noopener">YFull &nearr;</a>
</div>
<div class="cite-actions" aria-label="Researcher export tools">
<button type="button" class="btn-tool" data-copy-key="citation">Copy Citation</button>
<button type="button" class="btn-tool" data-copy-key="markdown">Copy Markdown</button>
<button type="button" class="btn-tool" data-copy-key="bbcode">Copy BBCode</button>
<button type="button" class="btn-tool" id="print-dossier-btn">Print Dossier</button>
<button type="button" class="btn-tool" id="download-json-btn">Download JSON</button>
<span id="copy-status" class="copy-status" role="status" aria-live="polite"></span>
</div>
</header>

<section class="kpis" aria-label="Key metrics" data-kpi-count="${kpis.length}">
${kpis
  .map(
    (k) =>
      `<div class="kpi"><div class="kpi-val">${esc(k.value)}</div><div class="kpi-lbl">${esc(k.label)}</div>${k.sub ? `<div class="kpi-sub">${esc(k.sub)}</div>` : ''}</div>`,
  )
  .join('')}
</section>

${
  timelineSvg
    ? `<section class="panel" aria-labelledby="sec-time">
<div class="panel-head"><h2 id="sec-time">Age &amp; bottleneck timeline</h2><span class="faint">${esc(era)}</span></div>
<div class="svg-wrap">${timelineSvg}</div>
${horizonLegendHtml}
${horizonNotes.map((n) => `<p class="faint" style="margin:.45rem 0 0;">${esc(n)}</p>`).join('')}
</section>`
    : ''
}

${researchSection}

${geoSection}

<section class="panel" aria-labelledby="sec-lineage">
<div class="panel-head"><h2 id="sec-lineage">Lineage</h2>${m.depth !== undefined ? `<span class="faint">Depth ${m.depth}</span>` : ''}</div>
${lineageHtml}
${miniTreeHtml}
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
    extraScript: copyScript,
  });
}

export function renderIndexPageHtml(args: {
  config: AtlasPageConfig;
  models: CladePageModel[];
  aliasMap: Map<string, string[]>;
  directAncientSet?: Set<string>;
}): string {
  const { config, models, aliasMap, directAncientSet = new Set<string>() } = args;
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

  const eraOrder = [
    'Ice Age & Paleolithic',
    'Mesolithic',
    'Neolithic & Steppe',
    'Bell Beaker & Early Bronze',
    'Later Bronze Age',
    'Iron Age & Roman',
    'Early Medieval',
    'Medieval & Later',
    'Undated',
  ];
  const presentEras = new Set(models.map((m) => classifyEra(m.tmrcaMean ?? m.formedMean)));
  const eraOptionsHtml = eraOrder
    .filter((e) => presentEras.has(e))
    .map((e) => `<option value="${esc(e)}">${esc(e)}</option>`)
    .join('');
  const hasMajorBranches = models.some((m) => m.isMajorClade);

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
          const era = classifyEra(m.tmrcaMean ?? m.formedMean);
          const gap =
            m.bottleneckYrs ?? (m.formedMean !== null && m.tmrcaMean !== null ? Math.max(0, m.tmrcaMean - m.formedMean) : null);
          const q = [m.clade, m.subtitle ?? '', ...al, m.groupLabel, era].join(' ').toLowerCase();
          const tmrcaVal = m.tmrcaMean !== null && Number.isFinite(m.tmrcaMean) ? String(Math.round(m.tmrcaMean)) : '';
          const formedVal = m.formedMean !== null && Number.isFinite(m.formedMean) ? String(Math.round(m.formedMean)) : '';
          const gapVal = gap !== null && Number.isFinite(gap) ? String(Math.round(gap)) : '';
          const tmrcaLbl = m.tmrcaMean !== null && Number.isFinite(m.tmrcaMean) ? fmtYearShort(m.tmrcaMean) : 'undated';
          const isStar = m.isStarburst || m.childCount >= 5 ? '1' : '0';
          const isBot = m.isBottleneck || (gap ?? 0) >= 1500 ? '1' : '0';
          const isAnc = directAncientSet.has(m.clade) ? '1' : '0';
          return `<li data-clade="${esc(m.clade)}" data-q="${esc(q)}" data-testers="${m.testers}" data-tmrca="${tmrcaVal}" data-formed="${formedVal}" data-gap="${gapVal}" data-kids="${m.childCount}" data-era="${esc(era)}" data-group="${esc(m.groupLabel)}" data-major="${m.isMajorClade ? '1' : '0'}" data-starburst="${isStar}" data-bottleneck="${isBot}" data-ancient="${isAnc}"><a href="./${encodeURIComponent(m.clade)}/"><strong>${esc(m.clade)}</strong><span>${fmtCompact(m.testers)} &middot; ${esc(tmrcaLbl)}</span></a></li>`;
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
<p class="lead">Every branch in this atlas dataset has its own static page with an age &amp; bottleneck timeline, local phylogeny mini-tree, ancient DNA mini-map, geographic breakdown, and citation tools.</p>
<div class="idx-controls">
<input id="clade-filter" type="search" placeholder="Filter SNP, alias, group, or era…" aria-label="Filter subclades">
<select id="clade-sort" aria-label="Sort subclades">
<option value="grouped">Grouped A–Z</option>
<option value="testers">Most Testers</option>
<option value="oldest">Oldest TMRCA</option>
<option value="youngest">Youngest TMRCA</option>
<option value="starbursts">Most Sub-branches</option>
<option value="bottlenecks">Longest Bottlenecks</option>
</select>
<select id="clade-era" aria-label="Filter by historical era">
<option value="">All Eras</option>
${eraOptionsHtml}
</select>
<button type="button" id="clade-export-csv" class="btn-tool">Export CSV</button>
<span id="filter-count" class="faint" role="status" aria-live="polite">${models.length.toLocaleString('en')} branches</span>
</div>
<div class="idx-traits" role="group" aria-label="Filter by branch trait">
<button type="button" class="trait-btn" data-trait="" aria-pressed="true">All</button>
${hasMajorBranches ? '<button type="button" class="trait-btn" data-trait="major" aria-pressed="false">Major Branches</button>' : ''}
<button type="button" class="trait-btn" data-trait="starburst" aria-pressed="false">Starbursts</button>
<button type="button" class="trait-btn" data-trait="bottleneck" aria-pressed="false">Deep Bottlenecks</button>
<button type="button" class="trait-btn" data-trait="ancient" aria-pressed="false">Has Ancient DNA</button>
</div>
<div class="idx-jump-wrap" id="idx-jump-wrap"><div class="chips" aria-label="Jump to group">${jumpChips}</div></div>
</header>
<section id="idx-ranked" class="idx-ranked" aria-live="polite" hidden><ol id="idx-ranked-list" class="ranked-grid"></ol></section>
<div id="idx-empty" class="idx-empty" hidden>No subclades match your current filter. Clear search or switch trait/era filters to view all branches.</div>
${sectionsHtml}`;

  const extraScript = `<script>
(function(){
var fIn=document.getElementById('clade-filter'),sSel=document.getElementById('clade-sort'),eSel=document.getElementById('clade-era'),cnt=document.getElementById('filter-count'),expBtn=document.getElementById('clade-export-csv'),jumpWrap=document.getElementById('idx-jump-wrap'),rankedSec=document.getElementById('idx-ranked'),rankedList=document.getElementById('idx-ranked-list'),emptyEl=document.getElementById('idx-empty');
if(!fIn||!sSel||!eSel)return;
var groups=[].slice.call(document.querySelectorAll('.idx-group'));
var items=[].slice.call(document.querySelectorAll('.idx-grid li[data-clade]'));
var traitBtns=[].slice.call(document.querySelectorAll('.trait-btn'));
var activeTrait='';
var atlasId=${escJsonLd(config.atlasId)};
var siteBase=${escJsonLd(`${config.siteUrl}/clade/`)};
function fmtY(v){if(v==='')return 'undated';var n=Number(v);if(!isFinite(n))return 'undated';var a=Math.abs(n);if(a>=10000)return (a/1000).toFixed(a%1000===0?0:1)+'k '+(n<0?'BCE':'CE');return a.toLocaleString('en')+' '+(n<0?'BCE':'CE');}
function fmtN(n){if(n>=1000000)return (n/1000000).toFixed(n>=10000000?0:1)+'M';if(n>=10000)return (n/1000).toFixed(n>=100000?0:1)+'k';return n.toLocaleString('en');}
function csvCell(v){var s=v===null||v===undefined?'':String(v);if(/^[=+\\-@\\t\\r]/.test(s))s="'"+s;return /[",\\r\\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;}
function numOrNull(s){if(s==='')return null;var n=Number(s);return isFinite(n)?n:null;}
function matchTrait(li){if(!activeTrait)return true;return li.getAttribute('data-'+activeTrait)==='1';}
function sortItems(arr,mode){
  return arr.slice().sort(function(a,b){
    var ta=numOrNull(a.getAttribute('data-tmrca')),tb=numOrNull(b.getAttribute('data-tmrca'));
    var ga=numOrNull(a.getAttribute('data-gap')),gb=numOrNull(b.getAttribute('data-gap'));
    if(mode==='testers')return Number(b.getAttribute('data-testers'))-Number(a.getAttribute('data-testers'))||a.getAttribute('data-clade').localeCompare(b.getAttribute('data-clade'));
    if(mode==='oldest'){if(ta===null&&tb===null)return 0;if(ta===null)return 1;if(tb===null)return -1;return ta-tb;}
    if(mode==='youngest'){if(ta===null&&tb===null)return 0;if(ta===null)return 1;if(tb===null)return -1;return tb-ta;}
    if(mode==='starbursts')return Number(b.getAttribute('data-kids'))-Number(a.getAttribute('data-kids'))||Number(b.getAttribute('data-testers'))-Number(a.getAttribute('data-testers'));
    if(mode==='bottlenecks'){if(ga===null&&gb===null)return 0;if(ga===null)return 1;if(gb===null)return -1;return gb-ga;}
    return 0;
  });
}
function metricFor(li,mode){
  if(mode==='testers')return fmtN(Number(li.getAttribute('data-testers')))+' tested';
  if(mode==='oldest'||mode==='youngest')return fmtY(li.getAttribute('data-tmrca'));
  if(mode==='starbursts')return li.getAttribute('data-kids')+' branches';
  if(mode==='bottlenecks'){var g=li.getAttribute('data-gap');return g!==''?Number(g).toLocaleString('en')+' yr gap':'—';}
  return '';
}
var lastVisible=[];
function updateUrl(){
  try{
    var p=new URLSearchParams();
    if(fIn.value.trim())p.set('q',fIn.value.trim());
    if(sSel.value&&sSel.value!=='grouped')p.set('sort',sSel.value);
    if(eSel.value)p.set('era',eSel.value);
    if(activeTrait)p.set('trait',activeTrait);
    var qs=p.toString();
    history.replaceState(null,'',location.pathname+(qs?'?'+qs:''));
  }catch(e){}
}
function apply(){
  var q=fIn.value.trim().toLowerCase(),era=eSel.value,mode=sSel.value;
  var vis=[];
  items.forEach(function(li){
    var ok=(!q||li.getAttribute('data-q').indexOf(q)!==-1)&&(!era||li.getAttribute('data-era')===era)&&matchTrait(li);
    li.hidden=!ok;
    if(ok)vis.push(li);
  });
  if(mode==='grouped'){
    lastVisible=vis;
    if(rankedSec)rankedSec.hidden=true;
    if(jumpWrap)jumpWrap.hidden=vis.length===0;
    groups.forEach(function(g){var any=!!g.querySelector('li[data-clade]:not([hidden])');g.hidden=!any;});
  }else{
    var sorted=sortItems(vis,mode);
    lastVisible=sorted;
    groups.forEach(function(g){g.hidden=true;});
    if(jumpWrap)jumpWrap.hidden=true;
    if(rankedList){
      rankedList.textContent='';
      var frag=document.createDocumentFragment();
      sorted.forEach(function(li,idx){
        var clade=li.getAttribute('data-clade'),grp=li.getAttribute('data-group'),t=Number(li.getAttribute('data-testers')),y=li.getAttribute('data-tmrca');
        var itemEl=document.createElement('li');
        var a=document.createElement('a');a.className='ranked-card';a.href='./'+encodeURIComponent(clade)+'/';
        var rn=document.createElement('span');rn.className='rank-num';rn.textContent='#'+(idx+1);
        var bd=document.createElement('span');bd.className='ranked-body';
        var top=document.createElement('span');top.className='ranked-top';
        var st=document.createElement('strong');st.textContent=clade;top.appendChild(st);
        var sub=document.createElement('span');sub.className='ranked-sub';sub.textContent=grp+' · '+fmtN(t)+' tested · '+fmtY(y);
        bd.appendChild(top);bd.appendChild(sub);
        var mp=document.createElement('span');mp.className='metric-pill';mp.textContent=metricFor(li,mode);
        a.appendChild(rn);a.appendChild(bd);a.appendChild(mp);itemEl.appendChild(a);frag.appendChild(itemEl);
      });
      rankedList.appendChild(frag);
    }
    if(rankedSec)rankedSec.hidden=vis.length===0;
  }
  if(emptyEl)emptyEl.hidden=vis.length>0;
  if(cnt)cnt.textContent=vis.length.toLocaleString('en')+' branch'+(vis.length===1?'':'es');
  updateUrl();
}
function restore(){
  try{
    var p=new URLSearchParams(location.search);
    if(p.get('q'))fIn.value=p.get('q');
    var s=p.get('sort');if(s&&sSel.querySelector('option[value="'+s+'"]'))sSel.value=s;
    var er=p.get('era');if(er&&eSel.querySelector('option[value="'+er+'"]'))eSel.value=er;
    var tr=p.get('trait')||'';
    if(tr&&traitBtns.some(function(b){return b.getAttribute('data-trait')===tr;})){
      activeTrait=tr;
      traitBtns.forEach(function(b){b.setAttribute('aria-pressed',b.getAttribute('data-trait')===tr?'true':'false');});
    }
  }catch(e){}
}
fIn.addEventListener('input',apply);
sSel.addEventListener('change',apply);
eSel.addEventListener('change',apply);
traitBtns.forEach(function(b){
  b.addEventListener('click',function(){
    activeTrait=b.getAttribute('data-trait')||'';
    traitBtns.forEach(function(x){x.setAttribute('aria-pressed',x===b?'true':'false');});
    apply();
  });
});
if(expBtn){
  expBtn.addEventListener('click',function(){
    var header=['clade','group','testers','tmrca_mean','formed_mean','bottleneck_yrs','child_count','era','url'];
    var rows=[header.join(',')];
    lastVisible.forEach(function(li){
      var c=li.getAttribute('data-clade');
      rows.push([c,li.getAttribute('data-group'),li.getAttribute('data-testers'),li.getAttribute('data-tmrca'),li.getAttribute('data-formed'),li.getAttribute('data-gap'),li.getAttribute('data-kids'),li.getAttribute('data-era'),siteBase+encodeURIComponent(c)+'/'].map(csvCell).join(','));
    });
    var blob=new Blob([rows.join('\\n')+'\\n'],{type:'text/csv;charset=utf-8;'});
    var u=URL.createObjectURL(blob);var a=document.createElement('a');a.href=u;a.download=atlasId+'-subclades-filtered.csv';document.body.appendChild(a);a.click();document.body.removeChild(a);setTimeout(function(){URL.revokeObjectURL(u);},2000);
  });
}
restore();
apply();
})();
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
  const worldFeatures = loadWorldCountriesGeoJson();

  const cladeRoot = `${outDir}/clade`;
  mkdirSync(cladeRoot, { recursive: true });
  writeFileSync(`${cladeRoot}/clade.css`, buildStylesheet(config));

  const directAncientSet = new Set<string>();
  for (const m of sorted) {
    const path = fullPaths.get(m.clade) ?? [m.clade];
    const parentModel = m.parent ? (byClade.get(m.parent) ?? null) : null;
    const parentTmrca = parentModel?.tmrcaMean ?? null;
    const children = childrenByParent.get(m.clade) ?? [];
    const siblings = m.parent ? (childrenByParent.get(m.parent) ?? []).filter((s) => s.clade !== m.clade) : [];
    const nearest = burialIndex.nearest(path, 8);
    if (nearest && nearest.shared === m.clade) directAncientSet.add(m.clade);
    const aliases = aliasMap.get(m.clade) ?? [];
    const dir = `${cladeRoot}/${m.clade}`;
    mkdirSync(dir, { recursive: true });
    writeFileSync(
      `${dir}/index.html`,
      renderCladePageHtml({ config, model: m, path, parentTmrca, parentModel, children, siblings, hasPage, aliases, nearest, worldFeatures }),
    );
  }

  writeFileSync(`${cladeRoot}/index.html`, renderIndexPageHtml({ config, models: sorted, aliasMap, directAncientSet }));
  const sitemapXml = renderSitemapXml(
    config,
    sorted.map((m) => m.clade),
  );
  writeFileSync(`${outDir}/sitemap.xml`, sitemapXml);
  const sitemapUrls = sorted.length + 2 + (config.includePosterInSitemap ? 1 : 0);
  console.log(`Wrote ${sorted.length} clade pages, clade.css, A-Z index, and sitemap.xml (${sitemapUrls} URLs)`);
  return { count: sorted.length, sitemapUrls };
}
