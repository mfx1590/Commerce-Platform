/** The page sizes offered: 20 / 50 / 100 (the contract's cap), plus a size set by hand in the URL. */
export const PAGE_SIZES = [20, 50, 100] as const;

export function pageSizeOptions(current: number): number[] {
  return [...new Set<number>([...PAGE_SIZES, current])].sort((a, b) => a - b);
}
