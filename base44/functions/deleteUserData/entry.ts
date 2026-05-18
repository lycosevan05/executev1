import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

const ENTITIES_TO_DELETE = [
  'DailyLog', 'FoodLog', 'WorkoutLog', 'WorkoutPlan', 'MealPlan',
  'ReadinessCheckIn', 'AIPlan', 'Goal', 'GoalProgressEntry',
  'InjuryProfile', 'UserProfile', 'WorkoutProfile', 'NutritionProfile',
  'UserAIContext', 'UserPageLayout', 'CustomChecklistItem', 'UserSubscription',
];

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const results = {};

    for (const entityName of ENTITIES_TO_DELETE) {
      try {
        const entity = base44.asServiceRole.entities[entityName];
        if (!entity) { results[entityName] = 'skipped'; continue; }

        // Fetch all records belonging to this user
        let records = [];
        try {
          records = await entity.filter({ created_by: user.email }, null, 500);
        } catch {
          // Some entities may not support filter by created_by — try list
          try {
            records = await entity.list(null, 500);
            // Filter to only records created by this user
            records = records.filter(r => r.created_by === user.email);
          } catch {
            results[entityName] = 'error_fetching';
            continue;
          }
        }

        let deleted = 0;
        for (const record of records) {
          await entity.delete(record.id).catch(() => {});
          deleted++;
        }
        results[entityName] = `deleted ${deleted}`;
      } catch (err) {
        results[entityName] = `error: ${err.message}`;
      }
    }

    return Response.json({ success: true, results });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});