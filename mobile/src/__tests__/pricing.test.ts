import { estimateFees, roundHalfEven2, sellerCharges } from "@/lib/pricing";

describe("estimateFees (mirrors calculate_order_fees)", () => {
  it("charges the buyer only fabric and delivery", () => {
    expect(estimateFees([{ yards: 20, pricePerYard: 200 }])).toEqual({ fabric: 4000, delivery: 120, total: 4120 });
  });

  it("sums several lines and charges one delivery", () => {
    const fees = estimateFees([
      { yards: 10, pricePerYard: 250 },
      { yards: 15.5, pricePerYard: 320 },
    ]);
    expect(fees.fabric).toBe(7460);
    expect(fees.delivery).toBe(120);
    expect(fees.total).toBe(7580);
  });

  it("is all zeros for an empty selection", () => {
    expect(estimateFees([]).total).toBe(0);
    expect(estimateFees([{ yards: 0, pricePerYard: 200 }]).total).toBe(0);
  });
});

describe("sellerCharges (mirrors seller_charges)", () => {
  it("takes the fee, cutting and VAT from the seller", () => {
    expect(sellerCharges(3900, 10)).toEqual({ commission: 234, cutting: 200, vat: 65.1, payout: 3400.9 });
    expect(sellerCharges(4000, 20).payout).toBe(3436.5);
  });

  it("never pays out less than zero", () => {
    expect(sellerCharges(100, 1).payout).toBe(0);
  });
});
describe("roundHalfEven2 (Python Decimal default rounding)", () => {
  it.each([
    [0.125, 0.12],
    [0.135, 0.14],
    [2.675, 2.68],
    [1.005, 1.0],
    [73.5, 73.5],
    [10.004, 10.0],
    [10.006, 10.01],
  ])("%p -> %p", (input, expected) => {
    expect(roundHalfEven2(input)).toBeCloseTo(expected, 10);
  });
});
