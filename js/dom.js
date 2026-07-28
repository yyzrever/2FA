export function byId(id) {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing element: #${id}`);
  return element;
}

export function setHidden(element, hidden) {
  element.classList.toggle("hidden", hidden);
}

export function setText(element, text) {
  element.textContent = text;
}

const flashTimers = new WeakMap();

export function flashButton(button, label, className, duration = 1500) {
  const pending = flashTimers.get(button);
  if (pending) clearTimeout(pending.timer);

  const original = pending?.original ?? button.textContent;
  button.textContent = label;
  button.classList.add(className);

  const timer = setTimeout(() => {
    button.textContent = original;
    button.classList.remove(className);
    flashTimers.delete(button);
  }, duration);

  flashTimers.set(button, { timer, original });
}

export function readFileAsText(file, maxBytes) {
  if (maxBytes && file.size > maxBytes) {
    return Promise.reject(new Error("That file is too large."));
  }
  return file.text();
}
