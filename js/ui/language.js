import { byId, setHidden } from "../dom.js";
import {
  LANGUAGES,
  getLanguage,
  hasChosenLanguage,
  setLanguage,
  subscribeLanguage,
  t
} from "../i18n.js";
import { showToast } from "./toast.js";

function renderLanguageList(container, selectedId) {
  const buttons = LANGUAGES.map(language => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "language-btn";
    button.dataset.language = language.id;
    button.textContent = language.nativeName;
    button.classList.toggle("active", language.id === selectedId);
    button.setAttribute("aria-pressed", String(language.id === selectedId));
    return button;
  });
  container.replaceChildren(...buttons);
}

async function persistLanguage(language) {
  try {
    await setLanguage(language);
    return true;
  } catch {
    showToast(t("saveFailed"), "error");
    return false;
  }
}

export function mountLanguageUi({ showView, onReady }) {
  const setupView = byId("setupView");
  const languageLink = byId("languageLink");
  const languageBack = byId("languageBack");
  const setupList = byId("setupLanguageList");
  const languageList = byId("languageList");
  const setupContinue = byId("setupContinue");

  let pendingLanguage = getLanguage();

  function refreshLists() {
    renderLanguageList(setupList, pendingLanguage);
    renderLanguageList(languageList, getLanguage());
  }

  function showSetupIfNeeded() {
    const needed = !hasChosenLanguage();
    setHidden(setupView, !needed);
    setHidden(byId("mainView"), true);
    setHidden(byId("lockView"), true);
    setHidden(byId("passcodeView"), true);
    setHidden(byId("importPasscodeView"), true);
    if (needed) {
      pendingLanguage = getLanguage();
      refreshLists();
    }
    return needed;
  }

  setupList.addEventListener("click", async event => {
    const button = event.target.closest(".language-btn");
    if (!button) return;
    pendingLanguage = button.dataset.language;
    await setLanguage(pendingLanguage, { persist: false });
    refreshLists();
  });

  setupContinue.addEventListener("click", async () => {
    if (!(await persistLanguage(pendingLanguage))) return;
    setHidden(setupView, true);
    await onReady();
  });

  languageLink.addEventListener("click", event => {
    event.preventDefault();
    refreshLists();
    showView("languageView");
  });

  languageBack.addEventListener("click", () => showView("mainView"));

  languageList.addEventListener("click", async event => {
    const button = event.target.closest(".language-btn");
    if (!button) return;
    await persistLanguage(button.dataset.language);
    refreshLists();
  });

  subscribeLanguage(() => {
    setupContinue.textContent = t("continue");
    refreshLists();
  });

  refreshLists();
  showSetupIfNeeded();
}
