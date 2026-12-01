// Tests for src/page/core-cases.ts: the core cases the test page runs live. Each case carries its
// expected result, taken from the briefing or worked out by hand in docs/transformations.md, so this
// file runs the same list the page shows: a case that fails here fails on the page too.
//
// The runner is tested on cases made up here, so a failure, or a function that throws, is reported
// and never hidden.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { coreCases, runCoreCase, runCoreCases } from "../../src/page/core-cases.ts";
import type { CoreCase } from "../../src/page/core-cases.ts";

describe("the core cases", () => {
  test("there are 16, each named once, across the page's five areas", () => {
    assert.equal(coreCases.length, 16);
    assert.equal(new Set(coreCases.map((coreCase) => coreCase.behaviour)).size, 16);
    assert.deepEqual(
      [...new Set(coreCases.map((coreCase) => coreCase.area))],
      ["Search", "Collections", "Carriers", "Reports", "Validation"],
    );
  });

  for (const coreCase of coreCases) {
    test(`${coreCase.area}: ${coreCase.behaviour}`, () => {
      assert.equal(coreCase.run(), coreCase.expected);
    });
  }

  test("the briefing's figures are among them", () => {
    const expectedByCall = new Map(coreCases.map((coreCase) => [coreCase.call, coreCase.expected]));
    // The briefing's sample shipment, worked out by hand in docs/transformations.md.
    assert.equal(expectedByCall.get("calculateShippingCost(sampleShipment, laptop, seur)"), "46.22");
    assert.equal(expectedByCall.get("scoreCarrierForShipment(ups, sampleShipment, laptop)"), "76.4");
    assert.equal(expectedByCall.get("calculateTotalInventoryValue(products)"), "16975");
  });
});

describe("runCoreCase", () => {
  const passing: CoreCase = {
    area: "Search",
    behaviour: "a case that passes",
    call: "one()",
    expected: "1",
    run: () => "1",
  };

  test("a result equal to the expected one passes", () => {
    assert.deepEqual(runCoreCase(passing), { coreCase: passing, actual: "1", passed: true });
  });

  test("a different result fails, and says what it got", () => {
    const failing: CoreCase = { ...passing, behaviour: "a case that fails", run: () => "2" };
    assert.deepEqual(runCoreCase(failing), { coreCase: failing, actual: "2", passed: false });
  });

  test("a function that throws fails with its message, and the runner does not throw", () => {
    const throwing: CoreCase = {
      ...passing,
      behaviour: "a case that throws",
      run: () => {
        throw new Error("broken");
      },
    };
    assert.deepEqual(runCoreCase(throwing), { coreCase: throwing, actual: "threw: broken", passed: false });
  });

  test("runCoreCases runs every case in order", () => {
    const results = runCoreCases([passing, { ...passing, behaviour: "second", run: () => "x" }]);
    assert.deepEqual(
      results.map((result) => [result.coreCase.behaviour, result.passed]),
      [
        ["a case that passes", true],
        ["second", false],
      ],
    );
  });

  test("an empty list gives no results", () => {
    assert.deepEqual(runCoreCases([]), []);
  });
});
