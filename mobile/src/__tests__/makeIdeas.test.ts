import type { FabricRollListItem } from "@/api/types";
import { findMakeIdea, MAKE_IDEAS, rollsForIdea, yardsFor } from "@/lib/makeIdeas";

import bn from "../i18n/bn.json";
import en from "../i18n/en.json";

const roll = (title: string, fabric_type_name = "", composition = "") =>
  ({ id: title, title, fabric_type_name, composition, finish: "", pattern: "" }) as FabricRollListItem;

describe("make ideas", () => {
  it("has a name, description and fabric list in both languages for every idea", () => {
    for (const m of MAKE_IDEAS) {
      for (const lang of [en, bn]) {
        const item = (lang.make.items as Record<string, { name: string; desc: string; fabrics: string }>)[m.id];
        expect(item?.name && item.desc && item.fabrics).toBeTruthy();
      }
    }
  });

  it("rounds the yards to buy up to the next half yard", () => {
    const shirt = findMakeIdea("shirt")!;
    expect(yardsFor(shirt, 1)).toBe(2);
    expect(yardsFor(shirt, 10)).toBe(17.5);
    expect(yardsFor(shirt, 0)).toBe(2);
  });

  it("matches fabrics to what they suit", () => {
    const rolls = [roll("Selvedge Denim", "Denim"), roll("Supima Jersey", "Single Jersey"), roll("Silk Satin", "", "100% Silk")];
    expect(rollsForIdea(findMakeIdea("jeans")!, rolls).map((r) => r.id)).toEqual(["Selvedge Denim"]);
    expect(rollsForIdea(findMakeIdea("tshirt")!, rolls).map((r) => r.id)).toEqual(["Supima Jersey"]);
    expect(rollsForIdea(findMakeIdea("dress")!, rolls).map((r) => r.id)).toEqual(["Silk Satin"]);
  });
});
