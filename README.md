# Portfolio Risk Monitor

**Live app:** https://syasyagpt.github.io/portfolio-risk-monitor/

A free, account-free web app that helps retail investors in Malaysia see the risk in their own
share portfolio. Record each purchase once; the app shows what you hold, each holding's share of
the portfolio, a short warning when a risk check is above its review setting, and a what-if tool.
A one-tap demo shows the full experience with a daily chart.

Built for UiTM INV613 (AI & Digital Transformation Investment Strategy). A learning tool for
understanding exposure, not financial advice.

## Run it

Needs Node.js 18 or later.

```powershell
npm install
```

```powershell
npm run dev
```

| Command | What it does |
|---|---|
| `npm run dev` | Dev server at http://localhost:5173 |
| `npm test` | Unit tests (Vitest) |
| `npm run build` | Type-checks and builds `dist/` |
| `npm run preview` | Serves the production build |

To preview exactly what GitHub Pages serves (base path `/portfolio-risk-monitor/`):

```powershell
$env:BASE_PATH='/portfolio-risk-monitor/'; npm run build; npx vite preview --base /portfolio-risk-monitor/ --port 4173
```

Routes use the URL hash (`#/`, `#/holdings`, `#/risk`, `#/history`), so they load directly on
static hosting. No trade or question data is ever put in the URL.

## Data sources and price mode

**No live market data.** Values come from one of:

| Mode | When | Label shown |
|---|---|---|
| Money invested | Your records, no prices | "Remaining purchase cost", "Share of money invested" and the price status line |
| Imported closing prices | You import a price file under History (optional) | "Imported closing prices" with the latest complete valuation date |
| Fictional demo prices | Demo portfolio only | "Fictional demo prices", to 27 Nov 2026 |

With no prices the app says: "Stock search fills in the name and code. Add closing prices to see
a daily chart." Stocks with no prices, or prices older than the rest, are named beside the stock
field and where the chart would be.

Automatic Bursa Malaysia prices are **not enabled**. The free tiers checked (29 Nov 2026) do not
clearly allow showing prices, or values derived from them, to the public on a website: EODHD
prohibits displaying or granting access to the data; Twelve Data's free tier bans commercial use
and allows external display only where a tier permits it; Alpha Vantage licenses personal,
non-commercial use on devices you own. `src/lib/prices.ts` defines a `PriceProvider` interface
so a licensed provider (behind a server that keeps the key) could be added later.

### Importing closing prices

History → Closing prices. Download the template (`price-template.csv`, columns
`date,ticker,close_myr`), one row per stock per trading day, e.g. `2026-11-27,1155,10.20`. The
ticker must match a stock's code or name. Before anything is saved, a preview shows the date
range, tickers, accepted and rejected rows (with the line and reason). A row repeated in the file
keeps the first copy; a row that differs from an already-imported close replaces it and is
counted as a conflict; identical rows are counted as unchanged. **Cancel** discards the file.

## Using it

1. **Add a purchase**: stock, purchase date, number of shares, price per share (RM). Fees are
   optional. Errors appear beside each field and your entries are kept.
   - Stock search covers about 35 large Bursa Malaysia companies (names and codes, for
     convenience; check the code with your broker). Any other stock can be typed in with an
     optional code.
   - **I know the amount I spent**: the app shows the implied number of shares (exact to
     0.0001) and asks you to confirm the number on your contract note. It never rounds silently.
2. From a holding's details: **Buy more**, **Record a sale** or **Share split**. Edit or delete
   any transaction; deleting shows Undo.
3. **Risk**: the warning, risk checks, what-if, and optional Ask AI.
4. **History**: all transactions, closing-price import, earlier-version records, and Your data
   (backup, restore, delete).

### The ledger is checked as a whole

Every change (add, edit, delete, undo, restore, and data loaded from the browser) is checked
against the full dated ledger. A change that would make a later sale or split impossible is
blocked with a message naming the stock and date, e.g. "Lembah Foods (demo): the sale on 6 Oct
2026 would no longer be possible. Sells 400 shares on 6 Oct 2026 but only 0 were held then.
Change or delete that sale first."

If saved data already contains an impossible transaction (for example from an older version),
it is **kept**, tagged "Needs fixing" under History, and **left out of every figure** until you
edit or delete it. A banner says how many are excluded.

## How the figures are calculated

Money is stored in integer sen and shares in 1/10,000-share units, so totals are exact.
Code: `src/lib/ledger.ts`, `valuation.ts`, `model.ts`, `warnings.ts`, `portfolio.ts`.

| Figure (label in the app) | Calculation |
|---|---|
| Purchase cost | shares × price + fees |
| Sale proceeds | shares × price − fees |
| Remaining purchase cost | Average cost: a sale removes cost in proportion to the shares sold |
| Realised from sales | proceeds − cost removed |
| Holdings value | on each valued day: shares held after that day's trades × that day's close, summed. Excludes uninvested cash |
| Gain/loss on open holdings | holdings value at the latest complete valuation − remaining purchase cost |
| Market gain (chart, RM) | change in holdings value − purchases + sale proceeds, so buying and selling are never counted as gains |
| Period return (chart, %) | time-weighted: each day (value − that day's trades) ÷ previous valued day − 1, compounded; first day of a holding period: value ÷ cost − 1. Shown separately from the RM market gain |
| Portfolio weight | holding ÷ total, by value when prices cover every holding, otherwise by money invested (labelled) |
| Concentration check | largest weight **strictly above** 40% (unrounded) |
| Daily volatility | sample standard deviation (n − 1) of the last 20 daily time-weighted returns; needs 21 valued days with no gaps |
| Below peak (drawdown) | latest time-weighted return index ÷ its peak − 1 |
| What-if | change = holding amount × % change; other holdings unchanged; new total = total + change |

Same-day order: split, then buys, then sells. Trades take effect at that day's close.

**Missing or stale prices.** No Bursa trading calendar is bundled. A day on which a held stock
has no close, and any weekday between two priced days with no close at all (a holiday or missing
data, which cannot be told apart), is left as a visible gap on the chart, never valued at zero.
The next return covers several days and is marked † in the table; it is never counted as one
daily return. If a gap falls in the last 21 valued days, daily volatility shows as not
assessable with the reason.

**Cash, fees, dividends and corporate actions.** Uninvested cash is not tracked. Fees you enter
are part of cost and reduce sale proceeds. Dividends are not included. Splits and bonus issues
can be recorded as a split (cost basis unchanged); rights issues and other corporate actions are
not handled.

Empty, cost-only, fully sold and short-history portfolios show plain messages, never NaN or
infinity. The 40%, 1.50% and 5% values are labelled example review settings, not rules.

## Warnings

Deterministic rules (`src/lib/warnings.ts`). Each names the holding or metric, the observed value
and basis, the trigger and the app setting, and links one source:

| Check | Source |
|---|---|
| Concentration | FINRA, [Concentrate on Concentration Risk](https://syndication.finra.org/content/concentrate-concentration-risk-0) |
| Below peak | SC Malaysia InvestSmart, [Understanding Investment Risks and Returns](https://investsmartsc.my/wp-content/uploads/2020/11/IS-Starter-Kit.pdf), section 2.4 |
| Volatility | CFA Institute, [Portfolio Mathematics](https://www.cfainstitute.org/insights/professional-learning/refresher-readings/2026/portfolio-mathematics) |

Demo figures: Sinar Tech (demo) is 46.5% of the RM17,630.00 portfolio value; a −20% what-if
changes the total by −RM1,638.00 (−9.29%) to RM15,992.00.

## Ask AI (optional, on-device)

`src/ai/embed.worker.ts` runs Transformers.js with the quantized `Xenova/all-MiniLM-L6-v2` model
in a Web Worker. It only **chooses** one of the reviewed notes in `src/lib/notes.ts` (or none); it
never writes text or figures. The first question downloads the model and runtime (about 45 MB,
once); the question stays in the browser.

| Result label | When |
|---|---|
| AI-matched note | The model's best match is above the confidence threshold |
| No relevant note found | Low-confidence or unrelated question |
| Source note (keyword match) | Offline, or the model cannot load; the reason is shown |

## Privacy and backup

- Records are saved in **this browser only** (`localStorage`). No account, server, analytics or
  database. A shared link opens the other person's own, separate portfolio.
- The demo is a separate in-memory portfolio; it never changes your records.
- **Download backup** saves a JSON file. **Restore backup** checks the file (format, version,
  every record, and the whole ledger), shows a preview, warns before replacing existing records,
  and writes all or nothing.
- History → **Delete all my data** removes everything the app stored in this browser.

## Demo data

`src/lib/demo.ts` generates a deterministic, dated closing-price history for four fictional
companies (weekdays 4 May – 27 Nov 2026) and six demo trades with RM8.50 fees. Not real market
data and never shown as a live quote.

## Tests

`npm test` runs 67 unit tests (`src/lib/*.test.ts`), including:

- Deleting the 12 May Lembah Foods purchase is blocked; if saved anyway, the orphaned 6 Oct sale
  is excluded from every figure and deleting it repairs the ledger.
- Valid deletes and undo, editing a purchase below a later sale, a split with no shares held.
- Independent worked example: RM1,234.56 spent at RM0.875 with RM5.40 fees implies 1,404.7542
  shares; 1,404 shares cost RM1,233.90, are worth RM1,291.68 at RM0.92 (+RM57.78, +4.68%); selling
  404 at RM0.95 with RM3 fees realises RM25.75 and leaves RM878.85 cost.
- A purchase at an unchanged price adds no market gain; fees; splits.
- Missing sessions and missing weekdays create gaps and make volatility not assessable.
- Cost-only portfolio weights and price status copy; empty and fully sold portfolios.
- Demo scenario maths (46.5%, −RM1,638.00).
- Import preview counts; backup round trip and rejection of malformed, foreign, unsupported,
  damaged, impossible and oversized files.

## Verified in the browser (29 Nov 2026, production build, emulated)

Checked on the built site served at `/portfolio-risk-monitor/` in the Claude desktop browser
pane with viewport emulation, not on physical phones:

- 320, 375/390 and 1440 px: no horizontal scroll; long stock names and RM12,340,000.00 amounts fit.
- First visit, field errors, manual stock with code, sale, refresh, invalid delete blocked with
  its message, import preview (accepted, rejected, duplicate), chart gap for missing weekdays.
- Chart: keyboard (Home/End/arrows), touch drag in mobile emulation (clamps at both edges),
  resize while open from 375 to 1440 to 320 px; table view.
- Risk: volatility not assessable with reason; −20% what-if; Ask AI relevant question
  (AI-matched note), unrelated question (No relevant note found), Worker blocked (keyword
  fallback with reason).
- Backup captured, storage cleared, restored and reloaded in the same browser profile (a
  simulation of moving browsers, not a second device); overwrite warning; damaged and impossible
  files rejected.
- A saved ledger with an orphaned sale: banner and "Needs fixing" tag, figures exclude it,
  deleting it repairs the ledger, and Undo cannot bring it back.
- Demo isolation, Back button, Escape closes the form and returns focus, 44 px touch targets on
  touch screens.

## Not yet done (suggested)

These have **not** been carried out; no results are claimed.

- **Physical phone pass** on one iPhone (Safari) and one Android (Chrome): add a purchase, drag
  the chart, open Risk, rotate the phone, and back up then restore.
- **Small classmate trial** (3–5 people), three tasks, noting time and where they hesitate:
  1. Enter a purchase of 100 shares of any stock at RM2.00.
  2. In the demo, find the holdings value on a chosen chart date.
  3. Explain in your own words what the top warning means.

## Recording path (assignment video)

Uses only steps verified above.

1. Open the live app: an empty portfolio with **Add a purchase** and **Try the demo**.
2. Tap **Try the demo**. Point to the holdings value, the valuation date and the "Fictional demo
   prices" label.
3. Drag or use the arrow keys on the chart. Read the date, holdings value, RM market gain and the
   separate period return.
4. Read the warning: Sinar Tech (demo) is 46.5% of portfolio value, above the app's 40% review
   setting, with the FINRA source. Tap **Try a price drop** to show −RM1,638.00 (−9.29%) at −20%.
5. Ask "Why does one big holding matter?" to show the matched note and its source.
6. Tap **Exit demo** to show your own records are unchanged.

## Lecturer brief alignment

- **Abstract (PDF, ≤300 words)** and **video (≤6 minutes)** are separate deliverables. The video
  must identify the team and include formal individual photos of each member.
- How the prototype links to the course: **portfolio weights** (share of value or money
  invested), **volatility** (sample standard deviation of daily returns), **drawdown** (below
  peak) and **scenario analysis** (what-if price change), with labelled example settings and a
  demo-only AI note matcher grounded in the calculated figures.

## Deployment

`.github/workflows/deploy.yml` tests, builds and publishes `dist/` to GitHub Pages on every push
to `main`, setting `BASE_PATH=/<repository>/`. Pages source: **GitHub Actions**.

## Credits

Charts by TradingView Lightweight Charts™, Copyright © 2025 TradingView, Inc.,
https://www.tradingview.com/. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
