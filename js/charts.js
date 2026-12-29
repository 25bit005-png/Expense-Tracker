/* ==========================================================================
   FlowLedger — Accessible Zero-Dependency SVG Charts
   ========================================================================== */

window.FlowLedger = window.FlowLedger || {};

(function (FL) {
  "use strict";

  const SVG_NS = "http://www.w3.org/2000/svg";

  function svgEl(tag, attrs = {}) {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      node.setAttribute(k, String(v));
    }
    return node;
  }

  /* ------------------------------------------------------------------------
     Spending by Category — Donut Chart + Interactive Legend
     ------------------------------------------------------------------------ */
  function renderDonutChart({
    containerEl,
    legendEl,
    chartWrapEl,
    transactions,
    currency,
    activeCategory,
    onToggleCategory,
  }) {
    chartWrapEl.replaceChildren();
    legendEl.replaceChildren();

    const expenses = transactions.filter((t) => t.type === "expense");
    const total = expenses.reduce((sum, t) => sum + t.amount, 0);

    const existingEmpty = containerEl.querySelector(".chart-empty");
    if (existingEmpty) existingEmpty.remove();

    if (expenses.length === 0 || total <= 0) {
      chartWrapEl.hidden = true;
      legendEl.hidden = true;
      const empty = document.createElement("p");
      empty.className = "chart-empty";
      empty.textContent = "No expenses recorded in this period yet.";
      containerEl.append(empty);
      return;
    }

    chartWrapEl.hidden = false;
    legendEl.hidden = false;

    // Group expenses by category
    const byCat = new Map();
    for (const tx of expenses) {
      byCat.set(tx.category, (byCat.get(tx.category) || 0) + tx.amount);
    }

    const sorted = [...byCat.entries()]
      .map(([catId, amount]) => ({
        catId,
        amount,
        share: amount / total,
        meta: FL.getCategory(catId),
      }))
      .sort((a, b) => b.amount - a.amount);

    // Show top 6 slices individually and roll up remainder into "Other categories" if > 7
    const displayItems =
      sorted.length > 7
        ? [
            ...sorted.slice(0, 6),
            {
              catId: "__other_group__",
              amount: sorted.slice(6).reduce((s, item) => s + item.amount, 0),
              share: sorted.slice(6).reduce((s, item) => s + item.amount, 0) / total,
              meta: { id: "__other_group__", label: "Other categories", color: "#64748b" },
              isAggregate: true,
            },
          ]
        : sorted;

    const size = 156;
    const stroke = 22;
    const radius = (size - stroke - 4) / 2;
    const circumference = 2 * Math.PI * radius;
    const gap = displayItems.length > 1 ? 2.5 : 0;

    const svg = svgEl("svg", { viewBox: `0 0 ${size} ${size}` });
    svg.append(
      svgEl("circle", {
        cx: size / 2,
        cy: size / 2,
        r: radius,
        fill: "none",
        stroke: "var(--bg-subtle)",
        "stroke-width": stroke,
      })
    );

    const centerDiv = document.createElement("div");
    centerDiv.className = "donut-center";
    const centerLabel = document.createElement("span");
    centerLabel.className = "donut-center-label";
    centerLabel.textContent = "Total spent";
    const centerValue = document.createElement("span");
    centerValue.className = "donut-center-value";
    centerValue.textContent = FL.formatCurrency(total, currency, total >= 100000);
    centerDiv.append(centerLabel, centerValue);

    const activeItem = displayItems.find((d) => d.catId === activeCategory);
    if (activeItem) {
      centerLabel.textContent = activeItem.meta.label.split(" ")[0];
      centerValue.textContent = FL.formatCurrency(activeItem.amount, currency, activeItem.amount >= 100000);
    }

    const segmentMap = new Map();
    let offset = 0;

    for (const item of displayItems) {
      const rawLen = item.share * circumference;
      const dashLen = Math.max(2, rawLen - gap);
      const circle = svgEl("circle", {
        cx: size / 2,
        cy: size / 2,
        r: radius,
        fill: "none",
        stroke: item.meta.color,
        "stroke-width": activeCategory === item.catId ? stroke + 3 : stroke,
        "stroke-dasharray": `${dashLen} ${circumference - dashLen}`,
        "stroke-dashoffset": `${-offset}`,
        transform: `rotate(-90 ${size / 2} ${size / 2})`,
        class: "donut-segment",
      });

      if (activeCategory && activeCategory !== item.catId) {
        circle.classList.add("is-dimmed");
      }

      if (!item.isAggregate) {
        circle.addEventListener("click", () => onToggleCategory(item.catId));
      }

      const showPreview = () => {
        centerLabel.textContent = item.meta.label.split(" ")[0];
        centerValue.textContent = FL.formatCurrency(item.amount, currency, item.amount >= 100000);
        for (const [id, seg] of segmentMap) {
          seg.classList.toggle("is-dimmed", id !== item.catId);
        }
      };

      const resetPreview = () => {
        if (activeItem) {
          centerLabel.textContent = activeItem.meta.label.split(" ")[0];
          centerValue.textContent = FL.formatCurrency(activeItem.amount, currency, activeItem.amount >= 100000);
        } else {
          centerLabel.textContent = "Total spent";
          centerValue.textContent = FL.formatCurrency(total, currency, total >= 100000);
        }
        for (const [id, seg] of segmentMap) {
          seg.classList.toggle("is-dimmed", Boolean(activeCategory) && id !== activeCategory);
        }
      };

      circle.addEventListener("pointerenter", showPreview);
      circle.addEventListener("pointerleave", resetPreview);

      svg.append(circle);
      segmentMap.set(item.catId, circle);
      offset += rawLen;

      // Accessible interactive legend row (use non-button wrapper for rolled-up aggregate slice)
      const li = document.createElement("li");
      const btn = document.createElement(item.isAggregate ? "div" : "button");
      if (!item.isAggregate) {
        btn.type = "button";
        btn.className = "legend-item-btn";
        btn.setAttribute("aria-pressed", activeCategory === item.catId ? "true" : "false");
        btn.addEventListener("click", () => onToggleCategory(item.catId));
        btn.addEventListener("focus", showPreview);
        btn.addEventListener("blur", resetPreview);
      } else {
        btn.className = "legend-item-static";
      }

      btn.addEventListener("pointerenter", showPreview);
      btn.addEventListener("pointerleave", resetPreview);

      const dot = document.createElement("span");
      dot.className = "legend-dot";
      dot.style.backgroundColor = item.meta.color;
      dot.setAttribute("aria-hidden", "true");

      const lbl = document.createElement("span");
      lbl.className = "legend-label";
      lbl.textContent = item.meta.label;

      const values = document.createElement("span");
      values.className = "legend-values";

      const pct = document.createElement("span");
      pct.className = "legend-pct";
      pct.textContent = `${Math.round(item.share * 100)}%`;

      const amt = document.createElement("span");
      amt.className = "legend-amt";
      amt.textContent = FL.formatCurrency(item.amount, currency);

      values.append(pct, amt);
      btn.append(dot, lbl, values);
      li.append(btn);
      legendEl.append(li);
    }

    chartWrapEl.append(svg, centerDiv);
  }

  /* ------------------------------------------------------------------------
     6-Month Cash Flow Grouped Bar Chart
     ------------------------------------------------------------------------ */
  function renderCashFlowChart({
    chartEl,
    readoutEl,
    transactions,
    endYearMonth,
    selectedYearMonth,
    periodMode,
    currency,
    onSelectMonth,
  }) {
    chartEl.replaceChildren();

    const months = [];
    for (let i = 5; i >= 0; i -= 1) {
      const ym = FL.addMonthsYM(endYearMonth, -i);
      months.push({ ym, label: FL.formatMonthLabel(ym, "short"), fullLabel: FL.formatMonthYearShort(ym), income: 0, expense: 0 });
    }
    const monthMap = new Map(months.map((m) => [m.ym, m]));

    for (const tx of transactions) {
      const ym = FL.yearMonthOf(tx.date);
      const bucket = monthMap.get(ym);
      if (!bucket) continue;
      if (tx.type === "income") bucket.income += tx.amount;
      else bucket.expense += tx.amount;
    }

    const maxVal = Math.max(1, ...months.flatMap((m) => [m.income, m.expense]));
    // Nice rounded ceiling
    const magnitude = Math.pow(10, Math.floor(Math.log10(maxVal)));
    const niceMax = Math.ceil(maxVal / magnitude) * magnitude;

    const width = 460;
    const height = 195;
    const padLeft = 58;
    const padRight = 10;
    const padTop = 10;
    const padBottom = 30;
    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;

    const svg = svgEl("svg", {
      viewBox: `0 0 ${width} ${height}`,
      role: "img",
      "aria-label": "Six month cash flow bar chart comparing income and expenses",
    });

    // Horizontal grid lines (0%, 50%, 100%)
    const ticks = [0, 0.5, 1];
    for (const ratio of ticks) {
      const y = padTop + plotH - ratio * plotH;
      svg.append(
        svgEl("line", {
          x1: padLeft,
          y1: y,
          x2: width - padRight,
          y2: y,
          stroke: "var(--border-subtle)",
          "stroke-dasharray": ratio === 0 ? "" : "3 3",
          "stroke-width": ratio === 0 ? 1.25 : 1,
        })
      );

      const tickVal = niceMax * ratio;
      const text = svgEl("text", {
        x: padLeft - 8,
        y: y + 4,
        "text-anchor": "end",
        fill: "var(--text-muted)",
        "font-size": "11",
        style: "font-variant-numeric: tabular-nums;",
      });
      text.textContent = ratio === 0 ? "0" : FL.formatCurrency(tickVal, currency, true);
      svg.append(text);
    }

    const defaultReadout = "Select or hover a month to inspect totals.";
    readoutEl.textContent = defaultReadout;

    const colW = plotW / months.length;
    const barW = Math.min(20, colW * 0.28);
    const barGap = 4;

    for (let i = 0; i < months.length; i += 1) {
      const m = months[i];
      const xCenter = padLeft + colW * i + colW / 2;
      const g = svgEl("g", {
        class: `bar-month-group${periodMode === "month" && selectedYearMonth === m.ym ? " is-selected" : ""}`,
        tabindex: "0",
        role: "button",
        "aria-label": `${m.fullLabel}: Income ${FL.formatCurrency(m.income, currency)}, Expenses ${FL.formatCurrency(m.expense, currency)}. Activate to filter.`,
      });

      g.append(
        svgEl("rect", {
          class: "bar-month-bg",
          x: padLeft + colW * i + 2,
          y: padTop - 2,
          width: colW - 4,
          height: plotH + 26,
          rx: 8,
        })
      );

      const incH = m.income > 0 ? Math.max(3, (m.income / niceMax) * plotH) : 0;
      const expH = m.expense > 0 ? Math.max(3, (m.expense / niceMax) * plotH) : 0;

      if (incH > 0) {
        g.append(
          svgEl("rect", {
            class: "bar-income",
            x: xCenter - barGap / 2 - barW,
            y: padTop + plotH - incH,
            width: barW,
            height: incH,
            rx: 4,
          })
        );
      } else {
        g.append(
          svgEl("rect", {
            x: xCenter - barGap / 2 - barW,
            y: padTop + plotH - 2,
            width: barW,
            height: 2,
            rx: 1,
            fill: "var(--border-subtle)",
          })
        );
      }

      if (expH > 0) {
        g.append(
          svgEl("rect", {
            class: "bar-expense",
            x: xCenter + barGap / 2,
            y: padTop + plotH - expH,
            width: barW,
            height: expH,
            rx: 4,
          })
        );
      } else {
        g.append(
          svgEl("rect", {
            x: xCenter + barGap / 2,
            y: padTop + plotH - 2,
            width: barW,
            height: 2,
            rx: 1,
            fill: "var(--border-subtle)",
          })
        );
      }

      const monthText = svgEl("text", {
        x: xCenter,
        y: height - 9,
        "text-anchor": "middle",
        fill: periodMode === "month" && selectedYearMonth === m.ym ? "var(--text-primary)" : "var(--text-muted)",
        "font-size": "11.5",
        "font-weight": periodMode === "month" && selectedYearMonth === m.ym ? "700" : "500",
      });
      monthText.textContent = m.label;
      g.append(monthText);

      const showMonthReadout = () => {
        const net = m.income - m.expense;
        const sign = net > 0 ? "+" : net < 0 ? "−" : "";
        readoutEl.textContent = `${m.fullLabel} — Income: ${FL.formatCurrency(m.income, currency)} · Expenses: ${FL.formatCurrency(m.expense, currency)} · Net: ${sign}${FL.formatCurrency(Math.abs(net), currency)}`;
      };
      const resetReadout = () => {
        readoutEl.textContent = defaultReadout;
      };

      g.addEventListener("pointerenter", showMonthReadout);
      g.addEventListener("pointerleave", resetReadout);
      g.addEventListener("focus", showMonthReadout);
      g.addEventListener("blur", resetReadout);
      g.addEventListener("click", () => onSelectMonth(m.ym));
      g.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelectMonth(m.ym);
        }
      });

      svg.append(g);
    }

    chartEl.append(svg);
  }

  FL.renderDonutChart = renderDonutChart;
  FL.renderCashFlowChart = renderCashFlowChart;
})(window.FlowLedger);
