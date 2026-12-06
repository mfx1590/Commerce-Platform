'use server';

/**
 * HQ segment templates (#870 wave 1 item 6, PR D3): create, edit, delete. `owner` on
 * `organization:hq`, refused before any API call. Bound with `.bind(null, …)` at the call site.
 *
 * Editing or deleting a template never changes a segment already created from it: the core copies
 * the rules at creation.
 */

import { revalidatePath } from 'next/cache';
import { addsStoreBoundRow } from '@/app/(store)/[storeId]/marketing/segments/_rules';
import type { AdminComponents, ApiResult } from '@/lib/api/admin-client';
import { toActionResult, type ActionResult } from '@/lib/forms/action-result';
import { readFailure, refuse, UUID } from '@/lib/marketing/action-helpers';
import { confirmationMatches, isStale, staleMessage } from '@/lib/marketing/edit';
import { rulesAreExplicit } from '@/lib/marketing/segment-edit';
import { refuseUnlessPermitted } from '@/lib/permissions/guard';
import {
  createSegmentTemplate,
  deleteSegmentTemplate,
  getSegmentTemplate,
  updateSegmentTemplate,
} from './_api';

type Template = AdminComponents['Segment'];
export type TemplateBody = Pick<AdminComponents['SegmentInput'], 'name' | 'description' | 'rules'>;

const TEMPLATE_FIELDS = ['name', 'description', 'rules'] as const;
const STORE_BOUND =
  'A template cannot take a new “Total spent” or “Customer group” row: what it means depends on the store. Nothing was saved.';

function bodyProblem(body: TemplateBody | null): ActionResult<never> | null {
  if (body === null || typeof body !== 'object') return refuse('There is nothing to save.');
  if (typeof body.name !== 'string' || body.name.trim() === '') {
    return refuse('A name is needed.', 'name');
  }
  return null;
}

/** The core answers 409 when the organization already has a template with this name. */
function saved(result: ApiResult<Template>, templateId?: string): ActionResult<Template> {
  if (!result.ok && result.status === 409) {
    return refuse('Another template already has this name.', 'name');
  }
  if (result.ok) revalidateTemplates(templateId);
  return toActionResult(result, TEMPLATE_FIELDS);
}

function revalidateTemplates(templateId?: string): void {
  revalidatePath('/marketing');
  revalidatePath('/marketing/templates');
  if (templateId !== undefined) revalidatePath(`/marketing/templates/${templateId}`);
}

/** Creates a template. The rules must be said: the core reads absent ones as "every customer". */
export async function createSegmentTemplateAction(
  body: TemplateBody | null,
): Promise<ActionResult<Template>> {
  const refused = await refuseUnlessPermitted('createSegmentTemplate', '');
  if (refused) return refused;
  const problem = bodyProblem(body);
  if (problem !== null || body === null) return problem ?? refuse('There is nothing to save.');
  if (!rulesAreExplicit(body.rules)) {
    return refuse('Those rules are not valid, so nothing was saved.', 'rules');
  }
  if (addsStoreBoundRow(body.rules, { v: 1, all: [] })) return refuse(STORE_BOUND);
  return saved(
    await createSegmentTemplate({
      name: body.name.trim(),
      description: body.description ?? null,
      rules: body.rules,
    }),
  );
}

/**
 * Saves name, description and rules. `updateSegmentTemplate` replaces the whole template, so it is
 * read again first: nothing is written when its `updated_at` is not the one the form was rendered
 * with, and what the caller leaves out is kept (a `description` of null clears it). A stored
 * "Total spent" or "Customer group" row may stay or go, never be added.
 */
export async function updateSegmentTemplateAction(
  templateId: string,
  renderedUpdatedAt: string,
  body: TemplateBody | null,
): Promise<ActionResult<Template>> {
  const refused = await refuseUnlessPermitted('updateSegmentTemplate', '');
  if (refused) return refused;
  if (!UUID.test(templateId)) return refuse('That template is not valid.');
  const problem = bodyProblem(body);
  if (problem !== null || body === null) return problem ?? refuse('There is nothing to save.');
  if (body.rules !== undefined && !rulesAreExplicit(body.rules)) {
    return refuse('Those rules are not valid, so nothing was saved.', 'rules');
  }
  const current = await getSegmentTemplate(templateId);
  if (!current.ok) return readFailure(current);
  if (isStale(renderedUpdatedAt, current.data.updated_at)) return refuse(staleMessage('template'));
  const stored = current.data.rules;
  if (!rulesAreExplicit(stored)) {
    return refuse('The template’s stored rules could not be read, so nothing was saved.');
  }
  const rules = body.rules ?? stored;
  if (addsStoreBoundRow(rules, stored)) return refuse(STORE_BOUND);
  return saved(
    await updateSegmentTemplate(templateId, {
      name: body.name.trim(),
      description:
        body.description === undefined ? (current.data.description ?? null) : body.description,
      rules,
    }),
    templateId,
  );
}

/**
 * Deletes a template after its name is typed. Segments created from it keep their rules; the
 * database sets their `template_id` to null (ON DELETE SET NULL), which also moves their
 * `updated_at`, so an open edit of one is refused as stale.
 */
export async function deleteSegmentTemplateAction(
  templateId: string,
  typedName: string,
): Promise<ActionResult<null>> {
  const refused = await refuseUnlessPermitted('deleteSegmentTemplate', '');
  if (refused) return refused;
  if (!UUID.test(templateId)) return refuse('That template is not valid.');
  if (typeof typedName !== 'string')
    return refuse('Type the template’s name to delete it.', 'confirm');
  const current = await getSegmentTemplate(templateId);
  if (!current.ok) return readFailure(current);
  if (!confirmationMatches(typedName, current.data.name)) {
    return refuse('Type the template’s name exactly to delete it.', 'confirm');
  }
  const result = await deleteSegmentTemplate(templateId);
  if (result.ok) revalidateTemplates();
  return toActionResult(result, []);
}
