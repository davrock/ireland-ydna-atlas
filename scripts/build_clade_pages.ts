/**
 * Generates static HTML pages (dist/clade/<CLADE>/index.html), shared CSS, A–Z directory,
 * and dist/sitemap.xml for every subclade in ireland-ydna-atlas (no tester-count or age cutoff).
 * Aggregate figures only: everything comes from public/data/ireland-ydna-atlas.json (zero-PII gate).
 */
import { readFileSync } from 'node:fs';
import type { IrelandAtlasData } from '../src/types.ts';
import {
  buildFullPaths,
  cladeNickname,
  generateAtlasCladePages,
  type AtlasPageConfig,
  type CladeAncientSample,
  type CladeCountryRow,
  type CladePageModel,
} from './clade_pages_core.ts';

const SITE = 'https://davrock.github.io/ireland-ydna-atlas';
const data = JSON.parse(readFileSync('public/data/ireland-ydna-atlas.json', 'utf8')) as IrelandAtlasData;
const day = data.meta.generated_at_utc.slice(0, 10);

const config: AtlasPageConfig = {
  atlasId: 'ireland',
  siteUrl: SITE,
  atlasTitle: 'Ireland Y-DNA Atlas',
  atlasShort: 'Ireland',
  rootClade: 'A-PR2921',
  discoverVersion: data.meta.discover_tree_version,
  generatedDate: day,
  totalTesters: data.meta.ie_total_testers,
  totalTestersLabel: 'Irish-line testers on FTDNA',
  primaryMetricLabel: 'Irish-line testers',
  groupBy: 'prefix',
  accentLight: '#1f5e46',
  accentDark: '#7fd1ae',
  accentSoftLight: '#eaf5f0',
  accentSoftDark: '#1a2d26',
  includePosterInSitemap: true,
  footerHtml:
    `Snapshot of FTDNA Discover v${data.meta.discover_tree_version} (${day}). Counts are men who took an SNP test and reported an Irish paternal line, not a random sample of Ireland. ` +
    `Dates are estimates. Aggregate data only — zero personal records (EU GDPR-clean). Independent project, not affiliated with FamilyTreeDNA / Gene by Gene, Ltd.`,
};

const starburstSet = new Set(data.ltt.starbursts.map((s) => s.clade));
const bottleneckSet = new Set(data.ltt.bottlenecks.map((b) => b.clade));
const fullPaths = buildFullPaths(data.lookup, 'A-PR2921');

const models: CladePageModel[] = data.lookup.map((c) => {
  const path = fullPaths.get(c.clade) ?? [c.clade];
  const nick = cladeNickname(c.label);
  const countries: CladeCountryRow[] = c.countries.map((r) => ({
    country: r.country,
    count: r.count,
    prevalencePct: r.prevalence_pct,
    ciLow: r.ci95_low,
    ciHigh: r.ci95_high,
    shareOfKnownPct: r.share_of_known_pct,
  }));

  return {
    clade: c.clade,
    parent: c.parent,
    title: `${c.clade} in Ireland`,
    subtitle: nick,
    groupLabel: c.group,
    groupColor: c.color || '#1f5e46',
    isStarburst: starburstSet.has(c.clade),
    isBottleneck: bottleneckSet.has(c.clade),
    testers: c.ie_count,
    testersLabel: 'Irish-line testers (FTDNA)',
    secondaryTesters: {
      value: c.global_testers.toLocaleString('en'),
      label: 'Global testers (FTDNA)',
    },
    shareStat: {
      value: `${c.ie_pct >= 1 ? c.ie_pct.toFixed(1) : c.ie_pct >= 0.01 ? c.ie_pct.toFixed(2) : '<0.01'}%`,
      label: 'Share of Irish testers',
    },
    formedMean: c.formed_mean,
    tmrcaMean: c.tmrca_mean,
    tmrcaOldest: c.tmrca_oldest,
    tmrcaYoungest: c.tmrca_youngest,
    bottleneckYrs: c.bottleneck_yrs,
    childCount: c.children_count,
    depth: Math.max(0, path.length - 1),
    ancestors: path,
    countries: countries.length
      ? {
          ofClade: c.clade,
          isInherited: false,
          rows: countries,
        }
      : null,
    projects: c.projects.map((p) => ({
      name: p.name,
      url: p.url,
      scope: p.scope,
      summary: p.summary,
    })),
    discoverUrl: c.discover_url || `https://discover.familytreedna.com/y-dna/${encodeURIComponent(c.clade)}/story`,
  };
});

const ancientSamples: CladeAncientSample[] = [...data.ancient.geocoded, ...data.ancient.pending_coords].map((s) => ({
  code: s.code,
  name: s.name,
  haplogroup: s.haplogroup,
  mrca: s.mrca,
  year_mean: s.year_mean,
  country: s.country,
  site: s.site,
  culture: s.culture,
  time_period: s.time_period,
  lat: s.lat,
  lon: s.lon,
  mtdna: s.mtdna,
  pub: s.pub,
  doi: s.doi,
  discover_url: s.discover_url,
  color: s.color,
}));

generateAtlasCladePages({
  config,
  models,
  ancientSamples,
  fullPaths,
});
