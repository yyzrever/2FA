import { byId, isImeEvent, setHidden } from "../dom.js";
import { subscribeLanguage, t } from "../i18n.js";
import { formatLockWait } from "../lockout.js";
import {
  createVault,
  getLockoutRemaining,
  getVaultState,
  isValidPin,
  loadLegacyAccounts,
  purgeOrphanLegacyAccounts,
  restoreSession,
  unlockVault,
  wipeVault
} from "../vault.js";
import { mountPinBoxes } from "./pin-boxes.js";

export function mountLockUi({ onUnlocked }) {
  const lockView = byId("lockView");
  const lockTitle = byId("lockTitle");
  const lockHint = byId("lockHint");
  const pinInputLabel = byId("pinInputLabel");
  const pinConfirmLabel = byId("pinConfirmLabel");
  const pinInputField = byId("pinInputField");
  const pinConfirmField = byId("pinConfirmField");
  const lockError = byId("lockError");
  const lockSubmit = byId("lockSubmit");
  const forgotPasscode = byId("forgotPasscode");
  const resetCancel = byId("resetCancel");

  let mode = "unlock";
  let busy = false;
  let lockTimer = 0;
  let wasLocked = false;

  const pinInput = mountPinBoxes(byId("pinInput"), {
    onChange: () => {
      if (!lockSubmit.disabled) showError("");
    },
    onComplete: () => {
      if (mode === "create") pinConfirm.focus();
      else if (mode === "unlock") submit();
    }
  });
  const pinConfirm = mountPinBoxes(byId("pinConfirm"), {
    onChange: () => {
      if (!lockSubmit.disabled) showError("");
    },
    onComplete: () => submit()
  });

  function creating() {
    return mode === "create";
  }

  function showError(message) {
    lockError.textContent = message;
    setHidden(lockError, !message);
  }

  function setLocked(locked) {
    pinInput.setDisabled(locked);
    pinConfirm.setDisabled(locked);
    lockSubmit.disabled = locked || busy;
  }

  function refreshCopy() {
    if (mode === "create") {
      lockTitle.textContent = t("createPinTitle");
      lockHint.textContent = t("createPinHint");
      lockSubmit.textContent = t("savePin");
    } else if (mode === "reset") {
      lockTitle.textContent = t("resetVaultTitle");
      lockHint.textContent = t("resetVaultHint");
      lockSubmit.textContent = t("resetVaultConfirm");
    } else {
      lockTitle.textContent = t("unlockTitle");
      lockHint.textContent = t("unlockHint");
      lockSubmit.textContent = t("unlock");
    }

    const destructive = mode === "reset";
    lockSubmit.classList.toggle("btn-primary", !destructive);
    lockSubmit.classList.toggle("btn-danger-solid", destructive);

    pinInputLabel.textContent = t("pinPlaceholder");
    pinConfirmLabel.textContent = t("confirmPin");
    pinInput.setLabel(t("pinPlaceholder"));
    pinConfirm.setLabel(t("confirmPin"));
    forgotPasscode.textContent = t("forgotPasscode");
    resetCancel.textContent = t("cancel");
  }

  function refreshLayout() {
    const showPins = mode === "create" || mode === "unlock";
    setHidden(pinInputField, !showPins);
    setHidden(pinConfirmField, mode !== "create");
    setHidden(forgotPasscode, mode !== "unlock");
    setHidden(resetCancel, mode !== "reset");
    setHidden(lockSubmit, false);
  }

  async function refreshLockout() {
    const remaining = mode === "unlock" ? await getLockoutRemaining() : 0;
    if (remaining > 0) {
      wasLocked = true;
      setLocked(true);
      showError(t("pinLocked", { time: formatLockWait(remaining, t) }));
      lockError.dataset.lockout = "1";
      return remaining;
    }

    setLocked(false);
    if (lockError.dataset.lockout === "1") showError("");
    lockError.dataset.lockout = "";
    if (wasLocked && !lockView.classList.contains("hidden") && mode === "unlock") focusPinField();
    wasLocked = false;
    return 0;
  }

  function startLockoutWatch() {
    clearInterval(lockTimer);
    lockTimer = setInterval(async () => {
      if (lockView.classList.contains("hidden") || mode !== "unlock") return;
      await refreshLockout();
    }, 1000);
  }

  function focusPinField() {
    if (lockView.classList.contains("hidden") || pinInput.isDisabled() || mode === "reset") {
      return;
    }

    const apply = () => {
      if (lockView.classList.contains("hidden") || pinInput.isDisabled()) return;
      pinInput.focus();
    };

    apply();
    requestAnimationFrame(apply);
    setTimeout(apply, 0);
    setTimeout(apply, 60);
  }

  async function showLock(nextMode) {
    mode = nextMode;
    pinInput.clear();
    pinConfirm.clear();
    showError("");
    refreshCopy();
    refreshLayout();
    setHidden(byId("setupView"), true);
    setHidden(byId("mainView"), true);
    setHidden(byId("passcodeView"), true);
    setHidden(byId("donateView"), true);
    setHidden(byId("privacyView"), true);
    setHidden(byId("languageView"), true);
    setHidden(byId("exportWarnView"), true);
    setHidden(byId("importPasscodeView"), true);
    setHidden(lockView, false);
    startLockoutWatch();
    const remaining = await refreshLockout();
    if (!remaining) focusPinField();
  }

  async function finishUnlock() {
    clearInterval(lockTimer);
    setHidden(lockView, true);
    await onUnlocked();
  }

  async function resetAndCreate() {
    await wipeVault();
    await showLock("create");
  }

  async function submit() {
    if (busy) return;

    if (mode === "reset") {
      busy = true;
      lockSubmit.disabled = true;
      try {
        await resetAndCreate();
      } catch {
        showError(t("saveFailed"));
      } finally {
        busy = false;
        lockSubmit.disabled = false;
      }
      return;
    }

    const remaining = creating() ? 0 : await getLockoutRemaining();
    if (remaining > 0) {
      lockError.dataset.lockout = "1";
      await refreshLockout();
      return;
    }

    const pin = pinInput.value;
    if (!isValidPin(pin)) {
      showError(t("pinInvalid"));
      pinInput.focus();
      return;
    }

    if (creating()) {
      const confirm = pinConfirm.value;
      if (!isValidPin(confirm) || pin !== confirm) {
        showError(t(isValidPin(confirm) ? "pinMismatch" : "pinInvalid"));
        pinConfirm.focus();
        return;
      }
    }

    busy = true;
    lockSubmit.disabled = true;
    try {
      if (creating()) {
        await createVault(pin, await loadLegacyAccounts());
      } else {
        await unlockVault(pin);
      }
      await finishUnlock();
    } catch (error) {
      pinInput.clear();
      pinConfirm.clear();
      if (error?.message === "pinLocked") {
        lockError.dataset.lockout = "1";
        await refreshLockout();
      } else if (error?.message === "vaultExists") {
        if (await restoreSession()) {
          await finishUnlock();
          return;
        }
        const state = await getVaultState();
        await showLock(state === "missing" ? "create" : "unlock");
      } else {
        const key = error?.message;
        showError(t(
          key === "pinWrong" || key === "pinInvalid" || key === "vaultDamaged"
            ? key
            : "saveFailed"
        ));
        pinInput.focus();
      }
    } finally {
      busy = false;
      if (mode === "unlock") await refreshLockout();
      else lockSubmit.disabled = false;
    }
  }

  lockSubmit.addEventListener("click", submit);
  forgotPasscode.addEventListener("click", () => showLock("reset"));
  resetCancel.addEventListener("click", async () => {
    const state = await getVaultState();
    await showLock(state === "missing" ? "create" : "unlock");
  });
  lockView.addEventListener("keydown", event => {
    if (event.key !== "Enter" || isImeEvent(event)) return;
    if (event.target === resetCancel) return;
    if (event.target === forgotPasscode) {
      event.preventDefault();
      showLock("reset");
      return;
    }
    event.preventDefault();
    submit();
  });

  window.addEventListener("focus", () => {
    if (!lockView.classList.contains("hidden")) focusPinField();
  });

  subscribeLanguage(() => {
    if (!lockView.classList.contains("hidden")) {
      refreshCopy();
      refreshLockout();
    }
  });

  return {
    async start() {
      await purgeOrphanLegacyAccounts();
      if (await restoreSession()) {
        setHidden(lockView, true);
        await onUnlocked();
        return;
      }

      const state = await getVaultState();
      await showLock(state === "missing" ? "create" : "unlock");
    }
  };
}
