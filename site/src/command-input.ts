export const LONGEST_COMMAND = 1_000;

const TYPOGRAPHY: Record<string, string> = {
  '\u2018': "'", '\u2019': "'", '\u201c': '"', '\u201d': '"', '\u2013': '--', '\u2014': '--', '\u2026': '...', '\u00a0': ' ',
};

/** Undoes what phone keyboards do to quotes and dashes. They ignore the page's request not to. */
export function undoTypography(text: string): string {
  return text.replace(/[\u2018\u2019\u201c\u201d\u2013\u2014\u2026\u00a0]/g, (character) => TYPOGRAPHY[character] ?? character);
}
