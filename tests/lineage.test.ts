import test from 'node:test';
import assert from 'node:assert/strict';
import { buildQuery, findNearestBurials, looksLikeSnp, matchClades, orientRootFirst, parseUrlState } from '../src/utils/lineage.ts';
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
