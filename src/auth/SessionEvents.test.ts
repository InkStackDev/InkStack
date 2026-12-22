import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { sessionEvents, type SessionInvalidReason } from "./SessionEvents";

describe("sessionEvents invalidation suppression", () => {
    const reasons: SessionInvalidReason[] = [];
    const listener = (reason: SessionInvalidReason) => {
        reasons.push(reason);
    };

    beforeEach(() => {
        reasons.length = 0;
        sessionEvents.setSessionInvalidationSuppressed(false);
        sessionEvents.addSessionInvalidatedListener(listener);
    });

    afterEach(() => {
        sessionEvents.removeSessionInvalidatedListener(listener);
        sessionEvents.setSessionInvalidationSuppressed(false);
    });

    it("ignores session-expired events caused by an intentional logout", () => {
        sessionEvents.setSessionInvalidationSuppressed(true);
        sessionEvents.emitSessionInvalidated("expired");

        expect(reasons).toEqual([]);
    });

    it("resumes handling session invalidation after a successful login", () => {
        sessionEvents.setSessionInvalidationSuppressed(true);
        sessionEvents.emitSessionInvalidated("expired");
        sessionEvents.setSessionInvalidationSuppressed(false);
        sessionEvents.emitSessionInvalidated("expired");

        expect(reasons).toEqual(["expired"]);
    });
});
