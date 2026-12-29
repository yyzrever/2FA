const TOAST_ID = "importToast";
const VISIBLE_MS = 4500;
const FADE_MS = 300;

let hideTimer = 0;
let removeTimer = 0;

export function showToast(message, type = "success") {
  if (!message) return;

  clearTimeout(hideTimer);
  clearTimeout(removeTimer);
  document.getElementById(TOAST_ID)?.remove();

  const toast = document.createElement("div");
  toast.id = TOAST_ID;
  toast.className = `import-toast ${type}`;
  toast.setAttribute("role", "status");
  toast.textContent = message;
  document.body.append(toast);

  requestAnimationFrame(() => toast.classList.add("visible"));
  hideTimer = setTimeout(() => {
    toast.classList.remove("visible");
    removeTimer = setTimeout(() => toast.remove(), FADE_MS);
  }, VISIBLE_MS);
}
