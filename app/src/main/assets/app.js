// Salina Crossroads HM Training — adaptive daily glance app (v2).
import { PLAN } from "./plan.js";
import { Store, Adaptive, todayISO, parseISO, daysBetween } from "./data.js";

// ---------- DOM helpers ----------
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmtDate = (s, opts = { weekday: "short", month: "short", day: "numeric" }) => parseISO(s).toLocaleDateString(undefined, opts);

// ---------- Plan navigation ----------
const ACTIVITY_KIND = { Run: "run", Strength: "strength", Bike: "cross", "Stationary bike": "cross", Stairmaster: "cross", Rest: "rest" };
const isRaceDay = (day) => /RACE DAY/.test(day.detail || "");
const activityKind = (day) => isRaceDay(day) ? "race" : (ACTIVITY_KIND[day.activity] || "rest");
function findToday() {
  const today = todayISO();
  for (const w of PLAN.weeks)
    for (const d of w.days)
      if (d.date === today) return { week: w, day: d, isToday: true };
  if (today < PLAN.weeks[0].days[0].date) return { week: PLAN.weeks[0], day: PLAN.weeks[0].days[0], isToday: false, before: true };
  const lw = PLAN.weeks[PLAN.weeks.length - 1];
  return { week: lw, day: lw.days[lw.days.length - 1], isToday: false, after: true };
}
function findCurrentWeek() {
  const today = todayISO();
  for (const w of PLAN.weeks) if (today >= w.days[0].date && today <= w.days[6].date) return w;
  if (today < PLAN.weeks[0].days[0].date) return PLAN.weeks[0];
  return PLAN.weeks[PLAN.weeks.length - 1];
}

// ---------- Countdown ----------
function renderCountdown() {
  const profile = Adaptive.profile(Store.load());
  const days = daysBetween(todayISO(), profile.race_date);
  const el = $("#countdown");
  if (!el) return;
  if (days > 0) el.textContent = `${days} day${days === 1 ? "" : "s"} to race  •  ${fmtDate(profile.race_date)}`;
  else if (days === 0) el.textContent = `🏁 Race day — ${fmtDate(profile.race_date)}`;
  else el.textContent = `Race complete (${-days} day${-days === 1 ? "" : "s"} ago)`;
}

// ---------- TODAY VIEW ----------
function renderToday() {
  const state = Store.load();
  const r = findToday();
  const { week, day, isToday, before, after } = r;
  const adapted = Adaptive.adaptCalories(state, week);
  const usedActual = adapted.projected_weight_lb !== week.calories.projected_weight_lb ||
                     adapted.bmr !== week.calories.bmr;
  const cls = activityKind(day);
  const heroCls = `hero phase-${week.phase_id}` + (cls === "rest" ? " rest" : "") + (cls === "race" ? " race" : "");

  const dateLine = isToday
    ? `Today · ${fmtDate(day.date, { weekday: "long", month: "long", day: "numeric" })}`
    : before ? `Plan starts ${fmtDate(day.date, { weekday: "long", month: "long", day: "numeric" })}`
    : after  ? `Plan complete · ${fmtDate(day.date, { weekday: "long", month: "long", day: "numeric" })}`
    : fmtDate(day.date, { weekday: "long", month: "long", day: "numeric" });

  let activityTitle = day.activity;
  if (isRaceDay(day)) activityTitle = "🏁 Race Day";
  else if (day.activity === "Run" && day.miles) activityTitle = `${day.miles} mi Run`;
  else if (day.activity === "Strength") {
    const m = day.detail.match(/^STRENGTH ([AB])/);
    activityTitle = m ? `Strength ${m[1]}` : "Strength";
  } else if (day.activity === "Stationary bike") activityTitle = "Bike (Cross-Train)";
  else if (day.activity === "Stairmaster") activityTitle = "Stairmaster (Cross-Train)";
  else if (day.activity === "Rest") activityTitle = "Rest Day";

  const stats = [];
  if (day.miles) stats.push({ label: "Miles", value: day.miles });
  if (day.duration_min) stats.push({ label: "Duration", value: `${day.duration_min}m` });
  if (day.hr_zone && day.hr_zone !== "—") {
    const z = (day.hr_zone.match(/Z(\d)/) || [])[1];
    stats.push({ label: "HR Zone", value: day.hr_zone, zone: z ? `zone-z${z}` : "" });
  }
  if (day.est_kcal) stats.push({ label: "Est Burn", value: `${day.est_kcal}`, sub: "kcal" });

  const profile = Adaptive.profile(state);
  const daysLeft = daysBetween(todayISO(), profile.race_date);
  const countdownHTML = daysLeft >= 0
    ? `<div class="countdown-card">
        <div class="left">
          <div><b>Salina Crossroads HM</b></div>
          <div class="muted">${fmtDate(profile.race_date, { weekday: "long", month: "long", day: "numeric", year: "numeric" })}</div>
        </div>
        <div class="num">${daysLeft}<small>${daysLeft === 1 ? "day" : "days"}</small></div>
      </div>` : "";

  // Workout completion bar (only for "today")
  const todayLog = isToday ? Store.workoutByDate(state, day.date) : null;
  const completionHTML = isToday ? `
    <div class="card compact completion-card">
      <div class="card-title">Today's Workout</div>
      <div class="seg-control" role="radiogroup">
        <button class="seg ${todayLog?.status === "done" ? "active done" : ""}" data-status="done">✓ Done</button>
        <button class="seg ${todayLog?.status === "modified" ? "active modified" : ""}" data-status="modified">~ Modified</button>
        <button class="seg ${todayLog?.status === "skipped" ? "active skipped" : ""}" data-status="skipped">✗ Skipped</button>
        <button class="seg ${!todayLog ? "active clear" : ""}" data-status="">Clear</button>
      </div>
      <input type="text" class="note-input" id="workout-note" placeholder="One-line note (optional)" value="${esc(todayLog?.note || "")}" maxlength="160" />
    </div>
  ` : "";

  const fuelHTML = `
    <div class="fuel-card">
      <div class="card-title">Today's Fueling Target ${usedActual ? '<span class="tag adapt">ADAPTED</span>' : ""}</div>
      <div class="fuel-grid">
        <div>
          <div class="fuel-target">${adapted.daily_intake_target.toLocaleString()} <small>kcal</small></div>
          <div class="muted" style="font-size:12px;margin-top:4px">${cls === "rest" || cls === "strength" ? "Rest/light day → bottom of range" : "Hard training day → top of range"}</div>
        </div>
        <div class="fuel-macro"><div class="v">${adapted.protein_g_target}g</div><div class="l">Protein</div></div>
        <div class="fuel-macro"><div class="v">${adapted.fat_g_min}g</div><div class="l">Fat min</div></div>
      </div>
      <div class="muted" style="font-size:12px;margin-top:10px;line-height:1.45">
        ${usedActual ? "Using your <b style='color:var(--accent-cool)'>logged weight</b>: " : "Projected weight this week: "}
        <b style="color:var(--text)">${adapted.projected_weight_lb} lb</b> ·
        BMR <b style="color:var(--text)">${adapted.bmr.toLocaleString()}</b> ·
        Daily TDEE <b style="color:var(--text)">${adapted.daily_tdee.toLocaleString()}</b>
      </div>
    </div>`;

  return `
    ${countdownHTML}
    <div class="${heroCls}">
      <div class="hero-meta">
        <span class="phase-pill p${week.phase_id}">Phase ${week.phase_id} · ${esc(week.phase_name)}</span>
        <span>Week ${week.week} of ${PLAN.total_weeks}</span>
      </div>
      <div class="hero-day">${esc(dateLine)}</div>
      <div class="hero-activity ${cls}">${todayLog?.status === "done" ? "✓ " : ""}${esc(activityTitle)}</div>
      <div class="hero-detail">${esc(day.detail)}</div>
      ${stats.length ? `<div class="hero-stats">${stats.map(s => `
        <div class="stat ${s.zone || ""}">
          <div class="stat-label">${esc(s.label)}</div>
          <div class="stat-value">${esc(String(s.value))}</div>
          ${s.sub ? `<div class="stat-sub">${esc(s.sub)}</div>` : ""}
        </div>`).join("")}</div>` : ""}
    </div>
    ${completionHTML}
    ${fuelHTML}
    ${cls === "rest" ? `
      <div class="card compact">
        <div class="card-title">Rest Day Reminders</div>
        <ul class="bullets" style="font-size:13px">
          <li>Sleep 7–9 hrs tonight. This is when adaptation happens.</li>
          <li>Hydrate baseline (~0.5–1.0 oz fluid/lb bodyweight).</li>
          <li>Light mobility/foam roll if stiff. NOT a workout.</li>
          <li>Hit bottom of calorie range — rest day means full deficit.</li>
        </ul>
      </div>` : ""}
    ${cls === "run" && day.duration_min > 60 ? `
      <div class="card compact">
        <div class="card-title">Long Run Fueling Protocol</div>
        <ul class="bullets" style="font-size:13px">
          <li>30–50g carbs 30–60 min before. 8–12 oz water.</li>
          <li>1 gel (25–30g carbs) every 30–40 min after the first 45 min.</li>
          <li>Sip 4–6 oz water/electrolyte every 15 min.</li>
          <li>Within 60 min after: 30g protein + 50–80g carbs.</li>
        </ul>
      </div>` : ""}
    ${isRaceDay(day) ? `
      <div class="card compact" style="border-color:var(--accent-hot)">
        <div class="card-title" style="color:var(--accent-hot)">Race Day Pacing</div>
        <table class="ref-table">
          <thead><tr><th>Miles</th><th>Pace</th><th>HR</th><th>Cue</th></tr></thead>
          <tbody>
            <tr><td><b>1-3</b></td><td>11:30-11:35</td><td>165-175</td><td>Will FEEL too easy. RESIST.</td></tr>
            <tr><td><b>4-7</b></td><td>11:25-11:32</td><td>175-185</td><td>Lock rhythm. Gel @ mile 4.</td></tr>
            <tr><td><b>8-10</b></td><td>11:25-11:32</td><td>180-188</td><td>Gel @ mile 8. Stay patient.</td></tr>
            <tr><td><b>11-13</b></td><td>11:20-11:30</td><td>188-195</td><td>Race starts now. Empty the tank.</td></tr>
          </tbody>
        </table>
      </div>` : ""}
    <div class="foot-note">${PLAN.weeks[0].days[0].date} → ${PLAN.race.date} · 27 weeks · sub-2:30 / 250→225 lb</div>
  `;
}

function bindTodayHandlers() {
  const r = findToday();
  if (!r.isToday) return;
  $$(".seg-control .seg").forEach(btn => {
    btn.addEventListener("click", () => {
      const status = btn.dataset.status;
      const note = $("#workout-note")?.value || "";
      const state = Store.load();
      Store.setWorkout(state, r.day.date, status, note);
      setView("today");
    });
  });
  const note = $("#workout-note");
  if (note) {
    note.addEventListener("change", () => {
      const log = Store.workoutByDate(Store.load(), r.day.date);
      if (log) {
        const state = Store.load();
        Store.setWorkout(state, r.day.date, log.status, note.value);
      }
    });
  }
}

// ---------- WEEK VIEW ----------
function renderWeek() {
  const state = Store.load();
  const w = findCurrentWeek();
  const today = todayISO();
  const adapted = Adaptive.adaptCalories(state, w);

  const summary = `
    <div class="week-summary">
      <div><div class="card-title" style="margin-bottom:4px">Week</div><div style="font-size:22px;font-weight:800">${w.week} <span class="muted" style="font-size:13px">/ ${PLAN.total_weeks}</span></div></div>
      <div><div class="card-title" style="margin-bottom:4px">Phase</div><div style="font-size:14px;font-weight:700"><span class="phase-pill p${w.phase_id}">P${w.phase_id}</span> ${esc(w.phase_name)}</div></div>
      <div><div class="card-title" style="margin-bottom:4px">Total Miles</div><div style="font-size:22px;font-weight:800">${w.total_miles}</div></div>
      <div><div class="card-title" style="margin-bottom:4px">Long Run</div><div style="font-size:22px;font-weight:800">${w.long_miles}</div></div>
    </div>
    <div class="week-summary" style="grid-template-columns:repeat(3,1fr)">
      <div><div class="card-title" style="margin-bottom:4px">Daily kcal</div><div style="font-size:18px;font-weight:700">${adapted.daily_intake_target.toLocaleString()}</div></div>
      <div><div class="card-title" style="margin-bottom:4px">Protein/day</div><div style="font-size:18px;font-weight:700">${adapted.protein_g_target}g</div></div>
      <div><div class="card-title" style="margin-bottom:4px">Weight</div><div style="font-size:18px;font-weight:700">${adapted.projected_weight_lb}<span class="muted" style="font-size:12px">lb</span></div></div>
    </div>
  `;

  const dayRows = w.days.map(d => {
    const cls = activityKind(d);
    const isToday = d.date === today;
    const dDate = parseISO(d.date);
    const log = Store.workoutByDate(state, d.date);
    let title = d.activity;
    if (isRaceDay(d)) title = "🏁 RACE DAY";
    else if (d.activity === "Stationary bike") title = "Bike";
    else if (d.activity === "Run" && d.miles) title = `Run · ${d.miles} mi`;
    else if (d.activity === "Strength") {
      const m = d.detail.match(/^STRENGTH ([AB])/);
      title = m ? `Strength ${m[1]}` : "Strength";
    }
    const stats = [];
    if (d.miles) stats.push(`<b>${d.miles}</b>mi`);
    if (d.duration_min) stats.push(`<b>${d.duration_min}</b>m`);
    const statusBadge = log ? `<span class="status-${log.status}">${log.status === "done" ? "✓" : log.status === "modified" ? "~" : "✗"}</span>` : "";
    return `
      <div class="day-row ${isToday ? "today" : ""} ${cls === "race" ? "race" : ""}">
        <div>
          <div class="day-name">${esc(d.day_name)}</div>
          <div class="day-date">${dDate.getDate()}</div>
        </div>
        <div>
          <div class="day-activity ${cls}">${statusBadge}${esc(title)}${isToday ? ' <span class="tag" style="color:var(--accent);background:rgba(78,161,255,0.12)">TODAY</span>' : ""}</div>
          <div class="day-detail">${esc(d.detail)}</div>
          ${log?.note ? `<div class="day-note">📝 ${esc(log.note)}</div>` : ""}
        </div>
        <div class="day-stats">${stats.join(" · ") || "&nbsp;"}</div>
      </div>
    `;
  }).join("");

  return `
    ${summary}
    <div class="section-title">Daily Schedule · ${fmtDate(w.days[0].date)} – ${fmtDate(w.days[6].date)}</div>
    ${dayRows}
  `;
}

// ---------- TRACK VIEW ----------
let trackTab = "weight"; // weight | paces | workouts

function renderTrack() {
  const state = Store.load();
  return `
    <div class="card compact">
      <div class="seg-control track-tabs" role="radiogroup">
        <button class="seg ${trackTab === "weight" ? "active" : ""}" data-tab="weight">Weight</button>
        <button class="seg ${trackTab === "paces" ? "active" : ""}" data-tab="paces">Paces</button>
        <button class="seg ${trackTab === "workouts" ? "active" : ""}" data-tab="workouts">Workouts</button>
      </div>
    </div>
    ${trackTab === "weight" ? renderWeightSection(state) : ""}
    ${trackTab === "paces" ? renderPaceSection(state) : ""}
    ${trackTab === "workouts" ? renderWorkoutSection(state) : ""}
  `;
}

function bindTrackHandlers() {
  $$(".track-tabs .seg").forEach(b => b.addEventListener("click", () => {
    trackTab = b.dataset.tab;
    setView("track");
  }));
  if (trackTab === "weight") bindWeightHandlers();
  if (trackTab === "paces") bindPaceHandlers();
  if (trackTab === "workouts") bindWorkoutHandlers();
}

// ---------- Weight section ----------
function renderWeightSection(state) {
  const sorted = Store.weightsSorted(state);
  const trend = Adaptive.weightTrend(state);
  const profile = Adaptive.profile(state);
  const today = todayISO();
  const recentEntry = sorted.length ? sorted[sorted.length - 1] : null;
  const trendCard = trend ? `
    <div class="card compact">
      <div class="card-title">Trend</div>
      <div class="kv-grid">
        <div><div class="muted">Latest</div><div class="big">${trend.currentLatest} lb</div></div>
        <div><div class="muted">Slope</div><div class="big">${trend.slopePerWeek >= 0 ? "+" : ""}${trend.slopePerWeek.toFixed(2)} lb/wk</div></div>
        <div><div class="muted">Race-day projection</div><div class="big">${trend.projectedRaceWeight} lb</div></div>
        <div><div class="muted">Goal</div><div class="big">${profile.weight_goal_lb} lb</div></div>
      </div>
    </div>` : `
    <div class="card compact">
      <div class="card-title">Trend</div>
      <div class="muted">Log at least 2 weights to see your projection.</div>
    </div>`;

  const chart = renderWeightChart(sorted, profile);

  const list = sorted.length ? sorted.slice().reverse().map(w => `
    <div class="entry-row">
      <div class="entry-date">${fmtDate(w.date, { month: "short", day: "numeric", year: "numeric" })}</div>
      <div class="entry-value"><b>${w.weight_lb}</b> lb</div>
      <button class="btn-delete" data-date="${esc(w.date)}" aria-label="Delete">×</button>
    </div>`).join("") : `<div class="muted" style="padding:14px;text-align:center">No entries yet.</div>`;

  return `
    <div class="card compact">
      <div class="card-title">Log Weight</div>
      <form class="form-row" id="weight-form">
        <input type="date" id="weight-date" value="${today}" max="${today}" />
        <input type="number" id="weight-value" min="100" max="500" step="0.1" placeholder="Weight (lb)" inputmode="decimal" required />
        <button type="submit" class="btn-primary">Save</button>
      </form>
      ${recentEntry ? `<div class="muted" style="font-size:12px;margin-top:8px">Last entry: ${recentEntry.weight_lb} lb on ${fmtDate(recentEntry.date)}</div>` : ""}
    </div>
    ${trendCard}
    <div class="card compact"><div class="card-title">Chart</div>${chart}</div>
    <div class="card compact">
      <div class="card-title">Entries (${sorted.length})</div>
      ${list}
    </div>
  `;
}

function bindWeightHandlers() {
  const form = $("#weight-form");
  if (form) form.addEventListener("submit", (e) => {
    e.preventDefault();
    const date = $("#weight-date").value;
    const value = parseFloat($("#weight-value").value);
    if (!date || isNaN(value)) return;
    const state = Store.load();
    Store.addWeight(state, date, value);
    setView("track");
  });
  $$(".btn-delete[data-date]").forEach(btn => btn.addEventListener("click", () => {
    if (!confirm("Delete this entry?")) return;
    const state = Store.load();
    Store.removeWeight(state, btn.dataset.date);
    setView("track");
  }));
}

function renderWeightChart(weights, profile) {
  if (weights.length < 2) return `<div class="muted" style="padding:14px;text-align:center">Need 2+ entries to draw a chart.</div>`;
  const W = 600, H = 220, P = 30;
  const xs = weights.map(w => parseISO(w.date).getTime());
  const ys = weights.map(w => Number(w.weight_lb));
  const xMin = Math.min(...xs), xMax = Math.max(...xs);
  const goal = profile.weight_goal_lb;
  const start = profile.weight_start_lb;
  const yMin = Math.min(goal, ...ys) - 2;
  const yMax = Math.max(start, ...ys) + 2;
  const xScale = (x) => P + ((x - xMin) / Math.max(xMax - xMin, 1)) * (W - 2*P);
  const yScale = (y) => H - P - ((y - yMin) / Math.max(yMax - yMin, 0.1)) * (H - 2*P);
  const points = weights.map(w => `${xScale(parseISO(w.date).getTime())},${yScale(w.weight_lb)}`).join(" ");
  const goalY = yScale(goal);
  const startY = yScale(start);
  return `
    <svg viewBox="0 0 ${W} ${H}" class="chart" xmlns="http://www.w3.org/2000/svg">
      <line x1="${P}" y1="${startY}" x2="${W-P}" y2="${startY}" stroke="#6C7A93" stroke-width="1" stroke-dasharray="3 3" opacity="0.5"/>
      <text x="${W-P}" y="${startY-4}" text-anchor="end" fill="#6C7A93" font-size="11">Start ${start}</text>
      <line x1="${P}" y1="${goalY}" x2="${W-P}" y2="${goalY}" stroke="#4DDCA8" stroke-width="1" stroke-dasharray="3 3" opacity="0.7"/>
      <text x="${W-P}" y="${goalY-4}" text-anchor="end" fill="#4DDCA8" font-size="11">Goal ${goal}</text>
      <polyline points="${points}" fill="none" stroke="#4EA1FF" stroke-width="2"/>
      ${weights.map(w => `<circle cx="${xScale(parseISO(w.date).getTime())}" cy="${yScale(w.weight_lb)}" r="3" fill="#4EA1FF"/>`).join("")}
      <text x="${P}" y="${H-8}" fill="#6C7A93" font-size="11">${fmtDate(weights[0].date, { month:"short", day:"numeric"})}</text>
      <text x="${W-P}" y="${H-8}" text-anchor="end" fill="#6C7A93" font-size="11">${fmtDate(weights[weights.length-1].date, {month:"short", day:"numeric"})}</text>
    </svg>
  `;
}

// ---------- Pace section ----------
const PACE_TYPES = [
  { id: "easy", label: "Easy / Z2" },
  { id: "long", label: "Long Run" },
  { id: "tempo", label: "Tempo / Z4" },
  { id: "race", label: "Race Pace" },
  { id: "interval", label: "Interval / Z5" },
  { id: "5k", label: "5K Time Trial" },
  { id: "other", label: "Other" },
];

function renderPaceSection(state) {
  const sorted = Store.pacesSorted(state).reverse();
  const today = todayISO();
  const benchmarks = Adaptive.recentBenchmarks(state);
  const benchmarkCard = `
    <div class="card compact">
      <div class="card-title">Recent Benchmarks (last 30 days)</div>
      <div class="kv-grid">
        ${["easy","tempo","race","interval"].map(cat => {
          const v = benchmarks[cat];
          return `<div><div class="muted">${cat[0].toUpperCase()+cat.slice(1)}</div><div class="big">${v ? fmtPace(v) : "—"}</div></div>`;
        }).join("")}
      </div>
      <div class="muted" style="font-size:12px;margin-top:8px">Auto-categorized by HR % of max. Logs over 30 days old don't count.</div>
    </div>`;

  const list = sorted.length ? sorted.map(p => {
    const paceMin = p.distance_mi > 0 ? (p.time_sec / 60) / p.distance_mi : 0;
    const profile = Adaptive.profile(state);
    const hrPct = profile.max_hr ? Math.round(p.avg_hr / profile.max_hr * 100) : 0;
    return `
      <div class="entry-row pace-entry">
        <div>
          <div class="entry-date">${fmtDate(p.date, { month:"short", day:"numeric", year:"numeric"})}</div>
          <div class="muted" style="font-size:12px">${esc(typeLabel(p.type))}${p.notes ? ` · ${esc(p.notes)}` : ""}</div>
        </div>
        <div class="entry-value">
          <div><b>${fmtPace(paceMin)}</b>/mi</div>
          <div class="muted" style="font-size:11px">${p.distance_mi}mi · ${fmtTime(p.time_sec)} · HR ${p.avg_hr}${hrPct ? ` (${hrPct}%)` : ""}</div>
        </div>
        <button class="btn-delete" data-date="${esc(p.date)}" data-type="${esc(p.type)}" aria-label="Delete">×</button>
      </div>`;
  }).join("") : `<div class="muted" style="padding:14px;text-align:center">No paces logged yet.</div>`;

  return `
    <div class="card compact">
      <div class="card-title">Log a Workout Pace</div>
      <form class="pace-form" id="pace-form">
        <div class="pace-form-row">
          <input type="date" id="pace-date" value="${today}" max="${today}" />
          <select id="pace-type">${PACE_TYPES.map(t => `<option value="${t.id}">${t.label}</option>`).join("")}</select>
        </div>
        <div class="pace-form-row">
          <input type="number" id="pace-distance" min="0" max="50" step="0.01" placeholder="Distance (mi)" inputmode="decimal" required />
          <input type="text" id="pace-time" placeholder="Time (e.g. 45:30 or 1:32:14)" required />
        </div>
        <div class="pace-form-row">
          <input type="number" id="pace-hr" min="50" max="220" step="1" placeholder="Avg HR (bpm)" inputmode="numeric" required />
          <input type="text" id="pace-notes" placeholder="Notes (optional)" maxlength="120" />
        </div>
        <button type="submit" class="btn-primary">Save Pace</button>
      </form>
    </div>
    ${benchmarkCard}
    <div class="card compact"><div class="card-title">Pace Chart</div>${renderPaceChart(Store.pacesSorted(state))}</div>
    <div class="card compact"><div class="card-title">Entries (${sorted.length})</div>${list}</div>
  `;
}

function typeLabel(id) {
  const t = PACE_TYPES.find(x => x.id === id);
  return t ? t.label : id;
}

function fmtPace(min) {
  if (!min || !isFinite(min)) return "—";
  const m = Math.floor(min);
  const s = Math.round((min - m) * 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

function fmtTime(sec) {
  if (!sec) return "—";
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) return `${h}:${String(m).padStart(2,"0")}:${String(s).padStart(2,"0")}`;
  return `${m}:${String(s).padStart(2,"0")}`;
}

function parseTimeStr(s) {
  if (!s) return 0;
  const parts = s.split(":").map(p => parseInt(p, 10));
  if (parts.some(isNaN)) return 0;
  if (parts.length === 3) return parts[0]*3600 + parts[1]*60 + parts[2];
  if (parts.length === 2) return parts[0]*60 + parts[1];
  return parts[0];
}

function bindPaceHandlers() {
  const form = $("#pace-form");
  if (form) form.addEventListener("submit", (e) => {
    e.preventDefault();
    const entry = {
      date: $("#pace-date").value,
      type: $("#pace-type").value,
      distance_mi: parseFloat($("#pace-distance").value),
      time_sec: parseTimeStr($("#pace-time").value),
      avg_hr: parseInt($("#pace-hr").value, 10),
      notes: $("#pace-notes").value || "",
    };
    if (!entry.date || !entry.distance_mi || !entry.time_sec || !entry.avg_hr) {
      alert("Please fill date, distance, time, and HR.");
      return;
    }
    const state = Store.load();
    Store.addPace(state, entry);
    setView("track");
  });
  $$(".btn-delete[data-date][data-type]").forEach(btn => btn.addEventListener("click", () => {
    if (!confirm("Delete this entry?")) return;
    const state = Store.load();
    Store.removePace(state, btn.dataset.date, btn.dataset.type);
    setView("track");
  }));
}

function renderPaceChart(paces) {
  const valid = paces.filter(p => p.distance_mi > 0 && p.time_sec > 0);
  if (valid.length < 2) return `<div class="muted" style="padding:14px;text-align:center">Need 2+ entries to draw a chart.</div>`;
  const W = 600, H = 220, P = 30;
  const xs = valid.map(p => parseISO(p.date).getTime());
  const paceMins = valid.map(p => (p.time_sec / 60) / p.distance_mi);
  const xMin = Math.min(...xs), xMax = Math.max(...xs);
  const yMin = Math.min(...paceMins) - 0.5, yMax = Math.max(...paceMins) + 0.5;
  const xScale = (x) => P + ((x - xMin) / Math.max(xMax - xMin, 1)) * (W - 2*P);
  const yScale = (y) => H - P - ((y - yMin) / Math.max(yMax - yMin, 0.1)) * (H - 2*P);
  // Color points by category
  const colors = { easy: "#4DDCA8", long: "#4DDCA8", tempo: "#FF9D4D", race: "#FF5563", interval: "#FFD166", "5k": "#FFD166", other: "#97A3B9" };
  return `
    <svg viewBox="0 0 ${W} ${H}" class="chart" xmlns="http://www.w3.org/2000/svg">
      ${valid.map(p => {
        const px = xScale(parseISO(p.date).getTime());
        const py = yScale((p.time_sec / 60) / p.distance_mi);
        return `<circle cx="${px}" cy="${py}" r="4" fill="${colors[p.type] || "#4EA1FF"}" stroke="#0B1320" stroke-width="1"/>`;
      }).join("")}
      <text x="${P}" y="${H-8}" fill="#6C7A93" font-size="11">${fmtDate(valid[0].date, { month:"short", day:"numeric"})}</text>
      <text x="${W-P}" y="${H-8}" text-anchor="end" fill="#6C7A93" font-size="11">${fmtDate(valid[valid.length-1].date, {month:"short", day:"numeric"})}</text>
      <text x="${P}" y="${P-8}" fill="#6C7A93" font-size="11">${fmtPace(yMin)}/mi (faster)</text>
      <text x="${P}" y="${H-P+18}" fill="#6C7A93" font-size="11">${fmtPace(yMax)}/mi (slower)</text>
    </svg>
  `;
}

// ---------- Workout section ----------
function renderWorkoutSection(state) {
  const wks = (state.workouts || []).slice().sort((a,b) => b.date.localeCompare(a.date));
  const list = wks.length ? wks.map(w => {
    const planDay = (() => {
      for (const wk of PLAN.weeks) for (const d of wk.days) if (d.date === w.date) return d;
      return null;
    })();
    const cls = planDay ? activityKind(planDay) : "rest";
    const status = w.status === "done" ? "✓ Done" : w.status === "modified" ? "~ Modified" : "✗ Skipped";
    const statusCls = `status-${w.status}`;
    return `
      <div class="entry-row">
        <div>
          <div class="entry-date">${fmtDate(w.date, { weekday:"short", month:"short", day:"numeric"})}</div>
          <div class="muted" style="font-size:12px">${esc(planDay ? planDay.activity : "—")}${planDay?.miles ? ` · ${planDay.miles}mi` : ""}</div>
          ${w.note ? `<div class="day-note">📝 ${esc(w.note)}</div>` : ""}
        </div>
        <div class="entry-value"><span class="${statusCls}">${status}</span></div>
      </div>`;
  }).join("") : `<div class="muted" style="padding:14px;text-align:center">No workouts logged yet. Log today's from the Today tab.</div>`;

  const counts = wks.reduce((a, w) => { a[w.status] = (a[w.status]||0)+1; return a; }, {});
  return `
    <div class="card compact">
      <div class="card-title">Adherence</div>
      <div class="kv-grid">
        <div><div class="muted">Done</div><div class="big" style="color:var(--accent-cool)">${counts.done || 0}</div></div>
        <div><div class="muted">Modified</div><div class="big" style="color:var(--accent-warm)">${counts.modified || 0}</div></div>
        <div><div class="muted">Skipped</div><div class="big" style="color:var(--accent-hot)">${counts.skipped || 0}</div></div>
        <div><div class="muted">Total</div><div class="big">${wks.length}</div></div>
      </div>
    </div>
    <div class="card compact">
      <div class="card-title">History</div>
      ${list}
    </div>
  `;
}
function bindWorkoutHandlers() {}

// ---------- SETTINGS VIEW ----------
function renderSettings() {
  const state = Store.load();
  const profile = Adaptive.profile(state);
  return `
    <div class="card compact">
      <div class="card-title">Profile</div>
      <form class="form-stack" id="profile-form">
        <label>Name <input type="text" id="p-name" value="${esc(profile.name)}" /></label>
        <div class="form-row">
          <label>Age <input type="number" id="p-age" min="10" max="100" value="${profile.age}" /></label>
          <label>Height (in) <input type="number" id="p-height" min="48" max="84" value="${profile.height_in}" /></label>
        </div>
        <div class="form-row">
          <label>Sex
            <select id="p-sex">
              <option value="male" ${profile.sex==="male"?"selected":""}>Male</option>
              <option value="female" ${profile.sex==="female"?"selected":""}>Female</option>
            </select>
          </label>
          <label>Max HR <input type="number" id="p-maxhr" min="100" max="220" value="${profile.max_hr}" /></label>
        </div>
        <div class="form-row">
          <label>Start Weight (lb) <input type="number" id="p-wstart" min="80" max="500" step="0.1" value="${profile.weight_start_lb}" /></label>
          <label>Goal Weight (lb) <input type="number" id="p-wgoal" min="80" max="500" step="0.1" value="${profile.weight_goal_lb}" /></label>
        </div>
        <div class="form-row">
          <label>Reach goal by week <input type="number" id="p-goalwk" min="1" max="52" value="${profile.goal_weeks}" /></label>
          <label>Race Date <input type="date" id="p-racedate" value="${profile.race_date}" /></label>
        </div>
        <button type="submit" class="btn-primary">Save Profile</button>
      </form>
      <div class="muted" style="font-size:12px;margin-top:8px">Empty fields fall back to plan defaults. Changes apply immediately to today's calorie target.</div>
    </div>

    <div class="card compact">
      <div class="card-title">Backup &amp; Restore</div>
      <p class="muted" style="font-size:13px">Your weight, pace, and workout logs live only on this device. Export a JSON file to save a copy. Import to restore on a new install or different phone.</p>
      <div class="form-row">
        <button class="btn-secondary" id="btn-export">⬇ Export JSON</button>
        <button class="btn-secondary" id="btn-import">⬆ Import JSON</button>
      </div>
      <input type="file" id="import-file" accept="application/json,.json" style="display:none" />
    </div>

    <div class="card compact">
      <div class="card-title">Danger Zone</div>
      <button class="btn-danger" id="btn-clear">Clear All Data</button>
      <div class="muted" style="font-size:12px;margin-top:8px">Deletes all weights, paces, workouts, and profile overrides. Plan itself is untouched.</div>
    </div>

    <div class="foot-note">Salina HM v2 · Local storage only · No telemetry</div>
  `;
}

function bindSettingsHandlers() {
  const form = $("#profile-form");
  if (form) form.addEventListener("submit", (e) => {
    e.preventDefault();
    const profile = {
      name: $("#p-name").value.trim() || null,
      age: parseInt($("#p-age").value, 10) || null,
      height_in: parseInt($("#p-height").value, 10) || null,
      sex: $("#p-sex").value || null,
      max_hr: parseInt($("#p-maxhr").value, 10) || null,
      weight_start_lb: parseFloat($("#p-wstart").value) || null,
      weight_goal_lb: parseFloat($("#p-wgoal").value) || null,
      goal_weeks: parseInt($("#p-goalwk").value, 10) || null,
      race_date: $("#p-racedate").value || null,
    };
    const state = Store.load();
    Store.setProfile(state, profile);
    alert("Profile saved.");
    setView("settings");
  });

  $("#btn-export")?.addEventListener("click", () => {
    const state = Store.load();
    const json = Store.exportJSON(state);
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `salina-hm-data-${todayISO()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  });

  $("#btn-import")?.addEventListener("click", () => $("#import-file").click());
  $("#import-file")?.addEventListener("change", (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        Store.importJSON(reader.result);
        alert("Import successful.");
        setView("settings");
      } catch (err) {
        alert("Import failed: " + err.message);
      }
    };
    reader.readAsText(f);
  });

  $("#btn-clear")?.addEventListener("click", () => {
    if (!confirm("Permanently delete ALL logged data? This cannot be undone.")) return;
    Store.save({ schema: 1, profile: {}, weights: [], paces: [], workouts: [] });
    alert("All data cleared.");
    setView("settings");
  });
}

// ---------- REFERENCE VIEW (unchanged from v1) ----------
function renderReference() {
  const zonesHTML = PLAN.hr_zones.map(z => {
    const k = z.zone.toLowerCase();
    return `
      <div class="zone-row">
        <div class="zone-badge ${k}">${esc(z.zone)}</div>
        <div>
          <div class="zone-name">${esc(z.name)}</div>
          <div class="zone-purpose">${esc(z.purpose)}</div>
        </div>
        <div class="zone-bpm">${z.lo_bpm}-${z.hi_bpm}<small>${Math.round(z.lo_pct*100)}-${Math.round(z.hi_pct*100)}%</small></div>
      </div>`;
  }).join("");
  const paceRows = PLAN.pace_targets.map(p => `
    <tr>
      <td><b>${esc(p.phase)}</b></td>
      <td class="center">${esc(p.easy)}</td>
      <td class="center">${esc(p.long)}</td>
      <td class="center">${esc(p.tempo)}</td>
      <td class="center">${esc(p.race_pace)}</td>
      <td class="center">${esc(p.intervals)}</td>
    </tr>`).join("");
  const phaseRows = PLAN.phases.map(p => {
    const start = PLAN.weeks[p.weeks[0]-1].days[0].date;
    const end = PLAN.weeks[p.weeks[1]-1].days[6].date;
    return `<tr>
      <td><span class="phase-pill p${p.id}">P${p.id}</span></td>
      <td><b>${esc(p.name)}</b></td>
      <td class="center">W${p.weeks[0]}-${p.weeks[1]}</td>
      <td class="center">${fmtDate(start, {month:"short",day:"numeric"})} – ${fmtDate(end, {month:"short",day:"numeric"})}</td>
      <td class="center">${p.deficit_kcal || "Maint"}</td>
    </tr>`;
  }).join("");
  const raceHTML = PLAN.race_day_protocol.map(r => `
    <div class="race-step"><div class="when">${esc(r.when)}</div><div class="what">${esc(r.what)}</div></div>`).join("");
  const nutritionHTML = `<ul class="bullets">${PLAN.nutrition_rules.map(r => `<li>${esc(r)}</li>`).join("")}</ul>`;
  return `
    <div class="ref-section"><h2>Phase Structure</h2>
      <table class="ref-table"><thead><tr><th></th><th>Name</th><th class="center">Weeks</th><th class="center">Dates</th><th class="center">Deficit</th></tr></thead>
      <tbody>${phaseRows}</tbody></table></div>
    <div class="ref-section"><h2>Heart Rate Zones</h2>${zonesHTML}</div>
    <div class="ref-section"><h2>Pace Targets by Phase</h2>
      <table class="ref-table"><thead><tr><th>Phase</th><th class="center">Easy</th><th class="center">Long</th><th class="center">Tempo</th><th class="center">Race</th><th class="center">Intervals</th></tr></thead>
      <tbody>${paceRows}</tbody></table></div>
    <div class="ref-section"><h2>Race Day Protocol</h2>${raceHTML}</div>
    <div class="ref-section"><h2>Nutrition Rules</h2>${nutritionHTML}</div>
  `;
}

// ---------- Router ----------
const VIEWS = { today: renderToday, week: renderWeek, track: renderTrack, reference: renderReference, settings: renderSettings };
const HANDLERS = { today: bindTodayHandlers, week: () => {}, track: bindTrackHandlers, reference: () => {}, settings: bindSettingsHandlers };

function setView(name) {
  if (!VIEWS[name]) name = "today";
  $("#view").innerHTML = VIEWS[name]();
  HANDLERS[name]?.();
  window.scrollTo(0, 0);
  $$(".tab").forEach(b => b.classList.toggle("active", b.dataset.view === name));
  $$(".bnav").forEach(b => b.classList.toggle("active", b.dataset.view === name));
  if (location.hash !== `#${name}`) history.replaceState(null, "", `#${name}`);
}

function init() {
  renderCountdown();
  $$(".tab, .bnav").forEach(btn => btn.addEventListener("click", () => setView(btn.dataset.view)));
  const initial = (location.hash || "#today").slice(1);
  setView(initial);
  window.addEventListener("visibilitychange", () => {
    if (!document.hidden) {
      renderCountdown();
      const cur = $$(".tab.active, .bnav.active")[0]?.dataset.view || "today";
      setView(cur);
    }
  });
}
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
else init();
