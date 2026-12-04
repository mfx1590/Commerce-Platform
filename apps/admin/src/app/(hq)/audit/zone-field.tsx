'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';

/**
 * The time zone times are shown in and days are counted in.
 *
 * Only the browser knows the reader's zone, so the first visit (no `tz` in the address) puts it there once;
 * after that the address decides, and a shared link shows everyone the same times. The server checks the
 * name against its own list.
 */
export function ZoneField({
  id,
  zone,
  className,
}: {
  id: string;
  zone: string | null;
  className: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const [local, setLocal] = useState<string | null>(null);

  useEffect(() => {
    const found = Intl.DateTimeFormat().resolvedOptions().timeZone;
    setLocal(found);
    if (search.has('tz')) return;
    const next = new URLSearchParams(search);
    next.set('tz', found);
    router.replace(`${pathname}?${next.toString()}`, { scroll: false });
  }, [router, pathname, search]);

  const options = [...new Set([zone, local, 'UTC'].filter((name) => name !== null))];
  return (
    <select id={id} key={zone ?? ''} name="tz" defaultValue={zone ?? 'UTC'} className={className}>
      {options.map((name) => (
        <option key={name} value={name}>
          {name === local && name !== 'UTC' ? `${name} (yours)` : name}
        </option>
      ))}
    </select>
  );
}
