import { describe, expect, it } from "vitest";
import { demoEmail, isMadeUp, personName } from "./demoTeam";
import { summaryFor } from "./followUp";

const WORKSPACE = "cm5k2v9x10000abcd1234wxyz";
const [visitor, alex, jordan] = [demoEmail("visitor", WORKSPACE), demoEmail("alex", WORKSPACE), demoEmail("jordan", WORKSPACE)];

describe("people in a demo", () => {
  it("go by name, and only the teammates are made up", () => {
    expect([visitor, alex, jordan].map((email) => personName(email))).toEqual(["Demo visitor", "Alex", "Jordan"]);
    expect([visitor, alex, jordan].map(isMadeUp)).toEqual([false, true, true]);
    expect(personName(visitor, visitor)).toBe("You");
  });

  it("go by name in a car's history too", () => {
    expect(summaryFor(visitor, `Reassigned from ${alex} to ${visitor}`)).toBe("Reassigned from Alex to you");
    expect(summaryFor(visitor, `Assigned to ${jordan}`)).toBe("Assigned to Jordan");
  });

  it("aren't mixed up with anyone real", () => {
    for (const email of ["alex@north.example", "alex-12345678@north.example", "alex-1234@demo.invalid", "sam-12345678@demo.invalid", "constructor-12345678@demo.invalid", "x@y.co"]) {
      expect(personName(email)).toBe(email);
      expect(isMadeUp(email)).toBe(false);
    }
  });
});
