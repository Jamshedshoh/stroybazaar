/** A confidential message as the log keeps it: every run of 4 or more digits (a code) becomes ••••. */
export function maskCodes(text: string): string {
  return text.replace(/\d{4,}/g, "••••");
}
