import { byId, readFileAsText } from "../dom.js";
import { addAccounts, getAccounts } from "../account-store.js";
import {
  MAX_BACKUP_BYTES,
  backupFileName,
  buildBackup,
  describeImport,
  parseBackup
} from "../backup.js";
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

export function mountBackupControls() {
  const importInput = byId("importFileInput");
  const exportBtn = byId("exportBtn");

  importInput.addEventListener("change", async () => {
    const file = importInput.files?.[0];
    importInput.value = "";
    if (!file) return;

    let text;
    try {
      text = await readFileAsText(file, MAX_BACKUP_BYTES);
    } catch (error) {
      showToast(error.message || "Couldn't read that file.", "error");
      return;
    }

    const result = parseBackup(text, getAccounts());
    if (result.error) {
      showToast(result.error, "error");
      return;
    }

    await addAccounts(result.added);

    const { message, type } = describeImport(result);
    showToast(message, type);
  });

  exportBtn.addEventListener("click", () => {
    const accounts = getAccounts();
    if (!accounts.length) {
      showToast("There are no accounts to export.", "error");
      return;
    }

    const exportedAt = new Date();
    downloadText(buildBackup(accounts, exportedAt), backupFileName(exportedAt));
    showToast(`Exported ${accounts.length} account${accounts.length === 1 ? "" : "s"}.`);
  });
}
