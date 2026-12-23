# My Budget

Personal budget PWA — React + Vite + TypeScript, Capacitor-ready for Android.
Local-first: all data lives in IndexedDB (`src/db.ts`, falls back to
localStorage). No backend. Deployed to GitHub Pages.

## Commands

- `npm run dev` — dev server
- `npm run build` — `tsc -b && vite build` (type-check + bundle)
- `npm run deploy` — build + publish `dist/` to `gh-pages` branch
- `npm run android:sync` — build + `npx cap sync android`

## Module map (corrected vs gitdiagram)

```
main.tsx  ── SW registration (prod), storage.persist(), version toast
   └─ App.tsx ── shell, tab nav, back-stack (fab-back / HW back),
                 schedules notifications on data change
   └─ store.tsx ── BudgetProvider, hydrates from db.ts, all mutations

TRACK MONEY
  Expenses.tsx ── add/edit/dup-check, day-grouped ledger (Month/30d/LastN),
                 SMS paste → sms.ts parse
  Income.tsx   ── sources + optional note, monthly recurring
  Emis.tsx     ── EMI tracking, mark-paid months, tenure math
  Lends.tsx    ── money lent: principal/interest repayment forms, splits,
                  proofs, share statements, edit/delete records+repayments
  Borrowed.tsx ── same ledger, borrowed=true side
  MonthNav.tsx ── month picker shared by pages
  Interest.tsx ── standalone simple/compound calculator + WhatsApp share

LEDGER ENGINE — utils.ts (not Interest.tsx!)
  amortize()           ── chronological walk: interest accrues on current
                         principal between repayments (30-day months);
                         payments cover interest first, overflow → principal
  lentRepaid / lentInterestPaid / lentOutstanding / lentBalance
  lentRepaySplits()    ── per-payment interest/principal split
  int settled till     ── date where accrued interest was fully cleared
  lentOut/In, borrIn/Out (month) ── GROSS flows for display
  netLent/netBorrMonth ── nets (outflow − inflow), used for trend math

REVIEW
  Dashboard.tsx  ── safe-to-spend, month donut, 6-mo trend, Needs attention
  MonthReview, Yearly, Goals ── period summaries + savings goals
  Donut.tsx      ── shared donut chart
  suggestions.ts ── bell nags: overdue EMIs, follow-up pings, backup age,
                    savings-rate health (gross pool/outflow math)
  report.ts      ── jsPDF ledger report + monthly table (gross columns)

SHARE & CONFIG
  shareCard.ts   ── canvas-rendered statement card → WhatsApp share
  ProofView.tsx  ── proof-image viewer (proofs are data-URL in IndexedDB)
  SettingsPage.tsx ── profile, theme, budgets, app lock (Lock.tsx),
                     JSON export (stamps last-backup), danger zone
  notifications.ts ── @capacitor/local-notifications scheduling; web no-ops
```

## Conventions worth knowing

- **Interest model**: 30-day months, simple interest on *current* principal;
  repayment date matters. Interest-only payment leaves principal whole and
  restarts the accrual clock ("int settled till").
- **Gross vs net flows**: dashboard/report show gross (lent-back on income
  side, borrow-repaid on expense side). `netLentMonth`/`netBorrMonth` remain
  for net math (trend sv/def) — don't mix them up.
- **Month scoping**: everything filters by `monthKey(date)` ('yyyy-mm');
  day-level UI groups by full ISO date.
- **Proofs**: stored as data-URL strings on the record — keep files small.
- **Icons**: compact `btn icon` buttons for actions (✎ × 📎); share uses an
  inline WhatsApp-glyph SVG in Interest.tsx.
- **Mobile**: `.topup` forms wrap; inputs/selects have `min-width:0` +
  ellipsis. Date inputs placed left of amount so pickers open inward.

## Known gaps / deferred

- No cloud sync — single-device IndexedDB only (`storage.persist()`
  requested at boot; manual JSON export + backup-age nag are the safety net)
- SMS import is paste-only (auto-read needs the Android build)
- Local notifications only fire on native builds — web preview won't show them
