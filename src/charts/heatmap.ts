import * as d3 from 'd3';
import type { IrelandAtlasData } from '../types';
import { hideTip, showTip } from './composition';

export function renderHeatmap(
  data: IrelandAtlasData,
  mode: 'prevalence' | 'ratio',
  onSelectClade: (clade: string) => void
): void {
  const container = document.getElementById('heatmap-chart');
  if (!container) return;
  container.innerHTML = '';

  const countries = data.heatmap.countries;
  const clades = data.heatmap.clades;
  const cellMap = new Map(data.heatmap.cells.map((c) => [`${c.clade}__${c.country}`, c]));

  const cellW = 70;
  const cellH = 29;
  const margin = { top: 88, right: 20, bottom: 20, left: 105 };
  const width = margin.left + countries.length * cellW + margin.right;
  const height = margin.top + clades.length * cellH + margin.bottom;

  const svg = d3
    .select(container)
    .append('svg')
    .attr('viewBox', `0 0 ${width} ${height}`)
    .style('min-width', `${Math.min(width, 940)}px`)
    .style('width', '100%')
    .style('height', 'auto');

  const rowMax = new Map<string, number>();
  for (const cl of clades) {
    const vals = countries.map((ct) => cellMap.get(`${cl}__${ct}`)?.prevalence_pct ?? 0);
    rowMax.set(cl, d3.max(vals) || 1);
  }

  const ratioScale = d3.scaleDiverging<string>(d3.interpolateRdBu).domain([3, 1, 0]);

  svg
    .selectAll('text.col-lbl')
    .data(countries)
    .join('text')
    .attr('class', 'col-lbl')
    .attr('transform', (_d, i) => `translate(${margin.left + i * cellW + cellW / 2}, ${margin.top - 10}) rotate(-38)`)
    .style('font-size', '11px')
    .style('font-weight', (d) => (d === 'Ireland' ? '800' : '600'))
    .style('fill', (d) => (d === 'Ireland' ? '#047857' : 'var(--ink)'))
    .text((d) => d);

  for (let r = 0; r < clades.length; r++) {
    const cl = clades[r];
    svg
      .append('text')
      .attr('x', margin.left - 8)
      .attr('y', margin.top + r * cellH + cellH / 2 + 4)
      .attr('text-anchor', 'end')
      .style('font-size', '11px')
      .style('font-weight', '700')
      .style('font-family', 'var(--font-mono)')
      .style('fill', 'var(--ink)')
      .style('cursor', 'pointer')
      .text(cl)
      .on('click', () => onSelectClade(cl));

    const maxP = rowMax.get(cl) || 1;
    for (let c = 0; c < countries.length; c++) {
      const ctry = countries[c];
      const cell = cellMap.get(`${cl}__${ctry}`);
      if (!cell) continue;
      let fill = '#f1f5f9';
      let txtColor = '#0f172a';
      let label = '—';

      if (mode === 'prevalence') {
        const t = Math.min(1, cell.prevalence_pct / maxP);
        fill = d3.interpolateYlGnBu(0.06 + t * 0.88);
        txtColor = t > 0.56 ? '#f8fafc' : '#0f172a';
        label = cell.prevalence_pct >= 1 ? `${cell.prevalence_pct.toFixed(1)}%` : `${cell.prevalence_pct.toFixed(2)}%`;
      } else {
        const ratio = cell.ratio_vs_ie ?? 0;
        const clamped = Math.max(0, Math.min(3, ratio));
        fill = ctry === 'Ireland' ? '#e2e8f0' : ratioScale(clamped);
        txtColor = ctry !== 'Ireland' && (clamped > 2.2 || clamped < 0.25) ? '#f8fafc' : '#0f172a';
        label = ctry === 'Ireland' ? '1.0x' : `${ratio.toFixed(2)}x`;
      }

      const gx = margin.left + c * cellW;
      const gy = margin.top + r * cellH;
      svg
        .append('rect')
        .attr('x', gx + 1)
        .attr('y', gy + 1)
        .attr('width', cellW - 2)
        .attr('height', cellH - 2)
        .attr('rx', 3)
        .attr('fill', fill)
        .attr('stroke', ctry === 'Ireland' ? '#047857' : 'none')
        .attr('stroke-width', ctry === 'Ireland' ? 1.5 : 0)
        .style('cursor', 'pointer')
        .on('mousemove', (evt) => {
          showTip(
            evt,
            `<strong>${cl} &middot; ${ctry}</strong><br/>Testers: <b>${cell.count.toLocaleString()}</b> / ${(cell.denominator ?? 0).toLocaleString()}<br/>Prevalence: <b>${cell.prevalence_pct.toFixed(3)}%</b><br/>95% CI: ${cell.ci95_low ?? '—'}% – ${cell.ci95_high ?? '—'}%<br/>Ratio vs. Ireland: <b>${cell.ratio_vs_ie ?? '—'}x</b>`
          );
        })
        .on('mouseleave', hideTip)
        .on('click', () => onSelectClade(cl));

      svg
        .append('text')
        .attr('x', gx + cellW / 2)
        .attr('y', gy + cellH / 2 + 3.5)
        .attr('text-anchor', 'middle')
        .style('font-size', '9.5px')
        .style('font-weight', '600')
        .style('pointer-events', 'none')
        .style('fill', txtColor)
        .text(label);
    }
  }
}
