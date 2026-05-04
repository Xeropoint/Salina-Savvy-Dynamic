package com.salinahm

import android.content.Context
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.time.temporal.ChronoUnit
import kotlin.math.abs
import kotlin.math.roundToInt

/**
 * Plan logic with adaptive overrides driven by UserData.
 *
 * Without user data, behaves exactly as before — falls back to PlanData.
 * With logged weights, BMR/TDEE/intake target use a 7-day moving average of actual weight.
 * With logged benchmark paces, upcoming pace targets shift toward observed fitness.
 */
object PlanLogic {

    data class TodayResult(
        val week: WeekPlan,
        val day: DayPlan,
        val isToday: Boolean,
        val isBefore: Boolean,
        val isAfter: Boolean
    )

    fun findToday(today: LocalDate = LocalDate.now()): TodayResult {
        val weeks = PlanData.weeks
        for (w in weeks) for (d in w.days) if (d.date == today)
            return TodayResult(w, d, true, false, false)
        if (today.isBefore(weeks.first().days.first().date))
            return TodayResult(weeks.first(), weeks.first().days.first(), false, true, false)
        return TodayResult(weeks.last(), weeks.last().days.last(), false, false, true)
    }

    fun findCurrentWeek(today: LocalDate = LocalDate.now()): WeekPlan {
        val weeks = PlanData.weeks
        for (w in weeks)
            if (!today.isBefore(w.days.first().date) && !today.isAfter(w.days.last().date)) return w
        return if (today.isBefore(weeks.first().days.first().date)) weeks.first() else weeks.last()
    }

    fun daysToRace(today: LocalDate = LocalDate.now()): Long =
        ChronoUnit.DAYS.between(today, raceDate())

    fun raceDate(ctx: Context? = null): LocalDate {
        val override = ctx?.let { UserData.snapshot(it).profile.raceDate }
        return override ?: PlanData.race.date
    }

    fun activityTitle(day: DayPlan): String {
        if (isRaceDay(day)) return "🏁 RACE DAY"
        return when (day.activity) {
            "Run" -> if (day.miles > 0) "${stripZeroes(day.miles)} mi Run" else "Run"
            "Strength" -> {
                val m = Regex("^STRENGTH ([AB])").find(day.detail)
                if (m != null) "Strength ${m.groupValues[1]}" else "Strength"
            }
            "Stationary bike" -> "Bike"
            "Stairmaster" -> "Stairmaster"
            "Bike" -> "Bike"
            "Rest" -> "Rest Day"
            else -> day.activity
        }
    }

    fun isRaceDay(day: DayPlan): Boolean = day.detail.contains("RACE DAY")

    fun activityKind(day: DayPlan): String = when {
        isRaceDay(day) -> "race"
        day.activity == "Run" -> "run"
        day.activity == "Strength" -> "strength"
        day.activity == "Bike" || day.activity == "Stationary bike" || day.activity == "Stairmaster" -> "cross"
        day.activity == "Rest" -> "rest"
        else -> "rest"
    }

    fun stripZeroes(d: Double): String =
        if (d == d.toLong().toDouble()) d.toLong().toString() else d.toString()

    private val LONG_DATE = DateTimeFormatter.ofPattern("EEEE, MMM d")
    fun formatLong(d: LocalDate): String = d.format(LONG_DATE)

    // ---------- Adaptive calorie math ----------

    /**
     * Returns the weight to use for "today's" math:
     *   - if any weight logged in last 14 days, return 7-day moving average of all weights in the last 14 days
     *   - otherwise fall back to the projected weight in the WeekPlan
     */
    fun effectiveWeight(ctx: Context, week: WeekPlan, today: LocalDate = LocalDate.now()): Double {
        val recent = UserData.snapshot(ctx).weights
            .filter { ChronoUnit.DAYS.between(it.date, today) in 0..14 }
        if (recent.isEmpty()) return week.calories.projectedWeightLb
        val ma = recent.takeLast(7).map { it.weightLb }
        return ma.average()
    }

    fun bmrFor(weightLb: Double, profile: UserData.ProfileOverrides): Int {
        val height = (profile.heightIn ?: PlanData.athlete.heightIn).toDouble()
        val age = (profile.age ?: PlanData.athlete.ageStart).toDouble()
        val sex = (profile.sex ?: PlanData.athlete.sex).lowercase()
        val weightKg = weightLb * 0.45359237
        val heightCm = height * 2.54
        val sexAdj = if (sex == "male") 5 else -161
        return (10 * weightKg + 6.25 * heightCm - 5 * age + sexAdj).roundToInt()
    }

    /** Fully adaptive WeekCalories: uses real weight + BMR + observed deficit if available. */
    fun adaptedCalories(ctx: Context, week: WeekPlan, today: LocalDate = LocalDate.now()): WeekCalories {
        val s = UserData.snapshot(ctx)
        val weight = effectiveWeight(ctx, week, today)
        val bmr = bmrFor(weight, s.profile)
        val neat = (bmr * 0.30).roundToInt()
        val avgDailyExercise = week.calories.avgDailyExerciseKcal   // exercise burn doesn't materially change with small weight differences
        val tdee = bmr + neat + avgDailyExercise
        val deficit = week.calories.deficitTarget
        val target = tdee - deficit
        return week.calories.copy(
            projectedWeightLb = round1(weight),
            bmr = bmr,
            neatKcal = neat,
            dailyTdee = tdee,
            dailyIntakeTarget = target,
            proteinG = (weight * 0.9).roundToInt(),
            fatGMin = (weight * 0.35).roundToInt()
        )
    }

    private fun round1(d: Double) = ((d * 10).roundToInt() / 10.0)

    // ---------- Adaptive pace ----------

    /**
     * Categorize a logged pace by its HR (relative to MaxHR) and decide which pace bucket to update.
     * Returns one of: "easy", "tempo", "race", "interval", or null to ignore.
     */
    fun categorizePace(p: UserData.PaceEntry, maxHr: Int): String? {
        val pct = if (maxHr > 0) p.avgHr.toDouble() / maxHr else 0.0
        return when {
            pct < 0.65 -> null
            pct in 0.65..0.78 -> "easy"
            pct in 0.78..0.88 -> "tempo"
            pct in 0.88..0.95 -> "race"
            pct > 0.95 -> "interval"
            else -> null
        }
    }

    /** Most recent (within 30 days) pace per category, in min/mi. */
    fun recentBenchmarkPaces(ctx: Context, today: LocalDate = LocalDate.now()): Map<String, Double> {
        val s = UserData.snapshot(ctx)
        val maxHr = s.profile.maxHr ?: PlanData.athlete.maxHr
        val out = mutableMapOf<String, Double>()
        s.paces
            .filter { ChronoUnit.DAYS.between(it.date, today) in 0..30 }
            .filter { it.distanceMi > 0 && it.timeSec > 0 }
            .forEach { p ->
                val cat = categorizePace(p, maxHr) ?: return@forEach
                val paceMinPerMi = (p.timeSec / 60.0) / p.distanceMi
                out[cat] = paceMinPerMi
            }
        return out
    }

    // ---------- Workouts ----------

    fun workoutStatus(ctx: Context, date: LocalDate): UserData.WorkoutEntry? =
        UserData.snapshot(ctx).workouts[date.toString()]

    fun isCompleted(ctx: Context, date: LocalDate): Boolean =
        workoutStatus(ctx, date)?.status == "done"
}
