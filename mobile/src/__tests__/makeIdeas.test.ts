import type { FabricRollListItem } from "@/api/types";
import { ideasForRoll, MAKE_IDEAS } from "@/lib/makeIdeas";

import bn from "../i18n/bn.json";
import en from "../i18n/en.json";

const roll = (title: string, fabric_type_name = "", composition = "") =>
  ({ id: title, title, fabric_type_name, composition, finish: "", pattern: "" }) as FabricRollListItem;

describe("what a fabric can make", () => {
  it("names every item in both languages", () => {
    for (const m of MAKE_IDEAS) {
      expect((en.make.items as Record<string, string>)[m.id]).toBeTruthy();
      expect((bn.make.items as Record<string, string>)[m.id]).toBeTruthy();
    }
  });

  it("suggests items that suit the fabric, at most three", () => {
    expect(ideasForRoll(roll("Selvedge Denim", "Denim")).map((m) => m.id)).toEqual(["jeans"]);
    expect(ideasForRoll(roll("Supima Jersey", "Single Jersey")).map((m) => m.id)).toEqual(["tshirt", "kids"]);
    expect(ideasForRoll(roll("Silk Satin", "", "100% Silk"))).toHaveLength(3);
    expect(ideasForRoll(roll("Mystery cloth"))).toEqual([]);
  });
});
