/**
 * Fee estimate — mirrors `calculate_order_fees` in backend/apps/orders/services.py,
 * including Python Decimal's default banker's rounding. Shown as an *estimate*; the
 * cart always displays the server's figures.
 */
export const COMMISSION_RATE = 0.06;
export const BASE_CUTTING_FEE = 150;
export const PER_YARD_CUTTING_FEE = 5;
export const STANDARD_DELIVERY_FEE = 120;
export const VAT_RATE = 0.15;

export interface FeeEstimate {
  fabric: number;
  commission: number;
  cutting: number;
  delivery: number;
  vat: number;
  total: number;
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
  if (totalYards <= 0) return { fabric: 0, commission: 0, cutting: 0, delivery: 0, vat: 0, total: 0 };

  const fabric = roundHalfEven2(lines.reduce((s, l) => s + roundHalfEven2(l.yards * l.pricePerYard), 0));
  const commission = roundHalfEven2(fabric * COMMISSION_RATE);
  const cutting = roundHalfEven2(BASE_CUTTING_FEE + totalYards * PER_YARD_CUTTING_FEE);
  const delivery = STANDARD_DELIVERY_FEE;
  const vat = roundHalfEven2((commission + cutting) * VAT_RATE);
  const total = roundHalfEven2(fabric + commission + cutting + delivery + vat);
  return { fabric, commission, cutting, delivery, vat, total };
}
