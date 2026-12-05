"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.FileAgreement = void 0;
/**
 * An agreement among the person's files, as an object: find one with Virtual Cypher, then ask it.
 *
 *   MATCH (x:FileAgreement) WITH x.uri AS u, max(x.readAt) AS at
 *   MATCH (a:FileAgreement {uri: u, readAt: at}) WHERE toLower(a.counterparty) CONTAINS 'tomas' RETURN a
 *
 * then `a.restraint()`, `a.compareRestraint({ other: b })`, `a.isExecuted()`, `a.isInForce({ on })`.
 * Each method works on what the agreement recorded when it was read; none calls a model or a source.
 */
const runtime_types_1 = require("@embabel/runtime-types");
const restraint_1 = require("../lib/restraint");
class FileAgreement extends runtime_types_1.Entity {
    /**
     * This agreement's non-compete as a value: whom it binds, what it forbids, how many months it
     * runs after the engagement (absent when unstated) and where; null when it has none.
     */
    async restraint() {
        return (0, restraint_1.restraintOf)(this);
    }
    /**
     * How this agreement's non-compete compares with `other`'s (another FileAgreement, or its fields):
     * which runs longer and by how many months, which covers more places, the places only one
     * covers, and the reasons in plain sentences. Throws when either has no non-compete.
     */
    async compareRestraint(args) {
        const mine = (0, restraint_1.restraintOf)(this);
        const theirs = (0, restraint_1.restraintOf)(args?.other ?? {});
        if (!mine)
            throw new Error(`${this.title ?? "this agreement"} has no non-compete`);
        if (!theirs)
            throw new Error(`${args?.other?.title ?? "the other agreement"} has no non-compete`);
        return (0, restraint_1.compareRestraints)(mine, theirs, [this.counterparty ?? "this one", args.other.counterparty ?? "the other"]);
    }
    /** Whether the document shows it signed by every party. */
    async isExecuted() {
        return this.executed === "signed";
    }
    /**
     * Whether it is in force on `on` (an ISO date, today when left out): signed, on or after its
     * effective date, and not past its end date. Unknown dates count as not limiting.
     */
    async isInForce(args = {}) {
        const on = args?.on ?? new Date().toISOString().slice(0, 10);
        if (this.executed !== "signed")
            return false;
        if (this.effectiveDate && this.effectiveDate > on)
            return false;
        if (this.endDate && this.endDate < on)
            return false;
        return true;
    }
}
exports.FileAgreement = FileAgreement;
