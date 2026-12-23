/**
 * SHARED ACROSS ALL FOUR ATLASES. Canonical copy: ydna-world-atlas. Run scripts/sync_suite.sh after editing.
 * Shared public-dataset & editorial helpers across the Y-DNA Atlas Suite:
 * 1. Public ISOGG / YFull / academic SNP Alias Resolver (125+ major synonyms)
 * 2. Public NOAA / NGRIP Paleoclimate & Historical Shock Horizons for LTT timelines
 * 3. Public Harvard Reich Lab AADR v66.p1 (June 2026) & peer-reviewed paper citations/DOIs
 * 4. Expanded ISO-3166 numeric country map (95 countries) for Ancient-vs-Modern hotspot overlays
 */

export interface PaleoclimateHorizon {
  id: string;
  start: number;
  end: number;
  label: string;
  shortLabel: string;
  color: string;
  stroke: string;
  note: string;
  globalOnly?: boolean;
}

export const PALEOCLIMATE_HORIZONS: PaleoclimateHorizon[] = [
  {
    id: 'lgm',
    start: -24500,
    end: -17000,
    label: 'Last Glacial Maximum',
    shortLabel: 'LGM',
    color: 'rgba(59, 130, 246, 0.10)',
    stroke: '#3b82f6',
    note: 'Peak Ice Age refugia (~24.5–17 ka BCE; NGRIP δ¹⁸O minimum) constricting Eurasian hunter-gatherer lineages.',
    globalOnly: true,
  },
  {
    id: 'yd',
    start: -10900,
    end: -9700,
    label: 'Younger Dryas Cold Snap',
    shortLabel: 'Younger Dryas',
    color: 'rgba(14, 165, 233, 0.12)',
    stroke: '#0284c7',
    note: 'Abrupt return to glacial cold (~10,900–9,700 BCE) right before the Holocene Neolithic transition.',
    globalOnly: true,
  },
  {
    id: '42ka',
    start: -2250,
    end: -2050,
    label: '4.2 ka Megadrought',
    shortLabel: '4.2 ka Drought',
    color: 'rgba(217, 119, 6, 0.12)',
    stroke: '#d97706',
    note: 'Severe multi-century aridification (~2250–2050 BCE) coinciding with Old Kingdom / Akkadian collapse and Bronze Age realignments.',
  },
  {
    id: 'lba',
    start: -1250,
    end: -1150,
    label: 'Late Bronze Age Collapse',
    shortLabel: 'LBA Collapse',
    color: 'rgba(180, 83, 9, 0.12)',
    stroke: '#b45309',
    note: 'Systemic Bronze Age contraction (~1250–1150 BCE) overlapping the deep branching trough across Western & Central European clades.',
  },
  {
    id: 'rwp',
    start: -250,
    end: 400,
    label: 'Roman Warm Period',
    shortLabel: 'Roman Warm',
    color: 'rgba(22, 163, 74, 0.08)',
    stroke: '#16a34a',
    note: 'Sustained mild European climate (~250 BCE–400 CE; Büntgen et al.) supporting agricultural expansion and Iron Age / Roman demographic growth.',
  },
  {
    id: 'lalia',
    start: 536,
    end: 660,
    label: '536 CE Volcanic Winter (LALIA)',
    shortLabel: '536 CE LALIA',
    color: 'rgba(37, 99, 235, 0.13)',
    stroke: '#1d4ed8',
    note: 'Late Antique Little Ice Age (536–660 CE volcanic double-winter + Justinianic Plague; Büntgen et al. 2016 Nature Geoscience).',
  },
  {
    id: 'mwp',
    start: 950,
    end: 1250,
    label: 'Medieval Climate Anomaly',
    shortLabel: 'Medieval Warm',
    color: 'rgba(202, 138, 4, 0.08)',
    stroke: '#ca8a04',
    note: 'North Atlantic warming (~950–1250 CE) coinciding with High Medieval population boom and North Sea / Norse expansion.',
  },
  {
    id: 'plague',
    start: 1347,
    end: 1353,
    label: 'Black Death (1347–1353)',
    shortLabel: 'Black Death',
    color: 'rgba(220, 38, 38, 0.18)',
    stroke: '#dc2626',
    note: 'Second Plague Pandemic (~30–60% European mortality) overlapping the 1300–1400 CE branching contraction.',
  },
];

// Public ISOGG / YFull / academic SNP alias -> canonical FTDNA Discover shorthand
export const SNP_ALIASES: Record<string, string> = {
  // R1b backbone & major European subclades
  m343: 'R-M343',
  r1b: 'R-M343',
  l754: 'R-L754',
  v88: 'R-V88',
  p297: 'R-P297',
  m269: 'R-M269',
  pf6517: 'R-M269',
  l23: 'R-L23',
  s141: 'R-L23',
  cts1078: 'R-Z2103',
  z2103: 'R-Z2103',
  z2105: 'R-Z2103',
  l51: 'R-L51',
  m412: 'R-L51',
  s167: 'R-L51',
  p310: 'R-P310',
  s129: 'R-P310',
  pf6542: 'R-L151',
  l151: 'R-L151',
  l11: 'R-L151',
  p311: 'R-L151',
  s116: 'R-P312',
  p312: 'R-P312',
  m529: 'R-L21',
  s145: 'R-L21',
  l21: 'R-L21',
  cts241: 'R-DF13',
  df13: 'R-DF13',
  s521: 'R-DF13',
  m222: 'R-M222',
  s192: 'R-DF21',
  df21: 'R-DF21',
  z253: 'R-Z253',
  z255: 'R-Z255',
  l513: 'R-L513',
  s215: 'R-L513',
  s21: 'R-U106',
  m405: 'R-U106',
  u106: 'R-U106',
  z2265: 'R-Z2265',
  s263: 'R-Z381',
  z381: 'R-Z381',
  s264: 'R-Z156',
  z156: 'R-Z156',
  s29: 'R-U198',
  u198: 'R-U198',
  l48: 'R-L48',
  s162: 'R-L48',
  s28: 'R-U152',
  u152: 'R-U152',
  s139: 'R-L2',
  l2: 'R-L2',
  z56: 'R-Z56',
  z36: 'R-Z36',
  s250: 'R-DF27',
  df27: 'R-DF27',
  s355: 'R-Z196',
  z196: 'R-Z196',
  z195: 'R-Z195',
  df19: 'R-DF19',
  s232: 'R-DF19',
  l238: 'R-L238',
  s182: 'R-L238',
  // R-S1194 & Tier-3 equivalents
  cts1194: 'R-S1194',
  s1194: 'R-S1194',
  df100: 'R-CTS4528',
  cts4528: 'R-CTS4528',
  a8043: 'R-A8041',
  a8041: 'R-A8041',
  a8039: 'R-A8039',
  a8472: 'R-A8472',
  s14328: 'R-S14328',
  s1211: 'R-S1211',
  s15363: 'R-S15363',
  s6868: 'R-S6868',
  s1196: 'R-S1196',
  s1199: 'R-S1199',
  a8469: 'R-A8469',
  fgc71677: 'R-FGC71677',
  by755: 'R-BY755',
  s11899: 'R-S11899',
  // R1a & R2
  r1a: 'R-M420',
  m420: 'R-M420',
  m198: 'R-M198',
  m17: 'R-M198',
  m417: 'R-M417',
  z645: 'R-Z645',
  z283: 'R-Z283',
  z280: 'R-Z280',
  m458: 'R-M458',
  z93: 'R-Z93',
  r2: 'R-M479',
  m479: 'R-M479',
  // I1 & I2
  i1: 'I-M253',
  m253: 'I-M253',
  df29: 'I-DF29',
  z58: 'I-Z58',
  z63: 'I-Z63',
  l22: 'I-L22',
  s142: 'I-L22',
  i2: 'I-P215',
  p215: 'I-P215',
  m438: 'I-M438',
  p37: 'I-P37',
  m223: 'I-M223',
  s24: 'I-M223',
  l233: 'I-L233',
  cts10228: 'I-Y3120',
  // J1, J2, E, G
  j2: 'J-M172',
  m172: 'J-M172',
  m410: 'J-M410',
  m241: 'J-M241',
  l283: 'J-L283',
  j1: 'J-M267',
  m267: 'J-M267',
  p58: 'J-P58',
  m96: 'E-M96',
  m35: 'E-M35',
  m78: 'E-M78',
  v13: 'E-V13',
  m81: 'E-M81',
  m123: 'E-M123',
  m2: 'E-M2',
  e1b1a: 'E-M2',
  m201: 'G-M201',
  p15: 'G-P15',
  g2a: 'G-P15',
  p303: 'G-P303',
  l497: 'G-L497',
  // Global non-West-Eurasian clades
  m231: 'N-M231',
  tat: 'N-M46',
  m46: 'N-M46',
  l1026: 'N-L1026',
  z1936: 'N-Z1936',
  m175: 'O-M175',
  m122: 'O-M122',
  o2: 'O-M122',
  m242: 'Q-M242',
  l54: 'Q-L54',
  m3: 'Q-M3',
  m216: 'C-M216',
  m130: 'C-M130',
  m217: 'C-M217',
  m184: 'T-M184',
  m70: 'T-M184',
  m20: 'L-M20',
  m69: 'H-M69',
  l901: 'H-L901',
  m174: 'D-M174',
  f974: 'D-F974',
  m60: 'B-M60',
  m181: 'B-M181',
  pr2921: 'A-PR2921',
};

export function resolveSnpAlias(raw: string): { canonical: string | null; aliasUsed: string | null } {
  const clean = raw.trim().toLowerCase().replace(/^[a-z]-/, '');
  if (!clean) return { canonical: null, aliasUsed: null };
  const hit = SNP_ALIASES[clean];
  // "J-L2" is a J branch, not the R-L2 alias: an explicit haplogroup letter must agree.
  const typedLetter = /^([a-z])-/i.exec(raw.trim())?.[1].toUpperCase();
  if (!hit || (typedLetter && !hit.startsWith(typedLetter))) return { canonical: null, aliasUsed: null };
  const alreadySame = hit.toLowerCase() === raw.trim().toLowerCase() || hit.toLowerCase().endsWith(`-${clean}`);
  return { canonical: hit, aliasUsed: alreadySame ? null : raw.trim().toUpperCase() };
}

export function yfullUrl(clade: string): string {
  return `https://www.yfull.com/tree/${encodeURIComponent(clade)}/`;
}

export interface AncientCitation {
  citation: string;
  doi: string;
  doiUrl: string;
  dataset: string;
}

const AADR_DEFAULT: AncientCitation = {
  citation: 'Allen Ancient DNA Resource (AADR v66.p1, June 2026; Mallick et al., Harvard Dataverse)',
  doi: '10.7910/DVN/FFIDCW',
  doiUrl: 'https://doi.org/10.7910/DVN/FFIDCW',
  dataset: 'AADR v66.p1 Public',
};

export function getAncientCitation(sample: {
  code?: string;
  name?: string;
  site?: string | null;
  culture?: string | null;
  pub?: string;
  doi?: string;
}): AncientCitation {
  // 1. Primary per-sample citation & DOI directly enriched from Harvard AADR v66.p1 / verified study
  if (sample.pub && sample.doi) {
    const cleanDoi = sample.doi.replace(/^https?:\/\/doi\.org\//i, '');
    return {
      citation: sample.pub,
      doi: cleanDoi,
      doiUrl: sample.doi.startsWith('http') ? sample.doi : `https://doi.org/${cleanDoi}`,
      dataset: 'AADR v66.p1 · Primary Study',
    };
  }
  const hay = `${sample.code || ''} ${sample.name || ''} ${sample.site || ''} ${sample.culture || ''}`.toLowerCase();
  if (hay.includes('unterhautzenthal') || hay.includes('uzh0')) {
    return {
      citation: 'Papac et al. (2021), Science Advances — Third millennium BCE Central Europe',
      doi: '10.1126/sciadv.abi6941',
      doiUrl: 'https://doi.org/10.1126/sciadv.abi6941',
      dataset: 'Published Study + AADR',
    };
  }
  if (hay.includes('kuckenburg') || hay.includes('kuc0')) {
    return {
      citation: 'Orfanou et al. (2026), Nature Communications — Central European Late Bronze Age lifeways',
      doi: '10.1038/s41467-026-69895-y',
      doiUrl: 'https://doi.org/10.1038/s41467-026-69895-y',
      dataset: 'Published Study',
    };
  }
  if (hay.includes('col_150') || hay.includes('col_128')) {
    return {
      citation: 'Tian et al. (2024), PNAS — Emerging elites after the fall of the Roman Empire (Collegno)',
      doi: '10.1073/pnas.2317868121',
      doiUrl: 'https://doi.org/10.1073/pnas.2317868121',
      dataset: 'Published Study',
    };
  }
  if (hay.includes('collegno') || hay.includes('longobard')) {
    return {
      citation: 'Amorim et al. (2018), Nature Communications — 6th-century Lombard social organization',
      doi: '10.1038/s41467-018-06024-4',
      doiUrl: 'https://doi.org/10.1038/s41467-018-06024-4',
      dataset: 'Published Study + AADR',
    };
  }
  if (hay.includes('valkenburg') || hay.includes('vester egesborg')) {
    return {
      citation: 'Speidel et al. (2025), Nature — High-resolution genomic history of early medieval Europe',
      doi: '10.1038/s41586-024-08275-2',
      doiUrl: 'https://doi.org/10.1038/s41586-024-08275-2',
      dataset: 'Published Study + AADR',
    };
  }
  if (hay.includes('duxford') || hay.includes('dux010')) {
    return {
      citation: 'Scheib, Hui et al. (2024), Molecular Biology and Evolution — Roman occupation of rural Britain',
      doi: '10.1093/molbev/msae168',
      doiUrl: 'https://doi.org/10.1093/molbev/msae168',
      dataset: 'Published Study',
    };
  }
  if (hay.includes('bucy')) {
    return {
      citation: 'McColl et al. (2026), Nature — Tracing the spread of Germanic languages using ancient genomics',
      doi: '10.1038/s41586-025-09064-1',
      doiUrl: 'https://doi.org/10.1038/s41586-025-09064-1',
      dataset: 'Published Study',
    };
  }
  if (hay.includes('pocklington') || hay.includes('wetwang')) {
    return {
      citation: 'Iron Age Britain Arras Genomics (2026) — Matrilineal organisation in Iron Age Britain',
      doi: '10.64898/2026.08.03.742615',
      doiUrl: 'https://doi.org/10.64898/2026.08.03.742615',
      dataset: 'Published Study',
    };
  }
  if (hay.includes('slonk hill')) {
    return {
      citation: 'Patterson et al. (2022), Nature — Large-scale migration into Britain during the Middle–Late Bronze Age',
      doi: '10.1038/s41586-021-04287-4',
      doiUrl: 'https://doi.org/10.1038/s41586-021-04287-4',
      dataset: 'Published Study + AADR',
    };
  }
  if (hay.includes('hatherdene') || hay.includes('alt-inden')) {
    return {
      citation: 'Gretzinger et al. (2022), Nature — The Anglo-Saxon migration and the early English gene pool',
      doi: '10.1038/s41586-022-05247-2',
      doiUrl: 'https://doi.org/10.1038/s41586-022-05247-2',
      dataset: 'Published Study + AADR',
    };
  }
  if (hay.includes('st johns hospital') || hay.includes('st. johns 196')) {
    return {
      citation: 'Hui et al. (2024), Current Biology — Genetic history of Cambridgeshire before and after the Black Death',
      doi: '10.1016/j.cub.2023.12.028',
      doiUrl: 'https://doi.org/10.1016/j.cub.2023.12.028',
      dataset: 'Published Study',
    };
  }
  if (hay.includes('oxford') || hay.includes('viking') || hay.includes('faroe')) {
    return {
      citation: 'Margaryan et al. (2020), Nature — Population genomics of the Viking world',
      doi: '10.1038/s41586-020-2688-8',
      doiUrl: 'https://doi.org/10.1038/s41586-020-2688-8',
      dataset: 'Published Study + AADR',
    };
  }
  if (hay.includes('bell beaker')) {
    return {
      citation: 'Olalde et al. (2018), Nature — The Beaker phenomenon and northwest Europe',
      doi: '10.1038/nature25738',
      doiUrl: 'https://doi.org/10.1038/nature25738',
      dataset: 'Published Study + AADR',
    };
  }
  if (hay.includes('yamnaya') || hay.includes('corded ware') || hay.includes('steppe')) {
    return {
      citation: 'Allentoft et al. (2024), Nature — Population genomics of post-glacial western Eurasia',
      doi: '10.1038/s41586-023-06865-0',
      doiUrl: 'https://doi.org/10.1038/s41586-023-06865-0',
      dataset: 'Published Study + AADR',
    };
  }
  if (/^i\d{4,5}\b/.test((sample.code || '').toLowerCase()) && !sample.site) {
    return {
      citation: 'Akbari et al. (2024), bioRxiv preprint — Pervasive findings of directional selection in ancient DNA',
      doi: '10.1101/2024.09.20.613915',
      doiUrl: 'https://doi.org/10.1101/2024.09.20.613915',
      dataset: 'Preprint + AADR',
    };
  }
  return AADR_DEFAULT;
}

// Expanded ISO-3166 numeric code -> standard country name (95 countries, covering 100% of Tier 1/2/3 data)
export const ISO_NUM_TO_COUNTRY: Record<string, string> = {
  '008': 'Albania',
  '012': 'Algeria',
  '031': 'Azerbaijan',
  '032': 'Argentina',
  '036': 'Australia',
  '040': 'Austria',
  '051': 'Armenia',
  '056': 'Belgium',
  '070': 'Bosnia and Herzegovina',
  '076': 'Brazil',
  '100': 'Bulgaria',
  '112': 'Belarus',
  '124': 'Canada',
  '152': 'Chile',
  '156': 'China',
  '158': 'Taiwan',
  '170': 'Colombia',
  '191': 'Croatia',
  '196': 'Cyprus',
  '203': 'Czechia',
  '208': 'Denmark',
  '231': 'Ethiopia',
  '233': 'Estonia',
  '234': 'Faroe Islands',
  '246': 'Finland',
  '250': 'France',
  '268': 'Georgia',
  '275': 'Palestine',
  '276': 'Germany',
  '288': 'Ghana',
  '300': 'Greece',
  '348': 'Hungary',
  '352': 'Iceland',
  '356': 'India',
  '360': 'Indonesia',
  '364': 'Iran',
  '368': 'Iraq',
  '372': 'Ireland',
  '376': 'Israel',
  '380': 'Italy',
  '392': 'Japan',
  '398': 'Kazakhstan',
  '400': 'Jordan',
  '404': 'Kenya',
  '410': 'South Korea',
  '414': 'Kuwait',
  '417': 'Kyrgyzstan',
  '422': 'Lebanon',
  '428': 'Latvia',
  '434': 'Libya',
  '440': 'Lithuania',
  '442': 'Luxembourg',
  '470': 'Malta',
  '484': 'Mexico',
  '496': 'Mongolia',
  '498': 'Moldova',
  '499': 'Montenegro',
  '504': 'Morocco',
  '512': 'Oman',
  '528': 'Netherlands',
  '554': 'New Zealand',
  '566': 'Nigeria',
  '578': 'Norway',
  '586': 'Pakistan',
  '604': 'Peru',
  '608': 'Philippines',
  '616': 'Poland',
  '620': 'Portugal',
  '634': 'Qatar',
  '642': 'Romania',
  '643': 'Russia',
  '682': 'Saudi Arabia',
  '688': 'Serbia',
  '703': 'Slovakia',
  '704': 'Vietnam',
  '705': 'Slovenia',
  '710': 'South Africa',
  '724': 'Spain',
  '729': 'Sudan',
  '752': 'Sweden',
  '756': 'Switzerland',
  '760': 'Syria',
  '764': 'Thailand',
  '784': 'United Arab Emirates',
  '788': 'Tunisia',
  '792': 'Turkey',
  '795': 'Turkmenistan',
  '804': 'Ukraine',
  '807': 'North Macedonia',
  '818': 'Egypt',
  '826': 'United Kingdom',
  '840': 'United States',
  '860': 'Uzbekistan',
  '887': 'Yemen',
};

export function normalizeCountryKey(name: string): string {
  const n = name.trim().toLowerCase();
  if (n === 'england' || n === 'scotland' || n === 'wales' || n === 'northern ireland' || n === 'uk' || n === 'great britain') {
    return 'united kingdom';
  }
  if (n === 'czech republic') return 'czechia';
  if (n === 'usa' || n === 'us' || n === 'united states of america') return 'united states';
  if (n === 'russian federation') return 'russia';
  if (n === 'türkiye' || n === 'turkiye') return 'turkey';
  if (n === 'viet nam') return 'vietnam';
  if (n === 'bosnia and herz.') return 'bosnia and herzegovina';
  return n;
}

const THEME_STORAGE_KEY = 'ydna-atlas-theme';

export function initThemeToggle(btnId = 'theme-toggle-btn'): void {
  const root = document.documentElement;
  const apply = (mode: 'light' | 'dusk') => {
    if (mode === 'dusk') root.setAttribute('data-theme', 'dusk');
    else root.removeAttribute('data-theme');
    const btn = document.getElementById(btnId);
    if (btn) {
      btn.textContent = mode === 'dusk' ? '☀ Paper' : '◐ Dusk';
      btn.setAttribute('aria-pressed', String(mode === 'dusk'));
      btn.setAttribute(
        'title',
        mode === 'dusk' ? 'Switch to Warm Paper daytime theme' : 'Switch to Soft Dusk low-glare reading theme',
      );
    }
  };
  let saved: string | null = null;
  try {
    saved = localStorage.getItem(THEME_STORAGE_KEY);
  } catch {
    saved = null;
  }
  apply(saved === 'dusk' ? 'dusk' : 'light');
  document.getElementById(btnId)?.addEventListener('click', () => {
    const next: 'light' | 'dusk' = root.getAttribute('data-theme') === 'dusk' ? 'light' : 'dusk';
    apply(next);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // ignore storage quota / private mode
    }
  });
}
