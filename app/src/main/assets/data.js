// data.js — persistent state layer.
// Tries window.Android (native bridge) first, falls back to localStorage.
// All callers go through Store.load() / Store.save() / mutators.

const SCHEMA = 1;
const LS_KEY = "salina_user_data_v1";

const _hasAndroid = () => !!(window.Android && typeof window.Android.getData === "function");

function _readRaw() {
  try {
    if (_hasAndroid()) return window.Android.getData() || "{}";
    return localStorage.getItem(LS_KEY) || "{}";
  } catch (_) { return "{}"; }
}
function _writeRaw(json) {
  try {
    if (_hasAndroid()) window.Android.setData(json);
    else localStorage.setItem(LS_KEY, json);
  } catch (e) { console.error("save failed", e); }
}

function _emptyState() {
  return {
    schema: SCHEMA,
    profile: {},      // profile overrides; empty means use plan defaults
    weights: [],      // {date: ISO, weight_lb: number}
    paces: [],        // {date: ISO, type, distance_mi, time_sec, avg_hr, notes}
    workouts: [],     // {date: ISO, status, note}  status in {done|skipped|modified}
  };
}

function _normalize(s) {
  if (!s || typeof s !== "object") return _emptyState();
  s.schema ||= SCHEMA;
  s.profile ||= {};
  s.weights = Array.isArray(s.weights) ? s.weights : [];
  s.paces = Array.isArray(s.paces) ? s.paces : [];
  s.workouts = Array.isArray(s.workouts) ? s.workouts : [];
  return s;
}

export const Store = {
  load() {
    try { return _normalize(JSON.parse(_readRaw())); }
    catch (_) { return _emptyState(); }
  },
  save(state) {
    _writeRaw(JSON.stringify(_normalize(state)));
  },
  // Sorted by date ascending; returns a fresh copy for safe rendering.
  weightsSorted(state) {
    return [...(state.weights || [])].sort((a, b) => a.date.localeCompare(b.date));
  },
  pacesSorted(state) {
    return [...(state.paces || [])].sort((a, b) => a.date.localeCompare(b.date));
  },
  workoutByDate(state, dateISO) {
    return (state.workouts || []).find(w => w.date === dateISO) || null;
  },

  // ---------- Mutators (each saves) ----------
  addWeight(state, dateISO, weightLb) {
    state.weights = (state.weights || []).filter(w => w.date !== dateISO);
    state.weights.push({ date: dateISO, weight_lb: Number(weightLb) });
    Store.save(state);
    return state;
  },
  removeWeight(state, dateISO) {
    state.weights = (state.weights || []).filter(w => w.date !== dateISO);
    Store.save(state);
    return state;
  },
  addPace(state, entry) {
    state.paces = state.paces || [];
    // Replace if same date+type
    state.paces = state.paces.filter(p => !(p.date === entry.date && p.type === entry.type));
    state.paces.push(entry);
    Store.save(state);
    return state;
  },
  removePace(state, dateISO, type) {
    state.paces = (state.paces || []).filter(p => !(p.date === dateISO && p.type === type));
    Store.save(state);
    return state;
  },
  setWorkout(state, dateISO, status, note) {
    state.workouts = (state.workouts || []).filter(w => w.date !== dateISO);
    if (status) state.workouts.push({ date: dateISO, status, note: note || "" });
    Store.save(state);
    return state;
  },
  setProfile(state, overrides) {
    state.profile = { ...(state.profile || {}), ...overrides };
    // Clean up nullish entries so falling back to plan defaults works
    Object.keys(state.profile).forEach(k => {
      if (state.profile[k] === "" || state.profile[k] === null || state.profile[k] === undefined) {
        delete state.profile[k];
      }
    });
    Store.save(state);
    return state;
  },
  exportJSON(state) {
    return JSON.stringify(_normalize(state), null, 2);
  },
  importJSON(json) {
    const parsed = JSON.parse(json);
    const s = _normalize(parsed);
    Store.save(s);
    return s;
  },
};

// ---------- Adaptive helpers (mirror Kotlin PlanLogic, used by JS UI) ----------

import { PLAN } from "./plan.js";

const LB_TO_KG = 0.45359237;

export const Adaptive = {
  /** Profile values fall back to plan defaults. */
  profile(state) {
    const p = state.profile || {};
    const a = PLAN.athlete;
    return {
      name: p.name || a.name,
      age: p.age ?? a.age_start,
      height_in: p.height_in ?? a.height_in,
      sex: (p.sex || a.sex).toLowerCase(),
      max_hr: p.max_hr ?? a.max_hr,
      weight_start_lb: p.weight_start_lb ?? a.weight_start_lb,
      weight_goal_lb: p.weight_goal_lb ?? a.weight_goal_lb,
      goal_weeks: p.goal_weeks ?? 22,
      race_date: p.race_date || PLAN.race.date,
    };
  },

  /** Returns 7-day MA weight if any logged in last 14 days, else projected. */
  effectiveWeight(state, week) {
    const today = todayISO();
    const recent = (state.weights || [])
      .filter(w => daysBetween(w.date, today) >= 0 && daysBetween(w.date, today) <= 14)
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-7);
    if (!recent.length) return week.calories.projected_weight_lb;
    const ma = recent.reduce((s, e) => s + Number(e.weight_lb), 0) / recent.length;
    return Math.round(ma * 10) / 10;
  },

  bmr(weightLb, profile) {
    const kg = Number(weightLb) * LB_TO_KG;
    const cm = profile.height_in * 2.54;
    const sexAdj = profile.sex === "female" ? -161 : 5;
    return Math.round(10 * kg + 6.25 * cm - 5 * profile.age + sexAdj);
  },

  /** Returns adapted WeekCalories for display. */
  adaptCalories(state, week) {
    const profile = Adaptive.profile(state);
    const weight = Adaptive.effectiveWeight(state, week);
    const bmr = Adaptive.bmr(weight, profile);
    const neat = Math.round(bmr * 0.30);
    const avgDailyExercise = week.calories.avg_daily_exercise_kcal;
    const tdee = bmr + neat + avgDailyExercise;
    const deficit = week.calories.deficit_target;
    return {
      ...week.calories,
      projected_weight_lb: weight,
      bmr,
      neat_kcal: neat,
      daily_tdee: tdee,
      daily_intake_target: tdee - deficit,
      protein_g_target: Math.round(weight * 0.9),
      fat_g_min: Math.round(weight * 0.35),
    };
  },

  /** Categorize a pace entry by HR percent of max. */
  paceCategory(entry, maxHr) {
    if (!maxHr) return null;
    const pct = entry.avg_hr / maxHr;
    if (pct < 0.65) return null;
    if (pct < 0.78) return "easy";
    if (pct < 0.88) return "tempo";
    if (pct <= 0.95) return "race";
    return "interval";
  },

  /** Most recent benchmark pace per category (within 30 days) — min/mi. */
  recentBenchmarks(state) {
    const today = todayISO();
    const profile = Adaptive.profile(state);
    const out = {};
    (state.paces || [])
      .filter(p => p.distance_mi > 0 && p.time_sec > 0)
      .filter(p => daysBetween(p.date, today) >= 0 && daysBetween(p.date, today) <= 30)
      .sort((a, b) => a.date.localeCompare(b.date))
      .forEach(p => {
        const cat = Adaptive.paceCategory(p, profile.max_hr);
        if (cat) out[cat] = (p.time_sec / 60) / p.distance_mi;
      });
    return out;
  },

  /** Linear weight projection from logged data — returns {slopePerWeek, projectedRaceWeight}. */
  weightTrend(state) {
    const ws = (state.weights || []).slice().sort((a, b) => a.date.localeCompare(b.date));
    if (ws.length < 2) return null;
    // Simple linear regression of weight vs days_since_first
    const t0 = parseISO(ws[0].date).getTime();
    const xs = ws.map(w => (parseISO(w.date).getTime() - t0) / 86400000);
    const ys = ws.map(w => Number(w.weight_lb));
    const n = xs.length;
    const xbar = xs.reduce((s, x) => s + x, 0) / n;
    const ybar = ys.reduce((s, y) => s + y, 0) / n;
    let num = 0, den = 0;
    for (let i = 0; i < n; i++) { num += (xs[i] - xbar) * (ys[i] - ybar); den += (xs[i] - xbar) ** 2; }
    if (den === 0) return null;
    const slopePerDay = num / den;       // lb/day
    const intercept = ybar - slopePerDay * xbar;
    const profile = Adaptive.profile(state);
    const raceDays = daysBetween(ws[0].date, profile.race_date);
    const projectedRaceWeight = intercept + slopePerDay * raceDays;
    return {
      slopePerWeek: slopePerDay * 7,
      projectedRaceWeight: Math.round(projectedRaceWeight * 10) / 10,
      currentLatest: ys[ys.length - 1],
    };
  },
};

// ---------- Date helpers ----------
export function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
export function parseISO(s) {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
}
export function daysBetween(aISO, bISO) {
  return Math.round((parseISO(bISO) - parseISO(aISO)) / 86400000);
}
