"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.restraintOf = restraintOf;
exports.compareRestraints = compareRestraints;
const norm = (t) => t.trim().toLowerCase().replace(/^the\s+/, "");
/** The restraint an agreement's recorded fields describe, or null when it has none. */
function restraintOf(a) {
    if (a.hasNonCompete !== true)
        return null;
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
function compareRestraints(first, second, names = ["the first", "the second"]) {
    const [a, b] = names;
    const reasons = [];
    let longer = "unknown";
    let monthsDifference;
    if (first.months === undefined || second.months === undefined) {
        reasons.push(`${first.months === undefined ? a : b}'s does not say how long it runs, so their durations cannot be compared.`);
    }
    else {
        monthsDifference = Math.abs(first.months - second.months);
        longer = first.months > second.months ? "first" : second.months > first.months ? "second" : "same";
        reasons.push(longer === "same"
            ? `Both run ${first.months} months after the engagement.`
            : `${longer === "first" ? a : b}'s runs longer: ${Math.max(first.months, second.months)} months against ${Math.min(first.months, second.months)}.`);
    }
    const fs = new Map(first.territories.map((t) => [norm(t), t]));
    const ss = new Map(second.territories.map((t) => [norm(t), t]));
    const onlyFirst = [...fs.keys()].filter((k) => !ss.has(k)).map((k) => fs.get(k));
    const onlySecond = [...ss.keys()].filter((k) => !fs.has(k)).map((k) => ss.get(k));
    const shared = [...fs.keys()].filter((k) => ss.has(k)).map((k) => fs.get(k));
    const wider = fs.size > ss.size ? "first" : ss.size > fs.size ? "second" : "same";
    if (onlyFirst.length)
        reasons.push(`Only ${a}'s covers ${onlyFirst.join(", ")}.`);
    if (onlySecond.length)
        reasons.push(`Only ${b}'s covers ${onlySecond.join(", ")}.`);
    if (!onlyFirst.length && !onlySecond.length && shared.length)
        reasons.push(`Both cover the same places: ${shared.join(", ")}.`);
    return { longer, monthsDifference, wider, onlyFirst, onlySecond, shared, reasons };
}
