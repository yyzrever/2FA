import { byId, flashButton, setHidden } from "../dom.js";
import { getAccounts, removeAccount, subscribe } from "../account-store.js";
import { currentCounter, generateTOTP, secondsRemaining } from "../totp.js";
import { codeUrgencyClass } from "./timer.js";
import { showToast } from "./toast.js";

const CARD_MARKUP = `
  <button class="remove-btn hidden" type="button" aria-label="Remove account">−</button>
  <div class="card-inner">
    <div class="card-left">
      <div class="card-issuer"></div>
      <div class="card-account"></div>
    </div>
    <div class="card-right">
      <div class="card-code"></div>
      <button class="copy-btn" type="button">Copy</button>
    </div>
  </div>
`;

const INVALID_CODE_LABEL = "Invalid";

function formatCode(code) {
  return `${code.slice(0, 3)} ${code.slice(3)}`;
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
  let cachedCounter = -1;
  let lastOrder = "";
  let renderQueued = false;
  let pendingRender = null;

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

  async function refreshCodes(entries) {
    const counter = currentCounter();
    const stale = counter !== cachedCounter || entries.some(entry => !codes.has(entry.id));
    if (!stale) return;

    const results = await Promise.all(
      entries.map(async entry => {
        try {
          return [entry.id, await generateTOTP(entry.secret)];
        } catch {
          return [entry.id, null];
        }
      })
    );

    codes.clear();
    for (const [id, code] of results) codes.set(id, code);
    cachedCounter = counter;
  }

  function updateCard(card, entry, urgency) {
    const code = codes.get(entry.id) ?? null;
    card.querySelector(".card-issuer").textContent = entry.issuer;
    card.querySelector(".card-account").textContent = entry.account;

    const codeEl = card.querySelector(".card-code");
    codeEl.textContent = code ? formatCode(code) : INVALID_CODE_LABEL;
    codeEl.className = `card-code ${code ? urgency : "expiring"}`.trim();

    card.dataset.code = code ?? "";
    card.querySelector(".copy-btn").disabled = !code;
    setHidden(card.querySelector(".remove-btn"), !deleteMode);
  }

  async function draw() {
    const entries = getAccounts();
    countLabel.textContent = `${entries.length} account${entries.length === 1 ? "" : "s"}`;

    if (!entries.length) {
      showEmptyState("🔑", "No accounts yet. Add one below.");
      return;
    }

    await refreshCodes(entries);

    const matches = filterAccounts(entries, searchQuery);
    if (!matches.length) {
      showEmptyState("🔍", `No results for "${searchQuery}"`);
      return;
    }

    const urgency = codeUrgencyClass(secondsRemaining());
    const visible = [];

    for (const entry of matches) {
      let card = cards.get(entry.id);
      if (!card) {
        card = createCard(entry.id);
        cards.set(entry.id, card);
      }
      updateCard(card, entry, urgency);
      visible.push(card);
    }

    const visibleIds = new Set(matches.map(entry => entry.id));
    const order = matches.map(entry => entry.id).join("|");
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
      } finally {
        pendingRender = null;
      }
    })();

    return pendingRender;
  }

  function resetList() {
    list.replaceChildren();
    cards.clear();
    lastOrder = "";
  }

  function setDeleteMode(enabled) {
    deleteMode = enabled;
    deleteModeBtn.textContent = enabled ? "Done" : "Delete";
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
      await navigator.clipboard.writeText(code);
      flashButton(card.querySelector(".copy-btn"), "Copied!", "copied");
    } catch {
      showToast("Couldn't copy to clipboard.", "error");
    }
  }

  searchInput.addEventListener("input", () => setSearchQuery(searchInput.value));

  searchClear.addEventListener("click", () => {
    searchInput.value = "";
    setSearchQuery("");
    searchInput.focus();
  });

  deleteModeBtn.addEventListener("click", () => setDeleteMode(!deleteMode));

  list.addEventListener("click", async event => {
    const card = event.target.closest(".card");
    if (!card) return;

    if (event.target.closest(".copy-btn")) {
      await handleCopy(card);
      return;
    }

    if (event.target.closest(".remove-btn")) {
      await removeAccount(card.dataset.id);
    }
  });

  subscribe(() => render());

  return { render };
}
