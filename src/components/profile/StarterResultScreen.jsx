import { motion } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import { CheckCircle2, Zap, ChevronRight } from 'lucide-react';
import { estimateCalorieGoal, estimateMacroTargets } from '@/lib/calorieGoal';

const ACCENT = '#c8e000';
const ACCENT_DARK = '#8ea400';

const GOAL_LABEL = {
  lose_fat: 'Moderate fat loss',
  build_muscle: 'Lean muscle gain',
  maintain_weight: 'Maintain & perform',
};

const ACTIVITY_LABEL = {
  sedentary: 'Never / rarely',
  lightly_active: '1–2x per week',
  moderately_active: '3–4x per week',
  very_active: '5–6x per week',
  athlete: 'Daily / 2x per day',
};

const COMMITMENT_LABEL = {
  commit_2: '2x per week',
  commit_3: '3x per week',
  commit_4: '4x per week',
  commit_5: '5x per week',
};

function StatRow({ label, value }) {
  return (
    <div className="flex items-center justify-between py-3" style={{ borderBottom: '1px solid #f2efe7' }}>
      <span className="text-sm" style={{ color: '#5d635d' }}>{label}</span>
      <span className="text-sm font-bold" style={{ color: '#141613' }}>{value}</span>
    </div>
  );
}

export default function StarterResultScreen({ savedData, onClose }) {
  const navigate = useNavigate();

  // Reconstruct a minimal profile object from what was saved
  const userProfile = {
    age: savedData.age ? Number(savedData.age) : null,
    weight_kg: savedData.useMetric
      ? (savedData.weightKg ? Number(savedData.weightKg) : null)
      : (savedData.weightLbs ? Math.round(Number(savedData.weightLbs) / 2.20462 * 10) / 10 : null),
    height_cm: savedData.useMetric
      ? (savedData.heightCm ? Number(savedData.heightCm) : null)
      : ((() => {
          const totalIn = (Number(savedData.heightFt) || 0) * 12 + (Number(savedData.heightIn) || 0);
          return totalIn > 0 ? Math.round(totalIn * 2.54) : null;
        })()),
    sex: savedData.sex || null,
  };

  const nutritionProfile = {
    activity_level: savedData.activityLevel || null,
    primary_goal: savedData.primaryGoal || null,
    protein_target_g: savedData.setManualMacros && savedData.manualProtein ? Number(savedData.manualProtein) : null,
    carbs_target_g: savedData.setManualMacros && savedData.manualCarbs ? Number(savedData.manualCarbs) : null,
    fats_target_g: savedData.setManualMacros && savedData.manualFat ? Number(savedData.manualFat) : null,
  };

  const calories = savedData.setManualMacros && Number(savedData.manualCalories) > 0
    ? Number(savedData.manualCalories)
    : estimateCalorieGoal(userProfile, nutritionProfile);

  const macros = savedData.setManualMacros && Number(savedData.manualProtein) > 0
    ? {
        protein_g: Number(savedData.manualProtein),
        carbs_g: Number(savedData.manualCarbs) || null,
        fat_g: Number(savedData.manualFat) || null,
      }
    : estimateMacroTargets(calories, userProfile, nutritionProfile);

  // Use commitment label if provided, otherwise fall back to activity label
  const trainingLabel = savedData.trainingCommitment
    ? COMMITMENT_LABEL[savedData.trainingCommitment]
    : (savedData.activityLevel ? ACTIVITY_LABEL[savedData.activityLevel] : null);
  const goalLabel = GOAL_LABEL[savedData.primaryGoal] || null;

  const handleGeneratePlan = () => {
    onClose();
    navigate('/personalize');
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 flex flex-col"
      style={{ background: '#f6f2e8', zIndex: 100 }}
    >
      {/* Header */}
      <div className="flex-shrink-0 px-5 pt-12 pb-5">
        <div className="flex items-center gap-3 mb-1">
          <div className="w-8 h-8 rounded-full flex items-center justify-center" style={{ background: 'rgba(200,224,0,0.15)' }}>
            <CheckCircle2 size={18} style={{ color: ACCENT_DARK }} />
          </div>
          <h2 className="text-lg font-black" style={{ color: '#141613' }}>Your starter targets are ready</h2>
        </div>
        <p className="text-xs ml-11" style={{ color: '#91968e' }}>Based on your profile, Execute estimates:</p>
      </div>

      {/* Stats */}
      <div className="flex-1 overflow-y-auto px-5" style={{ paddingBottom: '160px' }}>
        <div className="rounded-2xl border px-4 py-1 mb-5" style={{ background: '#ffffff', borderColor: '#e8e1d4' }}>
          {calories && <StatRow label="Calories" value={`${calories.toLocaleString()}/day`} />}
          {macros?.protein_g && <StatRow label="Protein" value={`${macros.protein_g}g/day`} />}
          {trainingLabel && <StatRow label="Training target" value={trainingLabel} />}
          {goalLabel && (
            <div className="flex items-center justify-between py-3">
              <span className="text-sm" style={{ color: '#5d635d' }}>Goal pace</span>
              <span className="text-sm font-bold" style={{ color: '#141613' }}>{goalLabel}</span>
            </div>
          )}
        </div>

        {/* Upsell card */}
        <div className="rounded-2xl border p-5" style={{ background: '#ffffff', borderColor: '#e8e1d4' }}>
          <div className="flex items-center gap-2 mb-2">
            <div className="w-6 h-6 rounded-lg flex items-center justify-center flex-shrink-0" style={{ background: 'rgba(200,224,0,0.15)' }}>
              <Zap size={13} style={{ color: ACCENT_DARK }} />
            </div>
            <p className="text-sm font-black" style={{ color: '#141613' }}>Want Execute to build the full plan?</p>
          </div>
          <p className="text-xs leading-relaxed mb-4" style={{ color: '#5d635d' }}>
            Unlock an adaptive plan that adjusts your workouts, nutrition, and recovery based on your readiness, schedule, and progress.
          </p>
          <button
            onClick={handleGeneratePlan}
            className="w-full flex items-center justify-center gap-2 py-3.5 rounded-2xl text-sm font-bold"
            style={{ background: ACCENT, color: '#141613' }}
          >
            Generate My Adaptive Plan <ChevronRight size={14} />
          </button>
        </div>
      </div>

      {/* Footer */}
      <div
        className="flex-shrink-0 px-5 pt-3 border-t"
        style={{
          paddingBottom: 'calc(16px + env(safe-area-inset-bottom))',
          borderColor: '#e8e1d4',
          background: '#f6f2e8',
        }}
      >
        <button
          onClick={onClose}
          className="w-full py-3.5 rounded-2xl text-sm font-semibold border"
          style={{ borderColor: '#e8e1d4', color: '#5d635d', background: '#ffffff' }}
        >
          Done
        </button>
      </div>
    </motion.div>
  );
}