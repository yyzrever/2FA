const TOAST_ID = "importToast";
const VISIBLE_MS = 3500;
const FADE_MS = 300;

export function showToast(message, type = "success") {
  if (!message) return;

  document.getElementById(TOAST_ID)?.remove();

  const toast = document.createElement("div");
  toast.id = TOAST_ID;
  toast.className = `import-toast ${type}`;
  toast.setAttribute("role", "status");
  toast.textContent = message;
  document.body.append(toast);

  requestAnimationFrame(() => toast.classList.add("visible"));
  setTimeout(() => {
    toast.classList.remove("visible");
    setTimeout(() => toast.remove(), FADE_MS);
  }, VISIBLE_MS);
}
