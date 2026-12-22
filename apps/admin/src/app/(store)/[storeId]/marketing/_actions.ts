'use server';

/**
 * Server actions for the Marketing section.
 *
 * `src/app/actions/` is window 4's folder, so these live inside the section instead. Same contract as theirs:
 * an action never throws at the form — a refusal is data (`ActionResult`), so a 403 renders the same panel
 * whether it came from loading a screen or from pressing a button.
 *
 * Every action refuses first, before any API call, unless the principal holds the operation's
 * `x-permission` on the store (`refuseUnlessPermitted`, `MARKETING_PERMISSIONS` pinned to the yaml; #925).
 *
 * Every action is bound with `.bind(null, …)` at the call site rather than wrapped in an arrow function: an
 * arrow wrapper does not cross the server/client boundary (Memory-main global gotchas).
 */

import { revalidatePath } from 'next/cache';
import { toActionResult, type ActionResult } from '@/lib/forms/action-result';
import { readFailure, refuse, UUID } from '@/lib/marketing/action-helpers';
import {
  budgetCurrencyProblem,
  campaignBulkSkip,
  confirmationMatches,
  isStale,
  staleMessage,
  type CampaignBulkKind,
} from '@/lib/marketing/edit';
import {
  describeRefresh,
  rulesAreExplicit,
  selectedCount,
  SEGMENT_STALE_MESSAGE,
  segmentInUseMessage,
  segmentNameMatches,
  type RefreshResult,
} from '@/lib/marketing/segment-edit';
import { outcomeOf, type BulkReport, type BulkSelection } from '@/lib/table/bulk';
import { runStoreBulkAction } from '@/lib/table/bulk-server';
import { CAMPAIGN_FILTER_KEYS, CAMPAIGN_FILTER_RULES } from './campaigns/campaigns-table.config';
import { SEGMENT_FILTER_RULES } from './segments/segments-table.config';
import type { AdminComponents } from '@/lib/api/admin-client';
import { getStore, listCustomerGroups } from '@/lib/api/admin';
import { getSegmentTemplate } from '@/app/(hq)/marketing/_api';
import { refuseUnlessPermitted } from '@/lib/permissions/guard';
import {
  createCampaign,
  createFeed,
  createSegment,
  deleteCampaign,
  deleteFeed,
  deleteSegment,
  endCampaign,
  getCampaign,
  getFeed,
  getSegment,
  launchCampaign,
  listCampaigns,
  listSegments,
  materializeSegment,
  previewSegment,
  publishFeed,
  updateCampaign,
  updateFeed,
  updateSegment,
} from './_api';
import {
  hasGroupRow,
  MATCHES_EVERYBODY,
  rowsMatchingEverybody,
  summariseTemplate,
} from './segments/_template';

type Campaign = AdminComponents['Campaign'];
type Segment = AdminComponents['Segment'];
type ProductFeed = AdminComponents['ProductFeed'];

function revalidateCampaigns(storeId: string): void {
  revalidatePath(`/${storeId}/marketing/campaigns`);
  revalidatePath(`/${storeId}/marketing`);
}

function revalidateSegments(storeId: string): void {
  revalidatePath(`/${storeId}/marketing/segments`);
}

function revalidateFeeds(storeId: string): void {
  revalidatePath(`/${storeId}/marketing/feeds`);
}

// ---------------------------------------------------------------------------- campaigns

/** draft/scheduled/paused → active. `store_admin`; a 409 means someone else moved it first. */
export async function launchCampaignAction(
  storeId: string,
  campaignId: string,
): Promise<ActionResult<Campaign>> {
  const refused = await refuseUnlessPermitted('launchCampaign', storeId);
  if (refused) return refused;
  const result = await launchCampaign(storeId, campaignId);
  if (result.ok) revalidateCampaigns(storeId);
  return toActionResult(result, []);
}

/** active/paused → ended. Final: the attribution report reads an ended campaign as history. */
export async function endCampaignAction(
  storeId: string,
  campaignId: string,
): Promise<ActionResult<Campaign>> {
  const refused = await refuseUnlessPermitted('endCampaign', storeId);
  if (refused) return refused;
  const result = await endCampaign(storeId, campaignId);
  if (result.ok) revalidateCampaigns(storeId);
  return toActionResult(result, []);
}

const CAMPAIGN_FIELDS = [
  'name',
  'type',
  'starts_at',
  'ends_at',
  'budget',
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'landing_path',
  'external_ref',
] as const;

export async function createCampaignAction(
  storeId: string,
  body: AdminComponents['CampaignInput'],
): Promise<ActionResult<Campaign>> {
  const refused = await refuseUnlessPermitted('createCampaign', storeId);
  if (refused) return refused;
  const result = await createCampaign(storeId, body);
  if (result.ok) revalidateCampaigns(storeId);
  return toActionResult(result, CAMPAIGN_FIELDS);
}

// ---------------------------------------------------------------------------- segments

const SEGMENT_FIELDS = ['name', 'description', 'rules', 'template_id'] as const;

export async function createSegmentAction(
  storeId: string,
  body: AdminComponents['SegmentInput'],
): Promise<ActionResult<Segment>> {
  const refused = await refuseUnlessPermitted('createSegment', storeId);
  if (refused) return refused;
  if (body === null || typeof body !== 'object') return refuse('There is nothing to create.');
  if (typeof body.name !== 'string' || body.name.trim() === '') {
    return refuse('A name is needed.', 'name');
  }
  // From a template only through `createSegmentFromTemplateAction`, which checks what it means here.
  if (body.template_id !== undefined && body.template_id !== null) {
    return refuse('A segment is created from a template on its own page. Nothing was created.');
  }
  if (!rulesAreExplicit(body.rules)) {
    return refuse('Those rules are not valid, so nothing was created.', 'rules');
  }
  if (hasGroupRow(body.rules)) {
    const groups = await listCustomerGroups(storeId);
    if (!groups.ok) return readFailure(groups);
    if (rowsMatchingEverybody(body.rules, groups.data.items).length > 0) {
      return refuse(`${MATCHES_EVERYBODY} Nothing was created.`);
    }
  }
  const result = await createSegment(storeId, {
    name: body.name.trim(),
    description: body.description ?? null,
    rules: body.rules,
  });
  if (result.ok) revalidateSegments(storeId);
  return toActionResult(result, SEGMENT_FIELDS);
}

/**
 * Creates a segment from an HQ template (#870 item 6, D3): the core copies the template's rules, so
 * only `template_id` is sent. What they mean HERE is worked out again on the server: nothing is
 * created when the template changed since the page showed it, when a group row would match
 * everybody in this store, or when the person did not confirm exactly the amounts this store's
 * currency gives it. The core reads the template once more, so a change after this check is not
 * caught (#975).
 */
export async function createSegmentFromTemplateAction(
  storeId: string,
  templateId: string,
  renderedUpdatedAt: string,
  input: { name: string; description: string | null } | null,
  confirmed: string | null,
): Promise<ActionResult<Segment>> {
  const refused = await refuseUnlessPermitted('createSegment', storeId);
  if (refused) return refused;
  if (!UUID.test(templateId)) return refuse('That template is not valid.');
  if (input === null || typeof input !== 'object') return refuse('There is nothing to create.');
  if (typeof input.name !== 'string' || input.name.trim() === '') {
    return refuse('A name is needed.', 'name');
  }
  const template = await getSegmentTemplate(templateId);
  if (!template.ok) return readFailure(template);
  if (isStale(renderedUpdatedAt, template.data.updated_at)) {
    return refuse(
      'This template was changed since you opened it, so nothing was created. Reload to see what it means now.',
    );
  }
  const [store, groups] = await Promise.all([
    getStore(storeId),
    hasGroupRow(template.data.rules) ? listCustomerGroups(storeId) : null,
  ]);
  const summary = summariseTemplate(
    template.data.rules,
    store.ok ? store.data.default_currency : null,
    groups === null || !groups.ok ? null : groups.data.items,
  );
  if (summary.blocked.length > 0)
    return refuse(`${summary.blocked.join(' ')} Nothing was created.`);
  if (summary.confirmation !== null && confirmed !== summary.confirmation) {
    return refuse(
      `Confirm what the template means in this store first: ${summary.confirmation}. Nothing was created.`,
      'confirm',
    );
  }
  const result = await createSegment(storeId, {
    name: input.name.trim(),
    description: input.description ?? null,
    template_id: templateId,
  });
  if (result.ok) revalidateSegments(storeId);
  return toActionResult(result, SEGMENT_FIELDS);
}

/**
 * Saves the segment's name, description and rules (#870 item 6, D2). `updateSegment` takes the
 * whole input, so the segment is read again first and nothing is written when its `updated_at`
 * is not the one the form was rendered with; its `template_id` is kept as it is.
 *
 * What the caller leaves out is KEPT (#976 review): the core replaces the whole segment, and reads
 * absent, null or `{}` rules as "every customer", so a name-only save would put the whole store in
 * the segment at its next refresh. A `description` of null clears it.
 */
export async function updateSegmentAction(
  storeId: string,
  segmentId: string,
  renderedUpdatedAt: string,
  body: Pick<AdminComponents['SegmentInput'], 'name' | 'description' | 'rules'> | null,
): Promise<ActionResult<Segment>> {
  const refused = await refuseUnlessPermitted('updateSegment', storeId);
  if (refused) return refused;
  if (!UUID.test(segmentId)) return refuse('That segment is not valid.');
  if (body === null || typeof body !== 'object') return refuse('There is nothing to save.');
  if (typeof body.name !== 'string' || body.name.trim() === '') {
    return refuse('A name is needed.', 'name');
  }
  if (body.rules !== undefined && !rulesAreExplicit(body.rules)) {
    return refuse('Those rules are not valid, so nothing was saved.', 'rules');
  }
  const current = await getSegment(storeId, segmentId);
  if (!current.ok) return readFailure(current);
  if (isStale(renderedUpdatedAt, current.data.updated_at)) return refuse(SEGMENT_STALE_MESSAGE);
  const rules = body.rules ?? current.data.rules;
  if (!rulesAreExplicit(rules)) {
    return refuse('The segment’s stored rules could not be read, so nothing was saved.');
  }
  // #1008 review: an edit may not ADD a group row that matches everybody here (create refuses it
  // too). One already stored — its group deleted later — does not block a rename.
  if (body.rules !== undefined && hasGroupRow(rules)) {
    const groups = await listCustomerGroups(storeId);
    if (!groups.ok) return readFailure(groups);
    const key = (p: unknown) => JSON.stringify(p);
    const stored = new Set(
      rowsMatchingEverybody(
        rulesAreExplicit(current.data.rules) ? current.data.rules : { v: 1, all: [] },
        groups.data.items,
      ).map(key),
    );
    if (rowsMatchingEverybody(rules, groups.data.items).some((row) => !stored.has(key(row)))) {
      return refuse(`${MATCHES_EVERYBODY} Nothing was saved.`);
    }
  }
  const result = await updateSegment(storeId, segmentId, {
    name: body.name.trim(),
    description:
      body.description === undefined ? (current.data.description ?? null) : body.description,
    rules,
    template_id: current.data.template_id ?? null,
  });
  if (result.ok) {
    revalidateSegments(storeId);
    revalidatePath(`/${storeId}/marketing/segments/${segmentId}`);
  }
  return toActionResult(result, SEGMENT_FIELDS);
}

/**
 * The live count behind the rule builder. Writes nothing — `rules` in the body overrides the saved ones, so a
 * marketer can see who a rule set matches before there is anything to save.
 */
export async function previewSegmentAction(
  storeId: string,
  segmentId: string,
  rules: AdminComponents['SegmentRules'],
): Promise<ActionResult<{ count: number }>> {
  const refused = await refuseUnlessPermitted('previewSegment', storeId);
  if (refused) return refused;
  return toActionResult(await previewSegment(storeId, segmentId, rules), ['rules']);
}

/**
 * Refreshes the members (`segment_member`) and reports the count BEFORE and AFTER (#870 item 6,
 * D2). The core runs it at once and answers 202 with the refreshed segment, so "after" is the
 * answer's `materialised_count`; "before" is read just ahead. Who joined or left is not known
 * (no members operation).
 */
export async function materializeSegmentAction(
  storeId: string,
  segmentId: string,
): Promise<ActionResult<RefreshResult>> {
  const refused = await refuseUnlessPermitted('materializeSegment', storeId);
  if (refused) return refused;
  if (!UUID.test(segmentId)) return refuse('That segment is not valid.');
  const before = await getSegment(storeId, segmentId);
  if (!before.ok) return readFailure(before);
  const result = await materializeSegment(storeId, segmentId);
  if (!result.ok) return toActionResult(result, []);
  revalidateSegments(storeId);
  revalidatePath(`/${storeId}/marketing/segments/${segmentId}`);
  return {
    status: 'success',
    data: {
      before: before.data.materialised_count,
      after: result.data.materialised_count,
      at: result.data.last_materialised_at,
    },
  };
}

/** Campaign names that have not ended and use the segment (for a 409 on delete); 5 pages at most. */
async function campaignsUsing(
  storeId: string,
  segmentId: string,
): Promise<{ names: string[]; complete: boolean }> {
  const names: string[] = [];
  for (let page = 1; page <= 5; page += 1) {
    const read = await listCampaigns(storeId, { page, limit: 100 });
    if (!read.ok) return { names, complete: false };
    for (const campaign of read.data.items) {
      if (campaign.segment_id === segmentId && campaign.status !== 'ended')
        names.push(campaign.name);
    }
    if (page * 100 >= read.data.total) return { names, complete: true };
  }
  return { names, complete: false };
}

/**
 * Deletes a segment and its members after its name is typed. 409 (a campaign that has not ended
 * uses it): nothing is deleted and the campaigns are named.
 */
export async function deleteSegmentAction(
  storeId: string,
  segmentId: string,
  typedName: string,
): Promise<ActionResult<null>> {
  const refused = await refuseUnlessPermitted('deleteSegment', storeId);
  if (refused) return refused;
  if (!UUID.test(segmentId)) return refuse('That segment is not valid.');
  const current = await getSegment(storeId, segmentId);
  if (!current.ok) return readFailure(current);
  if (!segmentNameMatches(typedName, current.data.name)) {
    return refuse('Type the segment’s name exactly to delete it.', 'confirm');
  }
  const result = await deleteSegment(storeId, segmentId);
  if (!result.ok && result.status === 409) {
    const using = await campaignsUsing(storeId, segmentId);
    return refuse(segmentInUseMessage(using.names, using.complete));
  }
  if (result.ok) revalidateSegments(storeId);
  return toActionResult(result, []);
}

/**
 * Refresh or delete the ticked segments (or every one on the list; the API has no segment
 * filters). Per row: the permission again, then one call; a refresh reports before → after, a
 * segment a live campaign uses is "skipped" with the campaigns named, never a failure. A delete
 * needs the number of segments typed, checked here too: the button alone is not a confirmation.
 */
export async function bulkSegmentsAction(
  storeId: string,
  selection: BulkSelection,
  kind: 'refresh' | 'delete',
  typedCount?: string,
): Promise<ActionResult<BulkReport>> {
  if (kind !== 'refresh' && kind !== 'delete') return refuse('Unknown action.');
  if (kind === 'delete') {
    const refused = await refuseUnlessPermitted('deleteSegment', storeId);
    if (refused) return refused;
    if (typedCount !== String(selectedCount(selection))) {
      return refuse('Type the number of segments to delete them. Nothing was deleted.');
    }
  }
  return runStoreBulkAction<Segment>({
    operation: kind === 'refresh' ? 'materializeSegment' : 'deleteSegment',
    storeId,
    selection,
    filterKeys: [],
    filterRules: SEGMENT_FILTER_RULES,
    idOf: (segment) => segment.id,
    labelOf: (segment) => segment.name,
    listPage: () => (page, limit) => listSegments(storeId, { page, limit }),
    perRow: async (segmentId, row) => {
      if (!UUID.test(segmentId)) return { outcome: 'failed', message: 'Not a segment id.' };
      let segment = row;
      if (segment === null) {
        const read = await getSegment(storeId, segmentId);
        if (!read.ok) return outcomeOf(read, '');
        segment = read.data;
      }
      if (kind === 'refresh') {
        const before = segment.materialised_count;
        const result = await materializeSegment(storeId, segmentId);
        if (!result.ok) return { ...outcomeOf(result, ''), label: segment.name };
        const after = result.data.materialised_count;
        return {
          outcome: 'done',
          message: `Refreshed: ${describeRefresh({ before, after, at: null })}.`,
          label: segment.name,
        };
      }
      const result = await deleteSegment(storeId, segmentId);
      if (!result.ok && result.status === 409) {
        const using = await campaignsUsing(storeId, segmentId);
        return {
          outcome: 'skipped',
          message: segmentInUseMessage(using.names, using.complete),
          label: segment.name,
        };
      }
      return { ...outcomeOf(result, 'Deleted, with its members.'), label: segment.name };
    },
    revalidate: [`/${storeId}/marketing/segments`],
  });
}

// ---------------------------------------------------------------------------- feeds

const FEED_FIELDS = [
  'name',
  'channel',
  'locale',
  'currency',
  'filters',
  'mapping',
  'status',
] as const;

export async function createFeedAction(
  storeId: string,
  body: AdminComponents['ProductFeedInput'],
): Promise<ActionResult<ProductFeed>> {
  const refused = await refuseUnlessPermitted('createFeed', storeId);
  if (refused) return refused;
  const result = await createFeed(storeId, body);
  if (result.ok) revalidateFeeds(storeId);
  return toActionResult(result, FEED_FIELDS);
}

/** Generates the file and stores it. A 409 means the channel has no writer yet (tiktok, pinterest). */
export async function publishFeedAction(
  storeId: string,
  feedId: string,
): Promise<ActionResult<ProductFeed>> {
  const refused = await refuseUnlessPermitted('publishFeed', storeId);
  if (refused) return refused;
  const result = await publishFeed(storeId, feedId);
  if (result.ok) {
    revalidateFeeds(storeId);
    revalidatePath(`/${storeId}/marketing/feeds/${feedId}`);
  }
  return toActionResult(result, []);
}

// ------------------------------------------------------------- edit / delete / bulk (#870 item 6, D1)

/**
 * Saves the WHOLE campaign (`updateCampaign` replaces every column). The form sends what it was
 * rendered with (`renderedUpdatedAt`): the campaign is read again first, and when it changed in
 * between — someone else saved, launched or ended it — nothing is written ("reload"). An ended
 * campaign is never edited (the core refuses too: it is the record attribution reads).
 */
export async function updateCampaignAction(
  storeId: string,
  campaignId: string,
  renderedUpdatedAt: string,
  body: AdminComponents['CampaignInput'],
): Promise<ActionResult<Campaign>> {
  const refused = await refuseUnlessPermitted('updateCampaign', storeId);
  if (refused) return refused;
  if (!UUID.test(campaignId)) return refuse('That campaign is not valid.');
  const current = await getCampaign(storeId, campaignId);
  if (!current.ok) return readFailure(current);
  if (isStale(renderedUpdatedAt, current.data.updated_at)) return refuse(staleMessage('campaign'));
  if (current.data.status === 'ended') {
    return refuse(
      'An ended campaign is not edited: it is the record attribution reads. Create a new one.',
    );
  }
  // #974 review: a NEWLY chosen budget currency must be one of the store's (the core checks only
  // its shape); an unchanged legacy one is kept. The store is read only when it changed.
  const changedCurrency =
    body.budget !== null &&
    body.budget !== undefined &&
    body.budget.currency !== current.data.budget?.currency;
  let storeCurrencies: string[] | null = null;
  if (changedCurrency) {
    const store = await getStore(storeId);
    storeCurrencies = store.ok ? store.data.currencies : null;
  }
  const currencyProblem = budgetCurrencyProblem(body.budget, current.data.budget, storeCurrencies);
  if (currencyProblem !== null) return refuse(currencyProblem, 'budget');
  const result = await updateCampaign(storeId, campaignId, body);
  if (result.ok) {
    revalidateCampaigns(storeId);
    revalidatePath(`/${storeId}/marketing/campaigns/${campaignId}`);
  }
  return toActionResult(result, CAMPAIGN_FIELDS);
}

/** Deletes a DRAFT campaign, after its name is typed. A launched one is ended, never deleted. */
export async function deleteCampaignAction(
  storeId: string,
  campaignId: string,
  typedName: string,
): Promise<ActionResult<null>> {
  const refused = await refuseUnlessPermitted('deleteCampaign', storeId);
  if (refused) return refused;
  if (!UUID.test(campaignId)) return refuse('That campaign is not valid.');
  const current = await getCampaign(storeId, campaignId);
  if (!current.ok) return readFailure(current);
  if (!confirmationMatches(typedName, current.data.name)) {
    return refuse('Type the campaign’s name exactly to delete it.', 'confirm');
  }
  const skip = campaignBulkSkip('delete', current.data.status);
  if (skip !== null) return refuse(skip);
  const result = await deleteCampaign(storeId, campaignId);
  if (result.ok) revalidateCampaigns(storeId);
  return toActionResult(result, []);
}

const BULK_DONE: Record<CampaignBulkKind, string> = {
  launch: 'Launched.',
  end: 'Ended.',
  delete: 'Deleted.',
};

const BULK_OPERATION = {
  launch: 'launchCampaign',
  end: 'endCampaign',
  delete: 'deleteCampaign',
} as const;

/**
 * Launch, end or delete the ticked campaigns, or every one matching the list's filters. Per row:
 * the permission again, the campaign's current status, then one call. A campaign whose status does
 * not allow it (a launched one on delete) is "skipped" with the reason, never a failure.
 */
export async function bulkCampaignsAction(
  storeId: string,
  selection: BulkSelection,
  kind: CampaignBulkKind,
): Promise<ActionResult<BulkReport>> {
  if (!Object.hasOwn(BULK_OPERATION, kind)) return refuse('Unknown action.');
  return runStoreBulkAction<Campaign>({
    operation: BULK_OPERATION[kind],
    storeId,
    selection,
    filterKeys: CAMPAIGN_FILTER_KEYS,
    filterRules: CAMPAIGN_FILTER_RULES,
    idOf: (campaign) => campaign.id,
    labelOf: (campaign) => campaign.name,
    listPage: (filters) => (page, limit) => listCampaigns(storeId, { ...filters, page, limit }),
    perRow: async (campaignId, row) => {
      if (!UUID.test(campaignId)) return { outcome: 'failed', message: 'Not a campaign id.' };
      let campaign = row;
      if (campaign === null) {
        const read = await getCampaign(storeId, campaignId);
        if (!read.ok) return outcomeOf(read, '');
        campaign = read.data;
      }
      const skip = campaignBulkSkip(kind, campaign.status);
      if (skip !== null) return { outcome: 'skipped', message: skip, label: campaign.name };
      const result =
        kind === 'launch'
          ? await launchCampaign(storeId, campaignId)
          : kind === 'end'
            ? await endCampaign(storeId, campaignId)
            : await deleteCampaign(storeId, campaignId);
      return { ...outcomeOf(result, BULK_DONE[kind]), label: campaign.name };
    },
    revalidate: [`/${storeId}/marketing/campaigns`, `/${storeId}/marketing`],
  });
}

/** Saves the WHOLE feed (`updateFeed` replaces it), with the same stale check as a campaign. */
export async function updateFeedAction(
  storeId: string,
  feedId: string,
  renderedUpdatedAt: string,
  body: AdminComponents['ProductFeedInput'],
): Promise<ActionResult<ProductFeed>> {
  const refused = await refuseUnlessPermitted('updateFeed', storeId);
  if (refused) return refused;
  if (!UUID.test(feedId)) return refuse('That feed is not valid.');
  const current = await getFeed(storeId, feedId);
  if (!current.ok) return readFailure(current);
  if (isStale(renderedUpdatedAt, current.data.updated_at)) return refuse(staleMessage('feed'));
  const result = await updateFeed(storeId, feedId, body);
  if (result.ok) {
    revalidateFeeds(storeId);
    revalidatePath(`/${storeId}/marketing/feeds/${feedId}`);
  }
  return toActionResult(result, FEED_FIELDS);
}

/** Deletes a feed after its name is typed; its published file stops being served. */
export async function deleteFeedAction(
  storeId: string,
  feedId: string,
  typedName: string,
): Promise<ActionResult<null>> {
  const refused = await refuseUnlessPermitted('deleteFeed', storeId);
  if (refused) return refused;
  if (!UUID.test(feedId)) return refuse('That feed is not valid.');
  const current = await getFeed(storeId, feedId);
  if (!current.ok) return readFailure(current);
  if (!confirmationMatches(typedName, current.data.name)) {
    return refuse('Type the feed’s name exactly to delete it.', 'confirm');
  }
  const result = await deleteFeed(storeId, feedId);
  if (result.ok) revalidateFeeds(storeId);
  return toActionResult(result, []);
}
