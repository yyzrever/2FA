import { byId, setHidden } from "../dom.js";
import { addAccounts, hasSecret } from "../account-store.js";
import { createAccount, isUsableSecret, parseOtpauthUri } from "../otpauth.js";
import { decodeQrFromFile } from "../qr-scanner.js";

const UPLOAD_IDLE_LABEL = "📂 Upload QR image";
const UPLOAD_BUSY_LABEL = "⏳ Reading...";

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

  function resetForm() {
    issuerInput.value = "";
    accountInput.value = "";
    secretInput.value = "";
    selectTab(false);
    setHidden(tabs, false);
    clearQrStatus();
    clearError();
    qrUploadText.textContent = UPLOAD_IDLE_LABEL;
  }

  function closeForm() {
    form.classList.remove("open");
    resetForm();
  }

  function applyScannedAccount(entry) {
    issuerInput.value = entry.issuer;
    accountInput.value = entry.account;
    secretInput.value = entry.secret;
    setHidden(tabs, true);
    selectTab(false);
  }

  function validate() {
    const issuer = issuerInput.value.trim();
    const account = accountInput.value.trim();
    const secret = secretInput.value;

    if (!secret.trim() && !issuer && !account) return "Please fill in all fields.";
    if (!secret.trim()) return "A secret key is required — type it or upload a QR code.";
    if (!issuer && !account) return "Add at least an issuer or account name.";
    if (!isUsableSecret(secret)) return "That secret key isn't valid base32.";
    if (hasSecret(secret)) return "That account has already been added.";
    return null;
  }

  toggle.addEventListener("click", () => {
    const opening = !form.classList.contains("open");
    form.classList.toggle("open", opening);
    if (!opening) resetForm();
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

    clearQrStatus();
    qrUploadText.textContent = UPLOAD_BUSY_LABEL;

    try {
      const raw = await decodeQrFromFile(file);
      if (!raw) {
        showQrStatus("❌ No QR code found in that image.", "error");
        return;
      }

      const entry = parseOtpauthUri(raw);
      if (!entry) {
        showQrStatus("❌ That QR code isn't a usable 2FA setup code.", "error");
        return;
      }

      applyScannedAccount(entry);
      clearQrStatus();
    } catch (error) {
      showQrStatus(`❌ ${error.message}`, "error");
    } finally {
      qrUploadText.textContent = UPLOAD_IDLE_LABEL;
    }
  });

  addBtn.addEventListener("click", async () => {
    const problem = validate();
    if (problem) {
      showError(problem);
      return;
    }

    const entry = createAccount({
      issuer: issuerInput.value,
      account: accountInput.value,
      secret: secretInput.value
    });

    if (!entry) {
      showError("Couldn't add that account. Check the details and try again.");
      return;
    }

    await addAccounts([entry]);
    closeForm();
  });

  return { closeForm };
}
