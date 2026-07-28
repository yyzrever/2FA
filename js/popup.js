import { initAccountStore } from "./account-store.js";
import { mountAccountList } from "./ui/account-list.js";
import { mountAddAccountForm } from "./ui/add-account.js";
import { mountBackupControls } from "./ui/backup-controls.js";
import { mountOverlayViews } from "./ui/overlay-views.js";
import { mountTimer } from "./ui/timer.js";
import { showToast } from "./ui/toast.js";

const TICK_INTERVAL_MS = 1000;

async function start() {
  const updateTimer = mountTimer();
  const accountList = mountAccountList();

  mountAddAccountForm();
  mountBackupControls();
  mountOverlayViews();

  await initAccountStore();

  updateTimer();
  await accountList.render();

  setInterval(() => {
    updateTimer();
    accountList.render();
  }, TICK_INTERVAL_MS);
}

start().catch(error => {
  console.error(error);
  showToast("Something went wrong loading your accounts.", "error");
});
