import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildBurialIndex,
  buildFullPaths,
  buildStylesheet,
  isSafeCladeName,
  lowercasePreservingAcronyms,
  renderCladePageHtml,
  renderIndexPageHtml,
  renderSitemapXml,
  type AtlasPageConfig,
  type CladeAncientSample,
  type CladePageModel,
} from '../scripts/clade_pages_core.ts';
import { findNearestBurials } from '../src/utils/lineage.ts';

const testConfig: AtlasPageConfig = {
  atlasId: 'world',
  siteUrl: 'https://davrock.github.io/ydna-world-atlas',
  atlasTitle: 'World Y-DNA Macro Atlas',
  atlasShort: 'World',
  rootClade: 'A-PR2921',
  discoverVersion: '2026.11.29',
  generatedDate: '2026-12-23',
  totalTesters: 731446,
  totalTestersLabel: 'FTDNA testers worldwide',
  primaryMetricLabel: 'Men tested',
  footerHtml: 'Aggregate data only. Zero PII.',
  groupBy: 'prefix',
  includePosterInSitemap: true,
};

test('isSafeCladeName accepts dotted/hyphen/underscore clades and rejects unsafe paths', () => {
  for (const ok of ['R-M222', 'A-PR2921', 'E-Y109169.1', 'R-A6137.1', 'R-ZZ12_1', 'A']) {
    assert.ok(isSafeCladeName(ok), `expected safe: ${ok}`);
  }
  for (const bad of ['', '../x', 'a..b', '.a', 'a.', 'a/b', 'R M222', 'R-M222\\x']) {
    assert.ok(!isSafeCladeName(bad), `expected unsafe: ${bad}`);
  }
});

test('buildFullPaths normalizes leaf-first and truncated root-first chains and trims pre-root', () => {
  const leafFirst = buildFullPaths([
    { clade: 'A-PR2921', ancestors: ['A-PR2921'] },
    { clade: 'R-L21', ancestors: ['R-L21', 'R-P312', 'A-PR2921'] },
  ]);
  assert.deepEqual(leafFirst.get('R-L21'), ['A-PR2921', 'R-P312', 'R-L21']);

  const rootFirstTruncated = buildFullPaths([
    { clade: 'A-PR2921', ancestors: ['A0000', 'A000-T', 'A-PR2921'] },
    { clade: 'R-P312', ancestors: ['A-PR2921', 'R-M269', 'R-P312'] },
    { clade: 'R-M222', ancestors: ['R-P312', 'R-L21', 'R-M222'] },
  ]);
  assert.deepEqual(rootFirstTruncated.get('A-PR2921'), ['A-PR2921']);
  assert.deepEqual(rootFirstTruncated.get('R-M222'), ['A-PR2921', 'R-M269', 'R-P312', 'R-L21', 'R-M222']);
});

test('buildBurialIndex matches findNearestBurials for deepest shared clade and order', () => {
  const paths = buildFullPaths([
    { clade: 'A-PR2921', ancestors: ['A-PR2921'] },
    { clade: 'CT-M168', ancestors: ['CT-M168', 'A-PR2921'] },
    { clade: 'R-L21', ancestors: ['R-L21', 'R-DF13', 'CT-M168', 'A-PR2921'] },
    { clade: 'R-M222', ancestors: ['R-M222', 'R-L21', 'R-DF13', 'CT-M168', 'A-PR2921'] },
  ]);
  const full = (c: string) => paths.get(c);
  const samples: CladeAncientSample[] = [
    { code: 'old', name: 'Old Sample', haplogroup: 'CT-M168', ancestors: ['CT-M168', 'A-PR2921'], year_mean: -42000, country: 'Siberia' },
    { code: 'b2', name: 'Irish 2', haplogroup: 'R-M222', ancestors: ['R-M222', 'R-L21'], year_mean: 600, country: 'Ireland' },
    { code: 'b1', name: 'Irish 1', haplogroup: 'R-M222', ancestors: ['R-L21', 'R-M222'], year_mean: 400, country: 'Ireland' },
    { code: 'dup', name: 'Dup Ancestor', haplogroup: 'R-L21', ancestors: ['R-L21', 'R-L21', 'A-PR2921'], year_mean: -1500, country: 'Britain' },
  ];
  const idx = buildBurialIndex(samples, full);
  for (const clade of ['A-PR2921', 'CT-M168', 'R-L21', 'R-M222']) {
    const path = paths.get(clade)!;
    const expected = findNearestBurials(path, samples, full, 8);
    const actual = idx.nearest(path, 8);
    assert.equal(actual?.shared, expected?.shared, clade);
    assert.equal(actual?.total, expected?.total, clade);
    assert.deepEqual(
      actual?.samples.map((s) => s.code),
      expected?.samples.map((s) => s.code),
      clade,
    );
  }
});

test('renderCladePageHtml renders SVG visuals, escapes HTML, encodes canonical URLs and omits undefined/NaN', () => {
  const model: CladePageModel = {
    clade: 'E-Y109169.1',
    parent: 'E-M96',
    title: 'E-Y109169.1 <script>alert(1)</script>',
    subtitle: 'Test "quoted" branch',
    groupLabel: 'Haplogroup E',
    groupColor: '#dc2626',
    majorClade: 'E-M96',
    isMajorClade: false,
    isStarburst: true,
    testers: 120,
    testersLabel: 'Men tested',
    formedMean: -3200,
    tmrcaMean: -2100,
    tmrcaOldest: -2500,
    tmrcaYoungest: -1700,
    bottleneckYrs: 1100,
    variantsCount: 4,
    childCount: 1,
    depth: 12,
    ancestors: ['A-PR2921', 'E-M96', 'E-Y109169.1'],
    countries: {
      ofClade: 'E-M96',
      isInherited: true,
      rows: [{ country: 'Egypt', count: 500, prevalencePct: 41.2, ciLow: 38.0, ciHigh: 44.5, estLivingMen: 1500000 }],
    },
    discoverUrl: 'https://discover.familytreedna.com/y-dna/E-Y109169.1/story',
  };
  const child: CladePageModel = {
    ...model,
    clade: 'E-FT123',
    parent: 'E-Y109169.1',
    title: undefined,
    testers: 40,
    childCount: 0,
    ancestors: ['A-PR2921', 'E-M96', 'E-Y109169.1', 'E-FT123'],
  };
  const html = renderCladePageHtml({
    config: testConfig,
    model,
    path: model.ancestors,
    parentTmrca: -40000,
    children: [child],
    siblings: [],
    hasPage: new Set(['A-PR2921', 'E-M96', 'E-Y109169.1', 'E-FT123']),
    aliases: ['TESTALIAS'],
    nearest: {
      shared: 'E-M96',
      total: 2,
      samples: [
        { code: 's1', name: 'Burial One', haplogroup: 'E-M96', year_mean: -3000, country: 'Egypt', site: 'Luxor', doi: '10.1000/test', pub: 'Doe et al. 2024' },
        { code: 's2', name: 'Burial Two', haplogroup: 'E-M96', year_mean: -2200, country: 'Sudan', site: 'Kerma' },
      ],
    },
  });
  assert.ok(html.includes('<svg viewBox="0 0 840 148"'));
  assert.ok(html.includes('<svg viewBox="0 0 840 68"'));
  const nowMatch = /<text x="([^"]+)" y="[^"]+" text-anchor="end"[^>]*>Now<\/text>/.exec(html);
  assert.ok(nowMatch, 'expected right-aligned Now tick label on !extendToPresent timeline');
  assert.ok(Number(nowMatch[1]) <= 836, `Now label x=${nowMatch[1]} should stay within 840 viewBox`);
  assert.ok(html.includes('rel="canonical" href="https://davrock.github.io/ydna-world-atlas/clade/E-Y109169.1/"'));
  assert.ok(html.includes('application/ld+json'));
  assert.ok(!html.includes('<script>alert(1)</script>'));
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(html.includes('href="../E-FT123/"'));
  assert.ok(html.includes('https://doi.org/10.1000/test'));
  assert.ok(html.includes('Bottleneck caution:'));
  assert.ok(!html.includes('>NaN<'));
  assert.ok(!html.includes('>undefined<'));
});

test('renderIndexPageHtml and renderSitemapXml include all clades and escape XML', () => {
  const models: CladePageModel[] = [
    {
      clade: 'A-PR2921',
      parent: null,
      groupLabel: 'A',
      groupColor: '#334155',
      testers: 731446,
      testersLabel: 'Men tested',
      formedMean: null,
      tmrcaMean: -235000,
      bottleneckYrs: null,
      childCount: 2,
      ancestors: ['A-PR2921'],
      countries: null,
      discoverUrl: 'https://discover.familytreedna.com/y-dna/A-PR2921/story',
    },
    {
      clade: 'R-M222',
      parent: 'R-DF13',
      groupLabel: 'R',
      groupColor: '#15803d',
      testers: 15000,
      testersLabel: 'Men tested',
      formedMean: -2100,
      tmrcaMean: -400,
      bottleneckYrs: 1700,
      childCount: 10,
      ancestors: ['A-PR2921', 'R-M222'],
      countries: null,
      discoverUrl: 'https://discover.familytreedna.com/y-dna/R-M222/story',
    },
  ];
  const idx = renderIndexPageHtml({ config: testConfig, models, aliasMap: new Map([['R-M222', ['M222']]]) });
  assert.ok(idx.includes('href="./A-PR2921/"'));
  assert.ok(idx.includes('href="./R-M222/"'));
  assert.ok(idx.includes('Haplogroup A'));
  assert.ok(idx.includes('Haplogroup R'));

  const xml = renderSitemapXml(testConfig, models.map((m) => m.clade));
  assert.ok(xml.includes('<loc>https://davrock.github.io/ydna-world-atlas/</loc>'));
  assert.ok(xml.includes('<loc>https://davrock.github.io/ydna-world-atlas/poster.html</loc>'));
  assert.ok(xml.includes('<loc>https://davrock.github.io/ydna-world-atlas/clade/</loc>'));
  assert.ok(xml.includes('<loc>https://davrock.github.io/ydna-world-atlas/clade/R-M222/</loc>'));
  assert.equal((xml.match(/<url>/g) ?? []).length, 5);
});

test('lowercasePreservingAcronyms preserves FTDNA, Big Y, Irish, R1b, R-S1194 while lowercasing generic words', () => {
  assert.equal(lowercasePreservingAcronyms('Men tested (FTDNA)'), 'men tested (FTDNA)');
  assert.equal(lowercasePreservingAcronyms('Global Big Y testers'), 'global Big Y testers');
  assert.equal(lowercasePreservingAcronyms('Irish-line testers (FTDNA)'), 'Irish-line testers (FTDNA)');
  assert.equal(lowercasePreservingAcronyms('Share of R1b testers'), 'share of R1b testers');
  assert.equal(lowercasePreservingAcronyms('Share of R-S1194'), 'share of R-S1194');
  assert.equal(lowercasePreservingAcronyms('Share of global testers'), 'share of global testers');
  assert.equal(lowercasePreservingAcronyms('Share of Irish testers'), 'share of Irish testers');
});

test('close Formed/TMRCA pair avoids overlap, aligns Present baseline, renders horizon legend, folds shareStat, and includes Dusk toggle', () => {
  const closeModel: CladePageModel = {
    clade: 'R-S5153',
    parent: 'R-L21',
    title: 'R-S5153',
    subtitle: 'Within R-L21',
    groupLabel: 'R-L21',
    groupColor: '#1d4ed8',
    majorClade: 'R-L21',
    testers: 5626,
    testersLabel: 'Men tested (FTDNA)',
    shareStat: { value: '0.77%', label: 'Share of global testers' },
    formedMean: -1173,
    tmrcaMean: -1047,
    tmrcaOldest: -1350,
    tmrcaYoungest: -780,
    bottleneckYrs: 126,
    variantsCount: 3,
    childCount: 14,
    ancestors: ['A-PR2921', 'R-L21', 'R-S5153'],
    countries: null,
    discoverUrl: 'https://discover.familytreedna.com/y-dna/R-S5153/story',
  };
  const html = renderCladePageHtml({
    config: testConfig,
    model: closeModel,
    path: closeModel.ancestors,
    parentTmrca: -2200,
    children: [],
    siblings: [],
    hasPage: new Set(['A-PR2921', 'R-L21', 'R-S5153']),
    aliases: ['S5153'],
    nearest: null,
  });

  // Acronym & proper-noun casing preserved in meta description & lead prose
  assert.ok(html.includes('5,626 men tested (FTDNA)'));
  assert.ok(!html.includes('(ftdna)'));
  assert.ok(html.includes('0.77% share of global testers'));

  // Timeline SVG staggered labels + unified y="130" baseline for Present & axis dates
  assert.ok(html.includes('<svg viewBox="0 0 840 148"'));
  assert.match(html, /<text x="[^"]+" y="20"[^>]*>Formed /);
  assert.match(html, /<text x="[^"]+" y="44"[^>]*>TMRCA /);
  assert.match(html, /<text x="[^"]+" y="130" text-anchor="end"[^>]*>Present<\/text>/);
  assert.match(html, /<text x="36" y="130" text-anchor="start"/);
  assert.match(html, /<text x="420\.0" y="130" text-anchor="middle"/);

  // Horizon legend rendered below SVG
  assert.ok(html.includes('class="horizon-legend"'));
  assert.ok(html.includes('LBA Collapse'));
  assert.ok(html.includes('Roman Warm'));

  // shareStat folded into primary Testers KPI card -> 6 KPIs total
  assert.ok(html.includes('data-kpi-count="6"'));
  assert.ok(html.includes('<div class="kpi-sub">0.77% share of global testers</div>'));

  // Theme toggle & FOUC init synced with ydna-atlas-theme
  assert.ok(html.includes('id="theme-toggle-btn"'));
  assert.ok(html.includes("localStorage.getItem('ydna-atlas-theme')"));
  assert.ok(html.includes("localStorage.setItem('ydna-atlas-theme',next)"));

  // Stylesheet has full-width SVG, balanced KPI rules, and Dusk tokens
  const css = buildStylesheet(testConfig);
  assert.ok(!css.includes('max-width:680px'));
  assert.ok(css.includes('max-width:100%'));
  assert.ok(css.includes('html[data-theme="dusk"]'));
  assert.ok(css.includes('.kpis[data-kpi-count="6"]{grid-template-columns:repeat(3,minmax(0,1fr))}'));
  assert.ok(css.includes('.kpis[data-kpi-count="7"]{grid-template-columns:repeat(7,minmax(0,1fr))}'));
  assert.ok(css.includes('.kpis[data-kpi-count="5"] .kpi:last-child,.kpis[data-kpi-count="7"] .kpi:last-child{grid-column:1 / -1}'));
});

test('close Formed/TMRCA pair near right edge clamps cleanly without exceeding viewBox', () => {
  const recentModel: CladePageModel = {
    clade: 'R-RECENT1',
    parent: 'R-S5153',
    groupLabel: 'R-L21',
    groupColor: '#1d4ed8',
    testers: 12,
    testersLabel: 'Global Big Y testers',
    shareStat: { value: '0.46%', label: 'Share of R-S1194' },
    formedMean: 1850,
    tmrcaMean: 1920,
    bottleneckYrs: 70,
    childCount: 0,
    ancestors: ['R-S1194', 'R-RECENT1'],
    countries: null,
    discoverUrl: 'https://discover.familytreedna.com/y-dna/R-RECENT1/story',
  };
  const html = renderCladePageHtml({
    config: { ...testConfig, atlasId: 's1194', atlasShort: 'R-S1194' },
    model: recentModel,
    path: recentModel.ancestors,
    parentTmrca: -5000,
    children: [],
    siblings: [],
    hasPage: new Set(['R-S1194', 'R-RECENT1']),
    aliases: [],
    nearest: null,
  });
  assert.ok(html.includes('12 global Big Y testers'));
  assert.ok(html.includes('0.46% share of R-S1194'));
  assert.match(html, /<text x="[^"]+" y="20" text-anchor="end"[^>]*>TMRCA /);
  assert.match(html, /<text x="[^"]+" y="44" text-anchor="end"[^>]*>Formed /);
});
