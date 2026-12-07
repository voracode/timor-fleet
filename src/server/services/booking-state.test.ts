import { describe, expect, it } from "vitest";
import type { BookingStatus } from "@/generated/prisma/client";
import type { Actor } from "../actor";
import { TRANSITIONS, assertApiTransitionAllowed, canTransition, isActorAllowed, isTerminal } from "./booking-state";

const STATUSES = Object.keys(TRANSITIONS) as BookingStatus[];

describe("transition table", () => {
  it("allows exactly the specified moves and nothing else (full 7×7 matrix)", () => {
    const expected = new Set([
      "PENDING_PAYMENT>WAITING_VERIFICATION",
      "PENDING_PAYMENT>CONFIRMED",
      "PENDING_PAYMENT>CANCELLED",
      "PENDING_PAYMENT>EXPIRED",
      "WAITING_VERIFICATION>CONFIRMED",
      "WAITING_VERIFICATION>CANCELLED",
      "CONFIRMED>ONGOING",
      "CONFIRMED>CANCELLED",
      "ONGOING>COMPLETED",
    ]);
    for (const from of STATUSES) {
      for (const to of STATUSES) {
        expect(canTransition(from, to), `${from} → ${to}`).toBe(expected.has(`${from}>${to}`));
      }
    }
  });

  it("COMPLETED, CANCELLED and EXPIRED are terminal", () => {
    expect(STATUSES.filter(isTerminal).sort()).toEqual(["CANCELLED", "COMPLETED", "EXPIRED"]);
  });

  it("the happy path is a straight line", () => {
    const path: BookingStatus[] = ["PENDING_PAYMENT", "WAITING_VERIFICATION", "CONFIRMED", "ONGOING", "COMPLETED"];
    for (let i = 0; i < path.length - 1; i++) expect(canTransition(path[i]!, path[i + 1]!)).toBe(true);
  });

  it("cannot skip ahead or go backwards", () => {
    expect(canTransition("PENDING_PAYMENT", "ONGOING")).toBe(false);
    expect(canTransition("CONFIRMED", "PENDING_PAYMENT")).toBe(false);
    expect(canTransition("ONGOING", "CANCELLED")).toBe(false);
    expect(canTransition("COMPLETED", "ONGOING")).toBe(false);
  });
});

describe("who may do what", () => {
  const booking = { customerId: "cust-1", driverId: "drv-1" };
  const user = (role: "CUSTOMER" | "ADMIN" | "DRIVER" | "OWNER", id: string): Actor => ({ kind: "user", id, role });
  const system: Actor = { kind: "system", source: "test" };

  it("only the booking's customer may cancel as a customer", () => {
    expect(isActorAllowed(user("CUSTOMER", "cust-1"), booking, "CONFIRMED", "CANCELLED")).toBe(true);
    expect(isActorAllowed(user("CUSTOMER", "cust-2"), booking, "CONFIRMED", "CANCELLED")).toBe(false);
  });

  it("customers can never confirm, start or complete", () => {
    for (const [from, to] of [["PENDING_PAYMENT", "CONFIRMED"], ["CONFIRMED", "ONGOING"], ["ONGOING", "COMPLETED"]] as const) {
      expect(isActorAllowed(user("CUSTOMER", "cust-1"), booking, from, to)).toBe(false);
    }
  });

  it("only the ASSIGNED driver may start/complete; other drivers may not", () => {
    expect(isActorAllowed(user("DRIVER", "drv-1"), booking, "CONFIRMED", "ONGOING")).toBe(true);
    expect(isActorAllowed(user("DRIVER", "drv-1"), booking, "ONGOING", "COMPLETED")).toBe(true);
    expect(isActorAllowed(user("DRIVER", "drv-2"), booking, "CONFIRMED", "ONGOING")).toBe(false);
    expect(isActorAllowed(user("DRIVER", "drv-1"), booking, "CONFIRMED", "CANCELLED")).toBe(false);
  });

  it("expiry is system-only; payment confirmation is staff or system", () => {
    expect(isActorAllowed(system, booking, "PENDING_PAYMENT", "EXPIRED")).toBe(true);
    expect(isActorAllowed(user("OWNER", "o"), booking, "PENDING_PAYMENT", "EXPIRED")).toBe(false);
    expect(isActorAllowed(system, booking, "PENDING_PAYMENT", "CONFIRMED")).toBe(true);
    expect(isActorAllowed(user("ADMIN", "a"), booking, "WAITING_VERIFICATION", "CONFIRMED")).toBe(true);
  });

  it("the public API narrows what each role may even ask for", () => {
    expect(() => assertApiTransitionAllowed(user("CUSTOMER", "c"), "CANCELLED")).not.toThrow();
    expect(() => assertApiTransitionAllowed(user("CUSTOMER", "c"), "CONFIRMED")).toThrow();
    expect(() => assertApiTransitionAllowed(user("DRIVER", "d"), "ONGOING")).not.toThrow();
    expect(() => assertApiTransitionAllowed(user("DRIVER", "d"), "CANCELLED")).toThrow();
    expect(() => assertApiTransitionAllowed(user("ADMIN", "a"), "EXPIRED")).toThrow(); // expiry is automatic
    expect(() => assertApiTransitionAllowed(user("ADMIN", "a"), "CONFIRMED")).not.toThrow();
  });
});
