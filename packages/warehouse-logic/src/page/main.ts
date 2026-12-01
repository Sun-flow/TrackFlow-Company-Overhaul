// The test page's script: wires each section of src/index.html to the package's functions. Every
// figure on the page comes from a call to them; the page only formats it. Each result says which
// functions it ran, as they would be written.
import { createMockData } from "../data/mock.ts";
import { sampleCarriers, sampleProducts, sampleShipment, sampleWarehouses } from "../data/samples.ts";
import {
  countries,
  movementTypes,
  productCategories,
  shipmentPriorities,
  warehouseLocations,
} from "../types/models.ts";
import type { Carrier, MovementRecord, Product, Shipment, StockRecord, Warehouse } from "../types/models.ts";
import { filterLowStockProducts, sortCarriersByReliability, sortProductsBy } from "../utils/collections.ts";
import type { SortKey } from "../utils/collections.ts";
import { binarySearchProductByWeight, findProductBySKU, findShipmentById } from "../utils/search.ts";
import {
  calculateAverageShipmentDistance,
  calculateCarrierScoreBreakdown,
  calculateMovementTotals,
  calculateShippingCost,
  calculateTotalInventoryValue,
  carrierOperatesInCountry,
  countProductsByCategory,
  findLongestShipment,
  findShipmentOriginCountry,
  findTopCarriers,
  groupShipmentsByStatus,
  isCarrierEligibleForShipment,
  scoreCarrierForShipment,
  selectBestCarrier,
  selectBestEligibleCarrier,
  summarizeWarehouses,
} from "../utils/transformations.ts";
import type { CarrierScoreBreakdown } from "../utils/transformations.ts";
import {
  carrierShape,
  checkShape,
  isOneOf,
  productShape,
  shipmentShape,
  validateCarrier,
  validateCarrierInput,
  validateProduct,
  validateProductInput,
  validateShipment,
  validateShipmentInput,
} from "../utils/validations.ts";
import type { FieldShape, InputValidationResult, ValidationResult } from "../utils/validations.ts";
import { coreCases, runCoreCases } from "./core-cases.ts";
import { byId, calls, element, fillSelect, note, pill, show, table } from "./dom.ts";
import type { Child, Tone } from "./dom.ts";
import { runProductQuery } from "./product-query.ts";
import { parseRecordInput } from "./record-input.ts";
import type { ParsedRecord } from "./record-input.ts";
import { compareSearchMethods, pickLookupSkus } from "./search-timing.ts";

// ---------------------------------------------------------------------------------------------------
// Formatting
// ---------------------------------------------------------------------------------------------------

const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const plain = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

function money(value: number): string {
  return Number.isFinite(value) ? dollars.format(value) : String(value);
}

function figure(value: number): string {
  return Number.isFinite(value) ? plain.format(value) : String(value);
}

function plural(count: number, word: string): string {
  return `${figure(count)} ${word}${count === 1 ? "" : "s"}`;
}

const statusTones: Record<Product["status"], Tone> = {
  Active: "good",
  "Low stock": "warn",
  "Out of stock": "bad",
  Discontinued: "muted",
};

// ---------------------------------------------------------------------------------------------------
// The data the page runs on: the briefing's samples, or seeded mock data made on first use
// ---------------------------------------------------------------------------------------------------

const seed = 20261118;

interface StoredMovements {
  movementRecords: MovementRecord[];
  stockRecords: StockRecord[];
  warehouses: Warehouse[];
}

interface PageData {
  name: "samples" | "mock";
  products: Product[];
  shipments: Shipment[];
  movements: StoredMovements | null; // Only stored records have a direction, and the samples have none
}

const samples: PageData = { name: "samples", products: sampleProducts, shipments: [sampleShipment], movements: null };
let mock: PageData | null = null;
let data: PageData = samples;

function mockData(): PageData {
  if (mock === null) {
    const made = createMockData({ seed, itemCount: 200, shipmentCount: 500, movementCount: 300 });
    mock = {
      name: "mock",
      products: made.products,
      shipments: made.shipments,
      movements: { movementRecords: made.movementRecords, stockRecords: made.stockRecords, warehouses: made.warehouses },
    };
  }
  return mock;
}

// ---------------------------------------------------------------------------------------------------
// Inventory: filter and sort, then the three searches
// ---------------------------------------------------------------------------------------------------

const sortChoices: Record<string, SortKey<Product> | null> = {
  none: null,
  "stock-desc": { field: "stockQuantity", order: "desc" },
  "stock-asc": { field: "stockQuantity", order: "asc" },
  "weight-asc": { field: "weightKg", order: "asc" },
  "cost-desc": { field: "unitCostUSD", order: "desc" },
  "name-asc": { field: "name", order: "asc" },
};
const shownRows = 12;

function renderInventory(): void {
  const warehouse = byId<HTMLSelectElement>("inventory-warehouse").value;
  const category = byId<HTMLSelectElement>("inventory-category").value;
  const result = runProductQuery(data.products, {
    warehouse: isOneOf(warehouse, warehouseLocations) ? warehouse : null,
    category: isOneOf(category, productCategories) ? category : null,
    lowStockOnly: byId<HTMLInputElement>("inventory-low").checked,
    sort: sortChoices[byId<HTMLSelectElement>("inventory-sort").value] ?? null,
  });
  const shown = result.products.slice(0, shownRows);
  byId("inventory-count").textContent = `${figure(result.products.length)} of ${plural(data.products.length, "product")}`;
  show(byId("inventory-output"), [
    shown.length === 0
      ? note("No product matches.")
      : table(
          "Products",
          ["SKU", "Product", "Warehouse", "Stock", "Minimum", "Unit cost", "Status"],
          shown.map((product) => [
            element("span", "font-mono text-xs", [product.sku]),
            product.name,
            product.warehouse,
            figure(product.stockQuantity),
            figure(product.minStockThreshold),
            money(product.unitCostUSD),
            pill(product.status, statusTones[product.status]),
          ]),
          [3, 4, 5],
        ),
    result.products.length > shown.length
      ? note(`Showing the first ${shown.length}. Every function ran on all ${figure(result.products.length)}.`)
      : null,
    result.calls.length > 0 ? calls(result.calls) : note("No filter or sort: every product, in stored order."),
  ]);
}

function found(strong: string, rest: string): HTMLElement {
  return element("p", "text-sm", [element("strong", "", [strong]), ` ${rest}`]);
}

function notFound(text: string): HTMLElement {
  return element("p", "text-sm text-slate-700", [text]);
}

function renderLookups(): void {
  const sku = byId<HTMLInputElement>("lookup-sku").value;
  const product = findProductBySKU(data.products, sku);
  show(byId("lookup-sku-output"), [
    product === null
      ? notFound("null: no product has this SKU")
      : found(product.sku, `${product.name}, ${figure(product.stockQuantity)} in ${product.warehouse}`),
    calls([`findProductBySKU(products, ${JSON.stringify(sku)})`]),
  ]);

  const id = byId<HTMLInputElement>("lookup-shipment").value;
  const shipment = findShipmentById(data.shipments, id);
  show(byId("lookup-shipment-output"), [
    shipment === null
      ? notFound("null: no shipment has this id")
      : found(shipment.id, `${shipment.origin} to ${shipment.destination.city}, ${shipment.status}`),
    calls([`findShipmentById(shipments, ${JSON.stringify(id)})`]),
  ]);

  const weight = Number.parseFloat(byId<HTMLInputElement>("lookup-weight").value);
  const byWeight = sortProductsBy(data.products, [{ field: "weightKg", order: "asc" }]);
  const index = binarySearchProductByWeight(byWeight, weight);
  const atIndex = byWeight[index];
  show(byId("lookup-weight-output"), [
    atIndex === undefined
      ? notFound("-1: no product weighs exactly this")
      : found(`Index ${index}`, `${atIndex.sku}, ${figure(atIndex.weightKg)} kg`),
    calls([
      'sortProductsBy(products, [{ field: "weightKg", order: "asc" }])',
      `binarySearchProductByWeight(byWeight, ${Number.isNaN(weight) ? "NaN" : weight})`,
    ]),
  ]);
}

function setLookupDefaults(): void {
  const first = data.products[0];
  const onSamples = data.name === "samples";
  byId<HTMLInputElement>("lookup-sku").value = onSamples ? "laptop-dell-15" : (first?.sku.toLowerCase() ?? "");
  byId<HTMLInputElement>("lookup-shipment").value = data.shipments[0]?.id ?? "";
  byId<HTMLInputElement>("lookup-weight").value = onSamples ? "2.3" : String(first?.weightKg ?? "");
}

// ---------------------------------------------------------------------------------------------------
// Carrier choice: the briefing's pick beside the pick with must-haves, and each carrier's points
// ---------------------------------------------------------------------------------------------------

type MustHave = Exclude<keyof CarrierScoreBreakdown, "reliability">;

const misses: Record<MustHave, (shipment: Shipment) => string> = {
  operatesInCountry: (shipment) => `doesn't operate in ${shipment.destination.country}`,
  canCarryWeight: () => "can't carry the weight",
  acceptsPriority: (shipment) => `doesn't take ${shipment.priority} shipments`,
  handlesFragile: () => "can't handle fragile goods",
};

function carrierProduct(): Product {
  const chosen = sampleProducts[Number(byId<HTMLSelectElement>("carrier-product").value)];
  return chosen ?? sampleProducts[1] ?? sampleProducts[0]!;
}

function carrierShipment(product: Product): Shipment {
  const country = byId<HTMLSelectElement>("carrier-country").value;
  const priority = byId<HTMLSelectElement>("carrier-priority").value;
  return {
    ...sampleShipment,
    sku: product.sku,
    origin: product.warehouse,
    quantity: Number.parseFloat(byId<HTMLInputElement>("carrier-quantity").value),
    priority: isOneOf(priority, shipmentPriorities) ? priority : sampleShipment.priority,
    destination: {
      ...sampleShipment.destination,
      country: isOneOf(country, countries) ? country : sampleShipment.destination.country,
      distanceKm: Number.parseFloat(byId<HTMLInputElement>("carrier-distance").value),
    },
  };
}

function verdict(
  title: string,
  call: string,
  selection: { carrier: { name: string }; score: number; cost: number } | null,
  problems: readonly string[],
): HTMLElement {
  const border = selection === null ? "border-slate-200" : problems.length > 0 ? "border-amber-400" : "border-emerald-400";
  return element("article", `grid content-start gap-1.5 rounded-lg border bg-slate-50 p-4 ${border}`, [
    element("p", "text-xs font-bold tracking-wider text-slate-700 uppercase", [title]),
    element("p", "text-2xl font-extrabold tracking-tight", [selection === null ? "No carrier" : selection.carrier.name]),
    selection === null
      ? note("null: no carrier qualifies")
      : element("p", "flex gap-4 font-semibold tabular-nums", [
          element("span", "", [money(selection.cost)]),
          element("span", "", [`score ${figure(selection.score)}`]),
        ]),
    selection !== null && problems.length > 0
      ? element("p", "rounded-md bg-amber-100 px-2.5 py-1.5 text-sm font-semibold text-amber-900", [
          `${selection.carrier.name} ${problems.join(" and ")}.`,
        ])
      : null,
    calls([call]),
  ]);
}

/** What the carrier misses: the scored rules it gets no points for, and the origin's country, which no rule scores. */
function missedMustHaves(carrier: Carrier, shipment: Shipment, product: Product): string[] {
  const breakdown = calculateCarrierScoreBreakdown(carrier, shipment, product);
  const missed = (Object.keys(misses) as MustHave[])
    .filter((rule) => breakdown[rule] === 0)
    .map((rule) => misses[rule](shipment));
  const origin = findShipmentOriginCountry(shipment, sampleWarehouses);
  if (origin !== null && origin !== shipment.destination.country && !carrierOperatesInCountry(carrier, origin)) {
    missed.unshift(`doesn't operate in ${origin}, where the shipment starts`);
  }
  return missed;
}

function points(value: number): Child {
  return value === 0 ? element("span", "font-bold text-rose-800", ["0"]) : figure(value);
}

function renderCarriers(): void {
  const product = carrierProduct();
  const shipment = carrierShipment(product);
  const best = selectBestCarrier(sampleCarriers, shipment, product);
  const eligible = selectBestEligibleCarrier(sampleCarriers, shipment, product, sampleWarehouses);
  const problems = best === null ? [] : missedMustHaves(best.carrier, shipment, product);
  const shipmentCheck = validateShipment(shipment);
  show(byId("carrier-output"), [
    shipmentCheck.valid
      ? null
      : element("p", "rounded-md bg-rose-100 px-3 py-2 text-sm font-semibold text-rose-900", [
          `This shipment fails validation (${shipmentCheck.errors.join("; ")}). The results show what the functions return anyway.`,
        ]),
    element("div", "grid gap-3 sm:grid-cols-2", [
      verdict("The briefing's rule", "selectBestCarrier", best, problems),
      verdict("With must-haves", "selectBestEligibleCarrier", eligible, []),
    ]),
    problems.length > 0
      ? note(
          "The briefing's rule adds up points and picks the cheapest carrier that scores 50 or more, so a carrier can miss a rule and still win on price. The pick with must-haves only considers carriers that meet every rule, then picks the cheapest.",
        )
      : null,
    table(
      "Each carrier's points, score and cost",
      ["Carrier", "Country", "Weight", "Priority", "Fragile", "On time", "Score", "Cost", "Every must-have"],
      sortCarriersByReliability(sampleCarriers, "desc").map((carrier) => {
        const breakdown = calculateCarrierScoreBreakdown(carrier, shipment, product);
        const meetsAll = isCarrierEligibleForShipment(carrier, shipment, product, sampleWarehouses);
        return [
          element("strong", "", [carrier.name]),
          points(breakdown.operatesInCountry),
          points(breakdown.canCarryWeight),
          points(breakdown.acceptsPriority),
          points(breakdown.handlesFragile),
          figure(breakdown.reliability),
          element("strong", "", [figure(scoreCarrierForShipment(carrier, shipment, product))]),
          money(calculateShippingCost(shipment, product, carrier)),
          meetsAll ? pill("Yes", "good") : pill("No", "bad"),
        ];
      }),
      [1, 2, 3, 4, 5, 6, 7],
    ),
    note("Points out of 20, 20, 15, 15 and 30. Carriers are listed most reliable first."),
    calls([
      'sortCarriersByReliability(carriers, "desc")',
      "scoreCarrierForShipment",
      "calculateShippingCost",
      "isCarrierEligibleForShipment",
    ]),
  ]);
}

// ---------------------------------------------------------------------------------------------------
// Reports
// ---------------------------------------------------------------------------------------------------

function tile(label: string, value: string, detail: string, call: string): HTMLElement {
  return element("article", "tile", [
    element("p", "tile-label", [label]),
    element("p", "tile-value", [value]),
    detail === "" ? null : note(detail),
    calls([call]),
  ]);
}

function reportBlock(title: string, children: readonly Child[]): HTMLElement {
  return element("article", "card content-start gap-3", [element("h3", "block-title", [title]), ...children]);
}

function bars(entries: ReadonlyArray<readonly [string, number]>, call: string): Child[] {
  const largest = Math.max(1, ...entries.map(([, value]) => value));
  return [
    element(
      "ul",
      "grid gap-2",
      entries.map(([label, value]) => {
        const fill = element("span", "block h-full rounded bg-teal-700", []);
        fill.style.width = `${(value / largest) * 100}%`;
        return element("li", "grid grid-cols-[7.5rem_minmax(0,1fr)_3.5rem] items-center gap-2.5 text-sm", [
          element("span", "", [label]),
          element("span", "h-2.5 overflow-hidden rounded bg-slate-100", [fill]),
          element("span", "text-right font-semibold tabular-nums", [figure(value)]),
        ]);
      }),
    ),
    calls([call]),
  ];
}

function renderReports(): void {
  const { products, shipments, movements } = data;
  const lowStock = filterLowStockProducts(products);
  const longest = findLongestShipment(shipments);
  const topCount = Number(byId<HTMLSelectElement>("reports-top").value);
  const topCarriers = findTopCarriers(shipments, topCount);
  const summaries = summarizeWarehouses(products);
  const firstLow = lowStock[0];
  show(byId("reports-output"), [
    element("div", "grid gap-3 sm:grid-cols-2 xl:grid-cols-4", [
      tile(
        "Inventory value",
        money(calculateTotalInventoryValue(products)),
        plural(products.length, "product"),
        "calculateTotalInventoryValue",
      ),
      tile(
        "At or below minimum",
        figure(lowStock.length),
        lowStock.length === 1 && firstLow !== undefined ? firstLow.sku : `of ${plural(products.length, "product")}`,
        "filterLowStockProducts",
      ),
      tile(
        "Average distance",
        `${figure(calculateAverageShipmentDistance(shipments))} km`,
        plural(shipments.length, "shipment"),
        "calculateAverageShipmentDistance",
      ),
      tile(
        "Longest shipment",
        longest === null ? "None" : `${figure(longest.destination.distanceKm)} km`,
        longest === null ? "" : `${longest.id} to ${longest.destination.city}`,
        "findLongestShipment",
      ),
    ]),
    element("div", "grid gap-3 md:grid-cols-2", [
      reportBlock("Products by category", bars(Object.entries(countProductsByCategory(products)), "countProductsByCategory")),
      reportBlock(
        "Shipments by status",
        bars(
          Object.entries(groupShipmentsByStatus(shipments)).map(([status, list]) => [status, list.length] as const),
          "groupShipmentsByStatus",
        ),
      ),
    ]),
    element("div", "grid gap-3 md:grid-cols-2", [
      reportBlock("Each warehouse", [
        table(
          "Each warehouse",
          ["Warehouse", "Products", "Units", "Value", "Low"],
          warehouseLocations.map((warehouse) => {
            const summary = summaries[warehouse];
            return [
              warehouse,
              figure(summary.productCount),
              figure(summary.totalUnits),
              money(summary.inventoryValueUSD),
              figure(summary.lowStockCount),
            ];
          }),
          [1, 2, 3, 4],
        ),
        calls(["summarizeWarehouses"]),
      ]),
      reportBlock("Most used carriers", [
        topCarriers.length === 0
          ? notFound("[]: no shipment here has a carrier yet")
          : table(
              "Most used carriers",
              ["Carrier", "Shipments"],
              topCarriers.map((entry) => [entry.carrier, figure(entry.count)]),
              [1],
            ),
        calls([`findTopCarriers(shipments, ${topCount})`]),
      ]),
    ]),
    movements === null
      ? note(
          "Stock movements need stored movement records, which the briefing's samples don't have. Switch to mock data to see that report.",
        )
      : movementReport(movements),
  ]);
}

function movementReport(movements: StoredMovements): HTMLElement {
  const names = new Map(movements.warehouses.map((warehouse) => [warehouse.warehouseId, warehouse.name]));
  const totals = calculateMovementTotals(movements.movementRecords, movements.stockRecords, movements.warehouses);
  return reportBlock("Stock movements", [
    table(
      "Stock movements",
      ["Warehouse", "In", "Out", "Net", ...movementTypes.map((type) => `${type} in / out`)],
      totals.map((total) => [
        names.get(total.warehouseId) ?? total.warehouseId,
        figure(total.unitsIn),
        figure(total.unitsOut),
        figure(total.netChange),
        ...movementTypes.map((type) => `${figure(total.byType[type].In)} / ${figure(total.byType[type].Out)}`),
      ]),
      [1, 2, 3, 4, 5, 6, 7],
    ),
    calls(["calculateMovementTotals"]),
  ]);
}

// ---------------------------------------------------------------------------------------------------
// Validation: a sample record, broken on purpose or edited by hand
// ---------------------------------------------------------------------------------------------------

type RecordKind = "product" | "shipment" | "carrier";

interface RecordSample {
  kind: RecordKind;
  label: string;
  record: object;
}

interface Validators {
  briefing: (record: never) => ValidationResult;
  input: (value: unknown) => InputValidationResult;
  shape: { readonly [field: string]: FieldShape };
  briefingCall: string;
  inputCall: string;
}

type Breaker = readonly [label: string, change: (record: Record<string, unknown>) => Record<string, unknown>];

const recordSamples: RecordSample[] = [
  ...sampleProducts.map((product) => ({ kind: "product" as const, label: `Product ${product.sku}`, record: product })),
  { kind: "shipment", label: `Shipment ${sampleShipment.id}`, record: sampleShipment },
  ...sampleCarriers.map((carrier) => ({ kind: "carrier" as const, label: `Carrier ${carrier.name}`, record: carrier })),
];

function withNested(record: Record<string, unknown>, field: string, change: Record<string, unknown>): Record<string, unknown> {
  const nested = record[field];
  return { ...record, [field]: { ...(typeof nested === "object" && nested !== null ? nested : {}), ...change } };
}

const breakers: Record<RecordKind, readonly Breaker[]> = {
  product: [
    ["Weight 0 kg", (record) => ({ ...record, weightKg: 0 })],
    ["Empty SKU", (record) => ({ ...record, sku: "" })],
    ["Stock −3", (record) => ({ ...record, stockQuantity: -3 })],
    ["Height 250 cm", (record) => withNested(record, "dimensions", { heightCm: 250 })],
  ],
  shipment: [
    ["Quantity 0", (record) => ({ ...record, quantity: 0 })],
    ["Declared value 0", (record) => ({ ...record, declaredValueUSD: 0 })],
    ["Distance −5 km", (record) => withNested(record, "destination", { distanceKm: -5 })],
    [
      "No destination",
      (record) => {
        const { destination: _left, ...rest } = record;
        return rest;
      },
    ],
  ],
  carrier: [
    ["On time 120%", (record) => ({ ...record, onTimeRate: 120 })],
    ["No countries", (record) => ({ ...record, operatesIn: [] })],
    ["Base rate −1", (record) => ({ ...record, baseRateUSD: -1 })],
    ["Max weight 0 kg", (record) => ({ ...record, maxWeightKg: 0 })],
  ],
};

const validators: Record<RecordKind, Validators> = {
  product: {
    briefing: validateProduct,
    input: validateProductInput,
    shape: productShape,
    briefingCall: "validateProduct(record)",
    inputCall: "validateProductInput(record)",
  },
  shipment: {
    briefing: validateShipment,
    input: validateShipmentInput,
    shape: shipmentShape,
    briefingCall: "validateShipment(record)",
    inputCall: "validateShipmentInput(record)",
  },
  carrier: {
    briefing: validateCarrier,
    input: validateCarrierInput,
    shape: carrierShape,
    briefingCall: "validateCarrier(record)",
    inputCall: "validateCarrierInput(record)",
  },
};

function currentSample(): RecordSample {
  const chosen = recordSamples[Number(byId<HTMLSelectElement>("validation-record").value)];
  return chosen ?? recordSamples[0]!;
}

function loadRecord(record: object): void {
  byId<HTMLTextAreaElement>("validation-json").value = JSON.stringify(record, null, 2);
  renderValidation();
}

function renderBreakers(): void {
  const sample = currentSample();
  show(
    byId("validation-break"),
    breakers[sample.kind].map(([label, change]) => {
      const button = element("button", "button-quiet", [label]);
      button.type = "button";
      button.addEventListener("click", () => {
        loadRecord(change(JSON.parse(JSON.stringify(sample.record)) as Record<string, unknown>));
      });
      return button;
    }),
  );
}

function parseRecord(text: string, kind: RecordKind): ParsedRecord<object> {
  switch (kind) {
    case "product":
      return parseRecordInput(text, "product");
    case "shipment":
      return parseRecordInput(text, "shipment");
    case "carrier":
      return parseRecordInput(text, "carrier");
  }
}

function messages(list: readonly string[], className: string): HTMLElement {
  return element(
    "ul",
    `grid list-disc gap-1 pl-5 text-sm ${className}`,
    list.map((message) => element("li", "", [message])),
  );
}

function renderValidation(): void {
  const sample = currentSample();
  const check = validators[sample.kind];
  const parsed = parseRecord(byId<HTMLTextAreaElement>("validation-json").value, sample.kind);
  if (!parsed.ok) {
    show(byId("validation-output"), [
      element("div", "grid gap-2 rounded-lg bg-rose-100 p-4 text-rose-900", [
        element("p", "text-lg font-extrabold", ["Not readable as JSON"]),
        element("p", "text-sm", [parsed.error]),
      ]),
    ]);
    return;
  }
  const input = check.input(parsed.record);
  if (checkShape(parsed.record, check.shape, sample.kind).errors.length > 0) {
    show(byId("validation-output"), [
      element("div", "grid gap-2 rounded-lg bg-rose-100 p-4 text-rose-900", [
        element("p", "text-lg font-extrabold", [`Not a complete ${sample.kind}`]),
        messages(input.errors, ""),
        note("The briefing's validator takes a complete record, so the input validator checks the shape first."),
        calls([check.inputCall]),
      ]),
    ]);
    return;
  }
  const briefing = check.briefing(parsed.record as never);
  const sameProblems = input.errors.every((error) => briefing.errors.includes(error));
  show(byId("validation-output"), [
    element(
      "div",
      `grid gap-2 rounded-lg p-4 ${briefing.valid ? "bg-emerald-100 text-emerald-900" : "bg-rose-100 text-rose-900"}`,
      [
        element("p", "text-lg font-extrabold", [
          briefing.valid ? "Passes the briefing's rules" : `Fails ${plural(briefing.errors.length, "briefing rule")}`,
        ]),
        briefing.errors.length > 0 ? messages(briefing.errors, "") : null,
        calls([check.briefingCall]),
      ],
    ),
    element("div", "grid gap-2 rounded-lg border border-slate-200 bg-slate-50 p-4", [
      element("p", "font-bold", [
        input.valid ? "The strict check passes too" : `The strict check: ${plural(input.errors.length, "problem")}`,
      ]),
      !input.valid && !sameProblems ? messages(input.errors, "text-rose-900") : null,
      !input.valid && sameProblems ? note("The same problems as above.") : null,
      input.warnings.length > 0
        ? messages(
            input.warnings.map((warning) => `Warning: ${warning}`),
            "text-amber-900",
          )
        : null,
      note("It also checks the record's shape, finite numbers, text patterns and real dates, and never throws."),
      calls([check.inputCall]),
    ]),
  ]);
}

// ---------------------------------------------------------------------------------------------------
// Core cases
// ---------------------------------------------------------------------------------------------------

function renderCoreCases(): void {
  const results = runCoreCases(coreCases);
  const passed = results.filter((result) => result.passed).length;
  show(byId("core-cases-summary"), [
    element("strong", passed === results.length ? "text-emerald-800" : "text-rose-800", [
      `${passed} of ${results.length} pass`,
    ]),
    " in this browser, on the briefing's sample data. Each expected result comes from the briefing or a hand calculation, never from running the code.",
  ]);
  const columns = "md:grid md:grid-cols-[4.5rem_7rem_minmax(0,1fr)_minmax(0,13rem)_minmax(0,13rem)] md:gap-3";
  const header = element(
    "li",
    `hidden border-b border-slate-200 pb-2 text-xs font-bold text-slate-700 ${columns}`,
    ["Result", "Area", "Case", "Expected", "Got"].map((label) => element("span", "", [label])),
  );
  header.setAttribute("aria-hidden", "true");
  show(byId("core-cases-output"), [
    element("ol", "grid", [
      header,
      ...results.map((result) =>
        element(
          "li",
          `grid gap-1 border-b border-slate-100 py-3 last:border-b-0 md:items-start ${columns} ${result.passed ? "" : "bg-rose-50"}`,
          [
            element("span", "", [result.passed ? pill("Pass", "good") : pill("Fail", "bad")]),
            element("span", "text-xs font-bold tracking-wide text-slate-700 uppercase md:pt-0.5", [result.coreCase.area]),
            element("div", "grid min-w-0 gap-0.5", [
              element("p", "font-semibold", [result.coreCase.behaviour]),
              element("code", "font-mono text-xs text-slate-700 wrap-anywhere", [result.coreCase.call]),
            ]),
            element("p", "min-w-0 font-mono text-xs wrap-anywhere md:pt-1", [
              element("span", "font-sans font-semibold text-slate-700 md:sr-only", ["Expected "]),
              result.coreCase.expected,
            ]),
            element("p", "min-w-0 font-mono text-xs wrap-anywhere md:pt-1", [
              element("span", "font-sans font-semibold text-slate-700 md:sr-only", ["Got "]),
              result.actual,
            ]),
          ],
        ),
      ),
    ]),
  ]);
}

// ---------------------------------------------------------------------------------------------------
// Under the hood: the search methods timed
// ---------------------------------------------------------------------------------------------------

const lookupCount = 1000;
const timingRuns = 5;
const methodNames = { linear: "Linear search", binary: "Binary search, on a sorted copy", map: "Map, built once" };

/** A time in the unit asked for, or a note when it was too short for the browser's clock to see. */
function duration(milliseconds: number, unit: "ms" | "µs", perMillisecond: number): string {
  if (milliseconds === 0) {
    return "Too fast to measure";
  }
  const value = milliseconds * perMillisecond;
  return `${value < 10 ? value.toFixed(2) : figure(value)} ${unit}`;
}

function mapSetupMs(timings: ReadonlyArray<{ method: string; preparationMs: number }>): number {
  return timings.find((timing) => timing.method === "map")?.preparationMs ?? 0;
}

async function runTiming(): Promise<void> {
  const button = byId<HTMLButtonElement>("timing-run");
  const status = byId("timing-status");
  button.disabled = true;
  status.textContent = "Timing…";
  // Let the browser paint the status before the timing holds the page.
  await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));
  const { products } = createMockData({ seed, itemCount: Number(byId<HTMLSelectElement>("timing-size").value), shipmentCount: 0 });
  const comparison = compareSearchMethods(products, pickLookupSkus(products, lookupCount, seed), {
    now: () => performance.now(),
    runs: timingRuns,
  });
  show(byId("timing-output"), [
    table(
      "Search methods timed",
      ["Method", "Setup, once", "Per lookup", "Found"],
      comparison.timings.map((timing) => [
        methodNames[timing.method],
        timing.method === "linear" ? "None" : duration(timing.preparationMs, "ms", 1),
        duration(timing.perLookupMs, "µs", 1000),
        figure(timing.foundCount),
      ]),
      [1, 2, 3],
    ),
    note(
      `${figure(lookupCount)} lookups among ${plural(comparison.productCount, "mock product")}, the median of ${timingRuns} runs.` +
        (comparison.mapBreakEvenLookups === null || mapSetupMs(comparison.timings) === 0
          ? ""
          : ` The Map pays for its setup after ${plural(comparison.mapBreakEvenLookups, "lookup")}.`),
    ),
    calls(["compareSearchMethods", "linearSearch", "binarySearchBy", "indexBy"]),
  ]);
  status.textContent = "";
  button.disabled = false;
}

// ---------------------------------------------------------------------------------------------------
// The section bar: marks the section on screen
// ---------------------------------------------------------------------------------------------------

function followSections(): void {
  const links = [...document.querySelectorAll<HTMLAnchorElement>(".section-link")];
  const visible = new Set<string>();
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          visible.add(entry.target.id);
        } else {
          visible.delete(entry.target.id);
        }
      }
      const current = links.find((link) => visible.has(link.hash.slice(1)));
      for (const link of links) {
        link.setAttribute("aria-current", String(link === current));
      }
    },
    { rootMargin: "-64px 0px -55% 0px" },
  );
  for (const link of links) {
    const section = document.getElementById(link.hash.slice(1));
    if (section !== null) {
      observer.observe(section);
    }
  }
}

// ---------------------------------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------------------------------

function renderData(): void {
  renderInventory();
  renderLookups();
  renderReports();
}

function start(): void {
  fillSelect(byId("inventory-warehouse"), [["", "Any warehouse"], ...warehouseLocations.map((name) => [name, name] as const)]);
  fillSelect(byId("inventory-category"), [["", "Any category"], ...productCategories.map((name) => [name, name] as const)]);
  fillSelect(
    byId("carrier-product"),
    sampleProducts.map((product, index) => [String(index), product.name] as const),
    "1",
  );
  fillSelect(byId("carrier-country"), countries.map((name) => [name, name] as const), sampleShipment.destination.country);
  fillSelect(byId("carrier-priority"), shipmentPriorities.map((name) => [name, name] as const), sampleShipment.priority);
  byId<HTMLInputElement>("carrier-quantity").value = String(sampleShipment.quantity);
  byId<HTMLInputElement>("carrier-distance").value = String(sampleShipment.destination.distanceKm);
  fillSelect(
    byId("validation-record"),
    recordSamples.map((sample, index) => [String(index), sample.label] as const),
    "0",
  );
  setLookupDefaults();

  for (const radio of document.querySelectorAll<HTMLInputElement>("input[name=source]")) {
    radio.addEventListener("change", () => {
      data = radio.value === "mock" ? mockData() : samples;
      setLookupDefaults();
      renderData();
    });
  }
  for (const id of ["inventory-warehouse", "inventory-category", "inventory-low", "inventory-sort"]) {
    byId(id).addEventListener("change", renderInventory);
  }
  for (const id of ["lookup-sku", "lookup-shipment", "lookup-weight"]) {
    byId(id).addEventListener("input", renderLookups);
  }
  byId("carrier-form").addEventListener("input", renderCarriers);
  byId("carrier-form").addEventListener("submit", (event) => event.preventDefault());
  byId("reports-top").addEventListener("change", renderReports);
  byId("validation-record").addEventListener("change", () => {
    renderBreakers();
    loadRecord(currentSample().record);
  });
  byId("validation-json").addEventListener("input", renderValidation);
  byId("validation-reset").addEventListener("click", () => loadRecord(currentSample().record));
  byId("timing-run").addEventListener("click", () => void runTiming());

  renderData();
  renderCarriers();
  renderBreakers();
  loadRecord(currentSample().record);
  renderCoreCases();
  followSections();
}

start();
