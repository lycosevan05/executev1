/**
 * generateInitialPlanBundle.js
 *
 * Phase 3 — Lightweight Plan Overview Generation
 *
 * Replaces the slow all-in-one bundle with a fast, focused overview.
 * Creates ONE AIPlan with plan summary, nutrition targets, training split,
 * recovery strategy, and a 7-day weekly overview.
 *
 * Does NOT create WorkoutPlan, MealPlan, or DailyLog records.
 */

import { base44 } from '@/api/base44Client';
import {
  savePlanQuestionnairePersonalization,
  invalidateUserAIContext,
} from '@/lib/personalizationSync';
import { buildAnswerContext, calcTDEE } from '@/lib/generateInitialPlans';
import { getOrCreateWorkoutPlanForDate } from '@/lib/plans/getOrCreateWorkoutPlanForDate';

// ─── Helpers ──────────────────────────────────────────────────────────────────

function generateBatchId() {
  return `batch_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function getWeekDates(weekStart) {
  const base = new Date(weekStart + 'T00:00:00');
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(base);
    d.setDate(base.getDate() + i);
    return d.toISOString().split('T')[0];
  });
}

// ─── JSON unwrapping helpers ──────────────────────────────────────────────────

const KNOWN_FIELDS = ['plan_summary', 'nutrition_targets', 'training_split', 'recovery_strategy', 'weekly_overview'];

function parseMaybeJson(value) {
  if (value && typeof value === 'object') return value;
  if (typeof value !== 'string') return null;
  // Strip markdown code fences
  const stripped = value.replace(/^```(?:json)?\s*/i, '').replace(/\s*```\s*$/, '').trim();
  try { return JSON.parse(stripped); } catch { return null; }
}

function hasOverviewFields(obj) {
  if (!obj || typeof obj !== 'object') return false;
  return KNOWN_FIELDS.some(k => obj[k] != null);
}

function unwrapOverviewResponse(raw) {
  const parsed = parseMaybeJson(raw);
  if (!parsed) throw new Error('LLM returned a non-parseable response');

  // Direct match
  if (hasOverviewFields(parsed)) return parsed;

  // Try common wrapper keys
  const wrappers = ['overview', 'plan', 'result', 'data', 'response', 'output', 'content', 'text', 'message'];
  for (const key of wrappers) {
    const inner = parseMaybeJson(parsed[key]);
    if (hasOverviewFields(inner)) return inner;
  }

  // Last resort: return parsed as-is and let validation surface the error
  return parsed;
}

// ─── Derive suggested days per week from questionnaire answers ────────────────

function deriveDaysPerWeek(answers) {
  // Explicit training days from questionnaire takes highest priority
  const trainingDaysMap = { '2': 2, '3': 3, '4': 4, '5': 5, '6': 6 };
  if (answers.trainingDays && trainingDaysMap[String(answers.trainingDays)] != null) {
    return trainingDaysMap[String(answers.trainingDays)];
  }
  const desiredMap = { light: 2, moderate: 3, high: 5, full: 6 };
  const currentMap = { monthly: 1, '2x_week': 2, '4x_week': 4, daily: 6 };
  if (answers.desiredActivity && desiredMap[answers.desiredActivity] != null) {
    return desiredMap[answers.desiredActivity];
  }
  if (answers.currentActivity && currentMap[answers.currentActivity] != null) {
    return currentMap[answers.currentActivity];
  }
  return 3;
}

// ─── Prompt ───────────────────────────────────────────────────────────────────

const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const DESIRED_OUTCOME_LABELS = {
  look_fitter: 'Look noticeably fitter',
  feel_stronger: 'Feel stronger and more athletic',
  energy_confidence: 'Better energy and confidence',
  rebuild_consistency: 'Rebuild consistency',
  sport_performance: 'Improve performance in a sport or activity',
  health_control: 'Feel in control of their health again',
};

const BARRIER_LABELS = {
  lose_motivation: 'Loses motivation after a few weeks',
  overwhelmed: 'Gets overwhelmed by complicated plans',
  food_consistency: 'Struggles with food consistency',
  changing_schedule: 'Schedule changes a lot',
  burnout: 'Pushes too hard and burns out',
  unsure_what_todo: 'Not sure what to do each day',
};

const COACHING_STYLE_LABELS = {
  direct: 'Direct and performance-focused',
  encouraging: 'Encouraging and supportive',
  simple: 'Simple and practical',
  data_driven: 'Data-driven and analytical',
  high_accountability: 'High-accountability',
};

function buildOverviewPrompt(answers, macros, weekStart, suggestedDaysPerWeek) {
  const wantsWorkout = answers.planType === 'workout' || answers.planType === 'daily_performance';
  const wantsNutrition = answers.planType === 'nutrition' || answers.planType === 'daily_performance';
  const answerCtx = buildAnswerContext(answers);
  const weekDates = getWeekDates(weekStart);

  // Build day entries dynamically so labels match actual dates
  const dayEntries = weekDates.map((date, i) => {
    const label = DAY_SHORT[new Date(date + 'T12:00:00').getDay()];
    if (!wantsWorkout) {
      // Nutrition-only: all days are non-training; focus on nutrition & recovery
      return `      {
        "date": "${date}",
        "day_label": "${label}",
        "day_type": "rest",
        "training_type": "Nutrition & Habit Focus",
        "workout_needed": false,
        "nutrition_focus": "string — 1 brief nutrition priority for this day",
        "recovery_focus": "string — 1 brief lifestyle or wellness note",
        "priority": "string — the single most important nutrition or habit action today"
      }`;
    }
    return `      {
        "date": "${date}",
        "day_label": "${label}",
        "day_type": "training | recovery | rest | mobility",
        "training_type": "string — for training days: the session name. For rest/recovery/mobility days: describe the focus.",
        "workout_needed": true,
        "nutrition_focus": "string — 1 brief nutrition priority for this day",
        "recovery_focus": "string — 1 brief recovery note for this day",
        "priority": "string — the single most important thing to do today"
      }`;
  }).join(',\n');

  const desiredOutcomeLabel = DESIRED_OUTCOME_LABELS[answers.desiredOutcomeFeeling] || '';
  const barrierLabel = BARRIER_LABELS[answers.mainBarrier] || '';
  const coachingStyleLabel = COACHING_STYLE_LABELS[answers.coachingStyle] || '';

  return `You are an elite personal performance strategist writing a personalized performance blueprint for a real person.
Generate a lightweight personalized performance overview based on the user's questionnaire answers.

IMPORTANT RULES:
- Return ONLY valid JSON. No markdown, no commentary, no backticks.
- Do NOT generate detailed workouts, exercise lists, sets, or reps.
- Do NOT generate detailed meal plans, ingredient lists, or recipes.
- Do NOT include DailyLog or checklist data.
- Do not diagnose injuries, treat medical conditions, or guarantee outcomes.
- For injury concerns, always recommend professional consultation.
- Adapt intensity and volume to the user's readiness level and stated limitations.
- STRICTLY respect the user's dietary style(s). If they follow vegan, keto, pescatarian, paleo, gluten-free, etc., all nutrition narratives, meal suggestions, and nutrition guidance MUST comply with those restrictions. Never suggest foods that violate the user's stated dietary style.

LONG-TERM PLAN WRITING GUIDANCE (for long_term_plan fields only):
- Write like a high-level personal performance strategist — aspirational but grounded.
- Tone should be confident but not overpromising, specific but concise, emotionally motivating, practical, and safe.
- Avoid generic phrases like: "strong foundation", "adequate recovery", "maximize your gains", "overall performance improvement", "high-protein diet", "prioritize sleep", "listen to your body".
- Use language around: becoming, consistency, adaptation, progress signals, readiness, momentum, performance, confidence, sustainable intensity.
- Speak directly to the user. Use "you" and "your".
- Each narrative should be 2-4 sentences. Make every sentence purposeful.
- coaching_commitment must directly address their stated main barrier and preferred coaching style.
- first_milestone must be specific, achievable within 3-4 weeks, and tied to how they'll feel — not just a number.

USER PROFILE:
${answerCtx}
${desiredOutcomeLabel ? `- Desired outcome: ${desiredOutcomeLabel}` : ''}
${barrierLabel ? `- Main barrier to consistency: ${barrierLabel}` : ''}
${coachingStyleLabel ? `- Preferred coaching style: ${coachingStyleLabel}` : ''}

CALCULATED NUTRITION TARGETS:
- Calories: ${macros.calories} kcal/day
- Protein: ${macros.protein}g/day
- Carbs: ${macros.carbs}g/day
- Fats: ${macros.fats}g/day

WEEK DATES (today + next 6 days):
${weekDates.join(', ')}

Return this exact JSON shape — nothing else:

{
  "plan_summary": {
    "primary_goal": "string — the user's main focus in 1 sentence",
    "positioning_summary": "string — 2-3 sentences on their overall approach",
    "training_focus": "string — 1-2 sentences on training philosophy",
    "nutrition_focus": "string — 1-2 sentences on nutrition approach",
    "recovery_focus": "string — 1-2 sentences on recovery priorities"
  },
  "long_term_plan": {
    "performance_direction": "string — 1-2 sentences: what this person is building toward and why this plan fits them specifically. Make it feel personal and motivating.",
    "training_narrative": "string — 2-3 sentences on their training approach. Reference their experience, schedule, equipment, and intensity preference. No generic phrases.",
    "nutrition_narrative": "string — 2-3 sentences on how nutrition supports their specific goal. Reference their food preferences, eating habits, and calorie targets where relevant.",
    "recovery_narrative": "string — 2-3 sentences on recovery as a performance tool. Reference their limitations if any. Use non-clinical language: readiness, adaptation, restoration, not treatment or therapy.",
    "first_milestone": "string — 1 specific, achievable milestone within 3-4 weeks. Frame it around how the user will feel or perform, not just a number.",
    "coaching_commitment": "string — 1-2 sentences directly addressing their stated barrier and coaching style. Make them feel understood."
  },
  "nutrition_targets": {
    "calories": ${macros.calories},
    "protein_g": ${macros.protein},
    "carbs_g": ${macros.carbs},
    "fat_g": ${macros.fats},
    "hydration_liters": 2.5
  },
  "training_split": {
    "days_per_week": ${wantsWorkout ? suggestedDaysPerWeek : 0},
    "split_type": "${wantsWorkout ? 'string — choose the best split for this user' : 'nutrition_only'}",
    "session_length_minutes": ${wantsWorkout ? 50 : 0},
    "intensity_guidance": "string — 1 sentence on overall approach"
  },
  "recovery_strategy": {
    "sleep_priority": "string — specific sleep recommendation",
    "mobility_focus": "string — specific mobility or stretching recommendation",
    "readiness_adjustment_rule": "string — how to adapt on low readiness days",
    "injury_guardrails": ["string — safe movement guideline given their limitations"]
  },
  "weekly_overview": {
    "week_start_date": "${weekStart}",
    "days": [
${dayEntries}
    ]
  }
}

CRITICAL RULES FOR WEEKLY OVERVIEW:
${wantsWorkout ? `- Choose the best training split for this user based on their goals, schedule, equipment, experience, and limitations. Do not force a fixed split.
- Every day MUST include day_type. Use exactly one of: training, recovery, rest, mobility.
- day_type is the source of truth for whether a day is a workout day or not.
- If day_type is "training", workout_needed MUST be true.
- If day_type is "recovery", "rest", or "mobility", workout_needed MUST be false.
- Never set day_type to "training" and workout_needed to false.
- Never set day_type to "rest" and workout_needed to true.
- training_type for training days: write the actual session name.
- training_type for rest/recovery/mobility days: describe the recovery or rest focus.
- The number of days with day_type "training" should match the user's desired training frequency.`
: `- This is a NUTRITION-ONLY plan. Do NOT create any training days.
- All 7 days MUST have day_type "rest". workout_needed MUST be false for every day.
- training_type for every day: use "Nutrition & Habit Focus".
- Focus weekly overview on nutrition priorities, hydration targets, meal timing, and daily habit actions.`}
`;
}

// ─── Validation ───────────────────────────────────────────────────────────────

const VALID_DAY_TYPES = ['training', 'recovery', 'rest', 'mobility'];
const REST_KEYWORDS = /\b(rest|recovery|off|active recovery|mobility|stretching)\b/i;

/**
 * Infer day_type from legacy fields (backward compatibility for old AIPlans).
 * Also used during normalization if AI omitted day_type.
 */
function inferDayType(day) {
  if (day.workout_needed === true) return 'training';
  if (day.workout_needed === false) {
    const t = (day.training_type || '').toLowerCase();
    if (/\bmobility\b|\bstretch/.test(t)) return 'mobility';
    if (/\brecovery\b|\bactive recovery\b/.test(t)) return 'recovery';
    // If workout_needed is false but label doesn't clearly say rest/recovery, still treat as rest
    // (safer: a hidden workout is worse than an accidentally shown rest)
    return 'rest';
  }
  return 'training'; // default to training to never hide a scheduled workout
}

function normalizeAndValidateOverview(overview, answers = {}) {
  const errors = [];
  const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
  const wantsWorkout = answers.planType === 'workout' || answers.planType === 'daily_performance';

  if (!overview?.plan_summary) errors.push('plan_summary is required');
  if (!overview?.nutrition_targets) errors.push('nutrition_targets is required');
  if (wantsWorkout && !overview?.training_split) errors.push('training_split is required');
  if (!overview?.recovery_strategy) errors.push('recovery_strategy is required');

  const days = overview?.weekly_overview?.days;
  if (!Array.isArray(days)) {
    errors.push('weekly_overview.days must be an array');
  } else {
    if (days.length !== 7) errors.push(`weekly_overview.days must have exactly 7 days, got ${days.length}`);

    days.forEach((d, i) => {
      if (!dateRegex.test(d.date)) errors.push(`Day ${i} has invalid date: ${d.date}`);
      if (!d.training_type) errors.push(`Day ${i} missing training_type`);
      if (!d.nutrition_focus) errors.push(`Day ${i} missing nutrition_focus`);
      if (!d.recovery_focus) errors.push(`Day ${i} missing recovery_focus`);
      if (!d.priority) errors.push(`Day ${i} missing priority`);

      // Normalize day_type — add it if missing, fix mismatches
      if (!d.day_type || !VALID_DAY_TYPES.includes(d.day_type)) {
        d.day_type = inferDayType(d);
      }

      // Enforce workout_needed alignment with day_type (day_type wins)
      if (d.day_type === 'training') {
        d.workout_needed = true;
      } else {
        d.workout_needed = false;
      }
    });

    // Align training_split.days_per_week to match actual training days (overview wins)
    if (overview.training_split) {
      const actualTrainingDays = days.filter(d => d.day_type === 'training').length;
      overview.training_split.days_per_week = actualTrainingDays;
    }
  }

  if (errors.length > 0) {
    throw new Error(`Overview validation failed:\n${errors.join('\n')}`);
  }
}

// ─── Main export ──────────────────────────────────────────────────────────────

/**
 * generateInitialPlanBundle(answers)
 *
 * Fast lightweight initial plan overview.
 * Creates one active AIPlan with high-level overview only.
 * Does NOT create WorkoutPlan, MealPlan, or DailyLog records.
 *
 * @param {object} answers - Raw answers from PlanQuestionnaire
 * @returns {{ success: boolean, aiPlan: object, plan: object, overview: object }}
 */
export async function generateInitialPlanBundle(answers) {
  const generation_batch_id = generateBatchId();
  console.log(`[generateInitialPlanBundle] Starting lightweight overview. Batch: ${generation_batch_id}`);

  // ── Step 1: Save questionnaire personalization ─────────────────────────────
  console.log('[generateInitialPlanBundle] Step 1: Saving questionnaire personalization…');
  await savePlanQuestionnairePersonalization(answers);

  // ── Step 2: Invalidate stale AI context ────────────────────────────────────
  await invalidateUserAIContext();

  // ── Step 3: Calculate macros + week dates ─────────────────────────────────
  const macros = calcTDEE(answers);
  // Always start from today so all 7 days are upcoming regardless of day of week
  const today = new Date();
  today.setHours(12, 0, 0, 0);
  const weekStart = today.toISOString().split('T')[0];
  const weekEndDate = new Date(today);
  weekEndDate.setDate(today.getDate() + 6);
  const weekEnd = weekEndDate.toISOString().split('T')[0];
  const suggestedDaysPerWeek = deriveDaysPerWeek(answers);
  console.log(`[generateInitialPlanBundle] Macros: ${macros.calories} kcal | Week: ${weekStart} → ${weekEnd} | Days/week: ${suggestedDaysPerWeek}`);

  // ── Step 4: Single lightweight LLM call ───────────────────────────────────
  console.log('[generateInitialPlanBundle] Step 4: Invoking LLM for overview…');
  const wantsWorkout = answers.planType === 'workout' || answers.planType === 'daily_performance';
  const prompt = buildOverviewPrompt(answers, macros, weekStart, suggestedDaysPerWeek);

  const rawOverview = await base44.integrations.Core.InvokeLLM({
    prompt,
    model: 'claude_sonnet_4_6',
    response_json_schema: {
      type: 'object',
      required: ['plan_summary', 'nutrition_targets', 'training_split', 'recovery_strategy', 'weekly_overview'],
      properties: {
        plan_summary: {
          type: 'object',
          required: ['primary_goal', 'positioning_summary'],
          properties: {
            primary_goal: { type: 'string' },
            positioning_summary: { type: 'string' },
            training_focus: { type: 'string' },
            nutrition_focus: { type: 'string' },
            recovery_focus: { type: 'string' },
          },
        },
        long_term_plan: { type: 'object' },
        nutrition_targets: {
          type: 'object',
          required: ['calories', 'protein_g', 'carbs_g', 'fat_g'],
          properties: {
            calories: { type: 'number' },
            protein_g: { type: 'number' },
            carbs_g: { type: 'number' },
            fat_g: { type: 'number' },
            hydration_liters: { type: 'number' },
          },
        },
        training_split: {
          type: 'object',
          required: ['days_per_week', 'split_type'],
          properties: {
            days_per_week: { type: 'number' },
            split_type: { type: 'string' },
            session_length_minutes: { type: 'number' },
            intensity_guidance: { type: 'string' },
          },
        },
        recovery_strategy: { type: 'object' },
        weekly_overview: {
          type: 'object',
          required: ['week_start_date', 'days'],
          properties: {
            week_start_date: { type: 'string' },
            days: {
              type: 'array',
              items: {
                type: 'object',
                required: ['date', 'day_type', 'training_type', 'workout_needed', 'priority'],
                properties: {
                  date: { type: 'string' },
                  day_label: { type: 'string' },
                  day_type: { type: 'string' },
                  training_type: { type: 'string' },
                  workout_needed: { type: 'boolean' },
                  nutrition_focus: { type: 'string' },
                  recovery_focus: { type: 'string' },
                  priority: { type: 'string' },
                },
              },
            },
          },
        },
      },
    },
  });

  console.log('[generateInitialPlanBundle] ✓ LLM response received');
  const overview = unwrapOverviewResponse(rawOverview);

  // ── Step 5: Validate + normalize day_type / workout_needed ────────────────
  normalizeAndValidateOverview(overview, answers);
  console.log('[generateInitialPlanBundle] ✓ Validation passed');

  // ── Step 6: Archive existing active plans ─────────────────────────────────
  const existingActive = await base44.entities.AIPlan.filter({ status: 'active' }).catch(() => []);
  for (const old of existingActive) {
    await base44.entities.AIPlan.update(old.id, { status: 'archived' }).catch(() => {});
  }

  // ── Step 7: Create master AIPlan ──────────────────────────────────────────
  console.log('[generateInitialPlanBundle] Step 7: Creating AIPlan…');
  const now = new Date().toISOString();

  const aiPlan = await base44.entities.AIPlan.create({
    plan_type: 'daily',
    status: 'active',
    generation_status: 'overview_ready',
    source: 'plan_questionnaire_overview',
    created_from: 'plan_questionnaire',
    date_range_start: weekStart,
    date_range_end: weekEnd,
    generation_batch_id,
    generated_at: now,

    // High-level summaries — prefer long_term_plan narratives for richer text
    summary: overview.long_term_plan?.training_narrative || overview.plan_summary?.positioning_summary || overview.plan_summary?.primary_goal || '',
    nutrition_guidance: overview.long_term_plan?.nutrition_narrative || overview.plan_summary?.nutrition_focus || '',
    recovery_advice: overview.long_term_plan?.recovery_narrative || overview.plan_summary?.recovery_focus || '',
    workout_suggestion: overview.plan_summary?.training_focus || '',
    focus_areas: [overview.training_split?.split_type].filter(Boolean),

    // Top-level structured overview fields
    plan_summary: overview.plan_summary,
    nutrition_targets: overview.nutrition_targets,
    training_split: overview.training_split,
    recovery_strategy: overview.recovery_strategy,
    weekly_overview: overview.weekly_overview,

    // Full overview also stored in plan_payload for downstream consumers
    plan_payload: {
      generation_status: 'overview_ready',
      source: 'plan_questionnaire_overview',
      plan_summary: overview.plan_summary,
      long_term_plan: overview.long_term_plan || null,
      nutrition_targets: overview.nutrition_targets,
      training_split: overview.training_split,
      recovery_strategy: overview.recovery_strategy,
      weekly_overview: overview.weekly_overview,
      questionnaire: answers,
      generated_at: now,
      generation_batch_id,
    },
  });

  console.log(`[generateInitialPlanBundle] ✓ AIPlan created: ${aiPlan.id}`);

  // ── Step 8: Pre-build workouts for training days (only if plan includes training) ──

  if (wantsWorkout) {
    const trainingDays = (overview.weekly_overview?.days || [])
      .filter(d => d.day_type === 'training')
      .map(d => d.date);

    console.log(`[generateInitialPlanBundle] Step 8: Pre-building ${trainingDays.length} workouts in background…`);

    Promise.all(
      trainingDays.map(date =>
        getOrCreateWorkoutPlanForDate(date, { generate: true, masterPlan: aiPlan }).catch(err => {
          console.warn(`[generateInitialPlanBundle] Failed to pre-build workout for ${date}:`, err?.message);
        })
      )
    ).then(() => {
      console.log('[generateInitialPlanBundle] ✓ All training day workouts pre-built');
    }).catch(() => {});
  } else {
    console.log('[generateInitialPlanBundle] Step 8: Skipping workout pre-build (nutrition-only plan)');
  }

  return {
    success: true,
    aiPlan,
    // alias for backward compat
    plan: aiPlan,
    masterPlan: aiPlan,
    overview,
    generation_batch_id,
  };
}