/* ==========================================================================
   FlowLedger — Main Application Controller
   ========================================================================== */

(function (FL) {
  "use strict";

  const PAGE_SIZE = 50;
  const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
  const colorSchemeMQ = window.matchMedia("(prefers-color-scheme: dark)");

  /* ------------------------------------------------------------------------
     App State
     ------------------------------------------------------------------------ */
  const loaded = FL.loadState();
  const state = {
    transactions: loaded.transactions,
    settings: loaded.settings,
    isSampleData: loaded.isSampleData,
    sampleBannerDismissed: loaded.sampleBannerDismissed,
    currencySelected: Boolean(loaded.currencySelected),
    periodMode: "month", // "month" | "all"
    selectedYM: FL.todayYearMonth(),
    filters: {
      search: "",
      type: "all",
      category: "all",
      payment: "all",
    },
    sort: {
      col: "date",
      dir: "descending", // "ascending" | "descending"
    },
    showAllRows: false,
    chartAppliedTypeFilter: false,
    previousTypeFilter: "all",
  };

  /* ------------------------------------------------------------------------
     DOM References
     ------------------------------------------------------------------------ */
  const $ = (sel, root = document) => root.querySelector(sel);
  const dom = {
    announcer: $("#aria-announcer"),
    toastLive: $("#toast-live-region"),
    toastRegion: $("#toast-region"),
    sampleBanner: $("#sample-banner"),
    clearSampleBtn: $("#clear-sample-btn"),
    dismissSampleBtn: $("#dismiss-sample-btn"),

    periodPrev: $("#period-prev"),
    periodNext: $("#period-next"),
    periodMode: $("#period-mode"),
    themeToggleBtn: $("#theme-toggle-btn"),
    mobileAddBtn: $("#mobile-add-btn"),
    exportCsvBtn: $("#export-csv-btn"),
    openSettingsBtn: $("#open-settings-btn"),

    kpiBalance: $("#kpi-balance"),
    kpiBalanceMeta: $("#kpi-balance-meta"),
    balanceStatus: $("#balance-status"),
    kpiIncome: $("#kpi-income"),
    kpiIncomeMeta: $("#kpi-income-meta"),
    kpiExpense: $("#kpi-expense"),
    kpiExpenseMeta: $("#kpi-expense-meta"),
    kpiBudgetRemaining: $("#kpi-budget-remaining"),
    kpiBudgetMeta: $("#kpi-budget-meta"),
    budgetProgress: $("#budget-progress"),
    budgetStatus: $("#budget-status"),
    editBudgetTrigger: $("#edit-budget-trigger"),

    addSection: $("#add-transaction-section"),
    txForm: $("#transaction-form"),
    txCurrencyPrefix: $("#tx-currency-prefix"),
    txAmount: $("#tx-amount"),
    txTitle: $("#tx-title"),
    txSuggestions: $("#tx-title-suggestions"),
    txCategory: $("#tx-category"),
    txDate: $("#tx-date"),
    txPayment: $("#tx-payment"),
    txNotes: $("#tx-notes"),
    txSubmitBtn: $("#tx-submit-btn"),

    donutSubtitle: $("#donut-subtitle"),
    clearChartFilterBtn: $("#clear-chart-filter-btn"),
    donutContainer: $("#donut-container"),
    donutChart: $("#donut-chart"),
    donutLegend: $("#donut-legend"),
    barReadout: $("#bar-readout"),
    barChart: $("#bar-chart"),

    ledgerSummary: $("#ledger-summary"),
    ledgerFilteredTotal: $("#ledger-filtered-total"),
    filterSearch: $("#filter-search"),
    filterType: $("#filter-type"),
    filterCategory: $("#filter-category"),
    filterPayment: $("#filter-payment"),
    activeFilters: $("#active-filters"),
    sortStatus: $("#sort-status"),
    tableWrapper: $("#table-wrapper"),
    table: $("#transactions-table"),
    tbody: $("#tx-tbody"),
    emptyState: $("#empty-state"),
    emptyTitle: $("#empty-state-title"),
    emptyDesc: $("#empty-state-desc"),
    emptyActions: $("#empty-state-actions"),
    ledgerFooter: $("#ledger-footer"),
    showMoreBtn: $("#show-more-btn"),

    editDialog: $("#edit-dialog"),
    editForm: $("#edit-form"),
    editId: $("#edit-id"),
    editCurrencyPrefix: $("#edit-currency-prefix"),
    editAmount: $("#edit-amount"),
    editTitle: $("#edit-title"),
    editCategory: $("#edit-category"),
    editDate: $("#edit-date"),
    editPayment: $("#edit-payment"),
    editNotes: $("#edit-notes"),
    editCloseBtn: $("#edit-close-btn"),
    editCancelBtn: $("#edit-cancel-btn"),
    editDiscardBtn: $("#edit-discard-btn"),
    editDirtyMsg: $("#edit-dirty-msg"),

    settingsDialog: $("#settings-dialog"),
    themeSystemHint: $("#theme-system-hint"),
    settingsForm: $("#settings-form"),
    settingCurrency: $("#setting-currency"),
    settingBudget: $("#setting-budget"),
    settingsExportCsv: $("#settings-export-csv"),
    settingsExportJson: $("#settings-export-json"),
    settingsLoadSample: $("#settings-load-sample"),
    settingsClearAll: $("#settings-clear-all"),
    importJsonInput: $("#import-json-input"),
    importStatus: $("#import-status"),

    confirmDialog: $("#confirm-dialog"),
    confirmTitle: $("#confirm-dialog-title"),
    confirmMessage: $("#confirm-dialog-message"),
    confirmSecondaryBtn: $("#confirm-secondary-btn"),
    confirmActionBtn: $("#confirm-action-btn"),
  };

  /* ------------------------------------------------------------------------
     Accessible Validation Sync (:user-invalid + ARIA live region)
     ------------------------------------------------------------------------ */
  const linkError = (el, shown) => {
    const errorId = el.dataset?.error;
    if (!errorId) return;
    const ids = (el.getAttribute("aria-describedby") || "")
      .split(/\s+/)
      .filter((id) => id && id !== errorId);
    if (shown) ids.push(errorId);
    if (ids.length) el.setAttribute("aria-describedby", ids.join(" "));
    else el.removeAttribute("aria-describedby");
  };

  let announceTimer;
  let announcedField;

  const spokenText = (node) => {
    const copy = node.cloneNode(true);
    copy.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove());
    copy.querySelectorAll('[role="img"][aria-label]').forEach((n) =>
      n.replaceWith(`${n.getAttribute("aria-label")}: `)
    );
    return copy.textContent.replace(/\s+/g, " ").trim();
  };

  const announceFieldError = (el) => {
    const errorId = el.dataset?.error;
    if (!errorId) return;
    const error = document.getElementById(errorId);
    if (!error) return;
    const label = el.labels?.[0] ? `${spokenText(el.labels[0])}: ` : "";
    clearTimeout(announceTimer);
    dom.announcer.textContent = "";
    announcedField = el;
    announceTimer = setTimeout(() => {
      dom.announcer.textContent = label + spokenText(error);
    }, 500);
  };

  const flaggedInvalid = new WeakSet();
  const announcedInvalid = new WeakSet();

  const supportsUserInvalid = typeof CSS !== "undefined" && CSS.supports("selector(:user-invalid)");

  const syncAriaValidity = (el, announce = false) => {
    if (!el.matches?.("input, select, textarea")) return;
    if (el.classList.contains("user-invalid-fallback") && el.validity?.valid) {
      el.classList.remove("user-invalid-fallback");
    }
    const invalid =
      el.classList.contains("user-invalid-fallback") ||
      (supportsUserInvalid && el.matches(":user-invalid"));
    if (invalid) {
      if (announce && !announcedInvalid.has(el)) {
        announceFieldError(el);
        announcedInvalid.add(el);
      }
      el.setAttribute("aria-invalid", "true");
      linkError(el, true);
      flaggedInvalid.add(el);
    } else if (flaggedInvalid.has(el) || el.getAttribute("aria-invalid") !== "true") {
      el.setAttribute("aria-invalid", "false");
      linkError(el, false);
      flaggedInvalid.delete(el);
      announcedInvalid.delete(el);
      if (announcedField === el) {
        clearTimeout(announceTimer);
        dom.announcer.textContent = "";
      }
    }
  };

  function initValidationAccessibility() {
    document.querySelectorAll("input, select, textarea").forEach((el) => syncAriaValidity(el));

    if (!supportsUserInvalid) {
      const dirtyState = new WeakMap();
      const applyFallback = (input) => {
        const isValid = input.validity.valid;
        input.classList.toggle("user-invalid-fallback", !isValid);
        input.classList.toggle("user-valid-fallback", isValid);
        syncAriaValidity(input, !isValid);
      };

      document.addEventListener("blur", (e) => {
        const el = e.target;
        if (!el.checkValidity) return;
        const st = dirtyState.get(el) || { interacted: false, blurred: false };
        st.blurred = true;
        dirtyState.set(el, st);
        if (st.interacted) applyFallback(el);
      }, true);

      document.addEventListener("input", (e) => {
        const el = e.target;
        if (!el.checkValidity) return;
        const st = dirtyState.get(el) || { interacted: false, blurred: false };
        st.interacted = true;
        dirtyState.set(el, st);
        if (st.blurred) applyFallback(el);
      });

      document.addEventListener("change", (e) => {
        const el = e.target;
        if (!el.checkValidity) return;
        const st = dirtyState.get(el) || { interacted: false, blurred: false };
        st.interacted = true;
        dirtyState.set(el, st);
        if (st.blurred) applyFallback(el);
      });

      document.addEventListener("invalid", (e) => {
        const el = e.target;
        if (!el.checkValidity) return;
        announcedInvalid.add(el);
        dirtyState.set(el, { interacted: true, blurred: true });
        applyFallback(el);
      }, true);

      document.addEventListener("reset", (e) => {
        for (const el of e.target.elements || []) {
          dirtyState.delete(el);
          el.classList.remove("user-invalid-fallback", "user-valid-fallback");
          syncAriaValidity(el);
        }
      }, true);
    } else {
      document.addEventListener("blur", (e) => syncAriaValidity(e.target, true), true);
      document.addEventListener("input", (e) => {
        if (e.target.hasAttribute?.("aria-invalid")) syncAriaValidity(e.target);
      });
      document.addEventListener("change", (e) => syncAriaValidity(e.target, true), true);
      document.addEventListener("invalid", (e) => {
        const el = e.target;
        if (!el.checkValidity) return;
        announcedInvalid.add(el);
        // Ensure novalidate submit attempts visually mark untouched required fields
        // consistently even if the browser only triggers :user-invalid on native submit.
        el.classList.add("user-invalid-fallback");
        syncAriaValidity(el);
      }, true);
      document.addEventListener("reset", (e) => {
        setTimeout(() => [...(e.target.elements || [])].forEach((el) => {
          el.classList.remove("user-invalid-fallback");
          syncAriaValidity(el);
        }));
      }, true);
    }
  }

  /* ------------------------------------------------------------------------
     Dialog Fallbacks (closedby="any" + Invoker commands)
     ------------------------------------------------------------------------ */
  function initDialogLightDismissFallback() {
    if ("closedBy" in HTMLDialogElement.prototype) return;
    const isOutside = (e, dialog) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    for (const dialog of document.querySelectorAll('dialog[closedby="any"]')) {
      let pressedOutside = false;
      dialog.addEventListener("pointerdown", (e) => {
        pressedOutside = isOutside(e, dialog);
      });
      dialog.addEventListener("pointerup", (e) => {
        if (pressedOutside && isOutside(e, dialog)) {
          if (typeof dialog.requestClose === "function") {
            dialog.requestClose();
          } else {
            const ev = new Event("cancel", { cancelable: true });
            if (dialog.dispatchEvent(ev)) dialog.close();
          }
        }
      });
    }
  }

  /* ------------------------------------------------------------------------
     Toast Notifications (popover="manual" + ariaNotify / live region fallback)
     Never surface while a modal dialog is open; queue until dismissed.
     ------------------------------------------------------------------------ */
  const toastQueue = [];
  const activeToasts = new Set();
  const supportsPopover = Object.hasOwn(HTMLElement.prototype, "popover");

  function announceToast(message, hasActions) {
    const full = hasActions ? `${message} Actions available.` : message;
    if (typeof document.ariaNotify === "function") {
      document.ariaNotify(full);
      return;
    }
    dom.toastLive.textContent = "";
    setTimeout(() => {
      dom.toastLive.textContent = full;
    }, 30);
  }

  function showToast(message, options = {}) {
    const { variant = "info", actionLabel = null, onAction = null, duration = 5000 } = options;
    if (document.querySelector("dialog[open]")) {
      toastQueue.push({ message, options });
      return;
    }

    const toast = document.createElement("div");
    toast.className = `toast${variant === "error" ? " is-error" : variant === "warning" ? " is-warning" : ""}`;
    toast.id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    if (supportsPopover) {
      toast.setAttribute("popover", "manual");
    }

    const msgEl = document.createElement("span");
    msgEl.className = "toast-message";
    msgEl.textContent = message;

    const actions = document.createElement("div");
    actions.className = "toast-actions";

    let timerId = null;
    let dismissed = false;
    const priorFocus = document.activeElement;

    const dismiss = (manual = false) => {
      if (dismissed) return;
      dismissed = true;
      clearTimeout(timerId);
      const hadFocus = toast.contains(document.activeElement);
      activeToasts.delete(toast);
      if (supportsPopover) {
        try {
          toast.hidePopover();
        } catch {
          // Ignore already hidden
        }
      }
      toast.classList.remove("is-open");
      setTimeout(() => toast.remove(), 220);

      if (manual && hadFocus) {
        const nextToast = dom.toastRegion.querySelector(".toast button");
        if (nextToast) nextToast.focus();
        else if (priorFocus && priorFocus.isConnected && typeof priorFocus.focus === "function") {
          priorFocus.focus();
        }
      }
    };

    const startTimer = () => {
      if (duration <= 0) return;
      clearTimeout(timerId);
      timerId = setTimeout(() => {
        if (!toast.matches(":hover") && !toast.contains(document.activeElement)) {
          dismiss(false);
        }
      }, duration);
    };

    if (actionLabel && typeof onAction === "function") {
      const actionBtn = document.createElement("button");
      actionBtn.type = "button";
      actionBtn.className = "btn btn-ghost btn-sm";
      actionBtn.textContent = actionLabel;
      actionBtn.addEventListener("click", () => {
        onAction();
        dismiss(true);
      });
      actions.append(actionBtn);
    }

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "icon-btn";
    closeBtn.setAttribute("aria-label", "Close notification");
    if (supportsPopover) {
      closeBtn.setAttribute("popovertarget", toast.id);
      closeBtn.setAttribute("popovertargetaction", "hide");
    }
    closeBtn.textContent = "×";
    closeBtn.addEventListener("click", () => dismiss(true));
    actions.append(closeBtn);

    toast.append(msgEl, actions);

    // Pause auto-dismiss while pointer or keyboard focus is inside the toast
    toast.addEventListener("pointerenter", () => clearTimeout(timerId));
    toast.addEventListener("pointerleave", startTimer);
    toast.addEventListener("focusin", () => clearTimeout(timerId));
    toast.addEventListener("focusout", () => setTimeout(startTimer, 50));

    // Keep max 3 stacked toasts
    if (activeToasts.size >= 3) {
      const oldest = activeToasts.values().next().value;
      if (oldest) oldest.remove();
      activeToasts.delete(oldest);
    }

    dom.toastRegion.append(toast);
    activeToasts.add(toast);
    if (supportsPopover) {
      try {
        toast.showPopover();
      } catch {
        toast.classList.add("is-open");
      }
    } else {
      requestAnimationFrame(() => toast.classList.add("is-open"));
    }

    announceToast(message, Boolean(actionLabel));
    startTimer();
  }

  function flushQueuedToasts() {
    if (document.querySelector("dialog[open]")) return;
    while (toastQueue.length > 0) {
      const next = toastQueue.shift();
      showToast(next.message, next.options);
    }
  }

  /* ------------------------------------------------------------------------
     Theme Handling (3-state: System / Light / Dark via <meta name="color-scheme">)
     ------------------------------------------------------------------------ */
  function readStoredScheme() {
    try {
      const val = localStorage.getItem(FL.SCHEME_KEY);
      if (val === "light" || val === "dark") return val;
    } catch {
      // Storage blocked
    }
    return "system";
  }

  function applyColorScheme(choice, persist = true) {
    const meta = document.querySelector('meta[name="color-scheme"]');
    if (choice === "light" || choice === "dark") {
      meta.content = choice;
      if (persist) {
        try {
          localStorage.setItem(FL.SCHEME_KEY, choice);
        } catch {
          // Ignore
        }
      }
    } else {
      meta.content = "light dark";
      if (persist) {
        try {
          localStorage.removeItem(FL.SCHEME_KEY);
        } catch {
          // Ignore
        }
      }
    }
    syncThemeUI();
  }

  function getRenderedScheme() {
    const metaContent = document.querySelector('meta[name="color-scheme"]')?.content;
    if (metaContent === "light" || metaContent === "dark") return metaContent;
    return colorSchemeMQ.matches ? "dark" : "light";
  }

  function syncThemeUI() {
    const stored = readStoredScheme();
    const radio = document.querySelector(`input[name="theme"][value="${stored}"]`);
    if (radio) radio.checked = true;
    const osState = colorSchemeMQ.matches ? "dark" : "light";
    dom.themeSystemHint.textContent = `Currently ${osState}`;
  }

  dom.themeToggleBtn.addEventListener("click", () => {
    const target = getRenderedScheme() === "dark" ? "light" : "dark";
    const osScheme = colorSchemeMQ.matches ? "dark" : "light";
    // Return to system default when toggling back to match the OS preference.
    applyColorScheme(target === osScheme ? "system" : target, true);
  });

  /* ------------------------------------------------------------------------
     Reusable Confirmation Dialog
     ------------------------------------------------------------------------ */
  let pendingConfirmResolve = null;

  function confirmModal({
    title,
    message,
    confirmText = "Confirm",
    confirmDanger = true,
    secondaryText = null,
  }) {
    dom.confirmTitle.textContent = title;
    dom.confirmMessage.textContent = message;
    dom.confirmActionBtn.textContent = confirmText;
    dom.confirmActionBtn.className = `btn ${confirmDanger ? "btn-danger" : "btn-primary"}`;

    if (secondaryText) {
      dom.confirmSecondaryBtn.textContent = secondaryText;
      dom.confirmSecondaryBtn.hidden = false;
    } else {
      dom.confirmSecondaryBtn.hidden = true;
    }

    return new Promise((resolve) => {
      pendingConfirmResolve = resolve;
      dom.confirmDialog.showModal();
    });
  }

  dom.confirmDialog.addEventListener("close", () => {
    const result = dom.confirmDialog.returnValue || "cancel";
    dom.confirmDialog.returnValue = "";
    const resolve = pendingConfirmResolve;
    pendingConfirmResolve = null;
    if (resolve) resolve(result);
    flushQueuedToasts();
  });

  /* ------------------------------------------------------------------------
     Form Select Populators
     ------------------------------------------------------------------------ */
  function populateCategorySelect(selectEl, type, selectedValue = null) {
    const cats = FL.CATEGORIES[type] || FL.CATEGORIES.expense;
    const current = selectedValue ?? selectEl.value;
    selectEl.replaceChildren();
    for (const cat of cats) {
      const opt = document.createElement("option");
      opt.value = cat.id;
      opt.textContent = cat.label;
      selectEl.append(opt);
    }
    if (cats.some((c) => c.id === current)) {
      selectEl.value = current;
    }
  }

  function populatePaymentSelect(selectEl, includeAll = false) {
    const prev = selectEl.value;
    selectEl.replaceChildren();
    if (includeAll) {
      const allOpt = document.createElement("option");
      allOpt.value = "all";
      allOpt.textContent = "All methods";
      selectEl.append(allOpt);
    }
    for (const method of FL.PAYMENT_METHODS) {
      const opt = document.createElement("option");
      opt.value = method.id;
      opt.textContent = method.label;
      selectEl.append(opt);
    }
    if ([...selectEl.options].some((o) => o.value === prev)) {
      selectEl.value = prev;
    }
  }

  function populateFilterCategories() {
    const prev = state.filters.category;
    dom.filterCategory.replaceChildren();
    const allOpt = document.createElement("option");
    allOpt.value = "all";
    allOpt.textContent = "All categories";
    dom.filterCategory.append(allOpt);

    const groups = [
      { key: "expense", label: "Expenses" },
      { key: "income", label: "Income" },
    ];
    for (const g of groups) {
      if (state.filters.type !== "all" && state.filters.type !== g.key) continue;
      const optgroup = document.createElement("optgroup");
      optgroup.label = g.label;
      for (const cat of FL.CATEGORIES[g.key]) {
        const opt = document.createElement("option");
        opt.value = cat.id;
        opt.textContent = cat.label;
        optgroup.append(opt);
      }
      dom.filterCategory.append(optgroup);
    }

    if ([...dom.filterCategory.options].some((o) => o.value === prev)) {
      dom.filterCategory.value = prev;
    } else {
      state.filters.category = "all";
      dom.filterCategory.value = "all";
    }
  }

  function populateTitleSuggestions(type) {
    dom.txSuggestions.replaceChildren();
    const fromHistory = state.transactions
      .filter((t) => t.type === type)
      .map((t) => t.title);
    const merged = [...new Set([...fromHistory, ...(FL.DEFAULT_TITLE_SUGGESTIONS[type] || [])])].slice(0, 15);
    for (const title of merged) {
      const opt = document.createElement("option");
      opt.value = title;
      dom.txSuggestions.append(opt);
    }
  }

  function populatePeriodDropdown() {
    const currentMonthOption = dom.periodMode.querySelector('option[value="month"]');
    if (currentMonthOption) {
      currentMonthOption.textContent = FL.formatMonthLabel(state.selectedYM, "long");
    }
    dom.periodMode.value = state.periodMode;
    const isAll = state.periodMode === "all";
    dom.periodPrev.disabled = isAll;
    dom.periodNext.disabled = isAll;
  }

  /* ------------------------------------------------------------------------
     Derived Queries & Sorting
     ------------------------------------------------------------------------ */
  function getPeriodTransactions() {
    if (state.periodMode === "all") return state.transactions;
    return state.transactions.filter((tx) => FL.yearMonthOf(tx.date) === state.selectedYM);
  }

  function getFilteredTransactions() {
    const periodList = getPeriodTransactions();
    const query = state.filters.search.trim().toLowerCase();

    return periodList.filter((tx) => {
      if (state.filters.type !== "all" && tx.type !== state.filters.type) return false;
      if (state.filters.category !== "all" && tx.category !== state.filters.category) return false;
      if (state.filters.payment !== "all" && tx.payment !== state.filters.payment) return false;
      if (query) {
        const catLabel = FL.getCategory(tx.category).label.toLowerCase();
        const payLabel = FL.getPaymentLabel(tx.payment).toLowerCase();
        const hay = `${tx.title} ${catLabel} ${payLabel} ${tx.notes}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });
  }

  function compareTransactions(a, b, col, dir) {
    const factor = dir === "ascending" ? 1 : -1;
    let diff = 0;
    if (col === "date") {
      diff = FL.dateKeyInt(a.date) - FL.dateKeyInt(b.date);
      if (diff === 0) diff = a.createdAt - b.createdAt;
    } else if (col === "amount") {
      const valA = a.type === "expense" ? -a.amount : a.amount;
      const valB = b.type === "expense" ? -b.amount : b.amount;
      diff = valA - valB;
    } else if (col === "category") {
      diff = collator.compare(FL.getCategory(a.category).label, FL.getCategory(b.category).label);
    } else {
      diff = collator.compare(a.title, b.title);
    }
    return factor * diff;
  }

  function persist() {
    const ok = FL.saveState(state);
    if (!ok) {
      showToast("Storage is unavailable; changes will only last for this session.", { variant: "warning", duration: 6000 });
    }
  }

  /* ------------------------------------------------------------------------
     Rendering: KPIs, Charts, Active Filters, Table (Reconciled in place)
     ------------------------------------------------------------------------ */
  function renderHeaderAndBanner() {
    populatePeriodDropdown();
    const symbol = FL.getCurrencyMeta(state.settings.currency).symbol;
    dom.txCurrencyPrefix.textContent = symbol;
    dom.editCurrencyPrefix.textContent = symbol;

    const showBanner = state.isSampleData && !state.sampleBannerDismissed && state.transactions.length > 0;
    dom.sampleBanner.hidden = !showBanner;
  }

  function renderKPIs(periodTxs) {
    const { currency, monthlyBudget } = state.settings;
    let income = 0;
    let incomeCount = 0;
    let expense = 0;
    let expenseCount = 0;

    for (const tx of periodTxs) {
      if (tx.type === "income") {
        income += tx.amount;
        incomeCount += 1;
      } else {
        expense += tx.amount;
        expenseCount += 1;
      }
    }

    const net = income - expense;
    const netSign = net > 0 ? "+" : net < 0 ? "−" : "";
    dom.kpiBalance.textContent = `${netSign}${FL.formatCurrency(Math.abs(net), currency)}`;
    dom.kpiBalance.className = `kpi-value tabular${net > 0 ? " text-income" : net < 0 ? " text-expense" : ""}`;

    if (net > 0) {
      dom.balanceStatus.textContent = "Surplus";
      dom.balanceStatus.className = "status-pill is-positive";
    } else if (net < 0) {
      dom.balanceStatus.textContent = "Deficit";
      dom.balanceStatus.className = "status-pill is-negative";
    } else {
      dom.balanceStatus.textContent = "Even";
      dom.balanceStatus.className = "status-pill";
    }

    if (income > 0) {
      const savingsRate = Math.round(((income - expense) / income) * 100);
      dom.kpiBalanceMeta.textContent = savingsRate >= 0
        ? `Savings rate: ${savingsRate}% of income`
        : `Spent ${Math.abs(savingsRate)}% above income`;
    } else {
      dom.kpiBalanceMeta.textContent = state.periodMode === "all" ? "All-time net cash flow" : FL.formatMonthLabel(state.selectedYM, "long");
    }

    dom.kpiIncome.textContent = `+${FL.formatCurrency(income, currency)}`;
    dom.kpiIncomeMeta.textContent = `${incomeCount} ${incomeCount === 1 ? "entry" : "entries"}`;

    dom.kpiExpense.textContent = `−${FL.formatCurrency(expense, currency)}`;
    if (expenseCount > 0) {
      dom.kpiExpenseMeta.textContent = `${expenseCount} ${expenseCount === 1 ? "entry" : "entries"} · Avg ${FL.formatCurrency(expense / expenseCount, currency)}`;
    } else {
      dom.kpiExpenseMeta.textContent = "0 entries";
    }

    // Monthly budget card always compares against the selected month (or current month when viewing All Time)
    const budgetYM = state.periodMode === "month" ? state.selectedYM : FL.todayYearMonth();
    const budgetSpent = state.transactions
      .filter((t) => t.type === "expense" && FL.yearMonthOf(t.date) === budgetYM)
      .reduce((s, t) => s + t.amount, 0);

    if (monthlyBudget > 0) {
      const pctRaw = (budgetSpent / monthlyBudget) * 100;
      const remaining = monthlyBudget - budgetSpent;
      dom.kpiBudgetRemaining.textContent =
        remaining >= 0
          ? `${FL.formatCurrency(remaining, currency)} left`
          : `${FL.formatCurrency(Math.abs(remaining), currency)} over`;
      dom.kpiBudgetRemaining.className = `kpi-value tabular${remaining < 0 ? " text-expense" : ""}`;
      dom.budgetProgress.value = Math.min(100, Math.max(0, pctRaw));
      dom.budgetProgress.textContent = `${Math.round(pctRaw)}%`;
      dom.budgetProgress.hidden = false;
      dom.budgetProgress.classList.toggle("is-warning", pctRaw >= 80 && pctRaw <= 100);
      dom.budgetProgress.classList.toggle("is-over", pctRaw > 100);
      dom.kpiBudgetMeta.textContent = `${FL.formatCurrency(budgetSpent, currency)} of ${FL.formatCurrency(monthlyBudget, currency)} (${Math.round(pctRaw)}%)`;
      dom.budgetStatus.hidden = false;

      if (pctRaw > 100) {
        dom.budgetStatus.textContent = "Over budget";
        dom.budgetStatus.className = "status-pill is-negative";
      } else if (pctRaw >= 80) {
        dom.budgetStatus.textContent = "Near limit";
        dom.budgetStatus.className = "status-pill is-warning";
      } else {
        dom.budgetStatus.textContent = "On track";
        dom.budgetStatus.className = "status-pill is-positive";
      }
    } else {
      dom.kpiBudgetRemaining.textContent = "Not set";
      dom.kpiBudgetRemaining.className = "kpi-value tabular";
      dom.budgetProgress.value = 0;
      dom.budgetProgress.hidden = true;
      dom.kpiBudgetMeta.textContent = `${FL.formatCurrency(budgetSpent, currency)} spent in ${FL.formatMonthLabel(budgetYM, "short")}`;
      dom.budgetStatus.hidden = true;
    }
  }

  function renderCharts(periodTxs) {
    const periodLabel = state.periodMode === "all" ? "All-time expenses" : `${FL.formatMonthLabel(state.selectedYM, "long")} expenses`;
    dom.donutSubtitle.textContent = periodLabel;

    const activeCat = state.filters.category !== "all" ? state.filters.category : null;
    dom.clearChartFilterBtn.hidden = !activeCat;

    FL.renderDonutChart({
      containerEl: dom.donutContainer,
      legendEl: dom.donutLegend,
      chartWrapEl: dom.donutChart,
      transactions: periodTxs,
      currency: state.settings.currency,
      activeCategory: activeCat,
      onToggleCategory: (catId) => {
        if (state.filters.category === catId) {
          state.filters.category = "all";
          if (state.chartAppliedTypeFilter) {
            state.filters.type = state.previousTypeFilter;
            dom.filterType.value = state.filters.type;
            state.chartAppliedTypeFilter = false;
            populateFilterCategories();
          }
        } else {
          if (!state.chartAppliedTypeFilter) {
            state.previousTypeFilter = state.filters.type;
          }
          if (state.filters.type !== "expense") {
            state.chartAppliedTypeFilter = true;
            state.filters.type = "expense";
            dom.filterType.value = "expense";
            populateFilterCategories();
          }
          state.filters.category = catId;
        }
        dom.filterCategory.value = state.filters.category;
        state.showAllRows = false;
        renderAll();
      },
    });

    const latestTxYM = state.transactions.length
      ? state.transactions.reduce((max, tx) => (FL.yearMonthOf(tx.date) > max ? FL.yearMonthOf(tx.date) : max), FL.todayYearMonth())
      : FL.todayYearMonth();
    const endYM = state.periodMode === "month" ? state.selectedYM : latestTxYM;

    FL.renderCashFlowChart({
      chartEl: dom.barChart,
      readoutEl: dom.barReadout,
      transactions: state.transactions,
      endYearMonth: endYM,
      selectedYearMonth: state.selectedYM,
      periodMode: state.periodMode,
      currency: state.settings.currency,
      onSelectMonth: (ym) => {
        state.periodMode = "month";
        state.selectedYM = ym;
        state.showAllRows = false;
        renderAll();
      },
    });
  }

  function renderActiveFilterChips() {
    dom.activeFilters.replaceChildren();
    const chips = [];

    if (state.filters.search.trim()) {
      chips.push({
        label: `Search: "${state.filters.search.trim()}"`,
        clear: () => {
          state.filters.search = "";
          dom.filterSearch.value = "";
        },
      });
    }
    if (state.filters.type !== "all") {
      chips.push({
        label: `Type: ${state.filters.type === "income" ? "Income" : "Expenses"}`,
        clear: () => {
          state.filters.type = "all";
          dom.filterType.value = "all";
          populateFilterCategories();
        },
      });
    }
    if (state.filters.category !== "all") {
      chips.push({
        label: `Category: ${FL.getCategory(state.filters.category).label}`,
        clear: () => {
          state.filters.category = "all";
          dom.filterCategory.value = "all";
        },
      });
    }
    if (state.filters.payment !== "all") {
      chips.push({
        label: `Method: ${FL.getPaymentLabel(state.filters.payment)}`,
        clear: () => {
          state.filters.payment = "all";
          dom.filterPayment.value = "all";
        },
      });
    }

    if (chips.length === 0) {
      dom.activeFilters.hidden = true;
      return;
    }

    dom.activeFilters.hidden = false;
    for (const chip of chips) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "filter-chip";
      btn.textContent = `${chip.label} ×`;
      btn.setAttribute("aria-label", `Remove filter ${chip.label}`);
      btn.addEventListener("click", () => {
        chip.clear();
        state.showAllRows = false;
        renderAll();
      });
      dom.activeFilters.append(btn);
    }

    const clearAll = document.createElement("button");
    clearAll.type = "button";
    clearAll.className = "link-btn";
    clearAll.textContent = "Clear all";
    clearAll.addEventListener("click", resetFilters);
    dom.activeFilters.append(clearAll);
  }

  function createSvgIcon(paths) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("width", "16");
    svg.setAttribute("height", "16");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "2");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");
    for (const d of paths) {
      const p = document.createElementNS("http://www.w3.org/2000/svg", "path");
      p.setAttribute("d", d);
      svg.append(p);
    }
    return svg;
  }

  function buildOrUpdateRow(tx, existingRow = null) {
    const cat = FL.getCategory(tx.category);
    const signedVal = tx.type === "expense" ? -tx.amount : tx.amount;
    const formattedAmount = `${tx.type === "expense" ? "−" : "+"}${FL.formatCurrency(tx.amount, state.settings.currency)}`;
    const dateText = FL.formatDisplayDate(tx.date);
    const paymentLabel = FL.getPaymentLabel(tx.payment);

    let tr = existingRow;
    if (!tr) {
      tr = document.createElement("tr");
      tr.dataset.id = tx.id;

      const tdDate = document.createElement("td");
      tdDate.className = "cell-date";
      const timeEl = document.createElement("time");
      tdDate.append(timeEl);

      const thTitle = document.createElement("th");
      thTitle.scope = "row";
      const titleWrap = document.createElement("div");
      titleWrap.className = "tx-title-wrap";
      const titleText = document.createElement("span");
      titleText.className = "tx-title-text";
      const noteText = document.createElement("span");
      noteText.className = "tx-note-preview";
      titleWrap.append(titleText, noteText);
      thTitle.append(titleWrap);

      const tdCat = document.createElement("td");
      tdCat.className = "cell-category";
      const pill = document.createElement("span");
      pill.className = "category-pill";
      const dot = document.createElement("span");
      dot.className = "category-dot";
      dot.setAttribute("aria-hidden", "true");
      const catText = document.createElement("span");
      pill.append(dot, catText);
      tdCat.append(pill);

      const tdPay = document.createElement("td");
      tdPay.className = "cell-payment";

      const tdAmt = document.createElement("td");
      tdAmt.className = "cell-amount";

      const tdActions = document.createElement("td");
      tdActions.className = "cell-actions";
      const actWrap = document.createElement("div");
      actWrap.className = "row-actions";

      const editBtn = document.createElement("button");
      editBtn.type = "button";
      editBtn.className = "icon-btn btn-edit-row";
      editBtn.append(createSvgIcon(["M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7", "M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"]));
      editBtn.addEventListener("click", () => openEditDialog(tr.dataset.id));

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "icon-btn icon-btn-danger btn-delete-row";
      delBtn.append(createSvgIcon(["M3 6h18", "M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6", "M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"]));
      delBtn.addEventListener("click", () => deleteTransactionWithUndo(tr.dataset.id));

      actWrap.append(editBtn, delBtn);
      tdActions.append(actWrap);

      tr.append(tdDate, thTitle, tdCat, tdPay, tdAmt, tdActions);
    }

    // Update cell contents & raw sort data attributes
    const tdDate = tr.cells[0];
    tdDate.dataset.value = String(FL.dateKeyInt(tx.date));
    const timeEl = tdDate.firstElementChild;
    timeEl.setAttribute("datetime", tx.date);
    timeEl.textContent = dateText;

    const thTitle = tr.cells[1];
    thTitle.dataset.value = tx.title;
    const titleSpan = thTitle.querySelector(".tx-title-text");
    titleSpan.textContent = tx.title;
    titleSpan.title = tx.title;
    const noteSpan = thTitle.querySelector(".tx-note-preview");
    noteSpan.textContent = tx.notes;
    noteSpan.title = tx.notes;
    noteSpan.hidden = !tx.notes;

    const tdCat = tr.cells[2];
    tdCat.dataset.value = cat.label;
    tdCat.querySelector(".category-dot").style.backgroundColor = cat.color;
    tdCat.querySelector(".category-pill").lastElementChild.textContent = cat.label;

    const tdPay = tr.cells[3];
    tdPay.textContent = paymentLabel;

    const tdAmt = tr.cells[4];
    tdAmt.dataset.value = String(signedVal);
    tdAmt.textContent = formattedAmount;
    tdAmt.className = `cell-amount ${tx.type === "income" ? "text-income" : "text-expense"}`;

    tr.querySelector(".btn-edit-row").setAttribute("aria-label", `Edit ${tx.title}`);
    tr.querySelector(".btn-delete-row").setAttribute("aria-label", `Delete ${tx.title}`);

    return tr;
  }

  function reorderDOM(container, orderedRows) {
    const canMoveBefore = typeof container.moveBefore === "function";
    for (const row of orderedRows) {
      if (canMoveBefore && container.isConnected && row.isConnected && row.parentNode === container) {
        container.moveBefore(row, null);
      } else {
        container.append(row);
      }
    }
  }

  function renderLedger(filteredTxs) {
    const sorted = [...filteredTxs].sort((a, b) =>
      compareTransactions(a, b, state.sort.col, state.sort.dir)
    );
    const totalCount = sorted.length;
    const hasActiveFilter =
      state.filters.search.trim() !== "" ||
      state.filters.type !== "all" ||
      state.filters.category !== "all" ||
      state.filters.payment !== "all";

    dom.ledgerSummary.textContent =
      state.periodMode === "all"
        ? `${totalCount} ${totalCount === 1 ? "transaction" : "transactions"} (All time)`
        : `${totalCount} ${totalCount === 1 ? "transaction" : "transactions"} in ${FL.formatMonthLabel(state.selectedYM, "long")}`;

    if (totalCount > 0 && hasActiveFilter) {
      const netFiltered = sorted.reduce(
        (sum, tx) => sum + (tx.type === "income" ? tx.amount : -tx.amount),
        0
      );
      const sign = netFiltered > 0 ? "+" : netFiltered < 0 ? "−" : "";
      dom.ledgerFilteredTotal.textContent = `Filtered net: ${sign}${FL.formatCurrency(Math.abs(netFiltered), state.settings.currency)}`;
      dom.ledgerFilteredTotal.hidden = false;
    } else {
      dom.ledgerFilteredTotal.hidden = true;
    }

    // Update header aria-sort strictly on active column
    for (const th of dom.table.tHead.rows[0].cells) {
      if (th.dataset.col === state.sort.col) {
        th.setAttribute("aria-sort", state.sort.dir);
      } else {
        th.removeAttribute("aria-sort");
      }
    }

    renderActiveFilterChips();

    if (totalCount === 0) {
      dom.tbody.replaceChildren();
      dom.tableWrapper.hidden = true;
      dom.ledgerFooter.hidden = true;
      dom.emptyState.hidden = false;
      dom.emptyActions.replaceChildren();

      if (state.transactions.length === 0) {
        dom.emptyTitle.textContent = "No transactions yet";
        dom.emptyDesc.textContent = "Add your first income or expense using the form, or load sample data to explore the dashboard.";
        const addBtn = document.createElement("button");
        addBtn.type = "button";
        addBtn.className = "btn btn-primary btn-sm";
        addBtn.textContent = "Add first transaction";
        addBtn.addEventListener("click", focusAddForm);
        const sampleBtn = document.createElement("button");
        sampleBtn.type = "button";
        sampleBtn.className = "btn btn-secondary btn-sm";
        sampleBtn.textContent = "Load sample data";
        sampleBtn.addEventListener("click", loadSampleData);
        dom.emptyActions.append(addBtn, sampleBtn);
      } else if (hasActiveFilter) {
        dom.emptyTitle.textContent = "No matching transactions";
        dom.emptyDesc.textContent = "Try adjusting your search query or clearing your active filters.";
        const resetBtn = document.createElement("button");
        resetBtn.type = "button";
        resetBtn.className = "btn btn-secondary btn-sm";
        resetBtn.textContent = "Clear filters";
        resetBtn.addEventListener("click", resetFilters);
        dom.emptyActions.append(resetBtn);
      } else {
        dom.emptyTitle.textContent = `No transactions in ${FL.formatMonthLabel(state.selectedYM, "long")}`;
        dom.emptyDesc.textContent = "Switch to All Time to browse earlier entries, or record a transaction for this month.";
        const allBtn = document.createElement("button");
        allBtn.type = "button";
        allBtn.className = "btn btn-secondary btn-sm";
        allBtn.textContent = "View All Time";
        allBtn.addEventListener("click", () => {
          state.periodMode = "all";
          renderAll();
        });
        dom.emptyActions.append(allBtn);
      }
      return;
    }

    dom.emptyState.hidden = true;
    dom.tableWrapper.hidden = false;

    const visibleRowsData = state.showAllRows ? sorted : sorted.slice(0, PAGE_SIZE);
    const remainingCount = totalCount - visibleRowsData.length;

    if (remainingCount > 0) {
      dom.ledgerFooter.hidden = false;
      dom.showMoreBtn.textContent = `Show all ${totalCount} transactions (${remainingCount} more)`;
    } else if (state.showAllRows && totalCount > PAGE_SIZE) {
      dom.ledgerFooter.hidden = false;
      dom.showMoreBtn.textContent = `Show latest ${PAGE_SIZE} only`;
    } else {
      dom.ledgerFooter.hidden = true;
    }

    // Reconcile existing <tr> elements by data-id to preserve DOM identity & focus
    const existingMap = new Map();
    for (const row of [...dom.tbody.rows]) {
      existingMap.set(row.dataset.id, row);
    }

    const neededIds = new Set(visibleRowsData.map((tx) => tx.id));
    for (const [id, row] of existingMap) {
      if (!neededIds.has(id)) row.remove();
    }

    const orderedRows = visibleRowsData.map((tx) => buildOrUpdateRow(tx, existingMap.get(tx.id) || null));
    reorderDOM(dom.tbody, orderedRows);
  }

  function renderAll() {
    renderHeaderAndBanner();
    const periodTxs = getPeriodTransactions();
    renderKPIs(periodTxs);
    renderCharts(periodTxs);
    renderLedger(getFilteredTransactions());
    populateTitleSuggestions(getSelectedAddType());
  }

  /* ------------------------------------------------------------------------
     Table Sorting via Invoker Commands (+ click fallback)
     ------------------------------------------------------------------------ */
  function sortByHeaderButton(button) {
    const th = button.closest("th");
    const col = th?.dataset.col;
    if (!col) return;

    const direction = th.getAttribute("aria-sort") === "ascending" ? "descending" : "ascending";
    state.sort = { col, dir: direction };

    for (const header of dom.table.tHead.rows[0].cells) {
      header.removeAttribute("aria-sort");
    }
    th.setAttribute("aria-sort", direction);

    const rows = [...dom.tbody.rows];
    const index = th.cellIndex;
    const type = th.dataset.type;
    const factor = direction === "ascending" ? 1 : -1;

    const entries = rows.map((row) => ({
      row,
      raw: row.cells[index].dataset.value ?? row.cells[index].textContent.trim(),
    }));

    entries.sort((a, b) => {
      if (type === "number" || type === "date") {
        return factor * (Number(a.raw) - Number(b.raw));
      }
      return factor * collator.compare(a.raw, b.raw);
    });

    const orderedRows = entries.map((e) => e.row);
    const applyOrder = () => reorderDOM(dom.tbody, orderedRows);

    // Skip view transitions on large tables for crisp performance
    if (orderedRows.length <= 150) {
      if (typeof dom.table.startViewTransition === "function") {
        dom.table.startViewTransition(applyOrder);
      } else if (typeof document.startViewTransition === "function") {
        document.startViewTransition(applyOrder);
      } else {
        applyOrder();
      }
    } else {
      applyOrder();
    }

    dom.sortStatus.textContent = `Sorted by ${button.textContent.trim()}, ${direction}, ${orderedRows.length} rows`;
  }

  if ("commandForElement" in HTMLButtonElement.prototype) {
    dom.table.addEventListener("command", (e) => {
      if (e.command === "--sort") sortByHeaderButton(e.source);
    });
  } else {
    // Fallback strictly when invoker commands are unavailable
    for (const button of dom.table.tHead.querySelectorAll('button[command="--sort"]')) {
      button.addEventListener("click", () => sortByHeaderButton(button));
    }
    dom.openSettingsBtn.addEventListener("click", () => {
      syncSettingsDialogFields();
      dom.settingsDialog.showModal();
    });
  }

  /* ------------------------------------------------------------------------
     Quick Add Transaction Form
     ------------------------------------------------------------------------ */
  function getSelectedAddType() {
    return dom.txForm.querySelector('input[name="type"]:checked')?.value === "income"
      ? "income"
      : "expense";
  }

  function syncAddTypeUI() {
    const type = getSelectedAddType();
    populateCategorySelect(dom.txCategory, type);
    populateTitleSuggestions(type);
    dom.txSubmitBtn.textContent = type === "income" ? "Add Income" : "Add Expense";
  }

  function focusAddForm() {
    dom.addSection.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "nearest" });
    dom.txAmount.focus();
  }

  let suppressResetDefaults = false;

  dom.txForm.addEventListener("change", (e) => {
    if (e.target.name === "type") syncAddTypeUI();
  });

  dom.txForm.addEventListener("reset", () => {
    if (suppressResetDefaults) return;
    setTimeout(() => {
      dom.txDate.value = FL.todayISO();
      syncAddTypeUI();
    });
  });

  dom.txForm.addEventListener("submit", (e) => {
    e.preventDefault();
    if (!dom.txForm.checkValidity()) {
      const firstInvalid = dom.txForm.querySelector("input:invalid, select:invalid, textarea:invalid");
      if (firstInvalid) firstInvalid.focus();
      return;
    }

    const type = getSelectedAddType();
    const tx = FL.sanitizeTransaction({
      id: FL.createId(),
      type,
      amount: dom.txAmount.value,
      title: dom.txTitle.value,
      category: dom.txCategory.value,
      date: dom.txDate.value,
      payment: dom.txPayment.value,
      notes: dom.txNotes.value,
      createdAt: Date.now(),
    });

    if (!tx) {
      showToast("Please check your transaction details and try again.", { variant: "error" });
      return;
    }

    state.transactions.unshift(tx);
    // Keep current month aligned if user enters a transaction in another month while viewing month mode
    const txYM = FL.yearMonthOf(tx.date);
    if (state.periodMode === "month" && txYM !== state.selectedYM) {
      state.selectedYM = txYM;
    }

    persist();
    renderAll();

    // Reset entry fields while keeping selected type, date, and payment method for quick batch entry
    const keepType = type;
    const keepDate = tx.date;
    const keepPay = tx.payment;
    suppressResetDefaults = true;
    dom.txForm.reset();
    suppressResetDefaults = false;
    dom.txForm.querySelector(`input[name="type"][value="${keepType}"]`).checked = true;
    dom.txDate.value = keepDate;
    dom.txPayment.value = keepPay;
    syncAddTypeUI();
    dom.txAmount.focus();

    showToast(`${tx.type === "income" ? "Income" : "Expense"} added: ${tx.title} (${FL.formatCurrency(tx.amount, state.settings.currency)})`);
  });

  /* ------------------------------------------------------------------------
     Edit Transaction Dialog (with unsaved-changes guard)
     ------------------------------------------------------------------------ */
  let editInitialSnapshot = null;

  function getEditSnapshot() {
    const type = dom.editForm.querySelector('input[name="editType"]:checked')?.value || "expense";
    return JSON.stringify({
      type,
      amount: dom.editAmount.value,
      title: dom.editTitle.value,
      category: dom.editCategory.value,
      date: dom.editDate.value,
      payment: dom.editPayment.value,
      notes: dom.editNotes.value,
    });
  }

  function isEditDirty() {
    return editInitialSnapshot !== null && getEditSnapshot() !== editInitialSnapshot;
  }

  function hideDirtyWarning() {
    dom.editDirtyMsg.classList.remove("is-visible");
    dom.editDiscardBtn.hidden = true;
  }

  function showDirtyWarning() {
    dom.editDirtyMsg.classList.add("is-visible");
    dom.editDiscardBtn.hidden = false;
    dom.editDiscardBtn.focus();
  }

  function openEditDialog(id) {
    const tx = state.transactions.find((t) => t.id === id);
    if (!tx) return;

    hideDirtyWarning();
    dom.editId.value = tx.id;
    dom.editForm.querySelector(`input[name="editType"][value="${tx.type}"]`).checked = true;
    populateCategorySelect(dom.editCategory, tx.type, tx.category);
    dom.editAmount.value = tx.amount.toFixed(state.settings.currency === "JPY" ? 0 : 2);
    dom.editTitle.value = tx.title;
    dom.editDate.value = tx.date;
    dom.editPayment.value = tx.payment;
    dom.editNotes.value = tx.notes;

    [...dom.editForm.elements].forEach((el) => {
      el.classList?.remove("user-invalid-fallback", "user-valid-fallback");
      syncAriaValidity(el);
    });

    editInitialSnapshot = getEditSnapshot();
    dom.editDialog.showModal();
  }

  function attemptCloseEdit() {
    if (isEditDirty()) {
      showDirtyWarning();
      return;
    }
    dom.editDialog.close("cancel");
  }

  dom.editForm.addEventListener("change", (e) => {
    if (e.target.name === "editType") {
      populateCategorySelect(dom.editCategory, e.target.value);
    }
  });

  dom.editCloseBtn.addEventListener("click", attemptCloseEdit);
  dom.editCancelBtn.addEventListener("click", attemptCloseEdit);
  dom.editDiscardBtn.addEventListener("click", () => {
    editInitialSnapshot = null;
    dom.editDialog.close("discard");
  });

  dom.editDialog.addEventListener("cancel", (e) => {
    if (isEditDirty()) {
      e.preventDefault();
      showDirtyWarning();
    }
  });

  dom.editDialog.addEventListener("close", () => {
    dom.editDialog.returnValue = "";
    editInitialSnapshot = null;
    hideDirtyWarning();
    flushQueuedToasts();
  });

  dom.editForm.addEventListener("submit", (e) => {
    e.preventDefault();
    if (!dom.editForm.checkValidity()) {
      const firstInvalid = dom.editForm.querySelector("input:invalid, select:invalid, textarea:invalid");
      if (firstInvalid) firstInvalid.focus();
      return;
    }

    const id = dom.editId.value;
    const idx = state.transactions.findIndex((t) => t.id === id);
    if (idx === -1) {
      dom.editDialog.close("cancel");
      return;
    }

    const type = dom.editForm.querySelector('input[name="editType"]:checked')?.value === "income"
      ? "income"
      : "expense";

    const updated = FL.sanitizeTransaction({
      ...state.transactions[idx],
      type,
      amount: dom.editAmount.value,
      title: dom.editTitle.value,
      category: dom.editCategory.value,
      date: dom.editDate.value,
      payment: dom.editPayment.value,
      notes: dom.editNotes.value,
    });

    if (!updated) return;
    state.transactions[idx] = updated;
    editInitialSnapshot = null;
    persist();
    renderAll();
    dom.editDialog.close("saved");
    showToast(`Updated "${updated.title}".`);
  });

  /* ------------------------------------------------------------------------
     Delete (with Undo), Clear & Sample Data Actions
     ------------------------------------------------------------------------ */
  function deleteTransactionWithUndo(id) {
    const idx = state.transactions.findIndex((t) => t.id === id);
    if (idx === -1) return;
    const [removed] = state.transactions.splice(idx, 1);
    persist();
    renderAll();

    showToast(`Deleted "${removed.title}".`, {
      actionLabel: "Undo",
      duration: 7000,
      onAction: () => {
        state.transactions.splice(Math.min(idx, state.transactions.length), 0, removed);
        persist();
        renderAll();
        showToast(`Restored "${removed.title}".`);
      },
    });
  }

  async function clearAllTransactions(promptTitle = "Clear all transactions?", promptMsg = "This removes all recorded transactions from local storage. You can export a backup first from Settings.") {
    const result = await confirmModal({
      title: promptTitle,
      message: promptMsg,
      confirmText: "Clear all",
      confirmDanger: true,
    });
    if (result !== "confirm") return;

    const backup = [...state.transactions];
    const wasSample = state.isSampleData;
    state.transactions = [];
    state.isSampleData = false;
    state.sampleBannerDismissed = true;
    persist();
    renderAll();

    if (dom.settingsDialog.open) dom.settingsDialog.close();
    showToast("All transactions cleared.", {
      actionLabel: backup.length > 0 ? "Undo" : null,
      duration: 8000,
      onAction: () => {
        state.transactions = backup;
        state.isSampleData = wasSample;
        persist();
        renderAll();
        showToast("Transactions restored.");
      },
    });
  }

  async function loadSampleData() {
    if (state.transactions.length > 0) {
      const choice = await confirmModal({
        title: "Load sample data?",
        message: "Replace your current transactions with starter sample data for the past 6 months?",
        confirmText: "Replace",
        confirmDanger: true,
      });
      if (choice !== "confirm") return;
    }

    state.transactions = FL.createSampleTransactions(state.settings.currency);
    state.isSampleData = true;
    state.sampleBannerDismissed = false;
    state.selectedYM = FL.todayYearMonth();
    state.periodMode = "month";
    persist();
    renderAll();
    if (dom.settingsDialog.open) dom.settingsDialog.close();
    showToast("Sample data loaded.");
  }

  /* ------------------------------------------------------------------------
     Settings & Import/Export
     ------------------------------------------------------------------------ */
  function syncSettingsDialogFields() {
    syncThemeUI();
    dom.settingCurrency.value = state.settings.currency;
    dom.settingBudget.value = String(state.settings.monthlyBudget);
    dom.importStatus.textContent = "";
    dom.importStatus.hidden = true;
  }

  dom.openSettingsBtn.addEventListener("click", syncSettingsDialogFields);

  dom.editBudgetTrigger.addEventListener("click", () => {
    syncSettingsDialogFields();
    dom.settingsDialog.showModal();
    setTimeout(() => {
      dom.settingBudget.focus();
      dom.settingBudget.select();
    }, 30);
  });

  dom.settingsDialog.addEventListener("change", (e) => {
    if (e.target.name === "theme") {
      applyColorScheme(e.target.value, true);
    }
  });

  dom.settingsDialog.addEventListener("close", () => {
    dom.settingsDialog.returnValue = "";
    flushQueuedToasts();
  });

  dom.settingsForm.addEventListener("submit", (e) => {
    e.preventDefault();
    if (!dom.settingsForm.checkValidity()) {
      const firstInvalid = dom.settingsForm.querySelector("input:invalid, select:invalid, textarea:invalid");
      if (firstInvalid) firstInvalid.focus();
      return;
    }

    const prevCurrency = state.settings.currency;
    state.settings = FL.sanitizeSettings({
      currency: dom.settingCurrency.value,
      monthlyBudget: dom.settingBudget.value,
    });
    if (dom.settingCurrency.value !== prevCurrency) {
      state.currencySelected = true;
    }
    persist();
    renderAll();
    dom.settingsDialog.close("saved");
    showToast("Preferences saved.");
  });

  function exportCsv() {
    const list = getFilteredTransactions().sort((a, b) =>
      compareTransactions(a, b, state.sort.col, state.sort.dir)
    );
    if (list.length === 0) {
      showToast("No transactions to export for the current view.", { variant: "warning" });
      return;
    }
    const csv = FL.buildCsv(list);
    const stamp = state.periodMode === "month" ? state.selectedYM : "all-time";
    FL.downloadFile(csv, `flowledger-expenses-${stamp}.csv`, "text/csv;charset=utf-8");
    showToast(`Exported ${list.length} transactions as CSV.`);
  }

  function exportJson() {
    const payload = JSON.stringify(
      {
        app: "FlowLedger",
        version: 2,
        exportedAt: new Date().toISOString(),
        settings: state.settings,
        currencySelected: Boolean(state.currencySelected),
        transactions: state.transactions,
      },
      null,
      2
    );
    FL.downloadFile(payload, `flowledger-backup-${FL.todayISO()}.json`, "application/json;charset=utf-8");
    showToast(`Exported JSON backup (${state.transactions.length} transactions).`);
  }

  dom.exportCsvBtn.addEventListener("click", exportCsv);
  dom.settingsExportCsv.addEventListener("click", exportCsv);
  dom.settingsExportJson.addEventListener("click", exportJson);
  dom.settingsLoadSample.addEventListener("click", loadSampleData);
  dom.settingsClearAll.addEventListener("click", () => clearAllTransactions());

  dom.importJsonInput.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    dom.importStatus.textContent = "";
    dom.importStatus.hidden = true;
    try {
      const text = await file.text();
      const imported = FL.parseJsonBackup(text);

      let mode = "confirm";
      if (state.transactions.length > 0) {
        mode = await confirmModal({
          title: "Import backup data",
          message: `Found ${imported.transactions.length} valid transactions${imported.skipped ? ` (${imported.skipped} skipped)` : ""}. Would you like to replace existing data or merge with it?`,
          confirmText: "Replace",
          confirmDanger: true,
          secondaryText: "Merge",
        });
      }

      if (mode === "cancel") return;

      if (mode === "secondary") {
        const existingIds = new Set(state.transactions.map((t) => t.id));
        const additions = imported.transactions.filter((t) => !existingIds.has(t.id));
        state.transactions = [...additions, ...state.transactions];
        showToast(`Merged ${additions.length} new transactions.`);
      } else {
        state.transactions = imported.transactions;
        if (imported.settings) {
          state.settings = imported.settings;
          state.currencySelected = Boolean(imported.currencySelected);
        }
        showToast(`Imported ${imported.transactions.length} transactions.`);
      }

      state.isSampleData = false;
      state.sampleBannerDismissed = true;
      persist();
      renderAll();
      if (dom.settingsDialog.open) dom.settingsDialog.close();
    } catch (err) {
      const msg = `Import failed: ${err.message || "Invalid JSON file."}`;
      if (dom.settingsDialog.open) {
        dom.importStatus.textContent = msg;
        dom.importStatus.hidden = false;
      } else {
        showToast(msg, { variant: "error", duration: 6000 });
      }
    } finally {
      dom.importJsonInput.value = "";
    }
  });

  /* ------------------------------------------------------------------------
     Period Navigation, Filters & Shortcuts
     ------------------------------------------------------------------------ */
  function resetFilters() {
    state.filters = { search: "", type: "all", category: "all", payment: "all" };
    state.chartAppliedTypeFilter = false;
    state.previousTypeFilter = "all";
    dom.filterSearch.value = "";
    dom.filterType.value = "all";
    dom.filterPayment.value = "all";
    populateFilterCategories();
    dom.filterCategory.value = "all";
    state.showAllRows = false;
    renderAll();
  }

  dom.periodPrev.addEventListener("click", () => {
    state.periodMode = "month";
    state.selectedYM = FL.addMonthsYM(state.selectedYM, -1);
    state.showAllRows = false;
    renderAll();
  });

  dom.periodNext.addEventListener("click", () => {
    state.periodMode = "month";
    state.selectedYM = FL.addMonthsYM(state.selectedYM, 1);
    state.showAllRows = false;
    renderAll();
  });

  dom.periodMode.addEventListener("change", (e) => {
    state.periodMode = e.target.value === "all" ? "all" : "month";
    state.showAllRows = false;
    renderAll();
  });

  dom.mobileAddBtn.addEventListener("click", focusAddForm);

  dom.clearSampleBtn.addEventListener("click", () =>
    clearAllTransactions(
      "Clear sample data?",
      "This removes the starter sample transactions so you can begin recording your own expenses and income."
    )
  );

  dom.dismissSampleBtn.addEventListener("click", () => {
    state.sampleBannerDismissed = true;
    persist();
    dom.sampleBanner.hidden = true;
  });

  dom.clearChartFilterBtn.addEventListener("click", () => {
    state.filters.category = "all";
    dom.filterCategory.value = "all";
    if (state.chartAppliedTypeFilter) {
      state.filters.type = state.previousTypeFilter;
      dom.filterType.value = state.filters.type;
      state.chartAppliedTypeFilter = false;
      populateFilterCategories();
    }
    state.showAllRows = false;
    renderAll();
  });

  let searchTimer;
  dom.filterSearch.addEventListener("input", (e) => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      state.filters.search = e.target.value;
      state.showAllRows = false;
      renderAll();
    }, 100);
  });

  dom.filterType.addEventListener("change", (e) => {
    state.filters.type = e.target.value;
    state.chartAppliedTypeFilter = false;
    populateFilterCategories();
    state.showAllRows = false;
    renderAll();
  });

  dom.filterCategory.addEventListener("change", (e) => {
    state.filters.category = e.target.value;
    state.showAllRows = false;
    renderAll();
  });

  dom.filterPayment.addEventListener("change", (e) => {
    state.filters.payment = e.target.value;
    state.showAllRows = false;
    renderAll();
  });

  dom.showMoreBtn.addEventListener("click", () => {
    state.showAllRows = !state.showAllRows;
    renderLedger(getFilteredTransactions());
  });

  // Global keyboard shortcuts (ignored while typing or inside open modals)
  document.addEventListener("keydown", (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (document.querySelector("dialog[open]")) return;
    const tag = e.target.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || e.target.isContentEditable) return;

    if (e.key === "n" || e.key === "N") {
      e.preventDefault();
      focusAddForm();
    } else if (e.key === "/") {
      e.preventDefault();
      dom.filterSearch.focus();
    }
  });

  // React to OS color-scheme changes (without deleting stored overrides)
  colorSchemeMQ.addEventListener("change", syncThemeUI);

  // Sync changes across open browser tabs
  window.addEventListener("storage", (e) => {
    if (e.key === FL.SCHEME_KEY) {
      applyColorScheme(readStoredScheme(), false);
    } else if (e.key === FL.STORAGE_KEY) {
      const next = FL.loadState();
      state.transactions = next.transactions;
      state.settings = next.settings;
      state.isSampleData = next.isSampleData;
      state.sampleBannerDismissed = next.sampleBannerDismissed;
      state.currencySelected = Boolean(next.currencySelected);
      renderAll();
    }
  });

  /* ------------------------------------------------------------------------
     Initialization
     ------------------------------------------------------------------------ */
  function init() {
    populateCategorySelect(dom.txCategory, "expense");
    populateCategorySelect(dom.editCategory, "expense");
    populatePaymentSelect(dom.txPayment, false);
    populatePaymentSelect(dom.editPayment, false);
    populatePaymentSelect(dom.filterPayment, true);
    populateFilterCategories();

    dom.txDate.value = FL.todayISO();
    syncAddTypeUI();
    syncThemeUI();
    initValidationAccessibility();
    initDialogLightDismissFallback();
    renderAll();

    if (!loaded.storageAvailable) {
      showToast("Local storage is blocked; data will not persist after closing this tab.", {
        variant: "warning",
        duration: 7000,
      });
    }
  }

  init();
})(window.FlowLedger);
