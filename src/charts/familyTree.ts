import * as d3 from 'd3';
import type { IrelandAtlasData, LookupClade } from '../types';
import { cladeNickname } from '../utils/paths';
import { buildTreeModel, type TreeModel } from '../utils/treeModel';
import { escapeHtml, type TipFn } from './composition';

type ColorMode = 'branch' | 'era' | 'bottleneck';

export interface FamilyTreeController {
  zoomToClade: (clade: string) => void;
  redraw: () => void;
}

export interface FamilyTreeOptions {
  showTip: TipFn;
  hideTip: () => void;
  /** Open the full Irish profile of a branch (the router tab). */
  openProfile: (clade: string) => void;
  /** Open the MRCA Comparator pre-populated with this clade. */
  onCompare?: (clade: string) => void;
  /** Called with the branch the reader picked, for the address bar. */
  onSelect?: (clade: string) => void;
}

/** Branches people look for by name keep their own ring even where the tree does not split. */
const NAMED = ['R-M343', 'R-M269', 'R-P312', 'R-L21', 'R-DF13', 'I-M170', 'R-M420', 'R-M417'];

/** Branches shared by several highlighted lineages (the human backbone down to R-M269, R-P312…) stay neutral. */
const BACKBONE = '#64748b';

const QUICK_ZOOM = [
  'R-M269', 'R-L21', 'R-DF13', 'R-M222', 'R-L226', 'R-DF21', 'R-CTS4466', 'R-Z253',
  'R-U106', 'R-DF27', 'R-U152', 'I-M253', 'I-M223', 'R-M420', 'E-M215', 'J-M172', 'G-M201',
];

/** R-L21's sub-branches all share one green in the dataset; the wheel needs them told apart. */
const L21_PALETTE = ['#166534', '#0e7490', '#65a30d', '#b45309', '#0f766e', '#4f46e5', '#be185d', '#047857', '#a16207', '#0369a1', '#4d7c0f', '#9f1239', '#155e75', '#c2410c', '#3f6212'];

const ERA_BINS: [number, string, string][] = [
  [-10000, '#57534e', 'Ice Age & older (before 10,000 BCE)'],
  [-4000, '#7c2d12', 'Mesolithic (10,000–4000 BCE)'],
  [-2500, '#9333ea', 'Neolithic & Steppe (4000–2500 BCE)'],
  [-1500, '#d97706', 'Bell Beaker & Early Bronze (2500–1500 BCE)'],
  [-500, '#ca8a04', 'Later Bronze Age (1500–500 BCE)'],
  [400, '#16a34a', 'Iron Age & Roman (500 BCE–400 CE)'],
  [1000, '#2563eb', 'Early Medieval (400–1000 CE)'],
  [Infinity, '#475569', 'Medieval & later (after 1000 CE)'],
];

const GAP_BINS: [number, string, string][] = [
  [4000, '#991b1b', '4,000+ years on one line'],
  [2000, '#dc2626', '2,000–3,999 years'],
  [1000, '#ea580c', '1,000–1,999 years'],
  [500, '#f59e0b', '500–999 years'],
  [200, '#3b82f6', '200–499 years'],
  [0, '#94a3b8', 'Under 200 years'],
];

function fmtYear(y: number | null): string {
  if (y === null || y === undefined) return 'n.d.';
  return y < 0 ? `${Math.abs(Math.round(y)).toLocaleString()} BCE` : `${Math.round(y).toLocaleString()} CE`;
}

function eraColor(tmrca: number | null): string {
  if (tmrca === null) return '#cbd5e1';
  return (ERA_BINS.find(([max]) => tmrca <= max) ?? ERA_BINS[ERA_BINS.length - 1])[1];
}

function gapColor(yrs: number | null): string {
  if (yrs === null) return '#cbd5e1';
  return (GAP_BINS.find(([min]) => yrs >= min) ?? GAP_BINS[GAP_BINS.length - 1])[1];
}

function pct(n: number, of: number): string {
  const p = (100 * n) / Math.max(1, of);
  return p >= 1 ? `${p.toFixed(1)}%` : p >= 0.01 ? `${p.toFixed(2)}%` : '<0.01%';
}

/** Every clade in the lookup dataset has a static branch page (scripts/build_clade_pages.ts). */
function hasCladePage(_c: LookupClade): boolean {
  return true;
}

type Wedge = d3.HierarchyRectangularNode<{ clade: string }>;

export function initFamilyTreeModule(
  data: IrelandAtlasData,
  paths: Map<string, string[]>,
  opts: FamilyTreeOptions,
): FamilyTreeController {
  const sunburstEl = document.getElementById('tree-sunburst');
  const breadcrumbEl = document.getElementById('tree-breadcrumb');
  const legendEl = document.getElementById('tree-legend');
  const detailEl = document.getElementById('tree-detail');
  const scatterEl = document.getElementById('tree-scatter');
  const quickZoomEl = document.getElementById('tree-quick-zoom');
  if (!sunburstEl || !breadcrumbEl || !detailEl) return { zoomToClade: () => {}, redraw: () => {} };

  const byClade = new Map(data.lookup.map((c) => [c.clade, c]));
  const total = data.meta.ie_total_testers;
  const breakdown = [...data.composition.l21_breakdown, ...data.composition.non_l21_breakdown];
  const keep = new Set([...NAMED, ...QUICK_ZOOM, ...breakdown.map((b) => b.clade)]);
  const model: TreeModel = buildTreeModel(data.lookup, (c) => paths.get(c), keep);

  // Colour each branch by the deepest highlighted branch it sits in.
  const keyColor = new Map<string, string>([['R-L21', '#15803d']]);
  data.composition.l21_breakdown.forEach((b, i) => keyColor.set(b.clade, L21_PALETTE[i % L21_PALETTE.length]));
  for (const b of data.composition.non_l21_breakdown) keyColor.set(b.clade, b.color);
  const branchKey = new Map<string, string | null>();
  const keysBelow = new Map<string, Set<string>>();
  for (const k of keyColor.keys()) {
    for (const a of paths.get(k) ?? []) {
      const set = keysBelow.get(a);
      if (set) set.add(k);
      else keysBelow.set(a, new Set([k]));
    }
  }
  for (const c of model.shown) {
    const path = paths.get(c) ?? [c];
    let key: string | null = null;
    for (let i = path.length - 1; i >= 0; i--) {
      if (keyColor.has(path[i])) {
        key = path[i];
        break;
      }
    }
    // Above every highlighted branch: colour it as the one branch it leads to, or as shared backbone.
    if (!key) {
      const below = keysBelow.get(c);
      key = below && below.size === 1 ? [...below][0] : null;
    }
    branchKey.set(c, key);
  }

  const hierarchy = d3
    .stratify<{ clade: string }>()
    .id((d) => d.clade)
    .parentId((d) => model.parentOf.get(d.clade) ?? null)([...model.shown].map((clade) => ({ clade })))
    .sum((d) => model.ownWeight.get(d.clade) ?? 0)
    .sort((a, b) => (b.value ?? 0) - (a.value ?? 0));
  const partition = d3.partition<{ clade: string }>().size([2 * Math.PI, hierarchy.height + 1])(hierarchy);
  const wedgeByClade = new Map(partition.descendants().map((p) => [p.data.clade, p as Wedge]));

  let focus: Wedge = partition as Wedge;
  let selected: string = model.root;
  let colorMode: ColorMode = 'branch';

  const item = (c: string) => byClade.get(c)!;
  const fill = (c: string): string => {
    const n = item(c);
    if (colorMode === 'era') return eraColor(n.tmrca_mean);
    if (colorMode === 'bottleneck') return gapColor(n.bottleneck_yrs);
    const key = branchKey.get(c);
    return key ? keyColor.get(key)! : BACKBONE;
  };
  const hasKids = (c: string) => (model.childrenOf.get(c) ?? []).length > 0;
  const level = (c: string) => Math.max(0, (paths.get(c) ?? [c]).length - 1);

  function renderQuickZoom(): void {
    if (!quickZoomEl) return;
    const targets = QUICK_ZOOM.filter((t) => model.wedgeOf(t));
    quickZoomEl.innerHTML =
      `<span class="muted" style="font-size:0.75rem;">Quick zoom:</span> ` +
      `<button type="button" class="example-chip" data-zoom="${escapeHtml(model.root)}">All Irish lines</button>` +
      targets.map((t) => `<button type="button" class="example-chip" data-zoom="${escapeHtml(t)}">${escapeHtml(t)}</button>`).join('');
    quickZoomEl.querySelectorAll<HTMLButtonElement>('[data-zoom]').forEach((b) => {
      b.addEventListener('click', () => zoomToClade(b.dataset.zoom!, true));
    });
  }

  function renderLegend(visible: Wedge[]): void {
    if (!legendEl) return;
    let rows: [string, string][];
    if (colorMode === 'era') rows = ERA_BINS.map(([, c, l]) => [c, l]);
    else if (colorMode === 'bottleneck') rows = GAP_BINS.map(([, c, l]) => [c, l]);
    else {
      const seen = new Map<string, number>();
      for (const w of visible) {
        const key = branchKey.get(w.data.clade);
        if (key) seen.set(key, Math.max(seen.get(key) ?? 0, w.value ?? 0));
      }
      rows = [...seen.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10)
        .map(([k]) => [keyColor.get(k)!, k]);
      if (visible.some((w) => !branchKey.get(w.data.clade))) rows.push([BACKBONE, 'Shared backbone']);
    }
    legendEl.innerHTML = rows
      .map(([c, l]) => `<span class="legend-item"><span class="legend-dot" style="background:${escapeHtml(c)}"></span>${escapeHtml(l)}</span>`)
      .join('');
  }

  function renderBreadcrumb(): void {
    const chain = focus.ancestors().reverse().map((p) => p.data.clade);
    const crumbs = chain.length > 7 ? [chain[0], null, ...chain.slice(-5)] : chain;
    breadcrumbEl!.innerHTML = crumbs
      .map((c, i) => {
        if (c === null) return `<span class="muted" title="${chain.length - 6} more levels">&hellip;</span> <span class="muted">&rsaquo;</span> `;
        if (i === crumbs.length - 1) return `<strong>${c === model.root ? 'All Irish lines' : `<code>${escapeHtml(c)}</code>`}</strong> <span class="muted">(${item(c).ie_count.toLocaleString()} Irish testers)</span>`;
        return `<button type="button" class="crumb-btn" data-clade="${escapeHtml(c)}">${c === model.root ? 'All lines' : escapeHtml(c)}</button> <span class="muted">&rsaquo;</span> `;
      })
      .join('');
    breadcrumbEl!.querySelectorAll<HTMLButtonElement>('.crumb-btn').forEach((b) => {
      b.addEventListener('click', () => zoomToClade(b.dataset.clade!, true));
    });
  }

  function renderDetail(): void {
    const n = byClade.get(selected);
    if (!n) return;
    const wedge = model.wedgeOf(n.clade) ?? model.root;
    const nick = cladeNickname(n.label);
    const kids = model.childrenOf.get(wedge) ?? [];
    const drawnParent = model.parentOf.get(wedge);
    const folded = model.folded.get(wedge) ?? [];
    const gap =
      n.bottleneck_yrs !== null
        ? `${n.bottleneck_yrs.toLocaleString()} years (${fmtYear(n.formed_mean)} &rarr; ${fmtYear(n.tmrca_mean)})`
        : '—';
    const ci = n.tmrca_oldest !== null && n.tmrca_youngest !== null ? ` <span class="muted">(likely ${fmtYear(n.tmrca_oldest)} – ${fmtYear(n.tmrca_youngest)})</span>` : '';
    detailEl!.innerHTML = `
      <div class="card-head-row" style="margin-bottom:0.4rem;">
        <h3><code>${escapeHtml(n.clade)}</code></h3>
        <span class="badge-neutral">${n.ie_count.toLocaleString()} Irish testers (${pct(n.ie_count, total)})</span>
      </div>
      ${nick ? `<p class="small-note" style="margin:0 0 0.55rem;">${escapeHtml(nick)}</p>` : ''}
      <div class="detail-kv">
        <span>Lineage Group</span><span>${branchKey.get(wedge) ? escapeHtml(n.group) : 'Shared backbone: ancestor of several Irish lineage groups'}</span>
        <span>Parent Branch</span><span>${n.parent ? `<code>${escapeHtml(n.parent)}</code>` : 'Root of the human Y tree'}</span>
        <span>Formed &rarr; TMRCA</span><span><strong>${fmtYear(n.formed_mean)}</strong> &rarr; <strong>${fmtYear(n.tmrca_mean)}</strong>${ci}</span>
        <span>Bottleneck Span</span><span><strong>${gap}</strong></span>
        <span>Branches Below</span><span><strong>${n.children_count.toLocaleString()}</strong> on FTDNA${kids.length ? `, ${kids.length} drawn here` : ''}${n.children_count >= 5 ? ' <span class="badge-accent">Founder Starburst</span>' : ''}</span>
        <span>Worldwide Testers</span><span>${n.global_testers.toLocaleString()}</span>
        <span>Tree Depth</span><span>Level ${level(n.clade)} below A-PR2921</span>
      </div>
      ${folded.length ? `<p class="small-note" style="margin:0.6rem 0 0;">This ring also covers ${folded.length} single-line ${folded.length === 1 ? 'step' : 'steps'} above it, where no other branch has Irish testers: ${folded.slice(-4).map((f) => `<code>${escapeHtml(f)}</code>`).join(' &rsaquo; ')}${folded.length > 4 ? ' and more' : ''}.</p>` : ''}
      ${kids.length ? `<div class="tree-kids" role="group" aria-label="Branches below ${escapeHtml(wedge)}"><span class="muted" style="font-size:0.75rem;">Drill down:</span> ${kids.slice(0, 12).map((k) => `<button type="button" class="example-chip" data-zoom="${escapeHtml(k)}">${escapeHtml(k)} <span class="muted">${item(k).ie_count.toLocaleString()}</span></button>`).join('')}${kids.length > 12 ? ` <span class="muted" style="font-size:0.75rem;">+${kids.length - 12} smaller</span>` : ''}</div>` : ''}
      <div style="margin-top:0.65rem;display:flex;gap:0.5rem;flex-wrap:wrap;">
        ${drawnParent ? `<button type="button" class="btn-secondary" data-zoom="${escapeHtml(drawnParent)}">&uarr; Zoom Out to ${escapeHtml(drawnParent === model.root ? 'All lines' : drawnParent)}</button>` : ''}
        <button type="button" class="btn-primary" data-profile="${escapeHtml(n.clade)}">Full Irish profile</button>
        ${hasCladePage(n) ? `<a class="btn-ghost" href="./clade/${encodeURIComponent(n.clade)}/">Branch page</a>` : ''}
        ${opts.onCompare ? `<button type="button" class="btn-ghost" data-compare="${escapeHtml(n.clade)}">Compare MRCA</button>` : ''}
        <a class="btn-ghost" href="${escapeHtml(n.discover_url)}" target="_blank" rel="noopener">FTDNA Discover &nearr;</a>
      </div>
    `;
    detailEl!.querySelectorAll<HTMLButtonElement>('[data-zoom]').forEach((b) => {
      b.addEventListener('click', () => zoomToClade(b.dataset.zoom!, true));
    });
    detailEl!.querySelector<HTMLButtonElement>('[data-profile]')?.addEventListener('click', () => opts.openProfile(n.clade));
    detailEl!.querySelector<HTMLButtonElement>('[data-compare]')?.addEventListener('click', () => opts.onCompare?.(n.clade));
  }

  function tipHtml(c: string): string {
    const n = item(c);
    return (
      `<strong><code>${escapeHtml(n.clade)}</code></strong> (${n.ie_count.toLocaleString()} Irish testers, ${pct(n.ie_count, total)})<br/>` +
      `Formed: <b>${fmtYear(n.formed_mean)}</b> &rarr; TMRCA: <b>${fmtYear(n.tmrca_mean)}</b><br/>` +
      `Bottleneck: <b>${n.bottleneck_yrs !== null ? `${n.bottleneck_yrs.toLocaleString()} yrs` : '—'}</b> &bull; ${n.children_count} branches below` +
      `${hasKids(c) ? '<br/><em>Click to zoom in</em>' : ''}`
    );
  }

  function renderSunburst(): Wedge[] {
    sunburstEl!.innerHTML = '';
    const size = Math.min(Math.max(sunburstEl!.clientWidth || 500, 280), 540);
    const radius = size / 2;
    const rings = 6;
    const innerR = radius * 0.2;
    const ringW = (radius - innerR - 8) / rings;
    const x0F = focus.x0;
    const spanX = Math.max(1e-9, focus.x1 - focus.x0);
    const y0F = focus.y0;
    const ang = (x: number) => Math.max(0, Math.min(2 * Math.PI, ((x - x0F) / spanX) * 2 * Math.PI));
    const visible = focus.descendants().filter((d) => d !== focus && d.depth - focus.depth <= rings && d.x1 > d.x0) as Wedge[];

    const svg = d3
      .select(sunburstEl)
      .append('svg')
      .attr('viewBox', `${-radius} ${-radius} ${size} ${size}`)
      .attr('role', 'img')
      .attr('aria-label', `Family tree wheel centred on ${focus.data.clade === model.root ? 'all Irish lines' : focus.data.clade}: ${visible.filter((v) => v.depth === focus.depth + 1).length} branches in the first ring`)
      .style('width', '100%')
      .style('max-width', `${size}px`)
      .style('height', 'auto')
      .style('display', 'block')
      .style('margin', '0 auto');

    const arc = d3
      .arc<Wedge>()
      .startAngle((d) => ang(d.x0))
      .endAngle((d) => ang(d.x1))
      .padAngle((d) => Math.min((ang(d.x1) - ang(d.x0)) / 2, 0.004))
      .padRadius(innerR)
      .innerRadius((d) => innerR + (d.y0 - y0F - 1) * ringW)
      .outerRadius((d) => Math.max(innerR, innerR + (d.y1 - y0F - 1) * ringW - 1.5));

    const selectedWedge = model.wedgeOf(selected);
    svg
      .append('g')
      .selectAll('path')
      .data(visible)
      .join('path')
      .attr('class', (d) => `tree-wedge${d.data.clade === selectedWedge ? ' is-selected' : ''}`)
      .attr('d', arc)
      .attr('fill', (d) => fill(d.data.clade))
      .attr('fill-opacity', (d) => Math.max(0.55, 0.96 - (d.depth - focus.depth - 1) * 0.07))
      .style('cursor', 'pointer')
      .on('click', (_, d) => zoomToClade(d.data.clade, true))
      .on('mousemove', (ev: MouseEvent, d) => opts.showTip(ev, tipHtml(d.data.clade)))
      .on('mouseleave', opts.hideTip);

    // Inside one haplogroup the letter prefix says nothing, so "R-DF21" reads as "DF21", as in the sibling atlases.
    const prefix = /^[A-Z]+-/.exec(focus.data.clade)?.[0];
    const strip = prefix && visible.every((v) => v.data.clade.startsWith(prefix)) ? prefix.length : 0;
    const labelText = (d: Wedge) => d.data.clade.slice(strip);
    const textW = (t: string) => t.length * 5.4 + 4;
    const placed = visible
      .map((d) => {
        const t = labelText(d);
        const a0 = ang(d.x0);
        const a1 = ang(d.x1);
        const r = innerR + (d.y0 - y0F - 0.5) * ringW;
        const mid = ((a0 + a1) / 2) * (180 / Math.PI) - 90;
        if ((a1 - a0) * r >= textW(t) + 4) return { d, t, transform: `rotate(${mid}) translate(${r},0) rotate(${mid > 0 && mid < 180 ? -90 : 90})` };
        if (ringW - 2 >= textW(t) && (a1 - a0) * r >= 10) return { d, t, transform: `rotate(${mid}) translate(${r},0) rotate(${mid > 90 && mid < 270 ? 180 : 0})` };
        return null;
      })
      .filter((x): x is { d: Wedge; t: string; transform: string } => x !== null);
    svg
      .append('g')
      .style('pointer-events', 'none')
      .selectAll('text')
      .data(placed)
      .join('text')
      .attr('class', 'tree-wedge-label')
      .attr('transform', (x) => x.transform)
      .attr('dy', '0.32em')
      .attr('text-anchor', 'middle')
      .text((x) => x.t);

    const parent = model.parentOf.get(focus.data.clade);
    const hub = svg
      .append('g')
      .attr('class', 'tree-hub')
      .style('cursor', parent ? 'pointer' : 'default')
      .on('click', () => {
        if (parent) zoomToClade(parent, true);
      });
    hub.append('circle').attr('r', innerR - 3);
    hub.append('text').attr('class', 'tree-hub-name').attr('y', -6).attr('text-anchor', 'middle').text(focus.data.clade === model.root ? 'All Irish lines' : focus.data.clade);
    hub.append('text').attr('class', 'tree-hub-sub').attr('y', 10).attr('text-anchor', 'middle').text(`${item(focus.data.clade).ie_count.toLocaleString()} testers`);
    if (parent) hub.append('text').attr('class', 'tree-hub-up').attr('y', 23).attr('text-anchor', 'middle').text('↑ zoom out');
    return visible;
  }

  function renderScatter(): void {
    if (!scatterEl) return;
    scatterEl.innerHTML = '';
    const W = Math.max(scatterEl.clientWidth || 460, 280);
    const H = 300;
    const m = { top: 18, right: 22, bottom: 42, left: 56 };
    // Since the last Ice Age, and not the backbone almost every Irish line shares.
    const pts = data.lookup.filter(
      (n) => n.bottleneck_yrs !== null && n.ie_count >= 5 && n.ie_count <= total * 0.9 && n.tmrca_mean !== null && n.tmrca_mean > -10000 && model.wedgeOf(n.clade),
    );
    const x = d3.scaleSqrt().domain([0, Math.max(4000, d3.max(pts, (d) => d.bottleneck_yrs!) ?? 4000)]).nice().range([m.left, W - m.right]);
    const y = d3.scaleLog().domain([5, Math.max(1000, d3.max(pts, (d) => d.ie_count) ?? 1000)]).range([H - m.bottom, m.top]).nice();
    const svg = d3.select(scatterEl).append('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('role', 'img')
      .attr('aria-label', `${pts.length} Irish branches plotted by bottleneck length against Irish testers`)
      .style('width', '100%').style('height', 'auto');
    const ticks = [10, 100, 1000, 10000].filter((t) => t <= y.domain()[1]);
    svg.append('g').attr('class', 'tree-grid').selectAll('line').data(ticks).join('line')
      .attr('x1', m.left).attr('x2', W - m.right).attr('y1', (d) => y(d)).attr('y2', (d) => y(d));
    svg.append('g').selectAll('circle').data(pts).join('circle')
      .attr('class', 'tree-dot')
      .attr('cx', (d) => x(d.bottleneck_yrs!))
      .attr('cy', (d) => y(d.ie_count))
      .attr('r', (d) => Math.max(3, Math.min(8.5, 2 + Math.log10(d.ie_count + 1) * 1.3)))
      .attr('fill', (d) => (model.shown.has(d.clade) ? fill(d.clade) : fill(model.wedgeOf(d.clade)!)))
      .attr('fill-opacity', 0.8)
      .style('cursor', 'pointer')
      .on('click', (_, d) => zoomToClade(d.clade, true))
      .on('mousemove', (ev: MouseEvent, d) =>
        opts.showTip(ev, `<strong><code>${escapeHtml(d.clade)}</code></strong><br/>Bottleneck: <b>${d.bottleneck_yrs!.toLocaleString()} yrs</b> (${fmtYear(d.formed_mean)} &rarr; ${fmtYear(d.tmrca_mean)})<br/>Irish testers: <b>${d.ie_count.toLocaleString()}</b>`))
      .on('mouseleave', opts.hideTip);
    const boxes: [number, number, number, number][] = [];
    const notable = [...pts]
      .filter((p) => p.bottleneck_yrs! >= 1500 && p.ie_count >= 150)
      .sort((a, b) => b.ie_count * b.bottleneck_yrs! - a.ie_count * a.bottleneck_yrs!)
      .filter((p) => {
        const w = p.clade.length * 5.8;
        const px = x(p.bottleneck_yrs!);
        const left = px > W * 0.7 ? px - 8 - w : px + 8;
        const top = y(p.ie_count) - 8;
        const box: [number, number, number, number] = [left, top, left + w, top + 12];
        if (boxes.some((b) => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1])) return false;
        boxes.push(box);
        return true;
      })
      .slice(0, 7);
    svg.append('g').style('pointer-events', 'none').selectAll('text').data(notable).join('text')
      .attr('class', 'tree-dot-label')
      .attr('x', (d) => (x(d.bottleneck_yrs!) > W * 0.7 ? x(d.bottleneck_yrs!) - 8 : x(d.bottleneck_yrs!) + 8))
      .attr('y', (d) => y(d.ie_count) + 3)
      .attr('text-anchor', (d) => (x(d.bottleneck_yrs!) > W * 0.7 ? 'end' : 'start'))
      .text((d) => d.clade);
    const xTicks = (W < 460 ? [0, 1000, 4000, 8000, 16000] : [0, 500, 1000, 2000, 4000, 8000, 16000]).filter((t) => t <= x.domain()[1]);
    svg.append('g').attr('class', 'tree-axis').attr('transform', `translate(0,${H - m.bottom})`)
      .call(d3.axisBottom(x).tickValues(xTicks).tickFormat((d) => Number(d).toLocaleString()));
    svg.append('g').attr('class', 'tree-axis').attr('transform', `translate(${m.left},0)`)
      .call(d3.axisLeft(y).tickValues(ticks).tickFormat((d) => Number(d).toLocaleString()));
    svg.append('text').attr('class', 'tree-axis-title').attr('x', (m.left + W - m.right) / 2).attr('y', H - 6).attr('text-anchor', 'middle')
      .text('Years on one line (formed → shared ancestor)');
    svg.append('text').attr('class', 'tree-axis-title').attr('transform', 'rotate(-90)').attr('x', -(m.top + H - m.bottom) / 2).attr('y', 14).attr('text-anchor', 'middle')
      .text('Irish testers (log)');
  }

  function redraw(): void {
    renderBreadcrumb();
    renderLegend(renderSunburst());
    renderDetail();
  }

  function zoomToClade(clade: string, fromReader = false): void {
    const wedge = model.wedgeOf(clade);
    if (!wedge || !byClade.has(clade)) return;
    const target = wedgeByClade.get(hasKids(wedge) ? wedge : (model.parentOf.get(wedge) ?? model.root));
    if (!target) return;
    focus = target;
    selected = clade;
    opts.hideTip();
    redraw();
    if (fromReader) opts.onSelect?.(clade === model.root ? '' : clade);
  }

  function setColorMode(mode: ColorMode): void {
    colorMode = mode;
    document.querySelectorAll<HTMLButtonElement>('[data-tree-color]').forEach((b) => {
      const on = b.dataset.treeColor === mode;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', String(on));
    });
    redraw();
    renderScatter();
  }
  document.querySelectorAll<HTMLButtonElement>('[data-tree-color]').forEach((b) => {
    b.addEventListener('click', () => setColorMode(b.dataset.treeColor as ColorMode));
  });

  renderQuickZoom();
  zoomToClade('R-M269');
  renderScatter();

  return {
    zoomToClade: (c) => zoomToClade(c),
    redraw: () => {
      redraw();
      renderScatter();
    },
  };
}
