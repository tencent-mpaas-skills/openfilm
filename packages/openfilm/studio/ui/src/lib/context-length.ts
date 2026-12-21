/**
 * Limits of one of the person's own models, as typed in Settings → Agents: whole numbers of tokens with their
 * thousands separated or not. Context: 32K to 10M (`apps/desktop src/pi-config.mjs` contextLength); max output: 1 to
 * 10M (outputLength, as a service's `max_output_tokens`).
 */
export function parseContextLength(text: string): { context?: number } | null {
  const typed = text.trim();
  if (!typed) return {};
  if (!/^\d+$|^\d{1,3}([,. '’]\d{3})+$/.test(typed)) return null;
  const context = Number(typed.replace(/\D/g, ''));
  return context >= 32_000 && context <= 10_000_000 ? { context } : null;
}

/** Max output tokens as typed: `{}` when empty (the app's fallback), `{ maxOutput }` when 1 to 10M, null otherwise. */
export function parseMaxOutputTokens(text: string): { maxOutput?: number } | null {
  const typed = text.trim();
  if (!typed) return {};
  if (!/^\d+$|^\d{1,3}([,. '’]\d{3})+$/.test(typed)) return null;
  const maxOutput = Number(typed.replace(/\D/g, ''));
  return maxOutput >= 1 && maxOutput <= 10_000_000 ? { maxOutput } : null;
}
