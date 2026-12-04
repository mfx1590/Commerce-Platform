/**
 * The longest search term accepted (#946): longer than any email, name or order number; a pasted
 * document is not a search. A plain module, because a `'use server'` file may export only async
 * functions: exporting this constant from `search-lists.ts` broke the production build (#970).
 */
export const MAX_SEARCH_TERM = 200;
