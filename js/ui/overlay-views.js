import { byId, copyWithFeedback, setHidden } from "../dom.js";
import { getDonationTarget, requiresChain } from "../donations.js";
import { t } from "../i18n.js";
import { showToast } from "./toast.js";

const VIEW_IDS = [
  "mainView",
  "donateView",
  "privacyView",
  "languageView",
  "passcodeView",
  "exportWarnView",
  "importPasscodeView"
];

export function mountOverlayViews() {
  const donateLink = byId("donateLink");
  const privacyLink = byId("privacyLink");
  const donateBack = byId("donateBack");
  const privacyBack = byId("privacyBack");
  const coinGrid = byId("coinGrid");
  const chainGrid = byId("chainGrid");
  const chainWrap = byId("chainWrap");
  const addressWrap = byId("addressWrap");
  const addressLabel = byId("addressLabel");
  const addressBox = byId("addressBox");
  const addressQR = byId("addressQR");
  const copyAddressBtn = byId("copyAddressBtn");

  let selectedCoin = null;

  function showView(id) {
    for (const viewId of VIEW_IDS) setHidden(byId(viewId), viewId !== id);
  }

  function clearSelection(grid) {
    for (const button of grid.querySelectorAll("button")) {
      button.classList.remove("active");
    }
  }

  function resetDonateView() {
    selectedCoin = null;
    clearSelection(coinGrid);
    clearSelection(chainGrid);
    setHidden(chainWrap, true);
    setHidden(addressWrap, true);
  }

  function showAddress(coin, chain) {
    const target = getDonationTarget(coin, chain);
    if (!target) {
      setHidden(addressWrap, true);
      return;
    }

    addressLabel.textContent = target.label;
    addressBox.textContent = target.address;
    copyAddressBtn.classList.remove("copied");
    clearTimeout(copyAddressBtn.copiedTimer);
    addressQR.src = target.qr;
    addressQR.alt = t("addressQrAlt", { label: target.label });
    setHidden(addressQR, false);
    setHidden(addressWrap, false);
  }

  donateLink.addEventListener("click", event => {
    event.preventDefault();
    resetDonateView();
    showView("donateView");
  });

  privacyLink.addEventListener("click", event => {
    event.preventDefault();
    showView("privacyView");
  });

  donateBack.addEventListener("click", () => showView("mainView"));
  privacyBack.addEventListener("click", () => showView("mainView"));

  coinGrid.addEventListener("click", event => {
    const button = event.target.closest(".coin-btn");
    if (!button) return;

    selectedCoin = button.dataset.coin;
    clearSelection(coinGrid);
    clearSelection(chainGrid);
    button.classList.add("active");
    setHidden(addressWrap, true);

    const needsChain = requiresChain(selectedCoin);
    setHidden(chainWrap, !needsChain);
    if (!needsChain) showAddress(selectedCoin, null);
  });

  chainGrid.addEventListener("click", event => {
    const button = event.target.closest(".chain-btn");
    if (!button || !selectedCoin) return;

    clearSelection(chainGrid);
    button.classList.add("active");
    showAddress(selectedCoin, button.dataset.chain);
  });

  copyAddressBtn.addEventListener("click", async () => {
    const address = addressBox.textContent;
    if (!address) return;

    try {
      await copyWithFeedback(address, copyAddressBtn);
    } catch {
      showToast(t("copyFailed"), "error");
    }
  });

  return { showView };
}
