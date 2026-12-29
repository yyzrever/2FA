import { byId, isImeEvent, setHidden } from "../dom.js";
import { addAccounts, getAccounts, hasSecret } from "../account-store.js";
import { subscribeLanguage, t, tError } from "../i18n.js";
import {
  MAX_ACCOUNT_LENGTH,
  MAX_ISSUER_LENGTH,
  createAccount,
  hasUnsupportedDigits,
  isUsableSecret,
  parseOtpauthUri
} from "../otpauth.js";
import { isMigrationUri, parseMigrationUri } from "../otpauth-migration.js";
import { defaultTotpOptions } from "../totp.js";
import { formatImportMessage } from "../backup.js";
import { decodeQrFromFile } from "../qr-scanner.js";
import { showToast } from "./toast.js";

export function mountAddAccountForm() {
  const form = byId("addForm");
  const toggle = byId("addToggle");
  const cancelBtn = byId("cancelBtn");
  const addBtn = byId("addBtn");
  const issuerInput = byId("issuer");
  const accountInput = byId("account");
  const secretInput = byId("secret");
  const formError = byId("formError");
  const tabs = byId("secretTabs");
  const typeTab = byId("tabType");
  const scanTab = byId("tabScan");
  const typePane = byId("secretTypePane");
  const scanPane = byId("secretScanPane");
  const qrInput = byId("qrFileInput");
  const qrStatus = byId("qrStatus");
  const qrUploadText = byId("qrUploadText");

  let totpOptions = defaultTotpOptions();
  let qrBusy = false;
  let scanId = 0;

  issuerInput.maxLength = MAX_ISSUER_LENGTH;
  accountInput.maxLength = MAX_ACCOUNT_LENGTH;

  function showError(message) {
    formError.textContent = message;
    setHidden(formError, false);
  }

  function clearError() {
    formError.textContent = "";
    setHidden(formError, true);
  }

  function showQrStatus(message, type) {
    qrStatus.textContent = message;
    qrStatus.className = `qr-status ${type}`;
  }

  function clearQrStatus() {
    qrStatus.textContent = "";
    qrStatus.className = "qr-status hidden";
  }

  function selectTab(scanning) {
    typeTab.classList.toggle("active", !scanning);
    scanTab.classList.toggle("active", scanning);
    setHidden(typePane, scanning);
    setHidden(scanPane, !scanning);
  }

  function setUploadLabel() {
    qrUploadText.textContent = qrBusy ? t("readingQr") : t("uploadQr");
  }

  function resetForm() {
    issuerInput.value = "";
    accountInput.value = "";
    secretInput.value = "";
    totpOptions = defaultTotpOptions();
    qrBusy = false;
    scanId++;
    selectTab(false);
    setHidden(tabs, false);
    clearQrStatus();
    clearError();
    setUploadLabel();
  }

  function setToggleState(open) {
    toggle.classList.toggle("add-toggle-close", open);
    toggle.textContent = open ? t("close") : t("addAccount");
    toggle.setAttribute("aria-expanded", String(open));
  }

  function openForm() {
    form.classList.add("open");
    setHidden(byId("list"), true);
    setToggleState(true);
    issuerInput.focus();
  }

  function closeForm() {
    form.classList.remove("open");
    setHidden(byId("list"), false);
    setToggleState(false);
    resetForm();
  }

  function applyScannedAccount(entry) {
    issuerInput.value = entry.issuer;
    accountInput.value = entry.account;
    secretInput.value = entry.secret;
    totpOptions = {
      algorithm: entry.algorithm,
      digits: entry.digits,
      period: entry.period
    };
    setHidden(tabs, true);
    selectTab(false);
    clearError();
  }

  function validate() {
    const issuer = issuerInput.value.trim();
    const account = accountInput.value.trim();
    const secret = secretInput.value;

    if (!secret.trim() && !issuer && !account) return t("fillAll");
    if (!secret.trim()) return t("secretRequired");
    if (!issuer && !account) return t("nameRequired");
    if (!isUsableSecret(secret)) return t("invalidSecret");
    if (hasSecret(secret)) return t("alreadyAdded");
    return null;
  }

  toggle.addEventListener("click", () => {
    if (form.classList.contains("open")) {
      closeForm();
      return;
    }
    openForm();
  });

  cancelBtn.addEventListener("click", closeForm);

  typeTab.addEventListener("click", () => selectTab(false));
  scanTab.addEventListener("click", () => selectTab(true));

  [issuerInput, accountInput, secretInput].forEach(input =>
    input.addEventListener("input", clearError)
  );

  qrInput.addEventListener("change", async () => {
    const file = qrInput.files?.[0];
    qrInput.value = "";
    if (!file) return;

    const currentScan = ++scanId;
    clearQrStatus();
    qrBusy = true;
    setUploadLabel();

    try {
      const raw = await decodeQrFromFile(file);
      if (currentScan !== scanId) return;
      if (!raw) {
        showQrStatus(t("noQrFound"), "error");
        return;
      }

      if (isMigrationUri(raw)) {
        const migrated = parseMigrationUri(raw);
        if (!migrated.accounts.length && !migrated.skippedHotp) {
          showQrStatus(t("unusableQr"), "error");
          return;
        }

        if (migrated.accounts.length === 1 && !migrated.skippedHotp) {
          if (hasUnsupportedDigits(migrated.accounts[0])) {
            showQrStatus(t("unsupportedDigits"), "error");
            return;
          }
          const account = createAccount(migrated.accounts[0]);
          if (!account) {
            showQrStatus(t("unusableQr"), "error");
            return;
          }
          applyScannedAccount(account);
          clearQrStatus();
          return;
        }

        const existing = new Set(getAccounts().map(entry => entry.secret));
        const added = [];
        let duplicates = 0;
        let skipped = 0;
        let skippedDigits = 0;
        const skippedHotp = migrated.skippedHotp;

        for (const entry of migrated.accounts) {
          if (hasUnsupportedDigits(entry)) {
            skippedDigits++;
            continue;
          }
          const account = createAccount(entry);
          if (!account) {
            skipped++;
            continue;
          }
          if (existing.has(account.secret)) {
            duplicates++;
            continue;
          }
          existing.add(account.secret);
          added.push(account);
        }

        if (!added.length && !duplicates && !skipped && !skippedDigits && !skippedHotp) {
          showQrStatus(t("unusableQr"), "error");
          return;
        }

        if (!added.length && skippedHotp && !duplicates && !skipped && !skippedDigits) {
          showQrStatus(t("hotpUnsupported"), "error");
          return;
        }

        try {
          if (added.length) await addAccounts(added);
        } catch {
          showQrStatus(t("saveFailed"), "error");
          return;
        }
        closeForm();
        const summary = formatImportMessage({ added, duplicates, skipped, skippedDigits, skippedHotp }, t);
        showToast(summary.text, summary.type);
        return;
      }

      if (hasUnsupportedDigits(raw)) {
        showQrStatus(t("unsupportedDigits"), "error");
        return;
      }

      const entry = parseOtpauthUri(raw);
      if (!entry) {
        showQrStatus(t("unusableQr"), "error");
        return;
      }

      applyScannedAccount(entry);
      clearQrStatus();
    } catch (error) {
      if (currentScan !== scanId) return;
      const fallback = error?.message === "saveFailed" ? "saveFailed" : "imageReadFailed";
      showQrStatus(`❌ ${tError(error, fallback)}`, "error");
    } finally {
      if (currentScan === scanId) {
        qrBusy = false;
        setUploadLabel();
      }
    }
  });

  async function submitForm() {
    const problem = validate();
    if (problem) {
      showError(problem);
      return;
    }

    const entry = createAccount({
      issuer: issuerInput.value,
      account: accountInput.value,
      secret: secretInput.value,
      ...totpOptions
    });

    if (!entry) {
      showError(t("addFailed"));
      return;
    }

    addBtn.disabled = true;
    try {
      await addAccounts([entry]);
      closeForm();
    } catch {
      showError(t("saveFailed"));
    } finally {
      addBtn.disabled = false;
    }
  }

  addBtn.addEventListener("click", submitForm);

  form.addEventListener("keydown", event => {
    if (event.key !== "Enter" || isImeEvent(event)) return;
    if (event.target === cancelBtn) {
      event.preventDefault();
      closeForm();
      return;
    }
    if (event.target === typeTab) {
      event.preventDefault();
      selectTab(false);
      return;
    }
    if (event.target === scanTab) {
      event.preventDefault();
      selectTab(true);
      return;
    }
    event.preventDefault();
    submitForm();
  });

  subscribeLanguage(() => {
    setUploadLabel();
    setToggleState(form.classList.contains("open"));
    if (!formError.classList.contains("hidden") && formError.textContent) {
      const problem = validate();
      if (problem) showError(problem);
    }
  });

  function resetOnHide() {
    if (form.classList.contains("open")) closeForm();
  }

  window.addEventListener("pagehide", resetOnHide);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") resetOnHide();
  });

  closeForm();

  return { close: closeForm };
}
