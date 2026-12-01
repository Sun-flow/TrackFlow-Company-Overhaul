// The core cases the test page runs live: a few of the package's tests, chosen to show each briefing
// area working and the edge cases that matter most. Each expected result comes from the briefing or a
// hand calculation (docs/transformations.md), never from running the code. tests/page/core-cases.test.ts
// runs this same list, so the page and the suite agree.
import { sampleCarriers, sampleProducts, sampleShipment, sampleWarehouses } from "../data/samples.ts";
import { filterLowStockProducts, sortProductsBy, sortProductsByStock } from "../utils/collections.ts";
import { binarySearchProductByWeight, findProductBySKU } from "../utils/search.ts";
import {
  calculateAverageShipmentDistance,
  calculateShippingCost,
  calculateTotalInventoryValue,
  countProductsByCategory,
  scoreCarrierForShipment,
  selectBestCarrier,
  selectBestEligibleCarrier,
} from "../utils/transformations.ts";
import { validateCarrier, validateProduct, validateShipment } from "../utils/validations.ts";
import type { Carrier, Product } from "../types/models.ts";

/** One case: what it shows, the call as written, the expected result as text, and how to get it. */
export interface CoreCase {
  area: "Search" | "Collections" | "Carriers" | "Reports" | "Validation";
  behaviour: string;
  call: string;
  expected: string;
  run: () => string;
}

/** A case's result: what it returned, as text, and whether that is the expected result. */
export interface CoreCaseResult {
  coreCase: CoreCase;
  actual: string;
  passed: boolean;
}

/** Runs one case. A function that throws fails the case with its message; the runner never throws. */
export function runCoreCase(coreCase: CoreCase): CoreCaseResult {
  let actual: string;
  try {
    actual = coreCase.run();
  } catch (error) {
    actual = `threw: ${error instanceof Error ? error.message : String(error)}`;
  }
  return { coreCase, actual, passed: actual === coreCase.expected };
}

/** Runs every case, in order. */
export function runCoreCases(cases: readonly CoreCase[]): CoreCaseResult[] {
  return cases.map(runCoreCase);
}

function sampleProduct(sku: string): Product {
  const product = sampleProducts.find((candidate) => candidate.sku === sku);
  if (product === undefined) {
    throw new Error(`No sample product ${sku}`);
  }
  return product;
}

function sampleCarrier(name: string): Carrier {
  const carrier = sampleCarriers.find((candidate) => candidate.name === name);
  if (carrier === undefined) {
    throw new Error(`No sample carrier ${name}`);
  }
  return carrier;
}

function skus(products: readonly Product[]): string {
  return products.map((product) => product.sku).join(", ");
}

function pick(selection: { carrier: Carrier; cost: number } | null): string {
  return selection === null ? "null" : `${selection.carrier.name}, ${selection.cost}`;
}

/** The sample products sorted by weight, ascending: the perfume (0.3), the shoes (0.8), the laptop (2.3). */
function byWeight(): Product[] {
  return sortProductsBy(sampleProducts, [{ field: "weightKg", order: "asc" }]);
}

export const coreCases: readonly CoreCase[] = [
  {
    area: "Search",
    behaviour: "Finds a SKU typed in any case",
    call: 'findProductBySKU(products, "shoe-blk-42")',
    expected: "SHOE-BLK-42",
    run: () => findProductBySKU(sampleProducts, "shoe-blk-42")?.sku ?? "null",
  },
  {
    area: "Search",
    behaviour: "Returns null for a SKU no product has",
    call: 'findProductBySKU(products, "NOT-A-SKU")',
    expected: "null",
    run: () => String(findProductBySKU(sampleProducts, "NOT-A-SKU")),
  },
  {
    area: "Search",
    behaviour: "Binary search finds the laptop by its weight",
    call: "binarySearchProductByWeight(byWeight, 2.3)",
    expected: "2",
    run: () => String(binarySearchProductByWeight(byWeight(), 2.3)),
  },
  {
    area: "Search",
    behaviour: "Binary search returns -1 when no weight matches",
    call: "binarySearchProductByWeight(byWeight, 1)",
    expected: "-1",
    run: () => String(binarySearchProductByWeight(byWeight(), 1)),
  },
  {
    area: "Collections",
    behaviour: "Sorting returns a new list and leaves the stored one alone",
    call: 'sortProductsByStock(products, "desc")',
    expected: "PERFUME-COCO-50 first, input unchanged",
    run: () => {
      const before = skus(sampleProducts);
      const sorted = sortProductsByStock(sampleProducts, "desc");
      const unchanged = skus(sampleProducts) === before ? "input unchanged" : "input changed";
      return `${sorted[0]?.sku ?? "nothing"} first, ${unchanged}`;
    },
  },
  {
    area: "Collections",
    behaviour: "Low stock means stock at or below the minimum",
    call: "filterLowStockProducts(products)",
    expected: "LAPTOP-DELL-15",
    run: () => skus(filterLowStockProducts(sampleProducts)),
  },
  {
    area: "Carriers",
    behaviour: "SEUR's cost for the sample shipment",
    call: "calculateShippingCost(sampleShipment, laptop, seur)",
    expected: "46.22",
    run: () => String(calculateShippingCost(sampleShipment, sampleProduct("LAPTOP-DELL-15"), sampleCarrier("SEUR"))),
  },
  {
    area: "Carriers",
    behaviour: "UPS scores 76.4, though it doesn't deliver in Spain",
    call: "scoreCarrierForShipment(ups, sampleShipment, laptop)",
    expected: "76.4",
    run: () => String(scoreCarrierForShipment(sampleCarrier("UPS"), sampleShipment, sampleProduct("LAPTOP-DELL-15"))),
  },
  {
    area: "Carriers",
    behaviour: "The briefing's rule picks UPS, as written",
    call: "selectBestCarrier(carriers, sampleShipment, laptop)",
    expected: "UPS, 30.89",
    run: () => pick(selectBestCarrier(sampleCarriers, sampleShipment, sampleProduct("LAPTOP-DELL-15"))),
  },
  {
    area: "Carriers",
    behaviour: "With must-haves, SEUR is picked instead",
    call: "selectBestEligibleCarrier(carriers, sampleShipment, laptop, warehouses)",
    expected: "SEUR, 46.22",
    run: () =>
      pick(selectBestEligibleCarrier(sampleCarriers, sampleShipment, sampleProduct("LAPTOP-DELL-15"), sampleWarehouses)),
  },
  {
    area: "Reports",
    behaviour: "Inventory value: 45 × 35 + 8 × 650 + 120 × 85",
    call: "calculateTotalInventoryValue(products)",
    expected: "16975",
    run: () => String(calculateTotalInventoryValue(sampleProducts)),
  },
  {
    area: "Reports",
    behaviour: "An empty list still lists every category",
    call: "countProductsByCategory([])",
    expected: "5 categories, all 0",
    run: () => {
      const counts = Object.values(countProductsByCategory([]));
      return `${counts.length} categories, ${counts.every((count) => count === 0) ? "all 0" : "not all 0"}`;
    },
  },
  {
    area: "Reports",
    behaviour: "The average distance of no shipments is 0",
    call: "calculateAverageShipmentDistance([])",
    expected: "0",
    run: () => String(calculateAverageShipmentDistance([])),
  },
  {
    area: "Validation",
    behaviour: "A product weighing 0 kg is rejected",
    call: "validateProduct({ ...shoes, weightKg: 0 })",
    expected: "valid: false",
    run: () => `valid: ${validateProduct({ ...sampleProduct("SHOE-BLK-42"), weightKg: 0 }).valid}`,
  },
  {
    area: "Validation",
    behaviour: "An on-time rate of 120% is rejected",
    call: "validateCarrier({ ...ups, onTimeRate: 120 })",
    expected: "valid: false",
    run: () => `valid: ${validateCarrier({ ...sampleCarrier("UPS"), onTimeRate: 120 }).valid}`,
  },
  {
    area: "Validation",
    behaviour: "The briefing's seven sample records are all valid",
    call: "validateProduct, validateShipment, validateCarrier",
    expected: "7 of 7 valid",
    run: () => {
      const results = [
        ...sampleProducts.map(validateProduct),
        validateShipment(sampleShipment),
        ...sampleCarriers.map(validateCarrier),
      ];
      return `${results.filter((result) => result.valid).length} of ${results.length} valid`;
    },
  },
];
