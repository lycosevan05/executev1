/**
 * Legacy helper module.
 *
 * The old generateInitialPlans flow has been disabled.
 *
 * Current architecture:
 * Plan Questionnaire -> generateInitialPlanBundle -> master AIPlan -> linked projections.
 *
 * This file only preserves helper functions still imported by generateInitialPlanBundle:
 * - buildAnswerContext
 * - calcTDEE
 */

// Build a rich text summary of questionnaire answers for the AI.

export function buildAnswerContext(answers = {}) {
  const goalMap = {
    lose_fat: 'Lose body fat',
    build_muscle: 'Build muscle',
    get_stronger: 'Get stronger',
    improve_fitness: 'Improve overall fitness',
    improve_flexibility: 'Improve flexibility & mobility',
    feel_better: 'Feel more energetic & healthy',
  };

  const activityMap = {
    monthly: 'Exercises a couple times a month (beginner / restarting)',
    '2x_week': 'Exercises a couple times a week (regular but inconsistent)',
    '4x_week': 'Exercises ~4 times a week (fairly consistent)',
    daily: 'Exercises daily (very active)',
  };

  const desiredMap = {
    light: 'Light: about 1 to 2 workouts per week',
    moderate: 'Moderate: about 3 workouts per week',
    high: 'High: about 4 to 5 workouts per week',
    full: 'Elite: about 5 to 6 workouts per week',
  };

  const goals = answers.goal
    ? String(answers.goal).split(', ').map(g => goalMap[g] || g).join(', ')
    : 'Not specified';

  const equipmentLabels = {
    full_gym: 'Full commercial gym',
    dumbbells: 'Dumbbells',
    barbell: 'Barbell',
    machines: 'Machines',
    cable_machine: 'Cable machine',
    kettlebells: 'Kettlebells',
    resistance_bands: 'Resistance bands',
    pullup_bar: 'Pull-up bar',
    cardio_machines: 'Cardio machines',
    bodyweight_only: 'Bodyweight only',
    home: 'Home gym',
  };

  const equipment = (answers.equipment || [])
    .map(e => equipmentLabels[e] || e)
    .join(', ') || 'Not specified';

  const bmi = answers.weightKg && answers.heightCm
    ? (Number(answers.weightKg) / Math.pow(Number(answers.heightCm) / 100, 2)).toFixed(1)
    : null;

  return `
=== USER PROFILE ===
Goals: ${goals}
Age: ${answers.age || 'Not specified'}
Sex: ${answers.sex || 'Not specified'}
Weight: ${answers.weightKg ? `${answers.weightKg} kg` : 'Not specified'}
Height: ${answers.heightCm ? `${answers.heightCm} cm` : 'Not specified'}
${bmi ? `BMI: ${bmi}` : ''}

=== TRAINING ===
Current activity level: ${activityMap[answers.currentActivity] || answers.currentActivity || 'Not specified'}
Current exercise type: ${answers.activityDetail || 'Not specified'}
Desired activity level: ${desiredMap[answers.desiredActivity] || answers.desiredActivity || 'Not specified'}
Plan aggressiveness: ${answers.aggressiveness || 'balanced'}
Available equipment: ${equipment}
Physical limitations or injuries: ${answers.hasLimitations ? (answers.limitationsDetail || 'Has limitations, unspecified') : 'None'}

=== NUTRITION ===
Dietary style / preferences: ${(answers.dietStyles || []).join(', ') || 'No specific dietary style'}
Preferred foods: ${(answers.selectedFoods || []).join(', ') || 'Not specified'}
Foods to avoid, never include: ${answers.foodsToAvoid?.trim() || 'None'}
Nutrition struggles: ${(answers.struggles || []).join(', ') || 'None'}
Additional notes: ${answers.additionalNotes?.trim() || 'None'}
`.trim();
}

// Calculate TDEE.

export function calcTDEE(answers = {}) {
  const w = Number(answers.weightKg) || 80;
  const h = Number(answers.heightCm) || 175;
  const a = Number(answers.age) || 30;
  const isMale = answers.sex === 'male';

  const bmr = isMale
    ? 10 * w + 6.25 * h - 5 * a + 5
    : 10 * w + 6.25 * h - 5 * a - 161;

  // desiredActivity uses 'light'|'moderate'|'high'|'full' — separate multiplier map
  const desiredActivityMultiplier = { light: 1.3, moderate: 1.45, high: 1.6, full: 1.75 };
  const currentActivityMultiplier = { monthly: 1.2, '2x_week': 1.375, '4x_week': 1.55, daily: 1.725 };
  const activityMultiplier =
    desiredActivityMultiplier[answers.desiredActivity] ||
    currentActivityMultiplier[answers.currentActivity] ||
    1.45;

  const tdee = Math.round(bmr * activityMultiplier);

  const primaryGoal = String(answers.goal || '').split(', ')[0];
  let calories = tdee;

  if (primaryGoal === 'lose_fat') calories = Math.round(tdee * 0.82);
  if (primaryGoal === 'build_muscle') calories = Math.round(tdee * 1.12);
  if (primaryGoal === 'get_stronger') calories = Math.round(tdee * 1.05);

  const proteinMultiplier = ['build_muscle', 'get_stronger'].includes(primaryGoal) ? 2.4 : 2.0;
  const protein = Math.round(w * proteinMultiplier);
  const proteinCals = protein * 4;
  const remaining = calories - proteinCals;
  const fats = Math.round(w * 1.0);
  const fatCals = fats * 9;
  const carbs = Math.round((remaining - fatCals) / 4);

  return {
    calories,
    protein,
    carbs: Math.max(carbs, 50),
    fats,
  };
}

export async function generateInitialPlans() {
  throw new Error(
    'generateInitialPlans is disabled. Use generateInitialPlanBundle so the Plan Questionnaire creates one canonical master AIPlan and linked WorkoutPlan, MealPlan, weekly AIPlan, and DailyLog projections.'
  );
}