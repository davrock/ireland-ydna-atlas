import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildBurialIndex,
  buildCitationText,
  buildForumSummary,
  buildFullPaths,
  buildResearchGuidance,
  buildStylesheet,
  estimateGenerations,
  formatCsvCell,
  isSafeCladeName,
  lowercasePreservingAcronyms,
  renderCladePageHtml,
  renderIndexPageHtml,
  renderMiniMapSvg,
  renderMiniTreeSvg,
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

test('formatCsvCell applies RFC 4180 quoting and Excel formula-injection neutralization', () => {
  assert.equal(formatCsvCell('R-M222'), 'R-M222');
  assert.equal(formatCsvCell(null), '');
  assert.equal(formatCsvCell('a,b'), '"a,b"');
  assert.equal(formatCsvCell('say "hi"'), '"say ""hi"""');
  assert.equal(formatCsvCell('=SUM(A1:A2)'), "'=SUM(A1:A2)");
  assert.equal(formatCsvCell('+cmd'), "'+cmd");
  assert.equal(formatCsvCell('-1200'), "'-1200");
  assert.equal(formatCsvCell('@evil'), "'@evil");
});

test('directory discovery controls and deep clade-to-MRCA links render cleanly', () => {
  const parent: CladePageModel = {
    clade: 'R-DF13',
    parent: 'R-L21',
    groupLabel: 'R-L21',
    groupColor: '#15803d',
    isMajorClade: true,
    testers: 50000,
    testersLabel: 'Men tested',
    formedMean: -2250,
    tmrcaMean: -2150,
    bottleneckYrs: 100,
    childCount: 8,
    ancestors: ['A-PR2921', 'R-L21', 'R-DF13'],
    countries: null,
    discoverUrl: 'https://discover.familytreedna.com/y-dna/R-DF13/story',
  };
  const m222: CladePageModel = {
    ...parent,
    clade: 'R-M222',
    parent: 'R-DF13',
    isMajorClade: false,
    isStarburst: true,
    testers: 15000,
    formedMean: -2150,
    tmrcaMean: -400,
    bottleneckYrs: 1750,
    childCount: 10,
    ancestors: ['A-PR2921', 'R-L21', 'R-DF13', 'R-M222'],
  };
  const l226: CladePageModel = {
    ...parent,
    clade: 'R-L226',
    parent: 'R-DF13',
    isMajorClade: false,
    testers: 3500,
    formedMean: -1200,
    tmrcaMean: 400,
    bottleneckYrs: 1600,
    childCount: 3,
    ancestors: ['A-PR2921', 'R-L21', 'R-DF13', 'R-L226'],
  };
  const child: CladePageModel = {
    ...parent,
    clade: 'R-S588',
    parent: 'R-M222',
    isMajorClade: false,
    testers: 2100,
    formedMean: -350,
    tmrcaMean: -150,
    bottleneckYrs: 200,
    childCount: 2,
    ancestors: ['A-PR2921', 'R-L21', 'R-DF13', 'R-M222', 'R-S588'],
  };

  const pageHtml = renderCladePageHtml({
    config: testConfig,
    model: m222,
    path: m222.ancestors,
    parentTmrca: parent.tmrcaMean,
    parentModel: parent,
    children: [child],
    siblings: [l226],
    hasPage: new Set(['R-DF13', 'R-M222', 'R-L226', 'R-S588']),
    aliases: ['M222'],
    nearest: null,
  });
  assert.ok(pageHtml.includes('href="../../?tab=compare&amp;a=R-M222">Compare MRCA</a>'));
  assert.ok(pageHtml.includes('href="../../?tab=compare&amp;a=R-M222&amp;b=R-S588"'));
  assert.ok(pageHtml.includes('href="../../?tab=compare&amp;a=R-M222&amp;b=R-L226"'));
  assert.ok(pageHtml.includes('class="vs-link"'));
  assert.ok(pageHtml.includes('class="chip-pair"'));
  assert.ok(pageHtml.includes('id="download-json-btn"'));
  const jsonMatch = /<script type="application\/json" id="clade-copy-data">(.*?)<\/script>/.exec(pageHtml);
  assert.ok(jsonMatch, 'expected #clade-copy-data script');
  const payload = JSON.parse(jsonMatch[1]) as { json: { clade: string; _provenance: { zero_pii: boolean } } };
  assert.equal(payload.json.clade, 'R-M222');
  assert.equal(payload.json._provenance.zero_pii, true);

  const idx = renderIndexPageHtml({
    config: testConfig,
    models: [parent, m222, l226, child],
    aliasMap: new Map([['R-M222', ['M222']]]),
    directAncientSet: new Set(['R-M222']),
  });
  assert.ok(idx.includes('id="clade-sort"'));
  assert.ok(idx.includes('id="clade-era"'));
  assert.ok(idx.includes('id="clade-export-csv"'));
  assert.ok(idx.includes('id="idx-ranked"'));
  assert.ok(idx.includes('data-trait="starburst"'));
  assert.ok(idx.includes('data-trait="bottleneck"'));
  assert.ok(idx.includes('data-trait="ancient"'));
  assert.ok(idx.includes('data-trait="major"'));
  assert.ok(idx.includes('data-clade="R-M222"'));
  assert.ok(idx.includes('data-ancient="1"'));
  assert.ok(idx.includes('data-starburst="1"'));
  assert.ok(idx.includes('data-bottleneck="1"'));
  assert.ok(idx.includes('data-major="1"'));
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

test('renderMiniTreeSvg handles root, starburst, normal, and 0-tester terminal leaf cleanly', () => {
  const mkNode = (clade: string, parent: string | null, testers: number, childCount = 0): CladePageModel => ({
    clade,
    parent,
    groupLabel: 'R-L21',
    groupColor: '#1d4ed8',
    testers,
    testersLabel: 'Men tested (FTDNA)',
    formedMean: -2000,
    tmrcaMean: -1800,
    bottleneckYrs: 200,
    childCount,
    ancestors: parent ? [parent, clade] : [clade],
    countries: null,
    discoverUrl: `https://discover.familytreedna.com/y-dna/${clade}/story`,
  });

  const hasPage = new Set(['R-ROOT', 'R-MID', 'R-SIB', 'R-LEAF', 'R-K1', 'R-K2', 'R-K3', 'R-K4', 'R-K5', 'R-K6']);

  // Root starburst with > 5 children
  const root = mkNode('R-ROOT', null, 5000, 6);
  const kids = ['R-K1', 'R-K2', 'R-K3', 'R-K4', 'R-K5', 'R-K6'].map((k, i) => mkNode(k, 'R-ROOT', 600 - i * 50));
  const rootTree = renderMiniTreeSvg({ model: root, parentModel: null, siblings: [], children: kids, hasPage });
  assert.ok(rootTree.includes('Root of atlas'));
  assert.ok(rootTree.includes('href="../R-K1/"'));
  assert.ok(rootTree.includes('+1 more sub-branches'));

  // Terminal 0-tester leaf with parent & sibling
  const parent = mkNode('R-MID', 'R-ROOT', 300, 2);
  const sib = mkNode('R-SIB', 'R-ROOT', 150, 0);
  const leaf = mkNode('R-LEAF', 'R-MID', 0, 0);
  const leafTree = renderMiniTreeSvg({ model: leaf, parentModel: parent, siblings: [sib], children: [], hasPage });
  assert.ok(leafTree.includes('href="../R-MID/"'));
  assert.ok(leafTree.includes('href="../R-SIB/"'));
  assert.ok(leafTree.includes('Terminal leaf'));
  assert.ok(leafTree.includes('0 sub-branches in dataset'));
  assert.ok(leafTree.includes('width="4"'));
});

test('renderMiniMapSvg renders geocoded pins, pending-only G1 fallback, and 0-geocoded notice', () => {
  const paths = buildFullPaths([
    { clade: 'A-PR2921', ancestors: ['A-PR2921'] },
    { clade: 'R-L21', ancestors: ['A-PR2921', 'R-L21'] },
    { clade: 'R-M222', ancestors: ['A-PR2921', 'R-L21', 'R-M222'] },
  ]);
  const full = (c: string) => paths.get(c);

  // 1) Multi-point geocoded burials
  const idxMulti = buildBurialIndex<CladeAncientSample>(
    [
      { code: 'rathlin1', name: 'Rathlin1', haplogroup: 'R-L21', year_mean: -1950, lat: 55.3, lon: -6.2, country: 'Ireland', site: 'Rathlin Island' },
      { code: 'brit1', name: 'Amesbury', haplogroup: 'R-L21', year_mean: -2300, lat: 51.17, lon: -1.78, country: 'UK', site: 'Wiltshire' },
    ],
    full,
  );
  const matchMulti = idxMulti.nearest(paths.get('R-L21')!, 8);
  const mapMulti = renderMiniMapSvg({ nearest: matchMulti, accentColor: '#1d4ed8' });
  assert.equal(mapMulti.fallbackMode, false);
  assert.ok(mapMulti.html.includes('<svg viewBox="0 0 840 300"'));
  assert.ok(mapMulti.html.includes('<clipPath id="mm-clip">'));
  assert.ok(mapMulti.html.includes('class="mm-land"'));
  assert.ok(mapMulti.html.includes('>1</text>'));
  assert.ok(mapMulti.html.includes('>2</text>'));
  assert.ok(!mapMulti.html.includes('NaN'));

  // 2) Single geocoded point
  const idxSingle = buildBurialIndex<CladeAncientSample>(
    [{ code: 'solo', name: 'Solo Burial', haplogroup: 'R-M222', year_mean: 400, lat: 53.3, lon: -6.2, country: 'Ireland' }],
    full,
  );
  const mapSingle = renderMiniMapSvg({ nearest: idxSingle.nearest(paths.get('R-M222')!, 8), accentColor: '#1f5e46' });
  assert.ok(mapSingle.html.includes('<svg viewBox="0 0 840 300"'));
  assert.ok(!mapSingle.html.includes('NaN'));

  // 3) Top limit=2 are pending coords while 3rd sample is geocoded -> G1 fallback
  const idxFallback = buildBurialIndex<CladeAncientSample>(
    [
      { code: 'p1', name: 'Pending 1', haplogroup: 'R-M222', year_mean: 100, lat: null, lon: null, country: 'Ireland' },
      { code: 'p2', name: 'Pending 2', haplogroup: 'R-M222', year_mean: 200, lat: null, lon: null, country: 'Ireland' },
      { code: 'g1', name: 'Geocoded 3', haplogroup: 'R-M222', year_mean: 500, lat: 53.5, lon: -7.5, country: 'Ireland' },
    ],
    full,
  );
  const mapFallback = renderMiniMapSvg({ nearest: idxFallback.nearest(paths.get('R-M222')!, 2), accentColor: '#1f5e46' });
  assert.equal(mapFallback.fallbackMode, true);
  assert.ok(mapFallback.html.includes('>G1</text>'));
  assert.ok(mapFallback.html.includes('class="map-key faint"'));

  // 4) Zero geocoded coordinates anywhere on shared -> clean fallback text notice (no empty SVG)
  const idxNone = buildBurialIndex<CladeAncientSample>(
    [{ code: 'p0', name: 'Pending Only', haplogroup: 'R-M222', year_mean: 300, lat: null, lon: null, country: 'Ireland' }],
    full,
  );
  const mapNone = renderMiniMapSvg({ nearest: idxNone.nearest(paths.get('R-M222')!, 8), accentColor: '#1f5e46' });
  assert.ok(mapNone.html.includes('class="map-fallback muted"'));
  assert.ok(!mapNone.html.includes('<svg'));
});

test('renderCladePageHtml renders Homeland/Diaspora & Enrichment callouts when present and omits when absent', () => {
  const baseModel: CladePageModel = {
    clade: 'R-S15363',
    parent: 'R-S1194',
    groupLabel: 'R-S1194',
    groupColor: '#dc2626',
    testers: 268,
    testersLabel: 'Global Big Y testers',
    formedMean: -2178,
    tmrcaMean: -1928,
    bottleneckYrs: 250,
    childCount: 3,
    ancestors: ['R-S1194', 'R-S15363'],
    countries: {
      ofClade: 'R-S15363',
      isInherited: false,
      rows: [
        { country: 'Netherlands', count: 35, prevalencePct: 1.58, shareOfKnownPct: 22.0, enrichment: 3.1, enrichmentLabel: 'vs. S1194 avg', isDiaspora: false },
        { country: 'United States', count: 80, prevalencePct: 0.25, shareOfKnownPct: 50.0, enrichment: 0.9, enrichmentLabel: 'vs. S1194 avg', isDiaspora: true },
      ],
    },
    discoverUrl: 'https://discover.familytreedna.com/y-dna/R-S15363/story',
  };
  const withEnrich = renderCladePageHtml({
    config: { ...testConfig, atlasId: 's1194', atlasShort: 'R-S1194' },
    model: baseModel,
    path: baseModel.ancestors,
    parentTmrca: -2904,
    children: [],
    siblings: [],
    hasPage: new Set(['R-S1194', 'R-S15363']),
    aliases: [],
    nearest: null,
  });
  assert.ok(withEnrich.includes('class="geo-callouts"'));
  assert.ok(withEnrich.includes('Top Homeland'));
  assert.ok(withEnrich.includes('Peak Enrichment'));
  assert.ok(withEnrich.includes('Netherlands (3.1×)'));
  assert.ok(withEnrich.includes('Diaspora Share'));
  assert.ok(withEnrich.includes('50.0%'));
  assert.ok(withEnrich.includes('geo-pill-homeland'));
  assert.ok(withEnrich.includes('geo-pill-diaspora'));
  assert.ok(withEnrich.includes('class="enrich-badge">3.10×</span>'));

  const irelandModel: CladePageModel = {
    ...baseModel,
    clade: 'R-M222',
    countries: {
      ofClade: 'R-M222',
      isInherited: false,
      rows: [{ country: 'Ireland', count: 1200, prevalencePct: 12.4, shareOfKnownPct: 48.0 }],
    },
  };
  const withoutEnrich = renderCladePageHtml({
    config: { ...testConfig, atlasId: 'ireland', atlasShort: 'Ireland' },
    model: irelandModel,
    path: ['A-PR2921', 'R-M222'],
    parentTmrca: -2500,
    children: [],
    siblings: [],
    hasPage: new Set(['A-PR2921', 'R-M222']),
    aliases: [],
    nearest: null,
  });
  assert.ok(!withoutEnrich.includes('class="geo-callouts"'));
  assert.ok(!withoutEnrich.includes('Peak Enrichment'));
});

test('estimateGenerations, buildResearchGuidance, buildCitationText, buildForumSummary, and print CSS work cleanly', () => {
  assert.equal(estimateGenerations(null, 2026), null);
  assert.equal(estimateGenerations(-1047, 2026), 102);
  assert.equal(estimateGenerations(2020, 2026), 1);

  const leafBottleneck: CladePageModel = {
    clade: 'R-TESTLEAF',
    parent: 'R-S1194',
    subtitle: 'Test </script> XSS',
    groupLabel: 'R-S1194',
    groupColor: '#1d4ed8',
    testers: 10,
    testersLabel: 'Global Big Y testers',
    shareStat: { value: '0.38%', label: 'Share of R-S1194' },
    formedMean: -1200,
    tmrcaMean: 400,
    bottleneckYrs: 1600,
    variantsCount: 9,
    childCount: 0,
    projectCoveragePct: 22,
    ancestors: ['R-S1194', 'R-TESTLEAF'],
    countries: {
      ofClade: 'R-S1194',
      isInherited: true,
      rows: [{ country: 'Ireland', count: 120, prevalencePct: 4.5 }],
    },
    discoverUrl: 'https://discover.familytreedna.com/y-dna/R-TESTLEAF/story',
  };

  const s1194Config: AtlasPageConfig = { ...testConfig, atlasId: 's1194', atlasShort: 'R-S1194', atlasTitle: 'R-S1194 Global Atlas' };
  const tips = buildResearchGuidance(leafBottleneck, s1194Config);
  assert.ok(tips.some((t) => t.includes('Deep bottleneck (1,600 yrs')));
  assert.ok(tips.some((t) => t.includes('Terminal leaf in this snapshot (9 defining SNPs)')));
  assert.ok(tips.some((t) => t.includes('Low FTDNA project coverage (22%')));

  const starburstModel: CladePageModel = {
    ...leafBottleneck,
    clade: 'R-STAR',
    bottleneckYrs: 100,
    childCount: 12,
    isStarburst: true,
    projectCoveragePct: 60,
    testers: 500,
  };
  const starTips = buildResearchGuidance(starburstModel, s1194Config);
  assert.ok(starTips.some((t) => t.includes('Multi-branch expansion (12 direct sub-branches)')));

  const cite = buildCitationText(leafBottleneck, s1194Config, true);
  assert.ok(cite.includes('FTDNA Discover v2026.11.29 (2026-12-23)'));
  assert.ok(cite.includes('AADR v66.p1'));
  assert.ok(cite.includes('https://davrock.github.io/ydna-world-atlas/clade/R-TESTLEAF/'));

  const md = buildForumSummary(leafBottleneck, s1194Config, leafBottleneck.ancestors, 'markdown', 2026);
  assert.ok(md.includes('**R-TESTLEAF**'));
  assert.ok(md.includes('~54 gen at 30 yrs/gen'));
  assert.ok(md.includes('Ireland (4.5%)'));

  const bb = buildForumSummary(leafBottleneck, s1194Config, leafBottleneck.ancestors, 'bbcode', 2026);
  assert.ok(bb.includes('[b]R-TESTLEAF[/b]'));
  assert.ok(bb.includes('[list]'));
  assert.ok(bb.includes('[url=https://davrock.github.io/ydna-world-atlas/clade/R-TESTLEAF/]'));

  const html = renderCladePageHtml({
    config: s1194Config,
    model: leafBottleneck,
    path: leafBottleneck.ancestors,
    parentTmrca: -2904,
    children: [],
    siblings: [],
    hasPage: new Set(['R-S1194', 'R-TESTLEAF']),
    aliases: [],
    nearest: null,
  });
  assert.ok(html.includes('~54 generations to MRCA (~30 yrs/gen)'));
  assert.ok(html.includes('class="panel research-panel"'));
  assert.ok(html.includes('class="cite-actions"'));
  assert.ok(html.includes('data-copy-key="citation"'));
  assert.ok(html.includes('data-copy-key="markdown"'));
  assert.ok(html.includes('data-copy-key="bbcode"'));
  assert.ok(html.includes('id="print-dossier-btn"'));
  assert.ok(html.includes('id="clade-copy-data"'));
  assert.ok(!html.includes('Test </script> XSS'));
  assert.ok(html.includes('\\u003c/script>'));

  const css = buildStylesheet(s1194Config);
  assert.ok(css.includes('@page{size:auto;margin:11mm}'));
  assert.ok(css.includes('@media print{'));
  assert.ok(css.includes('break-inside:avoid'));
});
