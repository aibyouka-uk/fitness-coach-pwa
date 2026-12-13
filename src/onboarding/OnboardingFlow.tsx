import { useEffect, useRef } from 'react';
import { Button } from '../components/ui';
import { useApp } from '../state/AppContext';
import { StepBasics, StepGoal, StepLifestyle } from './StepsBasics';
import { StepApiKey, StepGym, StepImports, StepNutrition, StepSupplements, StepTraining } from './StepsSetup';
import { useBackHandler } from '../hooks/useBackHandler';

const STEPS = [
  { title: 'About you', C: StepBasics },
  { title: 'Lifestyle', C: StepLifestyle },
  { title: 'Your goal', C: StepGoal },
  { title: 'Training', C: StepTraining },
  { title: 'Nutrition', C: StepNutrition },
  { title: 'Supplements', C: StepSupplements },
  { title: 'Gemini API key', C: StepApiKey },
  { title: 'Your gym', C: StepGym },
  { title: 'Imports and install', C: StepImports },
];

function stepError(i: number, p: ReturnType<typeof useApp>['profile']): string {
  if (i === 0) {
    if (!p.name.trim()) return 'Enter your name';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(p.dob)) return 'Enter your date of birth';
    if (!(p.heightCm >= 120 && p.heightCm <= 230)) return 'Enter your height';
    if (!(p.startWeightKg >= 30 && p.startWeightKg <= 300)) return 'Enter your current weight';
  }
  if (i === 2) {
    if (!(p.targetWeightKg >= 30)) return 'Enter a target weight';
    if (!p.targetDate || p.targetDate <= p.startDate) return 'Target date must be after the start date';
  }
  return '';
}

export function OnboardingFlow() {
  const { profile, updateProfile } = useApp();
  const step = Math.min(Math.max(0, profile.onboardingStep || 0), STEPS.length - 1);
  const { title, C } = STEPS[step];
  const err = stepError(step, profile);
  const top = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    window.scrollTo(0, 0);
    top.current?.focus();
  }, [step]);
  useBackHandler(step > 0, () => {
    void updateProfile({ onboardingStep: step - 1 });
    return true;
  });
  const next = () => {
    if (err) return;
    if (step === STEPS.length - 1) void updateProfile({ onboardingComplete: true, onboardingStep: STEPS.length - 1 });
    else void updateProfile({ onboardingStep: step + 1 });
  };
  return (
    <div className="safe-top safe-x mx-auto min-h-screen max-w-app bg-bg px-[14px]" style={{ paddingBottom: 'calc(96px + env(safe-area-inset-bottom))' }}>
      <div className="flex items-center justify-between pt-4">
        <p className="text-sm text-muted">{'Step ' + (step + 1) + ' of ' + STEPS.length}</p>
        <div className="flex gap-1" aria-hidden="true">
          {STEPS.map((s, i) => (
            <span key={s.title} className={'h-2 w-2 rounded-full ' + (i <= step ? 'bg-accent' : 'bg-line')} />
          ))}
        </div>
      </div>
      <h1 ref={top} tabIndex={-1} className="mb-3 mt-2 text-xl font-semibold outline-none">
        {title}
      </h1>
      <C />
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-card">
        <div className="safe-bottom mx-auto max-w-app px-[14px] pt-2">
          {err && <p className="pb-1 text-sm text-bad" role="alert">{err}</p>}
          <div className="grid grid-cols-2 gap-[10px] pb-2">
            <Button disabled={step === 0} onClick={() => void updateProfile({ onboardingStep: step - 1 })}>
              Back
            </Button>
            <Button variant="primary" disabled={!!err} onClick={next}>
              {step === STEPS.length - 1 ? 'Finish' : step >= 6 ? 'Next (or skip)' : 'Next'}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default OnboardingFlow;
