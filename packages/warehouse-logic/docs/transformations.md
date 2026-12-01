# Transformations: worked figures

The shipping cost, carrier scoring and reports of `src/utils/transformations.ts`, worked out by hand on the briefing's sample data. Each function's signature, return value and empty case are in the package README's API reference; this file holds what a table row can't: the hand calculations the tests check against, and the finer points of how each function behaves.

"The sample shipment" is the briefing's `SH-2024-8821`: one Dell laptop (2.3 kg, fragile), Express, from Zaragoza to Madrid, 320 km.

## What these functions do not check

They trust the data they are given, as the briefing's formulas do. A carrier with an `onTimeRate` of 150 earns 45 reliability points, a negative rate gives a negative cost, and a priority that is not one of the three gives a cost of `NaN`. Checking data is the validators' job: validate first, then calculate. The briefing's functions stay this way, and each has a checked version beside it that returns the same result with a list of warnings ("Checked versions", below).

## Rounding

Every amount and score is rounded with `roundToTwoDecimals`, which rounds half up by the decimal value, not the binary one.

- JavaScript holds 35.55 × 1.3, which is 46.215 by hand, as 46.214999999999996, and `toFixed(2)` turns that into 46.21. `roundToTwoDecimals` first reads the value to 15 significant digits (46.2150000000000), then rounds half up: `roundToTwoDecimals(35.55 * 1.3)` is `46.22`. In the same way `roundToTwoDecimals(1.005)` is `1.01`.
- A half goes up, toward positive infinity: `roundToTwoDecimals(2.345)` is `2.35` and `roundToTwoDecimals(-2.345)` is `-2.34`.
- A value with 2 decimals or fewer comes back unchanged.
- Large amounts. Under 1 trillion (`1e12`) the 15 reliable digits reach the third decimal, so the half cent is seen and goes up as above. From 1 trillion up to 10 trillion (`1e13`) they end at the second decimal: the amount comes back at its nearest cent. From 10 trillion up the amount comes back as it is.
- `NaN`, `Infinity` and `-Infinity` come back as they are. The result is never `-0`: `-0` and a tiny negative such as `-0.001` both give `0`.

`removeFloatingPointNoise` rounds to 15 significant digits, which drops what binary arithmetic adds at the far end. `calculateShipmentWeightKg` uses it, so twenty-five units of a 0.28 kg product weigh exactly 7 kg, where JavaScript's `0.28 * 25` is `7.000000000000001`. Only what lies past the 15th significant digit is removed, so a weight that is truly over a limit stays over it: 7.0000001 kg, and even 7.00000000000001 kg, are more than 7 kg.

## Shipping cost

`calculateShippingCost` adds the base rate, the weight cost (`product.weightKg * carrier.ratePerKgUSD * shipment.quantity`) and the distance cost (`shipment.destination.distanceKm * carrier.ratePerKmUSD`). The priority surcharge then applies to all three together, and the total is rounded to 2 decimals.

The sample shipment, Express (+30%):

| Carrier | Base | Weight | Distance | Subtotal | With +30% | Cost |
|---|---|---|---|---|---|---|
| UPS | 5.00 | 2.3 × 1.2 × 1 = 2.76 | 320 × 0.05 = 16.00 | 23.76 | 30.888 | 30.89 |
| SEUR | 6.50 | 2.3 × 1.5 × 1 = 3.45 | 320 × 0.08 = 25.60 | 35.55 | 46.215 | 46.22 |
| DHL Express | 12.00 | 2.3 × 2.0 × 1 = 4.60 | 320 × 0.10 = 32.00 | 48.60 | 63.18 | 63.18 |

## Carrier score

`scoreCarrierForShipment` is the sum of five rules, rounded to 2 decimals; `calculateCarrierScoreBreakdown` returns each rule's points unrounded, so a score can be explained.

| Rule | Points |
|---|---|
| Operates in the destination country | 20 if `carrier.operatesIn` has `shipment.destination.country`, else 0 |
| Can handle the weight | 20 if the shipment's weight (`calculateShipmentWeightKg`) `<= carrier.maxWeightKg`, else 0 |
| Supports the priority | 15 if `carrier.acceptsPriority` has `shipment.priority`, else 0 |
| Handles fragile | 15 if the product is not fragile, or is fragile and `carrier.handlesFragile`; else 0 |
| Reliability | `carrier.onTimeRate * 0.3` |

The sample shipment:

| Carrier | Country | Weight | Priority | Fragile | Reliability | Score |
|---|---|---|---|---|---|---|
| UPS | 0 (United States only) | 20 | 15 | 15 | 88 × 0.3 = 26.4 | 76.4 |
| SEUR | 20 | 20 | 15 | 15 | 92 × 0.3 = 27.6 | 97.6 |
| DHL Express | 20 | 20 | 15 | 15 | 95 × 0.3 = 28.5 | 98.5 |

## The briefing's selection, and its known failure

`selectBestCarrier` is the briefing's, exactly as written: score every carrier, drop those scoring under 50, and of the rest return the one with the lowest cost.

- The score compared with 50 is the rounded one, so exactly 50 stays in, and so does a raw 49.997, which rounds to 50.
- When two carriers cost the same, the higher score wins, and when that ties too, the one listed first.
- It returns `null` when no carrier scores 50 or more, for an empty list, and when no suitable carrier has a cost that can be compared: a priority that is not one of the three gives every carrier a cost of `NaN`. A carrier whose cost is `NaN` is passed over while another has a real cost; a score of `NaN` is not 50 or more. An infinite cost is still compared as a number: `Infinity` loses to any real cost, and `-Infinity` wins.

**The known failure.** For the sample shipment every carrier scores 50 or more, so the cheapest wins: `selectBestCarrier` returns UPS, with a score of 76.4 and a cost of $30.89. UPS operates only in the United States and the shipment goes to Madrid. Every rule was applied as the briefing writes it: losing the 20 points for the country still leaves UPS far above the cut-off, and price decides among the carriers above it. SEUR, which serves Spain, scores 97.6 and costs $46.22. The tests pin this result and label it as the known failure. The fix is `selectBestEligibleCarrier`, below, built beside this function and not in place of it.

## Checked versions

Data that is built wrong still goes through, and is flagged where it happens. `calculateShippingCostChecked`, `scoreCarrierForShipmentChecked` and `selectBestCarrierChecked` return exactly what the briefing's function returns, with a list of `warnings`. Nothing is clamped, nothing is left out and nothing throws. Clean data gives `warnings: []`.

**The warnings, in this order.**

1. The records. Every message the briefing's validators give for the shipment, then the product, then the carrier (`docs/validation-rules.md` lists the messages), each prefixed with its record: `Shipment <id>: `, `Product <sku>: ` or `Carrier <id>: `, with the id as given, so an empty SKU gives `Product : sku must not be empty`. The order is the same in all three functions, whatever the order of their parameters. `selectBestCarrierChecked` checks the shipment and the product once, then every carrier in the list's order; a carrier listed twice is checked twice.
2. The results. A cost or a score that is not a finite number gets a warning of its own, after every record warning:
   - `Carrier <id>: the shipping cost of shipment <shipment id> is not a finite number (got <value>)`
   - `Carrier <id>: the score for shipment <shipment id> is not a finite number (got <value>)`

   `<value>` is written as JavaScript writes the number: `NaN`, `Infinity` or `-Infinity`. `selectBestCarrierChecked` gives both for each carrier, a carrier's cost before its score.

The rules are written once, in the validators; the checked versions use the briefing's validators, not the strict ones.

**Worked examples**, with the sample shipment and the Dell laptop:

- Clean data. `calculateShippingCostChecked(sampleShipment, laptop, ups)` is `{ cost: 30.89, warnings: [] }`, and `scoreCarrierForShipmentChecked(ups, sampleShipment, laptop)` is `{ score: 76.4, warnings: [] }`.
- A negative rate. UPS with a `baseRateUSD` of -5: the cost is (-5 + 2.76 + 16) × 1.3 = 17.888, so `{ cost: 17.89, warnings: ["Carrier CAR-UPS: baseRateUSD must be >= 0 (got -5)"] }`.
- An on-time rate over 100. UPS with an `onTimeRate` of 150: 0 + 20 + 15 + 15 + 45 = 95, so `{ score: 95, warnings: ["Carrier CAR-UPS: onTimeRate must be between 0 and 100 (got 150)"] }`.
- A priority that is not one of the three. No validation rule covers the priority, so no record warning is given, but the cost is `NaN`: `{ cost: NaN, warnings: ["Carrier CAR-UPS: the shipping cost of shipment SH-2024-8821 is not a finite number (got NaN)"] }`. With the three sample carriers `selectBestCarrierChecked` gives `best: null` and that warning for `CAR-UPS`, `CAR-SEUR` and `CAR-DHL` in turn.
- Several records wrong. A shipment with a `quantity` of 0, the laptop with a `weightKg` of 0, and UPS with an `onTimeRate` of 150 give, in this order: `"Shipment SH-2024-8821: quantity must be > 0 (got 0)"`, `"Product LAPTOP-DELL-15: weightKg must be > 0 and <= 100 (got 0)"`, `"Carrier CAR-UPS: onTimeRate must be between 0 and 100 (got 150)"`.
- The selection. `selectBestCarrierChecked(sampleCarriers, sampleShipment, laptop)` is `{ best: { carrier: ups, score: 76.4, cost: 30.89 }, warnings: [] }`: the known failure is not a warning, since the data is right and the rules pick UPS. With UPS's `baseRateUSD` at -5, UPS still wins, now at 17.89, and the warning says why not to trust it.

## Reports

- `countProductsByCategory` on the samples: `{ Fashion: 1, Electronics: 1, Cosmetics: 1, Home: 0, Other: 0 }`. Every category is a key, in the briefing's order.
- `calculateTotalInventoryValue` on the samples: 45 × 35 + 8 × 650 + 120 × 85 = 1575 + 5200 + 10200 = 16975, rounded once, after adding.
- `groupShipmentsByStatus` has every status as a key, with `[]` for a status no shipment has, and each group keeps the shipments' order.
- `findTopCarriers` ignores shipments whose `carrier` is `null`; every other shipment counts, whatever its status, reading the briefing's "assigned shipments" as shipments with a carrier assigned. Equal counts stay in the order first seen. A `topN` of 0 or less, or `NaN`, gives `[]`; a fraction counts as its whole part, so 2.5 gives the top 2.
- `summarizeWarehouses` on the samples: Los Angeles holds the shoes and the perfume, `{ productCount: 2, totalUnits: 165, inventoryValueUSD: 11775, lowStockCount: 0 }` (45 + 120 units; 1575 + 10200 dollars). Zaragoza holds the laptop, 8 units against a threshold of 10, `{ productCount: 1, totalUnits: 8, inventoryValueUSD: 5200, lowStockCount: 1 }`.

### Movement totals

`calculateMovementTotals` reads the stored records (`MovementRecord`, `StockRecord`, `Warehouse` in `docs/erd.md`), where every other report reads the briefing's views. Only a stored movement has a `direction`, and without it a total would add units coming in to units going out.

- One entry for each warehouse given, in their order; a warehouse with no movements has every figure `0`.
- A movement belongs to the warehouse of its stock record. Keys compare exactly.
- `byType` has all four movement types, in the briefing's order, and under each both directions, `In` then `Out`.
- A movement whose stock record, or whose stock record's warehouse, is not among those given is left out.

With the six mock movements in `tests/fixtures/movements.ts`, the sample stock records plus the mock one, and the sample warehouses:

| Warehouse | Movements | `unitsIn` | `unitsOut` | `netChange` |
|---|---|---|---|---|
| `WH-LA` | Outbound out 2, Transfer out 6, Adjustment in 1 | 1 | 8 | -7 |
| `WH-ZGZ` | Inbound in 10, Transfer in 5, Adjustment out 1 | 15 | 1 | 14 |

## Must-have carrier selection

A departure from the briefing, built beside it (`docs/decisions.md`, "Carrier selection departure: five must-haves in front of the briefing's selection"; the review behind it is `docs/milestones/milestone-2/reviews/carrier-selection-review.md`). The briefing's selection turns yes-or-no facts into points, so a carrier that cannot do the job can still win. `selectBestEligibleCarrier` leaves such carriers out first, then calls the briefing's `selectBestCarrier`, unchanged, on the carriers that remain.

A carrier is eligible when all five hold. Each uses the rule check the briefing's score uses, so a rule is written once.

| Must-have | Holds when |
|---|---|
| Operates in the origin's country | `carrierOperatesInCountry(carrier, originCountry)`, where `originCountry` is `findShipmentOriginCountry(shipment, warehouses)` |
| Operates in the destination's country | `carrierOperatesInCountry(carrier, shipment.destination.country)` |
| Can carry the weight | `carrierCanCarryWeight(carrier, calculateShipmentWeightKg(shipment, product))`: the whole shipment's weight, the limit included |
| Accepts the priority | `carrierAcceptsPriority(carrier, shipment.priority)` |
| Handles fragile | `carrierCanHandleFragility(carrier, product.isFragile)`: always holds for a product that is not fragile |

- Reliability is not a must-have: `onTimeRate` never makes a carrier ineligible.
- What the briefing's function settles is settled the same way among eligible carriers: on the same cost the higher score wins, then the carrier listed first. An eligible carrier with valid data scores at least 70, so the cut-off leaves none out.
- When no warehouse given is named `shipment.origin`, the first must-have cannot be confirmed, so no carrier is eligible and the selection is `null` (mae, 2026-11-19). It can only happen when the list of warehouses is incomplete.
- It names the winner and does not say why the others were left out.

### Worked examples

The carriers, products and the sample shipment are the briefing's, and the warehouses are the samples (`WH-LA` in the United States, `WH-ZGZ` in Spain). The other shipments are MOCK. Rows 11 and 12 are the sample shipment with its priority changed and a MOCK id; the rest go to "Mock City", and their quantities and distances are invented for the example.

| # | Shipment | Carriers | Eligible | `selectBestCarrier` (the briefing's) | `selectBestEligibleCarrier` |
|---|---|---|---|---|---|
| 1 | The sample shipment: 1 laptop (2.3 kg, fragile), Express, Zaragoza to Madrid, Spain, 320 km | samples | SEUR, DHL Express | UPS, 76.4, 30.89 | SEUR, 97.6, 46.22 |
| 2 | MOCK: 40 pairs of shoes (32 kg), Express, Los Angeles to the United States, 100 km | samples | DHL Express | UPS, 76.4, 62.92 | DHL Express, 98.5, 111.8 |
| 3 | MOCK: 1 pair of shoes (0.8 kg), Same-day, Los Angeles to the United States, 20 km | samples | DHL Express | UPS, 81.4, 11.14 | DHL Express, 98.5, 24.96 |
| 4 | The sample shipment | samples and MOCK carrier A | SEUR, DHL Express | MOCK carrier A, 82, 23.53 | SEUR, 97.6, 46.22 |
| 5 | MOCK: 20 laptops (46 kg), Express, Zaragoza to Spain, 320 km | samples | DHL Express | UPS, 56.4, 99.06 | DHL Express, 98.5, 176.8 |
| 6 | MOCK: the same 20 laptops, Same-day | samples | DHL Express | SEUR, 77.6, 161.76 | DHL Express, 98.5, 217.6 |
| 7 | MOCK: 1 pair of shoes, Express, Los Angeles to Spain, 9000 km | samples | DHL Express | UPS, 76.4, 592.75 | DHL Express, 98.5, 1187.68 |
| 8 | MOCK: 100 pairs of shoes (80 kg), Standard, Los Angeles to the United States, 100 km | samples | none | UPS, 76.4, 106 | `null` |
| 9 | MOCK: 40 pairs of shoes (32 kg), Standard, Los Angeles to the United States, 100 km | samples | none | UPS, 76.4, 48.4 | `null` |
| 10 | MOCK: 10 pairs of shoes (8 kg), Standard, Los Angeles to the United States, 100 km | samples | UPS | UPS, 96.4, 19.6 | UPS, 96.4, 19.6 |
| 11 | MOCK: the sample shipment sent Same-day | samples and MOCK carrier B | SEUR, DHL Express | MOCK carrier B, 50, 10.4 | SEUR, 97.6, 56.88 |
| 12 | MOCK: the sample shipment sent Standard | SEUR and MOCK carrier C | SEUR, MOCK carrier C | MOCK carrier C, 82, 35.54 | MOCK carrier C, 82, 35.54 |

The MOCK carriers, each listed after the samples:

| MOCK carrier | `operatesIn` | Base, per kg, per km | `onTimeRate` | `maxWeightKg` | `handlesFragile` | `acceptsPriority` |
|---|---|---|---|---|---|---|
| A, which does not handle fragile | Spain | 3, 1, 0.04 | 90 | 20 | `false` | Standard, Express |
| B, which fails four must-haves and is always on time | United States | 1, 1, 0.01 | 100 | 30 | `false` | Standard |
| C, SEUR with a base rate one cent lower and a poor on-time rate | Spain | 6.49, 1.5, 0.08 | 40 | 25 | `true` | Standard, Express, Same-day |

Why each row comes out as it does:

- **1.** UPS does not operate in Spain. SEUR costs less than DHL Express.
- **2.** UPS's limit is 30 kg and SEUR's 25 kg; SEUR also does not operate in the United States.
- **3.** UPS does not accept Same-day. SEUR does not operate in the United States.
- **4.** Carrier A does not handle fragile goods and the laptop is fragile. Carrier A's cost: (3 + 2.3 × 1 + 320 × 0.04) × 1.3 = 23.53.
- **5 and 6.** 46 kg is over UPS's and SEUR's limits. DHL Express takes 50 kg.
- **7.** The origin is in the United States and the destination in Spain. Only DHL Express operates in both.
- **8.** 80 kg is over every carrier's limit.
- **9.** UPS's limit is 30 kg, SEUR does not operate in the United States, and DHL Express does not accept Standard.
- **10.** Where the briefing's pick can do the job, both functions agree. UPS: (5 + 0.8 × 1.2 × 10 + 100 × 0.05) × 1 = 19.6, and 20 + 20 + 15 + 15 + 26.4 = 96.4.
- **11.** Carrier B scores exactly 50 under the briefing's rules (0 + 20 + 0 + 0 + 30) and costs (1 + 2.3 × 1 + 320 × 0.01) × 1.6 = 10.4, so the briefing picks it. It fails the origin's and the destination's country, the priority and fragile. SEUR, sent Same-day: 35.55 × 1.6 = 56.88.
- **12.** Both carriers are eligible, so the lowest cost decides as in the briefing: 35.54 against SEUR's 35.55.

## Decisions behind these functions

Each is in `docs/decisions.md`. The tests that depend on one name its question number, given here in brackets.

- "Milestone 2's open questions answered": every category or status is a key [Q3], an empty average is 0 [Q2], the surcharge applies to the whole cost [Q4], rounding to 2 decimals [Q5], ties in cost go to the higher score [Q6], `findTopCarriers` ties and limits [Q8].
- "Milestone 2's review questions answered": decimal rounding with `roundToTwoDecimals` [Q21], the warehouse summary [Q23].
- "The movement totals report splits by direction" [Q25].
- "WP4's questions answered: the weight limit, "assigned shipments", unchecked data and the cut-off": weight noise removed before the limit [Q30], every shipment with a carrier counts [Q31], calculate with the data as given [Q32], the rounded score is compared with 50 [Q33].
- "The checked cost and scoring functions return the briefing's result with warnings".
- "Carrier selection departure: five must-haves in front of the briefing's selection", including the origin not found [Q35].
