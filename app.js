const categories = ["Food", "Transport", "Shopping", "Bills", "Entertainment", "Healthcare", "Others"];
const palette = ["#2563eb", "#14b8a6", "#f59e0b", "#ef4444", "#8b5cf6", "#06b6d4", "#64748b"];
const storeKey = "spendwise-state-v1";

const seedExpenses = [
  { name: "Groceries", category: "Food", amount: 1240, date: todayOffset(-1), notes: "Weekly essentials", tags: ["home"] },
  { name: "Metro card", category: "Transport", amount: 450, date: todayOffset(-2), notes: "", tags: ["commute"] },
  { name: "Movie night", category: "Entertainment", amount: 780, date: todayOffset(-5), notes: "Weekend plan", tags: ["friends"] },
  { name: "Electricity bill", category: "Bills", amount: 2150, date: todayOffset(-10), notes: "June cycle", tags: ["utilities"] },
  { name: "Pharmacy", category: "Healthcare", amount: 620, date: todayOffset(-14), notes: "", tags: ["health"] },
  { name: "T-shirt", category: "Shopping", amount: 999, date: todayOffset(-24), notes: "Sale", tags: ["clothes"] },
  { name: "Cafe", category: "Food", amount: 360, date: todayOffset(0), notes: "Client catch-up", tags: ["work"] },
  { name: "Internet bill", category: "Bills", amount: 899, date: todayOffset(-32), notes: "", tags: ["utilities"] },
  { name: "Cab", category: "Transport", amount: 520, date: todayOffset(-39), notes: "Airport", tags: ["travel"] },
  { name: "Dinner", category: "Food", amount: 1100, date: todayOffset(-62), notes: "", tags: ["family"] }
].map((expense) => ({ ...expense, id: crypto.randomUUID() }));

let state = loadState();
let filters = { search: "", category: "", from: "", to: "", min: "", max: "" };
let sortState = { key: "date", direction: "desc" };
let charts = {};
let activePage = "dashboard";

const pageMeta = {
  dashboard: { title: "Dashboard", kicker: "Personal finance", search: false },
  expenses: { title: "Expenses", kicker: "Track and manage entries", search: true },
  budgets: { title: "Budgets", kicker: "Plan and monitor spending", search: false },
  recurring: { title: "Recurring", kicker: "Automated monthly expenses", search: false }
};

const $ = (selector) => document.querySelector(selector);
const money = (value) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(value || 0);

function todayOffset(days) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return date.toISOString().slice(0, 10);
}

function loadState() {
  const saved = localStorage.getItem(storeKey);
  if (saved) return JSON.parse(saved);
  return {
    expenses: seedExpenses,
    budgets: {
      monthly: 30000,
      categories: Object.fromEntries(categories.map((category) => [category, category === "Bills" ? 7000 : 4500]))
    },
    recurring: [
      { id: crypto.randomUUID(), name: "Rent", category: "Bills", amount: 12000, day: 5 },
      { id: crypto.randomUUID(), name: "Streaming", category: "Entertainment", amount: 499, day: 12 }
    ],
    darkMode: false
  };
}

function saveState() {
  localStorage.setItem(storeKey, JSON.stringify(state));
}

function init() {
  document.body.classList.toggle("dark", state.darkMode);
  $("#themeToggle").textContent = state.darkMode ? "Light mode" : "Dark mode";
  activePage = pageFromHash();
  categories.forEach((category) => {
    $("#expenseCategory").append(new Option(category, category));
    $("#categoryFilter").append(new Option(category, category));
  });
  $("#expenseDate").value = todayOffset(0);
  bindEvents();
  applyRoute(activePage);
  render();
}

function bindEvents() {
  $("#openExpenseModal").addEventListener("click", () => openExpenseModal());
  $("#closeModal").addEventListener("click", closeExpenseModal);
  $("#cancelExpense").addEventListener("click", closeExpenseModal);
  $("#expenseForm").addEventListener("submit", saveExpense);
  $("#themeToggle").addEventListener("click", toggleTheme);
  $("#saveBudgets").addEventListener("click", saveBudgets);
  $("#addRecurring").addEventListener("click", addRecurringExpense);
  $("#resetFilters").addEventListener("click", resetFilters);
  $("#exportCsv").addEventListener("click", exportCsv);
  $("#exportExcel").addEventListener("click", exportExcel);
  $("#exportPdf").addEventListener("click", exportPdf);
  $("#csvImport").addEventListener("change", importCsv);
  window.addEventListener("hashchange", () => {
    applyRoute(pageFromHash());
  });

  document.querySelectorAll("[data-page-link]").forEach((link) => {
    link.addEventListener("click", () => {
      applyRoute(link.dataset.pageLink);
    });
  });

  ["searchInput", "categoryFilter", "fromDate", "toDate", "minAmount", "maxAmount"].forEach((id) => {
    $(`#${id}`).addEventListener("input", updateFilters);
  });

  document.querySelectorAll("th[data-sort]").forEach((th) => {
    th.addEventListener("click", () => {
      const key = th.dataset.sort;
      sortState = {
        key,
        direction: sortState.key === key && sortState.direction === "asc" ? "desc" : "asc"
      };
      renderExpenses();
    });
  });
}

function render() {
  renderSummary();
  renderBudgets();
  renderExpenses();
  renderRecurring();
  if (activePage === "dashboard") renderCharts();
}

function pageFromHash() {
  const page = window.location.hash.replace("#", "");
  return pageMeta[page] ? page : "dashboard";
}

function applyRoute(page) {
  activePage = pageMeta[page] ? page : "dashboard";
  if (window.location.hash !== `#${activePage}`) {
    history.replaceState(null, "", `#${activePage}`);
  }

  document.querySelectorAll("[data-page]").forEach((section) => {
    const isActive = section.dataset.page === activePage;
    section.hidden = !isActive;
    section.classList.toggle("active", isActive);
  });

  document.querySelectorAll("[data-page-link]").forEach((link) => {
    link.classList.toggle("active", link.dataset.pageLink === activePage);
  });

  $("#pageTitle").textContent = pageMeta[activePage].title;
  $("#pageKicker").textContent = pageMeta[activePage].kicker;
  $("#searchWrapper").hidden = !pageMeta[activePage].search;

  if (activePage === "dashboard" && window.Chart) {
    requestAnimationFrame(renderCharts);
  }
}

function filteredExpenses() {
  const query = filters.search.toLowerCase();
  return state.expenses
    .filter((expense) => {
      const searchable = [expense.name, expense.category, expense.notes, expense.tags.join(" ")].join(" ").toLowerCase();
      const matchesSearch = !query || searchable.includes(query);
      const matchesCategory = !filters.category || expense.category === filters.category;
      const matchesFrom = !filters.from || expense.date >= filters.from;
      const matchesTo = !filters.to || expense.date <= filters.to;
      const matchesMin = !filters.min || expense.amount >= Number(filters.min);
      const matchesMax = !filters.max || expense.amount <= Number(filters.max);
      return matchesSearch && matchesCategory && matchesFrom && matchesTo && matchesMin && matchesMax;
    })
    .sort((a, b) => {
      const direction = sortState.direction === "asc" ? 1 : -1;
      if (sortState.key === "amount") return (a.amount - b.amount) * direction;
      return String(a[sortState.key]).localeCompare(String(b[sortState.key])) * direction;
    });
}

function renderSummary() {
  const now = new Date();
  const today = todayOffset(0);
  const weekStart = new Date(now);
  weekStart.setDate(now.getDate() - now.getDay());
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10);
  const weekDate = weekStart.toISOString().slice(0, 10);
  const todayItems = state.expenses.filter((e) => e.date === today);
  const weekItems = state.expenses.filter((e) => e.date >= weekDate);
  const monthItems = state.expenses.filter((e) => e.date >= monthStart);
  const monthTotal = sum(monthItems);
  const total = sum(state.expenses);
  const categoryTotals = totalsByCategory(state.expenses);
  const highest = Object.entries(categoryTotals).sort((a, b) => b[1] - a[1])[0];
  const activeDays = new Set(state.expenses.map((e) => e.date)).size || 1;
  const remaining = Math.max((state.budgets.monthly || 0) - monthTotal, 0);

  $("#todayTotal").textContent = money(sum(todayItems));
  $("#weekTotal").textContent = money(sum(weekItems));
  $("#monthTotal").textContent = money(monthTotal);
  $("#todayCount").textContent = plural(todayItems.length, "entry");
  $("#weekCount").textContent = plural(weekItems.length, "entry");
  $("#monthCount").textContent = plural(monthItems.length, "entry");
  $("#totalExpenses").textContent = money(total);
  $("#highestCategory").textContent = highest ? `${highest[0]} (${money(highest[1])})` : "None";
  $("#averageDaily").textContent = money(total / activeDays);
  $("#remainingBudget").textContent = money(remaining);
  $("#budgetStatus").textContent = state.budgets.monthly ? `${Math.round((monthTotal / state.budgets.monthly) * 100)}% of monthly budget used` : "Set a budget to track usage";
  $("#aiInsight").textContent = buildInsight(monthItems, categoryTotals, monthTotal);
  $("#sidebarBudget").textContent = money(state.budgets.monthly);
  setProgress($("#sidebarBudgetProgress"), state.budgets.monthly ? monthTotal / state.budgets.monthly : 0);
  $("#sidebarBudgetText").textContent = state.budgets.monthly ? `${Math.round((monthTotal / state.budgets.monthly) * 100)}% used this month` : "No budget set";
}

function renderExpenses() {
  const items = filteredExpenses();
  const tbody = $("#expenseTable");
  tbody.innerHTML = "";
  $("#visibleCount").textContent = plural(items.length, "expense");
  $("#emptyState").style.display = items.length ? "none" : "block";

  items.forEach((expense) => {
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td><strong>${escapeHtml(expense.name)}</strong></td>
      <td><span class="pill">${expense.category}</span></td>
      <td class="amount-cell">${money(expense.amount)}</td>
      <td>${formatDate(expense.date)}</td>
      <td>${expense.tags.map((tag) => `<span class="pill">#${escapeHtml(tag)}</span>`).join("") || "-"}</td>
      <td>${escapeHtml(expense.notes || "-")}</td>
      <td>
        <div class="row-actions">
          <button type="button" data-edit="${expense.id}">Edit</button>
          <button class="danger" type="button" data-delete="${expense.id}">Delete</button>
        </div>
      </td>
    `;
    tbody.append(tr);
  });

  tbody.querySelectorAll("[data-edit]").forEach((button) => {
    button.addEventListener("click", () => openExpenseModal(button.dataset.edit));
  });
  tbody.querySelectorAll("[data-delete]").forEach((button) => {
    button.addEventListener("click", () => deleteExpense(button.dataset.delete));
  });
}

function renderBudgets() {
  $("#monthlyBudget").value = state.budgets.monthly || "";
  const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().slice(0, 10);
  const monthExpenses = state.expenses.filter((expense) => expense.date >= monthStart);
  const categoryTotals = totalsByCategory(monthExpenses);
  const list = $("#budgetList");
  list.innerHTML = "";

  categories.forEach((category) => {
    const used = categoryTotals[category] || 0;
    const budget = state.budgets.categories[category] || 0;
    const row = document.createElement("div");
    row.className = "budget-row";
    row.innerHTML = `
      <strong>${category}</strong>
      <input type="number" min="0" step="0.01" value="${budget}" data-budget="${category}" aria-label="${category} budget" />
      <div>
        <div class="progress"><span></span></div>
        <small>${money(used)} used of ${money(budget)}</small>
      </div>
      <span class="pill">${budget ? Math.round((used / budget) * 100) : 0}%</span>
    `;
    setProgress(row.querySelector(".progress span"), budget ? used / budget : 0);
    list.append(row);
  });

  renderAlerts(monthExpenses);
}

function renderAlerts(monthExpenses) {
  const alerts = [];
  const monthTotal = sum(monthExpenses);
  if (state.budgets.monthly) alerts.push(alertFor("Monthly budget", monthTotal, state.budgets.monthly));
  const categoryTotals = totalsByCategory(monthExpenses);
  categories.forEach((category) => {
    const budget = state.budgets.categories[category];
    if (budget) alerts.push(alertFor(`${category} budget`, categoryTotals[category] || 0, budget));
  });
  $("#budgetAlerts").innerHTML = alerts.filter(Boolean).join("") || `<div class="alert">Budgets are healthy. Keep tracking consistently.</div>`;
}

function renderRecurring() {
  const list = $("#recurringList");
  list.innerHTML = "";
  state.recurring.forEach((item) => {
    const row = document.createElement("div");
    row.className = "recurring-row";
    row.innerHTML = `
      <strong>${escapeHtml(item.name)}</strong>
      <span>${item.category}</span>
      <span>${money(item.amount)} on day ${item.day} each month</span>
      <button class="danger" type="button" data-recurring-delete="${item.id}">Delete</button>
    `;
    list.append(row);
  });
  list.querySelectorAll("[data-recurring-delete]").forEach((button) => {
    button.addEventListener("click", () => {
      state.recurring = state.recurring.filter((item) => item.id !== button.dataset.recurringDelete);
      saveState();
      renderRecurring();
    });
  });
}

function renderCharts() {
  const textColor = getComputedStyle(document.body).getPropertyValue("--muted").trim();
  const gridColor = getComputedStyle(document.body).getPropertyValue("--line").trim();
  Chart.defaults.color = textColor;
  Chart.defaults.borderColor = gridColor;

  makeChart("trendChart", "line", monthlyTrend(), {
    tension: 0.35,
    fill: true,
    backgroundColor: "rgba(37, 99, 235, 0.12)",
    borderColor: "#2563eb"
  });
  makeChart("categoryChart", "doughnut", categoryChartData(), { backgroundColor: palette });
  makeChart("weeklyChart", "bar", weeklyChartData(), { backgroundColor: "#14b8a6", borderRadius: 8 });
}

function makeChart(id, type, data, datasetOptions) {
  charts[id]?.destroy();
  charts[id] = new Chart($(`#${id}`), {
    type,
    data: {
      labels: data.labels,
      datasets: [{ label: "Spending", data: data.values, ...datasetOptions }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: type === "doughnut", position: "bottom" } },
      scales: type === "doughnut" ? {} : { y: { beginAtZero: true } }
    }
  });
}

function monthlyTrend() {
  const labels = [];
  const values = [];
  const now = new Date();
  for (let i = 5; i >= 0; i--) {
    const date = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = date.toISOString().slice(0, 7);
    labels.push(date.toLocaleString("en-IN", { month: "short" }));
    values.push(sum(state.expenses.filter((expense) => expense.date.startsWith(key))));
  }
  return { labels, values };
}

function categoryChartData() {
  const totals = totalsByCategory(state.expenses);
  return { labels: categories, values: categories.map((category) => totals[category] || 0), backgroundColor: palette };
}

function weeklyChartData() {
  const now = new Date();
  const month = now.toISOString().slice(0, 7);
  const values = [0, 0, 0, 0, 0];
  state.expenses.filter((expense) => expense.date.startsWith(month)).forEach((expense) => {
    const day = Number(expense.date.slice(8, 10));
    values[Math.min(4, Math.floor((day - 1) / 7))] += expense.amount;
  });
  return { labels: ["Week 1", "Week 2", "Week 3", "Week 4", "Week 5"], values };
}

function openExpenseModal(id) {
  const expense = state.expenses.find((item) => item.id === id);
  $("#modalTitle").textContent = expense ? "Edit Expense" : "Add Expense";
  $("#expenseId").value = expense?.id || "";
  $("#expenseName").value = expense?.name || "";
  $("#expenseCategory").value = expense?.category || "Food";
  $("#expenseAmount").value = expense?.amount || "";
  $("#expenseDate").value = expense?.date || todayOffset(0);
  $("#expenseTags").value = expense?.tags?.join(", ") || "";
  $("#expenseNotes").value = expense?.notes || "";
  $("#expenseModal").showModal();
}

function closeExpenseModal() {
  $("#expenseModal").close();
}

function saveExpense(event) {
  event.preventDefault();
  const id = $("#expenseId").value || crypto.randomUUID();
  const expense = {
    id,
    name: $("#expenseName").value.trim(),
    category: $("#expenseCategory").value,
    amount: Number($("#expenseAmount").value),
    date: $("#expenseDate").value,
    tags: $("#expenseTags").value.split(",").map((tag) => tag.trim()).filter(Boolean),
    notes: $("#expenseNotes").value.trim()
  };
  state.expenses = state.expenses.some((item) => item.id === id)
    ? state.expenses.map((item) => (item.id === id ? expense : item))
    : [expense, ...state.expenses];
  saveState();
  closeExpenseModal();
  applyRoute("expenses");
  render();
}

function deleteExpense(id) {
  if (!confirm("Delete this expense?")) return;
  state.expenses = state.expenses.filter((expense) => expense.id !== id);
  saveState();
  render();
}

function updateFilters() {
  filters = {
    search: $("#searchInput").value,
    category: $("#categoryFilter").value,
    from: $("#fromDate").value,
    to: $("#toDate").value,
    min: $("#minAmount").value,
    max: $("#maxAmount").value
  };
  renderExpenses();
}

function resetFilters() {
  ["searchInput", "categoryFilter", "fromDate", "toDate", "minAmount", "maxAmount"].forEach((id) => {
    $(`#${id}`).value = "";
  });
  updateFilters();
}

function saveBudgets() {
  state.budgets.monthly = Number($("#monthlyBudget").value || 0);
  document.querySelectorAll("[data-budget]").forEach((input) => {
    state.budgets.categories[input.dataset.budget] = Number(input.value || 0);
  });
  saveState();
  render();
}

function addRecurringExpense() {
  const name = prompt("Recurring expense name");
  if (!name) return;
  const amount = Number(prompt("Amount") || 0);
  if (!amount) return;
  state.recurring.push({ id: crypto.randomUUID(), name, category: "Bills", amount, day: new Date().getDate() });
  saveState();
  renderRecurring();
}

function toggleTheme() {
  state.darkMode = !state.darkMode;
  document.body.classList.toggle("dark", state.darkMode);
  $("#themeToggle").textContent = state.darkMode ? "Light mode" : "Dark mode";
  saveState();
  if (activePage === "dashboard") renderCharts();
}

function exportCsv() {
  download("expenses.csv", toCsv(filteredExpenses()), "text/csv;charset=utf-8");
}

function exportExcel() {
  const html = `<table>${document.querySelector("table").innerHTML}</table>`;
  download("expenses.xls", html, "application/vnd.ms-excel");
}

function exportPdf() {
  const doc = new jspdf.jsPDF();
  doc.text("SpendWise Expense Report", 14, 16);
  doc.autoTable({
    startY: 24,
    head: [["Name", "Category", "Amount", "Date", "Tags", "Notes"]],
    body: filteredExpenses().map((e) => [e.name, e.category, money(e.amount), e.date, e.tags.join(", "), e.notes])
  });
  doc.save("expenses.pdf");
}

function importCsv(event) {
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    const rows = parseCsv(reader.result);
    const imported = rows.slice(1).map((row) => ({
      id: crypto.randomUUID(),
      name: row[0] || "Imported expense",
      category: categories.includes(row[1]) ? row[1] : "Others",
      amount: Number(row[2] || 0),
      date: row[3] || todayOffset(0),
      tags: (row[4] || "").split("|").filter(Boolean),
      notes: row[5] || ""
    })).filter((expense) => expense.amount > 0);
    state.expenses = [...imported, ...state.expenses];
    saveState();
    render();
    event.target.value = "";
  };
  reader.readAsText(file);
}

function toCsv(items) {
  const rows = [["Name", "Category", "Amount", "Date", "Tags", "Notes"], ...items.map((e) => [e.name, e.category, e.amount, e.date, e.tags.join("|"), e.notes])];
  return rows.map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(",")).join("\n");
}

function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    const next = text[i + 1];
    if (char === '"' && quoted && next === '"') {
      cell += char;
      i++;
    } else if (char === '"') {
      quoted = !quoted;
    } else if (char === "," && !quoted) {
      row.push(cell);
      cell = "";
    } else if ((char === "\n" || char === "\r") && !quoted) {
      if (cell || row.length) rows.push([...row, cell]);
      row = [];
      cell = "";
      if (char === "\r" && next === "\n") i++;
    } else {
      cell += char;
    }
  }
  if (cell || row.length) rows.push([...row, cell]);
  return rows;
}

function buildInsight(monthItems, categoryTotals, monthTotal) {
  if (!state.expenses.length) return "Add expenses to unlock insights.";
  const top = Object.entries(categoryTotals).sort((a, b) => b[1] - a[1])[0];
  if (state.budgets.monthly && monthTotal > state.budgets.monthly) return "You are over budget this month. Review flexible spending first.";
  if (state.budgets.monthly && monthTotal > state.budgets.monthly * 0.8) return "You have crossed 80% of the monthly budget. Slow down discretionary purchases.";
  if (top) return `${top[0]} is leading your spend. Set a weekly cap to stay in control.`;
  return "Your spending is steady. Keep logging small cash expenses too.";
}

function alertFor(label, used, budget) {
  const ratio = used / budget;
  if (ratio >= 1) return `<div class="alert danger">${label} exceeded: ${money(used)} used of ${money(budget)}.</div>`;
  if (ratio >= 0.8) return `<div class="alert">${label} is above 80%: ${money(used)} used of ${money(budget)}.</div>`;
  return "";
}

function setProgress(element, ratio) {
  const percent = Math.min(100, Math.round(ratio * 100));
  element.style.width = `${percent}%`;
  element.style.background = ratio >= 1 ? "var(--danger)" : ratio >= 0.8 ? "var(--warning)" : "var(--success)";
}

function totalsByCategory(items) {
  return items.reduce((totals, expense) => {
    totals[expense.category] = (totals[expense.category] || 0) + expense.amount;
    return totals;
  }, {});
}

function sum(items) {
  return items.reduce((total, expense) => total + Number(expense.amount || 0), 0);
}

function plural(count, word) {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

function formatDate(value) {
  return new Date(`${value}T00:00:00`).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" }[char]));
}

window.addEventListener("DOMContentLoaded", init);
