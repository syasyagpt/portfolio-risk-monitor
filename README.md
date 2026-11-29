# Portfolio Risk Monitor

**Live app:** https://syasyagpt.github.io/portfolio-risk-monitor/

A free, account-free web app that helps retail investors in Malaysia see the risk in their own
share portfolio. Record each purchase once; the app shows what you hold, each holding's share of
your money, a short warning when one holding is too large, and a What-if tool. A one-tap demo
shows the full experience with an interactive chart.

Built for UiTM INV613 (AI & Digital Transformation Investment Strategy). A learning tool for
understanding exposure, not financial advice.

## Price mode in the published build

**No live market data.** Values come from one of:

| Mode | When | Label shown |
|---|---|---|
| Money invested | Your records, no prices | "Money invested", "Share of money invested", "Daily prices are unavailable" |
| Imported closing prices | You import a price file under History (optional) | "Imported closing prices" with the valuation date |
| Fictional demo prices | Demo portfolio only | "Fictional demo prices", to 27 Nov 2026 |

Automatic Bursa Malaysia prices are **not enabled**. The free tiers checked (29 Nov 2026) do not
clearly allow showing prices, or values derived from them, to the public on a website:
EODHD prohibits displaying or granting access to the data; Twelve Data's free tier bans
commercial use and allows external display only where a tier permits it; Alpha Vantage
licenses personal, non-commercial use on devices you own. `src/lib/prices.ts` defines a
`PriceProvider` interface so a licensed provider (behind a server that keeps the key) could be
added later without changing the frontend hosting.

## Privacy

- Purchases, sales, imported prices and questions are saved in **this browser only**
  (`localStorage`). No account, server or database.
- Links carry **no portfolio data**; a shared link opens the other person's own portfolio.
- The demo is a separate in-memory portfolio. Opening it, editing it or leaving it never changes
  your own records.
- "Why does this matter?" runs a small AI model **in your browser**. The first question
  downloads it (about 45 MB, once); your question is never sent anywhere.
- `History → Delete all my data` removes everything the app stored in this browser.

## Using it

1. **Add a purchase**: stock, purchase date, number of shares, price per share (RM). The total
   cost appears before you save. Fees are optional.
   - Stock search covers about 35 large Bursa Malaysia companies (names and codes, for
     convenience; check the code with your broker). Any other stock can be typed in, with an
     optional code.
   - **I know the amount I spent**: enter the amount and price; the app shows the implied number
     of shares (exact to 0.0001) and asks you to confirm the number on your contract note. It
     never rounds silently.
2. Add more purchases of the same stock, **record a sale** (you cannot sell more than you held on
   that date) or a **share split** from a holding's details. Edit or delete any transaction;
   deleting shows Undo.
3. **Risk**: read the warning, ask "Why does this matter?", or try a price change.
4. **History** (optional): import daily closing prices as `date,ticker,close_myr`. The ticker
   must match a stock's code or name. Earlier records from the previous version of the app
   (user-entered values and balance history) are kept here unchanged.

## How the figures are calculated

Money is stored in integer sen and shares in 1/10,000-share units, so totals are exact.
Code: `src/lib/ledger.ts`, `valuation.ts`, `model.ts`, `warnings.ts`.

| Figure | Calculation |
|---|---|
| Purchase cost | shares × price + fees |
| Sale proceeds | shares × price − fees |
| Cost method | Average cost: a sale removes cost in proportion to the shares sold; realised gain = proceeds − cost removed |
| Holdings value (each trading day) | shares held at that day's close (rebuilt from dated trades) × that day's close, summed. Excludes uninvested cash. |
| Missing prices | A day where a held stock has no close is skipped and flagged, never valued at zero |
| Unrealised gain | value at the latest complete valuation − remaining cost |
| Market gain (chart) | change in holdings value − purchase cost + sale proceeds, so trades are never counted as gains |
| % on the chart | time-weighted return: each day (value − that day's trades) ÷ previous value − 1, compounded; first day of holding: value ÷ cost − 1 |
| Concentration warning | largest weight **strictly above** 40% (unrounded); by value when prices cover every holding after the last trade, otherwise by money invested (labelled) |
| Daily volatility | sample standard deviation (n − 1) of the last 20 daily time-weighted returns; needs 21 roughly daily valuations |
| Below peak | latest time-weighted return index ÷ its peak − 1 |
| What-if | change = holding amount × % change; other holdings unchanged; basis is current value when available, otherwise money invested |

Splits multiply shares (cost basis unchanged); record bonus issues the same way. Dividends,
rights issues and other corporate actions are not handled. Limits (40%, 1.50%, 5%) are example
app settings, not rules.

## Demo data

`src/lib/demo.ts` generates a deterministic, dated closing-price history for four fictional
companies (weekdays 4 May – 27 Nov 2026) and six demo trades with RM8.50 fees. Not real market
data and never shown as a live quote.

## Why does this matter? (on-device AI)

`src/ai/embed.worker.ts` runs Transformers.js with the quantized `Xenova/all-MiniLM-L6-v2` model in
a Web Worker. It matches the question to a short curated note (`src/lib/notes.ts`) and shows the
source link, labelled **AI-matched**. If the model cannot load, a keyword-matched **Source note**
is shown instead. The model only chooses a note; the calculator supplies every figure.

| Topic | Source |
|---|---|
| Concentration risk, rebalancing, no fixed limit | FINRA, [Concentrate on Concentration Risk](https://syndication.finra.org/content/concentrate-concentration-risk-0) |
| Diversification, investment risk | SC Malaysia InvestSmart, [Understanding Investment Risks and Returns](https://investsmartsc.my/wp-content/uploads/2020/11/IS-Starter-Kit.pdf), section 2.4 |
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

Routes use the URL hash (`#/`, `#/holdings`, `#/risk`, `#/history`), so they load directly on
static hosting.

## Deployment

`.github/workflows/deploy.yml` tests, builds and publishes `dist/` to GitHub Pages on every push
to `main`, setting `BASE_PATH=/<repository>/`. Pages source: **GitHub Actions**.

## Verified cases (automated tests)

- 100 shares at RM2.00 cost RM200; at a RM2.10 close the holdings value is RM210 and the
  unrealised gain RM10 (+5%), before fees.
- A purchase that doubles the shares at an unchanged price doubles the value with no market gain.
- A stock contributes zero before its purchase date; edits and sales change only the right dates.
- Selling more than was held on a date is rejected.
- Missing prices are skipped and flagged, never valued at zero.
- Earlier-version records migrate unchanged; the old storage key is not modified.
- The demo is deterministic and shows a concentration warning.

## Recording path (assignment video)

1. Open the live app: an empty portfolio with **Add a purchase** and **Try the demo**.
2. Tap **Try the demo**. Point to the holdings value, the valuation date and the "Fictional demo
   prices" label.
3. On the chart, hover, tap or drag to a point (or use the arrow keys). Read the date, holdings
   value and market gain, and note the percentage is a time-weighted return that excludes buying
   and selling.
4. Read the warning: Sinar Tech is above the app's 40% example limit by value, and why that
   matters. Tap **Try a price drop** to show the RM and % effect of −20%.
5. Ask "Why does one big holding matter?" to show the AI-matched FINRA note and its source link.
6. Tap **Exit demo** to show your own portfolio is still empty.

## Credits

Charts by TradingView Lightweight Charts™, Copyright © 2025 TradingView, Inc.,
https://www.tradingview.com/. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
