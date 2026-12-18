/**
 * Avatar initial: the customer's NAME first, email only as a fallback.
 * (Header/drawer used to take the email's first letter, so "Dave spill"
 * with an itscyrus… address showed "I" in the header but "D" on the
 * account page.) Leading spaces/punctuation are skipped so the orb
 * never shows a blank or a symbol.
 */
export function profileInitial(
  name?: string | null,
  email?: string | null,
): string {
  for (const value of [name, email]) {
    const match = value?.match(/[\p{L}\p{N}]/u);
    if (match) return match[0].toUpperCase();
  }
  return "?";
}
