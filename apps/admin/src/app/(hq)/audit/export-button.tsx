'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';

const FILE_NAME = /filename="(audit-[a-z]+-[0-9T-]+\.csv)"/;

/**
 * Downloads the export and says what happened. Fetched rather than linked to: a refusal (too many entries, no
 * longer allowed) is a sentence beside the button instead of a page of JSON.
 */
export function ExportButton({ href }: { href: string }) {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ failed: boolean; text: string } | null>(null);

  async function run() {
    setPending(true);
    setMessage(null);
    try {
      const response = await fetch(href, { cache: 'no-store' });
      if (!response.ok || !(response.headers.get('content-type') ?? '').startsWith('text/csv')) {
        const error = (await response.json().catch(() => null)) as { message?: unknown } | null;
        setMessage({
          failed: true,
          text:
            !response.ok && typeof error?.message === 'string'
              ? error.message
              : 'The export was refused and nothing was downloaded. Reload the page and try again.',
        });
        return;
      }
      const name = FILE_NAME.exec(response.headers.get('content-disposition') ?? '')?.[1];
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = name ?? 'audit.csv';
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      setMessage({ failed: false, text: `Downloaded ${name ?? 'audit.csv'}.` });
    } catch {
      setMessage({ failed: true, text: 'The export did not come back. Nothing was downloaded.' });
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <Button size="sm" variant="secondary" disabled={pending} onClick={() => void run()}>
        {pending ? 'Exporting…' : 'Export CSV'}
      </Button>
      {message !== null && (
        <p role={message.failed ? 'alert' : 'status'} className="text-xs">
          {message.text}
        </p>
      )}
    </div>
  );
}
