import type { FabricRollListItem } from "@/api/types";

/**
 * "What can you make with this fabric?" ideas for small buyers: what a garment or home
 * item needs, roughly how many yards one piece takes, and which fabrics suit it.
 * Yards assume a 58–60 inch wide fabric and an adult size; they are a starting guide.
 */
export interface MakeIdea {
  id: string;
  /** A bundled picture (the number require() returns). */
  image: number;
  /** Approximate yards for one piece. */
  yards: number;
  /** Matched against a roll's title, fabric type, composition, finish and pattern. */
  match: RegExp;
}

export const MAKE_IDEAS: MakeIdea[] = [
  { id: "shirt", image: require("../../assets/make/shirt.png"), yards: 1.75, match: /cotton|poplin|oxford|chambray|linen|woven|voile|lawn/i },
  { id: "panjabi", image: require("../../assets/make/panjabi.png"), yards: 2.5, match: /cotton|linen|khadi|silk|jacquard|dobby|viscose/i },
  { id: "kurti", image: require("../../assets/make/kurti.png"), yards: 2.5, match: /cotton|lawn|viscose|rayon|georgette|chiffon|silk|voile|modal/i },
  { id: "tshirt", image: require("../../assets/make/tshirt.png"), yards: 1.25, match: /jersey|knit|single|interlock|modal|spandex|rib|pique/i },
  { id: "jeans", image: require("../../assets/make/jeans.png"), yards: 1.5, match: /denim|twill|chino|gabardine|canvas/i },
  { id: "hoodie", image: require("../../assets/make/hoodie.png"), yards: 2, match: /fleece|terry|french|waffle|knit|sweat/i },
  { id: "dress", image: require("../../assets/make/dress.png"), yards: 3.5, match: /silk|satin|charmeuse|chiffon|georgette|crepe|jacquard|brocade|damask/i },
  { id: "kids", image: require("../../assets/make/kids.png"), yards: 1, match: /cotton|jersey|knit|organic|muslin|lawn/i },
  { id: "bedsheet", image: require("../../assets/make/bedsheet.png"), yards: 5, match: /cotton|percale|sateen|organic|muslin|linen/i },
  { id: "curtain", image: require("../../assets/make/curtain.png"), yards: 3, match: /jacquard|damask|brocade|linen|canvas|polyester|velvet|twill/i },
];

export const findMakeIdea = (id: string | undefined) => MAKE_IDEAS.find((m) => m.id === id);

/** Rolls that suit an idea, best stocked first. */
export function rollsForIdea(idea: MakeIdea, rolls: FabricRollListItem[]): FabricRollListItem[] {
  return rolls.filter((r) =>
    idea.match.test([r.title, r.fabric_type_name, r.composition, r.finish, r.pattern].join(" "))
  );
}

/** Whole yards to buy for a number of pieces, rounded up to the next half yard. */
export function yardsFor(idea: MakeIdea, pieces: number): number {
  return Math.ceil(idea.yards * Math.max(1, pieces) * 2) / 2;
}
