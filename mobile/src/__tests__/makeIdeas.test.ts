import type { FabricRollListItem } from "@/api/types";
import { ideasForRoll, MAKE_IDEAS, rollsForIdea, yardsFor } from "@/lib/makeIdeas";

import bn from "../i18n/bn.json";
import en from "../i18n/en.json";

const roll = (title: string, fabric_type_name = "", composition = "") =>
  ({ id: title, title, fabric_type_name, composition, finish: "", pattern: "" }) as FabricRollListItem;

describe("what a fabric can make", () => {
  it("names every item in both languages", () => {
    for (const m of MAKE_IDEAS) {
      for (const lang of [en, bn]) {
        const item = (lang.make.items as Record<string, { name: string; desc: string; fabrics: string }>)[m.id];
        expect(item?.name && item.desc && item.fabrics).toBeTruthy();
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
    const shirt = MAKE_IDEAS.find((m) => m.id === "shirt")!;
    expect(yardsFor(shirt, 15)).toBe(26.5);
    expect(yardsFor(shirt, 0)).toBe(2);
    const jeans = MAKE_IDEAS.find((m) => m.id === "jeans")!;
    expect(rollsForIdea(jeans, [roll("Selvedge Denim", "Denim"), roll("Silk Satin")]).map((r) => r.title)).toEqual([
      "Selvedge Denim",
    ]);
  });
});
