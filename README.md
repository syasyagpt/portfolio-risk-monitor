# Portfolio Risk Monitor

A free, account-free web app that helps retail investors in Malaysia see the risks in their own
portfolio. Enter your holdings, add your balance history, and the app shows:

- your **largest holding** and a short warning when one holding is above the 40% app setting
- an **interactive balance chart** with gain or loss after deposits and withdrawals
- **daily volatility** and **drawdown** once there is enough history
- a **What-if** tool: move one holding by a percentage and see the effect in RM and percent
- **Ask about this warning**: a small AI model, running in your browser, picks the closest note
  from SC Malaysia InvestSmart, FINRA or the CFA Institute

Built for UiTM INV613 (AI & Digital Transformation Investment Strategy). It is a learning tool
for understanding exposure, not financial advice.

## Privacy

- Everything you enter is saved in **this browser only** (`localStorage`). There is no account,
  server or database.
- Links carry **no portfolio data**. Sharing the URL opens the other person's own portfolio.
- Questions are matched **on your device**. The first question downloads the model (about
  23 MB, from Hugging Face) and its runtime (about 21 MB) once; your question is never sent.
- `Holdings → Delete all data` removes everything the app stored in this browser.

## Using it

1. **Holdings** → `Add a holding`. Enter a name and either its current value in RM, or a
   quantity and price per unit (the app multiplies them exactly, to the sen). Pick the date the
   value applies to. Values are labelled as user-entered; the app does not look up prices.
2. **Overview** → `Add balance` or `Import CSV` to build your balance history.
3. **Risk** → read the warning, ask a question, or try a What-if.

Edit any holding by tapping its row. Deleting shows an `Undo` button for 10 seconds.

### Balance CSV

```csv
date,balance_myr,net_external_flow_myr
2026-11-01,2500.00,
2026-11-28,3000.00,500.00
```

- `date`: `YYYY-MM-DD`, not in the future, each date once.
- `balance_myr`: the recorded portfolio balance on that date, up to 2 decimals.
- `net_external_flow_myr`: money you added (positive, a **deposit**) or took out (negative, a
  **withdrawal**) since the previous row. Leave it **blank** if unknown; write **0** if there was
  none.

The file is checked before anything changes; every problem is listed with its line number.
[`public/example-balances.csv`](public/example-balances.csv) is an example (fictional figures),
also downloadable from the import panel.

## How the figures are calculated

All money is stored in integer sen, so totals and weights are exact. Code: `src/lib/`.

| Figure | Calculation |
|---|---|
| Weight | holding value ÷ total of your holdings |
| Concentration warning | largest weight **strictly above** 40% (unrounded). Near the limit the app shows extra decimals, e.g. `40.0001%`, so a flagged weight never looks equal to 40%. |
| What-if | change = holding value × move; % = change ÷ total; new total = total + change. Other holdings unchanged. |
| Gain or loss | balance change − net external flows (needs every flow in the range) |
| Estimated return | each interval: (ending balance − net flow) ÷ starting balance − 1, assuming the flow happened at the end of the interval; intervals are compounded. Shown only when every date after the first has a flow (0 counts). |
| Balance change | shown instead when any flow is blank; investment return is then marked unavailable |
| Daily volatility | sample standard deviation (n − 1) of the last 20 cash-flow-adjusted returns. Needs 21 roughly daily balances (median gap ≤ 4 days) with flows. |
| Below peak (drawdown) | latest value of the cash-flow-adjusted return index ÷ its peak − 1 |

App settings (starter values for learning, not rules): concentration 40%, daily volatility
1.50%, drawdown 5%. The chart draws only the balances you recorded; it never fills gaps.

## Ask about this warning (on-device AI)

`src/ai/embed.worker.ts` runs [Transformers.js](https://github.com/huggingface/transformers.js)
with the quantized `Xenova/all-MiniLM-L6-v2` model in a Web Worker. It embeds your question and
compares it with short curated notes (`src/lib/notes.ts`). The best match above a similarity
threshold is shown with its source link and the label **AI-matched**. If the model cannot load
or no note is close enough, the app shows a keyword-matched **Source note** instead. The model
only chooses a note; it never writes text.

| Topic | Source |
|---|---|
| Concentration risk, rebalancing, why there is no fixed limit | FINRA, [Concentrate on Concentration Risk](https://syndication.finra.org/content/concentrate-concentration-risk-0) |
| Diversification, investment risk | SC Malaysia InvestSmart, [Understanding Investment Risks and Returns](https://investsmartsc.my/wp-content/uploads/2020/11/IS-Starter-Kit.pdf), Starter Kit section 2.4 |
| Volatility | CFA Institute, [Portfolio Mathematics](https://www.cfainstitute.org/insights/professional-learning/refresher-readings/2026/portfolio-mathematics) |

## Development

Needs Node.js 18 or later.

```powershell
npm install
npm run dev
```

| Command | What it does |
|---|---|
| `npm run dev` | Dev server at http://localhost:5173 |
| `npm test` | Unit tests (Vitest) |
| `npm run build` | Type-checks and builds `dist/` |
| `npm run preview` | Serves the production build |

Routes use the URL hash (`#/`, `#/holdings`, `#/risk`), so they load directly on static hosting.

## Deployment

`.github/workflows/deploy.yml` tests, builds and publishes `dist/` to GitHub Pages on every push
to `main`. It sets `BASE_PATH=/<repository>/` for Vite. In the repository settings, set
**Pages → Source** to **GitHub Actions**.

## Verified cases (automated tests)

- RM2,400 and RM1,600: largest weight 60%; a 20% fall in the larger holding is −RM480, total
  RM3,520.
- RM2,500 → RM3,000 caused only by a RM500 deposit: 0% investment return.
- A holding of RM1.24 displays as RM1.24.
- A fresh visitor starts with an empty portfolio; everything except question matching works
  without the AI model.

## Credits

Charts by TradingView Lightweight Charts™, Copyright © 2025 TradingView, Inc.,
https://www.tradingview.com/. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
