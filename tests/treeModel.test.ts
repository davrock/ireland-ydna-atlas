import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildTreeModel } from '../src/utils/treeModel.ts';
import { buildPaths } from '../src/utils/paths.ts';
import type { LookupClade } from '../src/types.ts';

// root -> a (single step) -> b, which splits into c and d; d has one step e below it; x hangs off a missing parent.
const mini = [
  { clade: 'ROOT', parent: null, ie_count: 100 },
  { clade: 'A', parent: 'ROOT', ie_count: 100 },
  { clade: 'B', parent: 'A', ie_count: 95 },
  { clade: 'C', parent: 'B', ie_count: 50 },
  { clade: 'D', parent: 'B', ie_count: 40 },
  { clade: 'E', parent: 'D', ie_count: 30 },
  { clade: 'X', parent: 'GONE', ie_count: 5 },
];
const miniPaths: Record<string, string[]> = {
  ROOT: ['ROOT'], A: ['ROOT', 'A'], B: ['ROOT', 'A', 'B'], C: ['ROOT', 'A', 'B', 'C'],
  D: ['ROOT', 'A', 'B', 'D'], E: ['ROOT', 'A', 'B', 'D', 'E'], X: ['ROOT', 'A', 'B', 'GONE', 'X'],
};

test('single steps fold into the branch below, and the wheel starts at the first split', () => {
  const m = buildTreeModel(mini, (c) => miniPaths[c], new Set(), 'ROOT');
  assert.equal(m.root, 'B');
  assert.deepEqual([...m.shown].sort(), ['B', 'C', 'E', 'X']);
  assert.equal(m.parentOf.get('E'), 'B');
  assert.deepEqual(m.folded.get('E'), ['D']);
  assert.deepEqual(m.childrenOf.get('B'), ['C', 'E', 'X']);
  assert.equal(m.wedgeOf('D'), 'E');
  assert.equal(m.wedgeOf('ROOT'), 'B');
  assert.equal(m.wedgeOf('A'), 'B');
  assert.equal(m.wedgeOf('NOPE'), undefined);
});

test('a kept branch keeps its own ring even with one branch below it', () => {
  const m = buildTreeModel(mini, (c) => miniPaths[c], new Set(['D']), 'ROOT');
  assert.ok(m.shown.has('D'));
  assert.equal(m.parentOf.get('E'), 'D');
  assert.equal(m.folded.get('E'), undefined);
});

test('wedge sizes add up to each branch count', () => {
  const m = buildTreeModel(mini, (c) => miniPaths[c], new Set(), 'ROOT');
  // B (95) = own + C (50) + E (30, standing for D's 40) + X (5): own = 95 - 85 = 10, D's 10 extra stays with B.
  assert.equal(m.ownWeight.get('B'), 10);
  assert.equal(m.ownWeight.get('C'), 50);
});

test('on the real Ireland data every wedge totals its tester count and every lookup branch has a home', () => {
  const data = JSON.parse(readFileSync(new URL('../public/data/ireland-ydna-atlas.json', import.meta.url), 'utf8')) as { lookup: LookupClade[] };
  const paths = buildPaths(data.lookup);
  const keep = new Set(['R-M343', 'R-M269', 'R-L21', 'R-M222', 'R-U106', 'I-M253']);
  const m = buildTreeModel(data.lookup, (c) => paths.get(c), keep);
  const count = new Map(data.lookup.map((c) => [c.clade, c.ie_count]));
  const total = (c: string): number => m.ownWeight.get(c)! + (m.childrenOf.get(c) ?? []).reduce((s, k) => s + total(k), 0);
  for (const c of m.shown) {
    if ((m.childrenOf.get(c) ?? []).length) assert.equal(total(c), count.get(c), c);
  }
  for (const k of keep) assert.ok(m.shown.has(k), k);
  const homeless = data.lookup.filter((c) => !m.wedgeOf(c.clade));
  // Two fragments have no ancestor anywhere in the lookup; together they are 61 testers of 22,459.
  assert.ok(homeless.length <= 2, homeless.map((c) => c.clade).join(', '));
  assert.ok(m.shown.size < data.lookup.length);
});
