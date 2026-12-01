// Edge cases the mutation check found no test pinning (docs/mutation-check.md, "Behaviour no test
// pins yet"). The code was right in each; these tests make a change to it fail. Expected values come
// from docs/validation-rules.md and docs/transformations.md, the doc comments of the functions, or a
// hand calculation written beside the test, never from running the code.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import type { MovementRecord, Product, Shipment } from "../src/types/models.ts";
import { sampleCarriers, sampleProducts, sampleShipment, sampleWarehouses } from "../src/data/samples.ts";
import { roundToTwoDecimals } from "../src/utils/numbers.ts";
import {
  carrierShape,
  checkShape,
  cleanAcceptsPriority,
  parseDate,
  productShape,
  shipmentShape,
  validateMovementRecord,
  validateProductList,
  validateProductStrict,
  validateShipmentStrict,
} from "../src/utils/validations.ts";

const [shoes] = sampleProducts;
const [ups] = sampleCarriers;
if (shoes === undefined || ups === undefined) {
  throw new Error("The briefing's samples are missing");
}

function shipmentTo(country: Shipment["destination"]["country"], postalCode: string): Shipment {
  return { ...sampleShipment, destination: { ...sampleShipment.destination, country, postalCode } };
}

describe("roundToTwoDecimals at 10 trillion and up", () => {
  // transformations.md, "Rounding": from 10 trillion (1e13) up, the amount comes back as it is.
  // 1e13 + 0.125 is exact in a double (47 bits). Were it rounded, its 15 digits would be
  // 1.00000000000001e13, giving 10000000000000.1, so a result of exactly 1e13 + 0.125 shows it was not.
  test("an amount above 10 trillion comes back as it is", () => {
    assert.equal(roundToTwoDecimals(1e13 + 0.125), 1e13 + 0.125);
  });

  test("so does a negative one, by its size", () => {
    assert.equal(roundToTwoDecimals(-(1e13 + 0.125)), -(1e13 + 0.125));
  });
});

describe("postal codes are matched whole", () => {
  // validation-rules.md: the US pattern is ^\d{5}(-\d{4})?$ and Spain's ^(0[1-9]|[1-4]\d|5[0-2])\d{3}$,
  // so anything before or after the code fails.
  const us = "destination.postalCode must be a US ZIP code, 5 digits or 5 digits, a hyphen and 4 more";
  const spain = "destination.postalCode must be a Spanish postal code, 5 digits starting 01 to 52";

  for (const [country, code, message] of [
    ["United States", "x12345", us],
    ["United States", "12345x", us],
    ["Spain", "x28001", spain],
    ["Spain", "28001x", spain],
  ] as const) {
    test(`${country}: ${JSON.stringify(code)} is rejected`, () => {
      const result = validateShipmentStrict(shipmentTo(country, code));
      assert.ok(result.errors.includes(`${message} (got ${JSON.stringify(code)})`), result.errors.join("\n"));
    });
  }
});

describe("the strict product rules name each field", () => {
  test("a negative minStockThreshold gives its own message", () => {
    // validation-rules.md, rule 5: `minStockThreshold must be >= 0 (got X)`.
    assert.deepEqual(validateProductStrict({ ...shoes, minStockThreshold: -1 }).errors, [
      "minStockThreshold must be >= 0 (got -1)",
    ]);
  });
});

describe("how a message quotes a value", () => {
  // The value formatter's doc comment: anything but a number or a Date is written as JSON or, failing
  // that, as text. A big integer can't be written as JSON, and `undefined` has no JSON form.
  const categories = '"Fashion", "Electronics", "Cosmetics", "Home", "Other"';

  test("a big integer is written as text", () => {
    const product = { ...shoes, category: 10n } as unknown as Product;
    assert.deepEqual(validateProductStrict(product).errors, [`category must be one of ${categories} (got 10)`]);
  });

  test("undefined is written as text", () => {
    const product = { ...shoes, category: undefined } as unknown as Product;
    assert.deepEqual(validateProductStrict(product).errors, [
      `category must be one of ${categories} (got undefined)`,
    ]);
  });

  test("a list of one known warehouse names it without an 'or'", () => {
    // validation-rules.md, stored movements: `stockRecordId must end in a known warehouse id, -WH-LA or
    // -WH-ZGZ (got "...")`; with Los Angeles alone the list is just "-WH-LA".
    const losAngeles = sampleWarehouses.filter((warehouse) => warehouse.warehouseId === "WH-LA");
    const record: MovementRecord = {
      movementId: "MV-1",
      stockRecordId: "SHOE-BLK-42-WH-ZGZ",
      direction: "In",
      shipmentId: null,
      type: "Inbound",
      quantity: 5,
      reason: "Restock",
      timestamp: new Date("2024-03-15T00:00:00Z"),
    };
    assert.deepEqual(validateMovementRecord(record, losAngeles).errors, [
      'stockRecordId must end in a known warehouse id, -WH-LA (got "SHOE-BLK-42-WH-ZGZ")',
    ]);
  });

  test("a list of three known warehouses joins the first two with a comma", () => {
    // The same message with three warehouses: "-A, -B or -C". The third is MOCK, made up for this test.
    const mockWarehouse = { warehouseId: "WH-MOCK", name: "Los Angeles", country: "United States" } as const;
    const record: MovementRecord = {
      movementId: "MV-1",
      stockRecordId: "SHOE-BLK-42-WH-NYC",
      direction: "In",
      shipmentId: null,
      type: "Inbound",
      quantity: 5,
      reason: "Restock",
      timestamp: new Date("2024-03-15T00:00:00Z"),
    };
    assert.deepEqual(validateMovementRecord(record, [...sampleWarehouses, mockWarehouse]).errors, [
      'stockRecordId must end in a known warehouse id, -WH-LA, -WH-ZGZ or -WH-MOCK (got "SHOE-BLK-42-WH-NYC")',
    ]);
  });

  // describeKind's doc comment: `null`, `text "5"`, `number 5`, `a list`, `a Date`, `an object`; a
  // true or false as itself, a big integer as a number and anything else by its type.
  for (const [label, value, got] of [
    ["true or false", true, "true"],
    ["a big integer", 5n, "number 5"],
    ["a function", () => 1, "a function"],
  ] as const) {
    test(`a shape error describes ${label} as ${JSON.stringify(got)}`, () => {
      const check = checkShape({ ...shoes, weightKg: value }, productShape, "product");
      assert.deepEqual(check.errors, [`weightKg must be a number (got ${got})`]);
    });
  }
});

describe("the shape check", () => {
  // validation-rules.md, "Untyped input": a field of the wrong kind is an error naming the kind wanted.
  test("a nested field that is text, not an object", () => {
    const check = checkShape({ ...sampleShipment, destination: "Madrid" }, shipmentShape, "shipment");
    assert.deepEqual(check.errors, ['destination must be an object (got text "Madrid")']);
  });

  test("a nested field that is a list", () => {
    const check = checkShape({ ...sampleShipment, destination: ["Madrid"] }, shipmentShape, "shipment");
    assert.deepEqual(check.errors, ["destination must be an object (got a list)"]);
  });

  test("a nested field that is a Date", () => {
    const check = checkShape({ ...sampleShipment, destination: new Date(0) }, shipmentShape, "shipment");
    assert.deepEqual(check.errors, ["destination must be an object (got a Date)"]);
  });

  test("a list where text is wanted", () => {
    const check = checkShape({ ...shoes, sku: ["SHOE-BLK-42"] }, productShape, "product");
    assert.deepEqual(check.errors, ["sku must be text (got a list)"]);
  });

  test("a shipment's carrier may be null but must otherwise be text", () => {
    assert.deepEqual(checkShape({ ...sampleShipment, carrier: null }, shipmentShape, "shipment").errors, []);
    assert.deepEqual(checkShape({ ...sampleShipment, carrier: 5 }, shipmentShape, "shipment").errors, [
      "carrier must be text (got number 5)",
    ]);
  });

  test("a carrier's name must be text", () => {
    assert.deepEqual(checkShape({ ...ups, name: 5 }, carrierShape, "carrier").errors, [
      "name must be text (got number 5)",
    ]);
  });
});

describe("cleanAcceptsPriority with a priority listed three times", () => {
  test("keeps it once and says the repeats were dropped", () => {
    // validation-rules.md: `acceptsPriority listed "Express" 2 times, so the repeat was dropped`; with
    // three, two repeats go, so the plural.
    assert.deepEqual(cleanAcceptsPriority(["Express", "Express", "Express"]), {
      value: ["Express"],
      warnings: ['acceptsPriority listed "Express" 3 times, so the repeats were dropped'],
    });
  });
});

describe("parseDate", () => {
  const otherText = (raw: string): string =>
    `date must be ISO 8601 text such as "2024-03-15" or "2024-03-15T10:30:00Z" (got ${JSON.stringify(raw)})`;

  // validation-rules.md, "Other text": anything before or after the ISO date makes it other text.
  for (const raw of ["x2024-03-15", "2024-03-15x"]) {
    test(`${JSON.stringify(raw)} is not ISO 8601 text`, () => {
      assert.deepEqual(parseDate(raw), { date: null, error: otherText(raw) });
    });
  }

  // The edges of each range are real dates: a day is midnight UTC, and a time with Z is that UTC time.
  for (const [raw, utc] of [
    ["2024-01-31", Date.UTC(2024, 0, 31)],
    ["2024-12-31", Date.UTC(2024, 11, 31)],
    ["2024-03-01", Date.UTC(2024, 2, 1)],
    ["2024-03-15T23:59:59Z", Date.UTC(2024, 2, 15, 23, 59, 59)],
    ["2024-03-15T00:00:00Z", Date.UTC(2024, 2, 15, 0, 0, 0)],
  ] as const) {
    test(`${raw} is read`, () => {
      const parsed = parseDate(raw);
      assert.equal(parsed.error, null);
      assert.equal(parsed.date?.getTime(), utc);
    });
  }
});

describe("validateProductList: one SKU in two warehouses", () => {
  // validation-rules.md, lists: one SKU's products must agree on what its item stores once, and be
  // discontinued in both warehouses or in neither.
  const inZaragoza: Product = { ...shoes, warehouse: "Zaragoza" };

  for (const [field, change, message] of [
    ["category", { category: "Other" }, 'SHOE-BLK-42 has category "Fashion" in Los Angeles and "Other" in Zaragoza'],
    ["weightKg", { weightKg: 0.9 }, "SHOE-BLK-42 has weightKg 0.8 in Los Angeles and 0.9 in Zaragoza"],
    ["isFragile", { isFragile: true }, "SHOE-BLK-42 has isFragile false in Los Angeles and true in Zaragoza"],
  ] as const) {
    test(`a different ${field} is an error`, () => {
      const result = validateProductList([shoes, { ...inZaragoza, ...change }]);
      assert.deepEqual(result.errors, [message]);
    });
  }

  test("discontinued in the second warehouse only", () => {
    const result = validateProductList([shoes, { ...inZaragoza, status: "Discontinued" }]);
    assert.deepEqual(result.errors, ["SHOE-BLK-42 is discontinued in Zaragoza but not in Los Angeles"]);
  });

  test("discontinued in the first warehouse only", () => {
    const result = validateProductList([{ ...shoes, status: "Discontinued" }, inZaragoza]);
    assert.deepEqual(result.errors, ["SHOE-BLK-42 is discontinued in Los Angeles but not in Zaragoza"]);
  });

  test("a SKU listed twice in one warehouse is one error, even when the copies differ", () => {
    // The copy is the repeat, not a second warehouse, so it is not compared with the first.
    const result = validateProductList([shoes, { ...shoes, weightKg: 0.9 }]);
    assert.deepEqual(result.errors, ["SHOE-BLK-42 in Los Angeles is listed 2 times"]);
  });
});
