import type { OrderStatus } from "@/api/types";

/**
 * Order lifecycle — mirrors `is_valid_transition` in backend/apps/orders/services.py.
 * Forward-only pipeline: the seller cuts and packs, then the seller or FabriLink's
 * vehicle delivers. Retired steps stay here so older orders keep their place.
 */
export const FULFILMENT_PIPELINE: OrderStatus[] = [
  "PAID_CREDIT_APPROVED",
  "PICKUP_SCHEDULED",
  "PICKED_UP",
  "AT_HUB",
  "CUTTING",
  "CUT_DONE",
  "PACKED",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
  "COMPLETED",
];

/** Steps from when fabric went through a cutting hub; no order moves into them now. */
const RETIRED: ReadonlySet<OrderStatus> = new Set<OrderStatus>(["PICKUP_SCHEDULED", "PICKED_UP", "AT_HUB", "CUT_DONE"]);

export const CANCELLABLE: ReadonlySet<OrderStatus> = new Set<OrderStatus>([
  "REQUESTED", // awaiting payment
  "PAID_CREDIT_APPROVED",
  "PICKUP_SCHEDULED",
  "PICKED_UP",
  "AT_HUB",
]);

const EXCEPTION_TRANSITIONS: Partial<Record<OrderStatus, OrderStatus[]>> = {
  DELIVERED: ["DISPUTED"],
  DISPUTED: ["REFUNDED", "COMPLETED"],
  CANCELLED: ["REFUNDED"],
};

export function isValidTransition(from: OrderStatus, to: OrderStatus): boolean {
  if (from === to || RETIRED.has(to)) return false;
  if (to === "CANCELLED") return CANCELLABLE.has(from);
  if (EXCEPTION_TRANSITIONS[from]?.includes(to)) return true;
  const a = FULFILMENT_PIPELINE.indexOf(from);
  const b = FULFILMENT_PIPELINE.indexOf(to);
  return a !== -1 && b !== -1 && b > a;
}

/** The single "happy path" next step, used for the primary action button. */
export function nextPipelineStatus(from: OrderStatus): OrderStatus | null {
  const i = FULFILMENT_PIPELINE.indexOf(from);
  if (i === -1) return null;
  return FULFILMENT_PIPELINE.slice(i + 1).find((s) => !RETIRED.has(s)) ?? null;
}

/** Every status an admin can move to from here, in display order. */
export function allowedNextStatuses(from: OrderStatus): OrderStatus[] {
  const all: OrderStatus[] = [...FULFILMENT_PIPELINE, "CANCELLED", "DISPUTED", "REFUNDED"];
  return all.filter((to) => isValidTransition(from, to));
}

export const canBuyerCancel = (status: OrderStatus) => CANCELLABLE.has(status);

export type StatusTone = "neutral" | "info" | "warning" | "success" | "danger" | "primary";

export function statusTone(status: OrderStatus): StatusTone {
  switch (status) {
    case "DELIVERED":
    case "COMPLETED":
      return "success";
    case "CANCELLED":
    case "REFUNDED":
      return "danger";
    case "DISPUTED":
    case "REQUESTED":
      return "warning";
    case "CUTTING":
    case "CUT_DONE":
    case "PACKED":
      return "primary";
    case "OUT_FOR_DELIVERY":
    case "AT_HUB":
    case "PICKED_UP":
    case "PICKUP_SCHEDULED":
      return "info";
    default:
      return "neutral";
  }
}

/** Progress 0..1 along the pipeline (for the order card progress bar). */
export function pipelineProgress(status: OrderStatus): number {
  const i = FULFILMENT_PIPELINE.indexOf(status);
  if (i === -1) return 0;
  return (i + 1) / FULFILMENT_PIPELINE.length;
}
