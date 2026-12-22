// Admin API `createRefund` (task 2.3, #126) as a mountable Express router — `POST
// /admin/stores/:storeId/orders/:orderId/refunds`. Permission is the operation's `x-permission` from
// admin-api.yaml (`support` on the store) through `requirePermission`, the body is validated against the spec,
// `Idempotency-Key` is required like the checkout's completion route. The spec's "`support` may refund up to
// the store's support_refund_limit_minor": the limit applies to every caller EXCEPT those who hold
// `store_admin` on the store OR `finance` on the organization. Two checks, because the OpenFGA model
// (infra/openfga/model.fga) does not make finance a store admin — `store_admin: [user] or owner from
// organization`, while `finance` only reaches a store as `viewer`; `owner` is implied by both relations. Everyone
// else (support, and whoever else passes the `support` permission) gets `store.settings.support_refund_limit_minor`
// as a ceiling; a missing setting means no limit. Mounted by window 1 through `moduleAdminRouters()` in
// src/http/module-routers.ts (REQUEST #176 part 4) — after `adminRouter()`, so it has the staff principal, the
// JSON body parser and the error handler. The same router carries the capture route (#355, ./capture-route.ts).
import { Router, type Request } from 'express';
import { handle } from '../../http/errors';
import { loadSpec } from '../../http/openapi';
import { can } from '../../http/permissions';
import { uuidParam } from '../../http/query';
import { requirePrincipal, storeClientFor } from '../../http/staff-auth';
import { validationError } from '../../lib/errors';
import { permission } from './admin-permission';
import { mountCaptureRoute, type CaptureRouteStripeOptions } from './capture-route';
import { createRefund, type RefundReason } from './refunds';
import { supportRefundLimits } from './refunds';

export const REFUNDS_PATH = '/admin/stores/:storeId/orders/:orderId/refunds';
const IDEMPOTENCY_HEADER = 'idempotency-key';
export const SUPPORT_REFUND_LIMIT_SETTING = 'support_refund_limit_minor';
/** The organization object of `x-permission` in admin-api.yaml (single organization until Phase 3). */
const ORGANIZATION_OBJECT = 'organization:hq';

function idempotencyKeyOf(req: Request): string {
  const raw = req.headers[IDEMPOTENCY_HEADER];
  const key = (Array.isArray(raw) ? raw[0] : raw)?.trim();
  if (!key || key.length < 8) {
    throw validationError('Idempotency-Key header is required', {
      'Idempotency-Key': 'required, at least 8 characters',
    });
  }
  return key;
}

interface CreateRefundBody {
  payment_id?: string;
  amount_minor: number;
  reason: RefundReason;
  return_id?: string;
}

export interface PaymentsAdminRouterOptions {
  /** Stripe seam for the capture route (tests inject FakeStripe); production leaves it empty. */
  stripe?: CaptureRouteStripeOptions;
}

export function paymentsAdminRouter(opts: PaymentsAdminRouterOptions = {}): Router {
  const router = Router();
  // Admin API `capturePayment` (#355) lives next to `createRefund` under the one router window 1 mounts.
  mountCaptureRoute(router, opts.stripe ?? {});
  router.post(
    REFUNDS_PATH,
    permission('createRefund'),
    handle(async (req, res) => {
      const p = requirePrincipal(req);
      const storeId = uuidParam(req.params, 'storeId');
      const orderId = uuidParam(req.params, 'orderId');
      loadSpec('admin-api.yaml').validateBody('createRefund', req.body);
      const idempotencyKey = idempotencyKeyOf(req);
      const body = req.body as CreateRefundBody;
      const client = storeClientFor(p, storeId);

      // Support limit: store admins of this store and organization finance (owner is implied by both) refund
      // any amount; everyone else is capped by the store setting — a map of currency → minor units (#969). The
      // payment's currency is only known inside the refund, so the MAP goes down and `createRefundIn` resolves it.
      let limitByCurrency: Record<string, number> | null = null;
      // Two independent OpenFGA checks: asked in parallel (one round trip of latency, not two).
      const [isStoreAdmin, isFinance] = await Promise.all([
        can(p, 'store_admin', `store:${storeId}`),
        can(p, 'finance', ORGANIZATION_OBJECT),
      ]);
      if (!isStoreAdmin && !isFinance) {
        const s = await client.query<{ settings: Record<string, unknown> | null }>(
          `SELECT settings FROM store WHERE id = $1`,
          [storeId],
        );
        limitByCurrency = supportRefundLimits(s.rows[0]?.settings?.[SUPPORT_REFUND_LIMIT_SETTING]);
      }

      const { refund } = await createRefund(client, {
        orderId,
        paymentId: body.payment_id ?? null,
        amountMinor: body.amount_minor,
        reason: body.reason,
        returnId: body.return_id ?? null,
        idempotencyKey,
        actor: p.actor,
        requestedBy: p.user.id,
        limitByCurrency,
      });
      res.status(201).json(refund);
    }),
  );
  return router;
}
