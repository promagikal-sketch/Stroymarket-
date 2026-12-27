const DEFAULT_CATALOG_CSV = "https://docs.google.com/spreadsheets/d/e/2PACX-1vScsmFZCDQ3IH5FxWXow8FyqDseuvj9YJuPxRNECK4IScS_YerIX4wHYCPm_1TqLhrRgXekpdY4l4XW/pub?gid=2096435079&single=true&output=csv";
const DEFAULT_OBJECTS_CSV = "https://docs.google.com/spreadsheets/d/e/2PACX-1vScsmFZCDQ3IH5FxWXow8FyqDseuvj9YJuPxRNECK4IScS_YerlX4wHYCPm_1TqLhrRgXeKpdY4l4XW/pub?gid=101116422&single=true&output=csv";
const DEFAULT_WEBHOOK_URL = "https://hook.eu1.make.com/hf77qz3xvpmbvwb43u3xzy8bcf47nyrn";

const CATEGORIES_17 = [
  { name: "Кровля и фасад", icon: "🏠", cfg: "roof" },
  { name: "Металлопрокат", icon: "🔩", cfg: "metal" },
  { name: "Бетон и ЖБИ", icon: "🏗️", cfg: "concrete" },
  { name: "Пиломатериалы", icon: "🪵", cfg: "wood" },
  { name: "Двери и окна", icon: "🚪", cfg: "doors" },
  { name: "Общестроительные материалы", icon: "🧱" },
  { name: "Сухие смеси и штукатурки", icon: "🪣" },
  { name: "Гипсокартон и комплектующие", icon: "📐" },
  { name: "Утеплитель и изоляция", icon: "🧶" },
  { name: "Лакокрасочные материалы", icon: "🎨" },
  { name: "Сантехника и отопление", icon: "🚰" },
  { name: "Электрика и освещение", icon: "⚡" },
  { name: "Напольные покрытия и плитка", icon: "🔲" },
  { name: "Инструмент и расходники", icon: "🛠️" },
  { name: "Крепеж и метизы", icon: "⚙️" },
  { name: "Хозтовары и СИЗ", icon: "🧤" },
  { name: "Спецтехника и вывоз мусора", icon: "🚛", cfg: "machinery" }
];

function safeJSON(key, fallback) {
  try {
    const val = localStorage.getItem(key);
    return val ? JSON.parse(val) : fallback;
  } catch (e) {
    return fallback;
  }
}

let state = {
  catalogUrl: localStorage.getItem("sm_cat_url") || DEFAULT_CATALOG_CSV,
  objectsUrl: localStorage.getItem("sm_obj_url") || DEFAULT_OBJECTS_CSV,
  webhookUrl: localStorage.getItem("sm_webhook_url") || DEFAULT_WEBHOOK_URL,
  catalog: safeJSON("sm_catalog_cache", []),
  objects: safeJSON("sm_objects_cache", []),
  activeObjId: "",
  browseMode: false,
  pendingItem: null,
  cart: safeJSON("sm_cart", []),
  orders: safeJSON("sm_orders", []),
  currentCategory: null,
  currentSubcat: "Все",
  cfgContext: null,
  diag: "Ожидание..."
};

function showToast(msg) {
  const t = document.getElementById("toast");
  if (!t) return;
  t.textContent = msg;
  t.style.display = "block";
  clearTimeout(window._toastTimer);
  window._toastTimer = setTimeout(() => { t.style.display = "none"; }, 2500);
}

function cleanCatName(raw) {
  return String(raw || "").replace(/^\d+[\.\)\-\s]+/, "").trim();
}

function normStr(s) {
  return cleanCatName(s).toLowerCase().replace(/ё/g, "е");
}

function parseCSV(text) {
  const firstLine = (text.split(/\r?\n/)[0] || "");
  const sep = (firstLine.split(";").length > firstLine.split(",").length) ? ";" : ",";
  const rows = [];
  let row = [], cur = "", inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i], next = text[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') { cur += '"'; i++; }
      else if (ch === '"') inQuotes = false;
      else cur += ch;
    } else {
      if (ch === '"') inQuotes = true;
      else if (ch === sep) { row.push(cur.trim()); cur = ""; }
      else if (ch === "\n" || (ch === "\r" && next === "\n")) {
        if (ch === "\r") i++;
        row.push(cur.trim());
        if (row.some(c => c !== "")) rows.push(row);
        row = []; cur = "";
      } else cur += ch;
    }
  }
  if (cur !== "" || row.length) {
    row.push(cur.trim());
    if (row.some(c => c !== "")) rows.push(row);
  }
  return rows;
}

async function fetchCSVReliable(url) {
  const sep = url.includes("?") ? "&" : "?";
  const freshUrl = url + sep + "_t=" + Date.now();
  const attempts = [
    async () => {
      const r = await fetch(freshUrl);
      if (!r.ok) throw new Error("HTTP " + r.status);
      return await r.text();
    },
    async () => {
      const r = await fetch("https://api.allorigins.win/get?url=" + encodeURIComponent(freshUrl));
      if (!r.ok) throw new Error("Proxy HTTP " + r.status);
      const j = await r.json();
      return j.contents || "";
    },
    async () => {
      const r = await fetch("https://corsproxy.io/?" + encodeURIComponent(freshUrl));
      if (!r.ok) throw new Error("CORSProxy HTTP " + r.status);
      return await r.text();
    }
  ];
  for (const fn of attempts) {
    try {
      const txt = await fn();
      if (txt && !txt.trim().startsWith("<!DOCTYPE") && !txt.trim().startsWith("<html") && txt.includes("\n")) {
        return txt;
      }
    } catch (e) {}
  }
  throw new Error("Ошибка сети / CORS");
}

async function syncAllData(silent = false) {
  const counterEl = document.getElementById("catalogCounter");
  if (counterEl) counterEl.textContent = "Обновление... ↻";
  let diagParts = [];

  try {
    const catText = await fetchCSVReliable(state.catalogUrl);
    const rows = parseCSV(catText);
    const parsed = rows.slice(1).filter(r => r[3] && r[3].trim()).map(r => ({
      id: (r[0] || "").trim(),
      category: cleanCatName(r[1]) || "Прочее",
      subcat: (r[2] || "Основное").trim(),
      name: r[3].trim(),
      unit: (r[4] || "шт.").trim()
    }));
    if (parsed.length) {
      state.catalog = parsed;
      localStorage.setItem("sm_catalog_cache", JSON.stringify(parsed));
    }
    diagParts.push("Каталог: " + parsed.length + " поз.");
  } catch (e) {
    diagParts.push("Каталог (кэш): " + state.catalog.length + " поз.");
  }

  try {
    const objText = await fetchCSVReliable(state.objectsUrl);
    const rows = parseCSV(objText);
    const remoteObjs = rows.slice(1).filter(r => r[0] && r[1]).map(r => ({
      id: r[0].trim(),
      name: r[1].trim(),
      foreman: (r[2] || "Не указан").trim(),
      status: (r[3] || "В работе").trim(),
      dateOpen: (r[4] || "").trim()
    }));
    const localOnly = state.objects.filter(o => o.isLocal && !remoteObjs.some(ro => ro.id === o.id));
    state.objects = [...remoteObjs, ...localOnly];
    localStorage.setItem("sm_objects_cache", JSON.stringify(state.objects));
    diagParts.push("Объектов: " + state.objects.length);
  } catch (e) {
    diagParts.push("Объектов (кэш): " + state.objects.length);
  }

  state.diag = diagParts.join(" | ");
  const diagBox = document.getElementById("diagBox");
  if (diagBox) diagBox.textContent = state.diag;

  renderAll();
  if (!silent) showToast("✅ " + state.diag);
}

function getActiveObject() {
  return state.objects.find(o => o.id === state.activeObjId) || null;
}

function goHomeMenu() {
  state.currentCategory = null;
  switchTab("menu");
}

function enterObjectForOrder(objId) {
  state.activeObjId = objId;
  state.browseMode = false;
  state.currentCategory = null;
  switchTab("catalog");
  const obj = getActiveObject();
  if (obj) showToast("🏗 Выбран: " + obj.name);
}

function enterBrowseMode() {
  state.activeObjId = "";
  state.browseMode = true;
  state.currentCategory = null;
  switchTab("catalog");
  showToast("👁 Режим просмотра справочника");
}

function switchTab(tabName) {
  document.querySelectorAll(".section").forEach(s => s.classList.remove("active"));
  const target = document.getElementById("sec-" + tabName);
  if (target) target.classList.add("active");

  document.querySelectorAll(".nav-btn").forEach(b => {
    b.classList.toggle("active", b.dataset.tab === tabName);
  });
  renderAll();
}

function renderAll() {
  const counterEl = document.getElementById("catalogCounter");
  if (counterEl) counterEl.textContent = state.catalog.length + " поз. ↻";

  updateTopStatusBar();
  renderMenuObjects();
  renderCategoriesOrItems();
  renderCart();
  renderOrdersPage();
  renderArchivePage();
  updateCartBadge();
}

function updateTopStatusBar() {
  const bar = document.getElementById("topStatusBar");
  const txt = document.getElementById("topStatusText");
  const act = document.getElementById("topStatusAction");
  if (!bar || !txt || !act) return;

  const obj = getActiveObject();
  if (obj) {
    bar.style.display = "flex";
    txt.className = "status-text";
    txt.textContent = "🏗 " + obj.id + " • " + obj.name;
    act.textContent = "Сменить";
    act.onclick = goHomeMenu;
  } else if (state.browseMode) {
    bar.style.display = "flex";
    txt.className = "status-text browse";
    txt.textContent = "👁 Режим просмотра (объект не выбран)";
    act.textContent = "Выбрать объект";
    act.onclick = goHomeMenu;
  } else {
    bar.style.display = "none";
  }
}

function renderMenuObjects() {
  const list = document.getElementById("menuObjectsList");
  if (!list) return;
  const activeObjs = state.objects.filter(o => o.status !== "Закрыт");
  if (!activeObjs.length) {
    list.innerHTML = '<div class="card-box" style="text-align:center;color:var(--muted);">Активных объектов пока нет. Создайте первый объект выше.</div>';
    return;
  }
  list.innerHTML = activeObjs.map(o => {
    const objOrdersCount = state.orders.filter(ord => ord.objectId === o.id).length;
    const isSel = o.id === state.activeObjId;
    return `<div class="obj-card ${isSel ? "selected" : ""}" onclick="enterObjectForOrder('${o.id}')">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;margin-bottom:6px;">
        <div style="font-weight:800;font-size:15px;">${o.id} • ${o.name}</div>
        <span class="badge-status">${o.status}</span>
      </div>
      <div style="font-size:12px;color:var(--muted);margin-bottom:8px;">Прораб: <b style="color:var(--text);">${o.foreman}</b> • Заявок: ${objOrdersCount}</div>
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <span style="color:var(--primary);font-size:12px;font-weight:700;">Выбрать для закупки →</span>
        <button class="status-action" onclick="event.stopPropagation();openObjectDetail('${o.id}')">Карточка</button>
      </div>
    </div>`;
  }).join("");
}

function openObjectDetail(objId) {
  const obj = state.objects.find(o => o.id === objId);
  if (!obj) return;
  const body = document.getElementById("objDetailBody");
  document.getElementById("objDetailTitle").textContent = obj.id + " • Паспорт объекта";
  const objOrders = state.orders.filter(ord => ord.objectId === obj.id);

  let ordersHtml = objOrders.length
    ? objOrders.map(ord => `<div class="card-box" style="padding:10px;margin-bottom:8px;">
        <div style="display:flex;justify-content:space-between;font-size:12px;font-weight:700;margin-bottom:4px;">
          <span>${ord.id} (${ord.date})</span>
          <span style="color:#4ade80;">${ord.items.length} поз.</span>
        </div>
        <div style="font-size:12px;color:var(--muted);">${ord.items.map(i => `• ${i.name} — ${i.qty} ${i.unit}`).join("<br>")}</div>
      </div>`).join("")
    : '<div style="font-size:12px;color:var(--muted);margin-bottom:10px;">По этому объекту заявок пока не отправлено.</div>';

  body.innerHTML = `
    <div class="card-box">
      <div style="font-size:16px;font-weight:800;margin-bottom:4px;">${obj.name}</div>
      <div style="font-size:13px;color:var(--muted);">Прораб: <b style="color:var(--text);">${obj.foreman}</b></div>
      <div style="font-size:12px;color:var(--muted);margin-top:4px;">Статус: <b>${obj.status}</b> ${obj.dateOpen ? "• Открыт: " + obj.dateOpen : ""}</div>
    </div>
    <button class="btn-primary" style="margin-bottom:8px;" onclick="closeModal('objDetailModal');enterObjectForOrder('${obj.id}')">🧱 Закупить материалы на объект</button>
    <button class="btn-secondary" style="margin-bottom:14px;" onclick="toggleObjectArchive('${obj.id}')">${obj.status === "Закрыт" ? "♻️ Вернуть в работу" : "📦 Закрыть объект в архив"}</button>
    <div style="font-size:14px;font-weight:800;margin-bottom:8px;">Заявки по объекту (${objOrders.length})</div>
    ${ordersHtml}
  `;
  openModal("objDetailModal");
}

function toggleObjectArchive(objId) {
  const obj = state.objects.find(o => o.id === objId);
  if (!obj) return;
  obj.status = obj.status === "Закрыт" ? "В работе" : "Закрыт";
  if (obj.status === "Закрыт" && state.activeObjId === objId) state.activeObjId = "";
  localStorage.setItem("sm_objects_cache", JSON.stringify(state.objects));
  closeModal("objDetailModal");
  renderAll();
  showToast(obj.status === "Закрыт" ? "Объект перенесён в архив" : "Объект возвращён в работу");
}

function renderCategoriesOrItems() {
  const qEl = document.getElementById("searchInput");
  const grid = document.getElementById("categoriesGrid");
  const list = document.getElementById("itemsList");
  const hdr = document.getElementById("catHeader");
  const pills = document.getElementById("subcatPills");
  if (!qEl || !grid || !list) return;

  const q = qEl.value.trim().toLowerCase();

  if (q.length >= 2) {
    grid.style.display = "none";
    hdr.style.display = "none";
    pills.style.display = "none";
    const found = state.catalog.filter(i => i.name.toLowerCase().includes(q) || i.subcat.toLowerCase().includes(q));
    list.innerHTML = found.length
      ? found.map(item => renderItemCard(item)).join("")
      : '<div class="card-box" style="text-align:center;color:var(--muted);">По запросу ничего не найдено</div>';
    return;
  }

  if (!state.currentCategory) {
    hdr.style.display = "none";
    pills.style.display = "none";
    list.innerHTML = "";
    grid.style.display = "grid";

    const knownNorms = CATEGORIES_17.map(c => normStr(c.name));
    const extraCats = [...new Set(state.catalog.map(i => i.category).filter(c => !knownNorms.includes(normStr(c))))];
    const allCats = [
      ...CATEGORIES_17,
      ...extraCats.map(name => ({ name, icon: "📦", cfg: "" }))
    ];

    grid.innerHTML = allCats.map(c => {
      const cnt = state.catalog.filter(i => normStr(i.category) === normStr(c.name)).length;
      const escName = c.name.replace(/'/g, "\\'");
      return `<div class="cat-card ${cnt > 0 ? "has-items" : ""}" onclick="openCategory('${escName}', '${c.cfg || ""}')">
        <div class="cat-icon">${c.icon}</div>
        <div class="cat-title">${c.name}</div>
        <div class="cat-meta">${cnt > 0 ? cnt + " поз. в базе" : (c.cfg ? "Умный конфигуратор" : "Раздел каталога")}</div>
      </div>`;
    }).join("");
    return;
  }

  grid.style.display = "none";
  hdr.style.display = "block";
  document.getElementById("currentCatTitle").textContent = state.currentCategory.name;

  const catItems = state.catalog.filter(i => normStr(i.category) === normStr(state.currentCategory.name));
  const subcats = ["Все", ...new Set(catItems.map(i => i.subcat).filter(Boolean))];
  pills.style.display = subcats.length > 1 ? "flex" : "none";
  pills.innerHTML = subcats.map(s => {
    const escS = s.replace(/'/g, "\\'");
    return `<button class="pill ${state.currentSubcat === s ? "active" : ""}" onclick="setSubcat('${escS}')">${s}</button>`;
  }).join("");

  let html = "";
  if (state.currentCategory.cfg) {
    html += `<div class="card-box" style="border-color:rgba(234,88,12,0.6);display:flex;justify-content:space-between;align-items:center;gap:10px;">
      <div>
        <div style="font-weight:800;font-size:14px;">⚡ Умный конфигуратор</div>
        <div style="font-size:12px;color:var(--muted);">Точный расчёт размеров, марок или техники</div>
      </div>
      <button class="add-btn" onclick="openConfigurator('${state.currentCategory.cfg}')">Открыть</button>
    </div>`;
  }

  const filtered = state.currentSubcat === "Все" ? catItems : catItems.filter(i => i.subcat === state.currentSubcat);
  html += filtered.length
    ? filtered.map(item => renderItemCard(item)).join("")
    : (!state.currentCategory.cfg ? '<div class="card-box" style="text-align:center;color:var(--muted);">Позиции для этой категории скоро появятся в таблице</div>' : "");
  list.innerHTML = html;
}

function getCartQtyForItem(name) {
  if (!state.activeObjId) return 0;
  const found = state.cart.find(c => c.objectId === state.activeObjId && c.name === name);
  return found ? found.qty : 0;
}

function renderItemCard(item) {
  const safeName = item.name.replace(/'/g, "\\'");
  const safeCat = item.category.replace(/'/g, "\\'");
  const inCartQty = getCartQtyForItem(item.name);
  const btnClass = inCartQty > 0 ? "add-btn in-cart" : "add-btn";
  const btnLabel = inCartQty > 0 ? `✓ В корзине (${inCartQty} ${item.unit})` : "+ В корзину";

  return `<div class="item-card">
    <div class="item-info">
      <div class="item-name">${item.name}</div>
      <div class="item-sub">${item.subcat} • ед. изм: <b>${item.unit}</b></div>
    </div>
    <button class="${btnClass}" onclick="requestAddToCart('${safeCat}', '${safeName}', 1, '${item.unit}')">${btnLabel}</button>
  </div>`;
}

function openCategory(name, cfg) {
  state.currentCategory = { name, cfg };
  state.currentSubcat = "Все";
  renderCategoriesOrItems();
}

function backToCategories() {
  state.currentCategory = null;
  renderCategoriesOrItems();
}

function setSubcat(s) {
  state.currentSubcat = s;
  renderCategoriesOrItems();
}

function handleSearch() {
  renderCategoriesOrItems();
}

function requestAddToCart(category, name, qty, unit) {
  if (!state.activeObjId) {
    state.pendingItem = { category, name, qty, unit };
    openPickObjectModal();
    return;
  }
  commitAddToCart(state.activeObjId, category, name, qty, unit);
}

function openPickObjectModal() {
  const list = document.getElementById("pickObjList");
  const activeObjs = state.objects.filter(o => o.status !== "Закрыт");
  if (!activeObjs.length) {
    list.innerHTML = '<div style="font-size:13px;color:var(--muted);margin-bottom:10px;">Нет активных объектов. Создайте объект ниже.</div>';
  } else {
    list.innerHTML = activeObjs.map(o => `
      <div class="obj-card" style="padding:11px;margin-bottom:8px;" onclick="confirmPickObject('${o.id}')">
        <div style="font-weight:800;font-size:14px;">${o.id} • ${o.name}</div>
        <div style="font-size:12px;color:var(--muted);">Прораб: ${o.foreman}</div>
      </div>
    `).join("");
  }
  openModal("pickObjModal");
}

function confirmPickObject(objId) {
  state.activeObjId = objId;
  state.browseMode = false;
  closeModal("pickObjModal");
  if (state.pendingItem) {
    const p = state.pendingItem;
    state.pendingItem = null;
    commitAddToCart(objId, p.category, p.name, p.qty, p.unit);
  }
  renderAll();
}

function commitAddToCart(objId, category, name, qty, unit) {
  const existing = state.cart.find(c => c.objectId === objId && c.name === name);
  if (existing) {
    existing.qty = +(existing.qty + qty).toFixed(2);
  } else {
    state.cart.push({ objectId: objId, category, name, qty, unit });
  }
  localStorage.setItem("sm_cart", JSON.stringify(state.cart));
  renderCategoriesOrItems();
  updateCartBadge();
  showToast("✓ В корзине: " + name);
}

function updateCartBadge() {
  const badge = document.getElementById("cartBadge");
  if (!badge) return;
  const items = state.activeObjId ? state.cart.filter(c => c.objectId === state.activeObjId) : state.cart;
  badge.style.display = items.length ? "inline-block" : "none";
  badge.textContent = items.length;
}

function renderCart() {
  const titleEl = document.getElementById("cartObjTitle");
  const foremanEl = document.getElementById("cartObjForeman");
  const container = document.getElementById("cartItemsContainer");
  const footer = document.getElementById("cartFooter");
  if (!container) return;

  const obj = getActiveObject();
  if (!obj) {
    titleEl.textContent = "Объект не выбран";
    foremanEl.textContent = "Выберите стройку в главном меню";
    container.innerHTML = '<div class="card-box" style="text-align:center;color:var(--muted);">Сначала выберите объект в <b>🏠 Меню</b>, чтобы оформить заявку.</div>';
    footer.style.display = "none";
    return;
  }

  titleEl.textContent = obj.id + " • " + obj.name;
  foremanEl.textContent = "Ответственный прораб: " + obj.foreman;

  const objCart = state.cart.filter(c => c.objectId === obj.id);
  if (!objCart.length) {
    container.innerHTML = '<div class="card-box" style="text-align:center;color:var(--muted);">Корзина для этого объекта пока пуста</div>';
    footer.style.display = "none";
    return;
  }

  footer.style.display = "block";
  container.innerHTML = objCart.map((item, idx) => `
    <div class="item-card">
      <div class="item-info">
        <div class="item-name">${item.name}</div>
        <div class="item-sub">${item.category} • <b>${item.unit}</b></div>
      </div>
      <div style="display:flex;align-items:center;gap:6px;">
        <button class="qty-btn" onclick="changeCartQty('${obj.id}', ${idx}, -1)">−</button>
        <span style="font-weight:800;min-width:26px;text-align:center;">${item.qty}</span>
        <button class="qty-btn" onclick="changeCartQty('${obj.id}', ${idx}, 1)">+</button>
      </div>
    </div>
  `).join("");
}

function changeCartQty(objId, idx, delta) {
  const objCart = state.cart.filter(c => c.objectId === objId);
  const target = objCart[idx];
  if (!target) return;
  target.qty = +(target.qty + delta).toFixed(2);
  if (target.qty <= 0) {
    state.cart = state.cart.filter(c => c !== target);
  }
  localStorage.setItem("sm_cart", JSON.stringify(state.cart));
  renderAll();
}

function getFormattedDate() {
  const d = new Date();
  const pad = n => String(n).padStart(2, "0");
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

async function submitOrder() {
  const obj = getActiveObject();
  if (!obj) { showToast("Выберите объект!"); return; }
  const objCart = state.cart.filter(c => c.objectId === obj.id);
  if (!objCart.length) { showToast("Корзина пуста"); return; }

  const btn = document.getElementById("sendOrderBtn");
  btn.disabled = true;
  btn.textContent = "⏳ Отправка заявки...";

  const orderId = "ORD-" + Math.floor(1000 + Math.random() * 9000);
  const nowStr = getFormattedDate();
  const note = (document.getElementById("orderNote").value || "").trim();

  const rows = objCart.map((item, i) => ({
    row_id: `${orderId}-${i + 1}`,
    date: nowStr,
    object_id: obj.id,
    object_address: obj.name,
    foreman: obj.foreman,
    category: item.category,
    product: note ? `${item.name} [Прим: ${note}]` : item.name,
    quantity: item.qty,
    unit: item.unit,
    status: "Новая",
    unit_price: 0,
    total_sum: 0
  }));

  const payload = {
    event: "new_order",
    order_id: orderId,
    date: nowStr,
    object: { id: obj.id, name: obj.name, foreman: obj.foreman },
    note,
    rows
  };

  try {
    if (state.webhookUrl) {
      await fetch(state.webhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
    }
    state.orders.unshift({
      id: orderId,
      date: nowStr,
      objectId: obj.id,
      objectName: obj.name,
      foreman: obj.foreman,
      note,
      items: objCart
    });
    localStorage.setItem("sm_orders", JSON.stringify(state.orders));
    state.cart = state.cart.filter(c => c.objectId !== obj.id);
    localStorage.setItem("sm_cart", JSON.stringify(state.cart));
    document.getElementById("orderNote").value = "";
    showToast("✅ Заявка " + orderId + " отправлена!");
    switchTab("orders");
  } catch (e) {
    showToast("⚠️ Ошибка отправки в Make.com");
  } finally {
    btn.disabled = false;
    btn.textContent = "🚀 Отправить заявку в снабжение";
  }
}

function copyOrderText() {
  const obj = getActiveObject();
  if (!obj) return;
  const objCart = state.cart.filter(c => c.objectId === obj.id);
  if (!objCart.length) return;
  const note = (document.getElementById("orderNote").value || "").trim();
  const lines = [
    `🏗 ЗАЯВКА НА СНАБЖЕНИЕ`,
    `Объект: ${obj.id} • ${obj.name}`,
    `Прораб: ${obj.foreman}`,
    `Дата: ${getFormattedDate()}`,
    `---`,
    ...objCart.map((c, idx) => `${idx + 1}. ${c.name} — ${c.qty} ${c.unit}`)
  ];
  if (note) lines.push(`---\nКомментарий: ${note}`);
  navigator.clipboard.writeText(lines.join("\n")).then(() => showToast("📋 Скопировано в буфер"));
}

function renderOrdersPage() {
  const list = document.getElementById("ordersList");
  if (!list) return;
  if (!state.orders.length) {
    list.innerHTML = '<div class="card-box" style="text-align:center;color:var(--muted);">История отправленных заявок пока пуста</div>';
    return;
  }
  list.innerHTML = state.orders.map(o => `
    <div class="card-box">
      <div style="display:flex;justify-content:space-between;margin-bottom:4px;">
        <span style="font-weight:800;color:var(--primary);">${o.id}</span>
        <span style="font-size:12px;color:var(--muted);">${o.date}</span>
      </div>
      <div style="font-weight:700;font-size:14px;margin-bottom:4px;">${o.objectId || o.objId || (o.rows && o.rows[0] && o.rows[0].object_id) || "OBJ-001"} • ${o.objectName || o.objName || o.objectAddress || (o.rows && o.rows[0] && o.rows[0].object_address) || "Объект"}</div>
      <div style="font-size:12px;color:var(--muted);margin-bottom:6px;">Прораб: ${o.foreman || (o.rows && o.rows[0] && o.rows[0].foreman) || "Не указан"}</div>
      <div style="font-size:13px;line-height:1.45;">${o.items.map(i => `• ${i.name} — <b>${i.qty} ${i.unit}</b>`).join("<br>")}</div>
    </div>
  `).join("");
}

function renderArchivePage() {
  const list = document.getElementById("archiveList");
  if (!list) return;
  const closed = state.objects.filter(o => o.status === "Закрыт");
  if (!closed.length) {
    list.innerHTML = '<div class="card-box" style="text-align:center;color:var(--muted);">Закрытых объектов в архиве нет</div>';
    return;
  }
  list.innerHTML = closed.map(o => `
    <div class="obj-card" onclick="openObjectDetail('${o.id}')">
      <div style="font-weight:800;font-size:14px;">${o.id} • ${o.name}</div>
      <div style="font-size:12px;color:var(--muted);margin-top:4px;">Прораб: ${o.foreman} • Статус: Закрыт</div>
    </div>
  `).join("");
}

async function createNewObject() {
  const name = (document.getElementById("newObjName").value || "").trim();
  const foreman = (document.getElementById("newObjForeman").value || "").trim();
  if (!name || !foreman) {
    showToast("Заполните адрес и прораба");
    return;
  }
  const nextNum = state.objects.length + 1;
  const newId = "OBJ-" + String(nextNum).padStart(3, "0");
  const dateOpen = getFormattedDate().split(" ")[0];
  const newObj = { id: newId, name, foreman, status: "В работе", dateOpen, isLocal: true };

  state.objects.unshift(newObj);
  localStorage.setItem("sm_objects_cache", JSON.stringify(state.objects));
  document.getElementById("newObjName").value = "";
  document.getElementById("newObjForeman").value = "";
  closeModal("newObjModal");

  if (state.webhookUrl) {
    fetch(state.webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ event: "new_object", object: newObj })
    }).catch(() => {});
  }

  if (state.pendingItem) {
    confirmPickObject(newId);
  } else {
    enterObjectForOrder(newId);
  }
}

function openConfigurator(type) {
  state.cfgContext = type;
  const body = document.getElementById("cfgBody");
  const titles = {
    roof: "Профлист / Металлочерепица",
    metal: "Металлопрокат",
    concrete: "Бетон и раствор",
    wood: "Пиломатериалы",
    doors: "Двери и окна",
    machinery: "Спецтехника и вывоз мусора"
  };
  document.getElementById("cfgTitle").textContent = titles[type] || "Конфигуратор";

  if (type === "roof") {
    body.innerHTML = `
      <div class="field"><label>Профиль / Тип</label><select id="c_type"><option>Профнастил ПК-20</option><option>Профнастил С-8</option><option>Профнастил Н-44</option><option>Металлочерепица Монтеррей</option></select></div>
      <div class="field"><label>Толщина и покрытие (RAL)</label><input id="c_spec" value="0.45 мм, RAL 7024 (графит матовый)"></div>
      <div class="field"><label>Длина листа (м) и кол-во листов</label><div style="display:flex;gap:8px;"><input id="c_len" type="number" step="0.1" value="2.5"><input id="c_qty" type="number" value="10"></div></div>`;
  } else if (type === "metal") {
    body.innerHTML = `
      <div class="field"><label>Вид проката</label><select id="c_type"><option>Арматура А500С</option><option>Труба профильная</option><option>Уголок равнополочный</option><option>Швеллер / Двутавр</option><option>Лист г/к</option></select></div>
      <div class="field"><label>Сечение / Диаметр</label><input id="c_spec" placeholder="Например: Ø12 мм или 40х20х2 мм"></div>
      <div class="field"><label>Количество и ед. изм.</label><div style="display:flex;gap:8px;"><input id="c_qty" type="number" value="60"><select id="c_unit"><option value="м.п.">м.п.</option><option value="т">т</option><option value="шт.">шт.</option></select></div></div>`;
  } else if (type === "concrete") {
    body.innerHTML = `
      <div class="field"><label>Марка бетона / раствора</label><select id="c_type"><option>Бетон В15 (М200) П3/П4</option><option>Бетон В20 (М250) П3/П4</option><option>Бетон В25 (М300) П3/П4</option><option>Бетон В30 (М400) П4</option><option>Раствор кладочный М150</option></select></div>
      <div class="field"><label>Подача / Миксер</label><input id="c_spec" value="Автобетоносмеситель, лоток 3м"></div>
      <div class="field"><label>Объем (м³)</label><input id="c_qty" type="number" step="0.5" value="7"></div>`;
  } else if (type === "wood") {
    body.innerHTML = `
      <div class="field"><label>Вид пиломатериала</label><select id="c_type"><option>Доска обрезная</option><option>Брус строительный</option><option>Рейка монтажная</option><option>ОСБ-3 (OSB) плита</option></select></div>
      <div class="field"><label>Сечение и длина</label><input id="c_spec" placeholder="Например: 50х150х4500 мм (сосна)"></div>
      <div class="field"><label>Количество и ед. изм.</label><div style="display:flex;gap:8px;"><input id="c_qty" type="number" step="0.1" value="2"><select id="c_unit"><option value="м³">м³</option><option value="шт.">шт.</option><option value="лист">лист</option></select></div></div>`;
  } else if (type === "doors") {
    body.innerHTML = `
      <div class="field"><label>Тип изделия</label><select id="c_type"><option>Дверь межкомнатная (комплект)</option><option>Дверь входная металлическая</option><option>Окно ПВХ (энергосберегающее)</option></select></div>
      <div class="field"><label>Размер (ШхВ), открывание, фурнитура</label><input id="c_spec" placeholder="Например: 900х2000 мм, левая, добор 400 мм, черная фурнитура"></div>
      <div class="field"><label>Количество (компл.)</label><input id="c_qty" type="number" value="1"></div>`;
  } else {
    body.innerHTML = `
      <div class="field"><label>Техника / Услуга</label><select id="c_type"><option>Вывоз строймусора (КамАЗ / ЗИЛ)</option><option>Экскаватор-погрузчик (JCB)</option><option>Автокран 25т</option><option>Манипулятор (доставка/разгрузка)</option></select></div>
      <div class="field"><label>Условия (смена / ходка)</label><input id="c_spec" placeholder="Например: 1 ходка с погрузкой грузчиками"></div>
      <div class="field"><label>Количество (рейсов / часов)</label><input id="c_qty" type="number" value="1"></div>`;
  }
  openModal("configModal");
}

function addConfiguredItem() {
  const t = state.cfgContext;
  const type = document.getElementById("c_type").value;
  const spec = document.getElementById("c_spec").value.trim();
  const qty = parseFloat(document.getElementById("c_qty").value) || 1;
  let name = `${type}${spec ? " (" + spec + ")" : ""}`;
  let unit = "шт.";
  if (t === "roof") {
    const len = parseFloat(document.getElementById("c_len").value) || 1;
    name = `${type}, L=${len}м (${qty} лист.) ${spec}`;
    unit = "лист";
  } else if (t === "concrete") unit = "м³";
  else if (t === "doors") unit = "компл.";
  else if (t === "machinery") unit = "рейс/ч";
  else if (document.getElementById("c_unit")) unit = document.getElementById("c_unit").value;

  const catName = state.currentCategory ? state.currentCategory.name : "Спецпозиция";
  closeModal("configModal");
  requestAddToCart(catName, name, qty, unit);
}

function openSettings() {
  document.getElementById("setWebhookUrl").value = state.webhookUrl;
  document.getElementById("setCatalogUrl").value = state.catalogUrl;
  document.getElementById("setObjectsUrl").value = state.objectsUrl;
  document.getElementById("diagBox").textContent = state.diag;
  openModal("settingsModal");
}

function saveSettings() {
  state.webhookUrl = document.getElementById("setWebhookUrl").value.trim() || DEFAULT_WEBHOOK_URL;
  state.catalogUrl = document.getElementById("setCatalogUrl").value.trim() || DEFAULT_CATALOG_CSV;
  state.objectsUrl = document.getElementById("setObjectsUrl").value.trim() || DEFAULT_OBJECTS_CSV;
  localStorage.setItem("sm_webhook_url", state.webhookUrl);
  localStorage.setItem("sm_cat_url", state.catalogUrl);
  localStorage.setItem("sm_obj_url", state.objectsUrl);
  closeModal("settingsModal");
  syncAllData(false);
}

function forceResetCache() {
  localStorage.removeItem("sm_catalog_cache");
  localStorage.removeItem("sm_objects_cache");
  localStorage.removeItem("sm_cat_url");
  localStorage.removeItem("sm_obj_url");
  state.catalog = [];
  state.objects = [];
  state.catalogUrl = DEFAULT_CATALOG_CSV;
  state.objectsUrl = DEFAULT_OBJECTS_CSV;
  closeModal("settingsModal");
  syncAllData(false);
}

function openModal(id) {
  const el = document.getElementById(id);
  if (el) el.classList.add("open");
}

function closeModal(id) {
  const el = document.getElementById(id);
  if (el) el.classList.remove("open");
}

document.addEventListener("DOMContentLoaded", () => {
  if (window.Telegram && window.Telegram.WebApp) {
    window.Telegram.WebApp.ready();
    window.Telegram.WebApp.expand();
  }
  renderAll();
  syncAllData(true);
});
