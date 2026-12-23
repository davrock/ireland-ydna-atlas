import * as d3 from 'd3';
import type { IrelandAtlasData } from '../types';
import { PALEOCLIMATE_HORIZONS } from '../utils/editorialAtlas';
import { escapeHtml, hideTip, showTip, type TipFn } from './composition';

function fmtYear(y: number): string {
  return y < 0 ? `${Math.abs(y).toLocaleString()} BCE` : `${y.toLocaleString()} CE`;
}

export type LttSmooth = 'ci' | 'light' | 'raw';
export type LttMetric = 'share' | 'splits';

interface IrishAct {
  id: string;
  num: string;
  title: string;
  rangeLabel: string;
  start: number;
  end: number;
  accent: string;
  headline: string;
  narrative: string;
}

const IRISH_ACTS: IrishAct[] = [
  {
    id: 'act1',
    num: 'Act I',
    title: 'Beaker Arrival',
    rangeLabel: '3000–2000 BCE',
    start: -3000,
    end: -2000,
    accent: '#15803d',
    headline: 'Bell Beaker turnover replaces Neolithic passage-tomb lineages',
    narrative:
      'Steppe-derived <strong>R-L21</strong> arrives in Ireland around 2500–2100 BCE alongside Copper/Bronze Age metallurgy (e.g. Rathlin Island). Older Mesolithic &amp; Neolithic lineages persist only at low residual levels while <strong>R-U106</strong>, <strong>R-DF27</strong>, and <strong>R-U152</strong> diversify across Britain and the Continent.',
  },
  {
    id: 'act2',
    num: 'Act II',
    title: 'Bronze Age Roots',
    rangeLabel: '1900–1000 BCE',
    start: -1900,
    end: -1000,
    accent: '#2563eb',
    headline: 'Insular subclades consolidate before the Late Bronze Age collapse',
    narrative:
      'Major Irish clusters under <strong>R-DF13</strong>, <strong>R-DF21</strong>, and <strong>R-L513</strong> radiate steadily through the Middle Bronze Age. The <strong>Late Bronze Age collapse (~1250–1150 BCE)</strong> marks a brief contraction across Atlantic Europe before Iron Age founder waves resume.',
  },
  {
    id: 'act3',
    num: 'Act III',
    title: 'Iron Age Pulses',
    rangeLabel: '900 BCE–300 CE',
    start: -900,
    end: 300,
    accent: '#d97706',
    headline: 'Regional chiefdoms and Roman-era trade shape Irish & British clades',
    narrative:
      'The <strong>Roman Warm Period</strong> coincides with renewed growth across both <strong>R-L21</strong> and <strong>Non-L21 R1b</strong> branches (including R-U152, R-DF27, and R-S1194). Many non-L21 lineages in Ireland today carry TMRCAs pointing to Iron Age Britain or Gaul before later crossing the Irish Sea.',
  },
  {
    id: 'act4',
    num: 'Act IV',
    title: 'Early Medieval & Viking',
    rangeLabel: '400–1000 CE',
    start: 400,
    end: 1000,
    accent: '#0891b2',
    headline: 'Gaelic dynastic starbursts meet Norse & North Sea arrivals',
    narrative:
      'Despite the <strong>536 CE volcanic winter (LALIA)</strong>, Early Medieval Ireland sees explosive dynastic starbursts (e.g. <strong>R-M222</strong>, <strong>R-L226</strong>, <strong>R-CTS4466</strong>). Simultaneously, <strong>I-M253 (I1)</strong>, <strong>R-U106</strong>, and <strong>R-M420 (R1a)</strong> enter Irish coastal kingdoms via Viking Dublin, Waterford, and Limerick.',
  },
  {
    id: 'act5',
    num: 'Act V',
    title: 'Norman & Late Medieval',
    rangeLabel: '1100–1500 CE',
    start: 1100,
    end: 1500,
    accent: '#7c3aed',
    headline: 'Anglo-Norman settlement layers continental & English clades onto Ireland',
    narrative:
      'From 1169 CE onward, Anglo-Norman, Flemish, and Welsh families introduce deep lineages of <strong>R-U106</strong>, <strong>R-U152</strong>, <strong>R-DF27</strong>, <strong>I2</strong>, and <strong>R-S1194</strong> — visible today in the <strong>37.2%</strong> resolved Non-L21 share of Ireland-EKA testers.',
  },
];

const SERIES_KEYS = ['R-L21', 'Non-L21 R1b', 'Non-R1b'];

export interface WavesController {
  redraw: () => void;
}

export function initWavesModule(
  data: IrelandAtlasData,
  tipShow: TipFn = showTip,
  tipHide: () => void = hideTip,
): WavesController {
  const chartEl = document.getElementById('ltt-chart');
  const cumEl = document.getElementById('ltt-cum-chart');
  const insightsEl = document.getElementById('ltt-insights');
  const pillsEl = document.getElementById('ltt-pills');
  const actStripEl = document.getElementById('story-act-strip');
  const spotlightEl = document.getElementById('story-spotlight');
  const modeBadgeEl = document.getElementById('ltt-mode-badge');
  const chartTitleEl = document.getElementById('ltt-chart-title');
  const clearBtn = document.getElementById('story-clear-btn') as HTMLButtonElement | null;
  const playBtn = document.getElementById('story-play-btn') as HTMLButtonElement | null;
  const prevBtn = document.getElementById('story-prev-btn') as HTMLButtonElement | null;
  const nextBtn = document.getElementById('story-next-btn') as HTMLButtonElement | null;
  const climateChk = document.getElementById('ltt-show-climate') as HTMLInputElement | null;

  let smooth: LttSmooth = 'ci';
  let metric: LttMetric = 'share';
  let showClimate = Boolean(climateChk?.checked ?? true);
  let activeActIdx: number | null = null;
  let storyTimer: number | null = null;

  const availableKeys = SERIES_KEYS.filter((k) => Boolean(data.ltt.series[k]));
  const visible = new Set<string>(availableKeys);

  function renderStoryUI(): void {
    if (actStripEl) {
      actStripEl.innerHTML = IRISH_ACTS.map((act, i) => {
        const isAct = activeActIdx === i;
        return `<button type="button" class="act-btn${isAct ? ' active' : ''}" data-act="${i}" style="--act-color:${act.accent};">
          <div class="act-num">${act.num}</div>
          <div class="act-title">${escapeHtml(act.title)}</div>
          <div class="act-range">${act.rangeLabel}</div>
          <div class="act-minibar" style="background:${act.accent};width:100%;"></div>
        </button>`;
      }).join('');
      actStripEl.querySelectorAll<HTMLButtonElement>('[data-act]').forEach((b) => {
        b.onclick = () => {
          const i = Number(b.dataset.act);
          activeActIdx = activeActIdx === i ? null : i;
          renderStoryUI();
          redraw();
        };
      });
    }

    if (spotlightEl) {
      if (activeActIdx === null) {
        spotlightEl.hidden = true;
      } else {
        const act = IRISH_ACTS[activeActIdx];
        spotlightEl.hidden = false;
        spotlightEl.style.setProperty('--act-color', act.accent);
        spotlightEl.innerHTML = `
          <div style="padding:0.75rem 1rem;font-size:0.86rem;line-height:1.5;">
            <strong style="color:${act.accent};">${act.num} · ${escapeHtml(act.title)} (${act.rangeLabel}):</strong>
            <span style="font-weight:700;"> ${escapeHtml(act.headline)}</span><br/>
            <span class="muted">${act.narrative}</span>
          </div>`;
      }
    }
    if (clearBtn) clearBtn.hidden = activeActIdx === null;
  }

  function renderPills(): void {
    if (!pillsEl) return;
    pillsEl.innerHTML = availableKeys
      .map((k) => {
        const s = data.ltt.series[k];
        const on = visible.has(k);
        return `<button type="button" class="pill-btn${on ? ' active' : ''}" data-key="${escapeHtml(k)}" style="--chip-color:${s.color};">
          <span class="legend-dot" style="background:${s.color};"></span>${escapeHtml(k)} (${s.clade_count})
        </button>`;
      })
      .join('');
    pillsEl.querySelectorAll<HTMLButtonElement>('[data-key]').forEach((b) => {
      b.onclick = () => {
        const k = b.dataset.key!;
        if (visible.has(k) && visible.size > 1) visible.delete(k);
        else visible.add(k);
        renderPills();
        redraw();
      };
    });
  }

  function renderCumulative(): void {
    if (!cumEl) return;
    cumEl.innerHTML = '';
    const centuries = data.ltt.centuries;
    const activeKeys = availableKeys.filter((k) => visible.has(k));
    const width = Math.max(260, cumEl.clientWidth || 540);
    const height = 240;
    const m = { top: 20, right: 18, bottom: 32, left: 44 };

    const cumSeries = activeKeys.map((k) => {
      let acc = 0;
      const pts = data.ltt.series[k].raw.map((v, i) => {
        acc += v;
        return { year: centuries[i], val: acc };
      });
      return { key: k, color: data.ltt.series[k].color, pts };
    });

    const maxY = (d3.max(cumSeries.flatMap((s) => s.pts.map((p) => p.val))) || 1) * 1.1;
    const x = d3.scaleLinear().domain([d3.min(centuries) ?? -3000, d3.max(centuries) ?? 1500]).range([m.left, width - m.right]);
    const y = d3.scaleLinear().domain([0, maxY]).range([height - m.bottom, m.top]);

    const svg = d3.select(cumEl).append('svg').attr('viewBox', `0 0 ${width} ${height}`).style('width', '100%').style('height', 'auto');
    svg.append('g').attr('transform', `translate(0,${height - m.bottom})`).call(d3.axisBottom(x).ticks(5).tickFormat((v) => fmtYear(Number(v)))).selectAll('text').style('fill', 'var(--ink-muted)').style('font-size', '10px');
    svg.append('g').attr('transform', `translate(${m.left},0)`).call(d3.axisLeft(y).ticks(5)).selectAll('text').style('fill', 'var(--ink-muted)').style('font-size', '10px');

    const line = d3.line<{ year: number; val: number }>().x((d) => x(d.year)).y((d) => y(d.val)).curve(d3.curveMonotoneX);
    for (const s of cumSeries) {
      svg.append('path').datum(s.pts).attr('fill', 'none').attr('stroke', s.color).attr('stroke-width', 2.2).attr('d', line);
    }
  }

  function renderInsights(): void {
    if (!insightsEl) return;
    const l21 = data.ltt.series['R-L21'];
    const nonL21R1b = data.ltt.series['Non-L21 R1b'];
    const nonR1b = data.ltt.series['Non-R1b'];
    const topSB = data.ltt.starbursts[0];
    const topBN = data.ltt.bottlenecks[0];

    const items = [
      `<strong>Balanced Irish Clade Count:</strong> Among clades with &ge;5 Ireland-EKA testers, <strong>R-L21</strong> accounts for ${l21?.clade_count ?? 0} clades, <strong>Non-L21 R1b</strong> for ${nonL21R1b?.clade_count ?? 0}, and <strong>Non-R1b</strong> for ${nonR1b?.clade_count ?? 0}.`,
      topSB ? `<strong>Top Irish Starburst:</strong> <code>${escapeHtml(topSB.clade)}</code> (${escapeHtml(topSB.group)}) spun off <strong>${topSB.children_count}</strong> surviving branches around <strong>${fmtYear(topSB.tmrca_mean)}</strong>.` : '',
      topBN ? `<strong>Longest Sleeper Bottleneck:</strong> <code>${escapeHtml(topBN.clade)}</code> spanned <strong>${topBN.bottleneck_yrs.toLocaleString()} years</strong> (${fmtYear(topBN.formed_mean)} &rarr; ${fmtYear(topBN.tmrca_mean)}) before expanding — proof that parent-clade dates do not equal arrival dates.` : '',
      `<strong>Testing-Rate Caveat:</strong> Ireland tests far more per capita on FTDNA than Continental Europe, making Gaelic Medieval clades easier to resolve below the &ge;5-tester cutoff than rarer continental branches.`,
    ].filter(Boolean);
    insightsEl.innerHTML = items.map((t) => `<li>${t}</li>`).join('');
  }

  function redraw(): void {
    if (!chartEl) return;
    chartEl.innerHTML = '';

    const centuries = data.ltt.centuries;
    const activeKeys = availableKeys.filter((k) => visible.has(k));
    const width = Math.max(280, chartEl.clientWidth || 880);
    const narrow = width < 560;
    const height = 370;
    const m = { top: showClimate ? 40 : 28, right: 24, bottom: 44, left: narrow ? 38 : 50 };

    if (modeBadgeEl) modeBadgeEl.textContent = metric === 'share' ? '100% stacked share' : `New branch splits (${smooth})`;
    if (chartTitleEl) chartTitleEl.textContent = metric === 'share' ? 'Irish Branching Share Over Time' : 'New Branch Splits per Century';

    const xMin = d3.min(centuries) ?? -3000;
    const xMax = d3.max(centuries) ?? 1500;
    const x = d3.scaleLinear().domain([xMin, xMax]).range([m.left, width - m.right]);

    const svg = d3.select(chartEl).append('svg').attr('viewBox', `0 0 ${width} ${height}`).style('width', '100%').style('height', 'auto');

    // Paleoclimate & historical shock horizons (stagger close labels vertically so they never collide)
    if (showClimate) {
      const horizons = PALEOCLIMATE_HORIZONS.filter((h) => !h.globalOnly && h.end >= xMin && h.start <= xMax);
      const hg = svg.append('g').attr('class', 'climate-layer');
      let lastLabelX = -999;
      let lastTier = 0;
      for (const h of horizons) {
        const x1 = Math.max(m.left, x(h.start));
        const x2 = Math.min(width - m.right, x(h.end));
        if (x2 <= x1) continue;
        hg.append('rect')
          .attr('x', x1)
          .attr('y', m.top)
          .attr('width', Math.max(3, x2 - x1))
          .attr('height', height - m.top - m.bottom)
          .attr('fill', h.color)
          .on('mousemove', (evt) => tipShow(evt, `<strong>${escapeHtml(h.label)}</strong><br/>${escapeHtml(h.note)}`))
          .on('mouseleave', tipHide);
        if (!narrow) {
          const cx = (x1 + x2) / 2;
          const tier = cx - lastLabelX < 88 ? (lastTier === 0 ? 1 : 0) : 0;
          lastLabelX = cx;
          lastTier = tier;
          hg.append('text')
            .attr('x', Math.min(width - m.right - 22, cx))
            .attr('y', tier === 0 ? m.top - 7 : m.top - 20)
            .attr('text-anchor', 'middle')
            .style('font-size', '9.5px')
            .style('font-weight', '600')
            .style('fill', 'var(--ink-faint)')
            .text(h.shortLabel);
        }
      }
    }

    // Active story act spotlight band
    if (activeActIdx !== null) {
      const act = IRISH_ACTS[activeActIdx];
      const ax1 = Math.max(m.left, x(act.start));
      const ax2 = Math.min(width - m.right, x(act.end));
      svg.append('rect')
        .attr('x', ax1)
        .attr('y', m.top)
        .attr('width', Math.max(4, ax2 - ax1))
        .attr('height', height - m.top - m.bottom)
        .attr('fill', act.accent)
        .attr('fill-opacity', 0.10)
        .attr('stroke', act.accent)
        .attr('stroke-width', 1.4)
        .attr('stroke-dasharray', '4,3');
    }

    if (metric === 'share') {
      const rows: Record<string, number>[] = centuries.map((yr, i) => {
        const row: Record<string, number> = { year: yr };
        let sum = 0;
        for (const k of activeKeys) {
          const v = Math.max(0, data.ltt.series[k][smooth][i] ?? 0);
          row[k] = v;
          sum += v;
        }
        for (const k of activeKeys) row[k] = sum > 0 ? (row[k] / sum) * 100 : 0;
        return row;
      });
      const stacked = d3.stack<Record<string, number>>().keys(activeKeys)(rows);
      const y = d3.scaleLinear().domain([0, 100]).range([height - m.bottom, m.top]);
      const area = d3
        .area<d3.SeriesPoint<Record<string, number>>>()
        .x((d) => x(d.data.year))
        .y0((d) => y(d[0]))
        .y1((d) => y(d[1]))
        .curve(d3.curveMonotoneX);

      svg
        .append('g')
        .selectAll('path')
        .data(stacked)
        .join('path')
        .attr('d', area)
        .attr('fill', (d) => data.ltt.series[d.key].color)
        .attr('fill-opacity', 0.85)
        .attr('stroke', '#ffffff')
        .attr('stroke-width', 0.6)
        .on('mousemove', (evt, d) => {
          const [mx] = d3.pointer(evt, svg.node());
          const yr = x.invert(mx);
          const idx = d3.bisectCenter(centuries, yr);
          const pct = (d[idx]?.[1] ?? 0) - (d[idx]?.[0] ?? 0);
          const rawCnt = data.ltt.series[d.key][smooth][idx] ?? 0;
          tipShow(
            evt,
            `<strong>${escapeHtml(data.ltt.series[d.key].label)}</strong><br/>` +
              `Century: <b>${fmtYear(centuries[idx] ?? 0)}</b><br/>` +
              `Share: <b>${pct.toFixed(1)}%</b> (${rawCnt} splits)`
          );
        })
        .on('mouseleave', tipHide);

      svg.append('g').attr('transform', `translate(${m.left},0)`).call(d3.axisLeft(y).ticks(5).tickFormat((v) => `${v}%`)).selectAll('text').style('fill', 'var(--ink-muted)');
    } else {
      const allVals = activeKeys.flatMap((k) => data.ltt.series[k][smooth]);
      const maxY = (d3.max(allVals) || 1) * 1.15;
      const y = d3.scaleLinear().domain([0, maxY]).range([height - m.bottom, m.top]);
      const line = d3.line<number>().x((_v, i) => x(centuries[i])).y((v) => y(v)).curve(d3.curveMonotoneX);

      for (const k of activeKeys) {
        const s = data.ltt.series[k];
        const vals = s[smooth];
        svg.append('path').datum(vals).attr('fill', 'none').attr('stroke', s.color).attr('stroke-width', 2.5).attr('d', line);
        const circles = svg
          .selectAll<SVGCircleElement, number>(`circle.pt-${k.replace(/[^a-z0-9]/gi, '')}`)
          .data(vals)
          .join('circle')
          .attr('cx', (_v, i) => x(centuries[i]))
          .attr('cy', (v) => y(v))
          .attr('r', 3)
          .attr('fill', s.color);
        circles
          .on('mousemove', function (evt, v) {
            const idx = circles.nodes().indexOf(this as SVGCircleElement);
            tipShow(evt, `<strong>${escapeHtml(s.label)}</strong><br/>Century: <b>${fmtYear(centuries[idx] ?? 0)}</b><br/>Branch splits: <b>${v}</b><br/>Total clades: ${s.clade_count}`);
          })
          .on('mouseleave', tipHide);
      }
      svg.append('g').attr('transform', `translate(${m.left},0)`).call(d3.axisLeft(y).ticks(6)).selectAll('text').style('fill', 'var(--ink-muted)');
    }

    svg
      .append('g')
      .attr('transform', `translate(0,${height - m.bottom})`)
      .call(d3.axisBottom(x).ticks(narrow ? 4 : 9).tickFormat((v) => fmtYear(Number(v))))
      .selectAll('text')
      .style('fill', 'var(--ink-muted)');

    renderCumulative();
  }

  // Wire controls
  document.querySelectorAll<HTMLButtonElement>('#ltt-metric-toggle .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      metric = (btn.dataset.metric as LttMetric) || 'share';
      document.querySelectorAll('#ltt-metric-toggle .seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
      redraw();
    });
  });
  document.querySelectorAll<HTMLButtonElement>('#ltt-smooth-toggle .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      smooth = (btn.dataset.smooth as LttSmooth) || 'ci';
      document.querySelectorAll('#ltt-smooth-toggle .seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
      redraw();
    });
  });
  climateChk?.addEventListener('change', () => {
    showClimate = Boolean(climateChk.checked);
    redraw();
  });

  prevBtn?.addEventListener('click', () => {
    activeActIdx = activeActIdx === null ? IRISH_ACTS.length - 1 : (activeActIdx - 1 + IRISH_ACTS.length) % IRISH_ACTS.length;
    renderStoryUI();
    redraw();
  });
  nextBtn?.addEventListener('click', () => {
    activeActIdx = activeActIdx === null ? 0 : (activeActIdx + 1) % IRISH_ACTS.length;
    renderStoryUI();
    redraw();
  });
  clearBtn?.addEventListener('click', () => {
    if (storyTimer !== null) {
      window.clearInterval(storyTimer);
      storyTimer = null;
      if (playBtn) playBtn.textContent = '▶ Play 5-Act Story';
    }
    activeActIdx = null;
    renderStoryUI();
    redraw();
  });
  playBtn?.addEventListener('click', () => {
    if (storyTimer !== null) {
      window.clearInterval(storyTimer);
      storyTimer = null;
      playBtn.textContent = '▶ Play 5-Act Story';
      return;
    }
    activeActIdx = 0;
    renderStoryUI();
    redraw();
    playBtn.textContent = '⏸ Pause';
    storyTimer = window.setInterval(() => {
      if (activeActIdx === null || activeActIdx >= IRISH_ACTS.length - 1) {
        if (storyTimer !== null) window.clearInterval(storyTimer);
        storyTimer = null;
        playBtn.textContent = '▶ Play 5-Act Story';
        return;
      }
      activeActIdx += 1;
      renderStoryUI();
      redraw();
    }, 3200);
  });

  renderStoryUI();
  renderPills();
  renderInsights();
  redraw();

  return { redraw };
}
