// The timing run behind docs/search-research.md: finds products by SKU in seeded MOCK data with each
// search method and prints a Markdown table. Run from the package folder:
//   pnpm time:search
// Timings vary by machine and run; compare the rows with one another, not with another machine's.
// The three methods the research compares are timed by the test page's own, tested timing code; this
// script adds the briefing's case-insensitive search, Array.prototype.find and a SKU that is missing.
import { performance } from "node:perf_hooks";
import type { Product } from "../src/types/models.ts";
import { createMockData } from "../src/data/mock.ts";
import { findProductBySKU, linearSearch } from "../src/utils/search.ts";
import { compareSearchMethods, medianDuration, pickLookupSkus } from "../src/page/search-timing.ts";
import type { SearchMethod, SearchMethodTiming } from "../src/page/search-timing.ts";

const seed = 20261118;
const listSizes = [1_000, 10_000, 100_000];
const lookupCount = 1_000;
const timing = { now: () => performance.now(), runs: 7 };
const missingSku = "MOCK-NOT-IN-THE-LIST";

function microseconds(milliseconds: number): string {
  return (milliseconds * 1000).toFixed(2);
}

/** The median time of one lookup of each wanted SKU; the answers are kept, so the work can't be skipped. */
function perLookupMs(wantedSkus: readonly string[], lookUp: (sku: string) => Product | null): number {
  const found: (Product | null)[] = [];
  const runMs = medianDuration(() => {
    found.length = 0;
    for (const sku of wantedSkus) found.push(lookUp(sku));
  }, timing);
  if (found.some((product, index) => product !== null && product.sku !== wantedSkus[index])) {
    throw new Error("A lookup found the wrong product");
  }
  return runMs / wantedSkus.length;
}

function methodTiming(timings: readonly SearchMethodTiming[], method: SearchMethod): SearchMethodTiming {
  const found = timings.find((entry) => entry.method === method);
  if (found === undefined) {
    throw new Error(`No timing for ${method}`);
  }
  return found;
}

function timeOneSize(listSize: number): string {
  const products = createMockData({ seed, itemCount: listSize, shipmentCount: 0 }).products.slice(0, listSize);
  const wantedSkus = pickLookupSkus(products, lookupCount, seed);

  // A SKU stocked in both warehouses is two products, and binary search may land on either, so the
  // methods are compared by the SKU they found.
  const comparison = compareSearchMethods(products, wantedSkus, timing);
  if (!comparison.allAgree) {
    throw new Error("Two methods found different products");
  }
  const linear = methodTiming(comparison.timings, "linear");
  const binary = methodTiming(comparison.timings, "binary");
  const map = methodTiming(comparison.timings, "map");

  const briefing = perLookupMs(wantedSkus, (sku) => findProductBySKU(products, sku));
  const find = perLookupMs(wantedSkus, (sku) => products.find((product) => product.sku === sku) ?? null);
  const missing = perLookupMs(
    wantedSkus.map(() => missingSku),
    () => linearSearch(products, (product) => product.sku === missingSku),
  );

  return (
    `| ${listSize.toLocaleString("en-US")} ` +
    `| ${microseconds(briefing)} ` +
    `| ${microseconds(linear.perLookupMs)} ` +
    `| ${microseconds(find)} ` +
    `| ${microseconds(missing)} ` +
    `| ${microseconds(binary.perLookupMs)} ` +
    `| ${microseconds(binary.preparationMs)} ` +
    `| ${microseconds(map.perLookupMs)} ` +
    `| ${microseconds(map.preparationMs)} ` +
    `| ${comparison.mapBreakEvenLookups ?? "never"} |`
  );
}

console.log(
  `Node ${process.versions.node}, seed ${seed}, ${lookupCount.toLocaleString("en-US")} lookups of ` +
    `SKUs in the list, median of ${timing.runs} runs. Times in microseconds (µs).\n`,
);
console.log(
  "| Products | `findProductBySKU` per lookup | `linearSearch` per lookup | `find` per lookup " +
    "| `linearSearch`, SKU missing | `binarySearchBy` per lookup | Sort once " +
    "| `Map` per lookup | Build `Map` once | Lookups before `Map` wins |",
);
console.log("|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|");
for (const listSize of listSizes) {
  console.log(timeOneSize(listSize));
}
