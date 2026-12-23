# Ireland Y-DNA Landscape & Subclade Router

**Live Interactive Atlas:** https://davrock.github.io/ireland-ydna-atlas/

An open, aggregate, **GDPR-clean** companion for the **Ireland yDNA** (`ireland-heritage`) community summarizing all **22,459 Ireland-EKA SNP-tested men** on FTDNA Discover (`v2026.11.29`) across **1,131 clades**, **26 curated FTDNA group projects**, and **695 geocoded ancient burials** (45 in Ireland).

## Key Features
1. **Ireland Composition & Non-L21 Breakdown:** Decomposes all 22,459 Ireland-EKA testers into R-L21 (`56.92%` raw / `62.84%` resolved), Confirmed Non-L21 R1b (`14.13%` / `15.60%`), Non-R1b (`19.53%` / `21.56%`), and Unrefined Basal R1b (`9.42%`) — showing that **37.16% of resolved Irish lines are Non-L21**.
2. **Subclade & Project Router ("Where Do I Belong?"):** Searchable SNP index showing ancestor chains, Formed vs. TMRCA bottleneck cautions, normalized country prevalence bars, and direct links to matching FTDNA projects — plus a quick timeout-free guide for searching Ireland yDNA's 12,000-member results table.
3. **Zoomable Family Tree Wheel:** Sunburst of the Irish tree sized by Irish-line testers, one ring per split (single-line steps are folded into the branch below), with breadcrumb, quick zoom, drill-down buttons, colour by major branch, TMRCA era or bottleneck length, and a bottleneck-vs-size scatter. Link with `?tab=tree&clade=R-M222` (the siblings' `?tab=phylo` also works).
4. **12-Nation Enrichment Matrix:** Side-by-side comparison of Ireland, Britain, Scandinavia, and Continental Europe using Discover per-country tester denominators.
5. **Ireland & North Atlantic Ancient DNA Map:** Timeline map of 695 published ancient burials (45 in Ireland) with two levels of filter (lineage group, then branch, each with burial counts), zoom readout, and a searchable catalog.
6. **Diversification Waves & Starbursts:** Lineage-Through-Time comparison of R-L21 vs. Non-L21 R1b vs. Non-R1b branching pulses (`3000 BCE → 1500 CE`), plus top Irish starbursts and sleeper bottlenecks.

## Build & Verification

```bash
npm install
python3 scripts/verify_atlas_data.py
npm run build
```

## The four atlases

They share one search box, clade card and link format, so a branch carries over when you switch.

- **World:** https://davrock.github.io/ydna-world-atlas/
- **R1b:** https://davrock.github.io/r1b-macro-atlas/
- **Ireland:** https://davrock.github.io/ireland-ydna-atlas/
- **R-S1194:** https://davrock.github.io/r-s1194-atlas/

Link to any branch with `?clade=R-M222`, or to a tab with `?tab=ancient&clade=R-U106`.

## Shared code

`src/suite.css`, `src/utils/{suite,atlasTools,editorialAtlas,lineage}.ts`, `scripts/{split_data,clade_pages_core}.ts` and `tests/{lineage,clade_pages}.test.ts` are the same in all four repos. Edit them in `ydna-world-atlas`, then run `scripts/sync_suite.sh` there (`--check` reports differences). Run the unit tests with `npm test`.

`npm run build` also writes a rich static atlas page for every subclade in the dataset (**1,131** branches under `dist/clade/`), an A–Z directory with quick filtering, and `dist/sitemap.xml`.

## Privacy, Attribution & Non-Affiliation

- **Zero member PII (EU GDPR-clean):** `public/data/ireland-ydna-atlas.json` contains **only** aggregate clade counts and published ancient DNA records — zero kit IDs, zero surnames, zero emails, and zero scraping of Ireland yDNA project tables. Verified automatically by `scripts/verify_atlas_data.py`.
- **Non-Affiliation & Attribution:** Independent, non-commercial community visualization — not affiliated with, sponsored by, or endorsed by FamilyTreeDNA / Gene by Gene, Ltd. All haplotree branch names, age estimates, and aggregate totals are credited to FamilyTreeDNA Discover.
- **Immediate Takedown Policy:** Any removal or modification request from FamilyTreeDNA / Gene by Gene, Ltd. will be honored immediately.
