import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildQuery,
  computeMrcaDivergence,
  findNearestBurials,
  looksLikeSnp,
  matchClades,
  matchUniversalSearch,
  orientRootFirst,
  parseUrlState,
  selectDefaultPartner,
  csvCell,
  buildCsv,
  buildAggregateJson,
  analyzeAncientSites,
  summarizeAncientEras,
  resolveNearestCladeForBurial,
} from '../src/utils/lineage.ts';
import { resolveSnpAlias } from '../src/utils/editorialAtlas.ts';

const paths: Record<string, string[]> = { 'CT-M168': ['A-PR2921', 'CT-M168'], 'R-L21': ['A-PR2921', 'CT-M168', 'R-L21'] };
const full = (c: string) => paths[c];
const s = (code: string, ancestors: string[], year_mean: number) => ({ code, name: code, haplogroup: ancestors[0], ancestors, year_mean });

test('orientation depends on the leaf, not on the root being present', () => {
  assert.deepEqual(orientRootFirst(['R-M222', 'R-DF13'], 'R-M222'), ['R-DF13', 'R-M222']);
  assert.deepEqual(orientRootFirst(['R-DF13', 'R-M222'], 'R-M222'), ['R-DF13', 'R-M222']);
});

test('nearest burials use the deepest shared branch even when chains are truncated', () => {
  const path = ['A-PR2921', 'CT-M168', 'R-L21', 'R-DF13', 'R-M222'];
  const near = findNearestBurials(path, [s('old', ['K-M9', 'CT-M168'], -43000), s('irish', ['R-M222', 'R-DF13'], 500)], full);
  assert.equal(near?.shared, 'R-M222');
  assert.deepEqual(near?.samples.map((x) => x.code), ['irish']);
});

test('truncated descendants still count for an ancestor query', () => {
  const near = findNearestBurials(['A-PR2921', 'CT-M168'], [s('irish', ['R-M222', 'R-L21'], 500)], full);
  assert.equal(near?.shared, 'CT-M168');
});

test('search never suggests mid-string hits', () => {
  const all = [{ clade: 'R-CTS11638' }, { clade: 'R-S1194' }, { clade: 'R-S11899' }];
  assert.deepEqual(matchClades(all, 'S116'), []);
  assert.deepEqual(matchClades(all, 's119').map((c) => c.clade), ['R-S1194']);
  assert.deepEqual(matchClades(all, 'R-S11').length, 2);
});

test('aliases resolve to canonical branches', () => {
  assert.equal(resolveSnpAlias('S116').canonical, 'R-P312');
  assert.equal(resolveSnpAlias('S21').canonical, 'R-U106');
  assert.equal(resolveSnpAlias('M529').canonical, 'R-L21');
  assert.equal(resolveSnpAlias('R1b').canonical, 'R-M343');
});

test('all historical link formats still work', () => {
  assert.deepEqual(parseUrlState('?tab=geo&clade=R-L21', ''), { tab: 'geo', clade: 'R-L21', via: [] });
  assert.deepEqual(parseUrlState('', '#tab=router&clade=R-M222'), { tab: 'router', clade: 'R-M222', via: [] });
  assert.equal(parseUrlState('', '#phylo').tab, 'phylo');
  assert.deepEqual(parseUrlState(buildQuery(null, 'R-X1', ['R-L21', 'R-P312']), '').via, ['R-L21', 'R-P312']);
});

test('surnames are not mistaken for SNPs', () => {
  for (const ok of ['M222', 'R-M222', 'BT-M42', 'R-ZZ12_1', 'FT60493']) assert.ok(looksLikeSnp(ok), ok);
  for (const no of ['Rockett', "O'Neill", 'zzzz', '123']) assert.ok(!looksLikeSnp(no), no);
});

test('parseUrlState and buildQuery support ?tab=compare&a=...&b=... round-trip', () => {
  const q = buildQuery('compare', null, [], { a: 'R-P312', b: 'R-L21' });
  assert.equal(q, '?tab=compare&a=R-P312&b=R-L21');
  const parsed = parseUrlState(q, '');
  assert.equal(parsed.tab, 'compare');
  assert.equal(parsed.clade, null);
  assert.equal(parsed.a, 'R-P312');
  assert.equal(parsed.b, 'R-L21');
});

test('computeMrcaDivergence handles sibling clades, direct ancestor-descendant, identical, root, and missing clades', () => {
  const treePaths: Record<string, string[]> = {
    'A-PR2921': ['A-PR2921'],
    'R-M343': ['A-PR2921', 'R-M343'],
    'R-P312': ['A-PR2921', 'R-M343', 'R-P312'],
    'R-L21': ['A-PR2921', 'R-M343', 'R-P312', 'R-L21'],
    'R-U152': ['A-PR2921', 'R-M343', 'R-P312', 'R-U152'],
    'I-M253': ['A-PR2921', 'I-M253'],
  };
  const nodes: Record<string, { clade: string; tmrca_mean: number | null }> = {
    'A-PR2921': { clade: 'A-PR2921', tmrca_mean: -235000 },
    'R-M343': { clade: 'R-M343', tmrca_mean: -18000 },
    'R-P312': { clade: 'R-P312', tmrca_mean: -2500 },
    'R-L21': { clade: 'R-L21', tmrca_mean: -2200 },
    'R-U152': { clade: 'R-U152', tmrca_mean: -2300 },
    'I-M253': { clade: 'I-M253', tmrca_mean: -2600 },
  };
  const pathOf = (c: string) => treePaths[c] ?? [];
  const nodeOf = (c: string) => nodes[c];

  // Sibling branching under R-P312
  const sib = computeMrcaDivergence('R-L21', 'R-U152', pathOf, nodeOf, 2026);
  assert.ok(sib);
  assert.equal(sib.mrca, 'R-P312');
  assert.equal(sib.relationship, 'BRANCHING');
  assert.deepEqual(sib.pathFromMrcaToA, ['R-P312', 'R-L21']);
  assert.deepEqual(sib.pathFromMrcaToB, ['R-P312', 'R-U152']);
  assert.equal(sib.divergenceYbp, 4526);
  assert.equal(sib.generations, 151);
  assert.equal(sib.tmrcaDiffYrs, 100);

  // Direct ancestor-descendant
  const anc = computeMrcaDivergence('R-P312', 'R-L21', pathOf, nodeOf, 2026);
  assert.ok(anc);
  assert.equal(anc.mrca, 'R-P312');
  assert.equal(anc.relationship, 'A_IS_ANCESTOR');
  assert.deepEqual(anc.pathFromMrcaToA, ['R-P312']);
  assert.deepEqual(anc.pathFromMrcaToB, ['R-P312', 'R-L21']);

  const ancRev = computeMrcaDivergence('R-L21', 'R-P312', pathOf, nodeOf, 2026);
  assert.equal(ancRev?.relationship, 'B_IS_ANCESTOR');

  // Identical clade
  const same = computeMrcaDivergence('R-L21', 'R-L21', pathOf, nodeOf, 2026);
  assert.equal(same?.mrca, 'R-L21');
  assert.equal(same?.relationship, 'SAME_CLADE');

  // Root divergence
  const rootDiv = computeMrcaDivergence('R-L21', 'I-M253', pathOf, nodeOf, 2026);
  assert.equal(rootDiv?.mrca, 'A-PR2921');
  assert.equal(rootDiv?.relationship, 'BRANCHING');

  // Missing clade
  assert.equal(computeMrcaDivergence('R-L21', 'UNKNOWN-1', pathOf, nodeOf, 2026), null);
});

test('parseUrlState and buildQuery support ?tab=ancient&sample=I2565 round-trip', () => {
  const q = buildQuery('ancient', null, [], { sample: 'I2565' });
  assert.equal(q, '?tab=ancient&sample=I2565');
  const parsed = parseUrlState(q, '');
  assert.equal(parsed.tab, 'ancient');
  assert.equal(parsed.sample, 'I2565');
  assert.equal(parsed.clade, null);
});

test('matchUniversalSearch ranks clades, aliases, ancient burial IDs/sites/cultures, and countries', () => {
  const clades = [{ clade: 'R-P312' }, { clade: 'R-L21' }, { clade: 'R-M222' }];
  const burials = [
    { code: 'I2565', name: 'Rathlin1', haplogroup: 'R-L21', year_mean: -1950, country: 'Ireland', site: 'Rathlin Island', culture: 'Early Bronze Age', mtdna: 'U5a1b' },
    { code: 'I1775', name: 'Amesbury Archer', haplogroup: 'R-L51', year_mean: -2300, country: 'United Kingdom', site: 'Wiltshire', culture: 'Bell Beaker', mtdna: 'H' },
  ];
  const countries = [
    { country: 'Ireland', topClade: 'R-L21', testers: 12000 },
    { country: 'Netherlands', topClade: 'R-S1194', testers: 5000 },
  ];

  // Exact burial code
  const byId = matchUniversalSearch('I2565', clades, burials, countries);
  assert.equal(byId.burials[0]?.code, 'I2565');

  // Burial site / name
  const bySite = matchUniversalSearch('Rathlin', clades, burials, countries);
  assert.equal(bySite.burials[0]?.code, 'I2565');

  // Culture
  const byCulture = matchUniversalSearch('Bell Beaker', clades, burials, countries);
  assert.equal(byCulture.burials[0]?.code, 'I1775');

  // Alias canonicalization (S116 -> R-P312)
  const byAlias = matchUniversalSearch('S116', clades, burials, countries, 'R-P312');
  assert.equal(byAlias.clades[0]?.clade, 'R-P312');

  // Country
  const byCountry = matchUniversalSearch('Netherlands', clades, burials, countries);
  assert.equal(byCountry.countries[0]?.country, 'Netherlands');
});

test('selectDefaultPartner avoids self-comparison when Clade A matches defaultB', () => {
  assert.equal(selectDefaultPartner('R-M222', 'R-M343', 'R-M420'), 'R-M420');
  assert.equal(selectDefaultPartner('R-M420', 'R-M343', 'R-M420'), 'R-M343');
  assert.equal(selectDefaultPartner('r-m420', 'R-M343', 'R-M420'), 'R-M343');
});

test('csvCell, buildCsv, and buildAggregateJson produce safe reproducible exports', () => {
  assert.equal(csvCell('=cmd'), "'=cmd");
  assert.equal(csvCell('a, "b"'), '"a, ""b"""');
  assert.equal(
    buildCsv(['clade', 'count'], [['R-M222', 1234], ['=evil', null]]),
    'clade,count\nR-M222,1234\n\'=evil,\n',
  );
  const pkg = buildAggregateJson(
    { atlas: 'world', discoverVersion: '2026.11.29', snapshotDate: '2026-12-08', url: 'https://example.com/', scope: 'test' },
    { rows: 2 },
  ) as { _provenance: Record<string, unknown>; data: { rows: number } };
  assert.equal(pkg._provenance.zero_pii, true);
  assert.equal(pkg._provenance.discover_version, '2026.11.29');
  assert.equal(pkg.data.rows, 2);
});

test('analyzeAncientSites, summarizeAncientEras, and resolveNearestCladeForBurial work accurately', () => {
  const samplePool = [
    { code: 's1', name: 'Burial 1', haplogroup: 'R-M269', groupKey: 'R-M343', groupLabel: 'R1b', color: '#2563eb', year_mean: -2400, country: 'Austria', site: 'Mödling', culture: 'Bell Beaker', mtdna: 'H', lat: 48.08, lon: 16.28, ancestors: ['R-M269', 'R-M343', 'A-PR2921'] },
    { code: 's2', name: 'Burial 2', haplogroup: 'G-L140', groupKey: 'G-M201', groupLabel: 'G', color: '#16a34a', year_mean: -2300, country: 'Austria', site: 'Mödling', culture: 'Bell Beaker', mtdna: 'U5', lat: null, lon: null, ancestors: ['G-L140', 'G-M201', 'A-PR2921'] },
    { code: 's3', name: 'Burial 3', haplogroup: 'I-M253', groupKey: 'I-M253', groupLabel: 'I1', color: '#0284c7', year_mean: 600, country: 'Sweden', site: 'Uppsala', culture: 'Vendel', mtdna: 'J', lat: 59.86, lon: 17.64, ancestors: ['I-M253', 'A-PR2921'] },
    { code: 's4', name: 'Burial 4', haplogroup: 'I-M253', groupKey: 'I-M253', groupLabel: 'I1', color: '#0284c7', year_mean: 700, country: 'Sweden', site: 'Uppsala', culture: 'Vendel', mtdna: 'J', lat: 59.86, lon: 17.64, ancestors: ['I-M253', 'A-PR2921'] },
    { code: 's5', name: 'Unknown Site', haplogroup: 'R-L21', groupKey: 'R-M343', groupLabel: 'R1b', color: '#2563eb', year_mean: -1500, country: 'Ireland', site: 'Unknown' },
    { code: 's6', name: 'Unknown Site 2', haplogroup: 'I-M223', groupKey: 'I-P215', groupLabel: 'I2', color: '#0d9488', year_mean: -1400, country: 'Ireland', site: '' },
    { code: 's7', name: 'Paleo', haplogroup: 'CT-M168', groupKey: 'A-PR2921', groupLabel: 'Basal', color: '#475569', year_mean: -32000, country: 'Siberia', site: 'Ust-Ishim' },
  ];
  const avail = new Set(['R-M343', 'G-M201', 'I-M253', 'A-PR2921']);
  const multi = analyzeAncientSites(samplePool, { minSamples: 2, multiCladeOnly: true, availableClades: avail });
  assert.equal(multi.length, 1);
  assert.equal(multi[0].site, 'Mödling');
  assert.equal(multi[0].distinctGroups, 2);
  assert.equal(multi[0].geocodedSampleCode, 's1');
  assert.deepEqual(multi[0].topCompareClades, ['G-M201', 'R-M343']);

  const all = analyzeAncientSites(samplePool, { minSamples: 2, multiCladeOnly: false, availableClades: avail });
  assert.equal(all.length, 2);

  const eras = summarizeAncientEras(samplePool);
  assert.deepEqual(eras.map((e) => e.id), ['paleolithic', 'bronze', 'medieval']);
  assert.equal(eras.find((e) => e.id === 'bronze')?.count, 4);

  assert.equal(resolveNearestCladeForBurial({ haplogroup: 'R-M269', ancestors: ['R-M269', 'R-M343', 'A-PR2921'] }, avail), 'R-M343');
  assert.equal(resolveNearestCladeForBurial({ haplogroup: 'I-M253', ancestors: ['I-M253'] }, avail), 'I-M253');
  assert.equal(resolveNearestCladeForBurial({ haplogroup: 'Z-999', ancestors: ['Z-999'] }, avail), null);
});
