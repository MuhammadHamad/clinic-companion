import type { Patient } from '@/types';

// What staff type in these fields when there is nothing to note.
const NOTHING = /^(none|nil|no|nope|n\/?a|-+|\.+|nothing|not known|unknown|nka|nkda|no known allerg(y|ies))\.?$/i;

const noted = (value?: string | null) => {
  const text = value?.trim();
  return text && !NOTHING.test(text) ? text : null;
};

/**
 * What a patient's record says the dentist must know before treating them: allergies, medical conditions and
 * medicines. Entries such as "None" or "N/A" count as nothing noted.
 */
export function medicalAlerts(patient?: Pick<Patient, 'allergies' | 'medical_conditions' | 'current_medications'> | null) {
  const alerts = {
    allergies: noted(patient?.allergies),
    conditions: noted(patient?.medical_conditions),
    medications: noted(patient?.current_medications),
  };
  return { ...alerts, any: !!(alerts.allergies || alerts.conditions || alerts.medications) };
}
