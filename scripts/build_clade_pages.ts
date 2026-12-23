/**
 * Writes dist/clade/<CLADE>/index.html for every branch with at least MIN_TESTERS Irish-line testers, an A-Z index and
 * a sitemap. Plain HTML with no script, so search engines and forum link previews can read it.
 * Aggregate figures only: everything comes from public/data/ireland-ydna-atlas.json, which passes the zero-PII gate.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import type { IrelandAtlasData, LookupClade } from '../src/types.ts';
import { findNearestBurials } from '../src/utils/lineage.ts';
import { buildPaths, cladeNickname } from '../src/utils/paths.ts';

const MIN_TESTERS = 25;
const SITE = 'https://davrock.github.io/ireland-ydna-atlas';
const data = JSON.parse(readFileSync('public/data/ireland-ydna-atlas.json', 'utf8')) as IrelandAtlasData;
const paths = buildPaths(data.lookup);
// Branches older than the split of the major haplogroups say nothing specific about Ireland.
const pages = data.lookup
  .filter((c) => c.ie_count >= MIN_TESTERS && (c.tmrca_mean ?? 0) > -40000)
  .sort((a, b) => a.clade.localeCompare(b.clade, 'en', { numeric: true }));
const hasPage = new Set(pages.map((c) => c.clade));

const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]!);
const yr = (y: number | null) => (y === null ? 'undated' : y < 0 ? `${Math.abs(y).toLocaleString('en')} BCE` : `${y.toLocaleString('en')} CE`);
const pct = (p: number) => `${p >= 1 ? p.toFixed(1) : p >= 0.01 ? p.toFixed(2) : '<0.01'}%`;
const link = (c: string) => (hasPage.has(c) ? `<a href="../${c}/">${esc(c)}</a>` : esc(c));

const css = `:root{color-scheme:light dark;--bg:#f7f5f0;--fg:#1f2933;--soft:#5a6672;--line:#d9d4c8;--a:#1f5e46;--bar:#1f7a58}
@media(prefers-color-scheme:dark){:root{--bg:#16181d;--fg:#e6e2da;--soft:#a6a39b;--line:#3e4554;--a:#7fd1ae;--bar:#3f9c78}}
body{margin:0;background:var(--bg);color:var(--fg);font:1rem/1.6 system-ui,sans-serif}main,nav,footer{max-width:720px;margin:auto;padding:1rem 1.25rem}
h1{font:700 2rem/1.2 Georgia,serif;margin:.5rem 0}h2{font:700 1.2rem Georgia,serif;margin:1.8rem 0 .4rem}a{color:var(--a)}.s{color:var(--soft)}
table{border-collapse:collapse;width:100%}td,th{text-align:left;padding:.4rem .5rem .4rem 0;border-bottom:1px solid var(--line)}td:nth-child(n+2),th:nth-child(n+2){text-align:right}
.p{overflow-wrap:anywhere}.b{display:inline-block;background:var(--a);color:var(--bg);padding:.65rem 1.1rem;border-radius:8px;text-decoration:none;font-weight:600;margin:.8rem 0}
ul{padding-left:1.2rem}.c{columns:9rem;list-style:none;padding:0}.c a{display:inline-block;padding:.15rem 0}footer{font-size:.85rem;color:var(--soft);border-top:1px solid var(--line);margin-top:2rem}`;

function shell(title: string, desc: string, path: string, body: string, up: string): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><meta name="description" content="${esc(desc)}"><link rel="canonical" href="${SITE}/${path}"><meta property="og:type" content="article"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${SITE}/${path}"><meta property="og:image" content="${SITE}/og.png"><meta name="twitter:card" content="summary_large_image"><style>${css}</style></head><body>
<nav><a href="${up}">Ireland Y-DNA Atlas</a>${path === 'clade/' ? '' : ' &rsaquo; <a href="../">All branches</a>'}</nav><main>${body}</main>
<footer>Snapshot of FTDNA Discover ${esc(data.meta.discover_tree_version)}. Counts are men who took an SNP test and reported an Irish paternal line, not a random sample of Ireland. Dates are estimates. Aggregate data only, with no personal records. Independent project, not affiliated with FamilyTreeDNA.</footer></body></html>`;
}

function page(c: LookupClade): string {
  const nick = cladeNickname(c.label);
  const path = paths.get(c.clade) ?? [c.clade];
  const near = findNearestBurials(path, data.ancient.geocoded, (k) => paths.get(k), 5);
  const kids = pages.filter((x) => x.parent === c.clade);
  const countries = c.countries.filter((r) => r.count > 0).sort((a, b) => (b.prevalence_pct ?? 0) - (a.prevalence_pct ?? 0)).slice(0, 8);
  const ci = c.tmrca_oldest !== null && c.tmrca_youngest !== null ? ` (likely ${yr(c.tmrca_oldest)} to ${yr(c.tmrca_youngest)})` : '';
  const gap = c.bottleneck_yrs ?? 0;
  const desc = `${c.clade}${nick ? ` (${nick})` : ''}: ${c.ie_count.toLocaleString('en')} tested men with Irish lines, shared ancestor around ${yr(c.tmrca_mean)}, closest ancient burials and FTDNA projects.`;
  const body = `<h1>${esc(c.clade)} in Ireland</h1>${nick ? `<p class="s">${esc(nick)}</p>` : ''}
<p><strong>${c.ie_count.toLocaleString('en')}</strong> of ${data.meta.ie_total_testers.toLocaleString('en')} SNP-tested men with Irish paternal lines belong to ${esc(c.clade)} (${pct(c.ie_pct)}). Worldwide it has ${c.global_testers.toLocaleString('en')} testers.</p>
<a class="b" href="../../?clade=${encodeURIComponent(c.clade)}">Open ${esc(c.clade)} in the interactive atlas</a>
<h2>How old is ${esc(c.clade)}?</h2><p>It split from its parent line around ${yr(c.formed_mean)}. All tested men in it today descend from one man who lived around ${yr(c.tmrca_mean)}${ci}.</p>
${gap >= 600 ? `<p>That leaves a gap of ${gap.toLocaleString('en')} years with only one surviving tested line, so the older date does not show when the branch reached Ireland.</p>` : ''}
<h2>Where is it most common?</h2><table><tr><th>Country</th><th>Men tested</th><th>Share of country's testers</th></tr>${countries.map((r) => `<tr><td>${esc(r.country)}</td><td>${r.count.toLocaleString('en')}</td><td>${pct(r.prevalence_pct ?? 0)}</td></tr>`).join('')}</table>
${near ? `<h2>Closest ancient burials</h2><p>${near.total.toLocaleString('en')} mapped ${near.total === 1 ? 'burial' : 'burials'} in Ireland and the North Atlantic ${near.total === 1 ? 'shares' : 'share'} ${link(near.shared)} with this branch.${near.total > near.samples.length ? ` The oldest ${near.samples.length}:` : ''}</p><ul>${near.samples.map((s) => `<li>${esc(s.name)}, ${yr(s.year_mean)}, ${esc(s.site)}, ${esc(s.country)}</li>`).join('')}</ul>` : ''}
<h2>Lineage</h2><p class="p">${path.map((x) => (x === c.clade ? `<strong>${esc(x)}</strong>` : link(x))).join(' &rsaquo; ')}</p>
${kids.length ? `<h2>Branches below it</h2><ul class="c">${kids.map((k) => `<li>${link(k.clade)}</li>`).join('')}</ul>` : ''}
${c.projects.length ? `<h2>FTDNA projects to join</h2><ul>${c.projects.map((p) => `<li><a href="${esc(p.url)}" rel="noopener">${esc(p.name)}</a></li>`).join('')}</ul>` : ''}`;
  return shell(`${c.clade} in Ireland${nick ? ` (${nick})` : ''}: age, origins and matches`, desc, `clade/${c.clade}/`, body, '../../');
}

for (const c of pages) {
  if (!/^[A-Za-z0-9_-]+$/.test(c.clade)) throw new Error(`Unsafe clade name for a path: ${c.clade}`);
  mkdirSync(`dist/clade/${c.clade}`, { recursive: true });
  writeFileSync(`dist/clade/${c.clade}/index.html`, page(c));
}
const groups = Map.groupBy(pages, (c) => c.clade.split('-')[0]);
writeFileSync(
  'dist/clade/index.html',
  shell('Irish Y-DNA branches A to Z', `Browse ${pages.length} Y-DNA branches found in Ireland, with ages, countries, ancient burials and projects.`, 'clade/',
    `<h1>Irish Y-DNA branches</h1><p>${pages.length} branches with at least ${MIN_TESTERS} tested men who report an Irish paternal line.</p>${[...groups].map(([g, cs]) => `<h2>${esc(g)}</h2><ul class="c">${cs.map((c) => `<li><a href="${c.clade}/">${esc(c.clade)}</a></li>`).join('')}</ul>`).join('')}`, '../'),
);
const day = data.meta.generated_at_utc.slice(0, 10);
writeFileSync('dist/sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${['', 'clade/', ...pages.map((c) => `clade/${c.clade}/`)].map((u) => `<url><loc>${SITE}/${u}</loc><lastmod>${day}</lastmod></url>`).join('\n')}\n</urlset>\n`);
console.log(`Wrote ${pages.length} clade pages, the A-Z index and sitemap.xml`);
