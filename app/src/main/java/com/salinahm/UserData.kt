package com.salinahm

import android.content.Context
import android.content.SharedPreferences
import org.json.JSONArray
import org.json.JSONObject
import java.time.LocalDate

/**
 * Persistent user data — weights, paces, workouts, profile overrides.
 * Stored in SharedPreferences as a single JSON blob keyed "data".
 * Accessed from both the WebView (via AppDataBridge) and the widget.
 */
object UserData {
    private const val PREFS = "salina_user_data"
    private const val KEY = "data"
    private const val SCHEMA_VERSION = 1

    private fun prefs(ctx: Context): SharedPreferences =
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    fun loadJson(ctx: Context): String =
        prefs(ctx).getString(KEY, "{}") ?: "{}"

    fun saveJson(ctx: Context, json: String) {
        prefs(ctx).edit().putString(KEY, json).apply()
    }

    /** Parsed snapshot used by the widget. Best-effort; falls back to defaults if anything is malformed. */
    data class Snapshot(
        val weights: List<WeightEntry>,
        val paces: List<PaceEntry>,
        val workouts: Map<String, WorkoutEntry>,    // keyed by ISO date
        val profile: ProfileOverrides
    )
    data class WeightEntry(val date: LocalDate, val weightLb: Double)
    data class PaceEntry(val date: LocalDate, val type: String, val distanceMi: Double, val timeSec: Int, val avgHr: Int)
    data class WorkoutEntry(val date: LocalDate, val status: String, val note: String)
    data class ProfileOverrides(
        val name: String?, val age: Int?, val heightIn: Int?, val sex: String?,
        val maxHr: Int?, val weightStartLb: Int?, val weightGoalLb: Int?,
        val goalWeeks: Int?, val raceDate: LocalDate?
    )

    fun snapshot(ctx: Context): Snapshot {
        val raw = loadJson(ctx)
        return try {
            val obj = JSONObject(raw)
            Snapshot(
                weights = parseWeights(obj.optJSONArray("weights")),
                paces = parsePaces(obj.optJSONArray("paces")),
                workouts = parseWorkouts(obj.optJSONArray("workouts")),
                profile = parseProfile(obj.optJSONObject("profile"))
            )
        } catch (t: Throwable) {
            Snapshot(emptyList(), emptyList(), emptyMap(),
                ProfileOverrides(null, null, null, null, null, null, null, null, null))
        }
    }

    private fun parseDate(s: String?): LocalDate? = try {
        if (s.isNullOrBlank()) null else LocalDate.parse(s)
    } catch (_: Throwable) { null }

    private fun parseWeights(arr: JSONArray?): List<WeightEntry> {
        if (arr == null) return emptyList()
        val out = mutableListOf<WeightEntry>()
        for (i in 0 until arr.length()) {
            val o = arr.optJSONObject(i) ?: continue
            val d = parseDate(o.optString("date")) ?: continue
            val w = o.optDouble("weight_lb", Double.NaN)
            if (!w.isNaN()) out.add(WeightEntry(d, w))
        }
        return out.sortedBy { it.date }
    }

    private fun parsePaces(arr: JSONArray?): List<PaceEntry> {
        if (arr == null) return emptyList()
        val out = mutableListOf<PaceEntry>()
        for (i in 0 until arr.length()) {
            val o = arr.optJSONObject(i) ?: continue
            val d = parseDate(o.optString("date")) ?: continue
            out.add(PaceEntry(
                d,
                o.optString("type", "other"),
                o.optDouble("distance_mi", 0.0),
                o.optInt("time_sec", 0),
                o.optInt("avg_hr", 0)
            ))
        }
        return out.sortedBy { it.date }
    }

    private fun parseWorkouts(arr: JSONArray?): Map<String, WorkoutEntry> {
        if (arr == null) return emptyMap()
        val out = mutableMapOf<String, WorkoutEntry>()
        for (i in 0 until arr.length()) {
            val o = arr.optJSONObject(i) ?: continue
            val ds = o.optString("date")
            val d = parseDate(ds) ?: continue
            out[ds] = WorkoutEntry(d, o.optString("status", "done"), o.optString("note", ""))
        }
        return out
    }

    private fun parseProfile(o: JSONObject?): ProfileOverrides {
        if (o == null) return ProfileOverrides(null, null, null, null, null, null, null, null, null)
        fun s(k: String): String? = if (o.has(k) && !o.isNull(k)) o.optString(k) else null
        fun i(k: String): Int? = if (o.has(k) && !o.isNull(k)) o.optInt(k) else null
        return ProfileOverrides(
            name = s("name"),
            age = i("age"),
            heightIn = i("height_in"),
            sex = s("sex"),
            maxHr = i("max_hr"),
            weightStartLb = i("weight_start_lb"),
            weightGoalLb = i("weight_goal_lb"),
            goalWeeks = i("goal_weeks"),
            raceDate = parseDate(s("race_date"))
        )
    }
}
