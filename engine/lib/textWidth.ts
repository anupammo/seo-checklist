const CJK = /[\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff\uac00-\ud7af]/;

/**
 * Display width in Latin characters: CJK characters take about two. Used for title and description lengths.
 * Kept apart from the HTML parser so browser pages (the free tools) can use it without loading cheerio.
 */
export function displayLength(text: string): number {
  let n = 0;
  for (const ch of text) n += CJK.test(ch) ? 2 : 1;
  return n;
}
