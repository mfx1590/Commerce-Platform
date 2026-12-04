import { listStores, listUsers } from '@/lib/api/admin';
import type { AdminComponents } from '@/lib/api/admin-client';
import { isServiceAccount } from '@/lib/roles';

type StaffUser = AdminComponents['StaffUser'];

const PAGE = 100;
/** 500 of each. A name past that is missing, and its row says "Unknown staff" or the store's id. */
const MAX_PAGES = 5;

type Page<T> = { ok: true; data: { items: readonly T[]; total: number } } | { ok: false };

async function readAll<T>(read: (page: number) => Promise<Page<T>>): Promise<T[]> {
  const items: T[] = [];
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const result = await read(page);
    if (!result.ok) break;
    items.push(...result.data.items);
    if (result.data.items.length < PAGE || items.length >= result.data.total) break;
  }
  return items;
}

/**
 * The names the HQ audit view puts on ids. A failed lookup costs names, never the log itself: the rows still
 * render, with the store's id and "Unknown staff".
 */
export async function loadAuditLookups(): Promise<{
  staff: Map<string, StaffUser>;
  stores: Map<string, string>;
  isServiceAccount: (userId: string) => boolean;
}> {
  const [stores, users] = await Promise.all([
    readAll((page) => listStores({ page, limit: PAGE })),
    readAll((page) => listUsers({ page, limit: PAGE })),
  ]);
  return {
    stores: new Map(stores.map((store) => [store.id, `${store.name} (${store.code})`])),
    staff: new Map(users.map((user) => [user.id, user])),
    isServiceAccount,
  };
}
