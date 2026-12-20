/**
 * Roll-breakdown rule — mirrors `validate_roll_breakdown` in backend/apps/orders/services.py.
 * The server is the source of truth; this drives the yard picker UI.
 */
export type BreakdownIssue = "non_positive" | "below_min_cut" | "exceeds_available" | "bad_remnant";

export interface BreakdownResult {
  valid: boolean;
  issue: BreakdownIssue | null;
  leftover: number;
}

const EPS = 1e-9;
const round2 = (n: number) => Math.round(n * 100) / 100;

export function checkBreakdown(requested: number, available: number, minCut: number): BreakdownResult {
  const leftover = round2(Math.max(0, available - requested));
  if (!(requested > 0)) return { valid: false, issue: "non_positive", leftover };
  if (requested + EPS < minCut) return { valid: false, issue: "below_min_cut", leftover };
  if (requested - EPS > available) return { valid: false, issue: "exceeds_available", leftover: 0 };
  if (leftover > EPS && leftover + EPS < minCut) return { valid: false, issue: "bad_remnant", leftover };
  return { valid: true, issue: null, leftover };
}

/**
 * The largest valid cut that is not the whole roll: leaves exactly `minCut` behind.
 * Returns null when only "take the whole roll" is possible.
 */
export function maxPartialCut(available: number, minCut: number): number | null {
  const max = round2(available - minCut);
  return max >= minCut ? max : null;
}

/** Clamp + snap a yard value to the stepper grid (0.5 yd, 2 dp). */
export function snapYards(value: number, available: number, step = 0.5): number {
  if (!Number.isFinite(value)) return 0;
  const clamped = Math.min(Math.max(0, value), available);
  return round2(Math.round(clamped / step) * step);
}
