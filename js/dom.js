export function byId(id) {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing element: #${id}`);
  return element;
}

export function setHidden(element, hidden) {
  element.classList.toggle("hidden", hidden);
}

function markCopied(button, duration = 1500) {
  button.classList.add("copied");
  clearTimeout(button.copiedTimer);
  button.copiedTimer = setTimeout(() => button.classList.remove("copied"), duration);
}

export async function copyWithFeedback(text, button) {
  await navigator.clipboard.writeText(text);
  markCopied(button);
}

export function isImeEvent(event) {
  return Boolean(event?.isComposing || event?.keyCode === 229);
}

export function readFileAsText(file, maxBytes) {
  if (maxBytes && file.size > maxBytes) {
    return Promise.reject(new Error("fileTooLarge"));
  }
  return file.text();
}
