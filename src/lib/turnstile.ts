// Cloudflare Turnstile bot check is off unless a site key is configured.
export const turnstileSiteKey = String(import.meta.env.VITE_TURNSTILE_SITE_KEY || '').trim();
