const DEFAULT_CONFIG = {
  webhookUrl: "https://hook.eu1.make.com/hf77qz3xvpmbvwb43u3xzy8bcf47nyrn",
  catalogUrl: "https://docs.google.com/spreadsheets/d/e/2PACX-1vScsmFZCDQ3IH5FxWXow8FyqDseuvj9YJuPxRNECK4lScS_YerlX4wHYCPm_1TqLhrRgXeKpdY4l4XW/pub?gid=2096435079&single=true&output=csv",
  objectsUrl: "https://docs.google.com/spreadsheets/d/e/2PACX-1vScsmFZCDQ3IH5FxWXow8FyqDseuvj9YJuPxRNECK4lScS_YerlX4wHYCPm_1TqLhrRgXeKpdY4l4XW/pub?gid=101116422&single=true&output=csv"
};

const STORAGE_KEYS = {
  config: "sm_config_v7",
  objects: "sm_objects_v7",
  catalog: "sm_catalog_v7",
  activeObjId: "sm_active_obj_v7",
  carts: "sm_carts_v7",
  orders: "sm_orders_v7"
};

let state = {
  config: { ...DEFAULT_CONFIG },
  objects: [],
  catalog: [],
  activeObjId: null,
  carts: {},
  orders: [],
  selectedCategory: null,
  selectedSubcat: "Все",
  pendingItem: null,
  currentDoorMode: null,
  doorForm: {},
  syncStatus: "Ожидание..."
};

const tg = window.Telegram && window.Telegram.WebApp ? window.Telegram.WebApp : null;

function haptic(type = "light") {
  try {
    if (tg && tg.HapticFeedback) {
      if (type === "success" || type === "error" || type === "warning") {
        tg.HapticFeedback.notificationOccurred(type);
      } else if (type === "select") {
        tg.HapticFeedback.selectionChanged();
      } else {
        tg.HapticFeedback.impactOccurred(type);
      }
    }
  } catch (e) {}
}

function showToast(msg) {
  const el = document.getElementById("toast");
  if (!el) return;
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(window._toastTimer);
  window._toastTimer = setTimeout(() => el.classList.remove("show"), 2400);
}

function loadState() {
  try {
    const savedCfg = JSON.parse(localStorage.getItem(STORAGE_KEYS.config) || "null");
    if (savedCfg) state.config = { ...DEFAULT_CONFIG, ...savedCfg };
    state.objects = JSON.parse(localStorage.getItem(STORAGE_KEYS.objects) || "[]");
    state.catalog = JSON.parse(localStorage.getItem(STORAGE_KEYS.catalog) || "[]");
    state.activeObjId = localStorage.getItem(STORAGE_KEYS.activeObjId) || null;
    state.carts = JSON.parse(localStorage.getItem(STORAGE_KEYS.carts) || "{}");
    state.orders = JSON.parse(localStorage.getItem(STORAGE_KEYS.orders) || "[]");
  } catch (e) {
    console.error("Ошибка чтения localStorage:", e);
  }
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEYS.config, JSON.stringify(state.config));
    localStorage.setItem(STORAGE_KEYS.objects, JSON.stringify(state.objects));
    localStorage.setItem(STORAGE_KEYS.catalog, JSON.stringify(state.catalog));
    if (state.activeObjId) {
      localStorage.setItem(STORAGE_KEYS.activeObjId, state.activeObjId);
    } else {
      localStorage.removeItem(STORAGE_KEYS.activeObjId);
    }
    localStorage.setItem(STORAGE_KEYS.carts, JSON.stringify(state.carts));
    localStorage.setItem(STORAGE_KEYS.orders, JSON.stringify(state.orders));
  } catch (e) {
    console.error("Ошибка записи localStorage:", e);
  }
}

function escapeHtml(str) {
  return String(str == null ? "" : str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function cleanCategoryName(raw) {
  let s = String(raw || "").trim();
  s = s.replace(/^[0-9\s.\-–—)_:]+/, "").trim();
  if (!s) return "Прочее";
  if (/двер|окн/i.test(s)) return "Двери";
  return s;
}

function getCategoryStyle(catName) {
  const name = String(catName || "").toLowerCase();
  if (name.includes("двер")) {
    return { icon: "🚪", bg: "rgba(249, 115, 22, 0.16)", border: "rgba(249, 115, 22, 0.48)", accent: "#fdba74" };
  }
  if (name.includes("кровл") || name.includes("фасад")) {
    return { icon: "🏠", bg: "rgba(239, 68, 68, 0.14)", border: "rgba(239, 68, 68, 0.42)", accent: "#fca5a5" };
  }
  if (name.includes("металл")) {
    return { icon: "⚙️", bg: "rgba(100, 116, 139, 0.18)", border: "rgba(148, 163, 184, 0.42)", accent: "#cbd5e1" };
  }
  if (name.includes("бетон") || name.includes("жби")) {
    return { icon: "🏗️", bg: "rgba(148, 163, 184, 0.15)", border: "rgba(148, 163, 184, 0.40)", accent: "#e2e8f0" };
  }
  if (name.includes("пило")) {
    return { icon: "🪵", bg: "rgba(217, 119, 6, 0.16)", border: "rgba(217, 119, 6, 0.45)", accent: "#fcd34d" };
  }
  if (name.includes("общестро")) {
    return { icon: "🧱", bg: "rgba(234, 88, 12, 0.16)", border: "rgba(234, 88, 12, 0.45)", accent: "#fdba74" };
  }
  if (name.includes("сух") || name.includes("смес") || name.includes("штукатур")) {
    return { icon: "🪣", bg: "rgba(234, 179, 8, 0.14)", border: "rgba(234, 179, 8, 0.42)", accent: "#fde047" };
  }
  if (name.includes("гипсокартон")) {
    return { icon: "📐", bg: "rgba(34, 197, 94, 0.14)", border: "rgba(34, 197, 94, 0.42)", accent: "#86efac" };
  }
  if (name.includes("утеплит") || name.includes("изоляц")) {
    return { icon: "🧶", bg: "rgba(236, 72, 153, 0.14)", border: "rgba(236, 72, 153, 0.42)", accent: "#f9a8d4" };
  }
  if (name.includes("лакокрас") || name.includes("краск")) {
    return { icon: "🎨", bg: "rgba(168, 85, 247, 0.15)", border: "rgba(168, 85, 247, 0.44)", accent: "#d8b4fe" };
  }
  if (name.includes("сантех") || name.includes("отоплен")) {
    return { icon: "🚰", bg: "rgba(14, 165, 233, 0.15)", border: "rgba(14, 165, 233, 0.45)", accent: "#7dd3fc" };
  }
  if (name.includes("электр") || name.includes("освещ")) {
    return { icon: "⚡", bg: "rgba(250, 204, 21, 0.15)", border: "rgba(250, 204, 21, 0.45)", accent: "#fef08a" };
  }
  if (name.includes("наполь") || name.includes("плитк")) {
    return { icon: "🟦", bg: "rgba(6, 182, 212, 0.15)", border: "rgba(6, 182, 212, 0.44)", accent: "#67e8f9" };
  }
  if (name.includes("инструмент") || name.includes("расходник")) {
    return { icon: "🛠️", bg: "rgba(244, 63, 94, 0.14)", border: "rgba(244, 63, 94, 0.42)", accent: "#fda4af" };
  }
  if (name.includes("крепеж") || name.includes("метиз")) {
    return { icon: "🔩", bg: "rgba(99, 102, 241, 0.15)", border: "rgba(99, 102, 241, 0.44)", accent: "#a5b4fc" };
  }
  if (name.includes("хоз") || name.includes("сиз")) {
    return { icon: "🧤", bg: "rgba(16, 185, 129, 0.15)", border: "rgba(16, 185, 129, 0.44)", accent: "#6ee7b7" };
  }
  return { icon: "📦", bg: "rgba(59, 130, 246, 0.14)", border: "rgba(59, 130, 246, 0.42)", accent: "#93c5fd" };
}

function isValidCsvText(text) {
  if (!text || typeof text !== "string") return false;
  const trimmed = text.trim();
  if (trimmed.length < 5) return false;
  const lower = trimmed.slice(0, 600).toLowerCase();
  if (
    lower.includes("<!doctype") ||
    lower.includes("<html") ||
    lower.includes("<script") ||
    lower.includes("function(") ||
    lower.includes("window.")
  ) {
    return false;
  }
  return true;
}

function parseCSV(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ",") {
        row.push(cell.trim());
        cell = "";
      } else if (ch === "\r" && next === "\n") {
        row.push(cell.trim());
        rows.push(row);
        row = [];
        cell = "";
        i++;
      } else if (ch === "\n" || ch === "\r") {
        row.push(cell.trim());
        rows.push(row);
        row = [];
        cell = "";
      } else {
        cell += ch;
      }
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell.trim());
    rows.push(row);
  }
  return rows.filter(r => r.some(c => c !== ""));
}

async function fetchCsvWithFallback(url) {
  if (!url) throw new Error("Пустая ссылка CSV");
  const sep = url.includes("?") ? "&" : "?";
  const bustedUrl = `${url}${sep}_t=${Date.now()}`;

  const gateways = [
    { name: "Direct", target: bustedUrl, jsonWrap: false },
    { name: "AllOrigins", target: `https://api.allorigins.win/get?url=${encodeURIComponent(bustedUrl)}`, jsonWrap: true },
    { name: "CorsProxy", target: `https://corsproxy.io/?${encodeURIComponent(bustedUrl)}`, jsonWrap: false }
  ];

  let lastErr = null;
  for (const gw of gateways) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 9000);
      const res = await fetch(gw.target, { signal: controller.signal, cache: "no-store" });
      clearTimeout(timer);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);

      let csvText = "";
      if (gw.jsonWrap) {
        const data = await res.json();
        csvText = data && data.contents ? data.contents : "";
      } else {
        csvText = await res.text();
      }

      if (!isValidCsvText(csvText)) {
        throw new Error("Получен HTML вместо CSV");
      }
      return { text: csvText, via: gw.name };
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr || new Error("Не удалось загрузить CSV");
}

function parseCatalogRows(rows) {
  if (!rows || rows.length === 0) return [];
  const items = [];

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const colA = (r[0] || "").trim();
    const colB = (r[1] || "").trim();
    const colC = (r[2] || "").trim();
    const colD = (r[3] || "").trim();
    const colE = (r[4] || "").trim();

    if (/^id\s*товара$/i.test(colA) || /^наименование\s*товара$/i.test(colD)) {
      continue;
    }

    const name = colD;
    if (!name || name.length > 200) continue;
    if (/окно\s*пвх/i.test(name)) continue;

    const category = cleanCategoryName(colB);
    const subcat = colC && colC !== name ? colC : "";
    const unit = colE || "шт.";
    const itemId = colA || `prd_${i}`;

    items.push({
      id: `${itemId}_${i}`,
      sku: colA,
      category,
      subcat,
      name,
      unit
    });
  }
  return items;
}

function parseObjectsRows(rows) {
  if (!rows || rows.length === 0) return [];
  const startIdx = rows[0] && /объект|адрес|прораб|статус|назван|id/i.test(rows[0].join(" ")) ? 1 : 0;
  const list = [];

  for (let i = startIdx; i < rows.length; i++) {
    const r = rows[i];
    const id = (r[0] || `obj_${i}`).trim();
    const name = (r[1] || r[0] || "").trim();
    const foreman = (r[2] || "Не указан").trim();
    const statusRaw = (r[3] || "Активен").trim().toLowerCase();
    const isArchived = statusRaw.includes("архив") || statusRaw.includes("закрыт");

    if (!name || name.length > 160) continue;
    list.push({
      id: id || `obj_${i}`,
      name,
      foreman,
      archived: isArchived
    });
  }
  return list;
}

async function syncAllData(silent = true) {
  const counterEl = document.getElementById("catalogCounter");
  if (counterEl) counterEl.textContent = "⏳ Синхрон...";

  let catOk = false;
  let objOk = false;
  let viaName = "";
  let lastErrorMsg = "";

  try {
    const catRes = await fetchCsvWithFallback(state.config.catalogUrl);
    const parsedCatalog = parseCatalogRows(parseCSV(catRes.text));
    if (parsedCatalog.length > 0) {
      state.catalog = parsedCatalog;
      catOk = true;
      viaName = catRes.via;
    }
  } catch (err) {
    lastErrorMsg = `Каталог: ${err.message}`;
    console.warn("Ошибка загрузки каталога:", err);
  }

  try {
    const objRes = await fetchCsvWithFallback(state.config.objectsUrl);
    const parsedObjects = parseObjectsRows(parseCSV(objRes.text));
    if (parsedObjects.length > 0) {
      const localCustom = state.objects.filter(o => String(o.id).startsWith("local_"));
      const merged = [...parsedObjects];
      localCustom.forEach(lc => {
        if (!merged.some(m => m.name.toLowerCase() === lc.name.toLowerCase())) {
          merged.unshift(lc);
        }
      });
      state.objects = merged;
      objOk = true;
      if (!viaName) viaName = objRes.via;
    }
  } catch (err) {
    if (!lastErrorMsg) lastErrorMsg = `Объекты: ${err.message}`;
    console.warn("Ошибка загрузки объектов:", err);
  }

  if (catOk || objOk) {
    state.syncStatus = `OK (${viaName}): ${state.catalog.length} поз., ${state.objects.length} объ.` + (lastErrorMsg ? ` (${lastErrorMsg})` : "");
    saveState();
    renderAll();
    if (!silent) {
      haptic("success");
      showToast(`База обновлена: ${state.catalog.length} поз.`);
    }
  } else {
    state.syncStatus = `Ошибка: ${lastErrorMsg || "Нет связи с CSV"}`;
    if (counterEl) {
      counterEl.textContent = state.catalog.length ? `${state.catalog.length} поз. (кэш)` : "⚠️ Нет CSV";
    }
    if (!silent) {
      haptic("error");
      showToast("Ошибка CSV — проверь ссылки в ⚙️");
    }
  }
}

function getActiveObject() {
  if (!state.activeObjId) return null;
  return state.objects.find(o => o.id === state.activeObjId) || null;
}

function getActiveCart() {
  if (!state.activeObjId) return [];
  if (!state.carts[state.activeObjId]) state.carts[state.activeObjId] = [];
  return state.carts[state.activeObjId];
}

function updateTopStatus() {
  const statusEl = document.getElementById("activeStatusText");
  const actionBtn = document.getElementById("statusActionBtn");
  const counterEl = document.getElementById("catalogCounter");
  const activeObj = getActiveObject();

  if (counterEl) {
    counterEl.textContent = state.catalog.length ? `${state.catalog.length} поз.` : "Каталог";
  }

  if (activeObj) {
    statusEl.className = "status-text active-obj";
    statusEl.textContent = `✅ ${activeObj.name}`;
    actionBtn.textContent = "Сменить";
  } else {
    statusEl.className = "status-text browse";
    statusEl.textContent = "👁 Режим просмотра (объект не выбран)";
    actionBtn.textContent = "Выбрать";
  }

  const cart = getActiveCart();
  const totalCount = cart.reduce((sum, item) => sum + (Number(item.qty) || 1), 0);
  const badge = document.getElementById("cartBadge");
  if (badge) {
    if (totalCount > 0) {
      badge.style.display = "flex";
      badge.textContent = totalCount;
    } else {
      badge.style.display = "none";
    }
  }
}

function switchTab(tabName) {
  haptic("select");

  if (tabName === "catalog") {
    state.selectedCategory = null;
    state.selectedSubcat = "Все";
    const searchEl = document.getElementById("searchInput");
    if (searchEl) searchEl.value = "";
  }

  document.querySelectorAll(".section").forEach(sec => sec.classList.remove("active"));
  const targetSec = document.getElementById(`sec-${tabName}`);
  if (targetSec) targetSec.classList.add("active");

  document.querySelectorAll(".nav-btn").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.tab === tabName);
  });

  if (tabName === "menu") renderObjectsMenu();
  if (tabName === "catalog") renderCatalog();
  if (tabName === "cart") renderCart();
  if (tabName === "orders") renderOrders();
  if (tabName === "archive") renderArchive();
}

function goMainMenu() {
  switchTab("menu");
}

function selectObject(objId, goToCatalog = false) {
  haptic("medium");
  state.activeObjId = objId;
  saveState();
  updateTopStatus();
  renderObjectsMenu();

  const obj = getActiveObject();
  if (obj) {
    showToast(`Активен: ${obj.name}`);
  }
  if (goToCatalog) {
    switchTab("catalog");
  }
}

function renderObjectsMenu() {
  const listEl = document.getElementById("menuObjectsList");
  if (!listEl) return;

  const activeList = state.objects.filter(o => !o.archived);
  if (activeList.length === 0) {
    listEl.innerHTML = `<div class="empty-state">Список объектов пока пуст.<br>Нажмите <b>«＋ Создать новый объект»</b> сверху или проверьте ссылку CSV в настройках ⚙️.</div>`;
    return;
  }

  listEl.innerHTML = activeList.map(obj => {
    const isSelected = obj.id === state.activeObjId;

    return `
      <div class="obj-card ${isSelected ? "selected" : ""}"
           ontouchstart="this.classList.add('pressed')"
           ontouchend="this.classList.remove('pressed')"
           ontouchcancel="this.classList.remove('pressed')"
           onclick="selectObject('${escapeHtml(obj.id)}', false)">
        <div class="obj-card-top">
          <div>
            <div class="obj-name">🏗 ${escapeHtml(obj.name)}</div>
            <div class="obj-foreman">👷 Прораб: ${escapeHtml(obj.foreman)}</div>
          </div>
          ${isSelected ? `<span class="obj-badge-active">✓ Активен</span>` : ""}
        </div>
      </div>
    `;
  }).join("");
}

function toggleArchiveObject(objId) {
  const obj = state.objects.find(o => o.id === objId);
  if (!obj) return;
  obj.archived = !obj.archived;
  if (obj.archived && state.activeObjId === obj.id) {
    state.activeObjId = null;
  }
  saveState();
  closeModal("objDetailModal");
  renderAll();
  showToast(obj.archived ? "Объект перенесён в архив" : "Объект восстановлен");
}

async function createNewObject() {
  const nameInput = document.getElementById("newObjName");
  const foremanInput = document.getElementById("newObjForeman");
  const name = (nameInput.value || "").trim();
  const foreman = (foremanInput.value || "").trim();

  if (!name || !foreman) {
    haptic("error");
    showToast("Заполните название объекта и прораба");
    return;
  }

  const newObj = {
    id: `local_${Date.now()}`,
    name,
    foreman,
    archived: false
  };

  state.objects.unshift(newObj);
  state.activeObjId = newObj.id;
  saveState();

  nameInput.value = "";
  foremanInput.value = "";
  closeModal("newObjModal");
  renderAll();
  haptic("success");
  showToast(`Создан объект: ${name}`);

  if (state.config.webhookUrl) {
    try {
      await fetch(state.config.webhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          event: "new_object",
          timestamp: new Date().toISOString(),
          object: { id: newObj.id, name: newObj.name, foreman: newObj.foreman }
        })
      });
    } catch (e) {
      console.warn("Webhook new_object error:", e);
    }
  }

  switchTab("catalog");
}

function getAllCategories() {
  const map = new Map();
  map.set("Двери", { name: "Двери", count: 0 });

  state.catalog.forEach(item => {
    const cat = item.category || "Прочее";
    if (!map.has(cat)) {
      map.set(cat, { name: cat, count: 0 });
    }
    map.get(cat).count += 1;
  });

  return Array.from(map.values());
}

function openCategory(catName) {
  haptic("light");
  state.selectedCategory = catName;
  state.selectedSubcat = "Все";
  renderCatalog();
}

function backToCategories() {
  haptic("light");
  state.selectedCategory = null;
  state.selectedSubcat = "Все";
  const searchEl = document.getElementById("searchInput");
  if (searchEl) searchEl.value = "";
  renderCatalog();
}

function selectSubcat(sub) {
  haptic("select");
  state.selectedSubcat = sub;
  renderCatalog();
}

function renderCatalog() {
  const searchEl = document.getElementById("searchInput");
  const query = (searchEl ? searchEl.value : "").trim().toLowerCase();
  const catHeader = document.getElementById("catHeader");
  const subcatPills = document.getElementById("subcatPills");
  const catGrid = document.getElementById("categoriesGrid");
  const itemsList = document.getElementById("itemsList");

  const categories = getAllCategories();
  const backBtn = catHeader.querySelector(".pill");
  if (backBtn) backBtn.textContent = `← Все категории (${categories.length})`;

  if (query.length > 0) {
    catHeader.style.display = "none";
    subcatPills.style.display = "none";
    catGrid.style.display = "none";

    let html = "";
    if (/двер|входн|межкомнат|полотно|наличник|добор|технонова|бц-132|по-361/i.test(query)) {
      html += renderDoorSpecialCards();
    }

    const matched = state.catalog.filter(it =>
      it.name.toLowerCase().includes(query) ||
      it.category.toLowerCase().includes(query) ||
      (it.subcat && it.subcat.toLowerCase().includes(query))
    );

    if (matched.length === 0 && !html) {
      itemsList.innerHTML = `<div class="empty-state">По запросу «${escapeHtml(query)}» ничего не найдено</div>`;
      return;
    }

    html += matched.slice(0, 80).map(renderStandardItemCard).join("");
    itemsList.innerHTML = html;
    return;
  }

  if (!state.selectedCategory) {
    catHeader.style.display = "none";
    subcatPills.style.display = "none";
    itemsList.innerHTML = "";
    catGrid.style.display = "grid";

    catGrid.innerHTML = categories.map(c => {
      const st = getCategoryStyle(c.name);
      const countText = c.name === "Двери"
        ? `Входные, межкомнатные${c.count ? ` + ${c.count} поз.` : ""}`
        : `${c.count} поз.`;

      return `
        <div class="cat-card"
             style="--cat-bg:${st.bg}; --cat-border:${st.border}; --cat-accent:${st.accent};"
             onclick="openCategory('${escapeHtml(c.name)}')">
          <div class="cat-card-icon">${st.icon}</div>
          <div>
            <div class="cat-card-title">${escapeHtml(c.name)}</div>
            <div class="cat-card-count">${countText}</div>
          </div>
        </div>
      `;
    }).join("");
    return;
  }

  catGrid.style.display = "none";
  catHeader.style.display = "block";
  const st = getCategoryStyle(state.selectedCategory);
  document.getElementById("currentCatTitle").textContent = `${st.icon} ${state.selectedCategory}`;

  const catItems = state.catalog.filter(it => it.category === state.selectedCategory);
  const subcats = Array.from(new Set(catItems.map(i => i.subcat).filter(Boolean)));

  if (subcats.length > 0) {
    subcatPills.style.display = "flex";
    const allSubs = ["Все", ...subcats];
    subcatPills.innerHTML = allSubs.map(sub => `
      <button class="pill ${state.selectedSubcat === sub ? "active" : ""}" onclick="selectSubcat('${escapeHtml(sub)}')">${escapeHtml(sub)}</button>
    `).join("");
  } else {
    subcatPills.style.display = "none";
  }

  let html = "";
  if (state.selectedCategory === "Двери") {
    html += renderDoorSpecialCards();
  }

  const filteredItems = state.selectedSubcat === "Все"
    ? catItems
    : catItems.filter(i => i.subcat === state.selectedSubcat);

  html += filteredItems.map(renderStandardItemCard).join("");

  if (!html) {
    html = `<div class="empty-state">В этой категории пока нет позиций</div>`;
  }
  itemsList.innerHTML = html;
}

function getCartQtyByKey(key) {
  const cart = getActiveCart();
  return cart
    .filter(c => c.key === key)
    .reduce((sum, c) => sum + (Number(c.qty) || 1), 0);
}

function renderDoorSpecialCards() {
  const entranceCount = getActiveCart().filter(c => c.key && c.key.startsWith("door_entrance")).reduce((s, c) => s + c.qty, 0);
  const interiorCount = getActiveCart().filter(c => c.key && c.key.startsWith("door_interior")).reduce((s, c) => s + c.qty, 0);

  return `
    <div class="item-card door-special">
      <div class="item-top">
        <div>
          <div class="item-name">🚪 Входная дверь (3 модели поставщика)</div>
          <div class="item-meta">ТехноНова • БЦ-132 • ПО-361 Q • Размер блока • Открывание</div>
        </div>
      </div>
      <div class="item-controls">
        <button class="add-btn ${entranceCount > 0 ? "in-cart" : ""}" onclick="openDoorModal('entrance')">
          ${entranceCount > 0 ? `✓ В корзине (${entranceCount}) — Добавить ещё` : "Выбрать параметры →"}
        </button>
      </div>
    </div>

    <div class="item-card door-special">
      <div class="item-top">
        <div>
          <div class="item-name">🚪 Межкомнатная дверь (выбор комплектации)</div>
          <div class="item-meta">Полотно и цвет • Размер • Открывание • Наличники • Добор • Фурнитура</div>
        </div>
      </div>
      <div class="item-controls">
        <button class="add-btn ${interiorCount > 0 ? "in-cart" : ""}" onclick="openDoorModal('interior')">
          ${interiorCount > 0 ? `✓ В корзине (${interiorCount}) — Добавить ещё` : "Выбрать параметры →"}
        </button>
      </div>
    </div>
  `;
}

function renderStandardItemCard(item) {
  const inCartQty = getCartQtyByKey(item.id);
  const safeId = escapeHtml(item.id);

  return `
    <div class="item-card">
      <div class="item-top">
        <div>
          <div class="item-name">${escapeHtml(item.name)}</div>
          ${item.subcat ? `<div class="item-meta">${escapeHtml(item.subcat)}</div>` : ""}
        </div>
      </div>
      <div class="item-controls">
        <div class="qty-box">
          <button class="qty-btn" onclick="changeCardQty('${safeId}', -1)">−</button>
          <input type="number" id="qty_${safeId}" class="qty-input" value="1" min="1" step="1">
          <button class="qty-btn" onclick="changeCardQty('${safeId}', 1)">+</button>
          <span class="unit-tag">${escapeHtml(item.unit)}</span>
        </div>
        <button class="add-btn ${inCartQty > 0 ? "in-cart" : ""}" onclick="handleAddStandard('${safeId}')">
          ${inCartQty > 0 ? `✓ В корзине (${inCartQty})` : "+ В корзину"}
        </button>
      </div>
    </div>
  `;
}

function changeCardQty(itemId, delta) {
  haptic("light");
  const input = document.getElementById(`qty_${itemId}`);
  if (!input) return;
  let val = parseFloat(input.value) || 1;
  val = Math.max(1, val + delta);
  input.value = val;
}

function handleAddStandard(itemId) {
  const item = state.catalog.find(i => i.id === itemId);
  if (!item) return;
  const input = document.getElementById(`qty_${itemId}`);
  const qty = Math.max(1, parseFloat(input ? input.value : 1) || 1);

  const payload = {
    key: item.id,
    name: item.name,
    details: item.category,
    unit: item.unit,
    qty
  };

  if (!state.activeObjId) {
    openPickObjectModal(payload);
    return;
  }

  pushItemToCart(state.activeObjId, payload);
  if (input) input.value = 1;
  renderCatalog();
}

function openPickObjectModal(itemPayload) {
  haptic("warning");
  state.pendingItem = itemPayload;
  document.getElementById("pendingItemInfo").innerHTML = `Позиция: <b>${escapeHtml(itemPayload.name)}</b> (${itemPayload.qty} ${escapeHtml(itemPayload.unit)})`;

  const activeObjs = state.objects.filter(o => !o.archived);
  const listEl = document.getElementById("pickObjList");

  if (activeObjs.length === 0) {
    listEl.innerHTML = `<div class="empty-state" style="padding:16px;">Нет активных объектов. Создайте новый ниже.</div>`;
  } else {
    listEl.innerHTML = activeObjs.map(o => `
      <div class="obj-card" onclick="confirmPickObject('${escapeHtml(o.id)}')">
        <div class="obj-name">🏗 ${escapeHtml(o.name)}</div>
        <div class="obj-foreman">👷 ${escapeHtml(o.foreman)}</div>
      </div>
    `).join("");
  }

  openModal("pickObjModal");
}

function confirmPickObject(objId) {
  state.activeObjId = objId;
  saveState();
  closeModal("pickObjModal");
  if (state.pendingItem) {
    pushItemToCart(objId, state.pendingItem);
    state.pendingItem = null;
  }
  renderAll();
}

function pushItemToCart(objId, payload) {
  if (!state.carts[objId]) state.carts[objId] = [];
  const cart = state.carts[objId];
  const existing = cart.find(c => c.key === payload.key && c.name === payload.name && c.details === payload.details);

  if (existing) {
    existing.qty = Number(existing.qty) + Number(payload.qty);
  } else {
    cart.push({
      uid: `c_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      ...payload
    });
  }

  saveState();
  updateTopStatus();
  haptic("success");
  showToast(`Добавлено: ${payload.name}`);
}

const DOOR_OPTIONS = {
  entranceModels: [
    "Двері метал/метал ТехноНова сірий темний (Бюджет)",
    "Двері метал/мдф БЦ-132 Чорний муар / Венге (Стандарт)",
    "Двері мдф/мдф ПО-361 Q Оксид темний / Оксид світлий (Премиум)"
  ],
  entranceSizes: ["860 × 2050 мм", "960 × 2050 мм", "Свой нестандартный размер"],
  entranceOpenings: [
    { label: "Левая (петли слева)", short: "Левая" },
    { label: "Правая (петли справа)", short: "Правая" }
  ],

  interiorModelsAndColors: [
    "Гладкое ровное — Белый матовый",
    "Гладкое ровное — Белый кристал",
    "Гладкое ровное — Ясень светлый",
    "Гладкое ровное — Дуб серый / сонома",
    "Гладкое ровное — Дуб белый",
    "Гладкое ровное — Орех",
    "Гладкое ровное — Антрацит",
    "Гладкое ровное — Венге",
    "Сборное глухое с горизонтальными вставками — Белый матовый",
    "Сборное глухое с горизонтальными вставками — Ясень светлый",
    "Сборное глухое с горизонтальными вставками — Дуб серый / сонома",
    "Со вставками черного стекла — Белый матовый",
    "Со вставками черного стекла — Ясень светлый",
    "Со вставками черного стекла — Антрацит",
    "Со вставками матового стекла — Белый матовый",
    "Со вставками матового стекла — Ясень светлый",
    "Двустворчатое полуторное ровное глухое — Белый матовый",
    "Ввод модели и цвета вручную"
  ],
  interiorSizes: [
    "600×2000 мм",
    "700×2000 мм",
    "800×2000 мм",
    "900×2000 мм",
    "1200×2040 мм (полуторная)",
    "Нестандарт (ввести вручную)"
  ],
  interiorOpenings: ["Левая", "Правая"],
  casings: [
    "С одной стороны (2.5 шт.)",
    "С двух сторон (5 шт.)",
    "Без наличников"
  ],
  dobors: [
    "Без добора",
    "100 мм",
    "150 мм",
    "200 мм",
    "300 мм",
    "400 мм"
  ],
  hingesAndColors: [
    "Накладные (бабочки) — Черный мат",
    "Накладные (бабочки) — Хром",
    "Накладные (бабочки) — Графит",
    "Врезные карточные — Черный мат",
    "Врезные карточные — Хром",
    "Врезные карточные — Графит",
    "Скрытые — Черный мат",
    "Скрытые — Хром",
    "Скрытые — Графит"
  ],
  locks: [
    "Замок с язычком (межкомнатный)",
    "Замок под фиксатор WC",
    "Замок с ключом (под цилиндр)",
    "Магнитный замок"
  ],
  handles: [
    "В комплекте",
    "Без ручки"
  ]
};

function openDoorModal(mode) {
  haptic("light");
  state.currentDoorMode = mode;
  const titleEl = document.getElementById("cfgTitle");

  if (mode === "entrance") {
    titleEl.textContent = "🚪 Входная дверь (3 модели поставщика)";
    state.doorForm = {
      model: DOOR_OPTIONS.entranceModels[0],
      size: DOOR_OPTIONS.entranceSizes[0],
      customSize: "",
      opening: DOOR_OPTIONS.entranceOpenings[1].short,
      qty: 1
    };
  } else {
    titleEl.textContent = "🚪 Межкомнатная дверь (выбор комплектации)";
    state.doorForm = {
      modelColor: DOOR_OPTIONS.interiorModelsAndColors[0],
      customModelColor: "",
      size: DOOR_OPTIONS.interiorSizes[2],
      customSize: "",
      opening: DOOR_OPTIONS.interiorOpenings[0],
      casing: DOOR_OPTIONS.casings[1],
      dobor: DOOR_OPTIONS.dobors[0],
      hinges: DOOR_OPTIONS.hingesAndColors[3],
      lock: DOOR_OPTIONS.locks[0],
      handle: DOOR_OPTIONS.handles[0],
      qty: 1
    };
  }

  renderDoorForm();
  openModal("configModal");
}

function setDoorField(field, value) {
  haptic("select");
  state.doorForm[field] = value;
  renderDoorForm();
}

function renderSelectField(label, field, options) {
  const current = state.doorForm[field];
  return `
    <div class="field">
      <label>${label}</label>
      <select onchange="setDoorField('${field}', this.value)">
        ${options.map(opt => {
          const val = typeof opt === "object" ? opt.short : opt;
          const lbl = typeof opt === "object" ? opt.label : opt;
          return `<option value="${escapeHtml(val)}" ${current === val ? "selected" : ""}>${escapeHtml(lbl)}</option>`;
        }).join("")}
      </select>
    </div>
  `;
}

function renderDoorForm() {
  const bodyEl = document.getElementById("cfgBody");
  const f = state.doorForm;

  if (state.currentDoorMode === "entrance") {
    const previewSize = f.size === "Свой нестандартный размер"
      ? (f.customSize.trim() || "нестандарт")
      : f.size.replace(" × ", "x");
    const previewText = `Дверь входная ${f.model}, ${previewSize}, открывание: ${f.opening} — ${f.qty} компл.`;

    bodyEl.innerHTML = `
      ${renderSelectField("1. Модель двери (3 модели поставщика)", "model", DOOR_OPTIONS.entranceModels)}
      ${renderSelectField("2. Размер блока / полотна", "size", DOOR_OPTIONS.entranceSizes)}
      ${f.size === "Свой нестандартный размер" ? `
        <div class="field">
          <label>Укажите нестандартный размер (Ш×В мм)</label>
          <input type="text" value="${escapeHtml(f.customSize)}" oninput="state.doorForm.customSize=this.value; updateDoorPreview();" placeholder="Например: 1050×2100 мм">
        </div>
      ` : ""}
      ${renderSelectField("3. Сторона открывания (вид снаружи)", "opening", DOOR_OPTIONS.entranceOpenings)}

      <div class="field">
        <label>4. Количество (компл.)</label>
        <input type="number" min="1" value="${f.qty}" oninput="state.doorForm.qty=Math.max(1, parseInt(this.value)||1); updateDoorPreview();">
      </div>

      <div class="card-box" style="border-color:rgba(249,115,22,0.45); background:rgba(249,115,22,0.08);">
        <div style="font-size:11px; color:#fdba74; font-weight:700;">В заявке будет записано так:</div>
        <div id="entrancePreviewText" style="font-size:12px; font-weight:700; margin-top:4px; line-height:1.4;">${escapeHtml(previewText)}</div>
      </div>
    `;
  } else {
    bodyEl.innerHTML = `
      ${renderSelectField("1. Модель / Цвет полотна", "modelColor", DOOR_OPTIONS.interiorModelsAndColors)}
      ${f.modelColor === "Ввод модели и цвета вручную" ? `
        <div class="field">
          <label>Укажите модель и цвет полотна вручную</label>
          <input type="text" value="${escapeHtml(f.customModelColor)}" oninput="state.doorForm.customModelColor=this.value" placeholder="Например: Гладкое ровное — RAL 7016">
        </div>
      ` : ""}

      ${renderSelectField("2. Ширина × Высота полотна", "size", DOOR_OPTIONS.interiorSizes)}
      ${f.size === "Нестандарт (ввести вручную)" ? `
        <div class="field">
          <label>Укажите нестандартный размер (мм)</label>
          <input type="text" value="${escapeHtml(f.customSize)}" oninput="state.doorForm.customSize=this.value" placeholder="Например: 850×2100 мм">
        </div>
      ` : ""}

      ${renderSelectField("3. Сторона открывания", "opening", DOOR_OPTIONS.interiorOpenings)}
      ${renderSelectField("4. Наличники", "casing", DOOR_OPTIONS.casings)}
      ${renderSelectField("5. Доборная доска", "dobor", DOOR_OPTIONS.dobors)}
      ${renderSelectField("6. Петли и цвет фурнитуры", "hinges", DOOR_OPTIONS.hingesAndColors)}
      ${renderSelectField("7. Механизм замка", "lock", DOOR_OPTIONS.locks)}
      ${renderSelectField("8. Ручка на розетке", "handle", DOOR_OPTIONS.handles)}

      <div class="field">
        <label>9. Количество (компл.)</label>
        <input type="number" min="1" value="${f.qty}" oninput="state.doorForm.qty=Math.max(1, parseInt(this.value)||1)">
      </div>
    `;
  }
}

function updateDoorPreview() {
  const el = document.getElementById("entrancePreviewText");
  if (!el || state.currentDoorMode !== "entrance") return;
  const f = state.doorForm;
  const previewSize = f.size === "Свой нестандартный размер"
    ? (f.customSize.trim() || "нестандарт")
    : f.size.replace(" × ", "x");
  el.textContent = `Дверь входная ${f.model}, ${previewSize}, открывание: ${f.opening} — ${f.qty} компл.`;
}

function addConfiguredItem() {
  const f = state.doorForm;
  const qty = Math.max(1, parseInt(f.qty) || 1);
  let payload = null;

  if (state.currentDoorMode === "entrance") {
    const finalSize = f.size === "Свой нестандартный размер"
      ? (f.customSize.trim() || "нестандарт")
      : f.size.replace(" × ", "x");

    payload = {
      key: `door_entrance_${f.model}_${finalSize}_${f.opening}`,
      name: `Дверь входная ${f.model}, ${finalSize}, открывание: ${f.opening}`,
      details: `Входная дверь | Размер: ${finalSize} | Открывание: ${f.opening}`,
      unit: "компл.",
      qty
    };
  } else {
    const finalModelColor = f.modelColor === "Ввод модели и цвета вручную"
      ? (f.customModelColor.trim() || "Индивидуальное полотно")
      : f.modelColor;
    const finalSize = f.size === "Нестандарт (ввести вручную)"
      ? (f.customSize.trim() || "нестандарт")
      : f.size;

    payload = {
      key: `door_interior_${finalModelColor}_${finalSize}_${f.opening}_${f.casing}_${f.dobor}_${f.hinges}_${f.lock}_${f.handle}`,
      name: `Дверь межкомнатная ${finalModelColor}, ${finalSize}, открывание: ${f.opening}`,
      details: `Наличники: ${f.casing} | Добор: ${f.dobor} | Петли: ${f.hinges} | ${f.lock} | Ручка на розетке: ${f.handle}`,
      unit: "компл.",
      qty
    };
  }

  closeModal("configModal");

  if (!state.activeObjId) {
    openPickObjectModal(payload);
    return;
  }

  pushItemToCart(state.activeObjId, payload);
  renderCatalog();
}

function renderCart() {
  const objTitleEl = document.getElementById("cartObjTitle");
  const objForemanEl = document.getElementById("cartObjForeman");
  const containerEl = document.getElementById("cartItemsContainer");
  const footerEl = document.getElementById("cartFooter");

  const activeObj = getActiveObject();
  if (!activeObj) {
    objTitleEl.textContent = "Объект не выбран";
    objForemanEl.textContent = "Выберите объект в главном меню";
    containerEl.innerHTML = `<div class="empty-state">Сначала выберите строительный объект в разделе <b>«🏠 Меню»</b>.</div>`;
    footerEl.style.display = "none";
    return;
  }

  objTitleEl.textContent = `🏗 ${activeObj.name}`;
  objForemanEl.textContent = `👷 Прораб: ${activeObj.foreman}`;

  const cart = getActiveCart();
  if (cart.length === 0) {
    containerEl.innerHTML = `<div class="empty-state">Корзина для этого объекта пуста.<br>Перейдите в <b>«🧱 Каталог»</b> и добавьте нужные материалы.</div>`;
    footerEl.style.display = "none";
    return;
  }

  footerEl.style.display = "block";
  containerEl.innerHTML = cart.map((item, idx) => `
    <div class="cart-row">
      <div class="cart-row-info">
        <div class="cart-row-title">${idx + 1}. ${escapeHtml(item.name)}</div>
        <div class="cart-row-sub">${escapeHtml(item.details || "")}</div>
        <div style="margin-top:6px; display:flex; align-items:center; gap:8px;">
          <div class="qty-box">
            <button class="qty-btn" onclick="updateCartItemQty('${escapeHtml(item.uid)}', -1)">−</button>
            <input type="number" class="qty-input" value="${item.qty}" min="1" onchange="setCartItemQty('${escapeHtml(item.uid)}', this.value)">
            <button class="qty-btn" onclick="updateCartItemQty('${escapeHtml(item.uid)}', 1)">+</button>
            <span class="unit-tag">${escapeHtml(item.unit)}</span>
          </div>
        </div>
      </div>
      <button class="del-btn" onclick="removeCartItem('${escapeHtml(item.uid)}')" title="Удалить">✕</button>
    </div>
  `).join("");
}

function updateCartItemQty(uid, delta) {
  haptic("light");
  const cart = getActiveCart();
  const item = cart.find(c => c.uid === uid);
  if (!item) return;
  item.qty = Math.max(1, (Number(item.qty) || 1) + delta);
  saveState();
  updateTopStatus();
  renderCart();
}

function setCartItemQty(uid, val) {
  const cart = getActiveCart();
  const item = cart.find(c => c.uid === uid);
  if (!item) return;
  item.qty = Math.max(1, parseFloat(val) || 1);
  saveState();
  updateTopStatus();
  renderCart();
}

function removeCartItem(uid) {
  haptic("warning");
  if (!state.activeObjId) return;
  state.carts[state.activeObjId] = getActiveCart().filter(c => c.uid !== uid);
  saveState();
  updateTopStatus();
  renderCart();
  renderCatalog();
}

function buildOrderPlainText(obj, cart, note) {
  const lines = [
    `🏗 ЗАЯВКА В СНАБЖЕНИЕ — СтройМаркет`,
    `📍 Объект: ${obj.name}`,
    `👷 Прораб: ${obj.foreman}`,
    `📅 Дата: ${new Date().toLocaleString("ru-RU")}`,
    `——————————————`
  ];
  cart.forEach((it, idx) => {
    lines.push(`${idx + 1}. ${it.name} — ${it.qty} ${it.unit}`);
    if (it.details && it.details !== "Двери" && !it.details.startsWith("Входная дверь |")) {
      lines.push(`   ↳ ${it.details}`);
    }
  });
  if (note) {
    lines.push(`——————————————`);
    lines.push(`💬 Комментарий: ${note}`);
  }
  return lines.join("\n");
}

function copyOrderText() {
  const activeObj = getActiveObject();
  const cart = getActiveCart();
  if (!activeObj || cart.length === 0) return;
  const note = (document.getElementById("orderNote").value || "").trim();
  const text = buildOrderPlainText(activeObj, cart, note);

  navigator.clipboard.writeText(text).then(() => {
    haptic("success");
    showToast("Текст заявки скопирован");
  }).catch(() => {
    showToast("Не удалось скопировать");
  });
}

async function submitOrder() {
  const activeObj = getActiveObject();
  const cart = getActiveCart();
  if (!activeObj || cart.length === 0) return;

  const btn = document.getElementById("sendOrderBtn");
  const note = (document.getElementById("orderNote").value || "").trim();
  btn.disabled = true;
  btn.textContent = "⏳ Отправка заявки...";

  const orderRecord = {
    id: `ord_${Date.now()}`,
    date: new Date().toLocaleString("ru-RU"),
    objectId: activeObj.id,
    objectName: activeObj.name,
    foreman: activeObj.foreman,
    note,
    items: JSON.parse(JSON.stringify(cart)),
    status: "Отправлена"
  };

  try {
    if (state.config.webhookUrl) {
      const res = await fetch(state.config.webhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          event: "new_order",
          orderId: orderRecord.id,
          timestamp: new Date().toISOString(),
          object: {
            id: activeObj.id,
            name: activeObj.name,
            foreman: activeObj.foreman
          },
          note,
          items: orderRecord.items,
          formattedText: buildOrderPlainText(activeObj, cart, note)
        })
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
    }

    state.orders.unshift(orderRecord);
    state.carts[activeObj.id] = [];
    document.getElementById("orderNote").value = "";
    saveState();
    updateTopStatus();
    haptic("success");
    showToast("🚀 Заявка успешно отправлена!");
    switchTab("orders");
  } catch (err) {
    haptic("error");
    showToast("Ошибка отправки Webhook — проверь сеть");
  } finally {
    btn.disabled = false;
    btn.textContent = "🚀 Отправить заявку в снабжение";
  }
}

function renderOrders() {
  const listEl = document.getElementById("ordersList");
  if (!listEl) return;

  if (state.orders.length === 0) {
    listEl.innerHTML = `<div class="empty-state">Отправленных заявок пока нет.</div>`;
    return;
  }

  listEl.innerHTML = state.orders.map(ord => `
    <div class="card-box">
      <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
        <div style="font-size:14px; font-weight:800;">🏗 ${escapeHtml(ord.objectName)}</div>
        <span class="obj-badge-active">${escapeHtml(ord.status)}</span>
      </div>
      <div style="font-size:11px; color:var(--muted); margin-top:4px;">📅 ${escapeHtml(ord.date)} • 👷 ${escapeHtml(ord.foreman)}</div>
      <div style="margin-top:8px; padding-top:8px; border-top:1px solid var(--border); font-size:12px;">
        ${ord.items.map((it, i) => `<div style="margin-bottom:4px;">${i + 1}. <b>${escapeHtml(it.name)}</b> — ${it.qty} ${escapeHtml(it.unit)}</div>`).join("")}
      </div>
      ${ord.note ? `<div style="font-size:11px; color:#fdba74; margin-top:6px;">💬 ${escapeHtml(ord.note)}</div>` : ""}
    </div>
  `).join("");
}

function renderArchive() {
  const listEl = document.getElementById("archiveList");
  if (!listEl) return;

  const archived = state.objects.filter(o => o.archived);
  if (archived.length === 0) {
    listEl.innerHTML = `<div class="empty-state">В архиве пока нет закрытых объектов.</div>`;
    return;
  }

  listEl.innerHTML = archived.map(obj => `
    <div class="obj-card">
      <div class="obj-card-top">
        <div>
          <div class="obj-name">📦 ${escapeHtml(obj.name)}</div>
          <div class="obj-foreman">👷 Прораб: ${escapeHtml(obj.foreman)}</div>
        </div>
        <button class="obj-mini-btn" onclick="toggleArchiveObject('${escapeHtml(obj.id)}')">♻️ Вернуть</button>
      </div>
    </div>
  `).join("");
}

function openModal(id) {
  const el = document.getElementById(id);
  if (el) el.classList.add("open");
}

function closeModal(id) {
  const el = document.getElementById(id);
  if (el) el.classList.remove("open");
}

function openSettings() {
  haptic("light");
  document.getElementById("setWebhookUrl").value = state.config.webhookUrl || "";
  document.getElementById("setCatalogUrl").value = state.config.catalogUrl || "";
  document.getElementById("setObjectsUrl").value = state.config.objectsUrl || "";
  document.getElementById("diagBox").innerHTML = `
    <div><b>Статус синхронизации:</b> ${escapeHtml(state.syncStatus)}</div>
    <div style="margin-top:4px;"><b>В кэше:</b> ${state.catalog.length} товаров, ${state.objects.length} объектов</div>
  `;
  openModal("settingsModal");
}

function saveSettings() {
  state.config.webhookUrl = document.getElementById("setWebhookUrl").value.trim() || DEFAULT_CONFIG.webhookUrl;
  state.config.catalogUrl = document.getElementById("setCatalogUrl").value.trim() || DEFAULT_CONFIG.catalogUrl;
  state.config.objectsUrl = document.getElementById("setObjectsUrl").value.trim() || DEFAULT_CONFIG.objectsUrl;
  saveState();
  closeModal("settingsModal");
  syncAllData(false);
}

function forceResetCache() {
  haptic("warning");
  localStorage.removeItem(STORAGE_KEYS.catalog);
  localStorage.removeItem(STORAGE_KEYS.objects);
  state.catalog = [];
  state.objects = [];
  closeModal("settingsModal");
  renderAll();
  syncAllData(false);
}

function renderAll() {
  updateTopStatus();
  renderObjectsMenu();
  renderCatalog();
  renderCart();
  renderOrders();
  renderArchive();
}

document.addEventListener("DOMContentLoaded", () => {
  if (tg) {
    try {
      tg.ready();
      tg.expand();
      if (tg.setHeaderColor) tg.setHeaderColor("#0b1120");
      if (tg.setBackgroundColor) tg.setBackgroundColor("#0b1120");
    } catch (e) {}
  }

  loadState();
  renderAll();
  syncAllData(true);
});
