/**
 * SHARED ACROSS ALL FOUR ATLASES. Canonical copy: ydna-world-atlas. Run scripts/sync_suite.sh after editing.
 * Interactive Two-Clade MRCA & Divergence Calculator: resolves any two SNPs or aliases, computes their
 * deepest shared ancestor (MRCA), divergence date (~30 yrs/gen), parallel paths, shared ancient DNA burials,
 * and side-by-side country prevalence with shareable URL parameters (?tab=compare&a=...&b=...).
 */
import { copyText, showToast, syncUrlState } from './atlasTools';
import { getAncientCitation, resolveSnpAlias, SNP_ALIASES, yfullUrl } from './editorialAtlas';
import {
  completeChain,
  computeMrcaDivergence,
  matchClades,
  orientRootFirst,
  selectDefaultPartner,
  type AtlasId,
  type LineageSample,
} from './lineage';
import { downloadJson } from './researchExport';
import { esc, year } from './suite';

export interface MrcaCladeEntry {
  clade: string;
  label?: string;
  testers: number;
  tmrcaMean: number | null;
  formedMean: number | null;
  color?: string;
  ancestors: string[];
  discoverUrl?: string;
}

export interface MrcaCountryRow {
  country: string;
  count: number;
  prevalencePct: number | null;
  isDiaspora?: boolean;
}

export interface MrcaBurial extends LineageSample {
  site?: string | null;
  culture?: string | null;
  pub?: string | null;
  doi?: string | null;
}

export interface MrcaPreset {
  a: string;
  b: string;
  label: string;
}

export interface MrcaCompareConfig {
  atlasId: AtlasId;
  rootClade: string;
  testersLabel: string;
  defaultA: string;
  defaultB: string;
  presets: MrcaPreset[];
  refYear?: number;
  getClades: () => MrcaCladeEntry[];
  getBurials: () => MrcaBurial[];
  getCountriesForPath: (
    path: string[],
    clade: string,
  ) => { ofClade: string; isInherited: boolean; rows: MrcaCountryRow[] } | null;
  onOpenClade?: (clade: string) => void;
  onOpenBurial?: (sampleCode: string, sharedClade: string) => void;
}

export interface MrcaCompareController {
  setPair: (a: string, b: string, pushUrl?: boolean) => void;
  getPair: () => { a: string; b: string };
  refresh: () => void;
}

interface ResolvedInput {
  raw: string;
  entry: MrcaCladeEntry | null;
  aliasNote: string | null;
}

function buildCladeIndex(entries: MrcaCladeEntry[], rootMarker: string) {
  const byClade = new Map<string, MrcaCladeEntry>();
  const byLower = new Map<string, MrcaCladeEntry>();
  const bySnpLower = new Map<string, MrcaCladeEntry>();
  const normalized = new Map<string, string[]>();

  for (const e of entries) {
    byClade.set(e.clade, e);
    byLower.set(e.clade.toLowerCase(), e);
    const bare = e.clade.toLowerCase().replace(/^[a-z]+-/, '');
    const existing = bySnpLower.get(bare);
    if (!existing || e.testers > existing.testers) bySnpLower.set(bare, e);

    const raw = e.ancestors.length ? orientRootFirst(e.ancestors, e.clade) : [e.clade];
    normalized.set(e.clade, raw.at(-1) === e.clade ? raw : [...raw, e.clade]);
  }

  const fullPaths = new Map<string, string[]>();
  for (const e of entries) {
    let chain = [...(normalized.get(e.clade) ?? [e.clade])];
    for (let guard = 0; guard < 20; guard++) {
      const seen = new Set(chain);
      const above = (normalized.get(chain[0]) ?? []).filter((a) => !seen.has(a));
      if (!above.length) break;
      chain = [...above, ...chain];
    }
    const rootIdx = chain.indexOf(rootMarker);
    fullPaths.set(e.clade, rootIdx > 0 ? chain.slice(rootIdx) : chain);
  }

  return { byClade, byLower, bySnpLower, fullPaths };
}

export function initMrcaCalculator(cfg: MrcaCompareConfig): MrcaCompareController {
  const rootEl = document.getElementById('mrca-root');
  if (!rootEl) {
    return {
      setPair: () => {},
      getPair: () => ({ a: cfg.defaultA, b: cfg.defaultB }),
      refresh: () => {},
    };
  }

  let currentRawA = cfg.defaultA;
  let currentRawB = cfg.defaultB;
  const refYear = cfg.refYear ?? 2026;

  rootEl.innerHTML = `
    <div class="mrca-controls card">
      <div class="mrca-presets" role="group" aria-label="Preset clade comparisons">
        <span class="muted" style="font-size:0.8rem;">Presets:</span>
        ${cfg.presets
          .map(
            (p) =>
              `<button type="button" class="example-chip mrca-preset-btn" data-mrca-a="${esc(p.a)}" data-mrca-b="${esc(p.b)}">${esc(p.label)}</button>`,
          )
          .join('')}
      </div>
      <div class="mrca-picker-row">
        <div class="mrca-picker">
          <label for="mrca-input-a" class="lookup-label">Clade or SNP A</label>
          <div class="mrca-input-wrap">
            <input id="mrca-input-a" type="search" class="text-input" list="mrca-clade-list" autocomplete="off" spellcheck="false" placeholder="e.g. ${esc(cfg.defaultA)} or alias..." value="${esc(currentRawA)}" />
          </div>
          <div id="mrca-suggest-a" class="mrca-suggest" aria-live="polite"></div>
        </div>
        <div class="mrca-swap-col">
          <button type="button" id="mrca-swap-btn" class="btn-secondary mrca-swap-btn" title="Swap Clade A and Clade B" aria-label="Swap Clade A and Clade B">&#8644;</button>
        </div>
        <div class="mrca-picker">
          <label for="mrca-input-b" class="lookup-label">Clade or SNP B</label>
          <div class="mrca-input-wrap">
            <input id="mrca-input-b" type="search" class="text-input" list="mrca-clade-list" autocomplete="off" spellcheck="false" placeholder="e.g. ${esc(cfg.defaultB)} or alias..." value="${esc(currentRawB)}" />
          </div>
          <div id="mrca-suggest-b" class="mrca-suggest" aria-live="polite"></div>
        </div>
        <div class="mrca-copy-col">
          <button type="button" id="mrca-copy-link" class="btn-secondary">Copy Comparison Link</button>
          <button type="button" id="mrca-copy-md" class="btn-secondary">Copy Summary</button>
          <button type="button" id="mrca-export-json" class="btn-secondary">Export JSON</button>
        </div>
      </div>
      <datalist id="mrca-clade-list"></datalist>
    </div>
    <div id="mrca-output" aria-live="polite"></div>
  `;

  const inputA = document.getElementById('mrca-input-a') as HTMLInputElement;
  const inputB = document.getElementById('mrca-input-b') as HTMLInputElement;
  const suggestA = document.getElementById('mrca-suggest-a')!;
  const suggestB = document.getElementById('mrca-suggest-b')!;
  const swapBtn = document.getElementById('mrca-swap-btn') as HTMLButtonElement;
  const copyLinkBtn = document.getElementById('mrca-copy-link') as HTMLButtonElement;
  const copyMdBtn = document.getElementById('mrca-copy-md') as HTMLButtonElement;
  const exportJsonBtn = document.getElementById('mrca-export-json') as HTMLButtonElement;
  const datalist = document.getElementById('mrca-clade-list') as HTMLDataListElement;
  const outputEl = document.getElementById('mrca-output')!;

  let entries: MrcaCladeEntry[] = [];
  let index = buildCladeIndex([], cfg.rootClade);
  let lastSnapshot: { a: string; b: string; markdown: string; data: Record<string, unknown> } | null = null;

  function rebuildIndex(): void {
    entries = cfg.getClades();
    index = buildCladeIndex(entries, cfg.rootClade);
    const sorted = [...entries].sort((x, y) => y.testers - x.testers).slice(0, 600);
    const options: string[] = sorted.map(
      (e) => `<option value="${esc(e.clade)}">${esc(e.clade)} (${e.testers.toLocaleString()} testers)</option>`,
    );
    for (const [alias, canon] of Object.entries(SNP_ALIASES)) {
      if (index.byClade.has(canon) && alias.toLowerCase() !== canon.toLowerCase().replace(/^[a-z]+-/, '')) {
        options.push(`<option value="${esc(alias.toUpperCase())}">${esc(alias.toUpperCase())} → ${esc(canon)}</option>`);
      }
    }
    datalist.innerHTML = options.join('');
  }

  function resolveInput(raw: string): ResolvedInput {
    const clean = raw.trim();
    if (!clean) return { raw: clean, entry: null, aliasNote: null };
    const direct = index.byLower.get(clean.toLowerCase());
    if (direct) return { raw: clean, entry: direct, aliasNote: null };

    const { canonical, aliasUsed } = resolveSnpAlias(clean);
    if (canonical) {
      const hit = index.byClade.get(canonical);
      if (hit) {
        return {
          raw: clean,
          entry: hit,
          aliasNote: aliasUsed ? `${aliasUsed} → ${hit.clade}` : `${clean.toUpperCase()} → ${hit.clade}`,
        };
      }
    }

    const bare = clean.toLowerCase().replace(/^[a-z]+-/, '');
    const snpHit = index.bySnpLower.get(bare);
    if (snpHit) {
      return {
        raw: clean,
        entry: snpHit,
        aliasNote: snpHit.clade.toLowerCase() !== clean.toLowerCase() ? `${clean.toUpperCase()} → ${snpHit.clade}` : null,
      };
    }

    return { raw: clean, entry: null, aliasNote: null };
  }

  function renderSuggestions(raw: string, targetEl: HTMLElement, side: 'a' | 'b'): void {
    const clean = raw.trim();
    if (!clean || resolveInput(clean).entry) {
      targetEl.innerHTML = '';
      return;
    }
    const { canonical } = resolveSnpAlias(clean);
    const hits = matchClades(entries, canonical || clean, 5);
    if (!hits.length) {
      targetEl.innerHTML = `<span class="faint">No matching clade in ${esc(cfg.atlasId.toUpperCase())} dataset.</span>`;
      return;
    }
    targetEl.innerHTML = hits
      .map(
        (h) =>
          `<button type="button" class="example-chip mrca-sug-btn" data-side="${side}" data-pick="${esc(h.clade)}">${esc(h.clade)} <span>(${h.testers.toLocaleString()})</span></button>`,
      )
      .join('');
    targetEl.querySelectorAll<HTMLButtonElement>('.mrca-sug-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const picked = btn.dataset.pick!;
        if (side === 'a') {
          currentRawA = picked;
          inputA.value = picked;
        } else {
          currentRawB = picked;
          inputB.value = picked;
        }
        targetEl.innerHTML = '';
        render(true);
      });
    });
  }

  function fmtPctLocal(p: number | null | undefined): string {
    if (p === null || p === undefined || !Number.isFinite(p)) return '—';
    if (p >= 1) return `${p.toFixed(1)}%`;
    if (p >= 0.01) return `${p.toFixed(2)}%`;
    if (p > 0) return '<0.01%';
    return '0%';
  }

  function renderPathHtml(steps: string[], targetClade: string, mrca: string): string {
    return steps
      .map((c, idx) => {
        const cls =
          c === targetClade ? 'mrca-step-leaf' : c === mrca ? 'mrca-step-root' : 'mrca-step';
        const sep = idx > 0 ? '<span class="mrca-sep" aria-hidden="true">&rsaquo;</span>' : '';
        if (index.byClade.has(c)) {
          return `${sep}<a class="${cls}" href="./clade/${encodeURIComponent(c)}/">${esc(c)}</a>`;
        }
        return `${sep}<span class="${cls}">${esc(c)}</span>`;
      })
      .join('');
  }

  function render(pushUrl: boolean): void {
    if (!entries.length) {
      outputEl.innerHTML = '<div class="card"><p class="muted">Loading clade index&hellip;</p></div>';
      return;
    }

    const resA = resolveInput(currentRawA);
    const resB = resolveInput(currentRawB);

    if (pushUrl) {
      syncUrlState('compare', null, {
        a: resA.entry?.clade ?? (currentRawA.trim() || cfg.defaultA),
        b: resB.entry?.clade ?? (currentRawB.trim() || cfg.defaultB),
      });
    }

    if (!resA.entry || !resB.entry) {
      const missing: string[] = [];
      if (!resA.entry) missing.push(`Clade A (“${esc(currentRawA || 'empty')}”)`);
      if (!resB.entry) missing.push(`Clade B (“${esc(currentRawB || 'empty')}”)`);
      outputEl.innerHTML = `
        <div class="card mrca-empty">
          <p class="muted" style="margin:0;">Select valid clades for ${missing.join(' and ')} to compute their MRCA &amp; divergence.</p>
        </div>`;
      return;
    }

    const cladeA = resA.entry;
    const cladeB = resB.entry;
    const pathOf = (c: string) => index.fullPaths.get(c) ?? [];
    const nodeOf = (c: string) => {
      const e = index.byClade.get(c);
      return e ? { clade: e.clade, tmrca_mean: e.tmrcaMean, formed_mean: e.formedMean, testers: e.testers } : undefined;
    };

    const div = computeMrcaDivergence(cladeA.clade, cladeB.clade, pathOf, nodeOf, refYear);
    if (!div) {
      outputEl.innerHTML = `
        <div class="card mrca-empty">
          <p class="muted" style="margin:0;">Could not trace a shared lineage between <strong>${esc(cladeA.clade)}</strong> and <strong>${esc(cladeB.clade)}</strong> in this atlas.</p>
        </div>`;
      return;
    }

    const mrcaEntry = index.byClade.get(div.mrca);
    const relBadge =
      div.relationship === 'SAME_CLADE'
        ? '<span class="badge-accent">Identical Clade</span>'
        : div.relationship === 'A_IS_ANCESTOR'
          ? `<span class="badge-accent">${esc(cladeA.clade)} is direct ancestor of ${esc(cladeB.clade)}</span>`
          : div.relationship === 'B_IS_ANCESTOR'
            ? `<span class="badge-accent">${esc(cladeB.clade)} is direct ancestor of ${esc(cladeA.clade)}</span>`
            : `<span class="badge-neutral">Parallel branching</span>`;

    const aliasBadges = [
      resA.aliasNote ? `<span class="badge-neutral">A: ${esc(resA.aliasNote)}</span>` : '',
      resB.aliasNote ? `<span class="badge-neutral">B: ${esc(resB.aliasNote)}</span>` : '',
    ]
      .filter(Boolean)
      .join(' ');

    const genText = div.generations !== null ? `~${div.generations.toLocaleString()} generations ago (~30 yrs/gen)` : 'Generations undated';
    const tmrcaDiffText = div.tmrcaDiffYrs !== null ? `${div.tmrcaDiffYrs.toLocaleString()} yrs apart` : '—';

    // Shared ancient DNA burials on or below MRCA
    const allBurials = cfg.getBurials();
    const sharedBurials = allBurials
      .filter((b) => {
        const own = b.ancestors?.length ? b.ancestors : [b.mrca || b.haplogroup];
        const chain = completeChain(orientRootFirst(own, b.haplogroup), (k) => index.fullPaths.get(k));
        return chain.includes(div.mrca);
      })
      .sort((x, y) => (x.year_mean ?? 9999) - (y.year_mean ?? 9999));

    const burialRows = sharedBurials
      .slice(0, 8)
      .map((b) => {
        const cite = getAncientCitation({
          code: b.code,
          name: b.name,
          site: b.site,
          culture: b.culture,
          pub: b.pub ?? undefined,
          doi: b.doi ?? undefined,
        });
        const meta = [year(b.year_mean), b.site || '', b.country || '', b.culture || ''].filter(Boolean).join(' · ');
        const mapBtn = cfg.onOpenBurial
          ? `<button type="button" class="btn-subtle mrca-burial-btn" data-sample="${esc(b.code)}">View on map</button>`
          : '';
        return `<li>
          <div class="mrca-burial-top">
            <div><strong>${esc(b.name)}</strong> <span class="faint">(${esc(b.haplogroup)})</span></div>
            <div class="mrca-burial-actions">${mapBtn}</div>
          </div>
          <div class="mrca-burial-meta">${esc(meta)} &middot; <a href="${esc(cite.doiUrl)}" target="_blank" rel="noopener">DOI ${esc(cite.doi)}</a></div>
        </li>`;
      })
      .join('');

    // Side-by-side country prevalence
    const geoA = cfg.getCountriesForPath(div.pathA, cladeA.clade);
    const geoB = cfg.getCountriesForPath(div.pathB, cladeB.clade);
    const mapA = new Map((geoA?.rows ?? []).map((r) => [r.country, r]));
    const mapB = new Map((geoB?.rows ?? []).map((r) => [r.country, r]));
    const allCountries = new Set([...mapA.keys(), ...mapB.keys()]);
    const mergedCountries = [...allCountries]
      .map((country) => {
        const ra = mapA.get(country);
        const rb = mapB.get(country);
        const score = Math.max(ra?.prevalencePct ?? 0, rb?.prevalencePct ?? 0, (ra?.count ?? 0) * 0.001, (rb?.count ?? 0) * 0.001);
        return { country, ra, rb, score };
      })
      .filter((x) => (x.ra?.count ?? 0) > 0 || (x.rb?.count ?? 0) > 0)
      .sort((x, y) => y.score - x.score)
      .slice(0, 10);

    const maxPrev = Math.max(
      ...mergedCountries.map((x) => Math.max(x.ra?.prevalencePct ?? 0, x.rb?.prevalencePct ?? 0)),
      0.0001,
    );
    const hasPrev = mergedCountries.some((x) => x.ra?.prevalencePct !== null || x.rb?.prevalencePct !== null);
    const maxCount = Math.max(
      ...mergedCountries.map((x) => Math.max(x.ra?.count ?? 0, x.rb?.count ?? 0)),
      1,
    );

    const countryRowsHtml = mergedCountries
      .map(({ country, ra, rb }) => {
        const valA = hasPrev ? ra?.prevalencePct ?? 0 : ra?.count ?? 0;
        const valB = hasPrev ? rb?.prevalencePct ?? 0 : rb?.count ?? 0;
        const denom = hasPrev ? maxPrev : maxCount;
        const wA = valA > 0 ? Math.max(3, (100 * valA) / denom).toFixed(1) : '0';
        const wB = valB > 0 ? Math.max(3, (100 * valB) / denom).toFixed(1) : '0';
        return `<tr>
          <td><strong>${esc(country)}</strong></td>
          <td class="mrca-geo-cell">
            <div class="mrca-bar-row"><span class="mrca-bar-track"><i style="width:${wA}%;background:${esc(cladeA.color || 'var(--accent)')}"></i></span><span class="mrca-bar-num">${hasPrev ? fmtPctLocal(ra?.prevalencePct) : (ra?.count ?? 0).toLocaleString()}</span></div>
            <div class="mrca-geo-sub">${ra ? `${ra.count.toLocaleString()} tested` : '—'}</div>
          </td>
          <td class="mrca-geo-cell">
            <div class="mrca-bar-row"><span class="mrca-bar-track"><i style="width:${wB}%;background:${esc(cladeB.color || '#0284c7')}"></i></span><span class="mrca-bar-num">${hasPrev ? fmtPctLocal(rb?.prevalencePct) : (rb?.count ?? 0).toLocaleString()}</span></div>
            <div class="mrca-geo-sub">${rb ? `${rb.count.toLocaleString()} tested` : '—'}</div>
          </td>
        </tr>`;
      })
      .join('');

    const geoScopeNote =
      geoA || geoB
        ? `<p class="small-note" style="margin:0 0 0.6rem;">Comparing <strong>${esc(geoA?.ofClade ?? cladeA.clade)}</strong>${geoA?.isInherited ? ' (parent branch)' : ''} vs. <strong>${esc(geoB?.ofClade ?? cladeB.clade)}</strong>${geoB?.isInherited ? ' (parent branch)' : ''}.</p>`
        : '';

    const stepsA = Math.max(0, div.pathFromMrcaToA.length - 1);
    const stepsB = Math.max(0, div.pathFromMrcaToB.length - 1);

    outputEl.innerHTML = `
      <div class="card mrca-hero">
        <div class="mrca-hero-top">
          <div>
            <div class="mini-kicker">Deepest Shared Ancestor (MRCA)</div>
            <h3 class="mrca-title">
              ${index.byClade.has(div.mrca) ? `<a href="./clade/${encodeURIComponent(div.mrca)}/">${esc(div.mrca)}</a>` : esc(div.mrca)}
              ${mrcaEntry?.label && mrcaEntry.label !== div.mrca ? `<span class="muted" style="font-size:0.9rem;font-weight:500;">(${esc(mrcaEntry.label)})</span>` : ''}
            </h3>
          </div>
          <div class="mrca-hero-badges">${relBadge} ${aliasBadges}</div>
        </div>
        <div class="mrca-hero-metrics">
          <div class="mrca-metric">
            <span class="mrca-metric-lbl">Divergence Date (MRCA TMRCA)</span>
            <strong class="mrca-metric-val">${esc(year(div.tmrcaMean))}</strong>
            <span class="mrca-metric-sub">${esc(genText)}</span>
          </div>
          <div class="mrca-metric">
            <span class="mrca-metric-lbl">Branching Steps Below MRCA</span>
            <strong class="mrca-metric-val">${stepsA} &harr; ${stepsB}</strong>
            <span class="mrca-metric-sub">${esc(cladeA.clade)} (${stepsA}) vs. ${esc(cladeB.clade)} (${stepsB})</span>
          </div>
          <div class="mrca-metric">
            <span class="mrca-metric-lbl">Clade TMRCA Difference</span>
            <strong class="mrca-metric-val">${esc(tmrcaDiffText)}</strong>
            <span class="mrca-metric-sub">${esc(year(cladeA.tmrcaMean))} vs. ${esc(year(cladeB.tmrcaMean))}</span>
          </div>
          <div class="mrca-metric">
            <span class="mrca-metric-lbl">Shared Ancient DNA</span>
            <strong class="mrca-metric-val">${sharedBurials.length.toLocaleString()}</strong>
            <span class="mrca-metric-sub">Burials sharing ${esc(div.mrca)}</span>
          </div>
        </div>
        <div class="mrca-hero-actions">
          ${index.byClade.has(div.mrca) ? `<a class="btn-secondary" href="./clade/${encodeURIComponent(div.mrca)}/">Open ${esc(div.mrca)} Clade Page</a>` : ''}
          ${cfg.onOpenClade ? `<button type="button" class="btn-secondary mrca-open-tree" data-clade="${esc(div.mrca)}">Inspect ${esc(div.mrca)} in Atlas</button>` : ''}
        </div>
      </div>

      <div class="mrca-cols">
        <div class="card mrca-clade-card" style="border-top:3px solid ${esc(cladeA.color || 'var(--accent)')};">
          <div class="mrca-card-head">
            <div>
              <div class="mini-kicker">Lineage A</div>
              <h3><a href="./clade/${encodeURIComponent(cladeA.clade)}/">${esc(cladeA.clade)}</a></h3>
              ${cladeA.label && cladeA.label !== cladeA.clade ? `<div class="muted" style="font-size:0.82rem;">${esc(cladeA.label)}</div>` : ''}
            </div>
            <div class="mrca-card-links">
              <a class="btn-ghost" href="${esc(cladeA.discoverUrl || `https://discover.familytreedna.com/y-dna/${encodeURIComponent(cladeA.clade)}/story`)}" target="_blank" rel="noopener">Discover &nearr;</a>
              <a class="btn-ghost" href="${esc(yfullUrl(cladeA.clade))}" target="_blank" rel="noopener">YFull &nearr;</a>
            </div>
          </div>
          <div class="mrca-stat-row">
            <div><span>${esc(cfg.testersLabel)}</span><strong>${cladeA.testers.toLocaleString()}</strong></div>
            <div><span>Formed</span><strong>${esc(year(cladeA.formedMean))}</strong></div>
            <div><span>TMRCA</span><strong>${esc(year(cladeA.tmrcaMean))}</strong></div>
          </div>
          <div class="mrca-path-box">
            <div class="mini-kicker">Path from MRCA (${esc(div.mrca)}) &rarr; ${esc(cladeA.clade)}</div>
            <div class="mrca-path">${renderPathHtml(div.pathFromMrcaToA, cladeA.clade, div.mrca)}</div>
          </div>
        </div>

        <div class="card mrca-clade-card" style="border-top:3px solid ${esc(cladeB.color || '#0284c7')};">
          <div class="mrca-card-head">
            <div>
              <div class="mini-kicker">Lineage B</div>
              <h3><a href="./clade/${encodeURIComponent(cladeB.clade)}/">${esc(cladeB.clade)}</a></h3>
              ${cladeB.label && cladeB.label !== cladeB.clade ? `<div class="muted" style="font-size:0.82rem;">${esc(cladeB.label)}</div>` : ''}
            </div>
            <div class="mrca-card-links">
              <a class="btn-ghost" href="${esc(cladeB.discoverUrl || `https://discover.familytreedna.com/y-dna/${encodeURIComponent(cladeB.clade)}/story`)}" target="_blank" rel="noopener">Discover &nearr;</a>
              <a class="btn-ghost" href="${esc(yfullUrl(cladeB.clade))}" target="_blank" rel="noopener">YFull &nearr;</a>
            </div>
          </div>
          <div class="mrca-stat-row">
            <div><span>${esc(cfg.testersLabel)}</span><strong>${cladeB.testers.toLocaleString()}</strong></div>
            <div><span>Formed</span><strong>${esc(year(cladeB.formedMean))}</strong></div>
            <div><span>TMRCA</span><strong>${esc(year(cladeB.tmrcaMean))}</strong></div>
          </div>
          <div class="mrca-path-box">
            <div class="mini-kicker">Path from MRCA (${esc(div.mrca)}) &rarr; ${esc(cladeB.clade)}</div>
            <div class="mrca-path">${renderPathHtml(div.pathFromMrcaToB, cladeB.clade, div.mrca)}</div>
          </div>
        </div>
      </div>

      <div class="mrca-cols">
        <div class="card">
          <div class="card-head-row">
            <h3>Shared Ancient DNA Burials (${sharedBurials.length.toLocaleString()})</h3>
            <span class="badge-neutral">At or below ${esc(div.mrca)}</span>
          </div>
          ${
            sharedBurials.length
              ? `<p class="small-note" style="margin:0 0 0.5rem;">Oldest ${Math.min(8, sharedBurials.length)} of ${sharedBurials.length.toLocaleString()} burials carrying <code>${esc(div.mrca)}</code> or a descendant branch:</p>
                 <ul class="mrca-burials">${burialRows}</ul>`
              : `<p class="muted" style="margin:0;">${allBurials.length ? `No published ancient DNA burial in this atlas shares ${esc(div.mrca)} or a descendant line.` : 'Loading ancient burials…'}</p>`
          }
        </div>

        <div class="card">
          <div class="card-head-row">
            <h3>Side-by-Side Country Prevalence</h3>
            <span class="badge-neutral">${hasPrev ? 'Adjusted share (%)' : 'Tester counts'}</span>
          </div>
          ${geoScopeNote}
          ${
            mergedCountries.length
              ? `<div class="table-scroll" tabindex="0" role="region" aria-label="Side-by-side country prevalence">
                   <table class="data-table mrca-geo-table">
                     <thead><tr><th>Country</th><th>${esc(cladeA.clade)}</th><th>${esc(cladeB.clade)}</th></tr></thead>
                     <tbody>${countryRowsHtml}</tbody>
                   </table>
                 </div>`
              : `<p class="muted" style="margin:0;">No country breakdown available for this pair in this atlas.</p>`
          }
        </div>
      </div>
    `;

    outputEl.querySelectorAll<HTMLButtonElement>('.mrca-open-tree').forEach((btn) => {
      btn.addEventListener('click', () => cfg.onOpenClade?.(btn.dataset.clade!));
    });
    outputEl.querySelectorAll<HTMLButtonElement>('.mrca-burial-btn').forEach((btn) => {
      btn.addEventListener('click', () => cfg.onOpenBurial?.(btn.dataset.sample!, div.mrca));
    });

    const relText =
      div.relationship === 'SAME_CLADE'
        ? 'Identical branch'
        : div.relationship === 'A_IS_ANCESTOR'
          ? `${cladeA.clade} is direct ancestor of ${cladeB.clade}`
          : div.relationship === 'B_IS_ANCESTOR'
            ? `${cladeB.clade} is direct ancestor of ${cladeA.clade}`
            : 'Parallel branching';
    const shareUrl = `${window.location.origin}${window.location.pathname}?tab=compare&a=${encodeURIComponent(cladeA.clade)}&b=${encodeURIComponent(cladeB.clade)}`;
    lastSnapshot = {
      a: cladeA.clade,
      b: cladeB.clade,
      markdown: [
        `### ${cladeA.clade} vs ${cladeB.clade} — MRCA Comparison`,
        `- **MRCA:** ${div.mrca} (~${year(div.tmrcaMean)}${div.generations !== null ? `, ~${div.generations.toLocaleString()} gens` : ''})`,
        `- **Relationship:** ${relText} (${stepsA} + ${stepsB} steps below MRCA)`,
        `- **${cladeA.clade}:** ${cladeA.testers.toLocaleString()} ${cfg.testersLabel} · TMRCA ${year(cladeA.tmrcaMean)}`,
        `- **${cladeB.clade}:** ${cladeB.testers.toLocaleString()} ${cfg.testersLabel} · TMRCA ${year(cladeB.tmrcaMean)}`,
        `- **Shared ancient DNA burials:** ${sharedBurials.length.toLocaleString()} at or below ${div.mrca}`,
        `- **Interactive link:** ${shareUrl}`,
      ].join('\n'),
      data: {
        clade_a: { clade: cladeA.clade, testers: cladeA.testers, formed_mean: cladeA.formedMean, tmrca_mean: cladeA.tmrcaMean, path_from_mrca: div.pathFromMrcaToA },
        clade_b: { clade: cladeB.clade, testers: cladeB.testers, formed_mean: cladeB.formedMean, tmrca_mean: cladeB.tmrcaMean, path_from_mrca: div.pathFromMrcaToB },
        mrca: div.mrca,
        mrca_tmrca: div.tmrcaMean,
        estimated_generations: div.generations,
        relationship: div.relationship,
        tmrca_diff_yrs: div.tmrcaDiffYrs,
        shared_burials_count: sharedBurials.length,
        oldest_shared_burials: sharedBurials.slice(0, 10).map((b) => ({ code: b.code, name: b.name, haplogroup: b.haplogroup, year_mean: b.year_mean, country: b.country ?? null, site: b.site ?? null })),
        country_comparison: mergedCountries.map((x) => ({
          country: x.country,
          clade_a: x.ra ? { count: x.ra.count, prevalence_pct: x.ra.prevalencePct } : null,
          clade_b: x.rb ? { count: x.rb.count, prevalence_pct: x.rb.prevalencePct } : null,
        })),
      },
    };
  }

  rootEl.querySelectorAll<HTMLButtonElement>('.mrca-preset-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      currentRawA = btn.dataset.mrcaA || cfg.defaultA;
      currentRawB = btn.dataset.mrcaB || cfg.defaultB;
      inputA.value = currentRawA;
      inputB.value = currentRawB;
      suggestA.innerHTML = '';
      suggestB.innerHTML = '';
      render(true);
    });
  });

  swapBtn.addEventListener('click', () => {
    const tmp = currentRawA;
    currentRawA = currentRawB;
    currentRawB = tmp;
    inputA.value = currentRawA;
    inputB.value = currentRawB;
    suggestA.innerHTML = '';
    suggestB.innerHTML = '';
    render(true);
  });

  copyLinkBtn.addEventListener('click', () => {
    const resA = resolveInput(currentRawA);
    const resB = resolveInput(currentRawB);
    const aVal = resA.entry?.clade ?? (currentRawA.trim() || cfg.defaultA);
    const bVal = resB.entry?.clade ?? (currentRawB.trim() || cfg.defaultB);
    const url = `${window.location.origin}${window.location.pathname}?tab=compare&a=${encodeURIComponent(aVal)}&b=${encodeURIComponent(bVal)}`;
    void copyText(url, `Comparison link (${aVal} vs ${bVal}) copied`);
  });

  copyMdBtn.addEventListener('click', () => {
    if (!lastSnapshot) {
      showToast('Select two valid clades first.');
      return;
    }
    void copyText(lastSnapshot.markdown, `Copied summary (${lastSnapshot.a} vs ${lastSnapshot.b})`);
  });

  exportJsonBtn.addEventListener('click', () => {
    if (!lastSnapshot) {
      showToast('Select two valid clades first.');
      return;
    }
    downloadJson(
      `mrca-${lastSnapshot.a}-vs-${lastSnapshot.b}.json`,
      {
        atlas: cfg.atlasId,
        discoverVersion: 'aggregate',
        snapshotDate: new Date().toISOString().slice(0, 10),
        url: `${window.location.origin}${window.location.pathname}?tab=compare&a=${encodeURIComponent(lastSnapshot.a)}&b=${encodeURIComponent(lastSnapshot.b)}`,
        scope: `Two-clade MRCA comparison: ${lastSnapshot.a} vs ${lastSnapshot.b}`,
      },
      lastSnapshot.data,
      `Downloaded mrca-${lastSnapshot.a}-vs-${lastSnapshot.b}.json`,
    );
  });

  inputA.addEventListener('input', () => {
    currentRawA = inputA.value;
    renderSuggestions(currentRawA, suggestA, 'a');
    if (resolveInput(currentRawA).entry) render(true);
  });
  inputB.addEventListener('input', () => {
    currentRawB = inputB.value;
    renderSuggestions(currentRawB, suggestB, 'b');
    if (resolveInput(currentRawB).entry) render(true);
  });

  const commitFirstMatch = (input: HTMLInputElement, suggestEl: HTMLElement, side: 'a' | 'b') => {
    const resolved = resolveInput(input.value);
    if (resolved.entry) {
      render(true);
      return;
    }
    const { canonical } = resolveSnpAlias(input.value);
    const hit = matchClades(entries, canonical || input.value, 1)[0];
    if (hit) {
      if (side === 'a') currentRawA = hit.clade;
      else currentRawB = hit.clade;
      input.value = hit.clade;
      suggestEl.innerHTML = '';
      render(true);
    }
  };

  inputA.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      commitFirstMatch(inputA, suggestA, 'a');
    }
  });
  inputB.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      commitFirstMatch(inputB, suggestB, 'b');
    }
  });

  rebuildIndex();
  render(false);

  return {
    setPair(a: string, b: string, pushUrl = false) {
      currentRawA = a || cfg.defaultA;
      currentRawB = b || selectDefaultPartner(currentRawA, cfg.defaultA, cfg.defaultB);
      inputA.value = currentRawA;
      inputB.value = currentRawB;
      suggestA.innerHTML = '';
      suggestB.innerHTML = '';
      render(pushUrl);
    },
    getPair() {
      const resA = resolveInput(currentRawA);
      const resB = resolveInput(currentRawB);
      return {
        a: resA.entry?.clade ?? (currentRawA.trim() || cfg.defaultA),
        b: resB.entry?.clade ?? (currentRawB.trim() || cfg.defaultB),
      };
    },
    refresh() {
      rebuildIndex();
      render(false);
    },
  };
}
