/*
 * A non-compete as a value: whom it binds, what it forbids, for how long after the engagement, and
 * where. Comparing two is a rule the business states in its own words ("runs longer", "covers more
 * places", "only Tomas's covers the United States"), so it lives here, not in a prompt.
 */
export interface Restraint {
  binds?: string;
  activity?: string;
  /** Months it runs after the engagement ends; undefined when the agreement states none. */
  months?: number;
  territories: string[];
  /** The one-line wording recorded when the agreement was read. */
  text?: string;
}

export interface RestraintComparison {
  /** 'first', 'second', 'same', or 'unknown' when either duration is unstated. */
  longer: "first" | "second" | "same" | "unknown";
  monthsDifference?: number;
  /** 'first', 'second' or 'same', by the number of places covered. */
  wider: "first" | "second" | "same";
  onlyFirst: string[];
  onlySecond: string[];
  shared: string[];
  /** The comparison in plain sentences, naming what decided each part. */
  reasons: string[];
}

const norm = (t: string) => t.trim().toLowerCase().replace(/^the\s+/, "");

/** The restraint an agreement's recorded fields describe, or null when it has none. */
export function restraintOf(a: {
  hasNonCompete?: boolean;
  restraintBinds?: string;
  restraintActivity?: string;
  restraintMonths?: number | string;
  restraintTerritories?: string[] | string;
  nonCompete?: string;
}): Restraint | null {
  if (a.hasNonCompete !== true) return null;
  const months = a.restraintMonths === undefined || a.restraintMonths === null || a.restraintMonths === "" ? undefined : Number(a.restraintMonths);
  const territories = Array.isArray(a.restraintTerritories)
    ? a.restraintTerritories.map(String)
    : typeof a.restraintTerritories === "string" && a.restraintTerritories
      ? a.restraintTerritories.split(/\s*\|\s*|\s*,\s*/)
      : [];
  return {
    binds: a.restraintBinds,
    activity: a.restraintActivity,
    months: Number.isFinite(months) ? months : undefined,
    territories,
    text: a.nonCompete,
  };
}

/** How [first] compares with [second]: duration, breadth of territory, and the places each alone covers. */
export function compareRestraints(first: Restraint, second: Restraint, names: [string, string] = ["the first", "the second"]): RestraintComparison {
  const [a, b] = names;
  const reasons: string[] = [];
  let longer: RestraintComparison["longer"] = "unknown";
  let monthsDifference: number | undefined;
  if (first.months === undefined || second.months === undefined) {
    reasons.push(`${first.months === undefined ? a : b}'s does not say how long it runs, so their durations cannot be compared.`);
  } else {
    monthsDifference = Math.abs(first.months - second.months);
    longer = first.months > second.months ? "first" : second.months > first.months ? "second" : "same";
    reasons.push(longer === "same"
      ? `Both run ${first.months} months after the engagement.`
      : `${longer === "first" ? a : b}'s runs longer: ${Math.max(first.months, second.months)} months against ${Math.min(first.months, second.months)}.`);
  }
  const fs = new Map(first.territories.map((t) => [norm(t), t]));
  const ss = new Map(second.territories.map((t) => [norm(t), t]));
  const onlyFirst = [...fs.keys()].filter((k) => !ss.has(k)).map((k) => fs.get(k) as string);
  const onlySecond = [...ss.keys()].filter((k) => !fs.has(k)).map((k) => ss.get(k) as string);
  const shared = [...fs.keys()].filter((k) => ss.has(k)).map((k) => fs.get(k) as string);
  const wider = fs.size > ss.size ? "first" : ss.size > fs.size ? "second" : "same";
  if (onlyFirst.length) reasons.push(`Only ${a}'s covers ${onlyFirst.join(", ")}.`);
  if (onlySecond.length) reasons.push(`Only ${b}'s covers ${onlySecond.join(", ")}.`);
  if (!onlyFirst.length && !onlySecond.length && shared.length) reasons.push(`Both cover the same places: ${shared.join(", ")}.`);
  return { longer, monthsDifference, wider, onlyFirst, onlySecond, shared, reasons };
}
