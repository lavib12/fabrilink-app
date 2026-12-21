import type { FabricRollListItem, Order, OrderItem } from "@/api/types";

import { toNumber } from "./format";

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
 * What the seller receives for one line: the server's figure after FabriLink's fee,
 * cutting and VAT. Orders from before sellers paid those charges store the full price.
 */
export function itemPayout(item: Pick<OrderItem, "subtotal" | "factory_payout_amount">): number {
  return item.factory_payout_amount != null ? toNumber(item.factory_payout_amount) : toNumber(item.subtotal);
}

/**
 * The orders API already limits a factory's `items` to its own rolls, so revenue is
 * the sum of those line items (not the order total, which includes other mills + delivery).
 */
export function computeFactoryKpis(rolls: FabricRollListItem[], orders: Order[]): FactoryKpis {
  const listed = rolls.filter((r) => LISTED.has(r.status));
  const revenueOrders = orders.filter((o) => !EXCLUDED_FROM_REVENUE.has(o.status));
  const sum = (f: (i: OrderItem) => number) =>
    revenueOrders.reduce((total, o) => total + o.items.reduce((s, i) => s + f(i), 0), 0);
  return {
    yardsListed: listed.reduce((s, r) => s + toNumber(r.available_yards), 0),
    activeRolls: listed.length,
    awaitingPickup: orders.filter((o) => AWAITING_PICKUP.has(o.status)).length,
    grossRevenue: sum((i) => toNumber(i.subtotal)),
    netPayout: sum(itemPayout),
    completedOrders: orders.filter((o) => o.status === "DELIVERED" || o.status === "COMPLETED").length,
  };
}
