import { escapeHtml, renderComposition } from './charts/composition';
import { initFamilyTreeModule, type FamilyTreeController } from './charts/familyTree';
import { renderHeatmap } from './charts/heatmap';
import { initWavesModule, type WavesController } from './charts/waves';
import type { IrelandAtlasData, LookupClade } from './types';
import {
  enableHistory,
  mountCiteButton,
  readUrlState,
  syncUrlState,
  wireKeyboardShortcuts,
  wireShareButton,
} from './utils/atlasTools';
import { initThemeToggle, yfullUrl } from './utils/editorialAtlas';
import { findNearestBurials, type UrlState } from './utils/lineage';
import { initMrcaCalculator, type MrcaCompareController } from './utils/mrcaCompare';
import { downloadCsv, exportSvgWithCitation, mountResearchExportBar } from './utils/researchExport';
import { buildPaths, cladeNickname } from './utils/paths';
import { initCladeSearch, mountSuiteNav, setSuiteClade, type CladeSearch } from './utils/suite';

function fmtYear(y: number | null): string {
  if (y === null || y === undefined) return 'n.d.';
  return y < 0 ? `${Math.abs(y).toLocaleString()} BCE` : `${y.toLocaleString()} CE`;
}

function createTooltip() {
  const tip = document.getElementById('tooltip')!;
  function showTip(ev: MouseEvent, html: string) {
    tip.innerHTML = html;
    tip.hidden = false;
    const pad = 14;
    const rect = tip.getBoundingClientRect();
    let x = ev.clientX + pad;
    let y = ev.clientY + pad;
    if (x + rect.width > window.innerWidth - 10) x = ev.clientX - rect.width - pad;
    if (y + rect.height > window.innerHeight - 10) y = ev.clientY - rect.height - pad;
    tip.style.left = `${Math.max(8, x)}px`;
    tip.style.top = `${Math.max(8, y)}px`;
  }
  function showTipAtEl(el: HTMLElement, html: string) {
    tip.innerHTML = html;
    tip.hidden = false;
    const r = el.getBoundingClientRect();
    const tr = tip.getBoundingClientRect();
    tip.style.left = `${Math.min(Math.max(8, r.left), window.innerWidth - tr.width - 10)}px`;
    tip.style.top = `${r.bottom + 8 + tr.height < window.innerHeight ? r.bottom + 8 : Math.max(8, r.top - tr.height - 8)}px`;
  }
  function hideTip() {
    tip.hidden = true;
  }
  return { showTip, showTipAtEl, hideTip };
}

let DATA: IrelandAtlasData;
let activeTab = 'composition';
let compMode: 'all' | 'resolved' | 'enrichment' = 'all';
let heatmapMode: 'prevalence' | 'ratio' = 'prevalence';
let selectedClade = 'R-FT60493';

const SHOWCASE_CLADES = [
  'R-L21', 'R-M222', 'R-L226', 'R-DF21', 'R-CTS4466',
  'R-U106', 'R-DF27', 'R-U152', 'R-FT60493', 'R-S1194',
  'I-M253', 'I-M223', 'I-P37', 'R-M420', 'J-M172', 'E-V13',
];

const TABS = ['composition', 'router', 'tree', 'heatmap', 'ancient', 'waves', 'compare'];
/** The sibling atlases call their tree tab "phylo"; accept their links too. */
const TAB_ALIASES: Record<string, string> = { phylo: 'tree' };
let selectedInUrl = false;
let activeSample: string | null = null;
let search: CladeSearch | null = null;
let compareCtrl: MrcaCompareController | null = null;
let restReady = false;
let restLoadedPromise: Promise<void> = Promise.resolve();
let ancientMapPromise: Promise<import('./charts/ancientMap').AncientMapController | null> | null = null;
let mapCtrl: import('./charts/ancientMap').AncientMapController | null = null;
let wavesCtrl: WavesController | null = null;
let treeCtrl: FamilyTreeController | null = null;
let treeClade: string | null = null;
let paths = new Map<string, string[]>();
let tipApi: ReturnType<typeof createTooltip>;

function switchTab(tab: string): void {
  activeTab = TABS.includes(tab) ? tab : 'composition';
  if (activeTab !== 'ancient') activeSample = null;
  document.querySelectorAll<HTMLButtonElement>('[role="tab"]').forEach((btn) => {
    const on = btn.dataset.panel === `panel-${activeTab}`;
    btn.setAttribute('aria-selected', String(on));
    btn.tabIndex = on ? 0 : -1;
  });
  document.querySelectorAll<HTMLElement>('[role="tabpanel"]').forEach((panel) => {
    panel.hidden = panel.id !== `panel-${activeTab}`;
  });
  tipApi?.hideTip();
  renderActiveTab();
  if (activeTab === 'compare' && compareCtrl) {
    syncUrlState('compare', null, compareCtrl.getPair());
  } else if (activeTab === 'ancient' && activeSample) {
    syncUrlState('ancient', null, { sample: activeSample });
  } else {
    syncUrlState(activeTab, urlClade());
  }
}

function urlClade(): string | null {
  if (activeTab === 'router' && selectedInUrl) return selectedClade;
  if (activeTab === 'tree' && treeClade) return treeClade;
  return null;
}

function openCladeInRouter(clade: string): void {
  selectedClade = clade;
  selectedInUrl = true;
  setSuiteClade(clade, paths.get(clade) ?? []);
  switchTab('router');
  document.getElementById('panel-router')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function loadAncientMap(): Promise<import('./charts/ancientMap').AncientMapController | null> {
  if (mapCtrl) {
    mapCtrl.redraw();
    return Promise.resolve(mapCtrl);
  }
  if (!ancientMapPromise) {
    ancientMapPromise = (async () => {
      await restLoadedPromise;
      const [mod, insMod] = await Promise.all([import('./charts/ancientMap'), import('./utils/ancientInsights')]);
      const ctrl = await mod.initAncientMapModule(DATA, tipApi.showTip, tipApi.hideTip, (sampleCode) => {
        activeSample = sampleCode;
        if (activeTab === 'ancient') syncUrlState('ancient', null, { sample: activeSample });
      });
      mapCtrl = ctrl;
      const allSamples = [...DATA.ancient.geocoded, ...DATA.ancient.pending_coords].map((s) => ({
        code: s.code,
        name: s.name,
        haplogroup: s.haplogroup,
        groupKey: s.mrca || s.group,
        groupLabel: s.group,
        color: s.color,
        year_mean: s.year_mean,
        country: s.country,
        site: s.site,
        culture: s.culture,
        mtdna: s.mtdna,
        lat: s.lat,
        lon: s.lon,
        mrca: s.mrca,
      }));
      insMod.mountAncientInsights({
        atlasId: 'ireland-ydna',
        samples: allSamples,
        availableClades: new Set(DATA.lookup.map((c) => c.clade)),
        sliderId: 'anc-year-slider',
        onFocusSample: (code) => ctrl.focusSample(code),
        onComparePair: (a, b) => {
          switchTab('compare');
          compareCtrl?.setPair(a, b, true);
          document.getElementById('panel-compare')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        },
        onCompareSingle: (a) => {
          switchTab('compare');
          compareCtrl?.setPair(a, '', true);
          document.getElementById('panel-compare')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        },
      });
      document.body.dataset.ancientReady = 'true';
      return ctrl;
    })().catch((err) => {
      console.error(err);
      ancientMapPromise = null;
      const stage = document.getElementById('ancient-map-chart');
      if (stage) stage.textContent = 'The ancient burials could not be loaded. Please reload the page to try again.';
      return null;
    });
  }
  return ancientMapPromise;
}

function ensureAncientMap(): void {
  if (!restReady && !ancientMapPromise) {
    void loadAncientMap();
    return;
  }
  void loadAncientMap();
}

function ensureTree(): void {
  if (!restReady) return;
  if (!treeCtrl) {
    treeCtrl = initFamilyTreeModule(DATA, paths, {
      showTip: tipApi.showTip,
      hideTip: tipApi.hideTip,
      openProfile: openCladeInRouter,
      onCompare: (clade) => {
        switchTab('compare');
        compareCtrl?.setPair(clade, '', true);
        document.getElementById('panel-compare')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      },
      onSelect: (clade) => {
        treeClade = clade || null;
        if (treeClade) setSuiteClade(treeClade, paths.get(treeClade) ?? []);
        syncUrlState('tree', treeClade);
      },
    });
    if (treeClade) treeCtrl.zoomToClade(treeClade);
  } else {
    treeCtrl.redraw();
  }
}

function ensureWaves(): void {
  if (!wavesCtrl) {
    wavesCtrl = initWavesModule(DATA, tipApi.showTip, tipApi.hideTip);
  } else {
    wavesCtrl.redraw();
  }
}

function renderActiveTab(): void {
  if (!DATA) return;
  if (activeTab === 'composition') {
    renderComposition(DATA, compMode, openCladeInRouter, tipApi.showTip, tipApi.hideTip);
    renderCompositionTables();
  } else if (activeTab === 'router') {
    renderRouter();
  } else if (activeTab === 'tree') {
    ensureTree();
  } else if (activeTab === 'heatmap') {
    renderHeatmap(DATA, heatmapMode, openCladeInRouter, tipApi.showTip, tipApi.hideTip);
  } else if (activeTab === 'ancient') {
    ensureAncientMap();
  } else if (activeTab === 'waves') {
    ensureWaves();
    renderWavesTables();
  }
}

function hydrateOverview(): void {
  const total = DATA.meta.ie_total_testers;
  const barEl = document.getElementById('overview-root-bar');
  if (barEl) {
    barEl.innerHTML = DATA.composition.top_summary
      .map((s) => {
        const pct = (s.ie_count / Math.max(1, total)) * 100;
        const short = s.clade.replace('Non-L21-R1b', 'Non-L21 R1b').replace('Unrefined-R1b', 'Unrefined');
        const targetClade = s.clade === 'R-L21' ? 'R-L21' : s.clade === 'Non-L21-R1b' ? 'R-U106' : s.clade === 'Non-R1b' ? 'I-M253' : 'R-M269';
        return `<button type="button" class="root-seg" data-ov-clade="${escapeHtml(targetClade)}" style="width:${pct.toFixed(2)}%;background:${escapeHtml(s.color)};" title="${escapeHtml(s.label)}: ${s.ie_count.toLocaleString()} (${pct.toFixed(1)}%)"><span>${pct >= 11 ? escapeHtml(short) : ''}</span><span>${pct >= 9 ? `${pct.toFixed(0)}%` : ''}</span></button>`;
      })
      .join('');
    barEl.querySelectorAll<HTMLButtonElement>('[data-ov-clade]').forEach((b) => {
      b.addEventListener('click', () => openCladeInRouter(b.dataset.ovClade!));
    });
  }

  const gridEl = document.getElementById('overview-branches');
  if (gridEl) {
    const top10 = DATA.composition.non_l21_breakdown.slice(0, 10);
    gridEl.innerHTML = top10
      .map(
        (b) => `<button type="button" class="branch-mini-card" data-ov-clade="${escapeHtml(b.clade)}" style="border-top:3px solid ${escapeHtml(b.color)};text-align:left;">
          <div class="bm-name">${escapeHtml(b.clade)}</div>
          <div class="bm-val">${b.ie_count.toLocaleString()}</div>
          <div class="bm-sub">${(b.resolved_share_pct ?? b.ie_share_pct).toFixed(1)}% resolved · ${escapeHtml(b.bucket)}</div>
        </button>`
      )
      .join('');
    gridEl.querySelectorAll<HTMLButtonElement>('[data-ov-clade]').forEach((b) => {
      b.addEventListener('click', () => openCladeInRouter(b.dataset.ovClade!));
    });
  }
}

function hydrateKpiTips(): void {
  document.querySelectorAll<HTMLElement>('.kpi-card.has-tip').forEach((card) => {
    const text = card.dataset.tip;
    if (!text) return;
    card.addEventListener('mousemove', (ev) => tipApi.showTip(ev, text));
    card.addEventListener('mouseleave', tipApi.hideTip);
    card.addEventListener('focus', () => tipApi.showTipAtEl(card, text));
    card.addEventListener('blur', tipApi.hideTip);
  });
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
              <td>${r.ie_enrichment !== null ? `${r.ie_enrichment.toFixed(2)}×` : '—'}</td>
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
              <td>${r.ie_enrichment !== null ? `${r.ie_enrichment.toFixed(2)}×` : '—'}</td>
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
    const lookupSet = new Set(DATA.lookup.map((x) => x.clade));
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
            <span class="ie-badge" style="background:${escapeHtml(item.color)};">${escapeHtml(item.group)}</span>
            <h3 style="margin:0.35rem 0 0.1rem;font-size:1.3rem;">${escapeHtml(item.label)}</h3>
            <p class="muted" style="margin:0;font-size:0.86rem;">
              <strong>${item.ie_count.toLocaleString()}</strong> Ireland-EKA (${item.ie_pct.toFixed(3)}% of IE) &middot;
              <strong>${item.global_testers.toLocaleString()}</strong> global testers &middot;
              Formed: <strong>${fmtYear(item.formed_mean)}</strong> &middot;
              TMRCA: <strong>${fmtYear(item.tmrca_mean)}</strong>${item.tmrca_oldest !== null && item.tmrca_youngest !== null ? ` (CI ${fmtYear(item.tmrca_oldest)} – ${fmtYear(item.tmrca_youngest)})` : ''}
            </p>
          </div>
          <div style="display:flex;gap:0.45rem;flex-wrap:wrap;">
            <a class="btn-secondary" href="./clade/${encodeURIComponent(item.clade)}/">Clade page</a>
            <button type="button" class="btn-ghost" id="router-compare-btn">Compare MRCA</button>
            <a class="btn-ghost" href="${escapeHtml(item.discover_url)}" target="_blank" rel="noopener">Open in Discover &nearr;</a>
            <a class="btn-ghost" href="${escapeHtml(yfullUrl(item.clade))}" target="_blank" rel="noopener">YFull &nearr;</a>
          </div>
        </div>

        <div class="ie-chain">
          ${chain.map((step, i) => {
            const sep = i > 0 ? '<span>&rsaquo;</span>' : '';
            if (step === item.clade) return `${sep}<span class="step current">${escapeHtml(step)}</span>`;
            if (lookupSet.has(step)) return `${sep}<button type="button" class="step step-btn" data-router-clade="${escapeHtml(step)}">${escapeHtml(step)}</button>`;
            return `${sep}<span class="step">${escapeHtml(step)}</span>`;
          }).join('')}
        </div>

        ${
          hasLongGap
            ? `<div class="ie-warn-box"><strong>Bottleneck Caution (${item.bottleneck_yrs!.toLocaleString()} years between Formed and TMRCA):</strong> A Bronze Age or Iron Age parent-clade migration date (e.g. in Globetrekker) does <em>not</em> tell you when this branch arrived in Ireland. Only the downstream TMRCA (${fmtYear(item.tmrca_mean)}) and close modern matches narrow the medieval/historical window.</div>`
            : ''
        }

        ${
          nearest
            ? `<div style="margin-bottom:0.9rem;"><h4 style="margin:0;">Closest Ancient Burials in Ireland and the North Atlantic</h4><p class="muted" style="margin:0.2rem 0 0;font-size:0.86rem;">${nearest.total.toLocaleString()} share <code>${escapeHtml(nearest.shared)}</code>${nearest.total > nearest.samples.length ? `. The oldest ${nearest.samples.length}:` : ':'}</p><ul class="ie-burials">${nearest.samples.map((s) => `<li><button type="button" class="clade-link-btn" data-burial-code="${escapeHtml(s.code)}">${escapeHtml(s.name)}</button>, ${fmtYear(s.year_mean)}, ${escapeHtml(s.site)}, ${escapeHtml(s.country)}</li>`).join('')}</ul></div>`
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
                        <td style="width:110px;"><div class="ie-bar-track"><div style="width:${w.toFixed(1)}%;height:100%;background:${c.country === 'Ireland' ? 'var(--accent)' : '#2563eb'};"></div></div></td>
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
    resultEl.querySelector<HTMLButtonElement>('#router-compare-btn')?.addEventListener('click', () => {
      switchTab('compare');
      compareCtrl?.setPair(item.clade, '', true);
      document.getElementById('panel-compare')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    resultEl.querySelectorAll<HTMLButtonElement>('[data-router-clade]').forEach((b) => {
      b.addEventListener('click', () => openCladeInRouter(b.dataset.routerClade!));
    });
    resultEl.querySelectorAll<HTMLButtonElement>('[data-burial-code]').forEach((b) => {
      b.addEventListener('click', () => {
        const code = b.dataset.burialCode!;
        activeSample = code;
        switchTab('ancient');
        void loadAncientMap().then((m) => m?.focusSample(code));
        document.getElementById('panel-ancient')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    });
  }

  if (dirCountEl) dirCountEl.textContent = String(DATA.router_projects.length);
  if (dirEl && !dirEl.innerHTML) {
    dirEl.innerHTML = DATA.router_projects
      .map(
        (p) => `<a class="ie-proj-card" href="${escapeHtml(p.url)}" target="_blank" rel="noopener">
          <div class="pname">${escapeHtml(p.name)} &nearr;</div>
          <div class="pscope">${escapeHtml(p.scope)} &middot; ${escapeHtml(p.clades.slice(0, 4).join(', '))}</div>
          <div class="pdesc">${escapeHtml(p.summary)}</div>
        </a>`
      )
      .join('');
  }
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
  const countryList = DATA.heatmap.countries.map((country) => ({ country, topClade: 'R-L21' }));
  return initCladeSearch<LookupClade>({
    current: 'ireland',
    clades: DATA.lookup,
    testersOf: (c) => c.ie_count,
    scope: 'It indexes branches found among men who report an Irish paternal line.',
    examples: ['R-M222', 'R-L226', 'R-U106', 'I-M253'],
    surprise: SHOWCASE_CLADES,
    getBurials: () => [...DATA.ancient.geocoded, ...DATA.ancient.pending_coords],
    getCountries: () => countryList,
    onSelectBurial: (code) => {
      activeSample = code;
      switchTab('ancient');
      void loadAncientMap().then((ctrl) => ctrl?.focusSample(code));
      document.getElementById('panel-ancient')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    },
    onSelectCountry: () => {
      switchTab('heatmap');
      document.getElementById('panel-heatmap')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    },
    onCompare: (clade) => {
      switchTab('compare');
      compareCtrl?.setPair(clade, '', true);
      document.getElementById('panel-compare')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    },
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
  tipApi = createTooltip();
  initThemeToggle();
  mountSuiteNav('ireland');

  const restPromise = fetchJson<Pick<IrelandAtlasData, 'lookup' | 'ancient'>>('./data/ireland-ydna-atlas.rest.json');
  restPromise.catch(() => {});

  const core = await fetchJson<Omit<IrelandAtlasData, 'lookup' | 'ancient'>>('./data/ireland-ydna-atlas.core.json');
  DATA = { ...core, lookup: [], ancient: { geocoded: [], pending_coords: [] } } as IrelandAtlasData;

  restLoadedPromise = restPromise.then((rest) => {
    DATA.lookup = rest.lookup;
    DATA.ancient = rest.ancient;
    paths = buildPaths(DATA.lookup);
    restReady = true;
  });
  restLoadedPromise.catch(() => {});

  // Populate header, KPI strip & footer metadata
  const m = DATA.meta;
  const set = (id: string, val: string) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  };
  set('hdr-ie-testers', m.ie_total_testers.toLocaleString());
  set('hdr-tree-ver', `v${m.discover_tree_version}`);
  set('ov-total', m.ie_total_testers.toLocaleString());
  set('kpi-ie-total', m.ie_total_testers.toLocaleString());
  set('kpi-non-l21', `${m.resolved_non_l21_pct.toFixed(1)}%`);
  set('kpi-non-l21-sub', `${m.resolved_non_l21_ie.toLocaleString()} of ${m.resolved_total_ie.toLocaleString()} resolved`);
  set('kpi-clades', m.clades_mapped.toLocaleString());
  set('kpi-ancient', m.ancient_total_mapped.toLocaleString());
  set('kpi-ancient-sub', `${m.ancient_ireland_count} in Ireland + Atlantic`);
  set('anc-summary', `${m.ancient_total_mapped} geocoded (${m.ancient_ireland_count} Ireland)`);
  set('ftr-ver', `v${m.discover_tree_version}`);
  set('ftr-date', m.generated_at_utc.slice(0, 10));

  const topNon = DATA.composition.non_l21_breakdown[0];
  if (topNon) {
    set('kpi-top-non-l21', topNon.clade);
    set('kpi-top-non-l21-sub', `${topNon.ie_count.toLocaleString()} men (${(topNon.resolved_share_pct ?? topNon.ie_share_pct).toFixed(1)}% resolved)`);
  }

  hydrateKpiTips();
  hydrateOverview();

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
      renderComposition(DATA, compMode, openCladeInRouter, tipApi.showTip, tipApi.hideTip);
    });
  });

  // Heatmap mode toggle
  document.querySelectorAll<HTMLButtonElement>('#heatmap-mode-toggle .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      heatmapMode = (btn.dataset.mode as typeof heatmapMode) || 'prevalence';
      document.querySelectorAll('#heatmap-mode-toggle .seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
      renderHeatmap(DATA, heatmapMode, openCladeInRouter, tipApi.showTip, tipApi.hideTip);
    });
  });

  // Header controls & footer citation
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
  mountCiteButton(
    `Ireland Y-DNA Landscape & Subclade Router (FTDNA Discover v${m.discover_tree_version}, snapshot ${m.generated_at_utc.slice(0, 10)}). ` +
      `Y-DNA Atlas Suite. https://davrock.github.io/ireland-ydna-atlas/`
  );

  const ieSnap = m.generated_at_utc.slice(0, 10);
  const ieCap = `Ireland Y-DNA Atlas · FTDNA Discover v${m.discover_tree_version} (${ieSnap}) · https://davrock.github.io/ireland-ydna-atlas/ · Zero PII`;
  mountResearchExportBar(document.getElementById('comp-chart'), 'export-bar-comp', [
    { label: 'Download SVG', run: () => exportSvgWithCitation(document.querySelector('#comp-chart svg'), 'ireland-composition', 'svg', ieCap) },
    { label: 'Download PNG', run: () => exportSvgWithCitation(document.querySelector('#comp-chart svg'), 'ireland-composition', 'png', ieCap) },
    {
      label: 'Export Composition CSV',
      run: () => {
        const all: [string, (typeof DATA.composition.top_summary)[number]][] = [
          ...DATA.composition.top_summary.map((r): [string, typeof r] => ['top_summary', r]),
          ...DATA.composition.l21_breakdown.map((r): [string, typeof r] => ['l21_breakdown', r]),
          ...DATA.composition.non_l21_breakdown.map((r): [string, typeof r] => ['non_l21_breakdown', r]),
        ];
        const rows = all.map(([sec, r]) => [sec, r.clade, r.label, r.bucket, r.ie_count, r.ie_share_pct, r.resolved_share_pct ?? '', r.global_testers, r.ie_enrichment ?? '', r.tmrca_mean ?? '']);
        downloadCsv('ireland-composition.csv', ['section', 'clade', 'label', 'bucket', 'ie_count', 'ie_share_pct', 'resolved_share_pct', 'global_testers', 'ie_enrichment', 'tmrca_mean'], rows, 'Exported ireland-composition.csv');
      },
    },
  ]);
  mountResearchExportBar(document.getElementById('tree-sunburst'), 'export-bar-tree', [
    { label: 'Download SVG', run: () => exportSvgWithCitation(document.querySelector('#tree-sunburst svg'), 'ireland-family-tree', 'svg', ieCap) },
    { label: 'Download PNG', run: () => exportSvgWithCitation(document.querySelector('#tree-sunburst svg'), 'ireland-family-tree', 'png', ieCap) },
    {
      label: 'Export Clades CSV',
      run: () => {
        const rows = DATA.lookup.map((c) => [c.clade, c.parent ?? '', c.group, c.ie_count, c.ie_pct, c.global_testers, c.formed_mean ?? '', c.tmrca_mean ?? '', c.bottleneck_yrs ?? '', c.children_count]);
        downloadCsv('ireland-clades-aggregate.csv', ['clade', 'parent', 'group', 'ie_count', 'ie_pct', 'global_testers', 'formed_mean', 'tmrca_mean', 'bottleneck_yrs', 'children_count'], rows, 'Exported ireland-clades-aggregate.csv');
      },
    },
  ]);
  mountResearchExportBar(document.getElementById('heatmap-chart'), 'export-bar-heatmap', [
    {
      label: 'Export Heatmap CSV',
      run: () => {
        const rows = DATA.heatmap.cells.map((c) => [c.country, c.clade, c.count, c.denominator ?? '', c.prevalence_pct, c.ci95_low ?? '', c.ci95_high ?? '', c.ratio_vs_ie ?? '']);
        downloadCsv('ireland-12nation-heatmap.csv', ['country', 'clade', 'count', 'denominator', 'prevalence_pct', 'ci95_low', 'ci95_high', 'ratio_vs_ie'], rows, 'Exported ireland-12nation-heatmap.csv');
      },
    },
  ]);
  mountResearchExportBar(document.getElementById('anc-map'), 'export-bar-ancient', [
    { label: 'Map SVG', run: () => exportSvgWithCitation(document.querySelector('#anc-map svg'), 'ireland-ancient-dna-map', 'svg', ieCap) },
    { label: 'Map PNG', run: () => exportSvgWithCitation(document.querySelector('#anc-map svg'), 'ireland-ancient-dna-map', 'png', ieCap) },
    {
      label: 'Export Ancient DNA CSV',
      run: () => {
        const all = [...DATA.ancient.geocoded, ...DATA.ancient.pending_coords];
        const rows = all.map((a) => [a.code, a.name, a.haplogroup, a.mrca, a.group, a.year_mean ?? '', a.country, a.site, a.culture, a.lat ?? '', a.lon ?? '', a.mtdna ?? '', a.doi ?? '']);
        downloadCsv('ireland-ancient-dna.csv', ['code', 'name', 'haplogroup', 'mrca', 'group', 'year_mean', 'country', 'site', 'culture', 'lat', 'lon', 'mtdna', 'doi'], rows, 'Exported ireland-ancient-dna.csv');
      },
    },
  ]);
  mountResearchExportBar(document.getElementById('ltt-chart'), 'export-bar-waves', [
    { label: 'Download SVG', run: () => exportSvgWithCitation(document.querySelector('#ltt-chart svg'), 'ireland-diversification-waves', 'svg', ieCap) },
    { label: 'Download PNG', run: () => exportSvgWithCitation(document.querySelector('#ltt-chart svg'), 'ireland-diversification-waves', 'png', ieCap) },
    {
      label: 'Export Waves CSV',
      run: () => {
        const seriesEntries = Object.entries(DATA.ltt.series);
        const rows = DATA.ltt.centuries.flatMap((yr, i) =>
          seriesEntries.map(([key, s]) => [yr, key, s.label, s.raw[i] ?? 0, s.light[i] ?? 0, s.ci[i] ?? 0]),
        );
        downloadCsv('ireland-ltt-waves.csv', ['year', 'series_key', 'label', 'raw', 'light_smooth', 'ci_smooth'], rows, 'Exported ireland-ltt-waves.csv');
      },
    },
  ]);

  const applyUrl = (raw: UrlState) => {
    const mappedTab = raw.tab && TAB_ALIASES[raw.tab] ? TAB_ALIASES[raw.tab] : raw.tab;
    const effectiveTab = mappedTab || (raw.a || raw.b ? 'compare' : raw.sample ? 'ancient' : null);
    const st = { ...raw, tab: effectiveTab };
    if (st.clade && !(st.tab && TABS.includes(st.tab))) {
      search?.open(st.clade, st.via);
      syncUrlState(null, st.clade);
      return;
    }
    search?.close();
    if (st.tab === 'compare' && (st.a || st.b) && compareCtrl) {
      const cur = compareCtrl.getPair();
      compareCtrl.setPair(st.a || cur.a, st.b ?? '', false);
    }
    if (st.clade && st.tab === 'tree') {
      treeClade = st.clade;
      treeCtrl?.zoomToClade(st.clade);
    } else if (st.clade) {
      selectedClade = st.clade;
      selectedInUrl = true;
    }
    activeSample = st.tab === 'ancient' ? (st.sample ?? null) : null;
    switchTab(st.tab || 'composition');
    if (st.tab === 'ancient' && st.sample) {
      const targetSample = st.sample;
      void loadAncientMap().then((ctrl) => ctrl?.focusSample(targetSample));
    }
  };

  compareCtrl = initMrcaCalculator({
    atlasId: 'ireland',
    rootClade: 'A-PR2921',
    testersLabel: 'Irish-line testers (FTDNA)',
    defaultA: 'R-M222',
    defaultB: 'R-L226',
    refYear: Number(DATA.meta.generated_at_utc.slice(0, 4)) || 2026,
    presets: [
      { a: 'S116', b: 'M529', label: 'S116 + M529 (P312 vs L21)' },
      { a: 'R-M222', b: 'R-L226', label: 'M222 vs L226' },
      { a: 'R-CTS4466', b: 'R-DF21', label: 'CTS4466 vs DF21' },
      { a: 'R-U106', b: 'R-L21', label: 'U106 vs L21' },
      { a: 'I-M253', b: 'I-P37', label: 'I1 vs I2a' },
    ],
    getClades: () =>
      DATA.lookup.map((c) => ({
        clade: c.clade,
        label: cladeNickname(c.label),
        testers: c.ie_count,
        tmrcaMean: c.tmrca_mean,
        formedMean: c.formed_mean,
        color: c.color,
        ancestors: c.ancestors,
        discoverUrl: c.discover_url,
      })),
    getBurials: () => [...DATA.ancient.geocoded, ...DATA.ancient.pending_coords],
    getCountriesForPath: (_path, clade) => {
      const hit = DATA.lookup.find((x) => x.clade === clade);
      if (!hit || !hit.countries.length) return null;
      return {
        ofClade: hit.clade,
        isInherited: false,
        rows: hit.countries.map((r) => ({
          country: r.country,
          count: r.count,
          prevalencePct: r.prevalence_pct,
        })),
      };
    },
    onOpenClade: (clade) => openCladeInRouter(clade),
    onOpenBurial: (code) => {
      activeSample = code;
      switchTab('ancient');
      void loadAncientMap().then((ctrl) => ctrl?.focusSample(code));
      document.getElementById('panel-ancient')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    },
  });

  const initialUrl = readUrlState();
  renderActiveTab();

  let timer: number | null = null;
  let lastWidth = window.innerWidth;
  window.addEventListener('resize', () => {
    if (window.innerWidth === lastWidth) return;
    lastWidth = window.innerWidth;
    if (timer) window.clearTimeout(timer);
    timer = window.setTimeout(renderActiveTab, 180);
  });

  await restLoadedPromise;
  search = initSearch();
  compareCtrl.refresh();
  const typed = document.getElementById('atlas-lookup-input') as HTMLInputElement;
  if (initialUrl.tab || initialUrl.clade || initialUrl.a || initialUrl.b || initialUrl.sample) applyUrl(initialUrl);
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
