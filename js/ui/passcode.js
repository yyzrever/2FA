import { byId, isImeEvent, setHidden } from "../dom.js";
import { subscribeLanguage, t } from "../i18n.js";
import { formatLockWait } from "../lockout.js";
import { changePasscode, getLockoutRemaining, isValidPin } from "../vault.js";
import { mountPinBoxes } from "./pin-boxes.js";
import { showToast } from "./toast.js";

export function mountPasscodeUi({ showView }) {
  const passcodeLink = byId("passcodeLink");
  const passcodeView = byId("passcodeView");
  const passcodeBack = byId("passcodeBack");
  const currentPinLabel = byId("currentPinLabel");
  const newPinLabel = byId("newPinLabel");
  const confirmNewPinLabel = byId("confirmNewPinLabel");
  const passcodeError = byId("passcodeError");
  const passcodeSubmit = byId("passcodeSubmit");
  const passcodeHint = byId("passcodeHint");

  let busy = false;
  let lockTimer = 0;

  const currentPin = mountPinBoxes(byId("currentPin"), {
    onChange: () => {
      if (!passcodeSubmit.disabled) showError("");
    },
    onComplete: () => newPin.focus()
  });
  const newPin = mountPinBoxes(byId("newPin"), {
    onChange: () => {
      if (!passcodeSubmit.disabled) showError("");
    },
    onComplete: () => confirmNewPin.focus()
  });
  const confirmNewPin = mountPinBoxes(byId("confirmNewPin"), {
    onChange: () => {
      if (!passcodeSubmit.disabled) showError("");
    },
    onComplete: () => submit()
  });

  function showError(message) {
    passcodeError.textContent = message;
    setHidden(passcodeError, !message);
  }

  function setLocked(locked) {
    currentPin.setDisabled(locked);
    newPin.setDisabled(locked);
    confirmNewPin.setDisabled(locked);
    passcodeSubmit.disabled = locked || busy;
  }

  function refreshCopy() {
    passcodeHint.textContent = t("changePasscodeHint");
    currentPinLabel.textContent = t("currentPasscode");
    newPinLabel.textContent = t("newPasscode");
    confirmNewPinLabel.textContent = t("confirmNewPasscode");
    currentPin.setLabel(t("currentPasscode"));
    newPin.setLabel(t("newPasscode"));
    confirmNewPin.setLabel(t("confirmNewPasscode"));
    passcodeSubmit.textContent = t("savePasscode");
  }

  async function refreshLockout() {
    const remaining = await getLockoutRemaining();
    if (remaining > 0) {
      setLocked(true);
      showError(t("pinLocked", { time: formatLockWait(remaining, t) }));
      passcodeError.dataset.lockout = "1";
      return remaining;
    }

    setLocked(false);
    if (passcodeError.dataset.lockout === "1") showError("");
    passcodeError.dataset.lockout = "";
    return 0;
  }

  function startLockoutWatch() {
    clearInterval(lockTimer);
    lockTimer = setInterval(() => {
      if (!passcodeView.classList.contains("hidden")) refreshLockout();
    }, 1000);
  }

  function resetForm() {
    currentPin.clear();
    newPin.clear();
    confirmNewPin.clear();
    showError("");
    refreshCopy();
  }

  async function openView() {
    resetForm();
    showView("passcodeView");
    startLockoutWatch();
    const remaining = await refreshLockout();
    if (!remaining) currentPin.focus();
  }

  async function submit() {
    if (busy) return;

    const remaining = await getLockoutRemaining();
    if (remaining > 0) {
      await refreshLockout();
      return;
    }

    const current = currentPin.value;
    const next = newPin.value;
    const confirm = confirmNewPin.value;

    if (!isValidPin(current) || !isValidPin(next) || !isValidPin(confirm)) {
      showError(t("pinInvalid"));
      currentPin.focus();
      return;
    }
    if (next !== confirm) {
      showError(t("pinMismatch"));
      confirmNewPin.clear();
      confirmNewPin.focus();
      return;
    }
    if (current === next) {
      showError(t("pinSame"));
      newPin.focus();
      return;
    }

    busy = true;
    passcodeSubmit.disabled = true;
    try {
      await changePasscode(current, next);
      clearInterval(lockTimer);
      resetForm();
      showView("mainView");
      showToast(t("passcodeChanged"));
    } catch (error) {
      const key = error?.message;
      if (key === "pinWrong" || key === "pinLocked") {
        currentPin.clear();
      }
      if (key === "pinLocked") {
        await refreshLockout();
      } else {
        showError(t(
          key === "pinWrong" || key === "pinInvalid" || key === "pinSame" || key === "vaultDamaged"
            ? key
            : "saveFailed"
        ));
        currentPin.focus();
      }
    } finally {
      busy = false;
      await refreshLockout();
    }
  }

  passcodeLink.addEventListener("click", event => {
    event.preventDefault();
    openView();
  });
  function goBack() {
    clearInterval(lockTimer);
    resetForm();
    showView("mainView");
  }

  passcodeBack.addEventListener("click", goBack);
  passcodeSubmit.addEventListener("click", submit);
  passcodeView.addEventListener("keydown", event => {
    if (event.key !== "Enter" || isImeEvent(event)) return;
    if (event.target === passcodeBack) {
      event.preventDefault();
      goBack();
      return;
    }
    event.preventDefault();
    submit();
  });

  subscribeLanguage(() => {
    if (!passcodeView.classList.contains("hidden")) {
      refreshCopy();
      refreshLockout();
    }
  });

  refreshCopy();
}
