import { useState, useCallback, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Check, ChevronLeft, Sparkles, ArrowRight } from 'lucide-react';
import { getUnitSystem, lbsToKg, ftInToCm, kgToLbs, cmToFtIn } from '@/lib/units';
import { savePendingAnswers } from '@/lib/planGenerationState';


const ACCENT = '#c8e000';
const ACCENT_DARK = '#8ea400';

// ─── Question flow definition ─────────────────────────────────────────────────

const QUESTION_FLOW = [
  { id: 'planType',          applies: () => true },
  { id: 'goals',             applies: () => true },
  { id: 'optimize',          applies: () => true },
  { id: 'bodyStats',         applies: () => true },

  // Workout-only or complete path
  { id: 'currentTraining',   applies: a => a.planType === 'workout' || a.planType === 'daily_performance' },
  { id: 'trainingDays',      applies: a => a.planType === 'workout' || a.planType === 'daily_performance' },
  { id: 'sessionLength',     applies: a => a.planType === 'workout' || a.planType === 'daily_performance' },
  { id: 'trainingLocation',  applies: a => a.planType === 'workout' || a.planType === 'daily_performance' },
  { id: 'equipment',         applies: a => a.planType === 'workout' || a.planType === 'daily_performance' },
  { id: 'limitations',       applies: a => a.planType === 'workout' || a.planType === 'daily_performance' },
  { id: 'aggressiveness',    applies: a => a.planType === 'workout' || a.planType === 'daily_performance' },

  // Nutrition-only or complete path
  { id: 'activityLevel',     applies: a => a.planType === 'nutrition' || a.planType === 'daily_performance' },
  { id: 'mealsPerDay',       applies: a => a.planType === 'nutrition' || a.planType === 'daily_performance' },
  { id: 'favoriteFoods',     applies: () => true },
  { id: 'foodsToAvoid',      applies: a => a.planType === 'nutrition' || a.planType === 'daily_performance' },
  { id: 'nutritionStruggles',applies: a => a.planType === 'nutrition' || a.planType === 'daily_performance' },

  { id: 'desiredOutcome',    applies: () => true },
  { id: 'mainBarrier',       applies: () => true },
  { id: 'coachingStyle',     applies: () => true },
  { id: 'additionalNotes',   applies: () => true },
];

function isStepComplete(id, answers) {
  if (id === 'planType') return !!answers.planType;
  if (id === 'goals') return (answers.goals || []).length > 0;
  if (id === 'optimize') return !!answers.optimize;
  if (id === 'bodyStats') return !!answers.age;
  if (id === 'currentTraining') return !!answers.currentTraining;
  if (id === 'trainingDays') return !!answers.trainingDays;
  if (id === 'sessionLength') return !!answers.sessionLength;
  if (id === 'trainingLocation') return !!answers.trainingLocation;
  if (id === 'equipment') return (answers.equipment || []).length > 0;
  if (id === 'limitations') return answers.hasLimitations !== null && answers.hasLimitations !== undefined;
  if (id === 'aggressiveness') return !!answers.aggressiveness;
  if (id === 'activityLevel') return !!answers.currentActivity;
  if (id === 'mealsPerDay') return !!answers.mealsPerDay;
  if (id === 'favoriteFoods') return true; // optional
  if (id === 'foodsToAvoid') return true; // optional
  if (id === 'nutritionStruggles') return true; // optional
  if (id === 'desiredOutcome') return Array.isArray(answers.desiredOutcomeFeeling) ? answers.desiredOutcomeFeeling.length > 0 : !!answers.desiredOutcomeFeeling;
  if (id === 'mainBarrier') return !!answers.mainBarrier;
  if (id === 'coachingStyle') return !!answers.coachingStyle;
  if (id === 'additionalNotes') return true; // optional
  return true;
}

// ─── Reusable UI primitives ───────────────────────────────────────────────────

function OptionRow({ selected, onClick, label, desc, emoji }) {
  return (
    <button
      onClick={onClick}
      className="w-full flex items-center justify-between p-4 rounded-2xl border text-left transition-all"
      style={{
        background: selected ? 'rgba(200,224,0,0.08)' : '#ffffff',
        borderColor: selected ? 'rgba(200,224,0,0.45)' : '#e8e1d4',
      }}
    >
      <div className="flex items-start gap-3 flex-1 min-w-0">
        {emoji && <span className="text-xl flex-shrink-0">{emoji}</span>}
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold" style={{ color: '#141613' }}>{label}</p>
          {desc && <p className="text-xs mt-0.5 leading-relaxed" style={{ color: '#91968e' }}>{desc}</p>}
        </div>
      </div>
      {selected && <Check size={16} style={{ color: ACCENT_DARK, flexShrink: 0, marginLeft: 12 }} />}
    </button>
  );
}

function ChipGrid({ options, selected, onToggle, multi = true }) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map(opt => {
        const isSelected = multi
          ? (selected || []).includes(opt.id)
          : selected === opt.id;
        return (
          <button
            key={opt.id}
            onClick={() => onToggle(opt.id)}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-sm font-medium transition-all"
            style={{
              background: isSelected ? 'rgba(200,224,0,0.12)' : '#ffffff',
              borderColor: isSelected ? 'rgba(200,224,0,0.5)' : '#e8e1d4',
              color: isSelected ? ACCENT_DARK : '#141613',
            }}
          >
            {opt.emoji && <span>{opt.emoji}</span>}
            {opt.label}
            {isSelected && <Check size={11} style={{ color: ACCENT_DARK }} />}
          </button>
        );
      })}
    </div>
  );
}

// ─── Per-step content ─────────────────────────────────────────────────────────

const GOALS_OPTIONS = [
  { id: 'lose_fat', label: 'Lose fat', emoji: '🔥' },
  { id: 'build_muscle', label: 'Build muscle', emoji: '💪' },
  { id: 'get_stronger', label: 'Get stronger', emoji: '🏋️' },
  { id: 'improve_fitness', label: 'Improve fitness', emoji: '🏃' },
  { id: 'improve_flexibility', label: 'Improve flexibility', emoji: '🧘' },
  { id: 'feel_better', label: 'Feel better', emoji: '✨' },
  { id: 'other', label: 'Something else', emoji: '🎯' },
];

const OPTIMIZE_OPTIONS = [
  { id: 'fastest', label: 'Fastest progress', desc: 'Push hard for results' },
  { id: 'consistent', label: 'Easiest consistency', desc: 'Habits I can actually stick to' },
  { id: 'balanced', label: 'Balanced', desc: 'Progress without burning out' },
  { id: 'injury_safe', label: 'Injury-safe / low stress', desc: 'Protect my body first' },
];

const CURRENT_TRAINING_OPTIONS = [
  { id: 'never', label: 'Never / rarely', desc: 'Getting started or restarting' },
  { id: '1_2_days', label: '1–2 days a week', desc: 'Some activity but inconsistent' },
  { id: '3_4_days', label: '3–4 days a week', desc: 'Fairly consistent' },
  { id: '5_plus', label: '5+ days a week', desc: 'Very active' },
];

const TRAINING_DAYS_OPTIONS = [
  { id: '2', label: '2 days' },
  { id: '3', label: '3 days' },
  { id: '4', label: '4 days' },
  { id: '5', label: '5 days' },
  { id: '6', label: '6 days' },
];

const SESSION_LENGTH_OPTIONS = [
  { id: '20', label: '20 min', desc: 'Quick sessions' },
  { id: '30', label: '30 min', desc: 'Short and effective' },
  { id: '45', label: '45 min', desc: 'Standard' },
  { id: '60', label: '60 min', desc: 'Full session' },
  { id: '75', label: '75+ min', desc: 'Long sessions' },
  { id: 'best', label: 'Whatever is best', desc: 'Execute recommends' },
];

const LOCATION_OPTIONS = [
  { id: 'gym', label: 'Gym', emoji: '🏟️', desc: 'Commercial gym access' },
  { id: 'home', label: 'Home', emoji: '🏠', desc: 'Home setup' },
  { id: 'outdoors', label: 'Outdoors', emoji: '🌳', desc: 'Parks, trails, etc.' },
  { id: 'mixed', label: 'Mixed', emoji: '🔄', desc: 'Combination of locations' },
];

const EQUIPMENT_HOME = [
  { id: 'bodyweight_only', label: 'Bodyweight only', emoji: '🤸' },
  { id: 'dumbbells', label: 'Dumbbells', emoji: '🏋️' },
  { id: 'resistance_bands', label: 'Resistance bands', emoji: '🎗️' },
  { id: 'kettlebells', label: 'Kettlebells', emoji: '🫙' },
  { id: 'pullup_bar', label: 'Pull-up bar', emoji: '🔝' },
  { id: 'cardio_machines', label: 'Bike / treadmill', emoji: '🚴' },
];

const EQUIPMENT_GYM = [
  { id: 'full_gym', label: 'Full gym', emoji: '🏟️' },
  { id: 'machines', label: 'Machines', emoji: '⚙️' },
  { id: 'cables', label: 'Cables', emoji: '🔗' },
  { id: 'dumbbells', label: 'Dumbbells', emoji: '🏋️' },
  { id: 'barbell', label: 'Barbell', emoji: '🔩' },
  { id: 'cardio_machines', label: 'Cardio machines', emoji: '🚴' },
];

const AGGRESSIVENESS_OPTIONS = [
  { id: 'easy', label: 'Easy to stick to', emoji: '🌱', desc: 'Sustainable habits first' },
  { id: 'balanced', label: 'Balanced challenge', emoji: '⚖️', desc: 'Progress with some effort' },
  { id: 'hard', label: 'Push me hard', emoji: '🔥', desc: 'Maximum results focus' },
];

const DESIRED_OUTCOME_OPTIONS = [
  { id: 'look_fitter', label: 'I want to look noticeably fitter', emoji: '💪' },
  { id: 'feel_stronger', label: 'I want to feel stronger and more athletic', emoji: '🏋️' },
  { id: 'energy_confidence', label: 'I want better energy and confidence', emoji: '⚡' },
  { id: 'rebuild_consistency', label: 'I want to rebuild consistency', emoji: '🔄' },
  { id: 'sport_performance', label: 'I want to improve performance in a sport or activity', emoji: '🎯' },
  { id: 'health_control', label: 'I want to feel in control of my health again', emoji: '🌿' },
];

const MAIN_BARRIER_OPTIONS = [
  { id: 'lose_motivation', label: 'I lose motivation after a few weeks', emoji: '📉' },
  { id: 'overwhelmed', label: 'I get overwhelmed by complicated plans', emoji: '🤯' },
  { id: 'food_consistency', label: 'I struggle with food consistency', emoji: '🍽️' },
  { id: 'changing_schedule', label: 'My schedule changes a lot', emoji: '📅' },
  { id: 'burnout', label: 'I push too hard and burn out', emoji: '🔥' },
  { id: 'unsure_what_todo', label: "I'm not sure what to do each day", emoji: '❓' },
];

const COACHING_STYLE_OPTIONS = [
  { id: 'data_driven', label: 'Data-driven and analytical', emoji: '📊', desc: 'Numbers and progress metrics' },
  { id: 'encouraging', label: 'Encouraging and supportive', emoji: '🙌', desc: 'Positive reinforcement' },
  { id: 'ruthless', label: 'Ruthless', emoji: '🔥', desc: 'Direct and performance-focused' },
  { id: 'simple', label: 'Simple and practical', emoji: '✅', desc: 'Easy to follow, low friction' },
];

const NUTRITION_GOAL_OPTIONS = [
  { id: 'lose_fat', label: 'Lose fat', emoji: '🔥' },
  { id: 'build_muscle', label: 'Build muscle', emoji: '💪' },
  { id: 'fuel_performance', label: 'Fuel performance', emoji: '⚡' },
  { id: 'eat_healthier', label: 'Eat healthier', emoji: '🥗' },
  { id: 'maintain', label: 'Maintain weight', emoji: '⚖️' },
  { id: 'improve_energy', label: 'Improve energy', emoji: '✨' },
];

const ACTIVITY_LEVEL_OPTIONS = [
  { id: 'monthly', label: 'Mostly sitting', desc: 'Desk job, minimal movement' },
  { id: '2x_week', label: 'Light movement', desc: 'Walk occasionally, some activity' },
  { id: '4x_week', label: 'Moderately active', desc: 'Active job or regular walks' },
  { id: 'daily', label: 'Very active', desc: 'Train 3+ times / week or active job' },
];

const MEALS_PER_DAY_OPTIONS = [
  { id: '2', label: '2 meals' },
  { id: '3', label: '3 meals' },
  { id: '4', label: '4 meals' },
  { id: '5+', label: '5+ meals' },
];

const FOODS = [
  'Chicken', 'Beef', 'Fish', 'Eggs', 'Rice', 'Pasta', 'Potatoes', 'Oats',
  'Greek yogurt', 'Fruit', 'Vegetables', 'Smoothies', 'Salads', 'Wraps',
  'Bowls', 'Stir-fries', 'Soups', 'Sandwiches', 'Protein shakes', 'Healthy snacks', 'Tofu',
];

const STRUGGLES = [
  'Cravings', 'Skipping meals', 'Late-night eating', 'Low protein',
  'Too much takeout', 'No time to cook', 'Budget', 'Tracking food',
  'Weekend consistency', 'Eating too much', 'Emotional eating', "I'm not sure",
];

// ─── Step renderers ───────────────────────────────────────────────────────────

function StepPlanType({ answers, set }) {
  return (
    <div className="space-y-3">
      <div className="mb-6">
        <h2 className="text-xl font-black tracking-tight mb-1" style={{ color: '#141613' }}>
          What do you want Execute to build first?
        </h2>
        <p className="text-sm leading-relaxed" style={{ color: '#91968e' }}>
          You can always expand later. Start with what matters most right now.
        </p>
      </div>
      {[
        { id: 'workout', label: 'Training plan', emoji: '🏋️', desc: 'Build workouts around your goal, schedule, equipment, and recovery.' },
        { id: 'nutrition', label: 'Nutrition plan', emoji: '🥗', desc: 'Build a practical eating plan around your goal, food preferences, routine, and constraints.' },
        { id: 'daily_performance', label: 'Complete performance plan', emoji: '🌿', desc: 'Build training, nutrition, recovery, and daily actions together.' },
      ].map(opt => (
        <OptionRow key={opt.id} selected={answers.planType === opt.id}
          onClick={() => set('planType', opt.id)} label={opt.label} desc={opt.desc} emoji={opt.emoji} />
      ))}
    </div>
  );
}

function StepGoals({ answers, set }) {
  const goals = answers.goals || [];
  const toggle = id => set('goals', goals.includes(id) ? goals.filter(x => x !== id) : [...goals, id]);
  return (
    <div>
      <div className="mb-6">
        <h2 className="text-xl font-black tracking-tight mb-1" style={{ color: '#141613' }}>
          What result do you want most right now?
        </h2>
        <p className="text-sm" style={{ color: '#91968e' }}>Select all that apply.</p>
      </div>
      <div className="space-y-2">
        {GOALS_OPTIONS.map(opt => (
          <OptionRow key={opt.id} selected={goals.includes(opt.id)}
            onClick={() => toggle(opt.id)} label={opt.label} emoji={opt.emoji} />
        ))}
        <AnimatePresence>
          {goals.includes('other') && (
            <motion.input
              initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}
              value={answers.goalOther || ''}
              onChange={e => set('goalOther', e.target.value)}
              placeholder="Describe your goal…"
              className="w-full px-4 py-3 rounded-xl border text-sm outline-none"
              style={{ background: '#f9f7f3', borderColor: '#e8e1d4', color: '#141613' }}
            />
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

function StepOptimize({ answers, set }) {
  return (
    <div>
      <div className="mb-6">
        <h2 className="text-xl font-black tracking-tight mb-1" style={{ color: '#141613' }}>
          What should the plan optimize for?
        </h2>
        <p className="text-sm" style={{ color: '#91968e' }}>This shapes the intensity, pacing, and structure of everything.</p>
      </div>
      <div className="space-y-2">
        {OPTIMIZE_OPTIONS.map(opt => (
          <OptionRow key={opt.id} selected={answers.optimize === opt.id}
            onClick={() => set('optimize', opt.id)} label={opt.label} desc={opt.desc} />
        ))}
      </div>
    </div>
  );
}

function StepBodyStats({ answers, set }) {
  const unitSystem = getUnitSystem();
  const isImperial = unitSystem === 'imperial';

  return (
    <div>
      <div className="mb-6">
        <h2 className="text-xl font-black tracking-tight mb-1" style={{ color: '#141613' }}>About you</h2>
        <p className="text-sm leading-relaxed" style={{ color: '#91968e' }}>
          Used to personalize calorie targets, training volume, and recovery recommendations.
        </p>
      </div>
      <div className="space-y-4">
        <div>
          <p className="text-xs font-semibold mb-1.5" style={{ color: '#5d635d' }}>Your name</p>
          <input type="text" value={answers.name || ''} onChange={e => set('name', e.target.value)}
            placeholder="First name"
            className="w-full px-3 py-3 rounded-xl border text-sm outline-none"
            style={{ background: '#f9f7f3', borderColor: answers.name ? 'rgba(200,224,0,0.45)' : '#e8e1d4', color: '#141613' }} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <p className="text-xs font-semibold mb-1.5" style={{ color: '#5d635d' }}>Age <span style={{ color: '#b05a3a' }}>*</span></p>
            <input type="number" value={answers.age || ''} onChange={e => set('age', e.target.value)}
              placeholder="e.g. 28" min={10} max={100}
              className="w-full px-3 py-3 rounded-xl border text-sm outline-none"
              style={{ background: '#f9f7f3', borderColor: answers.age ? 'rgba(200,224,0,0.45)' : '#e8e1d4', color: '#141613' }} />
          </div>
          <div>
            <p className="text-xs font-semibold mb-1.5" style={{ color: '#5d635d' }}>Weight ({isImperial ? 'lbs' : 'kg'})</p>
            <input type="number" value={answers.weightDisplay || ''} onChange={e => set('weightDisplay', e.target.value)}
              placeholder={isImperial ? 'e.g. 175' : 'e.g. 80'} min={isImperial ? 66 : 30} max={isImperial ? 660 : 300}
              className="w-full px-3 py-3 rounded-xl border text-sm outline-none"
              style={{ background: '#f9f7f3', borderColor: answers.weightDisplay ? 'rgba(200,224,0,0.45)' : '#e8e1d4', color: '#141613' }} />
          </div>
        </div>
        <div>
          <p className="text-xs font-semibold mb-1.5" style={{ color: '#5d635d' }}>Height {isImperial ? '(ft / in)' : '(cm)'}</p>
          {isImperial ? (
            <div className="flex gap-2">
              <input type="number" value={answers.heightFt || ''} onChange={e => set('heightFt', e.target.value)}
                placeholder="ft" min={3} max={8}
                className="w-1/2 px-3 py-3 rounded-xl border text-sm outline-none"
                style={{ background: '#f9f7f3', borderColor: answers.heightFt ? 'rgba(200,224,0,0.45)' : '#e8e1d4', color: '#141613' }} />
              <input type="number" value={answers.heightIn || ''} onChange={e => set('heightIn', e.target.value)}
                placeholder="in" min={0} max={11}
                className="w-1/2 px-3 py-3 rounded-xl border text-sm outline-none"
                style={{ background: '#f9f7f3', borderColor: answers.heightIn ? 'rgba(200,224,0,0.45)' : '#e8e1d4', color: '#141613' }} />
            </div>
          ) : (
            <input type="number" value={answers.heightCmDirect || ''} onChange={e => set('heightCmDirect', e.target.value)}
              placeholder="e.g. 178" min={100} max={250}
              className="w-full px-3 py-3 rounded-xl border text-sm outline-none"
              style={{ background: '#f9f7f3', borderColor: answers.heightCmDirect ? 'rgba(200,224,0,0.45)' : '#e8e1d4', color: '#141613' }} />
          )}
        </div>
        <div>
          <p className="text-xs font-semibold mb-2" style={{ color: '#5d635d' }}>Sex <span className="font-normal" style={{ color: '#91968e' }}>(optional)</span></p>
          <div className="flex gap-2">
            {[{ id: 'male', label: '♂ Male' }, { id: 'female', label: '♀ Female' }].map(opt => (
              <button key={opt.id} onClick={() => set('sex', answers.sex === opt.id ? null : opt.id)}
                className="flex-1 py-3 rounded-xl border text-sm font-medium transition-all"
                style={{
                  background: answers.sex === opt.id ? 'rgba(200,224,0,0.1)' : '#f9f7f3',
                  borderColor: answers.sex === opt.id ? 'rgba(200,224,0,0.45)' : '#e8e1d4',
                  color: answers.sex === opt.id ? ACCENT_DARK : '#5d635d',
                }}>
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function StepCurrentTraining({ answers, set }) {
  return (
    <div>
      <div className="mb-6">
        <h2 className="text-xl font-black tracking-tight mb-1" style={{ color: '#141613' }}>How often are you training right now?</h2>
        <p className="text-sm" style={{ color: '#91968e' }}>Be honest — this helps set the right starting point.</p>
      </div>
      <div className="space-y-2">
        {CURRENT_TRAINING_OPTIONS.map(opt => (
          <OptionRow key={opt.id} selected={answers.currentTraining === opt.id}
            onClick={() => set('currentTraining', opt.id)} label={opt.label} desc={opt.desc} />
        ))}
      </div>
      <AnimatePresence>
        {answers.currentTraining && (
          <motion.div initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="mt-4">
            <textarea value={answers.activityDetail || ''} onChange={e => set('activityDetail', e.target.value)}
              placeholder="What kind of training? (optional — e.g. lifting, running, classes)"
              rows={2} className="w-full px-4 py-3 rounded-xl border text-sm outline-none resize-none"
              style={{ background: '#f9f7f3', borderColor: '#e8e1d4', color: '#141613' }} />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function StepTrainingDays({ answers, set }) {
  return (
    <div>
      <div className="mb-6">
        <h2 className="text-xl font-black tracking-tight mb-1" style={{ color: '#141613' }}>How many days a week do you want to train?</h2>
        <p className="text-sm" style={{ color: '#91968e' }}>Realistically. Not the best-case version.</p>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {TRAINING_DAYS_OPTIONS.map(opt => (
          <button key={opt.id} onClick={() => set('trainingDays', opt.id)}
            className="py-4 rounded-2xl border text-sm font-bold transition-all"
            style={{
              background: answers.trainingDays === opt.id ? ACCENT : '#ffffff',
              borderColor: answers.trainingDays === opt.id ? ACCENT : '#e8e1d4',
              color: answers.trainingDays === opt.id ? '#141613' : '#5d635d',
            }}>
            {opt.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function StepSessionLength({ answers, set }) {
  return (
    <div>
      <div className="mb-6">
        <h2 className="text-xl font-black tracking-tight mb-1" style={{ color: '#141613' }}>How long should most workouts be?</h2>
      </div>
      <div className="space-y-2">
        {SESSION_LENGTH_OPTIONS.map(opt => (
          <OptionRow key={opt.id} selected={answers.sessionLength === opt.id}
            onClick={() => set('sessionLength', opt.id)} label={opt.label} desc={opt.desc} />
        ))}
      </div>
    </div>
  );
}

function StepTrainingLocation({ answers, set }) {
  return (
    <div>
      <div className="mb-6">
        <h2 className="text-xl font-black tracking-tight mb-1" style={{ color: '#141613' }}>Where will you train most often?</h2>
      </div>
      <div className="space-y-2">
        {LOCATION_OPTIONS.map(opt => (
          <OptionRow key={opt.id} selected={answers.trainingLocation === opt.id}
            onClick={() => set('trainingLocation', opt.id)} label={opt.label} desc={opt.desc} emoji={opt.emoji} />
        ))}
      </div>
    </div>
  );
}

function StepEquipment({ answers, set }) {
  const equipment = answers.equipment || [];
  const toggle = id => set('equipment', equipment.includes(id) ? equipment.filter(x => x !== id) : [...equipment, id]);
  const isHome = answers.trainingLocation === 'home';
  const options = isHome ? EQUIPMENT_HOME : EQUIPMENT_GYM;

  return (
    <div>
      <div className="mb-6">
        <h2 className="text-xl font-black tracking-tight mb-1" style={{ color: '#141613' }}>What equipment do you have access to?</h2>
        <p className="text-sm" style={{ color: '#91968e' }}>Select all that apply.</p>
      </div>
      <div className="space-y-2">
        {options.map(opt => (
          <OptionRow key={opt.id} selected={equipment.includes(opt.id)}
            onClick={() => toggle(opt.id)} label={opt.label} emoji={opt.emoji} />
        ))}
      </div>
    </div>
  );
}

function StepLimitations({ answers, set }) {
  return (
    <div>
      <div className="mb-6">
        <h2 className="text-xl font-black tracking-tight mb-1" style={{ color: '#141613' }}>Any pain, injuries, or movements to avoid?</h2>
        <p className="text-sm leading-relaxed" style={{ color: '#91968e' }}>
          Execute can adapt workouts around limitations, but does not diagnose or treat injuries. Always consult a qualified professional for medical concerns.
        </p>
      </div>
      <div className="flex gap-2 mb-4">
        {[{ id: false, label: "✅ No, I'm good" }, { id: true, label: '⚠️ Yes, I have some' }].map(opt => (
          <button key={String(opt.id)} onClick={() => set('hasLimitations', opt.id)}
            className="flex-1 py-3.5 rounded-xl border text-sm font-medium transition-all"
            style={{
              background: answers.hasLimitations === opt.id ? 'rgba(200,224,0,0.1)' : '#ffffff',
              borderColor: answers.hasLimitations === opt.id ? 'rgba(200,224,0,0.45)' : '#e8e1d4',
              color: '#141613',
            }}>
            {opt.label}
          </button>
        ))}
      </div>
      <AnimatePresence>
        {answers.hasLimitations === true && (
          <motion.textarea
            initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}
            value={answers.limitationsDetail || ''} onChange={e => set('limitationsDetail', e.target.value)}
            placeholder="Describe your injuries or movements to avoid…" rows={3}
            className="w-full px-4 py-3 rounded-xl border text-sm outline-none resize-none"
            style={{ background: '#f9f7f3', borderColor: '#e8e1d4', color: '#141613' }} />
        )}
      </AnimatePresence>
    </div>
  );
}

function StepAggressiveness({ answers, set }) {
  return (
    <div>
      <div className="mb-6">
        <h2 className="text-xl font-black tracking-tight mb-1" style={{ color: '#141613' }}>How hard should the first version feel?</h2>
        <p className="text-sm" style={{ color: '#91968e' }}>You can always adjust after you start.</p>
      </div>
      <div className="space-y-2">
        {AGGRESSIVENESS_OPTIONS.map(opt => (
          <OptionRow key={opt.id} selected={answers.aggressiveness === opt.id}
            onClick={() => set('aggressiveness', opt.id)} label={opt.label} desc={opt.desc} emoji={opt.emoji} />
        ))}
      </div>
    </div>
  );
}

function StepNutritionGoal({ answers, set }) {
  return (
    <div>
      <div className="mb-6">
        <h2 className="text-xl font-black tracking-tight mb-1" style={{ color: '#141613' }}>What is your main nutrition goal?</h2>
      </div>
      <div className="space-y-2">
        {NUTRITION_GOAL_OPTIONS.map(opt => (
          <OptionRow key={opt.id} selected={answers.nutritionGoal === opt.id}
            onClick={() => set('nutritionGoal', opt.id)} label={opt.label} emoji={opt.emoji} />
        ))}
      </div>
    </div>
  );
}

function StepActivityLevel({ answers, set }) {
  return (
    <div>
      <div className="mb-6">
        <h2 className="text-xl font-black tracking-tight mb-1" style={{ color: '#141613' }}>How active is a normal week for you?</h2>
        <p className="text-sm" style={{ color: '#91968e' }}>Used to estimate your daily calorie needs accurately.</p>
      </div>
      <div className="space-y-2">
        {ACTIVITY_LEVEL_OPTIONS.map(opt => (
          <OptionRow key={opt.id} selected={answers.currentActivity === opt.id}
            onClick={() => set('currentActivity', opt.id)} label={opt.label} desc={opt.desc} />
        ))}
      </div>
    </div>
  );
}

function StepMealsPerDay({ answers, set }) {
  return (
    <div>
      <div className="mb-6">
        <h2 className="text-xl font-black tracking-tight mb-1" style={{ color: '#141613' }}>How many meals do you usually eat per day?</h2>
      </div>
      <div className="grid grid-cols-2 gap-3">
        {MEALS_PER_DAY_OPTIONS.map(opt => (
          <button key={opt.id} onClick={() => set('mealsPerDay', opt.id)}
            className="py-4 rounded-2xl border text-sm font-bold transition-all"
            style={{
              background: answers.mealsPerDay === opt.id ? ACCENT : '#ffffff',
              borderColor: answers.mealsPerDay === opt.id ? ACCENT : '#e8e1d4',
              color: answers.mealsPerDay === opt.id ? '#141613' : '#5d635d',
            }}>
            {opt.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function StepFavoriteFoods({ answers, set }) {
  const selected = answers.selectedFoods || [];
  const toggle = f => set('selectedFoods', selected.includes(f) ? selected.filter(x => x !== f) : [...selected, f]);
  const allSelected = FOODS.every(f => selected.includes(f));
  const selectAll = () => set('selectedFoods', allSelected ? [] : [...FOODS]);

  return (
    <div>
      <div className="mb-4">
        <h2 className="text-xl font-black tracking-tight mb-1" style={{ color: '#141613' }}>Choose foods you'd be happy eating often</h2>
        <p className="text-sm" style={{ color: '#91968e' }}>
          {selected.length === 0 ? 'Optional — skip if you have no preference' : `${selected.length} selected`}
        </p>
      </div>
      <div className="flex justify-end mb-3">
        <button
          onClick={selectAll}
          className="text-xs font-semibold px-3 py-1.5 rounded-xl border transition-all"
          style={{
            background: allSelected ? 'rgba(200,224,0,0.12)' : '#ffffff',
            borderColor: allSelected ? 'rgba(200,224,0,0.5)' : '#e8e1d4',
            color: allSelected ? ACCENT_DARK : '#5d635d',
          }}
        >
          {allSelected ? '✓ All selected' : 'Select all'}
        </button>
      </div>
      <div className="flex flex-wrap gap-2">
        {FOODS.map(f => (
          <button key={f} onClick={() => toggle(f)}
            className="px-3.5 py-2 rounded-xl border text-sm font-medium transition-all"
            style={{
              background: selected.includes(f) ? 'rgba(200,224,0,0.14)' : '#f2efe7',
              borderColor: selected.includes(f) ? 'rgba(200,224,0,0.5)' : '#e8e1d4',
              color: selected.includes(f) ? ACCENT_DARK : '#5d635d',
            }}>
            {selected.includes(f) && '✓ '}{f}
          </button>
        ))}
      </div>
    </div>
  );
}

const DIET_STYLES = [
  { id: 'keto',          label: 'Keto',           emoji: '🥑', desc: 'Very low carb, high fat' },
  { id: 'vegan',         label: 'Vegan',           emoji: '🌱', desc: 'No animal products' },
  { id: 'vegetarian',    label: 'Vegetarian',      emoji: '🥦', desc: 'No meat or fish' },
  { id: 'pescatarian',   label: 'Pescatarian',     emoji: '🐟', desc: 'Fish, no other meat' },
  { id: 'paleo',         label: 'Paleo',           emoji: '🍖', desc: 'Whole foods, no grains or dairy' },
  { id: 'mediterranean', label: 'Mediterranean',   emoji: '🫒', desc: 'Wholegrains, fish, olive oil, veg' },
  { id: 'gluten_free',   label: 'Gluten-free',     emoji: '🌾', desc: 'No wheat, barley, or rye' },
  { id: 'dairy_free',    label: 'Dairy-free',      emoji: '🥛', desc: 'No milk, cheese, or dairy' },
  { id: 'high_protein',  label: 'High-protein',    emoji: '💪', desc: 'Protein-focused eating' },
  { id: 'intermittent_fasting', label: 'Intermittent fasting', emoji: '⏱️', desc: 'Time-restricted eating window' },
];

function StepFoodsToAvoid({ answers, set }) {
  const selectedDiets = answers.dietStyles || [];
  const toggleDiet = id => set('dietStyles', selectedDiets.includes(id) ? selectedDiets.filter(x => x !== id) : [...selectedDiets, id]);

  return (
    <div>
      <div className="mb-5">
        <h2 className="text-xl font-black tracking-tight mb-1" style={{ color: '#141613' }}>Any food or dietary restrictions you?</h2>
        <p className="text-sm" style={{ color: '#91968e' }}>Optional — skip if none.</p>
      </div>
      <div className="space-y-4">
        {/* Diet styles */}
        <div>
          <p className="text-xs font-semibold mb-2" style={{ color: '#5d635d' }}>Dietary style <span className="font-normal" style={{ color: '#91968e' }}>(select all that apply)</span></p>
          <div className="flex flex-wrap gap-2">
            {DIET_STYLES.map(opt => {
              const isSelected = selectedDiets.includes(opt.id);
              return (
                <button
                  key={opt.id}
                  onClick={() => toggleDiet(opt.id)}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl border text-sm font-medium transition-all"
                  style={{
                    background: isSelected ? 'rgba(200,224,0,0.12)' : '#ffffff',
                    borderColor: isSelected ? 'rgba(200,224,0,0.5)' : '#e8e1d4',
                    color: isSelected ? ACCENT_DARK : '#141613',
                  }}
                >
                  <span>{opt.emoji}</span>
                  {opt.label}
                  {isSelected && <Check size={11} style={{ color: ACCENT_DARK }} />}
                </button>
              );
            })}
          </div>
        </div>
        {/* Allergies */}
        <div>
          <p className="text-xs font-semibold mb-1.5" style={{ color: '#5d635d' }}>Allergies or medical restrictions</p>
          <textarea value={answers.allergies || ''} onChange={e => set('allergies', e.target.value)}
            placeholder="e.g. nuts, shellfish, gluten, dairy…" rows={2}
            className="w-full px-4 py-3 rounded-xl border text-sm outline-none resize-none"
            style={{ background: '#f9f7f3', borderColor: '#e8e1d4', color: '#141613' }} />
        </div>
        {/* Dislikes */}
        <div>
          <p className="text-xs font-semibold mb-1.5" style={{ color: '#5d635d' }}>Foods I dislike or prefer not to eat</p>
          <textarea value={answers.foodsToAvoid || ''} onChange={e => set('foodsToAvoid', e.target.value)}
            placeholder="e.g. broccoli, lamb…" rows={2}
            className="w-full px-4 py-3 rounded-xl border text-sm outline-none resize-none"
            style={{ background: '#f9f7f3', borderColor: '#e8e1d4', color: '#141613' }} />
        </div>
      </div>
    </div>
  );
}

function StepNutritionStruggles({ answers, set }) {
  const struggles = answers.struggles || [];
  const toggle = s => set('struggles', struggles.includes(s) ? struggles.filter(x => x !== s) : [...struggles, s]);

  return (
    <div>
      <div className="mb-6">
        <h2 className="text-xl font-black tracking-tight mb-1" style={{ color: '#141613' }}>What usually gets in the way of eating well?</h2>
        <p className="text-sm" style={{ color: '#91968e' }}>Optional. Select all that apply.</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {STRUGGLES.map(s => (
          <button key={s} onClick={() => toggle(s)}
            className="px-3.5 py-2 rounded-xl border text-sm font-medium transition-all"
            style={{
              background: struggles.includes(s) ? 'rgba(176,90,58,0.1)' : '#f2efe7',
              borderColor: struggles.includes(s) ? 'rgba(176,90,58,0.35)' : '#e8e1d4',
              color: struggles.includes(s) ? '#b05a3a' : '#5d635d',
            }}>
            {struggles.includes(s) && '✓ '}{s}
          </button>
        ))}
      </div>
    </div>
  );
}

function StepAdditionalNotes({ answers, set }) {
  return (
    <div>
      <div className="mb-6">
        <h2 className="text-xl font-black tracking-tight mb-1" style={{ color: '#141613' }}>Anything important Execute should know?</h2>
        <p className="text-sm" style={{ color: '#91968e' }}>Optional. Travel schedule, upcoming events, specific constraints…</p>
      </div>
      <textarea value={answers.additionalNotes || ''} onChange={e => set('additionalNotes', e.target.value)}
        placeholder="e.g. 'I travel a lot for work', 'Competition in 6 weeks', 'Need morning-only sessions'…"
        rows={5} className="w-full px-4 py-3 rounded-xl border text-sm outline-none resize-none"
        style={{ background: '#f9f7f3', borderColor: '#e8e1d4', color: '#141613' }} />
    </div>
  );
}

function StepDesiredOutcome({ answers, set }) {
  const selected = answers.desiredOutcomeFeeling
    ? (Array.isArray(answers.desiredOutcomeFeeling) ? answers.desiredOutcomeFeeling : [answers.desiredOutcomeFeeling])
    : [];
  const toggle = id => {
    const next = selected.includes(id) ? selected.filter(x => x !== id) : [...selected, id];
    set('desiredOutcomeFeeling', next);
  };
  return (
    <div>
      <div className="mb-6">
        <h2 className="text-xl font-black tracking-tight mb-1" style={{ color: '#141613' }}>What outcome matters most to you?</h2>
        <p className="text-sm" style={{ color: '#91968e' }}>This shapes how Execute writes your personal performance plan. Select all that apply.</p>
      </div>
      <div className="space-y-2">
        {DESIRED_OUTCOME_OPTIONS.map(opt => (
          <OptionRow key={opt.id} selected={selected.includes(opt.id)}
            onClick={() => toggle(opt.id)} label={opt.label} emoji={opt.emoji} />
        ))}
      </div>
    </div>
  );
}

function StepMainBarrier({ answers, set }) {
  return (
    <div>
      <div className="mb-6">
        <h2 className="text-xl font-black tracking-tight mb-1" style={{ color: '#141613' }}>What usually gets in the way?</h2>
        <p className="text-sm" style={{ color: '#91968e' }}>Execute will build your plan around this so it actually sticks.</p>
      </div>
      <div className="space-y-2">
        {MAIN_BARRIER_OPTIONS.map(opt => (
          <OptionRow key={opt.id} selected={answers.mainBarrier === opt.id}
            onClick={() => set('mainBarrier', opt.id)} label={opt.label} emoji={opt.emoji} />
        ))}
      </div>
    </div>
  );
}

function StepCoachingStyle({ answers, set }) {
  return (
    <div>
      <div className="mb-6">
        <h2 className="text-xl font-black tracking-tight mb-1" style={{ color: '#141613' }}>How do you want to be coached?</h2>
        <p className="text-sm" style={{ color: '#91968e' }}>Sets the tone of your plan and daily guidance.</p>
      </div>
      <div className="space-y-2">
        {COACHING_STYLE_OPTIONS.map(opt => (
          <OptionRow key={opt.id} selected={answers.coachingStyle === opt.id}
            onClick={() => set('coachingStyle', opt.id)} label={opt.label} desc={opt.desc} emoji={opt.emoji} />
        ))}
      </div>
    </div>
  );
}

const STEP_COMPONENTS = {
  planType: StepPlanType,
  goals: StepGoals,
  optimize: StepOptimize,
  bodyStats: StepBodyStats,
  currentTraining: StepCurrentTraining,
  trainingDays: StepTrainingDays,
  sessionLength: StepSessionLength,
  trainingLocation: StepTrainingLocation,
  equipment: StepEquipment,
  limitations: StepLimitations,
  aggressiveness: StepAggressiveness,
  activityLevel: StepActivityLevel,
  mealsPerDay: StepMealsPerDay,
  favoriteFoods: StepFavoriteFoods,
  foodsToAvoid: StepFoodsToAvoid,
  nutritionStruggles: StepNutritionStruggles,
  desiredOutcome: StepDesiredOutcome,
  mainBarrier: StepMainBarrier,
  coachingStyle: StepCoachingStyle,
  additionalNotes: StepAdditionalNotes,
};

// Steps where a single selection completes the step (no multi-select)
const SINGLE_CHOICE_STEPS = new Set([
  'planType', 'optimize', 'currentTraining', 'trainingDays', 'sessionLength',
  'trainingLocation', 'aggressiveness', 'activityLevel', 'mealsPerDay',
  'mainBarrier', 'coachingStyle',
]);

// ─── Main component ───────────────────────────────────────────────────────────

export default function PlanQuestionnaire({ onSubmit, initialAnswers = {}, skipStepIds = [], initialStep = 0 }) {
  const unitSystem = getUnitSystem();
  const isImperial = unitSystem === 'imperial';

  function normalizeInitialAnswers(init, imperial) {
    const base = { ...init };
    if (init?.heightCm && imperial) {
      const { ft, inches } = cmToFtIn(init.heightCm);
      base.heightFt = String(ft);
      base.heightIn = String(inches);
    } else if (init?.heightCm) {
      base.heightCmDirect = String(init.heightCm);
    }
    if (init?.weightKg) {
      base.weightDisplay = imperial ? String(kgToLbs(init.weightKg)) : String(init.weightKg);
    }
    return base;
  }

  const [answers, setAnswers] = useState(() => normalizeInitialAnswers(initialAnswers, isImperial));

  // Re-merge when initialAnswers arrive asynchronously (e.g. from Plan page loading profile defaults)
  const prevInitRef = useRef(initialAnswers);
  useEffect(() => {
    if (prevInitRef.current === initialAnswers) return;
    prevInitRef.current = initialAnswers;
    const normalized = normalizeInitialAnswers(initialAnswers, isImperial);
    setAnswers(prev => {
      // Only overwrite fields that are not yet set by the user
      const merged = { ...normalized };
      Object.keys(prev).forEach(k => {
        if (prev[k] !== null && prev[k] !== undefined && prev[k] !== '' &&
            !(Array.isArray(prev[k]) && prev[k].length === 0)) {
          merged[k] = prev[k];
        }
      });
      return merged;
    });
  }, [initialAnswers, isImperial]);

  const [currentStep, setCurrentStep] = useState(initialStep || 0);
  const buttonRef = useRef(null);
  const containerRef = useRef(null);

  // Auto-save answers + current step to sessionStorage so navigating away doesn't lose progress
  useEffect(() => {
    savePendingAnswers(answers, currentStep);
  }, [answers, currentStep]);

  // Scroll to top of the scrollable overlay whenever the step changes
  useEffect(() => {
    if (!containerRef.current) return;
    let el = containerRef.current.parentElement;
    while (el && el !== document.body) {
      const style = window.getComputedStyle(el);
      if (/auto|scroll/.test(style.overflow + style.overflowY)) {
        el.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      el = el.parentElement;
    }
  }, [currentStep]);

  // Recompute visible questions each render — filter by applicability AND skip list
  const skipped = new Set(skipStepIds || []);
  const visibleQuestions = QUESTION_FLOW.filter(q => q.applies(answers) && !skipped.has(q.id));
  const totalSteps = visibleQuestions.length;
  const currentQuestion = visibleQuestions[currentStep];

  const set = useCallback((key, value) => {
    setAnswers(prev => {
      const newAnswers = { ...prev, [key]: value };
      if (currentQuestion && SINGLE_CHOICE_STEPS.has(currentQuestion.id) && isStepComplete(currentQuestion.id, newAnswers)) {
        setTimeout(() => {
          if (!buttonRef.current) return;
          // Find the nearest scrollable ancestor and scroll to the bottom
          let el = buttonRef.current.parentElement;
          while (el && el !== document.body) {
            const style = window.getComputedStyle(el);
            const overflow = style.overflow + style.overflowY;
            if (/auto|scroll/.test(overflow)) {
              el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
              return;
            }
            el = el.parentElement;
          }
          // Fallback: scroll within the window
          buttonRef.current.scrollIntoView({ behavior: 'smooth', block: 'end' });
        }, 150);
      }
      return newAnswers;
    });
  }, [currentQuestion]);
  const isLastStep = currentStep === totalSteps - 1;
  const canProceed = currentQuestion ? isStepComplete(currentQuestion.id, answers) : true;

  const handleNext = () => {
    if (isLastStep) {
      handleSubmit();
    } else {
      setCurrentStep(s => s + 1);
    }
  };

  const handleBack = () => {
    if (currentStep > 0) setCurrentStep(s => s - 1);
  };

  const handleSubmit = () => {
    // Resolve metric values
    const resolvedHeightCm = isImperial
      ? (answers.heightFt || answers.heightIn ? ftInToCm(answers.heightFt || 0, answers.heightIn || 0) : '')
      : (answers.heightCmDirect || '');
    const resolvedWeightKg = isImperial
      ? (answers.weightDisplay ? lbsToKg(Number(answers.weightDisplay)) : '')
      : (answers.weightDisplay || '');

    // Resolve goal string
    const goals = answers.goals || [];
    const effectiveGoals = goals.includes('other') && answers.goalOther?.trim()
      ? [...goals.filter(g => g !== 'other'), answers.goalOther.trim()]
      : goals.filter(g => g !== 'other');

    // Map desiredActivity from training days
    const trainingDaysToDesired = { '2': 'light', '3': 'moderate', '4': 'high', '5': 'high', '6': 'full' };
    const desiredActivity = trainingDaysToDesired[answers.trainingDays] || null;

    // Map session length to minutes
    const sessionLengthMap = { '20': 20, '30': 30, '45': 45, '60': 60, '75': 75, 'best': 50 };
    const sessionDurationMin = sessionLengthMap[answers.sessionLength] || 50;

    // Map current training to currentActivity field (for TDEE)
    const trainingToActivity = {
      never: 'monthly',
      '1_2_days': '2x_week',
      '3_4_days': '4x_week',
      '5_plus': 'daily',
    };
    const currentActivity = answers.currentActivity || trainingToActivity[answers.currentTraining] || null;

    // Merge allergies into foodsToAvoid
    const combinedAvoid = [answers.allergies, answers.foodsToAvoid]
      .filter(Boolean).join(', ');

    onSubmit({
      name: answers.name,
      planType: answers.planType,
      goal: effectiveGoals.join(', '),
      optimize: answers.optimize,
      desiredOutcomeFeeling: Array.isArray(answers.desiredOutcomeFeeling) ? answers.desiredOutcomeFeeling.join(', ') : (answers.desiredOutcomeFeeling || ''),
      mainBarrier: answers.mainBarrier,
      coachingStyle: answers.coachingStyle,
      age: answers.age,
      heightCm: resolvedHeightCm,
      weightKg: resolvedWeightKg,
      sex: answers.sex,
      currentActivity,
      currentTraining: answers.currentTraining,
      activityDetail: answers.activityDetail,
      desiredActivity,
      trainingDays: answers.trainingDays,
      sessionLength: answers.sessionLength,
      sessionDurationMin,
      trainingLocation: answers.trainingLocation,
      aggressiveness: answers.aggressiveness,
      equipment: answers.equipment || [],
      hasLimitations: answers.hasLimitations,
      limitationsDetail: answers.limitationsDetail,
      nutritionGoal: answers.nutritionGoal,
      mealsPerDay: answers.mealsPerDay,
      selectedFoods: answers.selectedFoods || [],
      dietStyles: answers.dietStyles || [],
      foodsToAvoid: combinedAvoid,
      allergies: answers.allergies,
      struggles: answers.struggles || [],
      additionalNotes: answers.additionalNotes,
    });
  };

  const StepComponent = currentQuestion ? STEP_COMPONENTS[currentQuestion.id] : null;
  const progressPct = totalSteps > 1 ? (currentStep / (totalSteps - 1)) * 100 : 100;

  return (
    <div ref={containerRef} className="flex flex-col min-h-0">
      {/* Progress bar */}
      <div className="mb-6">
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-semibold" style={{ color: '#91968e' }}>
            {currentStep + 1} of {totalSteps}
          </span>
          {currentStep > 0 && (
            <button onClick={handleBack}
              className="flex items-center gap-1 text-xs font-semibold px-3 py-1.5 rounded-xl border"
              style={{ background: '#ffffff', borderColor: '#e8e1d4', color: '#5d635d' }}>
              <ChevronLeft size={12} /> Back
            </button>
          )}
        </div>
        <div className="h-1.5 rounded-full overflow-hidden" style={{ background: '#e8e1d4' }}>
          <motion.div className="h-full rounded-full" style={{ background: ACCENT }}
            animate={{ width: `${progressPct}%` }} transition={{ duration: 0.35 }} />
        </div>
      </div>

      {/* Step content */}
      <AnimatePresence mode="wait">
        {StepComponent && (
          <motion.div
            key={currentQuestion.id}
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -20 }}
            transition={{ duration: 0.22 }}
          >
            <StepComponent answers={answers} set={set} />
          </motion.div>
        )}
      </AnimatePresence>

      {/* CTA */}
      <div className="mt-8" ref={buttonRef}>
        <motion.button
          whileTap={{ scale: 0.97 }}
          onClick={handleNext}
          disabled={!canProceed}
          className="w-full py-4 rounded-2xl text-sm font-bold flex items-center justify-center gap-2 transition-all"
          style={{
            background: canProceed ? ACCENT : '#e8e1d4',
            color: canProceed ? '#141613' : '#91968e',
          }}
        >
          {isLastStep ? (
            <><Sparkles size={15} /> Generate My Plan</>
          ) : (
            <>Continue <ArrowRight size={15} /></>
          )}
        </motion.button>
      </div>
    </div>
  );
}