import * as d3 from 'd3';
import type { IrelandAtlasData } from '../types';
import { hideTip, showTip } from './composition';

function fmtYear(y: number): string {
  return y < 0 ? `${Math.abs(y)} BCE` : `${y} CE`;
}

export function renderWaves(
  data: IrelandAtlasData,
  smooth: 'ci' | 'light' | 'raw'
): void {
  const container = document.getElementById('ltt-chart');
  if (!container) return;
  container.innerHTML = '';

  const centuries = data.ltt.centuries;
  const keys = ['R-L21', 'Non-L21 R1b', 'Non-R1b'].filter((k) => data.ltt.series[k]);

  const width = Math.max(280, container.clientWidth || 880);
  const height = 380;
  const narrow = width < 560;
  const margin = { top: narrow ? 74 : 34, right: 24, bottom: 44, left: narrow ? 34 : 52 };

  const allVals = keys.flatMap((k) => data.ltt.series[k][smooth]);
  const maxY = (d3.max(allVals) || 1) * 1.15;

  const x = d3.scaleLinear().domain([d3.min(centuries) ?? -3000, d3.max(centuries) ?? 1500]).range([margin.left, width - margin.right]);
  const y = d3.scaleLinear().domain([0, maxY]).range([height - margin.bottom, margin.top]);

  const svg = d3.select(container).append('svg').attr('viewBox', `0 0 ${width} ${height}`).style('width', '100%').style('height', 'auto');

  svg
    .append('g')
    .attr('transform', `translate(0,${height - margin.bottom})`)
    .call(d3.axisBottom(x).ticks(narrow ? 4 : 9).tickFormat((v) => fmtYear(Number(v))))
    .selectAll('text')
    .style('fill', 'var(--ink-muted)');

  svg
    .append('g')
    .attr('transform', `translate(${margin.left},0)`)
    .call(d3.axisLeft(y).ticks(6))
    .selectAll('text')
    .style('fill', 'var(--ink-muted)');

  const line = d3
    .line<number>()
    .x((_v, i) => x(centuries[i]))
    .y((v) => y(v))
    .curve(d3.curveMonotoneX);

  for (const k of keys) {
    const s = data.ltt.series[k];
    const vals = s[smooth];
    svg
      .append('path')
      .datum(vals)
      .attr('fill', 'none')
      .attr('stroke', s.color)
      .attr('stroke-width', 2.6)
      .attr('d', line);

    const circles = svg
      .selectAll<SVGCircleElement, number>(`circle.pt-${k.replace(/[^a-z0-9]/gi, '')}`)
      .data(vals)
      .join('circle')
      .attr('cx', (_v, i) => x(centuries[i]))
      .attr('cy', (v) => y(v))
      .attr('r', 3.2)
      .attr('fill', s.color);
    circles
      .on('mousemove', function (evt, v) {
        // By position, not value: several centuries can share the same count.
        const idx = circles.nodes().indexOf(this as SVGCircleElement);
        showTip(evt, `<strong>${s.label}</strong><br/>Century: <b>${fmtYear(centuries[idx] ?? 0)}</b><br/>Branch splits: <b>${v}</b><br/>Total clades: ${s.clade_count}`);
      })
      .on('mouseleave', hideTip);
  }

  // Legend
  const leg = svg.append('g').attr('transform', `translate(${margin.left}, 14)`);
  let lx = 0;
  let ly = 0;
  for (const k of keys) {
    const s = data.ltt.series[k];
    leg.append('rect').attr('x', lx).attr('y', ly - 9).attr('width', 14).attr('height', 4).attr('rx', 2).attr('fill', s.color);
    const labelText = `${k} (${s.clade_count} clades)`;
    leg.append('text').attr('x', lx + 19).attr('y', ly - 3).style('font-size', '11px').style('font-weight', '600').style('fill', 'var(--ink)').text(labelText);
    if (narrow) ly += 18;
    else lx += labelText.length * 6.5 + 36;
  }
}
