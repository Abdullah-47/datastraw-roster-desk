# Roster Desk

Roster Desk is a monthly staffing planner built for the Datastraw assessment. It generates a roster, calculates coverage against each client’s operating rules, and lets a manager change one date without rebuilding the month.

[Open the public Roster Desk demo](https://datastraw-roster-desk.coycondor3.chatgpt.site)

## Run locally

Open `dist/index.html`, or run the local HTTP server with Node.js 20 or later.

```sh
npm start
npm test
```

The server listens on `http://127.0.0.1:4173`. Set the optional `PORT` environment variable to change it. There are no API credentials, install dependencies, or required environment variables. To host it, publish the contents of `dist/` to any static web host.

## Walkthrough

1. Open the January 2027 sample and choose **Generate roster**. The sample has 33 employees, 25 brands, 4 pods, and 53 brand-process rules. Twenty brands have one primary owner. The other five have two or three primary staff. Aster & Oak has one primary owner and two explicitly allocated backups for different processes.
2. In **Brand view**, select **Urban Finch**. Its Customer support operates 365 days. Its Delivery exceptions process closes on Sundays and public holidays. Switch to **Willow Works** for a Saturday minimum of two on Customer support.
3. Choose **Try demo leave**. This simulates approved leave for Ira Mehta, Aster & Oak’s primary owner, on 11 January. The old assignments become invalid immediately and two gaps appear.
4. Open either gap and choose **Repair date**. Siya Shah and Aman Bedi cover the two shifts without changing any other day. The original month also has deliberate staffing gaps on other dates, so the month cannot be finalized yet.
5. Use **Employee view** to confirm Ira’s leave and **Directory → Allocations** to add, edit, or remove primary and backup assignments. Add time off or holidays from **Availability**. After an edit, revalidate the roster and repair only the dates that need a new plan.
6. Select a roster cell to pin or remove an assignment. Invalid pins remain visible in the conflict list and are excluded from coverage. **Finalize roster** is available only when all required staffing is covered and there are no hard conflicts. An edit returns a finalized plan to draft. CSV export lists daily required and valid staff by brand process.

## Approach note

Roster Desk separates client demand from employee availability and models each day as a minimum-cost maximum-flow problem. Hard eligibility rules remove impossible shifts, and the solver fills as much demand as possible before weighing backup use, schedule stability, and preferences. The roster stays editable, invalid assignments never count as coverage, and managers can repair one affected date without replacing the rest of the month.

## Implementation decisions

1. **Data model.** Pods have leads, and employees and brands each reference a pod. A coverage rule links a brand and a process to a shift block, operating calendar, and minimum. Allocations link employees to rules as primary or backup. Holidays and approved time-off records provide date-specific exceptions. Each monthly plan stores dated assignments, manual pins, and exclusions.
2. **Roster generation and validation.** Closed client dates contribute no demand. On an open day, the network runs from employee capacity through one node per eligible employee and shift block to each brand-process demand. Residual edges let the solver move an earlier assignment if doing so fills more shifts. A separate validator checks the saved roster after every edit, counts valid shifts, and reports uncovered headcount. It validates both generated and manual rows.
3. **Single-resource and shared brands.** Both use the same allocation model. For a single owner, multiple non-overlapping processes can sit with the same employee. Shared brands use distinct eligible staff and can require more than one worker for the same process and shift.
4. **Unavailable single owner.** Leave or unavailability invalidates the existing assignments immediately and exposes each affected gap. The issue detail lists allocated staff and explains why someone is busy or unavailable. Repair can redistribute other work on that date. Without eligible cover, the gap stays open so a manager can authorize a new allocation or discuss the unmet requirement with the client.
5. **Conflicting constraints.** Approved leave, weekly off, unavailable shifts, qualifications, overlap, shift capacity and the client calendar are hard rules. Preferences affect the solver cost but cannot prevent a feasible required shift from being filled. A pinned shift that violates a hard rule is flagged instead of counted.
6. **Automation and human control.** Demand calculation, proposed assignments, revalidation, conflict explanations, and single-date repair are automated. A manager controls allocations, approvals of time off, manual pins and exclusions, and when to finalize the roster. The tool makes infeasibility visible, leaving staffing exceptions to the manager.
7. **Doubling the team.** Days solve independently, so computation can move to a Web Worker or server-side job and recompute only dates touched by edits. I’d index allocations and availability, virtualize the roster grid, and add a shared database with authenticated roles and revision history for simultaneous managers.
8. **Another week.** I’d add an authenticated shared backend and audit history first. I’d then extend the solver to cover configurable start and end times, weekly hours, and rest constraints, and validate the results against real scheduling cases with operations staff.

## Assumptions and limits

- The three fixed shifts are non-overlapping four-hour blocks in IST. Daily capacity is measured in blocks. There is no overnight, split-shift, or cross-day rest optimization in this prototype.
- Weekly offs entered as mandatory are hard constraints. Preferred days off and preferred shifts are soft. Holidays are admin-entered sample records, and a calendar can mark a holiday closed or open independently of the employee calendar.
- The fictional dataset and user edits are stored in local browser storage. Visitors start with their own sample workspace. The public demo has no shared write backend or account requirement and is intended for fictional data.
- Same-day process capacity is exact within the supported model. There is no guarantee of an all-green roster when supply is insufficient, and edits always preserve an audit-visible conflict until resolved.

## Source layout

- `dist/engine.js` contains calendar rules, matching, and validation.
- `dist/sample.js` builds the fictional sample data.
- `dist/app.js` contains the roster views, issue drill-down, and editing actions.
- `dist/records.js` handles directory and availability forms.
- `tests/engine.test.cjs` checks staffing distribution, calendars, hard constraints, preferences, and date-scoped repair.
- `serve.cjs` runs the optional dependency-free local preview server.
