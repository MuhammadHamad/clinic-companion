/**
 * The app's word for the people a clinic treats. Decided 27 Nov 2026: "Patient", not "Customer".
 * The newer screens read the word from here; the older ones have it written in place.
 */
export const TERMS = {
  person: 'Patient',
  people: 'Patients',
  personLower: 'patient',
  peopleLower: 'patients',
} as const;
