const memorySession = new Map();

function fallbackArea() {
  return {
    async get(key) {
      const raw = localStorage.getItem(`2fa:${key}`);
      return { [key]: raw == null ? undefined : JSON.parse(raw) };
    },
    async set(values) {
      for (const [key, value] of Object.entries(values)) {
        localStorage.setItem(`2fa:${key}`, JSON.stringify(value));
      }
    },
    async remove(key) {
      localStorage.removeItem(`2fa:${key}`);
    }
  };
}

function fallbackSessionArea() {
  return {
    async get(key) {
      return { [key]: memorySession.get(key) };
    },
    async set(values) {
      for (const [key, value] of Object.entries(values)) {
        memorySession.set(key, value);
      }
    }
  };
}

function storageArea() {
  return globalThis.chrome?.storage?.local ?? fallbackArea();
}

function sessionArea() {
  return globalThis.chrome?.storage?.session ?? fallbackSessionArea();
}

export async function loadValue(key) {
  const result = await storageArea().get(key);
  return result?.[key];
}

export async function saveValue(key, value) {
  await storageArea().set({ [key]: value });
}

export async function saveValues(values) {
  await storageArea().set(values);
}

export async function removeValue(key) {
  await storageArea().remove(key);
}

export async function loadSessionValue(key) {
  const result = await sessionArea().get(key);
  return result?.[key];
}

export async function saveSessionValue(key, value) {
  await sessionArea().set({ [key]: value });
}
