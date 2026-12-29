import { clearAccountStore, getAccounts, initAccountStore, watchStoredAccounts } from "./account-store.js";
import { hasChosenLanguage, initI18n, subscribeLanguage, t } from "./i18n.js";
import { mountAccountList } from "./ui/account-list.js";
import { mountAddAccountForm } from "./ui/add-account.js";
import { mountBackupControls } from "./ui/backup-controls.js";
import { mountLanguageUi } from "./ui/language.js";
import { mountLockUi } from "./ui/lock.js";
import { mountOverlayViews } from "./ui/overlay-views.js";
import { mountPasscodeUi } from "./ui/passcode.js";
import { mountTimer } from "./ui/timer.js";
import { showToast } from "./ui/toast.js";
import { TOTP_PERIOD_SECONDS, clearTotpKeyCache, secondsRemaining } from "./totp.js";
import { getVaultState, lockVault, restoreSession, watchVaultLock } from "./vault.js";
import { byId } from "./dom.js";

function displayTimerState(accounts) {
  const periods = [...new Set(accounts.map(entry => entry.period || TOTP_PERIOD_SECONDS))];
  if (periods.length <= 1) {
    return periods[0] || TOTP_PERIOD_SECONDS;
  }

  const now = Date.now();
  let remaining = Infinity;
  let period = TOTP_PERIOD_SECONDS;
  for (const nextPeriod of periods) {
    const nextRemaining = secondsRemaining(now, nextPeriod);
    if (nextRemaining < remaining) {
      remaining = nextRemaining;
      period = nextPeriod;
    }
  }

  return { mixed: true, period, remaining };
}

function msUntilNextSecond() {
  return 1000 - (Date.now() % 1000);
}

async function start() {
  await initI18n();
  document.body.classList.remove("booting");

  const updateTimer = mountTimer();
  const { showView } = mountOverlayViews();
  const accountList = mountAccountList();

  const addAccountForm = mountAddAccountForm();
  mountBackupControls({ showView });
  mountPasscodeUi({ showView });

  let unlocked = false;
  let ticking = false;
  let vaultSync = Promise.resolve();
  const lockNowBtn = byId("lockNowBtn");

  const tick = async () => {
    if (!unlocked) return;
    try {
      updateTimer(displayTimerState(getAccounts()));
      await accountList.render();
      if (!unlocked) accountList.clearOnLock();
    } catch (error) {
      console.error(error);
    }
  };

  const schedule = () => {
    setTimeout(async () => {
      await tick();
      schedule();
    }, msUntilNextSecond());
  };

  async function onUnlocked() {
    if (unlocked) return;
    unlocked = true;
    try {
      await initAccountStore();
    } catch (error) {
      console.error(error);
      unlocked = false;
      await lockThisTab();
      return;
    }
    if (!unlocked) {
      clearAccountStore();
      clearTotpKeyCache();
      accountList.clearOnLock();
      return;
    }
    showView("mainView");
    await tick();
    if (!ticking) {
      ticking = true;
      schedule();
    }
  }

  const lockUi = mountLockUi({ onUnlocked });
  mountLanguageUi({
    showView,
    onReady: () => lockUi.start()
  });

  async function lockThisTab() {
    if (unlocked) unlocked = false;
    addAccountForm.close();
    clearAccountStore();
    clearTotpKeyCache();
    accountList.clearOnLock();
    await lockUi.start();
  }

  async function syncVaultFromStorage() {
    const restored = await restoreSession();
    if (restored) {
      if (!unlocked) {
        await lockUi.start();
        return;
      }
      try {
        await initAccountStore();
        await tick();
      } catch (error) {
        console.error(error);
        await lockThisTab();
      }
      return;
    }

    if (unlocked) {
      await lockThisTab();
      return;
    }

    if ((await getVaultState()) !== "ready") await lockUi.start();
  }

  lockNowBtn.addEventListener("click", async () => {
    if (!unlocked) return;
    unlocked = false;
    await lockVault();
    await lockThisTab();
  });

  function queueVaultSync() {
    vaultSync = vaultSync.then(syncVaultFromStorage, syncVaultFromStorage);
  }

  watchVaultLock(queueVaultSync);
  watchStoredAccounts(queueVaultSync);

  subscribeLanguage(() => {
    lockNowBtn.textContent = t("lockNow");
    lockNowBtn.setAttribute("aria-label", t("lockNow"));
    tick();
  });
  lockNowBtn.textContent = t("lockNow");
  lockNowBtn.setAttribute("aria-label", t("lockNow"));

  if (hasChosenLanguage()) await lockUi.start();
}

start().catch(error => {
  document.body.classList.remove("booting");
  console.error(error);
  showToast(t("loadFailed"), "error");
});
