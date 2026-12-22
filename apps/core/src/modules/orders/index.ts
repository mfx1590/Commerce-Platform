// Public API of the orders module. Nothing outside this folder may import from its other files (ADR 0005).
// Windows 7 (payments) and 8 (shipping) call the mark* wrappers with a scoped client and ids — never provider
// objects; every status change goes through `transition()` and writes exactly one event.
export {
  cancelOrder,
  cancelOrderInTx,
  clearRefundAttentionInTx,
  eraseCancelNotesForCustomer,
  setRefundAttentionInTx,
  confirmOnAuthorizationInTx,
  confirmOrder,
  confirmOrderInTx,
  markDeliveredInTx,
  markPaymentAuthorizedInTx,
  markPaymentCapturedInTx,
  markPaymentFailedInTx,
  markPaymentPartiallyRefundedInTx,
  markPaymentRefundedInTx,
  markReturnedInTx,
  markShipmentCreatedInTx,
  markShipmentStarted,
  markShipmentStartedInTx,
  markShippedInTx,
  markDelivered,
  markPaymentAuthorized,
  markPaymentCaptured,
  markPaymentFailed,
  markPaymentPartiallyRefunded,
  markPaymentRefunded,
  markReturned,
  markReturnedIn,
  markShipmentCreated,
  mergeOrderMetadataIn,
  movePaymentStatusIn,
  setFulfillmentStatus,
  setFulfillmentStatusIn,
  markShipped,
  transition,
} from './service';
export { cancelLine, decreaseLineQuantity, orderLineEditsEnabled } from './edits';
export type { OrderEdit } from './edits';
// #905: cancel refunds a captured payment through this seam (registered by src/wiring.ts with window 7's refund)
export { CancelRefundRefused, currentCancelRefunder, setCancelRefunder } from './cancel-refund';
export type {
  CancelRefunder,
  CancelRefundOutcome,
  CancelRefundRequest,
  FailedCancelRefund,
} from './cancel-refund';
export {
  getAdminOrder,
  getStoreOrder,
  listAdminOrders,
  listStoreOrders,
  loadOrder,
  loadOrderLines,
  renderAdminOrder,
  renderStoreOrder,
  toAdminSummary,
} from './read-model';
export { applyOrderEvent, projectOrder } from './projection';
export type { OrderProjection, ProjectedEvent } from './projection';
export {
  allowed,
  FULFILLMENT_TRANSITIONS,
  PAYMENT_TRANSITIONS,
  STATUS_TRANSITIONS,
  transitionTableMarkdown,
} from './transitions';
export {
  CANCEL_NOTE_MAX,
  FULFILLMENT_STATUSES,
  ORDER_CANCEL_REASON_CODES,
  ORDER_SORT_FIELDS,
  ORDER_STATUSES,
  PAYMENT_STATUSES,
} from './types';
export type { CancelOrderInput, OrderCancelReasonCode } from './types';
export type {
  AdminOrder,
  AdminOrderSummary,
  FulfillmentStatus,
  LineQuantity,
  ListOrdersQuery,
  OrderAccess,
  OrderLineRow,
  OrderRow,
  OrderSortField,
  OrderStatus,
  Page,
  PaymentStatus,
  StatusField,
  StoreOrder,
  StoreOrderSummary,
  TransitionChange,
  TransitionHooks,
} from './types';
// Fraud review mirror (#231): window 7 and the checkout call these; the payment row stays the source of truth.
export {
  flagOrderForReview,
  flagOrderForReviewWith,
  resolveOrderReview,
  resolveOrderReviewWith,
} from './fraud';
export { INTERNAL_ORDER_METADATA_KEYS, orderFraudOf, stripInternalMetadata } from './fraud-flag';
export type { OrderFraudFlag, OrderFraudStatus } from './fraud-flag';
