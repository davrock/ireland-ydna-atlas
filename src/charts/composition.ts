import * as d3 from 'd3';
import type { CompositionItem, IrelandAtlasData } from '../types';

export function escapeHtml(s: string): string {
  return String(s).replace(/[&<>"']/g, (ch) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch] || ch
  );
}

export type TipFn = (evt: MouseEvent, html: string) => void;

export function showTip(evt: MouseEvent, html: string): void {
  const tip = document.getElementById('tooltip');
  if (!tip) return;
  tip.innerHTML = html;
  tip.hidden = false;
  const pad = 14;
  const rect = tip.getBoundingClientRect();
  let x = evt.clientX + pad;
  let y = evt.clientY + pad;
  if (x + rect.width > window.innerWidth - 10) x = evt.clientX - rect.width - pad;
  if (y + rect.height > window.innerHeight - 10) y = evt.clientY - rect.height - pad;
  tip.style.left = `${Math.max(8, x)}px`;
  tip.style.top = `${Math.max(8, y)}px`;
}

export function hideTip(): void {
  const tip = document.getElementById('tooltip');
  if (tip) tip.hidden = true;
}

export function renderComposition(
  data: IrelandAtlasData,
  mode: 'all' | 'resolved' | 'enrichment',
  onSelectClade: (clade: string) => void,
  tipShow: TipFn = showTip,
  tipHide: () => void = hideTip,
): void {
  const stackedEl = document.getElementById('comp-stacked-bar');
  const chartEl = document.getElementById('comp-chart');
  const subEl = document.getElementById('comp-subtitle');
  const badgeEl = document.getElementById('comp-mode-badge');
  if (!stackedEl || !chartEl) return;

  const topItems =
    mode === 'resolved'
      ? data.composition.top_summary.filter((x) => x.bucket !== 'Unrefined Basal R1b')
      : data.composition.top_summary;

  if (badgeEl) {
    badgeEl.textContent =
      mode === 'resolved'
        ? 'Resolved below R-P312'
        : mode === 'enrichment'
          ? 'Irish share vs. global FTDNA'
          : 'All Ireland-EKA';
  }

  if (subEl) {
    if (mode === 'all') {
      subEl.textContent = `All ${data.meta.ie_total_testers.toLocaleString()} Ireland-EKA SNP-tested men on FTDNA Discover (incl. unrefined basal R-M269/L151/P312 kits). Over one in three resolved Irish lines is non-L21.`;
    } else if (mode === 'resolved') {
      subEl.textContent = `All ${data.meta.resolved_total_ie.toLocaleString()} resolved Irish lines (excluding ${data.meta.unrefined_r1b_ie_testers.toLocaleString()} unrefined basal R1b kits): ${data.meta.resolved_non_l21_pct.toFixed(1)}% are Non-L21.`;
    } else {
      subEl.textContent = `Irish share relative to global FTDNA known-origin share (>1.0× = enriched in Ireland; <1.0× = higher outside Ireland).`;
    }
  }

  // Stacked summary bar
  const totalForStack = d3.sum(topItems, (d) => d.ie_count);
  stackedEl.innerHTML = `
    <div class="ie-stack-bar">
      ${topItems
        .map((d) => {
          const pct = totalForStack ? (100 * d.ie_count) / totalForStack : 0;
          const lbl = pct >= 9 ? `${pct.toFixed(1)}%` : '';
          return `<div class="ie-stack-seg${/Non-R1b|Unrefined/.test(d.clade) ? ' dark-text' : ''}" style="width:${pct.toFixed(2)}%;background:${escapeHtml(d.color)};" title="${escapeHtml(d.label)}: ${d.ie_count.toLocaleString()} (${pct.toFixed(2)}%)">${lbl}</div>`;
        })
        .join('')}
    </div>
    <div class="ie-stack-legend">
      ${topItems
        .map((d) => {
          const pct = totalForStack ? (100 * d.ie_count) / totalForStack : 0;
          return `<span><span class="ie-swatch" style="background:${escapeHtml(d.color)};"></span><strong>${escapeHtml(d.clade)}:</strong> ${d.ie_count.toLocaleString()} (${pct.toFixed(1)}%)</span>`;
        })
        .join('')}
    </div>
  `;

  // Horizontal bar chart of non-L21 lineages
  const rows: CompositionItem[] = data.composition.non_l21_breakdown
    .slice(0, 16)
    .filter((d) => (mode === 'enrichment' ? d.ie_enrichment !== null : d.ie_count > 0));

  chartEl.innerHTML = '';
  const width = Math.max(280, chartEl.clientWidth || 820);
  const narrow = width < 560;
  const margin = { top: 26, right: narrow ? 92 : 112, bottom: 38, left: narrow ? 74 : 285 };
  const rowH = 26;
  const height = margin.top + margin.bottom + rows.length * rowH;

  const valOf = (d: CompositionItem): number => {
    if (mode === 'resolved') return d.resolved_share_pct ?? 0;
    if (mode === 'enrichment') return d.ie_enrichment ?? 0;
    return d.ie_share_pct;
  };

  const maxVal = d3.max(rows, valOf) || 1;
  const x = d3.scaleLinear().domain([0, maxVal * 1.15]).range([margin.left, width - margin.right]);
  const y = d3.scaleBand().domain(rows.map((d) => d.clade)).range([margin.top, height - margin.bottom]).padding(0.22);

  const svg = d3.select(chartEl).append('svg').attr('viewBox', `0 0 ${width} ${height}`).style('width', '100%').style('height', 'auto');

  svg
    .append('text')
    .attr('x', narrow ? 0 : margin.left)
    .attr('y', 16)
    .style('font-size', '12px')
    .style('font-weight', '700')
    .style('fill', 'var(--ink-muted)')
    .text(
      narrow
        ? mode === 'enrichment'
          ? 'Non-L21 lineages: Ireland vs. global'
          : mode === 'resolved'
            ? 'Non-L21 lineages, % of resolved'
            : 'Non-L21 lineages, % of all IE'
        : mode === 'enrichment'
          ? 'Non-L21 Lineages — Irish Enrichment vs. Global Average (1.0× dashed line)'
          : mode === 'resolved'
            ? 'Non-L21 Lineages — % of Resolved Irish Lineages (Excluding Unrefined Basal R1b)'
            : 'Non-L21 Lineages — % of All Ireland-EKA Testers'
    );

  if (mode === 'enrichment' && x.domain()[1] >= 1) {
    svg
      .append('line')
      .attr('x1', x(1))
      .attr('x2', x(1))
      .attr('y1', margin.top)
      .attr('y2', height - margin.bottom)
      .attr('stroke', '#dc2626')
      .attr('stroke-dasharray', '4,4')
      .attr('stroke-width', 1.5);
  }

  svg
    .append('g')
    .attr('transform', `translate(0,${height - margin.bottom})`)
    .call(d3.axisBottom(x).ticks(narrow ? 3 : 6).tickFormat((v) => (mode === 'enrichment' ? `${v}×` : `${v}%`)))
    .selectAll('text')
    .style('fill', 'var(--ink-muted)');

  svg
    .append('g')
    .attr('transform', `translate(${margin.left},0)`)
    .call(
      d3.axisLeft(y).tickFormat((cl) => {
        const hit = rows.find((r) => r.clade === cl);
        return hit && !narrow ? hit.label : cl;
      })
    )
    .selectAll('text')
    .style('fill', 'var(--ink)')
    .style('font-size', '11px');

  svg
    .selectAll('rect.bar')
    .data(rows)
    .join('rect')
    .attr('class', 'bar')
    .attr('x', margin.left)
    .attr('y', (d) => y(d.clade) ?? 0)
    .attr('width', (d) => Math.max(2, x(valOf(d)) - margin.left))
    .attr('height', y.bandwidth())
    .attr('rx', 4)
    .attr('fill', (d) => d.color)
    .style('cursor', 'pointer')
    .on('mousemove', (evt, d) => {
      tipShow(
        evt,
        `<strong>${escapeHtml(d.label)}</strong><br/>` +
          `Ireland-EKA: <b>${d.ie_count.toLocaleString()}</b> (${d.ie_share_pct.toFixed(2)}% of all IE)<br/>` +
          `Resolved share: <b>${(d.resolved_share_pct ?? 0).toFixed(2)}%</b><br/>` +
          `IE vs Global: <b>${d.ie_enrichment !== null ? `${d.ie_enrichment.toFixed(2)}×` : '—'}</b><br/>` +
          `<em>Click to open router card</em>`
      );
    })
    .on('mouseleave', tipHide)
    .on('click', (_evt, d) => onSelectClade(d.clade));

  svg
    .selectAll('text.val')
    .data(rows)
    .join('text')
    .attr('class', 'val')
    .attr('x', (d) => x(valOf(d)) + 6)
    .attr('y', (d) => (y(d.clade) ?? 0) + y.bandwidth() / 2 + 4)
    .style('font-size', '11px')
    .style('font-weight', '600')
    .style('fill', 'var(--ink-muted)')
    .text((d) =>
      mode === 'enrichment'
        ? `${(d.ie_enrichment ?? 0).toFixed(2)}×`
        : `${valOf(d).toFixed(2)}% (${d.ie_count.toLocaleString()})`
    );
}
