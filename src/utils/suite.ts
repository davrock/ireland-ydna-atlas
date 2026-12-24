/**
 * SHARED ACROSS ALL FOUR ATLASES. Canonical copy: ydna-world-atlas. Run scripts/sync_suite.sh after editing.
 * Suite navigation, SNP search and the clade card, so every atlas answers "what does my SNP mean?" the same way.
 */
import { copyText, showToast, syncUrlState } from './atlasTools';
import { resolveSnpAlias, yfullUrl } from './editorialAtlas';
import {
  buildQuery,
  looksLikeSnp,
  matchClades,
  matchUniversalSearch,
  type AtlasId,
  type LineageSample,
  type UniversalSearchBurial,
  type UniversalSearchCountry,
} from './lineage';

const ATLASES: { id: AtlasId; slug: string; short: string; blurb: string }[] = [
  { id: 'world', slug: 'ydna-world-atlas', short: 'World', blurb: 'every major haplogroup' },
  { id: 'r1b', slug: 'r1b-macro-atlas', short: 'R1b', blurb: 'the main R1b branches' },
  { id: 'ireland', slug: 'ireland-ydna-atlas', short: 'Ireland', blurb: 'Irish counts and projects to join' },
  { id: 's1194', slug: 'r-s1194-atlas', short: 'R-S1194', blurb: 'every R-S1194 branch' },
];

export function esc(s: string): string {
  return s.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch] || ch);
}

export function year(y: number | null | undefined): string {
  if (y === null || y === undefined) return 'undated';
  return y < 0 ? `${Math.abs(y).toLocaleString()} BCE` : `${y.toLocaleString()} CE`;
}

function atlasUrl(id: AtlasId, clade: string | null, path: string[] = []): string {
  const a = ATLASES.find((x) => x.id === id)!;
  // Sibling-relative when served side by side (GitHub Pages or a local multi-site preview), absolute otherwise.
  const sideBySide = ATLASES.some((x) => window.location.pathname.includes(`/${x.slug}/`));
  const via = clade ? [...path].reverse().filter((c) => c !== clade).slice(0, 25) : [];
  return `${sideBySide ? '../' : 'https://davrock.github.io/'}${a.slug}/${buildQuery(null, clade, via)}`;
}

/** Whether another atlas could hold this clade, judged from its lineage. */
function covers(id: AtlasId, path: string[]): boolean {
  if (id === 'world' || id === 'ireland') return true;
  if (id === 's1194') return path.includes('R-S1194');
  return path.includes('R-M343') || path.includes('R-M269') || path.includes('R-L151') || path.includes('R-P312') || path.includes('R-L21') || path.includes('R-S1194');
}

let navCurrent: AtlasId = 'world';

/** Point the suite bar at the same clade in the other atlases. */
export function setSuiteClade(clade: string | null, path: string[] = []): void {
  const box = document.querySelector('.tier-crumbs');
  if (!box) return;
  box.innerHTML =
    '<span class="suite-label">Y-DNA Atlases</span>' +
    ATLASES.map((a) =>
      a.id === navCurrent
        ? `<span class="tier-current" aria-current="page">${a.short}</span>`
        : `<a class="tier-link" href="${esc(clade && covers(a.id, path) ? atlasUrl(a.id, clade, path) : atlasUrl(a.id, null))}">${a.short}</a>`,
    ).join('');
}

export function mountSuiteNav(current: AtlasId): void {
  navCurrent = current;
  setSuiteClade(null);
}

export interface CladeCardModel {
  clade: string;
  title?: string;
  region?: string;
  formed: number | null;
  tmrca: number | null;
  ci?: [number, number] | null;
  testers: number;
  testersLabel: string;
  extraStat?: { value: string; label: string };
  /** root -> leaf */
  path: string[];
  /** undefined = still loading, null = none */
  nearest?: { shared: string; samples: LineageSample[]; total: number } | null;
  countries: { of: string; rows: { country: string; pct: number; count: number }[] } | null;
  projects?: { name: string; url: string }[];
  actions: { label: string; run: () => void }[];
}

function lineageSentence(m: CladeCardModel): string {
  const bits: string[] = [];
  if (m.formed !== null) bits.push(`${m.clade} split from its parent line around ${year(m.formed)}.`);
  if (m.tmrca !== null) bits.push(`All tested men in it today descend from one man who lived around ${year(m.tmrca)}${m.ci ? ` (likely ${year(m.ci[0])} to ${year(m.ci[1])})` : ''}.`);
  if (m.formed !== null && m.tmrca !== null && m.tmrca - m.formed >= 600) {
    bits.push(`For the ${(m.tmrca - m.formed).toLocaleString()} years between, only one of its lines has living descendants who have tested, so the older date does not tell you when it reached a country.`);
  }
  return bits.join(' ');
}

function cardHtml(m: CladeCardModel, current: AtlasId, note: string, hasCompare = false): string {
  const tail = m.path.slice(-6);
  const chain = (p: string[]) => p.map((c) => (c === m.clade ? `<b>${esc(c)}</b>` : esc(c))).join(' <i>&rsaquo;</i> ');
  const maxPct = Math.max(...(m.countries?.rows.map((r) => r.pct) ?? []), 0.0001);
  const burials =
    m.nearest === undefined
      ? '<p class="cc-muted">Loading ancient burials&hellip;</p>'
      : m.nearest === null
        ? '<p class="cc-muted">No ancient burial in this atlas shares this lineage.</p>'
        : `<p class="cc-muted">${m.nearest.total.toLocaleString()} ${m.nearest.total === 1 ? 'burial shares' : 'burials share'} <code>${esc(m.nearest.shared)}</code> with this branch${m.nearest.total > m.nearest.samples.length ? `. The oldest ${m.nearest.samples.length}:` : ':'}</p>
           <ul class="cc-list">${m.nearest.samples.map((s) => `<li><b>${esc(s.name)}</b><span>${year(s.year_mean)}${s.country ? `, ${esc(s.country)}` : ''}</span></li>`).join('')}</ul>`;
  const others = ATLASES.filter((a) => a.id !== current && covers(a.id, m.path));
  return `
    <article class="clade-card" aria-labelledby="cc-title">
      <header class="cc-head">
        <div>
          <h2 id="cc-title" tabindex="-1">${esc(m.title || m.clade)}</h2>
          ${m.region ? `<p class="cc-muted">${esc(m.region)}</p>` : ''}
        </div>
        <button type="button" class="btn-subtle" data-cc="close" aria-label="Close clade card">&times;</button>
      </header>
      ${note ? `<p class="cc-note">${note}</p>` : ''}
      <p class="cc-lead">${esc(lineageSentence(m))}</p>
      <dl class="cc-stats">
        <div><dt>${esc(m.testersLabel)}</dt><dd>${m.testers.toLocaleString()}</dd></div>
        ${m.extraStat ? `<div><dt>${esc(m.extraStat.label)}</dt><dd>${esc(m.extraStat.value)}</dd></div>` : ''}
        <div><dt>Shared ancestor</dt><dd>${year(m.tmrca)}</dd></div>
      </dl>
      <div class="cc-path"><span class="cc-muted">Lineage</span> ${tail.length < m.path.length ? '&hellip; <i>&rsaquo;</i> ' : ''}${chain(tail)}
        ${tail.length < m.path.length ? `<details><summary>Show all ${m.path.length} steps</summary><div>${chain(m.path)}</div></details>` : ''}
      </div>
      <div class="cc-cols">
        <section><h3>Closest ancient burials</h3>${burials}</section>
        ${
          m.countries && m.countries.rows.length
            ? `<section><h3>Where ${esc(m.countries.of)} is most common</h3><p class="cc-muted">Share of each country's FTDNA testers</p>
               <ul class="cc-bars">${m.countries.rows.map((r) => `<li><span>${esc(r.country)}</span><span class="cc-bar"><i style="width:${((100 * r.pct) / maxPct).toFixed(1)}%"></i></span><span>${r.pct >= 1 ? r.pct.toFixed(1) : r.pct.toFixed(2)}%</span></li>`).join('')}</ul></section>`
            : ''
        }
        ${
          m.projects?.length
            ? `<section><h3>Projects to join</h3><ul class="cc-list">${m.projects.map((p) => `<li><a href="${esc(p.url)}" target="_blank" rel="noopener">${esc(p.name)}</a></li>`).join('')}</ul></section>`
            : ''
        }
      </div>
      <div class="cc-actions">
        ${m.actions.map((a, i) => `<button type="button" class="${i === 0 ? 'btn-primary' : 'btn-secondary'}" data-cc-act="${i}">${esc(a.label)}</button>`).join('')}
        ${hasCompare ? `<button type="button" class="btn-secondary" data-cc="compare">Compare MRCA</button>` : ''}
        <a class="btn-secondary" href="./clade/${encodeURIComponent(m.clade)}/">Full clade page</a>
        <button type="button" class="btn-secondary" data-cc="share">Copy link</button>
        <button type="button" class="btn-secondary" data-cc="image">Save as image</button>
      </div>
      <p class="cc-more">
        ${others.length ? `See it in: ${others.map((a) => `<a href="${esc(atlasUrl(a.id, m.clade, m.path))}">${a.short} atlas</a> <span class="cc-muted">(${a.blurb})</span>`).join(' &middot; ')}<br />` : ''}
        Elsewhere: <a href="https://discover.familytreedna.com/y-dna/${encodeURIComponent(m.clade)}/story" target="_blank" rel="noopener">FTDNA Discover</a> &middot;
        <a href="${esc(yfullUrl(m.clade))}" target="_blank" rel="noopener">YFull</a>
      </p>
    </article>`;
}

function notFoundHtml(query: string, current: AtlasId, scope: string, canonical: string | null, examples: string[]): string {
  const ex = examples.map((e) => `<button type="button" class="example-chip" data-pick="${esc(e)}">${esc(e)}</button>`).join(' ');
  if (!canonical && !looksLikeSnp(query)) {
    return `<div class="clade-card"><p class="cc-lead"><b>&ldquo;${esc(query)}&rdquo; isn't a branch name.</b> Search by haplogroup or SNP, such as R-M222. It is shown on your FamilyTreeDNA dashboard. Surnames are not indexed, because these atlases hold no personal data.</p><p>Try: ${ex}</p></div>`;
  }
  const term = canonical || query.toUpperCase();
  const others = ATLASES.filter((a) => a.id !== current && a.id !== 's1194');
  return `<div class="clade-card"><p class="cc-lead"><b>${esc(term)} isn't in this atlas.</b> ${esc(scope)}</p>
    <p>Look it up in: ${others.map((a) => `<a href="${esc(atlasUrl(a.id, term))}">${a.short} atlas</a>`).join(' &middot; ')}${/^[A-Z]+-/.test(term) ? ` &middot; <a href="https://discover.familytreedna.com/y-dna/${encodeURIComponent(term)}/story" target="_blank" rel="noopener">FTDNA Discover</a>` : ''}</p>
    <p>Or try: ${ex}</p></div>`;
}

export interface SearchOptions<T extends { clade: string }> {
  current: AtlasId;
  clades: T[];
  testersOf: (c: T) => number;
  model: (c: T) => CladeCardModel;
  scope: string;
  examples: string[];
  /** Pool for "Surprise me". */
  surprise: string[];
  getBurials?: () => UniversalSearchBurial[];
  getCountries?: () => UniversalSearchCountry[];
  onSelectBurial?: (code: string) => void;
  onSelectCountry?: (country: UniversalSearchCountry) => void;
  onCompare?: (clade: string) => void;
}

export interface CladeSearch {
  /** Open the card. Falls back through `via` when the clade itself is not in this atlas. */
  open: (clade: string, via?: string[]) => boolean;
  close: () => void;
  /** Re-render the open card or search results, e.g. once burials have loaded. */
  refresh: () => void;
}

type ListItem<T extends { clade: string }> =
  | { kind: 'clade'; item: T; aliasNote: string }
  | { kind: 'burial'; item: UniversalSearchBurial }
  | { kind: 'country'; item: UniversalSearchCountry };

export function initCladeSearch<T extends { clade: string }>(o: SearchOptions<T>): CladeSearch {
  const input = document.getElementById('atlas-lookup-input') as HTMLInputElement;
  const box = document.getElementById('atlas-lookup-results')!;
  let matches: T[] = [];
  let listItems: ListItem<T>[] = [];
  let viewMode: 'none' | 'list' | 'card' = 'none';
  let idx = 0;
  let activeOpt = 0;
  let note = '';

  input.placeholder = 'Search SNPs (R-M222), burials (I2565, Rathlin), cultures (Bell Beaker), or countries…';
  input.setAttribute('aria-autocomplete', 'list');
  input.setAttribute('aria-controls', 'atlas-lookup-results');
  if (input.parentElement && !input.parentElement.classList.contains('search-input-wrap')) {
    const wrap = document.createElement('div');
    wrap.className = 'search-input-wrap';
    input.parentElement.insertBefore(wrap, input);
    wrap.appendChild(input);
    const kbd = document.createElement('span');
    kbd.className = 'search-kbd-hint';
    kbd.setAttribute('aria-hidden', 'true');
    kbd.innerHTML = '<kbd>/</kbd> <kbd>⌘K</kbd>';
    wrap.appendChild(kbd);
  }

  function renderCard(): void {
    const c = matches[idx];
    if (!c) return;
    viewMode = 'card';
    box.removeAttribute('role');
    input.removeAttribute('aria-activedescendant');
    const m = o.model(c);
    const picks =
      matches.length > 1
        ? `<div class="lookup-picks" role="group" aria-label="Matching branches">${matches.map((x, i) => `<button type="button" class="lookup-pick-btn ${i === idx ? 'active' : ''}" aria-pressed="${i === idx}" data-i="${i}">${esc(x.clade)} (${o.testersOf(x).toLocaleString()})</button>`).join('')}</div>`
        : '';
    box.innerHTML = picks + cardHtml(m, o.current, note, Boolean(o.onCompare));
    box.hidden = false;
    setSuiteClade(m.clade, m.path);
    box.querySelectorAll<HTMLButtonElement>('[data-i]').forEach((b) =>
      b.addEventListener('click', () => {
        idx = Number(b.dataset.i);
        note = '';
        renderCard();
      }),
    );
    box.querySelectorAll<HTMLButtonElement>('[data-cc-act]').forEach((b) =>
      b.addEventListener('click', () => {
        close();
        m.actions[Number(b.dataset.ccAct)].run();
      }),
    );
    box.querySelector('[data-cc="compare"]')?.addEventListener('click', () => {
      close();
      o.onCompare?.(m.clade);
    });
    box.querySelector('[data-cc="close"]')?.addEventListener('click', () => {
      close();
      input.focus();
    });
    box.querySelector('[data-cc="share"]')?.addEventListener('click', () => {
      const url = window.location.origin + window.location.pathname + buildQuery(null, m.clade);
      void copyText(url, `Link to ${m.clade} copied`);
    });
    box.querySelector('[data-cc="image"]')?.addEventListener('click', () => void saveCardImage(m));
  }

  function updateActiveOption(): void {
    const opts = box.querySelectorAll<HTMLElement>('[role="option"]');
    opts.forEach((el, i) => {
      const sel = i === activeOpt;
      el.setAttribute('aria-selected', String(sel));
      if (sel) {
        input.setAttribute('aria-activedescendant', el.id);
        el.scrollIntoView({ block: 'nearest' });
      }
    });
  }

  function activateOption(pos: number): void {
    const item = listItems[pos];
    if (!item) return;
    if (item.kind === 'clade') {
      matches = [item.item];
      idx = 0;
      note = item.aliasNote;
      input.value = item.item.clade;
      renderCard();
      syncUrlState(null, item.item.clade);
      focusCard();
    } else if (item.kind === 'burial') {
      close();
      o.onSelectBurial?.(item.item.code);
    } else if (item.kind === 'country') {
      close();
      o.onSelectCountry?.(item.item);
    }
  }

  function renderListbox(
    res: { clades: T[]; burials: UniversalSearchBurial[]; countries: UniversalSearchCountry[] },
    aliasNote: string,
  ): void {
    viewMode = 'list';
    listItems = [];
    const sections: string[] = [];

    if (res.clades.length) {
      const rows = res.clades
        .map((c) => {
          const i = listItems.length;
          listItems.push({ kind: 'clade', item: c, aliasNote: i === 0 ? aliasNote : '' });
          const cls = i === activeOpt ? 'usearch-opt' : 'usearch-opt';
          return `<button type="button" role="option" id="usearch-opt-${i}" class="${cls}" aria-selected="${i === activeOpt}" data-opt="${i}">
            <span class="usearch-main"><strong>${esc(c.clade)}</strong>${i === 0 && aliasNote ? ` <span class="usearch-alias">${aliasNote}</span>` : ''}</span>
            <span class="usearch-meta">${o.testersOf(c).toLocaleString()} tested</span>
          </button>`;
        })
        .join('');
      sections.push(`<div class="usearch-group"><div class="usearch-cat">Y-DNA Clades (${res.clades.length})</div>${rows}</div>`);
    }

    if (res.burials.length) {
      const rows = res.burials
        .map((b) => {
          const i = listItems.length;
          listItems.push({ kind: 'burial', item: b });
          const sub = [year(b.year_mean), b.site || '', b.country || '', b.culture || ''].filter(Boolean).join(' · ');
          return `<button type="button" role="option" id="usearch-opt-${i}" class="usearch-opt" aria-selected="${i === activeOpt}" data-opt="${i}">
            <span class="usearch-main"><strong>${esc(b.name)}</strong> <code>${esc(b.code)}</code> &middot; <code>${esc(b.haplogroup)}</code></span>
            <span class="usearch-meta">${esc(sub)}</span>
          </button>`;
        })
        .join('');
      sections.push(`<div class="usearch-group"><div class="usearch-cat">Ancient DNA Burials (${res.burials.length})</div>${rows}</div>`);
    }

    if (res.countries.length) {
      const rows = res.countries
        .map((g) => {
          const i = listItems.length;
          listItems.push({ kind: 'country', item: g });
          const meta = [g.topClade ? `Top: ${g.topClade}` : '', g.testers ? `${g.testers.toLocaleString()} kits` : '']
            .filter(Boolean)
            .join(' · ');
          return `<button type="button" role="option" id="usearch-opt-${i}" class="usearch-opt" aria-selected="${i === activeOpt}" data-opt="${i}">
            <span class="usearch-main"><strong>${esc(g.country)}</strong></span>
            <span class="usearch-meta">${esc(meta || 'View country prevalence')}</span>
          </button>`;
        })
        .join('');
      sections.push(`<div class="usearch-group"><div class="usearch-cat">Countries (${res.countries.length})</div>${rows}</div>`);
    }

    box.setAttribute('role', 'listbox');
    box.setAttribute('aria-label', 'Universal search results');
    box.innerHTML = `<div class="usearch-box">${sections.join('')}<div class="usearch-foot"><span><kbd>&uarr;</kbd><kbd>&darr;</kbd> navigate &middot; <kbd>Enter</kbd> open &middot; <kbd>Esc</kbd> close</span></div></div>`;
    box.hidden = false;
    updateActiveOption();
    box.querySelectorAll<HTMLButtonElement>('[data-opt]').forEach((b) => {
      b.addEventListener('click', () => activateOption(Number(b.dataset.opt)));
    });
  }

  function search(raw: string): void {
    const q = raw.trim();
    idx = 0;
    activeOpt = 0;
    note = '';
    if (!q) {
      matches = [];
      listItems = [];
      viewMode = 'none';
      box.hidden = true;
      box.removeAttribute('role');
      input.removeAttribute('aria-activedescendant');
      return;
    }
    const alias = resolveSnpAlias(q);
    const aliasNote = alias.aliasUsed ? `${esc(alias.aliasUsed)} is another name for <b>${esc(alias.canonical!)}</b>.` : '';
    const burials = o.getBurials ? o.getBurials() : [];
    const countries = o.getCountries ? o.getCountries() : [];
    const universal = matchUniversalSearch(q, o.clades, burials, countries, alias.canonical);
    if (alias.aliasUsed && universal.clades.length) {
      universal.clades = universal.clades.slice(0, 1);
    }

    const totalHits = universal.clades.length + universal.burials.length + universal.countries.length;
    if (universal.clades.length === 1 && universal.burials.length === 0 && universal.countries.length === 0) {
      matches = universal.clades;
      note = aliasNote;
      renderCard();
      return;
    }
    if (totalHits > 0) {
      matches = universal.clades;
      renderListbox(universal, aliasNote);
      return;
    }

    viewMode = 'none';
    listItems = [];
    box.removeAttribute('role');
    input.removeAttribute('aria-activedescendant');
    box.innerHTML = notFoundHtml(q, o.current, o.scope, alias.canonical, o.examples);
    box.hidden = false;
    box.querySelectorAll<HTMLButtonElement>('[data-pick]').forEach((b) => b.addEventListener('click', () => commit(b.dataset.pick!)));
  }

  function close(): void {
    viewMode = 'none';
    listItems = [];
    box.hidden = true;
    box.innerHTML = '';
    box.removeAttribute('role');
    input.removeAttribute('aria-activedescendant');
    matches = [];
    input.value = '';
  }

  function focusCard(): void {
    const h = document.getElementById('cc-title');
    h?.focus({ preventScroll: true });
    input.scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }

  function commit(q: string): void {
    input.value = q;
    const alias = resolveSnpAlias(q.trim());
    const cladeHits = matchClades(o.clades, alias.canonical || q.trim());
    if (cladeHits.length) {
      matches = alias.aliasUsed ? cladeHits.slice(0, 1) : cladeHits;
      idx = 0;
      note = alias.aliasUsed ? `${esc(alias.aliasUsed)} is another name for <b>${esc(alias.canonical!)}</b>.` : '';
      renderCard();
      syncUrlState(null, matches[0].clade);
      focusCard();
      return;
    }
    search(q);
  }

  input.addEventListener('input', () => search(input.value));
  input.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') {
      close();
      return;
    }
    if (viewMode === 'list' && listItems.length > 0) {
      if (ev.key === 'ArrowDown') {
        ev.preventDefault();
        activeOpt = (activeOpt + 1) % listItems.length;
        updateActiveOption();
        return;
      }
      if (ev.key === 'ArrowUp') {
        ev.preventDefault();
        activeOpt = (activeOpt - 1 + listItems.length) % listItems.length;
        updateActiveOption();
        return;
      }
      if (ev.key === 'Enter') {
        ev.preventDefault();
        activateOption(activeOpt);
        return;
      }
    } else if (ev.key === 'Enter' && input.value.trim()) {
      ev.preventDefault();
      if (matches[idx]) {
        syncUrlState(null, matches[idx].clade);
        focusCard();
      } else commit(input.value);
    }
  });
  document.querySelectorAll<HTMLButtonElement>('.suite-hero [data-try]').forEach((b) => b.addEventListener('click', () => commit(b.dataset.try!)));
  document.getElementById('surprise-btn')?.addEventListener('click', () => {
    const pool = o.surprise.filter((c) => o.clades.some((x) => x.clade === c) && c !== matches[idx]?.clade);
    if (pool.length) commit(pool[Math.floor(Math.random() * pool.length)]);
  });

  return {
    open(clade, via = []) {
      const canonical = resolveSnpAlias(clade).canonical || clade;
      for (const [i, c] of [canonical, ...via].entries()) {
        const hit = o.clades.find((x) => x.clade.toLowerCase() === c.toLowerCase());
        if (!hit) continue;
        input.value = hit.clade;
        matches = [hit];
        idx = 0;
        note = i > 0 ? `<b>${esc(clade)}</b> is too small to be mapped in this atlas, so this is its closest mapped ancestor.` : '';
        renderCard();
        return true;
      }
      input.value = clade;
      search(clade);
      return matches.length > 0;
    },
    close,
    refresh() {
      if (box.hidden) return;
      if (viewMode === 'card' && matches[idx]) renderCard();
      else if (input.value.trim()) search(input.value);
    },
  };
}

/** 1200x630 PNG drawn locally: the right shape for a forum post or social share. Nothing leaves the browser. */
async function saveCardImage(m: CladeCardModel): Promise<void> {
  const cv = document.createElement('canvas');
  cv.width = 1200;
  cv.height = 630;
  const g = cv.getContext('2d');
  if (!g) return showToast('This browser cannot create the image.');
  const text = (s: string, x: number, y: number, font: string, fill: string, maxW = 1080) => {
    g.font = font;
    g.fillStyle = fill;
    let t = s;
    while (g.measureText(t).width > maxW && t.length > 4) t = `${t.slice(0, -2).trimEnd()}…`.replace('……', '…');
    g.fillText(t, x, y);
  };
  const sans = 'system-ui, sans-serif';
  g.fillStyle = '#f7f5f0';
  g.fillRect(0, 0, 1200, 630);
  g.fillStyle = '#2b4c7e';
  g.fillRect(0, 0, 1200, 12);
  text('Y-DNA branch', 60, 78, `600 24px ${sans}`, '#5a6672');
  text(m.title || m.clade, 60, 150, '700 64px Georgia, serif', '#1f2933');
  if (m.region) text(m.region, 60, 192, `26px ${sans}`, '#52606d');
  const stats: [string, string][] = [
    [year(m.tmrca), 'Shared ancestor lived'],
    [m.testers.toLocaleString(), m.testersLabel],
    m.extraStat ? [m.extraStat.value, m.extraStat.label] : [year(m.formed), 'Branch formed'],
  ];
  stats.forEach(([v, l], i) => {
    text(v, 60 + i * 370, 290, `700 44px ${sans}`, '#2b4c7e', 340);
    text(l, 60 + i * 370, 326, `22px ${sans}`, '#5a6672', 340);
  });
  text(m.path.slice(-6).join('  ›  '), 60, 400, '24px ui-monospace, monospace', '#1f2933');
  const s = m.nearest?.samples[0];
  if (s) {
    text(`Oldest burial sharing ${m.nearest!.shared}`, 60, 462, `22px ${sans}`, '#5a6672');
    text(`${s.name}, ${year(s.year_mean)}${s.country ? `, ${s.country}` : ''}`, 60, 498, `600 28px ${sans}`, '#1f2933');
  }
  const here = window.location.host + window.location.pathname.replace(/\/(index\.html)?$/, '');
  text(`${here}  ·  Data: FTDNA Discover and published ancient DNA`, 60, 588, `20px ${sans}`, '#5a6672');
  const blob = await new Promise<Blob | null>((r) => cv.toBlob(r, 'image/png'));
  if (!blob) return showToast('The image could not be created.');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${m.clade}-y-dna-card.png`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  showToast('Image saved');
}
