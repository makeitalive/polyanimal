/** Parse a peso amount typed by a person ("1,250.50") into integer centavos, or null if invalid. */
export function parsePesos(text: string): number | null {
  const t = text.replace(/[,\s₱]/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  return Math.round(parseFloat(t) * 100);
}
