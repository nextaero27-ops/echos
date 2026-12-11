// LISTENING STATS — built only from recorded listening time.
import { api } from '../api.js';
import { html, raw, esc, $, $$, fmtHours, fmtDuration, fmtBytes, localDay } from '../util.js';
import { chIcon } from '../icons.js';
import { ctx, header, art, segmented, placePills, emptyState } from '../ui.js';

const RANGES = [['week', 'Week'], ['month', 'Month'], ['year', 'Year'], ['all', 'All']];

export async function statsView(view) {
  let range = 'month'; let scope = 'me';
  view.innerHTML = html`${header('Listening Stats')}<div id="sctl"></div><div id="sbody"></div>`.toString();
  const ctl = () => {
    $('#sctl').innerHTML = html`${segmented('range', RANGES, RANGES.some((r) => r[0] === range) ? range : '', '')}
      <div style="display:flex;justify-content:center;gap:8px;margin:0 var(--pad) 12px;flex-wrap:wrap">${segmented('scope', [['me', 'Me'], ['household', 'Household']], scope, 'inline')}<span id="yrs"></span></div>`.toString();
    placePills(view);
  };
  const load = async () => {
    const d = await api.get(`/api/stats?range=${range}&scope=${scope}`);
    $('#yrs').innerHTML = d.years.length ? `<select class="chip" id="ysel" aria-label="Year retrospective"><option value="">Year in review…</option>${d.years.map((y) => `<option ${y === range ? 'selected' : ''}>${esc(y)}</option>`).join('')}</select>` : '';
    $('#ysel')?.addEventListener('change', (e) => { if (e.target.value) { range = e.target.value; ctl(); load(); } });
    draw(d);
  };
  view.addEventListener('click', (e) => {
    const b = e.target.closest('.seg button'); if (!b) return;
    const name = b.closest('.seg').dataset.seg;
    if (name === 'range') range = b.dataset.v; else scope = b.dataset.v;
    ctl(); load();
  });
  ctl(); await load();
}

function draw(d) {
  const body = $('#sbody'); const t = d.totals || {};
  const lib = d.library;
  const libPanel = html`<div class="sec"><h2>Collection</h2></div><div class="big">
    <div class="bigc"><div class="v">${lib?.albums ?? '—'}</div><div class="l">Albums · ${lib?.tracks ?? '—'} tracks</div></div>
    <div class="bigc"><div class="v">${d.vinylCount}</div><div class="l">Vinyl records</div></div>
    <div class="bigc"><div class="v">${lib?.artists ?? '—'}</div><div class="l">Artists</div></div>
    <div class="bigc"><div class="v" style="font-size:clamp(24px,7vw,34px)">${lib ? fmtBytes(lib.musicBytes) : '—'}</div><div class="l">Digital library size</div></div></div>`;
  if (!t.seconds) {
    body.innerHTML = html`${raw(emptyState(chIcon('stats'), 'No listening recorded here yet', d.firstDay
      ? `ECHOS started recording on ${d.firstDay}. Nothing was played in this range.`
      : 'ECHOS counts the time you actually listen, starting from your first play. Nothing is estimated or imported.'))}${libPanel}`.toString();
    return;
  }
  const users = new Map(d.users.map((u, i) => [u.id, { ...u, s: i % 2 ? 's2' : 's1' }]));
  const series = buildSeries(d);
  const max = Math.max(1, ...series.cols.map((c) => c.total));
  const lab = (s) => (s >= 3600 ? `${(s / 3600).toFixed(1)} h` : `${Math.round(s / 60)} min`);
  const topRow = (x, i, maxS, sub, cover) => html`<div class="tl"><span class="rk">${i + 1}</span>${cover ? art(cover, 80) : raw('<span></span>')}
    <span><b>${x.name || 'Unknown'}</b><small>${sub}</small><div class="hb" style="width:${Math.max(4, (x.seconds / maxS) * 100)}%"></div></span><span class="v">${lab(x.seconds)}</span></div>`;
  const year = /^\d{4}$/.test(d.range);
  body.innerHTML = html`
    ${year ? retro(d) : ''}
    <div class="big">
      <div class="bigc hero"><div class="v">${t.seconds < 3600 ? Math.round(t.seconds / 60) : fmtHours(t.seconds)}<small>${t.seconds < 3600 ? 'minutes' : 'hours'}</small></div><div class="l">Listened ${rangeLabel(d)}${d.scope === 'household' ? ' by the household' : ''}</div></div>
      <div class="bigc"><div class="v">${t.plays}</div><div class="l">Plays (30 s or half the track)</div></div>
      <div class="bigc"><div class="v">${t.completed}</div><div class="l">Heard all the way through</div></div>
      <div class="bigc"><div class="v">${t.artists}</div><div class="l">Artists explored</div></div>
      <div class="bigc"><div class="v">${t.days}</div><div class="l">Days with music</div></div>
    </div>
    <div class="panel" style="margin-top:12px"><b>Listening time</b>
      <div class="chart" role="img" aria-label="Listening time by ${series.unit}">${series.cols.map((c) => html`<div class="col" title="${c.label}: ${lab(c.total)}">${c.parts.map((p) => html`<i class="${p.s}" style="height:${(p.v / max) * 100}%"></i>`)}</div>`)}</div>
      <div class="axis"><span>${series.cols[0]?.label}</span><span>${series.cols[series.cols.length - 1]?.label}</span></div>
      ${d.scope === 'household' ? html`<div class="legend">${[...users.values()].map((u) => html`<span><i class="${u.s}" style="background:${u.s === 's1' ? '#0066FF' : '#7768FF'}"></i>${u.name}</span>`)}</div>` : ''}</div>
    <div class="panel"><b>Most-played artists</b><div class="toplist">${d.topArtists.map((x, i) => topRow(x, i, d.topArtists[0].seconds, `${x.plays} plays`))}</div></div>
    <div class="panel"><b>Most-played albums</b><div class="toplist">${d.topAlbums.map((x, i) => topRow(x, i, d.topAlbums[0].seconds, `${x.artist || ''} · ${x.plays} plays`, x.id ? `al-${x.id}` : null))}</div></div>
    <div class="panel"><b>Most-played tracks</b><div class="toplist">${d.topTracks.map((x, i) => topRow(x, i, Math.max(...d.topTracks.map((y) => y.seconds)), `${x.artist || ''} · ${x.plays} plays${x.completed ? ` · ${x.completed} complete` : ''}`, x.albumId ? `al-${x.albumId}` : null))}</div></div>
    <div class="panel"><b>Genres</b><div style="display:grid;gap:6px;margin-top:8px">${d.genres.map((g) => html`<div class="gbar"><span>${g.name}</span><span class="t"><i style="width:${(g.seconds / d.genres[0].seconds) * 100}%"></i></span><span>${Math.round((g.seconds / t.seconds) * 100)}%</span></div>`)}</div></div>
    <div class="panel"><b>Activity, last 12 months</b>${raw(calendar(d.calendar))}<div class="legend"><span>Less</span>${[0, 1, 2, 3, 4].map((l) => `<span><i class="cal-l" style="background:${['#E4EEF5', '#B8F9FF', '#4FDDFF', '#0FA8F2', '#0066FF'][l]}"></i></span>`).join('')}<span>More</span></div></div>
    ${libPanel}
    <p class="mut small" style="text-align:center;margin:16px var(--pad) 8px">Starting a track doesn't count as hearing it. These numbers are seconds actually played in ECHOS.</p>`.toString();
}

function rangeLabel(d) {
  return { week: 'in the last 7 days', month: 'in the last 30 days', year: 'in the last 12 months', all: 'since you started' }[d.range] || `in ${d.range}`;
}

function buildSeries(d) {
  const byMonth = d.range === 'year' || d.range === 'all' || /^\d{4}$/.test(d.range);
  const keys = []; const now = new Date();
  if (!byMonth) {
    const n = d.range === 'week' ? 7 : 30;
    for (let i = n - 1; i >= 0; i--) { const x = new Date(now); x.setDate(x.getDate() - i); keys.push(localDay(x)); }
  } else {
    let start; let end;
    if (/^\d{4}$/.test(d.range)) { start = new Date(+d.range, 0, 1); end = new Date(+d.range, 11, 1); }
    else if (d.range === 'year') { end = new Date(now.getFullYear(), now.getMonth(), 1); start = new Date(end); start.setMonth(start.getMonth() - 11); }
    else { end = new Date(now.getFullYear(), now.getMonth(), 1); const f = d.firstDay ? new Date(`${d.firstDay}T12:00:00`) : end; start = new Date(f.getFullYear(), f.getMonth(), 1); }
    for (let x = new Date(start); x <= end; x.setMonth(x.getMonth() + 1)) keys.push(`${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}`);
  }
  const userIdx = new Map(d.users.map((u, i) => [u.id, i % 2 ? 's2' : 's1']));
  const cols = keys.map((k) => {
    const rows = d.byDay.filter((r) => (byMonth ? r.day.slice(0, 7) : r.day) === k);
    const parts = d.scope === 'household'
      ? [...userIdx.entries()].map(([uid, s]) => ({ s, v: rows.filter((r) => r.user === uid).reduce((a, r) => a + r.seconds, 0) }))
      : [{ s: 's0', v: rows.reduce((a, r) => a + r.seconds, 0) }];
    const label = byMonth ? new Date(`${k}-15T12:00:00`).toLocaleDateString(undefined, { month: 'short', year: '2-digit' }) : new Date(`${k}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    return { label, parts, total: parts.reduce((a, p) => a + p.v, 0) };
  });
  return { cols, unit: byMonth ? 'month' : 'day' };
}

function calendar(rows) {
  const m = new Map(rows.map((r) => [r.day, r.seconds]));
  const end = new Date(); const start = new Date(end); start.setDate(start.getDate() - 364 - start.getDay());
  const vals = [...m.values()].sort((a, b) => a - b); const q = (p) => vals[Math.floor(p * (vals.length - 1))] || 1;
  const cells = [];
  for (let x = new Date(start); x <= end; x.setDate(x.getDate() + 1)) {
    const s = m.get(localDay(x)) || 0; const l = !s ? 0 : s <= q(0.25) ? 1 : s <= q(0.5) ? 2 : s <= q(0.8) ? 3 : 4;
    cells.push(`<i class="${l ? `l${l}` : ''}" title="${localDay(x)}: ${Math.round(s / 60)} min"></i>`);
  }
  return `<div class="cal" style="margin-top:10px">${cells.join('')}</div>`;
}

function retro(d) {
  const t = d.totals;
  return html`<div class="retro"><h3>${d.range} in listening</h3><dl>
    <dt>TIME</dt><dd>${fmtDuration(t.seconds)}</dd>
    ${d.topArtists[0] ? html`<dt>TOP ARTIST</dt><dd>${d.topArtists[0].name}</dd>` : ''}
    ${d.topAlbums[0] ? html`<dt>TOP ALBUM</dt><dd>${d.topAlbums[0].name}</dd>` : ''}
    ${d.topTracks[0] ? html`<dt>TOP TRACK</dt><dd>${d.topTracks[0].name}</dd>` : ''}
    <dt>EXPLORED</dt><dd>${t.artists} artists · ${t.albums} albums</dd>
    <dt>DAYS</dt><dd>${t.days} days with music</dd></dl></div>`;
}
