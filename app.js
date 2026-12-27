const DEFAULT_CONFIG = {
  catalogUrl: "https://docs.google.com/spreadsheets/d/e/2PACX-1vShZ8Y2_fF_s_0-7e1L7N9K1iF5gK7d4x3J0O_sV1u7T0W7vX1V6uK4O0y0i7J4G_j7D7a9Z/pub?gid=2096435079&single=true&output=csv",
  objectsUrl: "https://docs.google.com/spreadsheets/d/e/2PACX-1vShZ8Y2_fF_s_0-7e1L7N9K1iF5gK7d4x3J0O_sV1u7T0W7vX1V6uK4O0y0i7J4G_j7D7a9Z/pub?gid=101116422&single=true&output=csv",
  webhookUrl: "https://hook.eu1.make.com/hf77qz3xvpmbvwb43u3xzy8bcf47nyrn"
};

const STORAGE_KEYS = {
  config: "sm_cfg_v2",
  catalog: "sm_cat_v2",
  objects: "sm_obj_v2",
  activeObjId: "sm_active_obj_v2",
  carts: "sm_carts_v2",
  orders: "sm_orders_v2",
  archive: "sm_archive_v2"
};

const DOORS_CATEGORY_NAME = "🚪 Двери и окна";

const ENTRANCE_DOOR_MODELS = [
  "Двері метал/метал ТехноНова сірий темний (Бюджет)",
  "Двері метал/мдф БЦ-132 Чорний муар / Венге (Стандарт)",
  "Двері мдф/мдф ПО-361 Q Оксид темний / Оксид світлий (Премиум)"
];

const ENTRANCE_DOOR_SIZES = ["860×2050", "960×2050", "Свой нестандарт"];
const ENTRANCE_DOOR_OPENING = ["Левая", "Правая"];

const INTERIOR_DOOR_OPTIONS = {
  leafType: [
    "Гладкое ровное",
    "Сборное глухое с горизонтальными вставками",
    "Со вставками черного стекла",
    "Со вставками матового стекла",
    "Двустворчатое полуторное ровное глухое",
    "Свой вариант"
  ],
  color: [
    "Белый матовый",
    "Белый кристал",
    "Ясень светлый",
    "Дуб серый / сонома",
    "Дуб белый",
    "Орех",
    "Антрацит",
    "Венге",
    "Свой цвет"
  ],
  size: [
    "600×2000",
    "700×2000",
    "800×2000",
    "900×2000",
    "1200×2040",
    "Свой размер"
  ],
  opening: ["Левая", "Правая"],
  casing: ["С 2-х сторон", "С 1-й стороны", "Без наличников"],
  dobor: ["Без добора", "100 мм", "150 мм", "200 мм", "300 мм", "400 мм"],
  hinges: [
    "Накладные (бабочки) — Хром",
    "Накладные (бабочки) — Чёрный мат",
    "Накладные (бабочки) — Золото/Бронза",
    "Врезные — Хром",
    "Врезные — Чёрный мат",
    "Скрытые — Хром",
    "Скрытые — Чёрный мат"
  ],
  lock: ["С язычком (защёлка)", "С ключом (цилиндр)", "WC (сантехнический)", "Магнитный"],
  handle: ["На розетке — Чёрный мат", "На розетке — Хром/Никель", "На розетке — Графит", "На планке", "Без ручки"]
};

let state = {
  config: loadJson(STORAGE_KEYS.config, DEFAULT_CONFIG),
  catalog: loadJson(STORAGE_KEYS.catalog, []),
  objects: loadJson(STORAGE_KEYS.objects, []),
  activeObjId: localStorage.getItem(STORAGE_KEYS.activeObjId) || "",
  carts: loadJson(STORAGE_KEYS.carts, {}),
  orders: loadJson(STORAGE_KEYS.orders, []),
  archive: loadJson(STORAGE_KEYS.archive, []),
  currentCategory: null,
  currentSubcategory: "Все",
  pendingItem: null,
  doorFormType: null,
  doorFormState: {},
  lastSyncStatus: "Не синхронизировано",
  lastSyncSource: "—"
};

const tg = window.Telegram && window.Telegram.WebApp ? window.Telegram.WebApp : null;

function haptic(type = "light") {
  try {
    if (tg && tg.HapticFeedback) {
      if (type === "success" || type === "warning" || type === "error") {
        tg.HapticFeedback.notificationOccurred(type);
      } else {
        tg.HapticFeedback.impactOccurred(type);
      }
    }
  } catch (e) {}
}

function loadJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (e) {
    return fallback;
  }
}

function saveJson(key, val) {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch (e) {}
}

function showToast(msg) {
  const el = document.getElementById("toast");
  if (!el) return;
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(window.__toastTimer);
  window.__toastTimer = setTimeout(() => el.classList.remove("show"), 2600);
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function cleanCategoryName(raw) {
  return String(raw || "")
    .replace(/^\s*\d+[\.\)\-\:\s]*/u, "")
    .trim();
}

function sanitizeText(raw) {
  return String(raw || "")
    .replace(/конфигуратор/gi, "параметры")
    .trim();
}

/* ==================== НАДЁЖНЫЙ ЗАГРУЗЧИК CSV (ПРЯМОЙ + 2 CORS-ШЛЮЗА) ==================== */
async function fetchCsvWithFallback(url) {
  const cleanUrl = url.trim();
  const sep = cleanUrl.includes("?") ? "&" : "?";
  const bustedUrl = `${cleanUrl}${sep}_cb=${Date.now()}`;

  const gateways = [
    { name: "Прямой fetch", target: bustedUrl, mode: "raw" },
    { name: "AllOrigins", target: `https://api.allorigins.win/get?url=${encodeURIComponent(bustedUrl)}`, mode: "allorigins" },
    { name: "CorsProxy", target: `https://corsproxy.io/?${encodeURIComponent(bustedUrl)}`, mode: "raw" }
  ];

  let lastErr = null;
  for (const gw of gateways) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 9000);
      const res = await fetch(gw.target, { signal: controller.signal, cache: "no-store" });
      clearTimeout(timer);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);

      let text = "";
      if (gw.mode === "allorigins") {
        const json = await res.json();
        text = json && json.contents ? json.contents : "";
      } else {
        text = await res.text();
      }

      if (text && text.trim().length > 10 && !text.trim().startsWith("<!DOCTYPE")) {
        return { text, source: gw.name };
      }
      throw new Error("Пустой или HTML-ответ");
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr || new Error("Все шлюзы недоступны");
}

function parseCsvRows(csvText) {
  const rows = [];
  let row = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i++) {
    const ch = csvText[i];
    const next = csvText[i + 1];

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
        row.push(cell);
        cell = "";
      } else if (ch === "\r" && next === "\n") {
        row.push(cell);
        rows.push(row);
        row = [];
        cell = "";
        i++;
      } else if (ch === "\n" || ch === "\r") {
        row.push(cell);
        rows.push(row);
        row = [];
        cell = "";
      } else {
        cell += ch;
      }
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

function parseCatalogCsv(csvText) {
  const rows = parseCsvRows(csvText);
  const items = [];

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (!r || r.length < 4) continue;

    const rawCat = (r[1] || r[0] || "").trim();
    const rawSub = (r[2] || "").trim();
    const rawName = (r[3] || "").trim(); // Колонка D
    const rawUnit = (r[4] || "шт").trim();

    if (!rawName) continue;
    const lowerName = rawName.toLowerCase();
    if (lowerName.includes("окно пвх") || lowerName.includes("вікно пвх")) continue;
    if (lowerName === "наименование" || lowerName === "название") continue;

    let category = cleanCategoryName(rawCat) || "Прочие материалы";
    if (category.toLowerCase().includes("двер") || category.toLowerCase().includes("окн")) {
      category = DOORS_CATEGORY_NAME;
    }

    const subcategory = cleanCategoryName(rawSub) || "Основное";
    const cleanName = sanitizeText(rawName);
    const unit = rawUnit || "шт";

    items.push({
      id: `cat_${i}_${cleanName.slice(0, 18)}`,
      category,
      subcategory,
      name: cleanName,
      unit
    });
  }
  return items;
}

function parseObjectsCsv(csvText) {
  const rows = parseCsvRows(csvText);
  const objs = [];

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (!r || r.length === 0) continue;

    const col0 = (r[0] || "").trim();
    const col1 = (r[1] || "").trim();
    const col2 = (r[2] || "").trim();
    const col3 = (r[3] || "").trim();

    let id = "";
    let name = "";
    let foreman = "";
    let status = "";

    if (col0 && col1 && (col0.length <= 12 || /^obj/i.test(col0) || /^\d+$/.test(col0))) {
      id = col0;
      name = col1;
      foreman = col2 || "Не указан";
      status = col3;
    } else {
      name = col0;
      foreman = col1 || "Не указан";
      status = col2;
      id = `obj_csv_${i}`;
    }

    if (!name || name.toLowerCase() === "объект" || name.toLowerCase() === "название") continue;
    if (status && status.toLowerCase().includes("архив")) continue;

    objs.push({
      id: String(id),
      name,
      foreman
    });
  }
  return objs;
}

async function syncAllData(silent = true) {
  const counterEl = document.getElementById("catalogCounter");
  if (counterEl) counterEl.textContent = "⏳ Синхр...";

  try {
    const [catRes, objRes] = await Promise.all([
      fetchCsvWithFallback(state.config.catalogUrl),
      fetchCsvWithFallback(state.config.objectsUrl)
    ]);

    const parsedCatalog = parseCatalogCsv(catRes.text);
    const parsedObjects = parseObjectsCsv(objRes.text);

    if (parsedCatalog.length > 0) {
      state.catalog = parsedCatalog;
      saveJson(STORAGE_KEYS.catalog, state.catalog);
    }

    if (parsedObjects.length > 0) {
      const localCustom = state.objects.filter(o => String(o.id).startsWith("local_"));
      const merged = [...parsedObjects];
      localCustom.forEach(loc => {
        if (!merged.some(m => m.name.toLowerCase() === loc.name.toLowerCase())) {
          merged.unshift(loc);
        }
      });
      state.objects = merged;
      saveJson(STORAGE_KEYS.objects, state.objects);
    }

    if (state.activeObjId && !state.objects.some(o => o.id === state.activeObjId)) {
      state.activeObjId = "";
      localStorage.removeItem(STORAGE_KEYS.activeObjId);
    }

    const now = new Date().toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
    state.lastSyncStatus = `Обновлено в ${now}`;
    state.lastSyncSource = `${catRes.source}`;

    updateTopCounter();
    renderAll();
    if (!silent) {
      haptic("success");
      showToast(`База обновлена (${state.catalog.length} поз.)`);
    }
  } catch (err) {
    state.lastSyncStatus = `Ошибка: ${err.message}`;
    updateTopCounter();
    if (!silent) {
      haptic("error");
      showToast("Не удалось обновить CSV, работаем из кэша");
    }
  }
}

function updateTopCounter() {
  const counterEl = document.getElementById("catalogCounter");
  if (!counterEl) return;
  counterEl.textContent = state.catalog.length > 0 ? `📦 ${state.catalog.length} поз.` : "Нет связи";
}

/* ==================== УПРАВЛЕНИЕ ОБЪЕКТАМИ И НАВИГАЦИЕЙ ==================== */
function getActiveObject() {
  return state.objects.find(o => o.id === state.activeObjId) || null;
}

function getActiveCart() {
  if (!state.activeObjId) return [];
  if (!Array.isArray(state.carts[state.activeObjId])) {
    state.carts[state.activeObjId] = [];
  }
  return state.carts[state.activeObjId];
}

function updateHeaderStatus() {
  const statusEl = document.getElementById("activeStatusText");
  const actionBtn = document.getElementById("statusActionBtn");
  const activeObj = getActiveObject();

  if (activeObj) {
    statusEl.className = "status-text active-obj";
    statusEl.textContent = `🏗 ${activeObj.name}`;
    actionBtn.textContent = "Сменить";
  } else {
    statusEl.className = "status-text browse";
    statusEl.textContent = "👁 Режим просмотра (объект не выбран)";
    actionBtn.textContent = "Выбрать";
  }
  updateCartBadge();
}

function updateCartBadge() {
  const badge = document.getElementById("cartBadge");
  if (!badge) return;
  const cart = getActiveCart();
  const count = cart.length;
  if (count > 0) {
    badge.style.display = "flex";
    badge.textContent = String(count);
  } else {
    badge.style.display = "none";
  }
}

function switchTab(tabName) {
  haptic("light");
  document.querySelectorAll(".section").forEach(sec => sec.classList.remove("active"));
  document.querySelectorAll(".nav-btn").forEach(btn => btn.classList.remove("active"));

  const targetSec = document.getElementById(`sec-${tabName}`);
  const targetBtn = document.querySelector(`.nav-btn[data-tab="${tabName}"]`);
  if (targetSec) targetSec.classList.add("active");
  if (targetBtn) targetBtn.classList.add("active");

  if (tabName === "menu") renderMenuObjects();
  if (tabName === "catalog") renderCatalog();
  if (tabName === "cart") renderCart();
  if (tabName === "orders") renderOrders();
  if (tabName === "archive") renderArchive();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function goMainMenu() {
  switchTab("menu");
}

function selectObject(objId, goToCatalog = false) {
  haptic("medium");
  state.activeObjId = objId;
  localStorage.setItem(STORAGE_KEYS.activeObjId, objId);

  const card = document.querySelector(`.obj-card[data-id="${CSS.escape(objId)}"]`);
  if (card) {
    card.classList.add("pressed");
    setTimeout(() => card.classList.remove("pressed"), 180);
  }

  updateHeaderStatus();
  renderMenuObjects();

  if (state.pendingItem) {
    const pending = state.pendingItem;
    state.pendingItem = null;
    closeModal("pickObjModal");
    addItemToCart(pending.item, pending.qty);
    renderCatalog();
    return;
  }

  if (goToCatalog) {
    setTimeout(() => switchTab("catalog"), 140);
  } else {
    const obj = getActiveObject();
    if (obj) showToast(`Выбран объект: ${obj.name}`);
  }
}

function renderMenuObjects() {
  const listEl = document.getElementById("menuObjectsList");
  const subTitleEl = document.getElementById("menuSubTitle");
  if (!listEl) return;

  if (subTitleEl) {
    subTitleEl.textContent = `Активные площадки: ${state.objects.length}`;
  }

  if (state.objects.length === 0) {
    listEl.innerHTML = `<div class="empty-state">Список объектов пуст.<br>Нажмите «Создать новый объект» или обновите таблицу.</div>`;
    return;
  }

  listEl.innerHTML = state.objects.map(obj => {
    const isSelected = obj.id === state.activeObjId;
    const objCartCount = (state.carts[obj.id] || []).length;
    return `
      <div class="obj-card ${isSelected ? "selected" : ""}" data-id="${escapeHtml(obj.id)}" onclick="selectObject('${escapeHtml(obj.id)}', false)">
        <div class="obj-card-top">
          <div>
            <div class="obj-name">${escapeHtml(obj.name)}</div>
            <div class="obj-foreman">👷 Прораб: ${escapeHtml(obj.foreman)}</div>
          </div>
          ${isSelected ? `<span class="obj-badge-active">✓ Активен</span>` : ""}
        </div>
        <div class="obj-card-actions" onclick="event.stopPropagation()">
          <button class="obj-mini-btn" onclick="openObjectDetails('${escapeHtml(obj.id)}')">ℹ️ Инфо${objCartCount ? ` (${objCartCount} в корз.)` : ""}</button>
          <button class="obj-mini-btn go-cat" onclick="selectObject('${escapeHtml(obj.id)}', true)">🧱 В каталог →</button>
        </div>
      </div>
    `;
  }).join("");
}

function openObjectDetails(objId) {
  haptic("light");
  const obj = state.objects.find(o => o.id === objId);
  if (!obj) return;

  const objOrders = state.orders.filter(ord => ord.objectId === obj.id);
  const cartCount = (state.carts[obj.id] || []).length;

  document.getElementById("detObjTitle").textContent = obj.name;
  document.getElementById("detObjBody").innerHTML = `
    <div class="card-box">
      <div style="font-size:12px; color:var(--muted);">Ответственный прораб:</div>
      <div style="font-size:15px; font-weight:800; margin-top:2px;">👷 ${escapeHtml(obj.foreman)}</div>
      <div style="font-size:12px; color:var(--muted); margin-top:8px;">Позиций в корзине: <b style="color:var(--text);">${cartCount}</b></div>
      <div style="font-size:12px; color:var(--muted); margin-top:4px;">Отправлено заявок: <b style="color:var(--text);">${objOrders.length}</b></div>
    </div>
    <button class="btn-primary" onclick="closeModal('objDetailModal'); selectObject('${escapeHtml(obj.id)}', true);">🧱 Выбрать и перейти в каталог</button>
    <button class="btn-secondary" style="margin-top:8px; border-color:rgba(220,38,38,0.45); color:#fca5a5;" onclick="archiveObject('${escapeHtml(obj.id)}')">📦 Закрыть объект в архив</button>
  `;
  openModal("objDetailModal");
}

function archiveObject(objId) {
  haptic("warning");
  const idx = state.objects.findIndex(o => o.id === objId);
  if (idx === -1) return;
  const [removed] = state.objects.splice(idx, 1);
  removed.archivedAt = new Date().toLocaleDateString("ru-RU");
  state.archive.unshift(removed);

  if (state.activeObjId === objId) {
    state.activeObjId = "";
    localStorage.removeItem(STORAGE_KEYS.activeObjId);
  }

  saveJson(STORAGE_KEYS.objects, state.objects);
  saveJson(STORAGE_KEYS.archive, state.archive);
  closeModal("objDetailModal");
  updateHeaderStatus();
  renderMenuObjects();
  showToast("Объект перенесён в архив");
}

function restoreObject(objId) {
  haptic("light");
  const idx = state.archive.findIndex(o => o.id === objId);
  if (idx === -1) return;
  const [restored] = state.archive.splice(idx, 1);
  delete restored.archivedAt;
  state.objects.unshift(restored);

  saveJson(STORAGE_KEYS.objects, state.objects);
  saveJson(STORAGE_KEYS.archive, state.archive);
  renderArchive();
  showToast("Объект восстановлен");
}

async function createNewObject() {
  const nameEl = document.getElementById("newObjName");
  const foremanEl = document.getElementById("newObjForeman");
  const name = nameEl.value.trim();
  const foreman = foremanEl.value.trim();

  if (!name || !foreman) {
    haptic("error");
    showToast("Заполните название объекта и прораба");
    return;
  }

  haptic("success");
  const newObj = {
    id: `local_${Date.now()}`,
    name,
    foreman
  };

  state.objects.unshift(newObj);
  saveJson(STORAGE_KEYS.objects, state.objects);
  nameEl.value = "";
  foremanEl.value = "";

  closeModal("newObjModal");
  selectObject(newObj.id, true);

  // Отправка события new_object в Make.com
  sendWebhookPayload({
    event: "new_object",
    timestamp: new Date().toISOString(),
    object: newObj,
    user: getTelegramUserInfo()
  }).catch(() => {});
}

/* ==================== КАТАЛОГ И КАРТОЧКИ ДВЕРЕЙ ==================== */
function getCategoriesList() {
  const map = new Map();
  state.catalog.forEach(item => {
    const cat = item.category || "Прочие материалы";
    map.set(cat, (map.get(cat) || 0) + 1);
  });

  if (!map.has(DOORS_CATEGORY_NAME)) {
    map.set(DOORS_CATEGORY_NAME, 2);
  } else {
    map.set(DOORS_CATEGORY_NAME, map.get(DOORS_CATEGORY_NAME) + 2);
  }

  return Array.from(map.entries()).map(([name, count]) => ({ name, count }));
}

function renderCatalog() {
  const searchVal = (document.getElementById("searchInput").value || "").trim().toLowerCase();
  const catHeader = document.getElementById("catHeader");
  const subcatPills = document.getElementById("subcatPills");
  const categoriesGrid = document.getElementById("categoriesGrid");
  const itemsList = document.getElementById("itemsList");

  const categories = getCategoriesList();
  const backBtn = catHeader.querySelector("button");
  if (backBtn) backBtn.textContent = `← Все ${categories.length} категорий`;

  if (searchVal.length > 0) {
    catHeader.style.display = "none";
    subcatPills.style.display = "none";
    categoriesGrid.style.display = "none";

    const filtered = state.catalog.filter(it =>
      it.name.toLowerCase().includes(searchVal) ||
      it.category.toLowerCase().includes(searchVal) ||
      it.subcategory.toLowerCase().includes(searchVal)
    );

    let html = "";
    if ("двери входные металл мдф технонова бц".includes(searchVal) || searchVal.includes("двер")) {
      html += renderSpecialDoorCards();
    }
    html += renderItemsHtml(filtered);
    itemsList.innerHTML = html || `<div class="empty-state">Ничего не найдено по запросу «${escapeHtml(searchVal)}»</div>`;
    return;
  }

  if (!state.currentCategory) {
    catHeader.style.display = "none";
    subcatPills.style.display = "none";
    itemsList.innerHTML = "";
    categoriesGrid.style.display = "grid";

    categoriesGrid.innerHTML = categories.map(cat => `
      <div class="cat-card" onclick="openCategory('${escapeHtml(cat.name)}')">
        <div class="cat-card-title">${escapeHtml(cat.name)}</div>
        <div class="cat-card-count">${cat.count} поз.</div>
      </div>
    `).join("");
    return;
  }

  categoriesGrid.style.display = "none";
  catHeader.style.display = "block";
  document.getElementById("currentCatTitle").textContent = state.currentCategory;

  const catItems = state.catalog.filter(it => it.category === state.currentCategory);
  const subcats = ["Все", ...new Set(catItems.map(it => it.subcategory).filter(Boolean))];

  if (subcats.length > 2) {
    subcatPills.style.display = "flex";
    subcatPills.innerHTML = subcats.map(sub => `
      <button class="pill ${state.currentSubcategory === sub ? "active" : ""}" onclick="selectSubcategory('${escapeHtml(sub)}')">
        ${escapeHtml(sub)}
      </button>
    `).join("");
  } else {
    subcatPills.style.display = "none";
  }

  const visibleItems = state.currentSubcategory === "Все"
    ? catItems
    : catItems.filter(it => it.subcategory === state.currentSubcategory);

  let html = "";
  if (state.currentCategory === DOORS_CATEGORY_NAME) {
    html += renderSpecialDoorCards();
  }
  html += renderItemsHtml(visibleItems);
  itemsList.innerHTML = html || `<div class="empty-state">В этой категории пока нет позиций</div>`;
}

function openCategory(catName) {
  haptic("light");
  state.currentCategory = catName;
  state.currentSubcategory = "Все";
  renderCatalog();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function backToCategories() {
  haptic("light");
  state.currentCategory = null;
  state.currentSubcategory = "Все";
  renderCatalog();
}

function selectSubcategory(sub) {
  haptic("light");
  state.currentSubcategory = sub;
  renderCatalog();
}

function renderSpecialDoorCards() {
  const cart = getActiveCart();
  const entCount = cart.filter(c => c.isSpecialDoor === "entrance").reduce((s, x) => s + x.qty, 0);
  const intCount = cart.filter(c => c.isSpecialDoor === "interior").reduce((s, x) => s + x.qty, 0);

  return `
    <div class="item-card door-special">
      <div class="item-top">
        <div>
          <div class="item-name">🚪 Двери входные</div>
          <div class="item-meta">3 модели поставщика (Бюджет / Стандарт / Премиум), размер, сторона открывания</div>
        </div>
      </div>
      <div class="item-controls">
        <button class="add-btn ${entCount > 0 ? "in-cart" : ""}" onclick="openDoorModal('entrance')">
          ${entCount > 0 ? `✓ В корзине (${entCount}) — Добавить ещё` : "Выбрать параметры двери"}
        </button>
      </div>
    </div>

    <div class="item-card door-special">
      <div class="item-top">
        <div>
          <div class="item-name">🚪 Двери межкомнатные</div>
          <div class="item-meta">Тип полотна, цвет, размер, открывание, наличники, добор, петли, замок и ручка</div>
        </div>
      </div>
      <div class="item-controls">
        <button class="add-btn ${intCount > 0 ? "in-cart" : ""}" onclick="openDoorModal('interior')">
          ${intCount > 0 ? `✓ В корзине (${intCount}) — Добавить ещё` : "Выбрать параметры двери"}
        </button>
      </div>
    </div>
  `;
}

function getCartQtyForItem(itemId) {
  const cart = getActiveCart();
  return cart.filter(c => c.itemId === itemId).reduce((sum, c) => sum + c.qty, 0);
}

function renderItemsHtml(items) {
  return items.map(item => {
    const inCartQty = getCartQtyForItem(item.id);
    const safeId = escapeHtml(item.id);
    return `
      <div class="item-card">
        <div class="item-top">
          <div>
            <div class="item-name">${escapeHtml(item.name)}</div>
            <div class="item-meta">${escapeHtml(item.subcategory)} • ед. изм.: ${escapeHtml(item.unit)}</div>
          </div>
        </div>
        <div class="item-controls">
          <div class="qty-box">
            <button class="qty-btn" onclick="changeCardQty('${safeId}', -1)">−</button>
            <input type="number" id="qty_${safeId}" class="qty-input" value="1" min="1" step="1">
            <button class="qty-btn" onclick="changeCardQty('${safeId}', 1)">+</button>
            <span class="unit-tag">${escapeHtml(item.unit)}</span>
          </div>
          <button class="add-btn ${inCartQty > 0 ? "in-cart" : ""}" onclick="handleAddRegularItem('${safeId}')">
            ${inCartQty > 0 ? `✓ В корзине (${inCartQty})` : "+ В корзину"}
          </button>
        </div>
      </div>
    `;
  }).join("");
}

function changeCardQty(itemId, delta) {
  haptic("light");
  const input = document.getElementById(`qty_${itemId}`);
  if (!input) return;
  const cur = parseFloat(input.value) || 1;
  const next = Math.max(1, cur + delta);
  input.value = next;
}

function handleAddRegularItem(itemId) {
  const item = state.catalog.find(it => it.id === itemId);
  if (!item) return;
  const input = document.getElementById(`qty_${itemId}`);
  const qty = Math.max(1, parseFloat(input ? input.value : 1) || 1);

  if (!getActiveObject()) {
    openPickObjectModal(item, qty);
    return;
  }

  addItemToCart(item, qty);
  renderCatalog();
}

function openPickObjectModal(item, qty) {
  haptic("warning");
  state.pendingItem = { item, qty };
  document.getElementById("pendingItemInfo").innerHTML = `
    Позиция: <b style="color:var(--text);">${escapeHtml(item.name)}</b> (${qty} ${escapeHtml(item.unit)})
  `;

  const listEl = document.getElementById("pickObjList");
  if (state.objects.length === 0) {
    listEl.innerHTML = `<div class="empty-state" style="padding:16px;">Нет доступных объектов. Создайте новый ниже.</div>`;
  } else {
    listEl.innerHTML = state.objects.map(obj => `
      <div class="obj-card" onclick="selectObject('${escapeHtml(obj.id)}', false)">
        <div class="obj-name">${escapeHtml(obj.name)}</div>
        <div class="obj-foreman">👷 ${escapeHtml(obj.foreman)}</div>
      </div>
    `).join("");
  }
  openModal("pickObjModal");
}

function addItemToCart(item, qty) {
  haptic("success");
  const cart = getActiveCart();
  const existing = cart.find(c => c.itemId === item.id && !c.details);
  if (existing) {
    existing.qty += qty;
  } else {
    cart.push({
      cartRowId: `row_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      itemId: item.id,
      name: item.name,
      unit: item.unit,
      category: item.category,
      qty,
      details: item.details || "",
      isSpecialDoor: item.isSpecialDoor || null
    });
  }
  saveJson(STORAGE_KEYS.carts, state.carts);
  updateCartBadge();
  showToast(`Добавлено: ${item.name}`);
}

/* ==================== ВЫБОР ПАРАМЕТРОВ ДВЕРЕЙ (БЕЗ СЛОВА КОНФИГУРАТОР) ==================== */
function openDoorModal(type) {
  haptic("light");
  state.doorFormType = type;

  const titleEl = document.getElementById("cfgTitle");
  const bodyEl = document.getElementById("cfgBody");

  if (type === "entrance") {
    titleEl.textContent = "🚪 Двери входные — параметры";
    state.doorFormState = {
      model: ENTRANCE_DOOR_MODELS[0],
      size: ENTRANCE_DOOR_SIZES[0],
      customSize: "",
      opening: ENTRANCE_DOOR_OPENING[0],
      qty: 1
    };

    bodyEl.innerHTML = `
      <div class="cfg-group">
        <div class="cfg-group-title">1. Модель поставщика</div>
        <div class="chip-grid" data-group="model">
          ${ENTRANCE_DOOR_MODELS.map(m => `
            <button type="button" class="chip ${state.doorFormState.model === m ? "selected" : ""}" onclick="setDoorField('model', '${escapeHtml(m)}', this)">${escapeHtml(m)}</button>
          `).join("")}
        </div>
      </div>

      <div class="cfg-group">
        <div class="cfg-group-title">2. Размер блока (мм)</div>
        <div class="chip-grid" data-group="size">
          ${ENTRANCE_DOOR_SIZES.map(s => `
            <button type="button" class="chip ${state.doorFormState.size === s ? "selected" : ""}" onclick="setDoorField('size', '${escapeHtml(s)}', this)">${escapeHtml(s)}</button>
          `).join("")}
        </div>
        <div id="customSizeWrap" class="field" style="display:none; margin-top:8px; margin-bottom:0;">
          <input type="text" id="doorCustomSize" placeholder="Укажите нестандартный размер, например 900×2100">
        </div>
      </div>

      <div class="cfg-group">
        <div class="cfg-group-title">3. Сторона открывания</div>
        <div class="chip-grid" data-group="opening">
          ${ENTRANCE_DOOR_OPENING.map(o => `
            <button type="button" class="chip ${state.doorFormState.opening === o ? "selected" : ""}" onclick="setDoorField('opening', '${escapeHtml(o)}', this)">${escapeHtml(o)}</button>
          `).join("")}
        </div>
      </div>

      <div class="field">
        <label>Количество (шт.)</label>
        <input type="number" id="doorQtyInput" value="1" min="1" step="1">
      </div>
    `;
  } else {
    titleEl.textContent = "🚪 Двери межкомнатные — параметры";
    state.doorFormState = {
      leafType: INTERIOR_DOOR_OPTIONS.leafType[0],
      customLeaf: "",
      color: INTERIOR_DOOR_OPTIONS.color[0],
      customColor: "",
      size: INTERIOR_DOOR_OPTIONS.size[2],
      customSize: "",
      opening: INTERIOR_DOOR_OPTIONS.opening[0],
      casing: INTERIOR_DOOR_OPTIONS.casing[0],
      dobor: INTERIOR_DOOR_OPTIONS.dobor[0],
      hinges: INTERIOR_DOOR_OPTIONS.hinges[0],
      lock: INTERIOR_DOOR_OPTIONS.lock[0],
      handle: INTERIOR_DOOR_OPTIONS.handle[0],
      qty: 1
    };

    bodyEl.innerHTML = `
      ${renderChipSection("1. Тип полотна", "leafType", INTERIOR_DOOR_OPTIONS.leafType)}
      <div id="customLeafWrap" class="field" style="display:none;">
        <input type="text" id="doorCustomLeaf" placeholder="Опишите свой вариант полотна">
      </div>

      ${renderChipSection("2. Цвет покрытия", "color", INTERIOR_DOOR_OPTIONS.color)}
      <div id="customColorWrap" class="field" style="display:none;">
        <input type="text" id="doorCustomColor" placeholder="Укажите свой цвет">
      </div>

      ${renderChipSection("3. Размер полотна (мм)", "size", INTERIOR_DOOR_OPTIONS.size)}
      <div id="customSizeWrap" class="field" style="display:none;">
        <input type="text" id="doorCustomSize" placeholder="Укажите свой размер, например 850×2050">
      </div>

      ${renderChipSection("4. Открывание", "opening", INTERIOR_DOOR_OPTIONS.opening)}
      ${renderChipSection("5. Наличники", "casing", INTERIOR_DOOR_OPTIONS.casing)}
      ${renderChipSection("6. Доборная планка", "dobor", INTERIOR_DOOR_OPTIONS.dobor)}
      ${renderChipSection("7. Петли и цвет фурнитуры", "hinges", INTERIOR_DOOR_OPTIONS.hinges)}
      ${renderChipSection("8. Замок", "lock", INTERIOR_DOOR_OPTIONS.lock)}
      ${renderChipSection("9. Дверная ручка", "handle", INTERIOR_DOOR_OPTIONS.handle)}

      <div class="field">
        <label>Количество комплектов (шт.)</label>
        <input type="number" id="doorQtyInput" value="1" min="1" step="1">
      </div>
    `;
  }

  openModal("configModal");
}

function renderChipSection(title, key, options) {
  return `
    <div class="cfg-group">
      <div class="cfg-group-title">${title}</div>
      <div class="chip-grid" data-group="${key}">
        ${options.map(opt => `
          <button type="button" class="chip ${state.doorFormState[key] === opt ? "selected" : ""}" onclick="setDoorField('${key}', '${escapeHtml(opt)}', this)">${escapeHtml(opt)}</button>
        `).join("")}
      </div>
    </div>
  `;
}

function setDoorField(key, value, btnEl) {
  haptic("light");
  state.doorFormState[key] = value;

  if (btnEl && btnEl.parentElement) {
    btnEl.parentElement.querySelectorAll(".chip").forEach(c => c.classList.remove("selected"));
    btnEl.classList.add("selected");
  }

  if (key === "size") {
    const wrap = document.getElementById("customSizeWrap");
    if (wrap) wrap.style.display = value.toLowerCase().includes("свой") ? "block" : "none";
  }
  if (key === "leafType") {
    const wrap = document.getElementById("customLeafWrap");
    if (wrap) wrap.style.display = value.toLowerCase().includes("свой") ? "block" : "none";
  }
  if (key === "color") {
    const wrap = document.getElementById("customColorWrap");
    if (wrap) wrap.style.display = value.toLowerCase().includes("свой") ? "block" : "none";
  }
}

function addConfiguredItem() {
  const qty = Math.max(1, parseInt(document.getElementById("doorQtyInput")?.value || "1", 10) || 1);
  const s = state.doorFormState;
  let customItem = null;

  if (state.doorFormType === "entrance") {
    const finalSize = s.size === "Свой нестандарт"
      ? (document.getElementById("doorCustomSize")?.value.trim() || "Нестандарт")
      : s.size;

    const details = `Размер: ${finalSize} | Открывание: ${s.opening}`;
    customItem = {
      id: `door_ent_${Date.now()}`,
      name: `🚪 Входная: ${s.model}`,
      unit: "шт",
      category: DOORS_CATEGORY_NAME,
      details,
      isSpecialDoor: "entrance"
    };
  } else {
    const finalLeaf = s.leafType === "Свой вариант"
      ? (document.getElementById("doorCustomLeaf")?.value.trim() || "Свой вариант")
      : s.leafType;
    const finalColor = s.color === "Свой цвет"
      ? (document.getElementById("doorCustomColor")?.value.trim() || "Свой цвет")
      : s.color;
    const finalSize = s.size === "Свой размер"
      ? (document.getElementById("doorCustomSize")?.value.trim() || "Свой размер")
      : s.size;

    const details = [
      `Полотно: ${finalLeaf}`,
      `Цвет: ${finalColor}`,
      `Размер: ${finalSize}`,
      `Открывание: ${s.opening}`,
      `Наличники: ${s.casing}`,
      `Добор: ${s.dobor}`,
      `Петли: ${s.hinges}`,
      `Замок: ${s.lock}`,
      `Ручка: ${s.handle}`
    ].join(" | ");

    customItem = {
      id: `door_int_${Date.now()}`,
      name: `🚪 Межкомнатная: ${finalLeaf} (${finalColor}, ${finalSize})`,
      unit: "компл.",
      category: DOORS_CATEGORY_NAME,
      details,
      isSpecialDoor: "interior"
    };
  }

  closeModal("configModal");

  if (!getActiveObject()) {
    openPickObjectModal(customItem, qty);
    return;
  }

  addItemToCart(customItem, qty);
  renderCatalog();
}

/* ==================== КОРЗИНА И ОТПРАВКА В MAKE.COM ==================== */
function renderCart() {
  const activeObj = getActiveObject();
  const titleEl = document.getElementById("cartObjTitle");
  const foremanEl = document.getElementById("cartObjForeman");
  const containerEl = document.getElementById("cartItemsContainer");
  const footerEl = document.getElementById("cartFooter");

  if (!activeObj) {
    titleEl.textContent = "Объект не выбран";
    foremanEl.textContent = "Выберите объект в главном меню для формирования заявки";
    containerEl.innerHTML = `<div class="empty-state">Сначала выберите строительный объект в разделе «Меню».</div>`;
    footerEl.style.display = "none";
    return;
  }

  titleEl.textContent = activeObj.name;
  foremanEl.textContent = `👷 Прораб: ${activeObj.foreman}`;

  const cart = getActiveCart();
  if (cart.length === 0) {
    containerEl.innerHTML = `<div class="empty-state">Корзина по этому объекту пуста.<br>Перейдите в «Каталог» и добавьте материалы.</div>`;
    footerEl.style.display = "none";
    return;
  }

  footerEl.style.display = "block";
  containerEl.innerHTML = cart.map((row, idx) => `
    <div class="cart-row">
      <div class="cart-row-info">
        <div class="cart-row-title">${idx + 1}. ${escapeHtml(row.name)}</div>
        ${row.details ? `<div class="cart-row-sub">${escapeHtml(row.details)}</div>` : ""}
        <div class="cart-row-sub" style="color:#fdba74; font-weight:700;">Количество: ${row.qty} ${escapeHtml(row.unit)}</div>
      </div>
      <button class="del-btn" onclick="removeCartRow('${escapeHtml(row.cartRowId)}')" title="Удалить">✕</button>
    </div>
  `).join("");
}

function removeCartRow(cartRowId) {
  haptic("light");
  const cart = getActiveCart();
  const idx = cart.findIndex(r => r.cartRowId === cartRowId);
  if (idx !== -1) {
    cart.splice(idx, 1);
    saveJson(STORAGE_KEYS.carts, state.carts);
    updateCartBadge();
    renderCart();
  }
}

function buildOrderText(activeObj, cart, note) {
  const lines = [
    `🏗 ЗАЯВКА В СНАБЖЕНИЕ — СТРОЙМАРКЕТ`,
    `📍 Объект: ${activeObj.name}`,
    `👷 Прораб: ${activeObj.foreman}`,
    `📅 Дата: ${new Date().toLocaleString("ru-RU")}`,
    `———————————————`
  ];
  cart.forEach((item, i) => {
    lines.push(`${i + 1}. ${item.name} — ${item.qty} ${item.unit}`);
    if (item.details) lines.push(`   ↳ ${item.details}`);
  });
  if (note) {
    lines.push(`———————————————`);
    lines.push(`💬 Комментарий: ${note}`);
  }
  return lines.join("\n");
}

function copyOrderText() {
  const activeObj = getActiveObject();
  const cart = getActiveCart();
  if (!activeObj || cart.length === 0) return;

  const note = (document.getElementById("orderNote")?.value || "").trim();
  const text = buildOrderText(activeObj, cart, note);

  navigator.clipboard.writeText(text).then(() => {
    haptic("success");
    showToast("Текст заявки скопирован!");
  }).catch(() => {
    showToast("Не удалось скопировать");
  });
}

function getTelegramUserInfo() {
  if (tg && tg.initDataUnsafe && tg.initDataUnsafe.user) {
    const u = tg.initDataUnsafe.user;
    return {
      id: u.id,
      username: u.username || "",
      full_name: [u.first_name, u.last_name].filter(Boolean).join(" ")
    };
  }
  return { id: null, username: "", full_name: "Web / PWA пользователь" };
}

async function sendWebhookPayload(payload) {
  const url = (state.config.webhookUrl || "").trim();
  if (!url) throw new Error("Не указан Webhook URL");

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });

  if (!res.ok) throw new Error(`Ошибка сервера: ${res.status}`);
  return res;
}

async function submitOrder() {
  const activeObj = getActiveObject();
  const cart = getActiveCart();
  if (!activeObj || cart.length === 0) return;

  const btn = document.getElementById("sendOrderBtn");
  const note = (document.getElementById("orderNote")?.value || "").trim();
  const orderText = buildOrderText(activeObj, cart, note);

  btn.disabled = true;
  btn.textContent = "⏳ Отправка заявки...";

  const orderRecord = {
    id: `ORD-${Date.now().toString().slice(-6)}`,
    date: new Date().toLocaleString("ru-RU"),
    objectId: activeObj.id,
    objectName: activeObj.name,
    foreman: activeObj.foreman,
    note,
    items: [...cart],
    formattedText: orderText
  };

  try {
    await sendWebhookPayload({
      event: "new_order",
      timestamp: new Date().toISOString(),
      order: orderRecord,
      user: getTelegramUserInfo()
    });

    state.orders.unshift(orderRecord);
    saveJson(STORAGE_KEYS.orders, state.orders);

    state.carts[activeObj.id] = [];
    saveJson(STORAGE_KEYS.carts, state.carts);
    if (document.getElementById("orderNote")) document.getElementById("orderNote").value = "";

    updateCartBadge();
    haptic("success");
    showToast("✅ Заявка успешно отправлена!");
    switchTab("orders");
  } catch (err) {
    haptic("error");
    showToast(`❌ Ошибка отправки: ${err.message}`);
  } finally {
    btn.disabled = false;
    btn.textContent = "🚀 Отправить заявку в снабжение";
  }
}

/* ==================== ЗАЯВКИ И АРХИВ ==================== */
function renderOrders() {
  const listEl = document.getElementById("ordersList");
  if (!listEl) return;

  if (state.orders.length === 0) {
    listEl.innerHTML = `<div class="empty-state">История заявок пока пуста.</div>`;
    return;
  }

  listEl.innerHTML = state.orders.map(ord => `
    <div class="card-box">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
        <span style="font-size:12px; font-weight:800; color:var(--accent);">${escapeHtml(ord.id)}</span>
        <span style="font-size:11px; color:var(--muted);">${escapeHtml(ord.date)}</span>
      </div>
      <div style="font-size:14px; font-weight:800;">🏗 ${escapeHtml(ord.objectName)}</div>
      <div style="font-size:12px; color:var(--muted); margin-bottom:8px;">👷 ${escapeHtml(ord.foreman)}</div>
      <div style="background:var(--bg); border:1px solid var(--border); border-radius:10px; padding:8px 10px; font-size:12px;">
        ${ord.items.map((it, i) => `
          <div style="margin-bottom:4px;">
            <b>${i + 1}.</b> ${escapeHtml(it.name)} — <span style="color:#fdba74;">${it.qty} ${escapeHtml(it.unit)}</span>
            ${it.details ? `<div style="font-size:11px; color:var(--muted); padding-left:14px;">${escapeHtml(it.details)}</div>` : ""}
          </div>
        `).join("")}
      </div>
      ${ord.note ? `<div style="font-size:11px; color:var(--muted); margin-top:6px;">💬 ${escapeHtml(ord.note)}</div>` : ""}
    </div>
  `).join("");
}

function renderArchive() {
  const listEl = document.getElementById("archiveList");
  if (!listEl) return;

  if (state.archive.length === 0) {
    listEl.innerHTML = `<div class="empty-state">Архив закрытых объектов пуст.</div>`;
    return;
  }

  listEl.innerHTML = state.archive.map(obj => `
    <div class="card-box">
      <div style="font-size:14px; font-weight:800;">${escapeHtml(obj.name)}</div>
      <div style="font-size:12px; color:var(--muted); margin-top:3px;">👷 ${escapeHtml(obj.foreman)} • Закрыт: ${escapeHtml(obj.archivedAt || "—")}</div>
      <button class="btn-secondary" style="margin-top:10px;" onclick="restoreObject('${escapeHtml(obj.id)}')">↩️ Вернуть в активные</button>
    </div>
  `).join("");
}

/* ==================== МОДАЛЬНЫЕ ОКНА И НАСТРОЙКИ ==================== */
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
    <div>Позиций в каталоге: <b style="color:var(--text);">${state.catalog.length}</b></div>
    <div>Активных объектов: <b style="color:var(--text);">${state.objects.length}</b></div>
    <div>Статус синхронизации: <b style="color:var(--green-bright);">${escapeHtml(state.lastSyncStatus)}</b></div>
    <div>Канал загрузки: <b style="color:var(--text);">${escapeHtml(state.lastSyncSource)}</b></div>
  `;
  openModal("settingsModal");
}

function saveSettings() {
  state.config.webhookUrl = document.getElementById("setWebhookUrl").value.trim() || DEFAULT_CONFIG.webhookUrl;
  state.config.catalogUrl = document.getElementById("setCatalogUrl").value.trim() || DEFAULT_CONFIG.catalogUrl;
  state.config.objectsUrl = document.getElementById("setObjectsUrl").value.trim() || DEFAULT_CONFIG.objectsUrl;
  saveJson(STORAGE_KEYS.config, state.config);
  closeModal("settingsModal");
  syncAllData(false);
}

function forceResetCache() {
  haptic("warning");
  localStorage.removeItem(STORAGE_KEYS.catalog);
  localStorage.removeItem(STORAGE_KEYS.objects);
  localStorage.removeItem(STORAGE_KEYS.config);
  state.config = { ...DEFAULT_CONFIG };
  state.catalog = [];
  state.objects = [];
  closeModal("settingsModal");
  showToast("Кэш очищен, загружаю свежие данные...");
  syncAllData(false);
}

function renderAll() {
  updateTopCounter();
  updateHeaderStatus();
  renderMenuObjects();
  renderCatalog();
  renderCart();
  renderOrders();
  renderArchive();
}

/* ==================== ИНИЦИАЛИЗАЦИЯ ПРИЛОЖЕНИЯ ==================== */
document.addEventListener("DOMContentLoaded", () => {
  if (tg) {
    try {
      tg.ready();
      tg.expand();
      if (tg.setHeaderColor) tg.setHeaderColor("#0b1120");
      if (tg.setBackgroundColor) tg.setBackgroundColor("#0b1120");
    } catch (e) {}
  }

  renderAll();
  syncAllData(true);
});
