'use client';

import type { ColumnDef } from '@tanstack/react-table';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { DataTable } from '@/components/table/data-table';
import type { AdminComponents, AdminError } from '@/lib/api/admin-client';
import { rulesAreExplicit } from '@/lib/marketing/segment-edit';
import type { TableQuery } from '@/lib/table/query-state';

type Template = AdminComponents['Segment'];

function rulesInShort(rules: unknown): string {
  if (!rulesAreExplicit(rules)) return 'not readable';
  const rows = rules.all.reduce((sum, group) => sum + group.any.length, 0);
  if (rows === 0) return 'every customer';
  return `${rows} ${rows === 1 ? 'rule' : 'rules'} in ${rules.all.length} ${rules.all.length === 1 ? 'group' : 'groups'}`;
}

const columns: ColumnDef<Template, unknown>[] = [
  {
    id: 'name',
    header: 'Name',
    accessorKey: 'name',
    cell: ({ row }) => (
      <Link
        href={`/marketing/templates/${row.original.id}`}
        className="text-accent hover:underline"
      >
        {row.original.name}
      </Link>
    ),
  },
  {
    id: 'description',
    header: 'Description',
    accessorKey: 'description',
    cell: ({ row }) => (
      <span className="text-muted text-xs">{row.original.description ?? '—'}</span>
    ),
  },
  {
    id: 'rules',
    header: 'Rules',
    cell: ({ row }) => <span className="text-xs">{rulesInShort(row.original.rules)}</span>,
  },
  {
    id: 'updated_at',
    header: 'Last changed',
    accessorKey: 'updated_at',
    cell: ({ row }) => (
      <span className="font-mono text-xs">{row.original.updated_at.slice(0, 10)}</span>
    ),
  },
];

/** `listSegmentTemplates` takes page and limit only: no sort, no filters. */
export function TemplatesTable({
  rows,
  total,
  query,
  emptyAction,
  error,
}: {
  rows: readonly Template[];
  total: number;
  query: TableQuery;
  emptyAction?: ReactNode;
  error?: { status: number; error: AdminError } | undefined;
}) {
  return (
    <DataTable<Template>
      columns={columns}
      rows={rows}
      total={total}
      query={query}
      defaults={{ sort: null, order: 'desc' }}
      getRowId={(row) => row.id}
      caption="Segment templates"
      emptyAction={emptyAction}
      error={error}
    />
  );
}
