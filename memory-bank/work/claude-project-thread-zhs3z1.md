Clean up and streamline Milestone 2 so it reads as production ready, as mae approved on 2026-11-30.

**Parts changed**: `packages/warehouse-logic/` (test page, README, docs, comments, a new entry point,
new tests), `docs/milestones/milestone-2/` (the decided reviews move into its reviews folder), `docs/decisions.md`,
`docs/FUTURE_WORK.md`, the memory bank.

**Plan** (mae picked every recommended item of the clean-up proposal on 2026-11-30: P1 option A, B1, B2,
B3, B5, G1, G2, G3, G6; the optional B4, G4 and G5 stay out):
B1 move the three decided reviews; B2 and G6 one function reference in the README with a front page;
G1 plain words for tracking codes outside tests; B3 timing script reuses the page's timing; G2
a src/index.ts entry point and an `exports` field; P1 a five-section test page with live core cases; G3 a test file
for the mutation check's 40 survivors; B5 trim the bank in the closing commit.

**State**: claimed 2026-12-01 from production da7411f. Next: B1.

**Last verified**: smoke and package tests passed on da7411f (481 and 2071), 2026-11-20.

**Environment**: TrackFlow-Company-Overhaul cloud environment. One pull request from this branch, since a
thread can push only to its own branch. `Milestone-2` is to be created by mae after it merges.
