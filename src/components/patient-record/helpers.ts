import type { AppointmentStatus, Invoice } from '@/types';

/** Tinted colour sets that read on both the light and the dark theme. */
export const TONE = {
  success: 'bg-success/10 text-success border-success/20',
  warning: 'bg-warning/10 text-warning border-warning/20',
  danger: 'bg-destructive/10 text-destructive border-destructive/20',
  info: 'bg-primary/10 text-primary border-primary/20',
  neutral: 'bg-muted text-muted-foreground border-border',
} as const;

export type Tone = keyof typeof TONE;

export const PAYMENT_METHOD_LABEL: Record<string, string> = {
  cash: 'Cash',
  card: 'Card',
  bank_transfer: 'Bank transfer',
};

/**
 * Classes for a quiet button that sits on a card. Use with `variant="ghost"`.
 * The theme's outline button is filled with the card's own colour in the dark theme, so on a card it
 * fades away and reads as plain text. This gives it a fill and an edge that show in both themes.
 */
export const ON_CARD_BUTTON =
  'border border-[hsl(var(--border-hover))] bg-muted text-foreground hover:border-muted-foreground/60 hover:bg-muted hover:text-foreground';

/** Classes for a text action on a card ("View all", "Edit"). Use with `variant="link"` so it reads as a link. */
export const CARD_TEXT_ACTION = 'h-auto px-0 py-1';

/**
 * After a form fails its checks, move to the first field that needs fixing.
 * On a long form the message can be off screen from the Save button; this brings it into view, ready to type in.
 */
export const focusFirstInvalid = (form: HTMLElement | null) => {
  // After the current event, so the fields have been marked. A timer, not an animation frame: frames stall in a background tab.
  setTimeout(() => {
    form?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, 0);
};

/** True for a visit that is still marked as going ahead: nobody has recorded how it ended. */
export const isUnmarked = (status: AppointmentStatus) => status === 'scheduled' || status === 'confirmed';

/** What an invoice is for, in a few words: its first item, and how many more there are. */
export const invoiceSummary = (invoice: Invoice) => {
  const names = (invoice.items || []).map((item) => item.description).filter(Boolean);
  if (names.length === 0) return 'No items';
  return names.length === 1 ? names[0] : `${names[0]} and ${names.length - 1} more`;
};
