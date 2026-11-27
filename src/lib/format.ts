/** Shared display helpers for money, dates and times. */

/** "Rs. 5,200" for whole rupees. An amount with paisa always shows both digits: "Rs. 1,500.50", never "Rs. 1,500.5". */
export const formatMoney = (amount: number | null | undefined) => {
  const value = Number(amount) || 0;
  const whole = Math.abs(value - Math.round(value)) < 0.005;
  return `Rs. ${value.toLocaleString('en-US', { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 })}`;
};

/** Today's date in the clinic's local time, as YYYY-MM-DD (what the database stores in date columns). */
export const todayIso = () => {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
};

/**
 * "20 Nov 2026" from a date column (YYYY-MM-DD) or a timestamp. A plain date is read as a local
 * day: `new Date('2026-11-20')` alone would be UTC midnight, which is the day before in the Americas.
 */
export const formatDay = (value: string | null | undefined, options?: { weekday?: boolean; year?: boolean }) => {
  if (!value) return '-';
  const plainDate = /^\d{4}-\d{2}-\d{2}$/.test(value);
  const d = plainDate ? new Date(`${value}T00:00:00`) : new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleDateString('en-GB', {
    weekday: options?.weekday ? 'short' : undefined,
    day: 'numeric',
    month: 'short',
    year: options?.year === false ? undefined : 'numeric',
  });
};

/** "5:30 PM" from a time column ("17:30:00"). */
export const formatTime = (time: string | null | undefined) => {
  const s = String(time || '').trim();
  if (!s) return '';
  const [hh, mm] = s.split(':').map(Number);
  if (!Number.isFinite(hh) || !Number.isFinite(mm)) return s;
  const d = new Date();
  d.setHours(hh, mm, 0, 0);
  return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
};

/** Whole years since a date of birth, or null when it is missing or not a date. */
export const ageInYears = (dateOfBirth: string | null | undefined) => {
  if (!dateOfBirth) return null;
  const birth = new Date(`${String(dateOfBirth).slice(0, 10)}T00:00:00`);
  if (Number.isNaN(birth.getTime())) return null;
  const today = new Date();
  let age = today.getFullYear() - birth.getFullYear();
  const beforeBirthday = today.getMonth() < birth.getMonth() || (today.getMonth() === birth.getMonth() && today.getDate() < birth.getDate());
  if (beforeBirthday) age -= 1;
  return age >= 0 && age < 150 ? age : null;
};

/** Reads what a person typed as an amount ("4,200", " 150.50 "). Returns null unless it is a plain number. */
export const parseAmount = (raw: string) => {
  const cleaned = String(raw || '').replace(/[,\s]/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  return Number(cleaned);
};

/** "45k", "1.4k", "2.5M" for chart axes, where full amounts would crowd each other. */
export const shortMoney = (n: number) => {
  const trim = (v: string) => v.replace(/\.0$/, '');
  const abs = Math.abs(n);
  if (abs >= 1_000_000) return `${trim((n / 1_000_000).toFixed(abs >= 10_000_000 ? 0 : 1))}M`;
  if (abs >= 10_000) return `${Math.round(n / 1_000)}k`;
  if (abs >= 1_000) return `${trim((n / 1_000).toFixed(1))}k`;
  return String(Math.round(n));
};
