import * as d3 from 'd3';
import * as topojson from 'topojson-client';
import worldAtlas from 'world-atlas/countries-50m.json';
import type { AncientSample, IrelandAtlasData } from '../types';
import { hideTip, showTip } from './composition';

function fmtYear(y: number | null): string {
  if (y === null || y === undefined) return 'n.d.';
  return y < 0 ? `${Math.abs(y)} BCE` : `${y} CE`;
}

export function renderAncientMap(
  data: IrelandAtlasData,
  maxYear: number,
  groupFilter: string,
  irelandOnly: boolean
): AncientSample[] {
  const container = document.getElementById('ancient-map-chart');
  if (!container) return [];
  container.innerHTML = '';

  const filtered = data.ancient.geocoded.filter((s) => {
    if (irelandOnly && s.country !== 'Ireland') return false;
    if (groupFilter !== 'ALL' && s.group !== groupFilter) return false;
    if (s.year_mean !== null && s.year_mean > maxYear) return false;
    return true;
  });

  const width = Math.max(280, container.clientWidth || 880);
  const height = width < 560 ? 400 : 470;
  const zoomOut = Math.min(1, width / 700);

  const proj = d3
    .geoMercator()
    .center(irelandOnly ? [-8.0, 53.35] : [-1.5, 51.8])
    .scale((irelandOnly ? 3900 : 1020) * (irelandOnly ? Math.min(1, width / 480) : zoomOut))
    .translate([width / 2, height / 2]);

  const path = d3.geoPath().projection(proj);
  const svg = d3
    .select(container)
    .append('svg')
    .attr('viewBox', `0 0 ${width} ${height}`)
    .style('width', '100%')
    .style('height', 'auto')
    .attr('role', 'img')
    .attr('aria-label', 'Map of ancient burials around Ireland and the North Atlantic')
    .style('background', '#dbeafe')
    .style('border-radius', '8px');

  const topo = worldAtlas as unknown as Parameters<typeof topojson.feature>[0];
  const countriesObj = (worldAtlas as unknown as { objects: { countries: Parameters<typeof topojson.feature>[1] } }).objects.countries;
  const fc = topojson.feature(topo, countriesObj) as unknown as GeoJSON.FeatureCollection;

  svg
    .append('g')
    .selectAll('path')
    .data(fc.features)
    .join('path')
    .attr('d', path as never)
    .attr('fill', (f) => {
      const nm = String((f.properties as { name?: string })?.name || '');
      return nm === 'Ireland' ? '#ecfdf5' : '#f8fafc';
    })
    .attr('stroke', '#94a3b8')
    .attr('stroke-width', 0.7);

  svg
    .append('g')
    .selectAll('circle')
    .data(filtered)
    .join('circle')
    .attr('cx', (d) => proj([d.lon ?? 0, d.lat ?? 0])?.[0] ?? -99)
    .attr('cy', (d) => proj([d.lon ?? 0, d.lat ?? 0])?.[1] ?? -99)
    .attr('r', (d) => (d.country === 'Ireland' ? 5.8 : 3.9))
    .attr('fill', (d) => d.color)
    .attr('fill-opacity', (d) => (d.country === 'Ireland' ? 0.92 : 0.72))
    .attr('stroke', (d) => (d.country === 'Ireland' ? '#0f172a' : '#fff'))
    .attr('stroke-width', (d) => (d.country === 'Ireland' ? 1.1 : 0.6))
    .style('cursor', 'pointer')
    .on('mousemove', (evt, d) => {
      showTip(
        evt,
        `<strong>${d.name}</strong> (${d.code})<br/>${d.site}, ${d.country}<br/>Date: <b>${fmtYear(d.year_mean)}</b> &middot; ${d.culture || d.time_period}<br/>Y-DNA: <b>${d.haplogroup}</b> (${d.group})${d.mtdna ? ` &middot; mtDNA: ${d.mtdna}` : ''}${d.studies.length ? `<br/><em>${d.studies[0]}</em>` : ''}`
      );
    })
    .on('mouseleave', hideTip);

  svg
    .append('text')
    .attr('x', 14)
    .attr('y', 24)
    .style('font-size', '12px')
    .style('font-weight', '700')
    .style('fill', '#0f172a')
    .text(`${width < 560 ? '' : 'Showing '}${filtered.length.toLocaleString()} burials (${filtered.filter((x) => x.country === 'Ireland').length} in Ireland) up to ${fmtYear(maxYear)}`);

  return filtered;
}
