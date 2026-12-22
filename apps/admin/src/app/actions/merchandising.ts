'use server';

import { revalidatePath } from 'next/cache';
import {
  createMerchandisingRule,
  deleteMerchandisingRule,
  getMerchandisingRule,
  listCategories,
  listMerchandisingRules,
  listProducts,
  publishMerchandisingRules,
  updateMerchandisingRule,
} from '@/lib/api/admin';
import {
  changedRuleFields,
  draftToInput,
  draftToPatch,
  filterRules,
  isRuleFields,
  newlyHidden,
  publishOutcomes,
  publishShown,
  RULE_FILTER_KEYS,
  RULE_FILTER_RULES,
  ruleFields,
  ruleProblems,
  samePublish,
  scopeLabel,
  type MerchandisingRule,
  type PublishReport,
  type PublishShown,
  type RuleDraft,
  type RuleFields,
} from '@/lib/catalog/merchandising';
import { actionError, toActionResult, type ActionResult } from '@/lib/forms/action-result';
import { mapServerError } from '@/lib/forms/server-errors';
import { refuseUnlessPermitted } from '@/lib/permissions/guard';
import { outcomeOf, type BulkReport, type BulkSelection } from '@/lib/table/bulk';
import { runStoreBulkAction } from '@/lib/table/bulk-server';
import { refuseUnlessSection } from '@/lib/table/export-server';

/**
 * Search merchandising rules (#870 wave 1 item 5, PR C; Opus review). Reading needs store_staff,
 * every change and the publish store_admin — each action refuses before the API, and the bulk
 * actions again per row (`runStoreBulkAction`).
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const RULE_FIELDS = ['scope', 'pins', 'boosts', 'buries', 'enabled', 'starts_at', 'ends_at'];

function revalidateRules(storeId: string): void {
  revalidatePath(`/${storeId}/catalog/merchandising`);
}

function invalid(problems: Record<string, string>): ActionResult<never> {
  const { form, ...fieldErrors } = problems;
  return actionError({ fieldErrors, formError: form ?? 'Fix the fields marked below.' });
}

const refuse = (formError: string) => actionError({ fieldErrors: {}, formError });

/**
 * Hiding a product takes it out of customers' results, so it must arrive confirmed, and the
 * confirmation names the products: the list is recomputed here, never taken as a yes.
 */
function unconfirmedHide(needed: readonly string[], confirmed: readonly string[]) {
  const key = (ids: readonly string[]) => JSON.stringify([...ids].sort());
  return key(needed) === key(Array.isArray(confirmed) ? confirmed : [])
    ? null
    : refuse(
        'The products this hides are not the ones that were confirmed. Nothing was saved: check the hidden list and save again.',
      );
}

/** The product picker: products by title or handle, 20 at a time (catalog readers). */
export async function searchProductsForRuleAction(
  storeId: string,
  q: string,
): Promise<ActionResult<{ id: string; title: string; status: string }[]>> {
  const refused = await refuseUnlessSection(storeId, 'catalog');
  if (refused !== null) return refused;
  const query = q.trim().slice(0, 200);
  if (query === '') return { status: 'success', data: [] };
  const result = await listProducts(storeId, { q: query, limit: 20, page: 1 });
  if (!result.ok) return toActionResult(result, []);
  return {
    status: 'success',
    data: result.data.items.map((p) => ({ id: p.id, title: p.title, status: p.status })),
  };
}

export async function createRuleAction(
  storeId: string,
  draft: RuleDraft,
  /** The products the person was asked about and agreed to hide. */
  confirmedHidden: readonly string[] = [],
): Promise<ActionResult<MerchandisingRule>> {
  const refused = await refuseUnlessPermitted('createMerchandisingRule', storeId);
  if (refused !== null) return refused;
  const problems = ruleProblems(draft);
  if (Object.keys(problems).length > 0) return invalid(problems);
  const unconfirmed = unconfirmedHide(newlyHidden([], draft.buries), confirmedHidden);
  if (unconfirmed !== null) return unconfirmed;
  const result = await createMerchandisingRule(storeId, draftToInput(draft));
  if (!result.ok && result.status === 409) {
    return actionError({
      fieldErrors: { scope: 'This scope already has a rule: edit that one instead.' },
      formError: null,
    });
  }
  if (result.ok) revalidateRules(storeId);
  return toActionResult(result, RULE_FIELDS);
}

/**
 * Saves the fields that were edited. `baseline` is the rule as the editor was opened with; the rule is
 * read again here and refused when any of the six fields moved, so two people cannot overwrite each other
 * (as #977). `updated_at` is not used: a publish moves it without an edit (#986). What is sent is the whole
 * rule: the fresh row with the typed changes on it. The scope never changes.
 *
 * The API has no conditional write, so a change landing between the read and the PATCH is not caught.
 */
export async function updateRuleAction(
  storeId: string,
  ruleId: string,
  baseline: RuleFields,
  draft: RuleDraft,
  confirmedHidden: readonly string[] = [],
): Promise<ActionResult<MerchandisingRule>> {
  const refused = await refuseUnlessPermitted('updateMerchandisingRule', storeId);
  if (refused !== null) return refused;
  if (!UUID.test(ruleId))
    return actionError({ fieldErrors: {}, formError: 'That rule is not valid.' });
  const problems = ruleProblems(draft);
  delete problems['scope'];
  if (Object.keys(problems).length > 0) return invalid(problems);
  if (!isRuleFields(baseline)) return refuse('That rule is not valid. Reload and try again.');
  const read = await getMerchandisingRule(storeId, ruleId);
  if (!read.ok) {
    return read.status === 404
      ? refuse('This rule was deleted since you opened it. Nothing was saved.')
      : toActionResult(read, RULE_FIELDS);
  }
  const fresh = ruleFields(read.data);
  if (changedRuleFields(fresh, baseline).length > 0) {
    return refuse(
      'This rule changed since you opened it, so nothing was saved. Reload and make the change again.',
    );
  }
  const edited = changedRuleFields(baseline, draft);
  if (edited.length === 0) return { status: 'success', data: read.data };
  const unconfirmed = unconfirmedHide(newlyHidden(fresh.buries, draft.buries), confirmedHidden);
  if (unconfirmed !== null) return unconfirmed;
  const typed = draftToPatch(draft);
  const result = await updateMerchandisingRule(storeId, ruleId, {
    ...fresh,
    ...Object.fromEntries(edited.map((key) => [key, typed[key]])),
  });
  if (result.ok) revalidateRules(storeId);
  return toActionResult(result, RULE_FIELDS);
}

// ------------------------------------------------------------------------------------ bulk

type BulkKind = 'enable' | 'disable' | 'delete';

const DONE: Record<BulkKind, string> = {
  enable: 'Enabled; in the index after the next publish.',
  disable: 'Disabled; out of the index after the next publish.',
  delete: 'Deleted; out of the index after the next publish.',
};

/**
 * Enable, disable or delete the ticked rules, or every rule matching the screen's filters. The
 * API has no filters or paging for rules: "all matching" re-reads the full list and applies the
 * screen's own filters here, at the time of the action.
 */
export async function bulkRulesAction(
  storeId: string,
  selection: BulkSelection,
  kind: BulkKind,
): Promise<ActionResult<BulkReport>> {
  if (!(kind in DONE)) return actionError({ fieldErrors: {}, formError: 'Unknown action.' });
  const now = new Date();
  let categoryNames: Record<string, string> = {};
  const labelOf = (rule: MerchandisingRule) => scopeLabel(rule.scope, categoryNames);
  const readRules = async () => {
    const [rules, categories] = await Promise.all([
      listMerchandisingRules(storeId),
      listCategories(storeId),
    ]);
    if (categories.ok) {
      categoryNames = Object.fromEntries(categories.data.items.map((c) => [c.id, c.name]));
    }
    return rules;
  };
  // Ticked rows arrive as ids only: the rules are read once, after the permission check, so a rule that is
  // already there is skipped and every result has its name.
  let once: ReturnType<typeof readRules> | undefined;
  return runStoreBulkAction<MerchandisingRule>({
    operation: kind === 'delete' ? 'deleteMerchandisingRule' : 'updateMerchandisingRule',
    storeId,
    selection,
    filterKeys: RULE_FILTER_KEYS,
    filterRules: RULE_FILTER_RULES,
    idOf: (rule) => rule.id,
    labelOf,
    listPage: (filters) => async (page, limit) => {
      const rules = await readRules();
      if (!rules.ok) return rules;
      const matching = filterRules(rules.data.items, filters, now);
      return {
        ok: true,
        data: { items: matching.slice((page - 1) * limit, page * limit), total: matching.length },
      };
    },
    perRow: async (ruleId, row) => {
      if (!UUID.test(ruleId)) return { outcome: 'failed', message: 'Not a rule id.' };
      let rule = row;
      if (rule === null) {
        const rules = await (once ??= readRules());
        if (!rules.ok) {
          return {
            outcome: 'failed',
            message: `Not changed: the rules could not be read (${rules.error.message}).`,
          };
        }
        rule = rules.data.items.find((candidate) => candidate.id === ruleId) ?? null;
        if (rule === null) return { outcome: 'skipped', message: 'This rule no longer exists.' };
      }
      const label = labelOf(rule);
      if (kind === 'delete') {
        return { label, ...outcomeOf(await deleteMerchandisingRule(storeId, ruleId), DONE.delete) };
      }
      const enabled = kind === 'enable';
      if (rule.enabled === enabled) {
        return {
          label,
          outcome: 'skipped',
          message: `Already ${enabled ? 'enabled' : 'disabled'}.`,
        };
      }
      // `enabled` alone: the core merges a patch, so nothing else of the rule can be overwritten.
      const result = await updateMerchandisingRule(storeId, ruleId, { enabled });
      return { label, ...outcomeOf(result, DONE[kind]) };
    },
    revalidate: [`/${storeId}/catalog/merchandising`],
  });
}

// --------------------------------------------------------------------------------- publish

/**
 * "Publish to search": replaces the index's rules with every enabled, in-window rule. `shown` is what the
 * dialog listed, per rule its six fields and whether it goes out; the rules are read again and nothing is
 * published when the set, a field or a state differs (a rule may have started or ended meanwhile). A change
 * between that read and the publish is not caught: the API takes no list to publish. It answers with counts only, so the rules are read back and each one is reported — published (its
 * publish time stamped by this run), skipped (and why), or not confirmed.
 */
export async function publishRulesAction(
  storeId: string,
  shown: readonly PublishShown[],
): Promise<ActionResult<PublishReport>> {
  const refused = await refuseUnlessPermitted('publishMerchandisingRules', storeId);
  if (refused !== null) return refused;
  const startedAt = new Date();
  const before = await listMerchandisingRules(storeId);
  if (!before.ok) {
    return refuse(
      `Nothing was published: the rules could not be read to check them (${before.error.message}).`,
    );
  }
  if (!samePublish(shown, publishShown(before.data.items, startedAt))) {
    return refuse(
      'Nothing was published: the rules are not the ones you were shown. One was added, changed or deleted, or started or ended, since. Check the list and publish again.',
    );
  }
  const answer = await publishMerchandisingRules(storeId);
  if (!answer.ok) {
    if (answer.status === 409) {
      return actionError({
        fieldErrors: {},
        formError: `Nothing was published: ${answer.error.message} (the store has no search index or credentials set up).`,
      });
    }
    const failure = { status: answer.status, error: answer.error };
    const refusal = failure.status === 401 || failure.status === 403 ? failure : undefined;
    const mapped = mapServerError(failure);
    return actionError(
      {
        fieldErrors: {},
        formError:
          answer.status === 0 || answer.status >= 500
            ? `The publish did not come back (${answer.error.message}): the index may or may not have the rules. Reload and check the publish times before running it again.`
            : (mapped.formError ?? answer.error.message),
      },
      refusal,
    );
  }
  revalidateRules(storeId);
  const after = await listMerchandisingRules(storeId);
  if (!after.ok) {
    return {
      status: 'success',
      data: {
        index: answer.data.index,
        published: answer.data.published,
        skipped: answer.data.skipped,
        rows: [],
        mismatch: `Published, but the rules could not be read back (${after.error.message}): the result per rule is not known. Reload to see each rule's publish time.`,
      },
    };
  }
  return { status: 'success', data: publishOutcomes(answer.data, after.data.items, startedAt) };
}
