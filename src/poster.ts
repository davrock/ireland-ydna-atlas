import * as d3 from 'd3';
import * as topojson from 'topojson-client';
import worldAtlasUrl from 'world-atlas/countries-50m.json?url';
import type { IrelandAtlasData } from './types';
import { PALEOCLIMATE_HORIZONS } from './utils/editorialAtlas';

function drawComposition(data: IrelandAtlasData) {
  const stackEl = document.getElementById('p-comp-stack')!;
  const barsEl = document.getElementById('p-comp-bars')!;
  const total = d3.sum(data.composition.top_summary, (d) => d.ie_count) || 1;
  stackEl.innerHTML = `<div class="stack-bar">${data.composition.top_summary
    .map((d) => {
      const pct = (100 * d.ie_count) / total;
      const dark = /Non-R1b|Unrefined/.test(d.clade) ? ' dark' : '';
      return `<div class="stack-seg${dark}" style="width:${pct.toFixed(2)}%;background:${d.color};">${pct >= 8 ? `${d.clade.replace('Non-L21-R1b', 'Non-L21').replace('Unrefined-R1b', 'Basal')} ${pct.toFixed(1)}%` : ''}</div>`;
    })
    .join('')}</div>`;

  const rows = data.composition.non_l21_breakdown.slice(0, 12);
  const W = 740;
  const H = 315;
  const m = { top: 8, right: 86, bottom: 26, left: 195 };
  const x = d3.scaleLinear().domain([0, (d3.max(rows, (d) => d.resolved_share_pct ?? 0) || 1) * 1.15]).range([m.left, W - m.right]);
  const y = d3.scaleBand().domain(rows.map((d) => d.label)).range([m.top, H - m.bottom]).padding(0.22);

  const svg = d3.select(barsEl).append('svg').attr('viewBox', `0 0 ${W} ${H}`).style('width', '100%').style('height', '100%');
  svg.append('g').attr('transform', `translate(0,${H - m.bottom})`).call(d3.axisBottom(x).ticks(5).tickFormat((v) => `${v}%`)).selectAll('text').attr('font-size', 9.5);
  svg.append('g').attr('transform', `translate(${m.left},0)`).call(d3.axisLeft(y).tickSize(0)).selectAll('text').attr('font-size', 9.2);
  svg.selectAll('rect.b').data(rows).join('rect').attr('x', m.left).attr('y', (d) => y(d.label) ?? 0).attr('width', (d) => Math.max(2, x(d.resolved_share_pct ?? 0) - m.left)).attr('height', y.bandwidth()).attr('rx', 3).attr('fill', (d) => d.color);
  svg.selectAll('text.v').data(rows).join('text').attr('x', (d) => x(d.resolved_share_pct ?? 0) + 5).attr('y', (d) => (y(d.label) ?? 0) + y.bandwidth() / 2 + 3.5).attr('font-size', 9.2).attr('font-weight', 700).attr('fill', '#334155').text((d) => `${(d.resolved_share_pct ?? 0).toFixed(2)}% (${d.ie_count.toLocaleString()})`);
}

function drawMap(data: IrelandAtlasData, worldAtlas: unknown) {
  const el = document.getElementById('p-map')!;
  const W = 710;
  const H = 345;
  const topo = worldAtlas as unknown as Parameters<typeof topojson.feature>[0];
  const countriesObj = (worldAtlas as unknown as { objects: { countries: Parameters<typeof topojson.feature>[1] } }).objects.countries;
  const fc = topojson.feature(topo, countriesObj) as unknown as GeoJSON.FeatureCollection;

  const proj = d3.geoMercator().center([1.0, 53.0]).scale(760).translate([W / 2, H / 2]);
  const path = d3.geoPath(proj);
  const svg = d3.select(el).append('svg').attr('viewBox', `0 0 ${W} ${H}`).style('width', '100%').style('height', '100%');
  svg.append('rect').attr('width', W).attr('height', H).attr('fill', '#e8f1f8').attr('rx', 6);
  svg.append('g').selectAll('path').data(fc.features).join('path').attr('d', path as never).attr('fill', (f) => ((f.properties as { name?: string })?.name === 'Ireland' ? '#e6f4ee' : '#fdfcf9')).attr('stroke', (f) => ((f.properties as { name?: string })?.name === 'Ireland' ? '#0f766e' : '#cbd5e1')).attr('stroke-width', 0.6);

  svg
    .append('g')
    .selectAll('circle')
    .data(data.ancient.geocoded)
    .join('circle')
    .attr('cx', (d) => proj([d.lon ?? 0, d.lat ?? 0])?.[0] ?? -99)
    .attr('cy', (d) => proj([d.lon ?? 0, d.lat ?? 0])?.[1] ?? -99)
    .attr('r', (d) => (d.country === 'Ireland' ? 4.4 : 2.8))
    .attr('fill', (d) => d.color)
    .attr('fill-opacity', (d) => (d.country === 'Ireland' ? 0.94 : 0.72))
    .attr('stroke', (d) => (d.country === 'Ireland' ? '#0f172a' : '#fff'))
    .attr('stroke-width', (d) => (d.country === 'Ireland' ? 0.9 : 0.35));
}

function drawHeatmap(data: IrelandAtlasData) {
  const el = document.getElementById('p-heatmap')!;
  const countries = data.heatmap.countries;
  const clades = data.heatmap.clades;
  const cellMap = new Map(data.heatmap.cells.map((c) => [`${c.clade}__${c.country}`, c]));
  const rowMax = new Map<string, number>();
  for (const cl of clades) {
    rowMax.set(cl, d3.max(countries.map((ct) => cellMap.get(`${cl}__${ct}`)?.prevalence_pct ?? 0)) || 1);
  }
  const shortName: Record<string, string> = {
    Ireland: 'Ireland',
    Scotland: 'Scot.',
    Wales: 'Wales',
    England: 'Eng.',
    Norway: 'Nor.',
    Sweden: 'Swed.',
    Denmark: 'Den.',
    Netherlands: 'Neth.',
    Germany: 'Ger.',
    France: 'France',
    Spain: 'Spain',
    Italy: 'Italy',
  };
  const head = countries.map((c) => `<th class="${c === 'Ireland' ? 'ie' : ''}">${shortName[c] || c.slice(0, 6)}</th>`).join('');
  const rows = clades
    .map((cl) => {
      const mx = rowMax.get(cl) || 1;
      const tds = countries
        .map((ct) => {
          const v = cellMap.get(`${cl}__${ct}`)?.prevalence_pct ?? 0;
          const r = Math.min(1, v / mx);
          const bg = r > 0 ? `rgba(21,128,61,${(0.06 + r * 0.68).toFixed(3)})` : 'transparent';
          const fg = r > 0.56 ? '#fff' : '#0f172a';
          const cls = ct === 'Ireland' ? ' class="ie"' : '';
          return `<td${cls} style="background:${bg};color:${fg};font-weight:${r > 0.45 ? 700 : 500};">${v >= 1 ? v.toFixed(1) : v.toFixed(2)}%</td>`;
        })
        .join('');
      return `<tr><td>${cl}</td>${tds}</tr>`;
    })
    .join('');
  el.innerHTML = `<table class="hm-table"><thead><tr><th>Clade</th>${head}</tr></thead><tbody>${rows}</tbody></table>`;
}

function drawWaves(data: IrelandAtlasData) {
  const el = document.getElementById('p-waves')!;
  const W = 710;
  const H = 335;
  const m = { top: 28, right: 16, bottom: 30, left: 42 };
  const centuries = data.ltt.centuries;
  const keys = ['R-L21', 'Non-L21 R1b', 'Non-R1b'].filter((k) => data.ltt.series[k]);
  const rows: Record<string, number>[] = centuries.map((yr, i) => {
    const row: Record<string, number> = { year: yr };
    let sum = 0;
    for (const k of keys) {
      row[k] = Math.max(0, data.ltt.series[k].ci[i] ?? 0);
      sum += row[k];
    }
    for (const k of keys) row[k] = sum > 0 ? (row[k] / sum) * 100 : 0;
    return row;
  });
  const stacked = d3.stack<Record<string, number>>().keys(keys)(rows);
  const x = d3.scaleLinear().domain([d3.min(centuries) ?? -3000, d3.max(centuries) ?? 1500]).range([m.left, W - m.right]);
  const y = d3.scaleLinear().domain([0, 100]).range([H - m.bottom, m.top]);

  const svg = d3.select(el).append('svg').attr('viewBox', `0 0 ${W} ${H}`).style('width', '100%').style('height', '100%');
  const area = d3.area<d3.SeriesPoint<Record<string, number>>>().x((d) => x(d.data.year)).y0((d) => y(d[0])).y1((d) => y(d[1])).curve(d3.curveMonotoneX);
  svg.append('g').selectAll('path').data(stacked).join('path').attr('d', area).attr('fill', (d) => data.ltt.series[d.key].color).attr('fill-opacity', 0.86).attr('stroke', '#fff').attr('stroke-width', 0.6);

  let lastX = -999;
  let lastTier = 0;
  for (const h of PALEOCLIMATE_HORIZONS.filter((z) => !z.globalOnly && z.end >= -3000 && z.start <= 1500)) {
    const xx = x((h.start + h.end) / 2);
    const tier = xx - lastX < 76 ? (lastTier === 0 ? 1 : 0) : 0;
    lastX = xx;
    lastTier = tier;
    svg.append('line').attr('x1', xx).attr('x2', xx).attr('y1', m.top).attr('y2', H - m.bottom).attr('stroke', 'rgba(15,23,42,0.35)').attr('stroke-dasharray', '3,3');
    svg.append('text').attr('x', Math.min(W - m.right - 22, xx)).attr('y', tier === 0 ? m.top - 6 : m.top - 16).attr('text-anchor', 'middle').attr('font-size', 8.3).attr('font-weight', 700).attr('fill', '#334155').text(h.shortLabel);
  }
  svg.append('g').attr('transform', `translate(0,${H - m.bottom})`).call(d3.axisBottom(x).ticks(7).tickFormat((d) => (Number(d) < 0 ? `${Math.abs(Number(d))} BCE` : `${d} CE`))).selectAll('text').attr('font-size', 9.2);
  svg.append('g').attr('transform', `translate(${m.left},0)`).call(d3.axisLeft(y).ticks(4).tickFormat((d) => `${d}%`)).selectAll('text').attr('font-size', 9.2);
}

async function boot() {
  const [dataRes, topoRes] = await Promise.all([fetch('./data/ireland-ydna-atlas.json'), fetch(worldAtlasUrl)]);
  if (!dataRes.ok) throw new Error(`Failed to load atlas data: HTTP ${dataRes.status}`);
  if (!topoRes.ok) throw new Error(`Failed to load world map geometry: HTTP ${topoRes.status}`);
  const [data, worldAtlas] = (await Promise.all([dataRes.json(), topoRes.json()])) as [IrelandAtlasData, unknown];
  const m = data.meta;
  document.getElementById('p-ver')!.textContent = `v${m.discover_tree_version}`;
  document.getElementById('p-tot-sub')!.textContent = m.ie_total_testers.toLocaleString();
  document.getElementById('p-kpi-tot')!.textContent = m.ie_total_testers.toLocaleString();
  document.getElementById('p-kpi-nonl21')!.textContent = `${m.resolved_non_l21_pct.toFixed(1)}%`;
  document.getElementById('p-kpi-clades')!.textContent = m.clades_mapped.toLocaleString();
  document.getElementById('p-kpi-anc')!.textContent = m.ancient_total_mapped.toLocaleString();
  document.getElementById('p-kpi-anc-sub')!.textContent = `${m.ancient_ireland_count} Ireland + Atlantic`;
  document.getElementById('p-ftr-date')!.textContent = `Discover v${m.discover_tree_version} · ${m.generated_at_utc.slice(0, 10)}`;

  drawComposition(data);
  drawMap(data, worldAtlas);
  drawHeatmap(data);
  drawWaves(data);
  document.body.dataset.posterReady = 'true';
}
boot();
