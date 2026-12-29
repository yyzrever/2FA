import { byId, copyWithFeedback, setHidden } from "../dom.js";
import { getAccounts, removeAccount, subscribe } from "../account-store.js";
import { subscribeLanguage, t } from "../i18n.js";
import { currentCounter, generateTOTP, secondsRemaining } from "../totp.js";
import { codeUrgencyClass } from "./timer.js";
import { showToast } from "./toast.js";

const CARD_MARKUP = `
  <div class="card-inner">
    <div class="card-left">
      <div class="card-issuer"></div>
      <div class="card-account"></div>
    </div>
    <div class="card-right">
      <div class="card-code"></div>
      <button class="copy-btn" type="button">
        <img src="icons/copy.png" alt="" draggable="false">
      </button>
      <button class="remove-btn hidden" type="button">
        <svg viewBox="0 0 12 12" aria-hidden="true">
          <path d="M2.2 2.2 9.8 9.8M9.8 2.2 2.2 9.8"></path>
        </svg>
      </button>
      <div class="card-confirm hidden">
        <button class="card-confirm-cancel" type="button"></button>
        <button class="card-confirm-delete" type="button"></button>
      </div>
    </div>
  </div>
`;

function formatCode(code) {
  const digits = String(code ?? "");
  if (digits.length === 6) return `${digits.slice(0, 3)} ${digits.slice(3)}`;
  return digits;
}

function matchRank(entry, needle) {
  const issuer = entry.issuer.toLowerCase();
  const account = entry.account.toLowerCase();
  if (issuer.startsWith(needle)) return 0;
  if (account.startsWith(needle)) return 1;
  if (issuer.includes(needle)) return 2;
  if (account.includes(needle)) return 3;
  return -1;
}

function filterAccounts(entries, query) {
  if (!query) return entries;
  const needle = query.toLowerCase();
  return entries
    .map(entry => ({ entry, rank: matchRank(entry, needle) }))
    .filter(item => item.rank >= 0)
    .sort((a, b) => a.rank - b.rank)
    .map(item => item.entry);
}

function createCard(id) {
  const card = document.createElement("div");
  card.className = "card";
  card.dataset.id = id;
  card.innerHTML = CARD_MARKUP;
  return card;
}

export function mountAccountList() {
  const list = byId("list");
  const countLabel = byId("accountCount");
  const searchInput = byId("searchInput");
  const searchClear = byId("searchClear");
  const deleteModeBtn = byId("deleteModeBtn");

  const cards = new Map();
  const codes = new Map();

  let searchQuery = "";
  let deleteMode = false;
  let pendingDeleteId = "";
  let lastOrder = "";
  let renderQueued = false;
  let pendingRender = null;
  let lockEpoch = 0;

  function clearPendingDelete() {
    pendingDeleteId = "";
  }

  function askDelete(id) {
    const entry = getAccounts().find(account => account.id === id);
    if (!entry) return;
    pendingDeleteId = id;
    render();
  }

  function showEmptyState(icon, message) {
    const wrap = document.createElement("div");
    wrap.className = "empty-state";
    const iconEl = document.createElement("div");
    iconEl.className = "empty-icon";
    iconEl.textContent = icon;
    wrap.append(iconEl, document.createTextNode(message));
    list.replaceChildren(wrap);
    cards.clear();
    lastOrder = "";
  }

  async function refreshCodes(entries, now) {
    const results = await Promise.all(
      entries.map(async entry => {
        const counter = currentCounter(now, entry.period);
        const cached = codes.get(entry.id);
        if (
          cached &&
          cached.counter === counter &&
          cached.period === entry.period &&
          cached.digits === entry.digits &&
          cached.algorithm === entry.algorithm &&
          cached.secret === entry.secret
        ) {
          return [entry.id, cached];
        }

        try {
          const code = await generateTOTP(entry.secret, {
            now,
            algorithm: entry.algorithm,
            digits: entry.digits,
            period: entry.period
          });
          return [entry.id, { ...entry, counter, code }];
        } catch {
          return [entry.id, { ...entry, counter, code: null }];
        }
      })
    );

    codes.clear();
    for (const [id, value] of results) codes.set(id, value);
  }

  function updateCard(card, entry, now) {
    const cached = codes.get(entry.id);
    const code = cached?.code ?? null;
    const remaining = secondsRemaining(now, entry.period);
    const urgency = codeUrgencyClass(remaining);
    const copyBtn = card.querySelector(".copy-btn");
    const removeBtn = card.querySelector(".remove-btn");
    const confirmEl = card.querySelector(".card-confirm");
    const cancelBtn = card.querySelector(".card-confirm-cancel");
    const deleteBtn = card.querySelector(".card-confirm-delete");
    const confirming = deleteMode && pendingDeleteId === entry.id;

    card.querySelector(".card-issuer").textContent = entry.issuer;
    card.querySelector(".card-account").textContent = entry.account;

    const codeEl = card.querySelector(".card-code");
    codeEl.textContent = code ? formatCode(code) : t("invalidCode");
    codeEl.className = `card-code ${code ? urgency : "invalid expiring"}`.trim();

    card.dataset.code = code ?? "";
    copyBtn.disabled = !code;
    copyBtn.setAttribute("aria-label", t("copy"));
    copyBtn.setAttribute("title", t("copy"));
    cancelBtn.textContent = t("cancel");
    deleteBtn.textContent = t("delete");
    setHidden(codeEl, confirming);
    setHidden(copyBtn, deleteMode);
    setHidden(removeBtn, !deleteMode || confirming);
    setHidden(confirmEl, !confirming);
    removeBtn.setAttribute("aria-label", t("removeAccount"));
  }

  async function draw() {
    const epoch = lockEpoch;
    const entries = getAccounts();
    const now = Date.now();
    if (!entries.length && deleteMode) {
      deleteMode = false;
      clearPendingDelete();
      deleteModeBtn.classList.remove("btn-danger-active");
    }
    if (pendingDeleteId && !entries.some(entry => entry.id === pendingDeleteId)) {
      clearPendingDelete();
    }
    countLabel.textContent = t("accountCount", { count: entries.length });
    deleteModeBtn.textContent = deleteMode ? t("done") : t("delete");

    if (!entries.length) {
      showEmptyState("🔑", t("emptyAccounts"));
      return;
    }

    await refreshCodes(entries, now);
    if (epoch !== lockEpoch) return;

    const current = getAccounts();
    if (!current.length) {
      showEmptyState("🔑", t("emptyAccounts"));
      countLabel.textContent = t("accountCount", { count: 0 });
      return;
    }

    const matches = filterAccounts(current, searchQuery);
    if (!matches.length) {
      showEmptyState("🔍", t("noResults", { query: searchQuery }));
      return;
    }

    const visible = [];

    for (const entry of matches) {
      let card = cards.get(entry.id);
      if (!card) {
        card = createCard(entry.id);
        cards.set(entry.id, card);
      }
      updateCard(card, entry, now);
      visible.push(card);
    }

    const visibleIds = new Set(matches.map(entry => entry.id));
    const order = matches.map(entry => entry.id).join("|");
    if (epoch !== lockEpoch) return;

    if (order !== lastOrder) {
      for (const id of cards.keys()) {
        if (!visibleIds.has(id)) cards.delete(id);
      }
      list.replaceChildren(...visible);
      lastOrder = order;
    }
  }

  function render() {
    if (pendingRender) {
      renderQueued = true;
      return pendingRender;
    }

    pendingRender = (async () => {
      try {
        do {
          renderQueued = false;
          await draw();
        } while (renderQueued);
        syncCardEdges();
      } finally {
        pendingRender = null;
      }
    })();

    return pendingRender;
  }

  function syncCardEdges() {
    if (list.classList.contains("hidden") || !list.offsetHeight) return;
    const listBottom = list.getBoundingClientRect().bottom;
    for (const card of list.querySelectorAll(".card")) {
      const atEdge = Math.abs(card.getBoundingClientRect().bottom - listBottom) < 1.5;
      card.classList.toggle("card-edge", atEdge);
    }
  }

  function resetList() {
    list.replaceChildren();
    cards.clear();
    lastOrder = "";
  }

  function setDeleteMode(enabled) {
    deleteMode = enabled;
    if (!enabled) clearPendingDelete();
    deleteModeBtn.classList.toggle("btn-danger-active", enabled);
    render();
  }

  function setSearchQuery(value) {
    searchQuery = value.trim();
    searchClear.hidden = !searchQuery;
    resetList();
    render();
  }

  async function handleCopy(card) {
    const code = card.dataset.code;
    if (!code) return;
    try {
      await copyWithFeedback(code, card.querySelector(".copy-btn"));
    } catch {
      showToast(t("copyFailed"), "error");
    }
  }

  searchInput.addEventListener("input", () => setSearchQuery(searchInput.value));

  searchClear.addEventListener("click", () => {
    searchInput.value = "";
    setSearchQuery("");
    searchInput.focus();
  });

  deleteModeBtn.addEventListener("click", () => setDeleteMode(!deleteMode));

  list.addEventListener("scroll", syncCardEdges);
  new MutationObserver(() => syncCardEdges()).observe(list, {
    attributes: true,
    attributeFilter: ["class"]
  });

  list.addEventListener("click", async event => {
    const card = event.target.closest(".card");
    if (!card) return;

    if (event.target.closest(".copy-btn")) {
      if (!deleteMode) await handleCopy(card);
      return;
    }

    if (event.target.closest(".card-confirm-cancel")) {
      clearPendingDelete();
      render();
      return;
    }

    if (event.target.closest(".card-confirm-delete")) {
      const id = card.dataset.id;
      clearPendingDelete();
      try {
        await removeAccount(id);
      } catch {
        showToast(t("saveFailed"), "error");
      }
      return;
    }

    if (event.target.closest(".remove-btn")) {
      askDelete(card.dataset.id);
    }
  });

  subscribe(() => render());
  subscribeLanguage(() => {
    resetList();
    render();
  });

  function clearOnLock() {
    lockEpoch++;
    searchQuery = "";
    searchInput.value = "";
    searchClear.hidden = true;
    deleteMode = false;
    clearPendingDelete();
    deleteModeBtn.classList.remove("btn-danger-active");
    deleteModeBtn.textContent = t("delete");
    codes.clear();
    resetList();
    countLabel.textContent = t("accountCount", { count: 0 });
  }

  return { render, clearOnLock };
}
