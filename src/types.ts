export interface MetaInfo {
  generated_at_utc: string;
  discover_tree_version: string;
  ie_total_testers: number;
  global_total_testers: number;
  global_known_origin_testers: number;
  r1b_ie_testers: number;
  r1b_ie_pct: number;
  l21_ie_testers: number;
  l21_ie_pct: number;
  non_l21_r1b_ie_testers: number;
  non_l21_r1b_ie_pct: number;
  non_r1b_ie_testers: number;
  non_r1b_ie_pct: number;
  unrefined_r1b_ie_testers: number;
  unrefined_r1b_ie_pct: number;
  resolved_total_ie: number;
  resolved_non_l21_ie: number;
  resolved_non_l21_pct: number;
  clades_mapped: number;
  ancient_ireland_count: number;
  ancient_total_mapped: number;
  ancient_pending_count: number;
  router_project_count: number;
}

export interface CompositionItem {
  clade: string;
  label: string;
  bucket: string;
  color: string;
  ie_count: number;
  ie_share_pct: number;
  resolved_share_pct: number | null;
  global_testers: number;
  global_share_pct: number | null;
  ie_enrichment: number | null;
  tmrca_mean: number | null;
  formed_mean: number | null;
  discover_url: string | null;
}

export interface HeatmapCell {
  clade: string;
  country: string;
  count: number;
  denominator: number | null;
  prevalence_pct: number;
  ci95_low: number | null;
  ci95_high: number | null;
  ratio_vs_ie: number | null;
}

export interface LttSeries {
  label: string;
  color: string;
  clade_count: number;
  raw: number[];
  light: number[];
  ci: number[];
}

export interface StarburstRow {
  clade: string;
  label: string;
  group: string;
  children_count: number;
  ie_count: number;
  global_testers: number;
  tmrca_mean: number;
  discover_url: string;
}

export interface BottleneckRow {
  clade: string;
  label: string;
  group: string;
  bottleneck_yrs: number;
  formed_mean: number;
  tmrca_mean: number;
  ie_count: number;
  global_testers: number;
  discover_url: string;
}

export interface AncientSample {
  code: string;
  name: string;
  haplogroup: string;
  mrca: string;
  group: string;
  color: string;
  year_mean: number | null;
  year_upper: number | null;
  year_lower: number | null;
  country: string;
  site: string;
  culture: string;
  time_period: string;
  lat: number | null;
  lon: number | null;
  mtdna: string | null;
  studies: string[];
  pub: string | null;
  doi: string | null;
  uncertain_placement: boolean;
  discover_url: string;
}

export interface RouterProject {
  id: string;
  name: string;
  url: string;
  scope: string;
  clades: string[];
  summary: string;
}

export interface MatchedProject {
  name: string;
  url: string;
  scope: string;
  summary: string;
  matched_on: string;
}

export interface CountryStat {
  country: string;
  count: number;
  denominator: number | null;
  prevalence_pct: number | null;
  ci95_low: number | null;
  ci95_high: number | null;
  share_of_known_pct: number;
}

export interface LookupClade {
  clade: string;
  label: string;
  group: string;
  color: string;
  parent: string | null;
  ancestors: string[];
  children_count: number;
  ie_count: number;
  ie_pct: number;
  global_testers: number;
  formed_mean: number | null;
  tmrca_mean: number | null;
  tmrca_oldest: number | null;
  tmrca_youngest: number | null;
  bottleneck_yrs: number | null;
  countries: CountryStat[];
  projects: MatchedProject[];
  discover_url: string;
}

export interface IrelandAtlasData {
  meta: MetaInfo;
  composition: {
    top_summary: CompositionItem[];
    non_l21_breakdown: CompositionItem[];
    l21_breakdown: CompositionItem[];
  };
  heatmap: {
    countries: string[];
    clades: string[];
    cells: HeatmapCell[];
  };
  ltt: {
    centuries: number[];
    series: Record<string, LttSeries>;
    starbursts: StarburstRow[];
    bottlenecks: BottleneckRow[];
  };
  ancient: {
    geocoded: AncientSample[];
    pending_coords: AncientSample[];
  };
  router_projects: RouterProject[];
  lookup: LookupClade[];
}
