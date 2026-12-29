import { byId, isImeEvent, readFileAsText, setHidden } from "../dom.js";
import { addAccounts, getAccounts } from "../account-store.js";
import {
  MAX_BACKUP_BYTES,
  backupFileName,
  buildEncryptedBackup,
  decryptBackupFile,
  formatImportMessage,
  inspectBackup,
  parseBackup
} from "../backup.js";
import { subscribeLanguage, t, tError } from "../i18n.js";
import { formatLockWait } from "../lockout.js";
import { getLockoutRemaining, isValidPin, verifyPasscode } from "../vault.js";
import { mountPinBoxes } from "./pin-boxes.js";
import { showToast } from "./toast.js";

function downloadText(text, fileName) {
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.rel = "noopener";
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

export function mountBackupControls({ showView }) {
  const importInput = byId("importFileInput");
  const exportBtn = byId("exportBtn");
  const exportBack = byId("exportBack");
  const exportCancel = byId("exportCancel");
  const exportConfirm = byId("exportConfirm");
  const exportWarnView = byId("exportWarnView");
  const exportPinLabel = byId("exportPinLabel");
  const exportError = byId("exportError");
  const importPasscodeView = byId("importPasscodeView");
  const importPasscodeBack = byId("importPasscodeBack");
  const importPasscodeHint = byId("importPasscodeHint");
  const importPinLabel = byId("importPinLabel");
  const importError = byId("importError");
  const importConfirm = byId("importConfirm");
  const importCancel = byId("importCancel");

  let pendingImportText = "";
  let exportBusy = false;
  let importBusy = false;
  let lockTimer = 0;

  const exportPin = mountPinBoxes(byId("exportPin"), {
    onChange: () => showExportError(""),
    onComplete: () => exportAccounts()
  });
  const importPin = mountPinBoxes(byId("importPin"), {
    onChange: () => showImportError(""),
    onComplete: () => finishEncryptedImport()
  });

  function showExportError(message) {
    exportError.textContent = message;
    setHidden(exportError, !message);
  }

  function showImportError(message) {
    importError.textContent = message;
    setHidden(importError, !message);
  }

  function refreshCopy() {
    exportPinLabel.textContent = t("exportPasscode");
    exportPin.setLabel(t("exportPasscode"));
    importPasscodeHint.textContent = t("importPasscodeHint");
    importPinLabel.textContent = t("importPasscode");
    importPin.setLabel(t("importPasscode"));
    importConfirm.textContent = t("import");
  }

  async function refreshExportLockout() {
    const remaining = await getLockoutRemaining();
    exportPin.setDisabled(remaining > 0 || exportBusy);
    exportConfirm.disabled = remaining > 0 || exportBusy;
    if (remaining > 0) {
      showExportError(t("pinLocked", { time: formatLockWait(remaining, t) }));
      exportError.dataset.lockout = "1";
      return remaining;
    }
    if (exportError.dataset.lockout === "1") showExportError("");
    exportError.dataset.lockout = "";
    return 0;
  }

  function startLockoutWatch() {
    clearInterval(lockTimer);
    lockTimer = setInterval(() => {
      if (!exportWarnView.classList.contains("hidden")) refreshExportLockout();
    }, 1000);
  }

  async function importParsed(text) {
    const result = parseBackup(text, getAccounts());
    if (result.error) {
      showToast(t(result.error), "error");
      return false;
    }

    try {
      await addAccounts(result.added);
    } catch {
      showToast(t("saveFailed"), "error");
      return false;
    }

    const summary = formatImportMessage(result, t);
    showToast(summary.text, summary.type);
    return true;
  }

  async function exportAccounts() {
    if (exportBusy) return;

    const remaining = await refreshExportLockout();
    if (remaining > 0) return;

    const pin = exportPin.value;
    if (!isValidPin(pin)) {
      showExportError(t("pinInvalid"));
      exportPin.focus();
      return;
    }

    const accounts = getAccounts();
    if (!accounts.length) {
      showToast(t("nothingToExport"), "error");
      showView("mainView");
      return;
    }

    exportBusy = true;
    exportConfirm.disabled = true;
    try {
      await verifyPasscode(pin);
      const exportedAt = new Date();
      downloadText(await buildEncryptedBackup(accounts, pin, exportedAt), backupFileName(exportedAt));
      exportPin.clear();
      showView("mainView");
      showToast(`${t("exportedCount", { count: accounts.length })} ${t("exportWarningText")}`);
    } catch (error) {
      exportPin.clear();
      const key = error?.message;
      if (key === "pinLocked") {
        await refreshExportLockout();
      } else {
        showExportError(t(key === "pinWrong" || key === "pinInvalid" || key === "vaultDamaged" ? key : "saveFailed"));
        exportPin.focus();
      }
    } finally {
      exportBusy = false;
      await refreshExportLockout();
    }
  }

  async function finishEncryptedImport() {
    if (importBusy) return;
    const pin = importPin.value;
    if (!isValidPin(pin)) {
      showImportError(t("pinInvalid"));
      importPin.focus();
      return;
    }

    importBusy = true;
    importConfirm.disabled = true;
    try {
      const plaintext = await decryptBackupFile(pendingImportText, pin);
      const imported = await importParsed(plaintext);
      if (imported) {
        pendingImportText = "";
        importPin.clear();
        showView("mainView");
      } else {
        importPin.clear();
        importPin.focus();
      }
    } catch (error) {
      importPin.clear();
      const key = error?.message;
      showImportError(t(
        key === "backupWrongPasscode" || key === "pinInvalid" || key === "invalidJson"
          ? key
          : "saveFailed"
      ));
      importPin.focus();
    } finally {
      importBusy = false;
      importConfirm.disabled = false;
    }
  }

  function closeImportPasscode() {
    pendingImportText = "";
    importPin.clear();
    showImportError("");
    showView("mainView");
  }

  importInput.addEventListener("change", async () => {
    const file = importInput.files?.[0];
    importInput.value = "";
    if (!file) return;

    let text;
    try {
      text = await readFileAsText(file, MAX_BACKUP_BYTES);
    } catch (error) {
      showToast(tError(error), "error");
      return;
    }

    const inspected = inspectBackup(text);
    if (inspected.kind === "encrypted") {
      pendingImportText = text;
      importPin.clear();
      showImportError("");
      refreshCopy();
      showView("importPasscodeView");
      importPin.focus();
      return;
    }

    await importParsed(text);
  });

  exportBtn.addEventListener("click", async () => {
    if (!getAccounts().length) {
      showToast(t("nothingToExport"), "error");
      return;
    }
    exportPin.clear();
    showExportError("");
    refreshCopy();
    showView("exportWarnView");
    startLockoutWatch();
    const remaining = await refreshExportLockout();
    if (!remaining) exportPin.focus();
  });

  function closeExport() {
    clearInterval(lockTimer);
    exportPin.clear();
    showExportError("");
    showView("mainView");
  }

  exportBack.addEventListener("click", closeExport);
  exportCancel.addEventListener("click", closeExport);
  exportConfirm.addEventListener("click", exportAccounts);
  exportWarnView.addEventListener("keydown", event => {
    if (event.key !== "Enter" || isImeEvent(event)) return;
    if (event.target === exportBack || event.target === exportCancel) {
      event.preventDefault();
      closeExport();
      return;
    }
    event.preventDefault();
    exportAccounts();
  });

  importPasscodeBack.addEventListener("click", closeImportPasscode);
  importCancel.addEventListener("click", closeImportPasscode);
  importConfirm.addEventListener("click", finishEncryptedImport);
  importPasscodeView.addEventListener("keydown", event => {
    if (event.key !== "Enter" || isImeEvent(event)) return;
    if (event.target === importPasscodeBack || event.target === importCancel) {
      event.preventDefault();
      closeImportPasscode();
      return;
    }
    event.preventDefault();
    finishEncryptedImport();
  });

  subscribeLanguage(refreshCopy);
  refreshCopy();
}
