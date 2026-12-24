// Shared Tailwind classes (colours come from the tokens in index.css)
export const panelClass = 'bg-surface border border-line rounded-xl';
export const inputClass =
  'w-full min-w-0 px-3 py-2.5 rounded-lg bg-surface border border-line-strong text-sm text-ink placeholder:text-muted focus:border-primary-ink transition-colors pointer-coarse:min-h-11';
/** Several lines: at least two rows high, grows with the text (older browsers keep the two rows) */
export const textareaClass = `${inputClass} field-sizing-content min-h-16!`;
export const labelClass = 'block text-sm font-medium text-ink mb-1.5';
export const hintClass = 'text-sm text-muted';

const button = 'inline-flex items-center justify-center gap-1.5 rounded-lg font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed';
// On touch screens: main buttons are 44px (Apple's recommendation), small in-card buttons are 38px so they do not look heavy
const big = `${button} pointer-coarse:min-h-11`;
const small = `${button} pointer-coarse:min-h-[38px]`;
export const primaryButtonClass = `${big} px-4 py-2.5 text-sm bg-primary text-on-primary hover:bg-primary-hover`;
export const secondaryButtonClass = `${big} px-4 py-2.5 text-sm bg-surface border border-line-strong text-ink hover:bg-surface-2`;
export const dangerButtonClass = `${big} px-4 py-2.5 text-sm bg-danger text-white hover:brightness-110`;
export const smallPrimaryButtonClass = `${small} px-3 py-1.5 text-sm bg-primary text-on-primary hover:bg-primary-hover`;
export const smallSecondaryButtonClass = `${small} px-3 py-1.5 text-sm bg-surface border border-line-strong text-ink hover:bg-surface-2`;
export const iconButtonClass =
  'inline-flex items-center justify-center p-2 rounded-lg text-muted hover:text-ink hover:bg-surface-2 transition-colors disabled:opacity-50 pointer-coarse:min-w-10 pointer-coarse:min-h-10';
/** Small text-like toggle buttons (Comments, History...): the touch area grows to 44px without changing the layout */
export const tapAreaClass = 'pointer-coarse:py-3 pointer-coarse:-my-3';
export const linkClass = 'text-primary-ink font-medium underline underline-offset-2 decoration-primary-ink/40 hover:decoration-primary-ink';

export const errorBoxClass = 'mb-4 p-3 rounded-lg bg-danger-soft border border-danger/30 text-danger-ink text-sm';
export const noticeBoxClass = 'mb-4 p-3 rounded-lg bg-accent-soft border border-accent/40 text-accent-ink text-sm';
