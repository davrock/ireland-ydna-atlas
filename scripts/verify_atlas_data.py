#!/usr/bin/env python3
"""
Automated integrity & EU GDPR zero-PII verification gate for public/data/ireland-ydna-atlas.json.
"""
import json
import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ATLAS_PATH = os.path.join(ROOT, "public", "data", "ireland-ydna-atlas.json")


def main():
    with open(ATLAS_PATH, "r", encoding="utf-8") as f:
        raw = f.read()
    d = json.loads(raw)
    meta = d["meta"]

    # 1. Core counts & monotonic hierarchy
    assert meta["ie_total_testers"] >= 20000, f"Low Ireland total: {meta['ie_total_testers']}"
    assert meta["discover_tree_version"].startswith("2026."), f"Bad version: {meta['discover_tree_version']}"
    assert meta["r1b_ie_testers"] >= meta["l21_ie_testers"] + meta["non_l21_r1b_ie_testers"], "R1b hierarchy broken!"
    assert meta["resolved_total_ie"] > 15000, f"Low resolved total: {meta['resolved_total_ie']}"
    assert meta["l21_ie_testers"] + meta["non_l21_r1b_ie_testers"] + meta["non_r1b_ie_testers"] == meta["resolved_total_ie"]

    # 2. Composition & lookup sanity
    assert len(d["composition"]["top_summary"]) == 4
    assert len(d["composition"]["non_l21_breakdown"]) >= 12
    assert len(d["lookup"]) >= 100, f"Too few lookup clades: {len(d['lookup'])}"
    lookup_map = {x["clade"]: x for x in d["lookup"]}
    for req in ("R-L21", "R-U106", "R-DF27", "R-U152", "R-S1194", "I-M253", "I-M223", "R-FT60493", "R-BY34053"):
        assert req in lookup_map, f"Missing required lookup clade: {req}"

    # 3. Heatmap & Ancient DNA sanity
    assert len(d["heatmap"]["cells"]) == len(d["heatmap"]["countries"]) * len(d["heatmap"]["clades"])
    assert len(d["ancient"]["geocoded"]) >= 50, f"Too few geocoded ancient samples: {len(d['ancient']['geocoded'])}"
    codes = [a["code"] for a in d["ancient"]["geocoded"] + d["ancient"]["pending_coords"]]
    assert len(codes) == len(set(codes)), "Duplicate ancient sample codes!"
    assert len(d["router_projects"]) >= 20

    # 4. EU GDPR Zero-PII gate
    for forbidden_key in ('"surname"', '"kit"', '"kit_id"', '"email"', '"owner"'):
        assert forbidden_key not in raw, f"GDPR VIOLATION: key {forbidden_key} found!"
    emails = re.findall(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}", raw)
    assert not emails, f"PRIVACY VIOLATION: emails found: {emails[:5]}"
    for forbidden in ("genealogy.db", "gmail.com", "yahoo.com", "aol.com"):
        assert forbidden not in raw.lower(), f"PRIVACY VIOLATION: forbidden token '{forbidden}'"

    print(
        f"VERIFY OK: IE={meta['ie_total_testers']:,} testers | "
        f"Resolved non-L21={meta['resolved_non_l21_pct']:.2f}% | "
        f"Clades={meta['clades_mapped']} | "
        f"Ancient={meta['ancient_total_mapped']} ({meta['ancient_ireland_count']} Ireland) | "
        f"Projects={meta['router_project_count']} | ZERO PII"
    )


if __name__ == "__main__":
    main()
