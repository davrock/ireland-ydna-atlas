/**
 * SHARED ACROSS ALL FOUR ATLASES. Canonical copy: ydna-world-atlas. Run scripts/sync_suite.sh after editing.
 * Lazy-loaded Ancient DNA Insights module: Archaeological Era quick-jump strip, Multi-Clade Cemetery &
 * Co-Burial Site Explorer (with CSV export), and #anc-detail MutationObserver deep links to static clade
 * pages, MRCA comparisons, and same-site co-burials.
 */
import {
  analyzeAncientSites,
  resolveNearestCladeForBurial,
  summarizeAncientEras,
  type AncientInsightSample,
  type AncientSiteSummary,
} from './lineage';
import { downloadCsv } from './researchExport';
import { esc, year } from './suite';

export interface AncientInsightsConfig {
  atlasId: string;
  samples: AncientInsightSample[];
  availableClades: Set<string>;
  sliderId: string;
  detailId?: string;
  panelInnerSelector?: string;
  onFocusSample: (code: string) => void;
  onComparePair: (a: string, b: string) => void;
  onCompareSingle: (a: string) => void;
}

function siteKeyOf(s: AncientInsightSample): string | null {
  const site = (s.site ?? '').trim().toLowerCase();
  if (!site || /^(unknown|n\/a|na|none|—|-|\?)$/i.test(site)) return null;
  const country = (s.country ?? '').trim().toLowerCase() || 'unspecified';
  return `${site}||${country}`;
}

function formatRange(minY: number | null, maxY: number | null): string {
  if (minY === null || maxY === null) return 'Undated';
  if (Math.round(minY) === Math.round(maxY)) return year(minY);
  return `${year(minY)} – ${year(maxY)}`;
}

export function mountAncientInsights(cfg: AncientInsightsConfig): void {
  if (document.getElementById('anc-sites-explorer')) return;
  const panelInner = document.querySelector(cfg.panelInnerSelector ?? '#panel-ancient .panel-inner');
  if (!panelInner) return;

  const sampleByCode = new Map<string, AncientInsightSample>();
  const coBurialsBySite = new Map<string, AncientInsightSample[]>();
  for (const s of cfg.samples) {
    sampleByCode.set(s.code, s);
    const sk = siteKeyOf(s);
    if (!sk) continue;
    let list = coBurialsBySite.get(sk);
    if (!list) {
      list = [];
      coBurialsBySite.set(sk, list);
    }
    list.push(s);
  }
  for (const list of coBurialsBySite.values()) {
    list.sort((a, b) => (a.year_mean ?? 99999) - (b.year_mean ?? 99999));
  }

  const eras = summarizeAncientEras(cfg.samples);
  const allSites = analyzeAncientSites(cfg.samples, {
    minSamples: 2,
    multiCladeOnly: false,
    limit: 60,
    availableClades: cfg.availableClades,
  });

  const sec = document.createElement('section');
  sec.id = 'anc-sites-explorer';
  sec.className = 'card anc-sites-explorer';
  sec.setAttribute('aria-labelledby', 'anc-sites-heading');

  const eraHtml = eras.length
    ? `<div class="anc-era-wrap">
         <div class="mini-kicker" style="margin-bottom:0.35rem;">Jump Map Timeline by Archaeological Era</div>
         <div class="anc-era-strip" role="group" aria-label="Jump ancient DNA map to archaeological era">
           ${eras
             .map(
               (e) => `<button type="button" class="anc-era-btn" data-jump-year="${e.jumpYear}" title="Set timeline cutoff to ${esc(year(e.jumpYear))}">
                 <span class="anc-era-top"><strong>${esc(e.label)}</strong><span class="anc-era-count">${e.count.toLocaleString()}</span></span>
                 <span class="anc-era-sub"><i class="anc-era-dot" style="background:${esc(e.topGroupColor)}" aria-hidden="true"></i>Led by ${esc(e.topGroupLabel.replace(/\s*\([^)]*\)\s*$/, ''))}</span>
               </button>`,
             )
             .join('')}
         </div>
       </div>`
    : '';

  sec.innerHTML = `
    ${eraHtml}
    <div class="anc-sites-head">
      <div>
        <h3 id="anc-sites-heading" style="margin:0;">Co-Burial Cemeteries &amp; Multi-Clade Sites</h3>
        <p class="small-note" style="margin:0.15rem 0 0;">Archaeological sites with multiple published male skeletons — inspect lineage turnover on the map or compare co-buried clades directly.</p>
      </div>
      <div class="anc-sites-toolbar">
        <input type="search" id="anc-site-filter" class="text-input" placeholder="Filter site or country…" aria-label="Filter archaeological sites" />
        <button type="button" id="anc-site-multi-toggle" class="export-btn anc-multi-toggle" aria-pressed="true">Multi-Clade Only</button>
        <button type="button" id="anc-site-export-csv" class="export-btn">Export Sites CSV</button>
      </div>
    </div>
    <div id="anc-sites-grid" class="anc-sites-grid"></div>
    <div id="anc-sites-more-wrap" class="anc-sites-more-wrap" hidden>
      <button type="button" id="anc-sites-more-btn" class="btn-secondary"></button>
    </div>
  `;

  // Place cleanly right before bottom catalog tables if present, otherwise append.
  const catalogGrid = panelInner.querySelector('.grid-2');
  if (catalogGrid) panelInner.insertBefore(sec, catalogGrid);
  else panelInner.appendChild(sec);

  // Wire Era quick-jump buttons
  sec.querySelectorAll<HTMLButtonElement>('.anc-era-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetYear = Number(btn.dataset.jumpYear);
      const slider = document.getElementById(cfg.sliderId) as HTMLInputElement | null;
      if (slider && Number.isFinite(targetYear)) {
        const min = Number(slider.min);
        const max = Number(slider.max);
        const clamped = Math.max(Number.isFinite(min) ? min : targetYear, Math.min(Number.isFinite(max) ? max : targetYear, targetYear));
        slider.value = String(clamped);
        slider.dispatchEvent(new Event('input', { bubbles: true }));
      }
      document.getElementById('anc-map')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  });

  const filterInput = sec.querySelector('#anc-site-filter') as HTMLInputElement;
  const multiToggle = sec.querySelector('#anc-site-multi-toggle') as HTMLButtonElement;
  const exportBtn = sec.querySelector('#anc-site-export-csv') as HTMLButtonElement;
  const gridEl = sec.querySelector('#anc-sites-grid') as HTMLElement;
  const moreWrap = sec.querySelector('#anc-sites-more-wrap') as HTMLElement;
  const moreBtn = sec.querySelector('#anc-sites-more-btn') as HTMLButtonElement;

  let multiCladeOnly = true;
  let expanded = false;
  let currentFiltered: AncientSiteSummary[] = [];

  function renderSites(): void {
    const q = filterInput.value.trim().toLowerCase();
    currentFiltered = allSites.filter((site) => {
      if (multiCladeOnly && site.distinctHaplogroups < 2 && site.distinctGroups < 2) return false;
      if (!q) return true;
      return (
        site.site.toLowerCase().includes(q) ||
        site.country.toLowerCase().includes(q) ||
        site.cultures.some((c) => c.toLowerCase().includes(q))
      );
    });

    const visible = expanded ? currentFiltered : currentFiltered.slice(0, 12);
    if (!visible.length) {
      gridEl.innerHTML = `<p class="muted" style="grid-column:1 / -1;margin:0.25rem 0;">No archaeological sites match this filter.${multiCladeOnly ? ' Try turning off Multi-Clade Only.' : ''}</p>`;
      moreWrap.hidden = true;
      return;
    }

    gridEl.innerHTML = visible
      .map((site) => {
        const barSegs = site.groups
          .map((g) => {
            const pct = (100 * g.count) / Math.max(1, site.totalSamples);
            return `<span style="width:${pct.toFixed(1)}%;background:${esc(g.color)}" title="${esc(g.label)}: ${g.count} (${pct.toFixed(0)}%)"></span>`;
          })
          .join('');
        const legend = site.groups
          .slice(0, 3)
          .map((g) => `<span class="site-clade-chip"><i style="background:${esc(g.color)}" aria-hidden="true"></i>${esc(g.label)} <b>${g.count}</b></span>`)
          .join('');
        const canCompare = site.topCompareClades.length >= 2 && site.topCompareClades[0] !== site.topCompareClades[1];
        const cmpBtn = canCompare
          ? `<button type="button" class="btn-ghost" data-site-cmp-a="${esc(site.topCompareClades[0])}" data-site-cmp-b="${esc(site.topCompareClades[1])}">Compare ${esc(site.topCompareClades[0])} vs ${esc(site.topCompareClades[1])}</button>`
          : '';
        return `<article class="anc-site-card">
          <div class="anc-site-top">
            <div>
              <strong>${esc(site.site)}</strong>
              <span class="faint"> · ${esc(site.country)}</span>
            </div>
            <div class="anc-site-badges">
              <span class="badge-neutral">${site.totalSamples} burials</span>
              <span class="badge-neutral">${site.distinctHaplogroups} SNPs</span>
            </div>
          </div>
          <div class="anc-site-meta">${esc(formatRange(site.minYear, site.maxYear))}${site.cultures.length ? ` · ${esc(site.cultures.slice(0, 2).join(', '))}` : ''}</div>
          <div class="site-clade-bar" aria-label="Y-DNA group composition at ${esc(site.site)}">${barSegs}</div>
          <div class="site-clade-legend">${legend}</div>
          <div class="anc-site-actions">
            <button type="button" class="btn-secondary" data-site-focus="${esc(site.geocodedSampleCode)}">Inspect on Map</button>
            ${cmpBtn}
          </div>
        </article>`;
      })
      .join('');

    gridEl.querySelectorAll<HTMLButtonElement>('[data-site-focus]').forEach((b) => {
      b.addEventListener('click', () => {
        cfg.onFocusSample(b.dataset.siteFocus!);
        document.getElementById('anc-map')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
    });
    gridEl.querySelectorAll<HTMLButtonElement>('[data-site-cmp-a]').forEach((b) => {
      b.addEventListener('click', () => cfg.onComparePair(b.dataset.siteCmpA!, b.dataset.siteCmpB!));
    });

    if (currentFiltered.length > 12) {
      moreWrap.hidden = false;
      moreBtn.textContent = expanded ? 'Show top 12 sites' : `Show all ${currentFiltered.length} sites`;
    } else {
      moreWrap.hidden = true;
    }
  }

  filterInput.addEventListener('input', () => {
    expanded = false;
    renderSites();
  });
  multiToggle.addEventListener('click', () => {
    multiCladeOnly = !multiCladeOnly;
    multiToggle.setAttribute('aria-pressed', String(multiCladeOnly));
    expanded = false;
    renderSites();
  });
  moreBtn.addEventListener('click', () => {
    expanded = !expanded;
    renderSites();
  });
  exportBtn.addEventListener('click', () => {
    const rows = currentFiltered.map((s) => [
      s.site,
      s.country,
      s.totalSamples,
      s.distinctGroups,
      s.distinctHaplogroups,
      s.minYear ?? '',
      s.maxYear ?? '',
      s.groups.map((g) => `${g.label}:${g.count}`).join('; '),
      s.cultures.join('; '),
      s.mtdnaCount,
    ]);
    downloadCsv(
      `${cfg.atlasId}-ancient-sites.csv`,
      ['site', 'country', 'burials', 'distinct_groups', 'distinct_haplogroups', 'min_year', 'max_year', 'groups', 'cultures', 'distinct_mtdna'],
      rows,
      `Exported ${cfg.atlasId}-ancient-sites.csv`,
    );
  });

  renderSites();

  // Enhance #anc-detail with ancient-to-modern clade deep links + same-site co-burials
  const detailEl = document.getElementById(cfg.detailId ?? 'anc-detail');
  if (detailEl) {
    const extractSample = (): AncientInsightSample | null => {
      const codeEl = detailEl.querySelector('h3 code');
      if (codeEl) {
        const cleaned = (codeEl.textContent ?? '').trim().replace(/^\(|\)$/g, '');
        if (sampleByCode.has(cleaned)) return sampleByCode.get(cleaned)!;
      }
      const spans = detailEl.querySelectorAll('.card-head-row span');
      for (const sp of spans) {
        const txt = (sp.textContent ?? '').trim();
        if (sampleByCode.has(txt)) return sampleByCode.get(txt)!;
      }
      return null;
    };

    const enhanceDetail = (): void => {
      if (detailEl.querySelector('.anc-deep-links')) return;
      const sample = extractSample();
      if (!sample) return;

      const nearestClade = resolveNearestCladeForBurial(sample, cfg.availableClades);
      const sk = siteKeyOf(sample);
      const coBurials = sk ? (coBurialsBySite.get(sk) ?? []).filter((x) => x.code !== sample.code) : [];

      if (!nearestClade && !coBurials.length) return;

      const wrap = document.createElement('div');
      wrap.className = 'anc-deep-links';
      if (nearestClade) {
        const actRow = document.createElement('div');
        actRow.className = 'anc-deep-actions';
        actRow.innerHTML = `
          <a class="btn-ghost" href="./clade/${encodeURIComponent(nearestClade)}/">Open ${esc(nearestClade)} Clade Page</a>
          <button type="button" class="btn-ghost" data-anc-cmp="${esc(nearestClade)}">Compare MRCA</button>
        `;
        actRow.querySelector('[data-anc-cmp]')?.addEventListener('click', () => cfg.onCompareSingle(nearestClade));
        wrap.appendChild(actRow);
      }

      if (coBurials.length) {
        const coBox = document.createElement('div');
        coBox.className = 'anc-coburials';
        const siteLabel = sample.site ? sample.site : 'this site';
        coBox.innerHTML = `
          <div class="mini-kicker" style="margin-bottom:0.25rem;">Co-burials at ${esc(siteLabel)} (${coBurials.length} ${coBurials.length === 1 ? 'other' : 'others'})</div>
          <div class="anc-coburial-list">
            ${coBurials
              .slice(0, 5)
              .map(
                (o) =>
                  `<button type="button" class="anc-coburial-chip" data-co-code="${esc(o.code)}"><i style="background:${esc(o.color)}" aria-hidden="true"></i>${esc(o.name)} <span>(${esc(o.haplogroup)})</span></button>`,
              )
              .join('')}
          </div>
        `;
        coBox.querySelectorAll<HTMLButtonElement>('[data-co-code]').forEach((btn) => {
          btn.addEventListener('click', () => {
            cfg.onFocusSample(btn.dataset.coCode!);
            document.getElementById('anc-map')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          });
        });
        wrap.appendChild(coBox);
      }

      detailEl.appendChild(wrap);
    };

    const observer = new MutationObserver(() => enhanceDetail());
    observer.observe(detailEl, { childList: true });
    enhanceDetail();
  }
}
