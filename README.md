# FlowLedger — Personal Expense Tracker

A fast, private, offline-first personal expense tracker built with vanilla **HTML**, **CSS**, and **JavaScript**. It requires no build step, backend, or external dependencies, and defaults to **Indian Rupee (`INR` / `₹`)** formatting with optional multi-currency support.

## Features

- **Summary KPIs:** Net balance (with surplus/deficit status and savings rate), total income, total expenses (with average entry size), and a monthly budget progress tracker (`On track`, `Near limit`, `Over budget`).
- **Interactive Analytics (zero-dependency SVG):**
  - **Spending by Category:** Donut chart with hover/focus totals and a clickable legend that filters the ledger.
  - **6-Month Cash Flow:** Grouped bar chart comparing income vs. expenses with keyboard/pointer readouts; click any month to switch the reporting period.
- **Quick Add & Full CRUD:**
  - Segmented Expense / Income entry form with category switching, description suggestions (`<datalist>`), payment methods, and optional notes.
  - Keeps your selected type, date, and payment method after submitting for fast batch entry.
  - Native `<dialog>` edit modal with an unsaved-changes guard.
  - Delete and Clear All actions with **Undo** toast notifications.
- **Search, Filter & Sort:**
  - Live debounced search across description, category, payment method, and notes.
  - Filters by type, category, and payment method with removable active filter chips and filtered net totals.
  - Clickable sortable column headers (`Date`, `Description`, `Category`, `Amount`) that reorder existing table rows in place.
  - Container-query responsive layout that transforms the ledger table into stacked cards on narrow screens.
- **Settings & Data Management:**
  - Three-state appearance switcher: **System**, **Light**, and **Dark** (respects OS preference by default and avoids flashes on load).
  - Currency selector (`INR ₹` default, plus `USD $`, `EUR €`, `GBP £`, `JPY ¥`) and editable monthly budget (`0` disables tracking).
  - **Export CSV** (UTF-8 BOM with spreadsheet formula-injection neutralization).
  - **Export / Import JSON Backup** with schema validation and **Merge** or **Replace** options.
  - Starter sample data (40 entries across 6 months) that can be dismissed or cleared anytime.
- **Privacy & Sync:** All data stays in your browser's `localStorage` and synchronizes across open tabs automatically. Print-friendly styles are included.

## Project Structure

```text
Expense Tracker/
├── index.html       # Semantic markup, forms, table, native dialogs, toast region
├── css/
│   └── styles.css   # Light/dark tokens, responsive layout, container queries, print styles
├── js/
│   ├── data.js      # Constants, timezone-safe calendar dates, storage, CSV/JSON helpers
│   ├── charts.js    # Interactive SVG donut and 6-month cash flow bar charts
│   └── app.js       # State controller, CRUD, sorting, filtering, modals, toasts
└── README.md
```

## Getting Started

Because the app uses plain ordered `<script defer>` tags (no ES module CORS restrictions or bundler), you can run it either way:

1. **Open directly:** Double-click `index.html` to open it in any modern browser.
2. **Or serve locally:**
   ```bash
   python -m http.server 4173 --bind 127.0.0.1
   ```
   Then visit `http://127.0.0.1:4173/`.

## Keyboard Shortcuts

| Key | Action |
| --- | --- |
| `N` | Jump to and focus the **Amount** field in New Transaction |
| `/` | Focus the **Search transactions** input |
| `Esc` | Close an open dialog (triggers unsaved-changes check in Edit) |

Shortcuts are automatically ignored while typing in an input, select, or textarea, or while a modal dialog is open.

## Data Storage & Backup

- **Ledger state key:** `flowledger-state-v1` (schema `version: 2`, stores transactions, currency, monthly budget, and sample banner state).
- **Theme preference key:** `flowledger-color-scheme` (`light` or `dark`; removed when set to `System`).
- **Offline safety:** If `localStorage` is blocked or full, FlowLedger warns you and continues running in memory for the current session.
- **CSV export safety:** Cells starting with `=`, `+`, `-`, `@`, tab, or carriage return are prefixed with `'` to prevent spreadsheet formula injection.

## Accessibility & Browser Support

- Semantic HTML landmarks, skip link, keyboard-accessible charts, labeled table region, and visible focus outlines.
- Form validation appears only after interaction or submit (`:user-invalid` with a `WeakMap` fallback and synced `aria-invalid` / `aria-describedby` live announcements).
- Native `<dialog>` modals and `popover="manual"` toasts with graceful fallbacks when newer platform APIs (`closedby`, Invoker Commands, `moveBefore()`, `Temporal`, `appearance: base-select`, `light-dark()`) are unavailable.
- Supports **Forced Colors Mode** (Windows High Contrast) and `prefers-reduced-motion`.
