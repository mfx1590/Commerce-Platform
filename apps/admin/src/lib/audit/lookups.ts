import { listStores, listUsers } from '@/lib/api/admin';
import type { AdminComponents } from '@/lib/api/admin-client';
import { isServiceAccount } from '@/lib/roles';

type StaffUser = AdminComponents['StaffUser'];

const PAGE = 100;
/** 500 of each. Past that a person is "Name not read" and a store is its id. */
const MAX_PAGES = 5;

type Page<T> = { ok: true; data: { items: readonly T[]; total: number } } | { ok: false };

async function readAll<T>(
  read: (page: number) => Promise<Page<T>>,
): Promise<{ items: T[]; complete: boolean }> {
  const items: T[] = [];
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const result = await read(page);
    if (!result.ok) return { items, complete: false };
    items.push(...result.data.items);
    if (result.data.items.length < PAGE) return { items, complete: true };
  }
  return { items, complete: false };
}

/**
 * The names the HQ audit view puts on ids. A failed lookup costs names, never the log itself: the rows still
 * render, with the store's id and "Name not read".
 */
export async function loadAuditLookups(): Promise<{
  staff: Map<string, StaffUser>;
  staffIncomplete: boolean;
  stores: Map<string, string>;
  isServiceAccount: (userId: string) => boolean;
}> {
  const [stores, users] = await Promise.all([
    readAll((page) => listStores({ page, limit: PAGE })),
    readAll((page) => listUsers({ page, limit: PAGE })),
  ]);
  return {
    stores: new Map(stores.items.map((store) => [store.id, `${store.name} (${store.code})`])),
    staff: new Map(users.items.map((user) => [user.id, user])),
    staffIncomplete: !users.complete,
    isServiceAccount,
  };
}
