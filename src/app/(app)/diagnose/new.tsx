import { useLocalSearchParams } from 'expo-router';
import { DiagnosisIntakeForm } from '@/components/diagnosis/DiagnosisIntakeForm';

function firstParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/**
 * Manual diagnosis intake. Optional `brand` and `modelNumber` query params
 * prefill the form (for example after a future sticker scan); the user can
 * still edit both before submitting.
 */
export default function NewDiagnosis() {
  const params = useLocalSearchParams<{ brand?: string; modelNumber?: string }>();

  return (
    <DiagnosisIntakeForm
      initialValues={{ brand: firstParam(params.brand), modelNumber: firstParam(params.modelNumber) }}
    />
  );
}
