import type { FabricRollListItem } from "@/api/types";
import { ideasForRoll, MAKE_IDEAS, rollsForIdea, yardsFor } from "@/lib/makeIdeas";

import bn from "../i18n/bn.json";
import en from "../i18n/en.json";

const roll = (title: string, fabric_type_name = "", composition = "") =>
  ({ id: title, title, fabric_type_name, composition, finish: "", pattern: "" }) as FabricRollListItem;

describe("what a fabric can make", () => {
  it("names every item and its sizes in both languages, bigger sizes needing more fabric", () => {
    for (const m of MAKE_IDEAS) {
      for (const lang of [en, bn]) {
        const item = (lang.make.items as Record<string, { name: string; desc: string; fabrics: string }>)[m.id];
        expect(item?.name && item.desc && item.fabrics).toBeTruthy();
      }
      const yards = m.sizes.map((s) => s.yards);
      expect(yards.length).toBeGreaterThan(2);
      expect(yards).toEqual([...new Set(yards)].sort((a, b) => a - b));
      expect(m.sizes[m.usual]).toBeDefined();
      for (const lang of [en, bn]) {
        if (m.measuredBy === "bed") {
          for (const s of m.sizes) expect((lang.make.beds as Record<string, string>)[s.measure]).toBeTruthy();
        } else {
          expect(lang.make.measure[m.measuredBy]).toContain("{{value}}");
        }
      }
    }
  });

  it("suggests items that suit the fabric, at most three", () => {
    expect(ideasForRoll(roll("Selvedge Denim", "Denim")).map((m) => m.id)).toEqual(["jeans"]);
    expect(ideasForRoll(roll("Supima Jersey", "Single Jersey")).map((m) => m.id)).toEqual(["tshirt", "kids"]);
    expect(ideasForRoll(roll("Silk Satin", "", "100% Silk"))).toHaveLength(3);
    expect(ideasForRoll(roll("Mystery cloth"))).toEqual([]);
  });

  it("doesn't suggest shirts or panjabis for knits and denim just because they are cotton", () => {
    const ids = (r: FabricRollListItem) => ideasForRoll(r).map((m) => m.id);
    expect(ids(roll("Heavy Honeycomb Waffle Knit", "", "100% Cotton"))).toEqual(["tshirt", "hoodie", "kids"]);
    expect(ids(roll("Selvedge Denim", "Denim", "100% Cotton"))[0]).toBe("jeans");
    expect(ids(roll("Slub Chambray", "", "100% Cotton"))).toEqual(["shirt", "panjabi", "kurti"]);
  });

  it("works out the yards for a number of pieces, rounded up to half a yard", () => {
    expect(yardsFor(1.75, 15)).toBe(26.5);
    expect(yardsFor(1.75, 0)).toBe(2);
    expect(yardsFor(1.1, 10)).toBe(11); // not 11.5 from 11.000000000000002
    const { sizes } = MAKE_IDEAS.find((m) => m.id === "shirt")!;
    const ten = (label: string) => yardsFor(sizes.find((s) => s.label === label)!.yards, 10);
    expect([ten("S"), ten("L"), ten("XL")]).toEqual([15, 17.5, 19]);
    const jeans = MAKE_IDEAS.find((m) => m.id === "jeans")!;
    expect(rollsForIdea(jeans, [roll("Selvedge Denim", "Denim"), roll("Silk Satin")]).map((r) => r.title)).toEqual([
      "Selvedge Denim",
    ]);
  });
});
