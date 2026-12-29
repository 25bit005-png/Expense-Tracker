/* ==========================================================================
   FlowLedger — Data Layer, Safe Calendar Dates, Storage & Import/Export
   ========================================================================== */

window.FlowLedger = window.FlowLedger || {};

(function (FL) {
  "use strict";

  const STORAGE_KEY = "flowledger-state-v1";
  const SCHEME_KEY = "flowledger-color-scheme";
  const MAX_IMPORT_RECORDS = 5000;

  const CURRENCIES = {
    INR: { code: "INR", symbol: "₹", locale: "en-IN", label: "INR (₹)" },
    USD: { code: "USD", symbol: "$", locale: "en-US", label: "USD ($)" },
    EUR: { code: "EUR", symbol: "€", locale: "de-DE", label: "EUR (€)" },
    GBP: { code: "GBP", symbol: "£", locale: "en-GB", label: "GBP (£)" },
    JPY: { code: "JPY", symbol: "¥", locale: "ja-JP", label: "JPY (¥)" },
  };

  // Colors verified for legibility on both light and dark surfaces
  const CATEGORIES = {
    expense: [
      { id: "food", label: "Food & Dining", color: "#ea580c" },
      { id: "groceries", label: "Groceries", color: "#16a34a" },
      { id: "housing", label: "Housing & Rent", color: "#2563eb" },
      { id: "transport", label: "Transport", color: "#0891b2" },
      { id: "utilities", label: "Utilities & Bills", color: "#d97706" },
      { id: "shopping", label: "Shopping", color: "#db2777" },
      { id: "health", label: "Health & Fitness", color: "#0d9488" },
      { id: "entertainment", label: "Entertainment", color: "#7c3aed" },
      { id: "subscriptions", label: "Subscriptions", color: "#6366f1" },
      { id: "travel", label: "Travel", color: "#0284c7" },
      { id: "education", label: "Education", color: "#4f46e5" },
      { id: "other_expense", label: "Other", color: "#64748b" },
    ],
    income: [
      { id: "salary", label: "Salary", color: "#059669" },
      { id: "freelance", label: "Freelance", color: "#0284c7" },
      { id: "investments", label: "Investments", color: "#7c3aed" },
      { id: "bonus", label: "Bonus & Rewards", color: "#d97706" },
      { id: "refund", label: "Refund", color: "#0d9488" },
      { id: "gift", label: "Gift", color: "#db2777" },
      { id: "other_income", label: "Other Income", color: "#64748b" },
    ],
  };

  const PAYMENT_METHODS = [
    { id: "card", label: "Credit / Debit Card" },
    { id: "bank", label: "Bank Transfer" },
    { id: "upi", label: "UPI / Instant Pay" },
    { id: "cash", label: "Cash" },
    { id: "wallet", label: "Digital Wallet" },
  ];

  const ALL_CATEGORIES_MAP = new Map();
  for (const type of ["expense", "income"]) {
    for (const cat of CATEGORIES[type]) {
      ALL_CATEGORIES_MAP.set(cat.id, { ...cat, type });
    }
  }

  const PAYMENT_MAP = new Map(PAYMENT_METHODS.map((m) => [m.id, m.label]));

  const DEFAULT_TITLE_SUGGESTIONS = {
    expense: [
      "Grocery run",
      "Monthly rent",
      "Electricity bill",
      "Internet bill",
      "Coffee & snacks",
      "Metro / Fuel",
      "Dinner out",
      "Streaming subscription",
      "Pharmacy",
    ],
    income: [
      "Monthly salary",
      "Freelance project",
      "Dividend payout",
      "Cashback refund",
      "Consulting fee",
    ],
  };

  function getCategory(id) {
    return ALL_CATEGORIES_MAP.get(id) || { id: "other_expense", label: "Other", color: "#64748b", type: "expense" };
  }

  function getPaymentLabel(id) {
    return PAYMENT_MAP.get(id) || "Other";
  }

  /* ------------------------------------------------------------------------
     Location-agnostic Calendar Dates (Temporal when available + local fallback)
     Never parse YYYY-MM-DD via new Date("YYYY-MM-DD") to avoid timezone drift.
     ------------------------------------------------------------------------ */
  const pad2 = (n) => String(n).padStart(2, "0");

  function hasTemporal() {
    return typeof globalThis.Temporal !== "undefined" &&
      typeof globalThis.Temporal.PlainDate !== "undefined" &&
      typeof globalThis.Temporal.PlainYearMonth !== "undefined";
  }

  function todayISO() {
    if (hasTemporal()) {
      return globalThis.Temporal.Now.plainDateISO().toString();
    }
    const now = new Date();
    return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
  }

  function parsePlainDate(iso) {
    if (typeof iso !== "string") return null;
    const match = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) return null;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    if (hasTemporal()) {
      try {
        const pd = globalThis.Temporal.PlainDate.from({ year, month, day }, { overflow: "reject" });
        return { year: pd.year, month: pd.month, day: pd.day };
      } catch {
        return null;
      }
    }
    if (month < 1 || month > 12 || day < 1 || day > 31) return null;
    const check = new Date(year, month - 1, day);
    if (check.getFullYear() !== year || check.getMonth() !== month - 1 || check.getDate() !== day) {
      return null;
    }
    return { year, month, day };
  }

  function dateKeyInt(iso) {
    const p = parsePlainDate(iso);
    if (!p) return 0;
    return p.year * 10000 + p.month * 100 + p.day;
  }

  function yearMonthOf(iso) {
    const p = parsePlainDate(iso);
    if (!p) return todayYearMonth();
    return `${p.year}-${pad2(p.month)}`;
  }

  function todayYearMonth() {
    const today = todayISO();
    return today.slice(0, 7);
  }

  function addMonthsYM(ym, delta) {
    const match = String(ym).match(/^(\d{4})-(\d{2})$/);
    if (!match) return todayYearMonth();
    const year = Number(match[1]);
    const month = Number(match[2]);
    if (hasTemporal()) {
      try {
        const next = globalThis.Temporal.PlainYearMonth.from({ year, month, calendar: "iso8601" })
          .add({ months: delta });
        return next.toString();
      } catch {
        // Fall through to local calendar math
      }
    }
    const total = year * 12 + (month - 1) + delta;
    const nextYear = Math.floor(total / 12);
    const nextMonth = ((total % 12) + 12) % 12 + 1;
    return `${nextYear}-${pad2(nextMonth)}`;
  }

  function dateInMonth(ym, targetDay) {
    const match = String(ym).match(/^(\d{4})-(\d{2})$/);
    if (!match) return todayISO();
    const year = Number(match[1]);
    const month = Number(match[2]);
    if (hasTemporal()) {
      const clamped = globalThis.Temporal.PlainDate.from(
        { year, month, day: Math.min(28, Math.max(1, targetDay)) },
        { overflow: "constrain" }
      );
      const daysInMonth = clamped.daysInMonth;
      const finalDay = Math.min(daysInMonth, Math.max(1, targetDay));
      return `${year}-${pad2(month)}-${pad2(finalDay)}`;
    }
    const maxDay = new Date(year, month, 0).getDate();
    return `${year}-${pad2(month)}-${pad2(Math.min(maxDay, Math.max(1, targetDay)))}`;
  }

  function formatDisplayDate(iso) {
    const p = parsePlainDate(iso);
    if (!p) return iso;
    const localDate = new Date(p.year, p.month - 1, p.day);
    return new Intl.DateTimeFormat(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
    }).format(localDate);
  }

  function formatMonthLabel(ym, style = "long") {
    const match = String(ym).match(/^(\d{4})-(\d{2})$/);
    if (!match) return ym;
    const localDate = new Date(Number(match[1]), Number(match[2]) - 1, 1);
    return new Intl.DateTimeFormat(undefined, {
      month: style,
      year: style === "short" ? undefined : "numeric",
    }).format(localDate);
  }

  function formatMonthYearShort(ym) {
    const match = String(ym).match(/^(\d{4})-(\d{2})$/);
    if (!match) return ym;
    const localDate = new Date(Number(match[1]), Number(match[2]) - 1, 1);
    return new Intl.DateTimeFormat(undefined, {
      month: "short",
      year: "numeric",
    }).format(localDate);
  }

  /* ------------------------------------------------------------------------
     Currency Formatting
     ------------------------------------------------------------------------ */
  function detectDefaultCurrency() {
    return "INR";
  }

  function getCurrencyMeta(code) {
    return CURRENCIES[code] || CURRENCIES.INR;
  }

  function formatCurrency(amount, code, compact = false) {
    const meta = getCurrencyMeta(code);
    const digits = meta.code === "JPY" ? 0 : compact ? 0 : 2;
    try {
      return new Intl.NumberFormat(meta.locale, {
        style: "currency",
        currency: meta.code,
        notation: compact ? "compact" : "standard",
        maximumFractionDigits: compact ? 1 : digits,
        minimumFractionDigits: compact ? 0 : digits,
      }).format(amount);
    } catch {
      return `${meta.symbol}${Number(amount).toFixed(digits)}`;
    }
  }

  /* ------------------------------------------------------------------------
     Unique ID & Validation
     ------------------------------------------------------------------------ */
  function createId() {
    if (globalThis.crypto && typeof globalThis.crypto.randomUUID === "function") {
      return globalThis.crypto.randomUUID();
    }
    return `tx-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  }

  function sanitizeTransaction(raw) {
    if (!raw || typeof raw !== "object") return null;
    const type = raw.type === "income" ? "income" : raw.type === "expense" ? "expense" : null;
    if (!type) return null;

    const amount = Number(raw.amount);
    if (!Number.isFinite(amount) || amount <= 0 || amount > 999999999.99) return null;

    const title = String(raw.title ?? "").trim().slice(0, 80);
    if (!title) return null;

    const date = typeof raw.date === "string" && parsePlainDate(raw.date) ? raw.date : null;
    if (!date) return null;

    const validCats = CATEGORIES[type];
    const fallbackCat = type === "income" ? "other_income" : "other_expense";
    const category = validCats.some((c) => c.id === raw.category) ? raw.category : fallbackCat;
    const payment = PAYMENT_MAP.has(raw.payment) ? raw.payment : "card";
    const notes = String(raw.notes ?? "").trim().slice(0, 240);
    const id = typeof raw.id === "string" && raw.id.trim().length > 0 && raw.id.length <= 64
      ? raw.id.trim()
      : createId();
    const createdAt = Number.isFinite(Number(raw.createdAt)) ? Number(raw.createdAt) : Date.now();

    return {
      id,
      type,
      amount: Math.round(amount * 100) / 100,
      title,
      category,
      date,
      payment,
      notes,
      createdAt,
    };
  }

  function sanitizeSettings(raw) {
    const defaultCurrency = detectDefaultCurrency();
    const currency = raw && CURRENCIES[raw.currency] ? raw.currency : defaultCurrency;
    const defaultBudget = currency === "INR" ? 45000 : currency === "JPY" ? 280000 : 2500;
    const budgetRaw = raw && Number.isFinite(Number(raw.monthlyBudget)) ? Number(raw.monthlyBudget) : defaultBudget;
    return {
      currency,
      monthlyBudget: Math.max(0, Math.min(999999999, Math.round(budgetRaw * 100) / 100)),
    };
  }

  /* ------------------------------------------------------------------------
     Starter Sample Data (anchored relative to current month)
     ------------------------------------------------------------------------ */
  function createSampleTransactions(currency) {
    const scale = currency === "INR" ? 16 : currency === "JPY" ? 110 : 1;
    const round = (n) => {
      const val = n * scale;
      if (currency === "JPY") return Math.round(val / 100) * 100;
      if (currency === "INR") return Math.round(val / 10) * 10;
      return Math.round(val * 100) / 100;
    };

    const currentYM = todayYearMonth();
    const todayDay = parsePlainDate(todayISO())?.day || 15;
    const dCurr = (offsetDay) => dateInMonth(currentYM, Math.max(1, Math.min(todayDay, offsetDay)));
    const dPrev = (monthsBack, day) => dateInMonth(addMonthsYM(currentYM, -monthsBack), day);

    const now = Date.now();
    const rawItems = [
      // Current month
      { type: "income", amount: round(4200), title: "Monthly salary", category: "salary", date: dCurr(1), payment: "bank", notes: "Direct deposit" },
      { type: "expense", amount: round(1250), title: "Apartment rent", category: "housing", date: dCurr(2), payment: "bank", notes: "Monthly lease" },
      { type: "expense", amount: round(142.8), title: "Weekly supermarket groceries", category: "groceries", date: dCurr(4), payment: "card", notes: "Fresh produce & staples" },
      { type: "expense", amount: round(78.5), title: "Electricity & water bill", category: "utilities", date: dCurr(6), payment: "upi", notes: "Auto-pay cleared" },
      { type: "expense", amount: round(44.2), title: "Metro pass & ride shares", category: "transport", date: dCurr(8), payment: "upi", notes: "Commute expenses" },
      { type: "expense", amount: round(15.99), title: "Cloud storage & music plan", category: "subscriptions", date: dCurr(10), payment: "card", notes: "Recurring monthly" },
      { type: "income", amount: round(650), title: "UI design freelance project", category: "freelance", date: dCurr(11), payment: "bank", notes: "Milestone 1 invoice" },
      { type: "expense", amount: round(62.4), title: "Dinner with friends", category: "food", date: dCurr(12), payment: "card", notes: "Split bill" },
      { type: "expense", amount: round(96.0), title: "Running shoes & gym gear", category: "shopping", date: dCurr(14), payment: "card", notes: "Weekend sale" },
      { type: "expense", amount: round(54.0), title: "Pharmacy & vitamins", category: "health", date: dCurr(15), payment: "wallet", notes: "" },
      { type: "expense", amount: round(29.5), title: "Cinema tickets & popcorn", category: "entertainment", date: dCurr(16), payment: "upi", notes: "Friday night" },

      // Previous months for meaningful 6-month trend chart
      { type: "income", amount: round(4200), title: "Monthly salary", category: "salary", date: dPrev(1, 1), payment: "bank", notes: "" },
      { type: "income", amount: round(420), title: "Weekend tutoring workshop", category: "freelance", date: dPrev(1, 18), payment: "upi", notes: "" },
      { type: "expense", amount: round(1250), title: "Apartment rent", category: "housing", date: dPrev(1, 2), payment: "bank", notes: "" },
      { type: "expense", amount: round(310), title: "Groceries & pantry", category: "groceries", date: dPrev(1, 9), payment: "card", notes: "" },
      { type: "expense", amount: round(185), title: "Dining & cafes", category: "food", date: dPrev(1, 14), payment: "upi", notes: "" },
      { type: "expense", amount: round(240), title: "Train tickets & hotel", category: "travel", date: dPrev(1, 21), payment: "card", notes: "Short weekend trip" },
      { type: "expense", amount: round(112), title: "Internet & electricity", category: "utilities", date: dPrev(1, 24), payment: "bank", notes: "" },

      { type: "income", amount: round(4100), title: "Monthly salary", category: "salary", date: dPrev(2, 1), payment: "bank", notes: "" },
      { type: "expense", amount: round(1250), title: "Apartment rent", category: "housing", date: dPrev(2, 2), payment: "bank", notes: "" },
      { type: "expense", amount: round(290), title: "Groceries", category: "groceries", date: dPrev(2, 11), payment: "card", notes: "" },
      { type: "expense", amount: round(340), title: "Online course enrollment", category: "education", date: dPrev(2, 15), payment: "card", notes: "Annual access" },
      { type: "expense", amount: round(130), title: "Utilities & mobile", category: "utilities", date: dPrev(2, 20), payment: "upi", notes: "" },

      { type: "income", amount: round(4100), title: "Monthly salary", category: "salary", date: dPrev(3, 1), payment: "bank", notes: "" },
      { type: "income", amount: round(180), title: "Index fund dividend", category: "investments", date: dPrev(3, 16), payment: "bank", notes: "" },
      { type: "expense", amount: round(1250), title: "Apartment rent", category: "housing", date: dPrev(3, 2), payment: "bank", notes: "" },
      { type: "expense", amount: round(415), title: "Household supplies & clothes", category: "shopping", date: dPrev(3, 12), payment: "card", notes: "" },
      { type: "expense", amount: round(265), title: "Groceries & dining", category: "food", date: dPrev(3, 19), payment: "upi", notes: "" },
      { type: "expense", amount: round(98), title: "Utilities", category: "utilities", date: dPrev(3, 25), payment: "bank", notes: "" },

      { type: "income", amount: round(4100), title: "Monthly salary", category: "salary", date: dPrev(4, 1), payment: "bank", notes: "" },
      { type: "expense", amount: round(1250), title: "Apartment rent", category: "housing", date: dPrev(4, 2), payment: "bank", notes: "" },
      { type: "expense", amount: round(305), title: "Groceries", category: "groceries", date: dPrev(4, 8), payment: "card", notes: "" },
      { type: "expense", amount: round(190), title: "Annual health checkup", category: "health", date: dPrev(4, 17), payment: "card", notes: "" },
      { type: "expense", amount: round(165), title: "Entertainment & dining", category: "entertainment", date: dPrev(4, 23), payment: "wallet", notes: "" },

      { type: "income", amount: round(4100), title: "Monthly salary", category: "salary", date: dPrev(5, 1), payment: "bank", notes: "" },
      { type: "income", amount: round(310), title: "Quarterly cashback bonus", category: "bonus", date: dPrev(5, 22), payment: "wallet", notes: "" },
      { type: "expense", amount: round(1250), title: "Apartment rent", category: "housing", date: dPrev(5, 2), payment: "bank", notes: "" },
      { type: "expense", amount: round(320), title: "Groceries", category: "groceries", date: dPrev(5, 10), payment: "card", notes: "" },
      { type: "expense", amount: round(210), title: "Transport & fuel", category: "transport", date: dPrev(5, 18), payment: "card", notes: "" },
      { type: "expense", amount: round(140), title: "Utilities & subscriptions", category: "utilities", date: dPrev(5, 26), payment: "bank", notes: "" },
    ];

    return rawItems.map((item, idx) => ({
      id: `sample-${idx + 1}`,
      ...item,
      createdAt: now - idx * 1000,
    }));
  }

  /* ------------------------------------------------------------------------
     Persistence (resilient to blocked storage / quota errors)
     ------------------------------------------------------------------------ */
  let storageAvailable = true;

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        const settings = sanitizeSettings(null);
        return {
          transactions: createSampleTransactions(settings.currency),
          settings,
          isSampleData: true,
          sampleBannerDismissed: false,
          currencySelected: false,
          storageAvailable: true,
        };
      }
      const parsed = JSON.parse(raw);
      const settings = sanitizeSettings(parsed.settings);
      const list = Array.isArray(parsed.transactions)
        ? parsed.transactions.map(sanitizeTransaction).filter(Boolean).slice(0, MAX_IMPORT_RECORDS)
        : [];
      // Upgrade any pre-v2 saved USD state (sample or custom) to Indian Rupee (INR)
      // so stale localStorage entries never keep showing the dollar symbol.
      const isLegacyUsd = Number(parsed.version || 1) < 2 && settings.currency === "USD";
      const isUnselectedUsd = !parsed.currencySelected && settings.currency === "USD";
      if (isLegacyUsd || isUnselectedUsd) {
        const inrSettings = parsed.isSampleData
          ? sanitizeSettings({ currency: "INR" })
          : sanitizeSettings({ ...settings, currency: "INR" });
        const migrated = {
          transactions: parsed.isSampleData ? createSampleTransactions("INR") : list,
          settings: inrSettings,
          isSampleData: Boolean(parsed.isSampleData),
          sampleBannerDismissed: Boolean(parsed.sampleBannerDismissed),
          currencySelected: false,
          storageAvailable: true,
        };
        saveState(migrated);
        return migrated;
      }
      return {
        transactions: list,
        settings,
        isSampleData: Boolean(parsed.isSampleData),
        sampleBannerDismissed: Boolean(parsed.sampleBannerDismissed),
        currencySelected: Boolean(parsed.currencySelected),
        storageAvailable: true,
      };
    } catch {
      storageAvailable = false;
      const settings = sanitizeSettings(null);
      return {
        transactions: createSampleTransactions(settings.currency),
        settings,
        isSampleData: true,
        sampleBannerDismissed: false,
        currencySelected: false,
        storageAvailable: false,
      };
    }
  }

  function saveState(state) {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          version: 2,
          transactions: state.transactions,
          settings: state.settings,
          isSampleData: state.isSampleData,
          sampleBannerDismissed: state.sampleBannerDismissed,
          currencySelected: Boolean(state.currencySelected),
        })
      );
      storageAvailable = true;
      return true;
    } catch {
      storageAvailable = false;
      return false;
    }
  }

  /* ------------------------------------------------------------------------
     CSV & JSON Export / Import (with CSV formula-injection neutralization)
     ------------------------------------------------------------------------ */
  function escapeCsvCell(value) {
    let str = String(value ?? "");
    // Prevent spreadsheet formula injection (=, +, -, @, tab, CR)
    if (/^[=+\-@\t\r]/.test(str)) {
      str = `'${str}`;
    }
    if (/[",\n\r]/.test(str)) {
      return `"${str.replaceAll('"', '""')}"`;
    }
    return str;
  }

  function buildCsv(transactions) {
    const headers = ["Date", "Type", "Description", "Category", "Payment Method", "Amount", "Notes"];
    const lines = [headers.join(",")];
    for (const tx of transactions) {
      const cat = getCategory(tx.category).label;
      const payment = getPaymentLabel(tx.payment);
      const signed = tx.type === "expense" ? -tx.amount : tx.amount;
      lines.push(
        [
          escapeCsvCell(tx.date),
          escapeCsvCell(tx.type),
          escapeCsvCell(tx.title),
          escapeCsvCell(cat),
          escapeCsvCell(payment),
          escapeCsvCell(signed.toFixed(2)),
          escapeCsvCell(tx.notes),
        ].join(",")
      );
    }
    return "\uFEFF" + lines.join("\r\n");
  }

  function downloadFile(content, filename, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function parseJsonBackup(text) {
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== "object") {
      throw new Error("Backup file must contain a JSON object.");
    }
    const rawList = Array.isArray(parsed) ? parsed : parsed.transactions;
    if (!Array.isArray(rawList)) {
      throw new Error("Missing transactions array in backup file.");
    }
    const transactions = rawList.slice(0, MAX_IMPORT_RECORDS).map(sanitizeTransaction).filter(Boolean);
    if (rawList.length > 0 && transactions.length === 0) {
      throw new Error("No valid transactions found in backup file.");
    }
    const settings = parsed.settings ? sanitizeSettings(parsed.settings) : null;
    const currencySelected =
      typeof parsed.currencySelected === "boolean"
        ? parsed.currencySelected
        : Boolean(parsed.settings && CURRENCIES[parsed.settings.currency]);
    return {
      transactions,
      settings,
      currencySelected,
      skipped: Math.min(rawList.length, MAX_IMPORT_RECORDS) - transactions.length,
    };
  }

  FL.STORAGE_KEY = STORAGE_KEY;
  FL.SCHEME_KEY = SCHEME_KEY;
  FL.CURRENCIES = CURRENCIES;
  FL.CATEGORIES = CATEGORIES;
  FL.PAYMENT_METHODS = PAYMENT_METHODS;
  FL.DEFAULT_TITLE_SUGGESTIONS = DEFAULT_TITLE_SUGGESTIONS;
  FL.getCategory = getCategory;
  FL.getPaymentLabel = getPaymentLabel;
  FL.todayISO = todayISO;
  FL.todayYearMonth = todayYearMonth;
  FL.parsePlainDate = parsePlainDate;
  FL.dateKeyInt = dateKeyInt;
  FL.yearMonthOf = yearMonthOf;
  FL.addMonthsYM = addMonthsYM;
  FL.formatDisplayDate = formatDisplayDate;
  FL.formatMonthLabel = formatMonthLabel;
  FL.formatMonthYearShort = formatMonthYearShort;
  FL.getCurrencyMeta = getCurrencyMeta;
  FL.formatCurrency = formatCurrency;
  FL.createId = createId;
  FL.sanitizeTransaction = sanitizeTransaction;
  FL.sanitizeSettings = sanitizeSettings;
  FL.createSampleTransactions = createSampleTransactions;
  FL.loadState = loadState;
  FL.saveState = saveState;
  FL.buildCsv = buildCsv;
  FL.downloadFile = downloadFile;
  FL.parseJsonBackup = parseJsonBackup;
  FL.isStorageAvailable = () => storageAvailable;
})(window.FlowLedger);
