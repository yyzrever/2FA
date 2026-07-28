const STORAGE_KEY = "accounts";

function storageArea() {
  const area = globalThis.chrome?.storage?.local;
  if (!area) throw new Error("chrome.storage.local is unavailable.");
  return area;
}

export async function loadAccounts() {
  const result = await storageArea().get(STORAGE_KEY);
  const stored = result?.[STORAGE_KEY];
  return Array.isArray(stored) ? stored : [];
}

export async function saveAccounts(accounts) {
  await storageArea().set({ [STORAGE_KEY]: accounts });
}
