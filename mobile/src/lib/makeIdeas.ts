import type { FabricRollListItem } from "@/api/types";

/**
 * Things a small buyer can make from a fabric (shirt, panjabi, bedsheet…), shown on the
 * home banner so they can picture what the yards become. Yards are for one adult piece
 * from 58–60 inch wide fabric: a rough guide.
 */
export interface MakeIdea {
  id: string;
  /** Approximate yards for one piece. */
  yards: number;
  /** Matched against a roll's title, fabric type, composition, finish and pattern. */
  match: RegExp;
}

export const MAKE_IDEAS: MakeIdea[] = [
  { id: "shirt", yards: 1.75, match: /cotton|poplin|oxford|chambray|linen|woven|voile|lawn/i },
  { id: "panjabi", yards: 2.5, match: /cotton|linen|khadi|silk|jacquard|dobby|viscose/i },
  { id: "kurti", yards: 2.5, match: /cotton|lawn|viscose|rayon|georgette|chiffon|silk|voile|modal/i },
  { id: "tshirt", yards: 1.25, match: /jersey|knit|single|interlock|modal|spandex|rib|pique/i },
  { id: "jeans", yards: 1.5, match: /denim|twill|chino|gabardine|canvas/i },
  { id: "hoodie", yards: 2, match: /fleece|terry|french|waffle|knit|sweat/i },
  { id: "dress", yards: 3.5, match: /silk|satin|charmeuse|chiffon|georgette|crepe|jacquard|brocade|damask/i },
  { id: "kids", yards: 1, match: /cotton|jersey|knit|organic|muslin|lawn/i },
  { id: "bedsheet", yards: 5, match: /cotton|percale|sateen|organic|muslin|linen/i },
  { id: "curtain", yards: 3, match: /jacquard|damask|brocade|linen|canvas|polyester|velvet|twill/i },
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

/** Whole yards to buy for a number of pieces, rounded up to the next half yard. */
export function yardsFor(idea: MakeIdea, pieces: number): number {
  return Math.ceil(idea.yards * Math.max(1, pieces) * 2) / 2;
}
