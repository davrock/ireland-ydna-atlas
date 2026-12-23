import { hideTip, renderComposition } from './charts/composition';
import { renderHeatmap } from './charts/heatmap';
import { renderWaves } from './charts/waves';
import type { AncientSample, IrelandAtlasData, LookupClade } from './types';
import { enableHistory, readUrlState, syncUrlState, wireKeyboardShortcuts, wireShareButton } from './utils/atlasTools';
import { initThemeToggle } from './utils/editorialAtlas';
import { findNearestBurials, type UrlState } from './utils/lineage';
import { buildPaths, cladeNickname } from './utils/paths';
import { initCladeSearch, mountSuiteNav, setSuiteClade, type CladeSearch } from './utils/suite';

function fmtYear(y: number | null): string {
  if (y === null || y === undefined) return 'n.d.';
  return y < 0 ? `${Math.abs(y).toLocaleString()} BCE` : `${y.toLocaleString()} CE`;
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (ch) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch] || ch
  );
}

let DATA: IrelandAtlasData;
let activeTab = 'composition';
let compMode: 'all' | 'resolved' | 'enrichment' = 'all';
let heatmapMode: 'prevalence' | 'ratio' = 'prevalence';
let lttSmooth: 'ci' | 'light' | 'raw' = 'ci';
let selectedClade = 'R-FT60493';
let ancGroup = 'ALL';
let ancMaxYear = 1600;
let ancIrelandOnly = false;
let ancSearch = '';

const SHOWCASE_CLADES = [
  'R-L21', 'R-M222', 'R-L226', 'R-DF21', 'R-CTS4466',
  'R-U106', 'R-DF27', 'R-U152', 'R-FT60493', 'R-S1194',
  'I-M253', 'I-M223', 'I-P37', 'R-M420', 'J-M172', 'E-V13',
];

const TABS = ['composition', 'router', 'heatmap', 'ancient', 'waves'];
let selectedInUrl = false;
let search: CladeSearch | null = null;
let restReady = false;
let mapModule: typeof import('./charts/ancientMap') | null = null;
let paths = new Map<string, string[]>();

function switchTab(tab: string): void {
  activeTab = TABS.includes(tab) ? tab : 'composition';
  document.querySelectorAll<HTMLButtonElement>('[role="tab"]').forEach((btn) => {
    const on = btn.dataset.panel === `panel-${activeTab}`;
    btn.setAttribute('aria-selected', String(on));
    btn.tabIndex = on ? 0 : -1;
  });
  document.querySelectorAll<HTMLElement>('[role="tabpanel"]').forEach((panel) => {
    panel.hidden = panel.id !== `panel-${activeTab}`;
  });
  hideTip();
  renderActiveTab();
  syncUrlState(activeTab, activeTab === 'router' && selectedInUrl ? selectedClade : null);
}

function openCladeInRouter(clade: string): void {
  selectedClade = clade;
  selectedInUrl = true;
  setSuiteClade(clade, paths.get(clade) ?? []);
  switchTab('router');
  document.getElementById('panel-router')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function drawAncient(): void {
  if (!restReady || !mapModule) return;
  renderAncientTable(mapModule.renderAncientMap(DATA, ancMaxYear, ancGroup, ancIrelandOnly));
}

function renderActiveTab(): void {
  if (!DATA) return;
  if (activeTab === 'composition') {
    renderComposition(DATA, compMode, openCladeInRouter);
    renderCompositionTables();
  } else if (activeTab === 'router') {
    renderRouter();
  } else if (activeTab === 'heatmap') {
    renderHeatmap(DATA, heatmapMode, openCladeInRouter);
  } else if (activeTab === 'ancient') {
    drawAncient();
  } else if (activeTab === 'waves') {
    renderWaves(DATA, lttSmooth);
    renderWavesTables();
  }
}

function renderCompositionTables(): void {
  const l21Table = document.getElementById('l21-table');
  const nonTable = document.getElementById('non-l21-table');
  if (l21Table) {
    l21Table.innerHTML = `
      <thead><tr><th>Clade</th><th>IE Testers</th><th>% of IE</th><th>IE vs. Global</th><th>TMRCA</th></tr></thead>
      <tbody>
        ${DATA.composition.l21_breakdown
          .map(
            (r) => `<tr>
              <td><button type="button" class="clade-link-btn" data-clade="${escapeHtml(r.clade)}">${escapeHtml(r.clade)}</button><div class="muted" style="font-size:0.75rem;">${escapeHtml(r.label.replace(/^R-[A-Z0-9_]+\s*/, ''))}</div></td>
              <td>${r.ie_count.toLocaleString()}</td>
              <td>${r.ie_share_pct.toFixed(2)}%</td>
              <td>${r.ie_enrichment !== null ? `${r.ie_enrichment.toFixed(2)}x` : '—'}</td>
              <td>${fmtYear(r.tmrca_mean)}</td>
            </tr>`
          )
          .join('')}
      </tbody>`;
  }
  if (nonTable) {
    nonTable.innerHTML = `
      <thead><tr><th>Clade</th><th>IE Testers</th><th>% Resolved</th><th>IE vs. Global</th><th>TMRCA</th></tr></thead>
      <tbody>
        ${DATA.composition.non_l21_breakdown
          .map(
            (r) => `<tr>
              <td><button type="button" class="clade-link-btn" data-clade="${escapeHtml(r.clade)}">${escapeHtml(r.clade)}</button><div class="muted" style="font-size:0.75rem;">${escapeHtml(r.bucket)}</div></td>
              <td>${r.ie_count.toLocaleString()}</td>
              <td>${(r.resolved_share_pct ?? 0).toFixed(2)}%</td>
              <td>${r.ie_enrichment !== null ? `${r.ie_enrichment.toFixed(2)}x` : '—'}</td>
              <td>${fmtYear(r.tmrca_mean)}</td>
            </tr>`
          )
          .join('')}
      </tbody>`;
  }
  bindCladeButtons();
}

function renderRouter(): void {
  if (!restReady) return;
  const resultEl = document.getElementById('router-result');
  const pillsEl = document.getElementById('router-showcase-pills');
  const dirEl = document.getElementById('router-directory');
  const dirCountEl = document.getElementById('router-dir-count');

  if (pillsEl) {
    pillsEl.innerHTML = SHOWCASE_CLADES.filter((c) => DATA.lookup.some((x) => x.clade === c))
      .map(
        (c) => `<button type="button" class="ie-pill ${c === selectedClade ? 'active' : ''}" data-clade="${escapeHtml(c)}">${escapeHtml(c)}</button>`
      )
      .join('');
    pillsEl.querySelectorAll<HTMLButtonElement>('button[data-clade]').forEach((b) => {
      b.onclick = () => openCladeInRouter(b.dataset.clade || 'R-L21');
    });
  }

  const item: LookupClade | undefined = DATA.lookup.find((x) => x.clade.toLowerCase() === selectedClade.toLowerCase());
  if (resultEl && !item) {
    resultEl.innerHTML = `<p class="ie-warn-box"><strong>${escapeHtml(selectedClade)} is not in the Ireland index.</strong> It may have no testers with Irish ancestry, or be too new. Pick a branch above, or search at the top of the page.</p>`;
  }

  if (resultEl && item) {
    const chain = (paths.get(item.clade) ?? [item.clade]).slice(-11);
    const nearest = findNearestBurials(paths.get(item.clade) ?? [item.clade], DATA.ancient.geocoded, (k) => paths.get(k), 5);
    const hasLongGap = (item.bottleneck_yrs ?? 0) >= 600;
    const countryRows = item.countries
      .filter((c) => c.count > 0 || ['Ireland', 'England', 'Scotland', 'France', 'Germany'].includes(c.country))
      .slice(0, 10);
    const maxPrev = Math.max(...countryRows.map((c) => c.prevalence_pct ?? 0), 0.001);

    resultEl.innerHTML = `
      <div class="ie-router-card">
        <div class="ie-router-head">
          <div>
            <span class="ie-badge" style="background:${item.color};">${escapeHtml(item.group)}</span>
            <h3 style="margin:0.35rem 0 0.1rem;font-size:1.3rem;">${escapeHtml(item.label)}</h3>
            <p class="muted" style="margin:0;font-size:0.86rem;">
              <strong>${item.ie_count.toLocaleString()}</strong> Ireland-EKA (${item.ie_pct.toFixed(3)}% of IE) &middot;
              <strong>${item.global_testers.toLocaleString()}</strong> global testers &middot;
              Formed: <strong>${fmtYear(item.formed_mean)}</strong> &middot;
              TMRCA: <strong>${fmtYear(item.tmrca_mean)}</strong>${item.tmrca_oldest !== null && item.tmrca_youngest !== null ? ` (CI ${fmtYear(item.tmrca_oldest)} – ${fmtYear(item.tmrca_youngest)})` : ''}
            </p>
          </div>
          <a class="btn-secondary" href="${escapeHtml(item.discover_url)}" target="_blank" rel="noopener">Open in Discover &nearr;</a>
        </div>

        <div class="ie-chain">
          ${chain.map((step, i) => `${i > 0 ? '<span>&rsaquo;</span>' : ''}<span class="step ${step === item.clade ? 'current' : ''}">${escapeHtml(step)}</span>`).join('')}
        </div>

        ${
          hasLongGap
            ? `<div class="ie-warn-box"><strong>Bottleneck Caution (${item.bottleneck_yrs!.toLocaleString()} years between Formed and TMRCA):</strong> A Bronze Age or Iron Age parent-clade migration date (e.g. in Globetrekker) does <em>not</em> tell you when this branch arrived in Ireland. Only the downstream TMRCA (${fmtYear(item.tmrca_mean)}) and close modern matches narrow the medieval/historical window.</div>`
            : ''
        }

        ${
          nearest
            ? `<div style="margin-bottom:0.9rem;"><h4 style="margin:0;">Closest Ancient Burials in Ireland and the North Atlantic</h4><p class="muted" style="margin:0.2rem 0 0;font-size:0.86rem;">${nearest.total.toLocaleString()} share <code>${escapeHtml(nearest.shared)}</code>${nearest.total > nearest.samples.length ? `. The oldest ${nearest.samples.length}:` : ':'}</p><ul class="ie-burials">${nearest.samples.map((s) => `<li><strong>${escapeHtml(s.name)}</strong>, ${fmtYear(s.year_mean)}, ${escapeHtml(s.site)}, ${escapeHtml(s.country)}</li>`).join('')}</ul></div>`
            : ''
        }

        <div class="ie-two-col" style="margin-top:0.5rem;">
          <div>
            <h4 style="margin:0 0 0.45rem;">Recommended FTDNA Projects</h4>
            <div style="display:flex;flex-direction:column;gap:0.5rem;">
              ${item.projects
                .map(
                  (p) => `<a class="ie-proj-card" href="${escapeHtml(p.url)}" target="_blank" rel="noopener">
                    <div class="pname">${escapeHtml(p.name)} &nearr;</div>
                    <div class="pscope">${escapeHtml(p.scope)} &middot; matched via ${escapeHtml(p.matched_on)}</div>
                    ${p.summary ? `<div class="pdesc">${escapeHtml(p.summary)}</div>` : ''}
                  </a>`
                )
                .join('')}
            </div>
          </div>
          <div>
            <h4 style="margin:0 0 0.45rem;">Ireland vs. Neighboring Countries (Normalized Prevalence)</h4>
            <div class="table-scroll" tabindex="0" role="region" aria-label="Country prevalence">
              <table class="data-table">
                <thead><tr><th>Country</th><th>Count</th><th>% of Country</th><th>Bar</th></tr></thead>
                <tbody>
                  ${countryRows
                    .map((c) => {
                      const pct = c.prevalence_pct ?? 0;
                      const w = Math.max(0, Math.min(100, (100 * pct) / maxPrev));
                      return `<tr>
                        <td><strong>${escapeHtml(c.country)}</strong></td>
                        <td>${c.count.toLocaleString()}</td>
                        <td>${pct >= 1 ? pct.toFixed(2) : pct.toFixed(3)}%</td>
                        <td style="width:110px;"><div class="ie-bar-track"><div style="width:${w.toFixed(1)}%;height:100%;background:${c.country === 'Ireland' ? '#047857' : '#2563eb'};"></div></div></td>
                      </tr>`;
                    })
                    .join('')}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  if (dirCountEl) dirCountEl.textContent = String(DATA.router_projects.length);
  if (dirEl && !dirEl.innerHTML) {
    dirEl.innerHTML = DATA.router_projects
      .map(
        (p) => `<a class="ie-proj-card" href="${escapeHtml(p.url)}" target="_blank" rel="noopener">
          <div class="pname">${escapeHtml(p.name)} &nearr;</div>
          <div class="pscope">${escapeHtml(p.scope)} &middot; ${p.clades.slice(0, 4).join(', ')}</div>
          <div class="pdesc">${escapeHtml(p.summary)}</div>
        </a>`
      )
      .join('');
  }
}

function renderAncientTable(shown: AncientSample[]): void {
  const table = document.getElementById('anc-table');
  if (!table) return;
  const q = ancSearch.trim().toLowerCase();
  const rows = shown
    .filter((s) => !q || `${s.name} ${s.code} ${s.site} ${s.country} ${s.culture} ${s.haplogroup}`.toLowerCase().includes(q))
    .slice(0, 120);
  table.innerHTML = `
    <thead><tr><th>Sample</th><th>Country &amp; Site</th><th>Date</th><th>Culture / Period</th><th>Y-DNA</th><th>Source</th></tr></thead>
    <tbody>
      ${rows
        .map(
          (s) => `<tr>
            <td><strong>${escapeHtml(s.name)}</strong><div class="muted" style="font-size:0.74rem;">${escapeHtml(s.code)}</div></td>
            <td>${escapeHtml(s.country)} &middot; ${escapeHtml(s.site)}</td>
            <td>${fmtYear(s.year_mean)}</td>
            <td>${escapeHtml(s.culture || s.time_period || '—')}</td>
            <td><a href="${escapeHtml(s.discover_url)}" target="_blank" rel="noopener" style="font-family:var(--font-mono);font-weight:700;color:#047857;">${escapeHtml(s.haplogroup)}</a></td>
            <td style="font-size:0.76rem;">${escapeHtml(s.studies[0] || s.pub || '—')}</td>
          </tr>`
        )
        .join('')}
    </tbody>`;
}

function renderWavesTables(): void {
  const sb = document.getElementById('starburst-table');
  const bn = document.getElementById('bottleneck-table');
  if (sb) {
    sb.innerHTML = `
      <thead><tr><th>Clade</th><th>Branches</th><th>IE Testers</th><th>TMRCA</th></tr></thead>
      <tbody>
        ${DATA.ltt.starbursts
          .map(
            (r) => `<tr>
              <td><button type="button" class="clade-link-btn" data-clade="${escapeHtml(r.clade)}">${escapeHtml(r.clade)}</button><div class="muted" style="font-size:0.74rem;">${escapeHtml(r.group)}</div></td>
              <td><strong>${r.children_count}</strong></td>
              <td>${r.ie_count.toLocaleString()}</td>
              <td>${fmtYear(r.tmrca_mean)}</td>
            </tr>`
          )
          .join('')}
      </tbody>`;
  }
  if (bn) {
    bn.innerHTML = `
      <thead><tr><th>Clade</th><th>Gap (yrs)</th><th>Formed &rarr; TMRCA</th><th>IE Testers</th></tr></thead>
      <tbody>
        ${DATA.ltt.bottlenecks
          .map(
            (r) => `<tr>
              <td><button type="button" class="clade-link-btn" data-clade="${escapeHtml(r.clade)}">${escapeHtml(r.clade)}</button><div class="muted" style="font-size:0.74rem;">${escapeHtml(r.group)}</div></td>
              <td><strong>${r.bottleneck_yrs.toLocaleString()}</strong></td>
              <td>${fmtYear(r.formed_mean)} &rarr; ${fmtYear(r.tmrca_mean)}</td>
              <td>${r.ie_count.toLocaleString()}</td>
            </tr>`
          )
          .join('')}
      </tbody>`;
  }
  bindCladeButtons();
}

function bindCladeButtons(): void {
  document.querySelectorAll<HTMLButtonElement>('.clade-link-btn[data-clade]').forEach((b) => {
    b.onclick = () => openCladeInRouter(b.dataset.clade || 'R-L21');
  });
}

function initSearch(): CladeSearch {
  return initCladeSearch<LookupClade>({
    current: 'ireland',
    clades: DATA.lookup,
    testersOf: (c) => c.ie_count,
    scope: 'It indexes branches found among men who report an Irish paternal line.',
    examples: ['R-M222', 'R-L226', 'R-U106', 'I-M253'],
    surprise: SHOWCASE_CLADES,
    model: (c) => {
      const path = paths.get(c.clade) ?? [c.clade];
      return {
        clade: c.clade,
        region: cladeNickname(c.label),
        formed: c.formed_mean,
        tmrca: c.tmrca_mean,
        ci: c.tmrca_oldest !== null && c.tmrca_youngest !== null ? [c.tmrca_oldest, c.tmrca_youngest] : null,
        testers: c.ie_count,
        testersLabel: 'Men tested, Irish line',
        extraStat: { value: `${c.ie_pct >= 0.1 ? c.ie_pct.toFixed(1) : c.ie_pct.toFixed(3)}%`, label: 'Share of Irish testers' },
        path,
        nearest: findNearestBurials(path, DATA.ancient.geocoded, (k) => paths.get(k)),
        countries: {
          of: c.clade,
          rows: c.countries
            .filter((r) => r.count > 0)
            .map((r) => ({ country: r.country, pct: r.prevalence_pct ?? 0, count: r.count }))
            .sort((x, y) => y.pct - x.pct)
            .slice(0, 5),
        },
        projects: c.projects.slice(0, 4).map((p) => ({ name: p.name, url: p.url })),
        actions: [{ label: 'Full Irish profile', run: () => openCladeInRouter(c.clade) }],
      };
    },
  });
}

async function fetchJson<T>(url: string): Promise<T> {
  const resp = await fetch(url);
  if (!resp.ok) throw new Error(`Failed to load ${url}: ${resp.status}`);
  return (await resp.json()) as T;
}

async function init(): Promise<void> {
  initThemeToggle();
  mountSuiteNav('ireland');
  // The first chart needs only the core file; the 1,131-branch index, burials and map outlines follow in parallel.
  const restPromise = fetchJson<Pick<IrelandAtlasData, 'lookup' | 'ancient'>>('./data/ireland-ydna-atlas.rest.json');
  const mapPromise = import('./charts/ancientMap');
  restPromise.catch(() => {});
  mapPromise.catch(() => {});
  const core = await fetchJson<Omit<IrelandAtlasData, 'lookup' | 'ancient'>>('./data/ireland-ydna-atlas.core.json');
  DATA = { ...core, lookup: [], ancient: { geocoded: [], pending_coords: [] } } as IrelandAtlasData;

  // Populate header & KPIs
  const m = DATA.meta;
  const set = (id: string, val: string) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  };
  set('hdr-ie-testers', m.ie_total_testers.toLocaleString());
  set('hdr-tree-ver', `v${m.discover_tree_version}`);
  set('kpi-ie-total', m.ie_total_testers.toLocaleString());
  set('kpi-non-l21', `${m.resolved_non_l21_pct.toFixed(1)}%`);
  set('kpi-non-l21-sub', `${m.resolved_non_l21_ie.toLocaleString()} of ${m.resolved_total_ie.toLocaleString()} resolved`);
  set('kpi-clades', m.clades_mapped.toLocaleString());
  set('kpi-ancient', m.ancient_total_mapped.toLocaleString());
  set('kpi-ancient-sub', `${m.ancient_ireland_count} in Ireland + Atlantic`);
  set('anc-summary', `${m.ancient_total_mapped} geocoded (${m.ancient_ireland_count} Ireland)`);

  // Tabs
  const tabButtons = [...document.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
  tabButtons.forEach((btn, i) => {
    btn.addEventListener('click', () => switchTab(TABS[i]));
    btn.addEventListener('keydown', (e) => {
      const next = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: TABS.length - 1 }[e.key];
      if (next === undefined) return;
      e.preventDefault();
      const j = (next + TABS.length) % TABS.length;
      tabButtons[j].focus();
      switchTab(TABS[j]);
    });
  });

  // Composition mode toggle
  document.querySelectorAll<HTMLButtonElement>('#comp-mode-toggle .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      compMode = (btn.dataset.mode as typeof compMode) || 'all';
      document.querySelectorAll('#comp-mode-toggle .seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
      renderComposition(DATA, compMode, openCladeInRouter);
    });
  });

  // Heatmap mode toggle
  document.querySelectorAll<HTMLButtonElement>('#heatmap-mode-toggle .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      heatmapMode = (btn.dataset.mode as typeof heatmapMode) || 'prevalence';
      document.querySelectorAll('#heatmap-mode-toggle .seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
      renderHeatmap(DATA, heatmapMode, openCladeInRouter);
    });
  });

  // LTT smooth toggle
  document.querySelectorAll<HTMLButtonElement>('#ltt-smooth-toggle .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      lttSmooth = (btn.dataset.smooth as typeof lttSmooth) || 'ci';
      document.querySelectorAll('#ltt-smooth-toggle .seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
      renderWaves(DATA, lttSmooth);
    });
  });

  // Ancient DNA controls
  const ancPills = document.getElementById('anc-filter-pills');
  if (ancPills) {
    const groups = ['ALL', 'R-L21', 'Non-L21 R1b', 'Non-R1b'];
    ancPills.innerHTML = groups.map((g) => `<button type="button" class="ie-pill ${g === ancGroup ? 'active' : ''}" data-grp="${g}">${g}</button>`).join('');
    ancPills.querySelectorAll<HTMLButtonElement>('button').forEach((btn) => {
      btn.onclick = () => {
        ancGroup = btn.dataset.grp || 'ALL';
        ancPills.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b === btn));
        drawAncient();
      };
    });
  }
  const slider = document.getElementById('anc-year-slider') as HTMLInputElement | null;
  const yrLbl = document.getElementById('anc-year-label');
  slider?.addEventListener('input', () => {
    ancMaxYear = Number(slider.value);
    if (yrLbl) yrLbl.textContent = fmtYear(ancMaxYear);
    drawAncient();
  });
  document.getElementById('anc-ie-only')?.addEventListener('change', (e) => {
    ancIrelandOnly = (e.target as HTMLInputElement).checked;
    drawAncient();
  });
  document.getElementById('anc-search-input')?.addEventListener('input', (e) => {
    ancSearch = (e.target as HTMLInputElement).value;
    drawAncient();
  });

  // Header controls
  document.getElementById('glossary-toggle-btn')?.addEventListener('click', () => {
    const p = document.getElementById('glossary-panel');
    if (p) p.hidden = !p.hidden;
  });
  document.getElementById('glossary-close-btn')?.addEventListener('click', () => {
    const p = document.getElementById('glossary-panel');
    if (p) p.hidden = true;
  });
  wireShareButton('share-view-btn');
  wireKeyboardShortcuts();

  const applyUrl = (st: UrlState) => {
    if (st.clade && !(st.tab && TABS.includes(st.tab))) {
      // A link to a clade with no tab opens its card.
      search?.open(st.clade, st.via);
      syncUrlState(null, st.clade);
      return;
    }
    search?.close();
    if (st.clade) {
      selectedClade = st.clade;
      selectedInUrl = true;
    }
    switchTab(st.tab || 'composition');
  };
  const initialUrl = readUrlState();
  // Draw the overview straight away, but keep the visitor's link intact until the index has loaded.
  renderActiveTab();

  let timer: number | null = null;
  let lastWidth = window.innerWidth;
  window.addEventListener('resize', () => {
    if (window.innerWidth === lastWidth) return;
    lastWidth = window.innerWidth;
    if (timer) window.clearTimeout(timer);
    timer = window.setTimeout(renderActiveTab, 180);
  });

  const [rest, mod] = await Promise.all([restPromise, mapPromise]);
  DATA.lookup = rest.lookup;
  DATA.ancient = rest.ancient;
  mapModule = mod;
  paths = buildPaths(DATA.lookup);
  restReady = true;
  search = initSearch();
  const typed = document.getElementById('atlas-lookup-input') as HTMLInputElement;
  if (initialUrl.tab || initialUrl.clade) applyUrl(initialUrl);
  else {
    renderActiveTab();
    if (typed.value) typed.dispatchEvent(new Event('input'));
  }
  enableHistory(applyUrl);
  document.body.dataset.atlasReady = 'true';
}

init().catch((err) => {
  console.error('Ireland Y-DNA Atlas failed to load:', err);
  const main = document.querySelector('main');
  if (!main) return;
  const card = document.createElement('div');
  card.className = 'card';
  const heading = document.createElement('h2');
  heading.textContent = 'Unable to load the Ireland Y-DNA Atlas';
  const message = document.createElement('p');
  message.textContent = 'Please reload the page to try again.';
  card.append(heading, message);
  main.prepend(card);
});
