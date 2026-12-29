import { byId } from "../dom.js";
import { t } from "../i18n.js";
import { TOTP_PERIOD_SECONDS, secondsRemaining } from "../totp.js";

const DANGER_THRESHOLD = 5;
const WARNING_THRESHOLD = 15;

function barUrgencyClass(remaining) {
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
  const secondsLabel = byId("timerSeconds");
  const periodLabel = byId("timerPeriod");

  return function updateTimer(state = TOTP_PERIOD_SECONDS) {
    const mixed = Boolean(state && typeof state === "object" && state.mixed);
    const period = mixed ? state.period : (state || TOTP_PERIOD_SECONDS);
    const remaining = mixed && Number.isFinite(state.remaining)
      ? state.remaining
      : secondsRemaining(Date.now(), period);
    const urgency = barUrgencyClass(remaining);
    fill.style.width = `${(remaining / period) * 100}%`;
    fill.className = `timer-fill ${urgency}`.trim();
    secondsLabel.textContent = t("secondsShort", { seconds: remaining });
    secondsLabel.className = `timer-seconds ${urgency}`.trim();
    periodLabel.textContent = mixed ? t("codesRefreshMixed") : t("codesRefresh", { period });
  };
}
