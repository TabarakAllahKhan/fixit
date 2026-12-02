import { useMemo } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { DiagnosisIntakeForm } from '@/components/diagnosis/DiagnosisIntakeForm';
import { SavedApplianceIntake } from '@/components/diagnosis/SavedApplianceIntake';
import { parseIntakeParams } from '@/lib/sticker-scan';

/**
 * Diagnosis intake for both manual entry and sticker scans. Optional params
 * (`brand`, `modelNumber`, and after a scan `source=sticker` with suggestions
 * and a scan note) prefill the form; they are re-validated here because any
 * link can supply them, and every value stays editable.
 *
 * With a valid `applianceId` the screen switches to saved-appliance mode: the
 * appliance's brand and model are read-only and no sticker scan is offered.
 */
export default function NewDiagnosis() {
  const params = useLocalSearchParams();
  // Only the first render seeds the form; later param changes must not
  // overwrite what the user has typed.
  const initialValues = useMemo(() => parseIntakeParams(params), []); // eslint-disable-line react-hooks/exhaustive-deps

  if (initialValues.applianceId) {
    return <SavedApplianceIntake applianceId={initialValues.applianceId} initialSymptom={initialValues.symptom} />;
  }
  return <DiagnosisIntakeForm initialValues={initialValues} />;
}
