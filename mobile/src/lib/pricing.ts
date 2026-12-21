/**
 * Prices — mirror `calculate_order_fees` and `seller_charges` in
 * backend/apps/orders/services.py, including Python Decimal's default banker's rounding.
 *
 * The buyer pays the fabric price plus delivery. The platform fee, cutting fee and VAT
 * on them are taken from the seller's payout for each roll.
 */
export const COMMISSION_RATE = 0.06;
export const BASE_CUTTING_FEE = 150;
export const PER_YARD_CUTTING_FEE = 5;
export const STANDARD_DELIVERY_FEE = 120;
export const VAT_RATE = 0.15;

/** What the buyer pays. */
export interface FeeEstimate {
  fabric: number;
  delivery: number;
  total: number;
}

/** What FabriLink keeps from the seller for one roll, and what the seller receives. */
export interface SellerCharges {
  commission: number;
  cutting: number;
  vat: number;
  payout: number;
}

/** Round to 2 dp with round-half-to-even, working in integer cents. */
export function roundHalfEven2(value: number): number {
  const scaled = value * 100;
  const floor = Math.floor(scaled);
  const diff = scaled - floor;
  let cents: number;
  if (Math.abs(diff - 0.5) < 1e-7) cents = floor % 2 === 0 ? floor : floor + 1;
  else cents = Math.round(scaled);
  return cents / 100;
}

export interface PricedLine {
  yards: number;
  pricePerYard: number;
}

export function estimateFees(lines: PricedLine[]): FeeEstimate {
  const totalYards = lines.reduce((s, l) => s + l.yards, 0);
  if (totalYards <= 0) return { fabric: 0, delivery: 0, total: 0 };

  const fabric = roundHalfEven2(lines.reduce((s, l) => s + roundHalfEven2(l.yards * l.pricePerYard), 0));
  const delivery = STANDARD_DELIVERY_FEE;
  return { fabric, delivery, total: roundHalfEven2(fabric + delivery) };
}

export function sellerCharges(lineTotal: number, yards: number): SellerCharges {
  const commission = roundHalfEven2(lineTotal * COMMISSION_RATE);
  const cutting = roundHalfEven2(BASE_CUTTING_FEE + yards * PER_YARD_CUTTING_FEE);
  const vat = roundHalfEven2((commission + cutting) * VAT_RATE);
  const payout = Math.max(roundHalfEven2(lineTotal - commission - cutting - vat), 0);
  return { commission, cutting, vat, payout };
}
