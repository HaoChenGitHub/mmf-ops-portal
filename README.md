# MMF Treasury Ops — Deposit Optimizer & SFC Compliance Portal

Institutional Money Market Fund (MMF) deposit placement optimization and pre-trade compliance portal modeled on the **HGHKD (`H/GHKD`, HKD ACT/365)** and **HGUSD (`H/GUSD`, USD ACT/360)** multi-day liquidity master template and **HK SFC UT Code Chapter 8.2** guidelines.

## Key Features
- **8-Day Liquidity Horizon & Pro Forma Grid (`T+0` to `T+6` + Holiday support):** Reproduces `Cash for Investment`, Routine Full Roll (`O/N`, `T/N`, `Weekly TD` roll schedule), HSBC Custodian Cash (`< 10%`), Daily Liquidity (`> 7.5%`), Weekly Liquidity (`> 15%`), and interactive Pro Forma cashflow adjustments including stress-testing inflows/outflows.
- **Horizon-Aware Simplex LP Deposit Optimizer:** Maximizes portfolio yield across tenors (`O/N`–`6M`) and approved issuers while keeping all 8 days compliant on custodian cash, DLA/WLA, Phoenix WAM (`< 60d`), and single-issuer exposure (`< 10%`), with ticket rounding and deal Lock/Pin overrides.
- **Native Excel (`.xlsm`/`.xlsx`/`.csv`) & Copy-Paste Ingestion:** Directly upload an MM Master Template workbook (`HGHKD` & `HGUSD` tabs), paste tabular data from Excel/Bloomberg with auto-detected column mapping, and export multi-sheet `.xlsx` Deal Blotter + Compliance Check workbooks.
- **100% Client-Side Privacy:** All portfolio calculations and `localStorage` persistence run strictly in the browser.

## Development
```bash
npm install
npm test
npm run dev
```
