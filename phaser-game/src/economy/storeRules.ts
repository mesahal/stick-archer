/**
 * Halal rule 1 (ECONOMY.md §11.6): every paid item states exactly what the buyer gets, and
 * nothing in the shop is a mystery or a random reward. Returns the text so it can wrap a value.
 */
export function assertKnownContents(contents: string): string {
  if (!contents.trim()) throw new Error('A store tile must state its contents');
  if (/[?]|random|mystery|chance|lucky/i.test(contents)) throw new Error(`A store tile cannot sell unknown contents: "${contents}"`);
  return contents;
}
