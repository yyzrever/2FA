const PIN_LENGTH = 6;

function digitsOnly(value) {
  return String(value ?? "").replace(/\D/g, "").slice(0, PIN_LENGTH);
}

export function mountPinBoxes(root, { label, onChange, onComplete } = {}) {
  root.classList.add("pin-boxes");
  root.replaceChildren();

  const input = document.createElement("input");
  input.className = "pin-boxes-input";
  input.type = "password";
  input.inputMode = "numeric";
  input.maxLength = PIN_LENGTH;
  input.autocomplete = "off";
  input.spellcheck = false;
  input.autocapitalize = "off";
  if (label) input.setAttribute("aria-label", label);

  const boxes = Array.from({ length: PIN_LENGTH }, () => {
    const box = document.createElement("div");
    box.className = "pin-box";
    box.setAttribute("aria-hidden", "true");
    return box;
  });

  root.append(input, ...boxes);

  function render() {
    const value = input.value;
    const activeIndex = Math.min(value.length, PIN_LENGTH - 1);
    boxes.forEach((box, index) => {
      box.textContent = value[index] ? "•" : "";
      box.classList.toggle("filled", Boolean(value[index]));
      box.classList.toggle("active", document.activeElement === input && index === activeIndex);
    });
  }

  function setValue(value) {
    input.value = digitsOnly(value);
    render();
  }

  input.addEventListener("input", () => {
    setValue(input.value);
    onChange?.(input.value);
    if (input.value.length === PIN_LENGTH) onComplete?.(input.value);
  });
  input.addEventListener("focus", render);
  input.addEventListener("blur", render);
  input.addEventListener("paste", event => {
    event.preventDefault();
    setValue(event.clipboardData?.getData("text") ?? "");
    onChange?.(input.value);
    if (input.value.length === PIN_LENGTH) onComplete?.(input.value);
  });
  root.addEventListener("click", () => input.focus());

  render();

  return {
    get value() {
      return input.value;
    },
    set value(value) {
      setValue(value);
    },
    setLabel(nextLabel) {
      if (nextLabel) input.setAttribute("aria-label", nextLabel);
    },
    focus() {
      input.focus();
      render();
    },
    clear() {
      setValue("");
    },
    setDisabled(disabled) {
      input.disabled = Boolean(disabled);
      root.classList.toggle("disabled", Boolean(disabled));
    },
    isDisabled() {
      return input.disabled;
    }
  };
}
