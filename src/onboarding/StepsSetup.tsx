import { Download } from 'lucide-react';
import { ApiKeyForm, NutritionForm, SupplementsEditor, TrainingForm } from '../components/ProfileForms';
import { FitbitImporter, MachineImporter, ScaleImporter } from '../components/Importers';
import { Button } from '../components/ui';
import { useApp } from '../state/AppContext';
import { isIOS, isMiBrowser } from '../lib/platform';

export function StepTraining() {
  return <TrainingForm />;
}
export function StepNutrition() {
  return <NutritionForm />;
}
export function StepSupplements() {
  return <SupplementsEditor />;
}
export function StepApiKey() {
  return (
    <div className="space-y-2">
      <ApiKeyForm />
      <p className="text-xs text-muted">You can skip this; every screen also has manual entry.</p>
    </div>
  );
}
export function StepGym() {
  return (
    <div className="space-y-2">
      <MachineImporter bare />
      <p className="text-xs text-muted">Optional. You can add machines later in the Machines tab.</p>
    </div>
  );
}
export function InstallBlock() {
  const { canInstall, installed, install } = useApp();
  if (installed) return <p className="text-sm text-accent">App installed.</p>;
  if (isMiBrowser()) return <p className="text-sm text-warn">Open this in Chrome to install.</p>;
  if (isIOS()) return <p className="text-sm text-muted">On iPhone: tap Share, then Add to Home Screen.</p>;
  if (canInstall)
    return (
      <Button variant="primary" icon={<Download size={18} aria-hidden="true" />} onClick={() => void install()}>
        Install app
      </Button>
    );
  return <p className="text-sm text-muted">To install: open the Chrome menu (⋮) and tap Install app / Add to Home screen.</p>;
}
export function StepImports() {
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">Optional: import past Fitbit activities and smart scale readings.</p>
      <div className="rounded-tile border border-line p-[10px]">
        <h3 className="mb-2 text-sm font-semibold">Fitbit</h3>
        <FitbitImporter bare />
      </div>
      <div className="rounded-tile border border-line p-[10px]">
        <h3 className="mb-2 text-sm font-semibold">Smart scale</h3>
        <ScaleImporter bare />
      </div>
      <div className="rounded-tile border border-line p-[10px]">
        <h3 className="mb-2 text-sm font-semibold">Install</h3>
        <InstallBlock />
      </div>
    </div>
  );
}
