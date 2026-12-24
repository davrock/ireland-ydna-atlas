import * as d3 from 'd3';
import * as topojson from 'topojson-client';
import worldAtlasUrl from 'world-atlas/countries-50m.json?url';

let cachedWorldAtlas: Promise<unknown> | null = null;
function loadWorldAtlas(): Promise<unknown> {
  if (!cachedWorldAtlas) {
    cachedWorldAtlas = fetch(worldAtlasUrl)
      .then((res) => {
        if (!res.ok) throw new Error(`Failed to load map geometry: HTTP ${res.status}`);
        return res.json();
      })
      .catch((err) => {
        cachedWorldAtlas = null;
        throw err;
      });
  }
  return cachedWorldAtlas;
}
import type { AncientSample, IrelandAtlasData } from '../types';
import { copyText } from '../utils/atlasTools';
import {
  getAncientCitation,
  ISO_NUM_TO_COUNTRY,
  normalizeCountryKey,
  yfullUrl,
} from '../utils/editorialAtlas';
import { buildPaths } from '../utils/paths';
import { escapeHtml, hideTip, showTip, type TipFn } from './composition';

function fmtYear(y: number | null): string {
  if (y === null || y === undefined) return 'n.d.';
  if (y < 0) return `${Math.abs(Math.round(y)).toLocaleString()} BCE`;
  return `${Math.round(y).toLocaleString()} CE`;
}

type MapView = 'north-atlantic' | 'britain-ireland' | 'ireland';

const VIEW_LABELS: Record<MapView, string> = {
  'north-atlantic': 'North Atlantic',
  'britain-ireland': 'Britain & Ireland',
  ireland: 'Ireland',
};

const GROUPS = [
  { key: 'R-L21', label: 'R-L21' },
  { key: 'Non-L21 R1b', label: 'Non-L21 R1b' },
  { key: 'Non-R1b', label: 'Non-R1b' },
  { key: 'Basal/Other R1b', label: 'Basal R1b' },
];

const VIEW_CENTERS: Record<MapView, { center: [number, number]; scale: number }> = {
  'north-atlantic': { center: [2.5, 53.2], scale: 820 },
  'britain-ireland': { center: [-4.5, 54.4], scale: 2100 },
  ireland: { center: [-8.0, 53.45], scale: 4100 },
};

const CULTURE_BUCKETS = [
  { id: 'meso', label: 'Mesolithic Hunters', era: '8000–4000 BCE', test: (c: string) => /mesolithic|hunter|kunda|narva/i.test(c) },
  { id: 'neo', label: 'Neolithic Passage Tombs', era: '4000–2500 BCE', test: (c: string) => /neolithic|passage|megalith|cardial|lbk|trb|funnel/i.test(c) },
  { id: 'beaker', label: 'Bell Beaker & Chalcolithic', era: '2600–1900 BCE', test: (c: string) => /beaker|chalcolithic|corded|battle axe/i.test(c) },
  { id: 'ba', label: 'Bronze Age', era: '2200–800 BCE', test: (c: string) => /bronze age|ba\b|lba|mba|eba/i.test(c) },
  { id: 'ia', label: 'Iron Age & Celtic', era: '800 BCE–400 CE', test: (c: string) => /iron age|celtic|la t[eè]ne|hallstatt|roman|arras/i.test(c) },
  { id: 'emed', label: 'Early Medieval / Gaelic', era: '400–850 CE', test: (c: string) => /early medieval|gaelic|anglo-saxon|pict|meroving/i.test(c) },
  { id: 'viking', label: 'Viking & Norse Age', era: '750–1100 CE', test: (c: string) => /viking|norse/i.test(c) },
  { id: 'med', label: 'High & Late Medieval', era: '1050–1600 CE', test: (c: string) => /medieval|norman|late med|high med|post-med/i.test(c) },
];

export interface AncientMapController {
  redraw: () => void;
  focusSample: (code: string) => void;
}

export async function initAncientMapModule(
  data: IrelandAtlasData,
  tipShow: TipFn = showTip,
  tipHide: () => void = hideTip,
  onSelectSample?: (code: string | null) => void,
): Promise<AncientMapController> {
  const worldAtlas = await loadWorldAtlas();
  const container = document.getElementById('ancient-map-chart');
  const detailEl = document.getElementById('anc-detail');
  const tableEl = document.getElementById('anc-table');
  const pendEl = document.getElementById('anc-pend-table');
  const geoCountEl = document.getElementById('anc-geo-count');
  const pendCountEl = document.getElementById('anc-pend-count');
  const tableNoteEl = document.getElementById('anc-table-note');
  const branchPillsEl = document.getElementById('anc-branch-pills');
  const sliderEl = document.getElementById('anc-year-slider') as HTMLInputElement | null;
  const yearLbl = document.getElementById('anc-year-label');
  const countLbl = document.getElementById('anc-count-label');
  const playBtn = document.getElementById('anc-play-btn') as HTMLButtonElement | null;
  const ieChk = document.getElementById('anc-ie-only') as HTMLInputElement | null;
  const modernChk = document.getElementById('anc-show-modern') as HTMLInputElement | null;
  const searchEl = document.getElementById('anc-search-input') as HTMLInputElement | null;
  const pillsEl = document.getElementById('anc-filter-pills');
  const cultureGridEl = document.getElementById('anc-culture-grid');
  const mtdnaSelectEl = document.getElementById('anc-filter-mtdna') as HTMLSelectElement | null;
  const resetFilterBtn = document.getElementById('anc-filter-reset') as HTMLButtonElement | null;

  if (!container) {
    return { redraw: () => {}, focusSample: () => {} };
  }

  let maxYear = sliderEl ? Number(sliderEl.value) : 1600;
  let groupFilter = 'ALL';
  let branchFilter: string | null = null;
  let currentTransform = d3.zoomIdentity;
  let cultureFilter: string | null = null;
  let mtdnaFilter = 'all';
  let irelandOnly = Boolean(ieChk?.checked);
  let showModern = Boolean(modernChk?.checked);
  let searchQuery = '';
  let mapView: MapView = 'north-atlantic';
  let selectedCode: string | null = null;
  let playTimer: number | null = null;

  function matchesMtdna(mt: string | null | undefined, filter: string): boolean {
    if (filter === 'all') return true;
    const v = (mt || '').trim().toUpperCase();
    if (!v) return false;
    if (filter === 'VHV') return v.startsWith('HV') || v.startsWith('V');
    if (filter === 'IWX') return v.startsWith('I') || v.startsWith('W') || v.startsWith('X');
    return v.startsWith(filter);
  }

  function syncFilterResetBtn(): void {
    if (!resetFilterBtn) return;
    resetFilterBtn.hidden = mtdnaFilter === 'all';
  }

  // Compact golden-angle phyllotaxis jitter so co-located burials separate cleanly.
  const coordCounts = new Map<string, number>();
  const enriched = data.ancient.geocoded.map((s) => {
    const key = `${(s.lat ?? 0).toFixed(2)},${(s.lon ?? 0).toFixed(2)}`;
    const idx = coordCounts.get(key) || 0;
    coordCounts.set(key, idx + 1);
    const angle = idx * 2.399963229728653;
    const radius = idx === 0 ? 0 : Math.min(0.24, 0.045 * Math.sqrt(idx));
    return {
      ...s,
      plotLat: (s.lat ?? 0) + Math.sin(angle) * radius * 0.65,
      plotLon: (s.lon ?? 0) + Math.cos(angle) * radius,
    };
  });

  if (geoCountEl) geoCountEl.textContent = enriched.length.toLocaleString();

  const sampleCulture = new Map<string, string>();
  for (const s of enriched) {
    const txt = `${s.culture || ''} ${s.time_period || ''}`;
    for (const cb of CULTURE_BUCKETS) {
      if (cb.test(txt)) {
        sampleCulture.set(s.code, cb.id);
        break;
      }
    }
  }

  // Branch level: which highlighted Irish branches each burial's lineage passes through (a burial in R-M222 also
  // counts for R-DF49 and R-L21), so the branch buttons can say how many burials each branch holds.
  const branchOrder = [...data.composition.l21_breakdown, ...data.composition.non_l21_breakdown];
  const branchColor = new Map(branchOrder.map((b) => [b.clade, b.color]));
  const branchGroup = new Map(branchOrder.map((b) => [b.clade, b.bucket]));
  const lineage = buildPaths(data.lookup);
  const sampleBranches = new Map<string, Set<string>>();
  for (const s of enriched) {
    const path = lineage.get(s.mrca) ?? lineage.get(s.haplogroup) ?? [];
    sampleBranches.set(s.code, new Set(path.filter((c) => branchColor.has(c))));
  }
  const branchCount = new Map<string, number>();
  for (const set of sampleBranches.values()) for (const c of set) branchCount.set(c, (branchCount.get(c) ?? 0) + 1);
  const groupCount = new Map<string, number>();
  const groupColor = new Map<string, string>();
  for (const s of enriched) {
    groupCount.set(s.group, (groupCount.get(s.group) ?? 0) + 1);
    if (!groupColor.has(s.group)) groupColor.set(s.group, s.color);
  }

  // Build modern prevalence lookup by normalized country name for heatmap overlay.
  const modernByCountryGroup = new Map<string, number>();
  const groupPrimaryClade: Record<string, string> = {
    ALL: 'R-L21',
    'R-L21': 'R-L21',
    'Non-L21 R1b': 'R-U106',
    'Non-R1b': 'I-M253',
  };
  for (const cell of data.heatmap.cells) {
    const ck = normalizeCountryKey(cell.country);
    const prev = modernByCountryGroup.get(`${ck}|${cell.clade}`) ?? 0;
    modernByCountryGroup.set(`${ck}|${cell.clade}`, Math.max(prev, cell.prevalence_pct));
  }

  // Load TopoJSON once.
  const topo = worldAtlas as unknown as Parameters<typeof topojson.feature>[0];
  const countriesObj = (worldAtlas as unknown as { objects: { countries: Parameters<typeof topojson.feature>[1] } }).objects.countries;
  const fc = topojson.feature(topo, countriesObj) as unknown as GeoJSON.FeatureCollection;

  function renderDetail(sample: AncientSample | undefined, isPending = false): void {
    if (!detailEl) return;
    if (!sample) {
      const ieCount = enriched.filter((x) => x.country === 'Ireland').length;
      detailEl.innerHTML =
        `<h3>Burial Details &amp; Primary Source</h3>` +
        `<p class="small-note">Click any burial dot on the map or any row in the catalog to inspect radiocarbon dates, mtDNA, clade links, and peer-reviewed study DOIs. Currently holding <strong>${ieCount}</strong> Irish burials and <strong>${enriched.length - ieCount}</strong> neighboring North Atlantic burials.</p>`;
      return;
    }
    const cite = getAncientCitation({
      code: sample.code,
      name: sample.name,
      site: sample.site,
      culture: sample.culture,
      pub: sample.pub ?? undefined,
      doi: sample.doi ?? undefined,
    });
    const span =
      sample.year_upper !== null && sample.year_lower !== null
        ? ` (${fmtYear(sample.year_upper)} – ${fmtYear(sample.year_lower)})`
        : '';
    const pendBadge = isPending ? `<span class="badge-warn" style="margin-left:0.35rem;">Pending dig coords</span>` : '';
    detailEl.innerHTML = `
      <div class="card-head-row" style="margin-bottom:0.4rem;">
        <span><span class="ie-badge" style="background:${escapeHtml(sample.color)};">${escapeHtml(sample.group)}</span>${pendBadge}</span>
        <span class="muted" style="font-family:var(--font-mono);font-size:0.74rem;">${escapeHtml(sample.code)}</span>
      </div>
      <h3 style="margin:0 0 0.25rem;">${escapeHtml(sample.name)}</h3>
      <p class="small-note" style="margin:0 0 0.65rem;">
        <strong>${escapeHtml(sample.site)}</strong>, ${escapeHtml(sample.country)}
      </p>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:0.45rem 0.7rem;font-size:0.82rem;">
        <div><span class="muted" style="display:block;font-size:0.7rem;text-transform:uppercase;">Date</span><strong>${fmtYear(sample.year_mean)}</strong>${span}</div>
        <div><span class="muted" style="display:block;font-size:0.7rem;text-transform:uppercase;">Y-DNA</span><strong style="font-family:var(--font-mono);">${escapeHtml(sample.haplogroup)}</strong></div>
        <div><span class="muted" style="display:block;font-size:0.7rem;text-transform:uppercase;">Culture / Period</span>${escapeHtml(sample.culture || sample.time_period || '—')}</div>
        <div><span class="muted" style="display:block;font-size:0.7rem;text-transform:uppercase;">mtDNA</span>${escapeHtml(sample.mtdna || '—')}</div>
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:0.4rem;margin-top:0.75rem;">
        <a class="btn-secondary" style="padding:0.28rem 0.6rem;font-size:0.76rem;" href="${escapeHtml(sample.discover_url)}" target="_blank" rel="noopener">Discover &nearr;</a>
        <a class="btn-ghost" style="padding:0.28rem 0.6rem;font-size:0.76rem;" href="${escapeHtml(yfullUrl(sample.haplogroup))}" target="_blank" rel="noopener">YFull &nearr;</a>
        <button type="button" id="anc-copy-link-btn" class="btn-secondary anc-copy-link">Copy burial link</button>
      </div>
      <div class="ie-cite-block">
        <strong>Source:</strong> ${escapeHtml(cite.citation)}<br/>
        <strong>DOI:</strong> <a href="${escapeHtml(cite.doiUrl)}" target="_blank" rel="noopener">${escapeHtml(cite.doi)}</a>
        <span class="badge-neutral" style="margin-left:0.35rem;font-size:0.66rem;">${escapeHtml(cite.dataset)}</span>
      </div>
    `;
    document.getElementById('anc-copy-link-btn')?.addEventListener('click', () => {
      const url = `${window.location.origin}${window.location.pathname}?tab=ancient&sample=${encodeURIComponent(sample.code)}`;
      void copyText(url, `Burial link for ${sample.code} copied`);
    });
  }

  function renderCultureGrid(): void {
    if (!cultureGridEl) return;
    cultureGridEl.innerHTML = CULTURE_BUCKETS.map((cb) => {
      const n = enriched.filter((s) => sampleCulture.get(s.code) === cb.id).length;
      if (n === 0) return '';
      const active = cultureFilter === cb.id ? 'active' : '';
      return `<button type="button" class="culture-card ${active}" data-culture="${cb.id}">
        <div class="culture-title">${escapeHtml(cb.label)}</div>
        <div class="culture-meta">${escapeHtml(cb.era)} &middot; <strong>${n}</strong> burials</div>
      </button>`;
    }).join('');
    cultureGridEl.querySelectorAll<HTMLButtonElement>('[data-culture]').forEach((btn) => {
      btn.onclick = () => {
        const id = btn.dataset.culture || '';
        cultureFilter = cultureFilter === id ? null : id;
        renderCultureGrid();
        redraw();
      };
    });
  }

  function renderTables(filtered: typeof enriched): void {
    if (tableEl) {
      const q = searchQuery.trim().toLowerCase();
      const matches = filtered.filter((s) => !q || `${s.name} ${s.code} ${s.site} ${s.country} ${s.culture} ${s.haplogroup} ${s.doi || ''} ${s.pub || ''}`.toLowerCase().includes(q));
      const rows = matches.slice(0, 120);
      if (tableNoteEl) {
        tableNoteEl.textContent =
          matches.length > rows.length
            ? `Showing the first ${rows.length} of ${matches.length.toLocaleString()} matching burials. Type in the filter or narrow the map to see the rest.`
            : `${matches.length.toLocaleString()} matching ${matches.length === 1 ? 'burial' : 'burials'}.`;
      }
      tableEl.innerHTML = `
        <thead><tr><th>Sample</th><th>Site / Country</th><th>Date</th><th>Y-DNA</th><th>Source</th></tr></thead>
        <tbody>
          ${rows
            .map((s) => {
              const cite = s.pub ? s.pub.split(',')[0] : (s.studies[0] || 'AADR');
              const sel = s.code === selectedCode ? ' selected' : '';
              return `<tr class="ie-anc-row${sel}" data-code="${escapeHtml(s.code)}">
                <td><strong>${escapeHtml(s.name)}</strong><div class="muted" style="font-size:0.72rem;">${escapeHtml(s.code)}</div></td>
                <td>${escapeHtml(s.site)}<div class="muted" style="font-size:0.72rem;">${escapeHtml(s.country)}</div></td>
                <td style="white-space:nowrap;">${fmtYear(s.year_mean)}</td>
                <td><span style="font-family:var(--font-mono);font-weight:700;color:var(--accent);">${escapeHtml(s.haplogroup)}</span></td>
                <td style="font-size:0.75rem;">${escapeHtml(cite)}</td>
              </tr>`;
            })
            .join('')}
        </tbody>`;
      tableEl.querySelectorAll<HTMLTableRowElement>('tr[data-code]').forEach((tr) => {
        tr.onclick = () => selectAndFocus(tr.dataset.code || '', true);
      });
    }

    if (pendEl) {
      const pend = data.ancient.pending_coords.filter((p) => matchesMtdna(p.mtdna, mtdnaFilter));
      if (pendCountEl) pendCountEl.textContent = pend.length.toLocaleString();
      pendEl.innerHTML = `
        <thead><tr><th>Code</th><th>Date</th><th>Y-DNA</th><th>Country</th><th>Group</th></tr></thead>
        <tbody>
          ${pend.length === 0
            ? '<tr><td colspan="5" class="muted">No matching pending-coordinate burials.</td></tr>'
            : pend
                .map(
                  (p) => `<tr class="ie-anc-row${p.code === selectedCode ? ' selected' : ''}" data-code="${escapeHtml(p.code)}">
                    <td style="font-family:var(--font-mono);font-weight:600;">${escapeHtml(p.code)}</td>
                    <td>${fmtYear(p.year_mean)}</td>
                    <td><a href="${escapeHtml(p.discover_url)}" target="_blank" rel="noopener" style="font-family:var(--font-mono);font-weight:700;color:var(--accent);">${escapeHtml(p.haplogroup)}</a></td>
                    <td>${escapeHtml(p.country || '—')}</td>
                    <td>${escapeHtml(p.group)}</td>
                  </tr>`
                )
                .join('')}
        </tbody>`;
      pendEl.querySelectorAll<HTMLTableRowElement>('tr[data-code]').forEach((tr) => {
        tr.onclick = (ev) => {
          if ((ev.target as HTMLElement).tagName === 'A') return;
          selectAndFocus(tr.dataset.code || '', true);
        };
      });
    }
  }

  function redraw(): void {
    const filtered = enriched.filter((s) => {
      if (irelandOnly && s.country !== 'Ireland') return false;
      if (groupFilter !== 'ALL' && s.group !== groupFilter) return false;
      if (branchFilter && !sampleBranches.get(s.code)?.has(branchFilter)) return false;
      if (cultureFilter && sampleCulture.get(s.code) !== cultureFilter) return false;
      if (!matchesMtdna(s.mtdna, mtdnaFilter)) return false;
      if (s.year_mean !== null && s.year_mean > maxYear) return false;
      return true;
    });

    const ieShown = filtered.filter((x) => x.country === 'Ireland').length;
    if (countLbl) countLbl.textContent = `${filtered.length.toLocaleString()} shown (${ieShown} Ireland)`;

    container!.innerHTML = '';
    const width = Math.max(280, container!.clientWidth || 820);
    const height = width < 560 ? 380 : 470;
    const viewCfg = irelandOnly ? VIEW_CENTERS.ireland : VIEW_CENTERS[mapView];
    const scaleFactor = irelandOnly || mapView === 'ireland' ? Math.min(1, width / 560) : Math.min(1, width / 760);

    const proj = d3
      .geoMercator()
      .center(viewCfg.center)
      .scale(viewCfg.scale * scaleFactor)
      .translate([width / 2, height / 2]);

    const pathGen = d3.geoPath().projection(proj);
    const svg = d3
      .select(container)
      .append('svg')
      .attr('viewBox', `0 0 ${width} ${height}`)
      .style('width', '100%')
      .style('height', 'auto')
      .style('display', 'block')
      .attr('role', 'img')
      .attr('aria-label', 'Interactive ancient DNA map of Ireland and the North Atlantic');

    svg.append('rect').attr('class', 'ie-map-ocean').attr('width', width).attr('height', height);
    const g = svg.append('g');

    // Hotspot overlay shading
    const overlayClade =
      branchFilter && data.heatmap.clades.includes(branchFilter) ? branchFilter : groupPrimaryClade[groupFilter] || 'R-L21';
    let maxPrev = 1;
    if (showModern) {
      for (const [k, v] of modernByCountryGroup) {
        if (k.endsWith(`|${overlayClade}`) && v > maxPrev) maxPrev = v;
      }
    }

    g.selectAll('path.land')
      .data(fc.features)
      .join('path')
      .attr('class', (f) => {
        const nm = String((f.properties as { name?: string })?.name || '');
        return nm === 'Ireland' ? 'ie-map-land is-ireland' : 'ie-map-land';
      })
      .attr('d', pathGen as never)
      .style('fill', (f) => {
        if (!showModern) return null;
        const isoId = String(f.id ?? '').padStart(3, '0');
        const countryName = ISO_NUM_TO_COUNTRY[isoId] || String((f.properties as { name?: string })?.name || '');
        const norm = normalizeCountryKey(countryName);
        const val = modernByCountryGroup.get(`${norm}|${overlayClade}`);
        if (!val || val <= 0) return null;
        const t = Math.min(1, val / maxPrev);
        return `rgba(21, 128, 61, ${(0.08 + t * 0.45).toFixed(3)})`;
      });

    const dots = g
      .selectAll<SVGCircleElement, (typeof enriched)[number]>('circle.anc-dot')
      .data(filtered, (d) => d.code)
      .join('circle')
      .attr('class', 'anc-dot')
      .attr('cx', (d) => proj([d.plotLon, d.plotLat])?.[0] ?? -99)
      .attr('cy', (d) => proj([d.plotLon, d.plotLat])?.[1] ?? -99)
      .attr('r', (d) => (d.code === selectedCode ? 8.2 : d.country === 'Ireland' ? 5.8 : 3.9))
      .attr('fill', (d) => d.color)
      .attr('fill-opacity', (d) => (d.code === selectedCode ? 1 : d.country === 'Ireland' ? 0.92 : 0.72))
      .attr('stroke', (d) => (d.code === selectedCode ? 'var(--accent)' : d.country === 'Ireland' ? '#0f172a' : '#fff'))
      .attr('stroke-width', (d) => (d.code === selectedCode ? 2.4 : d.country === 'Ireland' ? 1.1 : 0.6))
      .style('cursor', 'pointer')
      .on('mousemove', (evt, d) => {
        tipShow(
          evt,
          `<strong>${escapeHtml(d.name)}</strong> (${escapeHtml(d.code)})<br/>` +
            `${escapeHtml(d.site)}, ${escapeHtml(d.country)}<br/>` +
            `Date: <b>${fmtYear(d.year_mean)}</b> &middot; ${escapeHtml(d.culture || d.time_period || '—')}<br/>` +
            `Y-DNA: <b>${escapeHtml(d.haplogroup)}</b> (${escapeHtml(d.group)})` +
            `${d.mtdna ? ` &middot; mtDNA: ${escapeHtml(d.mtdna)}` : ''}` +
            `<br/><em>Click to pin details &amp; DOI</em>`
        );
      })
      .on('mouseleave', tipHide)
      .on('click', (_evt, d) => {
        selectAndFocus(d.code, true);
      });

    const hint = document.createElement('div');
    hint.className = 'map-zoom-hint';
    const phone = window.innerWidth <= 720;
    const updateHint = (t: d3.ZoomTransform) => {
      const moved = Math.abs(t.k - 1) > 0.01 || Math.abs(t.x) > 1 || Math.abs(t.y) > 1;
      const view = moved ? 'Custom zoom' : VIEW_LABELS[irelandOnly ? 'ireland' : mapView];
      hint.textContent = `${phone ? 'Two fingers to zoom and move' : 'Scroll to zoom · Drag to pan'} · ${view} (${t.k.toFixed(1)}×)`;
    };

    // Zoom & pan controls. One finger scrolls the page on a phone; two fingers (or the buttons) move the map.
    const zoom = d3
      .zoom<SVGSVGElement, unknown>()
      .filter((ev) => (ev.type.startsWith('touch') ? ev.touches.length > 1 : (!ev.ctrlKey || ev.type === 'wheel') && !ev.button))
      .scaleExtent([0.8, 10])
      .on('zoom', (ev) => {
        currentTransform = ev.transform;
        g.attr('transform', ev.transform.toString());
        const k = ev.transform.k;
        dots.attr('r', (d) => ((d.code === selectedCode ? 8.2 : d.country === 'Ireland' ? 5.8 : 3.9) / Math.sqrt(k)));
        updateHint(ev.transform);
      });
    svg.call(zoom);

    const ctrlWrap = document.createElement('div');
    ctrlWrap.className = 'map-zoom-controls';
    const makeBtn = (label: string, title: string, onClick: () => void) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'map-zoom-btn';
      b.textContent = label;
      b.title = title;
      b.setAttribute('aria-label', title);
      b.addEventListener('click', onClick);
      return b;
    };
    ctrlWrap.append(
      makeBtn('+', 'Zoom in', () => svg.transition().duration(180).call(zoom.scaleBy, 1.5)),
      makeBtn('−', 'Zoom out', () => svg.transition().duration(180).call(zoom.scaleBy, 1 / 1.5)),
      makeBtn('⟲', 'Reset map zoom', () => svg.transition().duration(200).call(zoom.transform, d3.zoomIdentity)),
    );
    container!.appendChild(ctrlWrap);

    container!.appendChild(hint);
    // Filters redraw the map; keep the reader's zoom instead of jumping back to the whole region.
    svg.call(zoom.transform, currentTransform);
    updateHint(currentTransform);

    renderTables(filtered);
  }

  function selectAndFocus(code: string, pushUrl = false): void {
    const clean = code.trim().toLowerCase();
    const found = enriched.find((s) => s.code === code || s.code.toLowerCase() === clean);
    if (found) {
      selectedCode = found.code;
      if (irelandOnly && found.country !== 'Ireland') {
        irelandOnly = false;
        if (ieChk) ieChk.checked = false;
      }
      if (groupFilter !== 'ALL' && found.group !== groupFilter) {
        groupFilter = 'ALL';
        branchFilter = null;
        renderPills();
      }
      if (branchFilter && !sampleBranches.get(found.code)?.has(branchFilter)) {
        branchFilter = null;
        renderPills();
      }
      if (cultureFilter && sampleCulture.get(found.code) !== cultureFilter) {
        cultureFilter = null;
        renderCultureGrid();
      }
      if (!matchesMtdna(found.mtdna, mtdnaFilter)) {
        mtdnaFilter = 'all';
        if (mtdnaSelectEl) mtdnaSelectEl.value = 'all';
        syncFilterResetBtn();
      }
      if (found.year_mean !== null && found.year_mean > maxYear) {
        maxYear = 1600;
        if (sliderEl) sliderEl.value = '1600';
        if (yearLbl) yearLbl.textContent = fmtYear(maxYear);
      }
      renderDetail(found, false);
      redraw();
      if (pushUrl) onSelectSample?.(found.code);
      return;
    }
    const pend = data.ancient.pending_coords.find((p) => p.code === code || p.code.toLowerCase() === clean);
    if (pend) {
      selectedCode = pend.code;
      renderDetail(pend, true);
      redraw();
      if (pushUrl) onSelectSample?.(pend.code);
    }
  }

  function focusSample(code: string): void {
    selectAndFocus(code, false);
  }

  // Filter buttons, two levels: lineage group, then the highlighted branches inside it. Counts are mapped burials.
  function renderPills(): void {
    if (pillsEl) {
      const groups = [
        { key: 'ALL', label: 'All burials', color: '', n: enriched.length },
        ...GROUPS.filter((gr) => groupCount.has(gr.key)).map((gr) => ({ ...gr, color: groupColor.get(gr.key) ?? '#475569', n: groupCount.get(gr.key)! })),
      ];
      pillsEl.innerHTML = groups
        .map(
          (gr) =>
            `<button type="button" class="legend-btn ${gr.key === groupFilter ? 'active' : ''}" data-grp="${escapeHtml(gr.key)}" aria-pressed="${gr.key === groupFilter}">` +
            `${gr.color ? `<span class="legend-dot" style="background:${escapeHtml(gr.color)}"></span>` : ''}${escapeHtml(gr.label)} (${gr.n.toLocaleString()})</button>`
        )
        .join('');
      pillsEl.querySelectorAll<HTMLButtonElement>('button[data-grp]').forEach((btn) => {
        btn.onclick = () => {
          groupFilter = btn.dataset.grp || 'ALL';
          if (branchFilter && groupFilter !== 'ALL' && branchGroup.get(branchFilter) !== groupFilter) branchFilter = null;
          renderPills();
          redraw();
        };
      });
    }
    if (branchPillsEl) {
      const list = branchOrder
        .filter((b) => (branchCount.get(b.clade) ?? 0) > 0 && (groupFilter === 'ALL' || b.bucket === groupFilter))
        .sort((a, b) => (branchCount.get(b.clade) ?? 0) - (branchCount.get(a.clade) ?? 0));
      const shown = groupFilter === 'ALL' ? list.slice(0, 14) : list;
      if (branchFilter && !shown.some((b) => b.clade === branchFilter)) {
        const sel = list.find((b) => b.clade === branchFilter);
        if (sel) shown.push(sel);
      }
      branchPillsEl.hidden = shown.length === 0;
      branchPillsEl.innerHTML =
        `<span class="muted" style="font-size:0.75rem;">Branch:</span> ` +
        shown
          .map(
            (b) =>
              `<button type="button" class="legend-btn ${b.clade === branchFilter ? 'active' : ''}" data-branch="${escapeHtml(b.clade)}" aria-pressed="${b.clade === branchFilter}">` +
              `<span class="legend-dot" style="background:${escapeHtml(b.color)}"></span>${escapeHtml(b.clade)} (${(branchCount.get(b.clade) ?? 0).toLocaleString()})</button>`
          )
          .join('') +
        (groupFilter === 'ALL' && list.length > shown.length ? ` <span class="muted" style="font-size:0.75rem;">Pick a group for ${list.length - shown.length} more</span>` : '');
      branchPillsEl.querySelectorAll<HTMLButtonElement>('button[data-branch]').forEach((btn) => {
        btn.onclick = () => {
          const c = btn.dataset.branch || null;
          branchFilter = branchFilter === c ? null : c;
          renderPills();
          redraw();
        };
      });
    }
  }
  renderPills();

  // Wire region preset buttons
  document.querySelectorAll<HTMLButtonElement>('[data-map-view]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const v = btn.dataset.mapView as MapView;
      mapView = v;
      if (v === 'ireland') {
        irelandOnly = true;
        if (ieChk) ieChk.checked = true;
      } else {
        irelandOnly = false;
        if (ieChk) ieChk.checked = false;
      }
      document.querySelectorAll('[data-map-view]').forEach((b) => b.classList.toggle('active', b === btn));
      currentTransform = d3.zoomIdentity;
      redraw();
    });
  });

  // Wire slider & play button
  sliderEl?.addEventListener('input', () => {
    maxYear = Number(sliderEl.value);
    if (yearLbl) yearLbl.textContent = fmtYear(maxYear);
    redraw();
  });
  playBtn?.addEventListener('click', () => {
    if (playTimer !== null) {
      window.clearInterval(playTimer);
      playTimer = null;
      playBtn.textContent = '▶ Play Timeline';
      return;
    }
    if (maxYear >= 1500) maxYear = -4500;
    playBtn.textContent = '⏸ Pause';
    playTimer = window.setInterval(() => {
      maxYear = Math.min(1600, maxYear + 300);
      if (sliderEl) sliderEl.value = String(maxYear);
      if (yearLbl) yearLbl.textContent = fmtYear(maxYear);
      redraw();
      if (maxYear >= 1600 && playTimer !== null) {
        window.clearInterval(playTimer);
        playTimer = null;
        playBtn.textContent = '▶ Play Timeline';
      }
    }, 360);
  });

  ieChk?.addEventListener('change', () => {
    irelandOnly = Boolean(ieChk.checked);
    currentTransform = d3.zoomIdentity;
    document.querySelectorAll<HTMLButtonElement>('[data-map-view]').forEach((b) => {
      b.classList.toggle('active', b.dataset.mapView === (irelandOnly ? 'ireland' : mapView));
    });
    redraw();
  });
  modernChk?.addEventListener('change', () => {
    showModern = Boolean(modernChk.checked);
    redraw();
  });
  searchEl?.addEventListener('input', () => {
    searchQuery = searchEl.value;
    redraw();
  });
  mtdnaSelectEl?.addEventListener('change', () => {
    mtdnaFilter = mtdnaSelectEl.value;
    syncFilterResetBtn();
    redraw();
  });
  resetFilterBtn?.addEventListener('click', () => {
    mtdnaFilter = 'all';
    if (mtdnaSelectEl) mtdnaSelectEl.value = 'all';
    syncFilterResetBtn();
    redraw();
  });

  renderCultureGrid();
  renderDetail(undefined);
  redraw();

  return { redraw, focusSample };
}
