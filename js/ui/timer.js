import { byId } from "../dom.js";
import { TOTP_PERIOD_SECONDS, secondsRemaining } from "../totp.js";

const DANGER_THRESHOLD = 5;
const WARNING_THRESHOLD = 15;

export function barUrgencyClass(remaining) {
  if (remaining <= DANGER_THRESHOLD) return "danger";
  if (remaining <= WARNING_THRESHOLD) return "warning";
  return "";
}

export function codeUrgencyClass(remaining) {
  if (remaining <= DANGER_THRESHOLD) return "expiring";
  if (remaining <= WARNING_THRESHOLD) return "warning";
  return "";
}

export function mountTimer() {
  const fill = byId("timerFill");
  const label = byId("timerSeconds");

  return function updateTimer(remaining = secondsRemaining()) {
    const urgency = barUrgencyClass(remaining);
    fill.style.width = `${(remaining / TOTP_PERIOD_SECONDS) * 100}%`;
    fill.className = `timer-fill ${urgency}`.trim();
    label.textContent = `${remaining}s`;
    label.className = `timer-seconds ${urgency}`.trim();
  };
}
