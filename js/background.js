import {
  addLockoutFailure,
  clearLockout,
  readLockoutRemaining
} from "./lockout.js";

const ALARM_NAME = "vault-lockout-sync";

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id) return false;
  if (message?.type === "lockout:get") {
    readLockoutRemaining().then(remainingMs => sendResponse({ remainingMs }));
    return true;
  }
  if (message?.type === "lockout:fail") {
    addLockoutFailure().then(remainingMs => sendResponse({ remainingMs }));
    return true;
  }
  if (message?.type === "lockout:reset") {
    clearLockout().then(() => sendResponse({ ok: true }));
    return true;
  }
  return false;
});

async function syncLockout() {
  const remaining = await readLockoutRemaining();
  if (remaining > 0) {
    await chrome.alarms.create(ALARM_NAME, { delayInMinutes: 0.5 });
  } else {
    await chrome.alarms.clear(ALARM_NAME);
  }
}

chrome.runtime.onInstalled.addListener(() => {
  syncLockout();
});

chrome.runtime.onStartup.addListener(() => {
  syncLockout();
});

chrome.alarms.onAlarm.addListener(alarm => {
  if (alarm.name === ALARM_NAME) syncLockout();
});

syncLockout();
