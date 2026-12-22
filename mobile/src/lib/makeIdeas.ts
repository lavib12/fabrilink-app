import type { FabricRollListItem } from "@/api/types";

/** What a size is measured by; the text is in i18n under make.measure. */
export type Measure = "chest" | "waist" | "age" | "bed" | "height";

export interface MakeSize {
  /** S, M, L… or a waist size. Undefined when only the measure is shown (ages, beds, curtains). */
  label?: string;
  /** Inches, years or feet, as shown to the buyer. For beds, the i18n key under make.beds. */
  measure: string;
  /** Approximate yards for one piece in this size. */
  yards: number;
}

/**
 * Things a small buyer can make from a fabric (shirt, panjabi, bedsheet…), shown on the
 * home banner so they can picture what the yards become. Yards are for one piece from
 * 58–60 inch wide fabric: a rough guide.
 */
export interface MakeIdea {
  id: string;
  /** A bundled photo of a real one; sources are in assets/make/README.md. */
  image?: number;
  measuredBy: Measure;
  sizes: MakeSize[];
  /** Index in sizes of the one picked at first. */
  usual: number;
  /** Matched against a roll's title, fabric type, composition, finish and pattern. */
  match: RegExp;
}

const LETTERS = ["S", "M", "L", "XL", "XXL"];

/** S to XXL, two inches apart from the first chest size. */
const lettered = (firstChest: number, yards: number[]): Pick<MakeIdea, "measuredBy" | "sizes" | "usual"> => ({
  measuredBy: "chest",
  sizes: yards.map((y, i) => ({ label: LETTERS[i], measure: String(firstChest + i * 2), yards: y })),
  usual: 2,
});

const measured = (measuredBy: Measure, usual: number, sizes: [string, number][]) => ({
  measuredBy,
  sizes: sizes.map(([measure, yards]) => ({ measure, yards })),
  usual,
});

export const MAKE_IDEAS: MakeIdea[] = [
  { id: "shirt", image: require("../../assets/make/shirt.jpg"), ...lettered(38, [1.5, 1.6, 1.75, 1.9, 2.1]), match: /cotton|poplin|oxford|chambray|linen|woven|voile|lawn/i },
  { id: "panjabi", ...lettered(38, [2.2, 2.35, 2.5, 2.7, 2.9]), match: /cotton|linen|khadi|silk|jacquard|dobby|viscose/i },
  { id: "kurti", image: require("../../assets/make/kurti.jpg"), ...lettered(34, [2.1, 2.3, 2.5, 2.7, 2.9]), match: /cotton|lawn|viscose|rayon|georgette|chiffon|silk|voile|modal/i },
  { id: "tshirt", image: require("../../assets/make/tshirt.jpg"), ...lettered(36, [1, 1.1, 1.25, 1.4, 1.5]), match: /jersey|knit|single|interlock|modal|spandex|rib|pique/i },
  { id: "jeans", image: require("../../assets/make/jeans.jpg"), ...measured("waist", 2, [["28", 1.3], ["30", 1.4], ["32", 1.5], ["34", 1.6], ["36", 1.7], ["38", 1.8]]), match: /denim|twill|chino|gabardine|canvas/i },
  { id: "hoodie", image: require("../../assets/make/hoodie.jpg"), ...lettered(38, [1.7, 1.85, 2, 2.2, 2.4]), match: /fleece|terry|french|waffle|knit|sweat/i },
  { id: "dress", image: require("../../assets/make/dress.jpg"), ...lettered(34, [3, 3.25, 3.5, 3.75, 4]), match: /silk|satin|charmeuse|chiffon|georgette|crepe|jacquard|brocade|damask/i },
  { id: "kids", image: require("../../assets/make/kids.jpg"), ...measured("age", 2, [["0–2", 0.5], ["3–5", 0.75], ["6–8", 1], ["9–12", 1.4]]), match: /cotton|jersey|knit|organic|muslin|lawn/i },
  { id: "bedsheet", image: require("../../assets/make/bedsheet.jpg"), ...measured("bed", 1, [["single", 3.25], ["double", 5], ["king", 7]]), match: /cotton|percale|sateen|organic|muslin|linen/i },
  { id: "curtain", image: require("../../assets/make/curtain.jpg"), ...measured("height", 2, [["5", 2], ["7", 2.7], ["8", 3], ["9", 3.4]]), match: /jacquard|damask|brocade|linen|canvas|polyester|velvet|twill/i },
];

/** "Cotton" alone says little: knits and heavy cloth don't suit these light woven items. */
const LIGHT_WOVEN = new Set(["shirt", "panjabi", "kurti", "bedsheet"]);
const KNIT_OR_HEAVY = /knit|jersey|fleece|terry|waffle|\brib\b|pique|interlock|denim|twill|canvas|gabardine/i;

function suits(idea: MakeIdea, roll: FabricRollListItem): boolean {
  const text = [roll.title, roll.fabric_type_name, roll.composition, roll.finish, roll.pattern].join(" ");
  if (LIGHT_WOVEN.has(idea.id) && KNIT_OR_HEAVY.test(text)) return false;
  return idea.match.test(text);
}

/** What a roll is good for, in list order, so a slide can show it under the photo. */
export function ideasForRoll(roll: FabricRollListItem, max = 3): MakeIdea[] {
  return MAKE_IDEAS.filter((m) => suits(m, roll)).slice(0, max);
}

export const findMakeIdea = (id: string | undefined) => MAKE_IDEAS.find((m) => m.id === id);

/** Rolls that suit an idea. */
export function rollsForIdea(idea: MakeIdea, rolls: FabricRollListItem[]): FabricRollListItem[] {
  return rolls.filter((r) => suits(idea, r));
}

/** Yards to buy for a number of pieces, rounded up to the next half yard. */
export function yardsFor(yardsPerPiece: number, pieces: number): number {
  // Drop floating-point dust first, or 1.1 × 10 would round up to 11.5.
  const exact = Number((yardsPerPiece * Math.max(1, pieces)).toFixed(4));
  return Math.ceil(exact * 2) / 2;
}
