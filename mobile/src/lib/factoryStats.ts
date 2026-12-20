import type { FabricRollListItem, Order } from "@/api/types";

import { toNumber } from "./format";
import { COMMISSION_RATE } from "./pricing";

const EXCLUDED_FROM_REVENUE = new Set(["CANCELLED", "REFUNDED"]);
const AWAITING_PICKUP = new Set(["PAID_CREDIT_APPROVED", "PICKUP_SCHEDULED"]);
const LISTED = new Set(["ACTIVE", "RESERVED_PARTIAL"]);

export interface FactoryKpis {
  yardsListed: number;
  activeRolls: number;
  awaitingPickup: number;
  grossRevenue: number;
  netPayout: number;
  completedOrders: number;
}

/**
 * The orders API already limits a factory's `items` to its own rolls, so revenue is
 * the sum of those line items (not the order total, which includes other mills + fees).
 */
export function computeFactoryKpis(rolls: FabricRollListItem[], orders: Order[]): FactoryKpis {
  const listed = rolls.filter((r) => LISTED.has(r.status));
  const revenueOrders = orders.filter((o) => !EXCLUDED_FROM_REVENUE.has(o.status));
  const grossRevenue = revenueOrders.reduce(
    (sum, o) => sum + o.items.reduce((s, i) => s + toNumber(i.subtotal), 0),
    0
  );
  return {
    yardsListed: listed.reduce((s, r) => s + toNumber(r.available_yards), 0),
    activeRolls: listed.length,
    awaitingPickup: orders.filter((o) => AWAITING_PICKUP.has(o.status)).length,
    grossRevenue,
    netPayout: grossRevenue * (1 - COMMISSION_RATE),
    completedOrders: orders.filter((o) => o.status === "DELIVERED" || o.status === "COMPLETED").length,
  };
}
