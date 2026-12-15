import type { Patient } from '@/types';

// What staff type in these fields when there is nothing to note. Text that names an allergy, illness or medicine
// ("No penicillin", "No allergies; on warfarin") is never matched, so it always shows.
const NONE_WORDS = [
  'none', 'nil+', 'no', 'nope', 'nah', 'nothing', 'not any', 'not applicable', 'n[/.]?a', '[-–—]+', '0',
  'unknown', 'not known', 'no known', 'negative', 'normal', 'healthy', 'nka', 'nkda', 'nad',
  // Roman Urdu: "Nahi", "Koi nahi", "Kuch bhi nahin"
  'nahi?n?', 'nhi', 'nai', '(?:koi|kuch)(?: bhi)? nahi?n?',
];
const KINDS =
  '(?:drug |food |medicine |medication )?allerg(?:y|ies)|medicines?|medications?|meds|drugs|tablets|' +
  '(?:medical |health |systemic )?(?:conditions?|problems?|issues?|history|illness(?:es)?|diseases?)|co-?morbidit(?:y|ies)|complaints?';
const NOTHING = [
  new RegExp(`^(?:${NONE_WORDS.join('|')})$`),
  // None known, Nil significant, Nothing to note
  /^(?:none|nil|nothing) (?:known|reported|noted|significant|so far|currently|at present|to (?:note|report|declare))$/,
  // No allergies, No known drug allergies, No any medicine, No h/o any disease, No significant medical history
  new RegExp(
    `^(?:no|not any) (?:any |known |significant |current |regular |past |chronic |other |history of |h/o )*(?:${KINDS})(?: known| reported| noted| so far)?$`,
  ),
  // Not on any medicine, Not taking any medication, Not allergic
  /^not (?:on|taking) any (?:medicines?|medications?|meds|drugs|tablets)$/,
  /^not allergic(?: to anything)?$/,
];

/** Lower case, single spaces, without wrapping quotes or brackets and without the full stop at the end. */
const plain = (text: string) =>
  text
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/^[\s"'([]+|[\s"')\].,;:!]+$/g, '');

const noted = (value?: string | null) => {
  const text = value?.trim();
  if (!text) return null;
  const words = plain(text);
  return words && !NOTHING.some((pattern) => pattern.test(words)) ? text : null;
};

/**
 * What a patient's record says the dentist must know before treating them: allergies, medical conditions and
 * medicines. Entries such as "None", "N/A" or "No allergies" count as nothing noted.
 */
export function medicalAlerts(patient?: Pick<Patient, 'allergies' | 'medical_conditions' | 'current_medications'> | null) {
  const alerts = {
    allergies: noted(patient?.allergies),
    conditions: noted(patient?.medical_conditions),
    medications: noted(patient?.current_medications),
  };
  return { ...alerts, any: !!(alerts.allergies || alerts.conditions || alerts.medications) };
}
