const EVM_ADDRESS = "0xc4494dde0ba4468F04341253c343A818Dc5D6233";
const SOL_ADDRESS = "7Hgg1PSDgQvrYn55kvrdoTe3LWvgV5h2Msq9tpbNzAKQ";
const TRX_ADDRESS = "TE1t68ixeRpEu6ejZYNm8XY1dYZrY3EfYw";

const QR_EVM = "qr/evm.png";
const QR_SOL = "qr/sol.png";
const QR_TRX = "qr/trx.png";

const CHAIN_TARGETS = {
  ERC20: { address: EVM_ADDRESS, qr: QR_EVM },
  BEP20: { address: EVM_ADDRESS, qr: QR_EVM },
  TRC20: { address: TRX_ADDRESS, qr: QR_TRX },
  SOL: { address: SOL_ADDRESS, qr: QR_SOL },
  POL: { address: EVM_ADDRESS, qr: QR_EVM }
};

const COIN_TARGETS = {
  BTC: { address: "bc1qhfw05w8yaeju2fm9lfgspw9eexnuy6v2waf33w", qr: "qr/btc.png" },
  LTC: { address: "ltc1q5e8z3twtd65u79k7tyzhtf2emc724m4y2h2tr6", qr: "qr/ltc.png" },
  ETH: { address: EVM_ADDRESS, qr: QR_EVM },
  BNB: { address: EVM_ADDRESS, qr: QR_EVM },
  POL: { address: EVM_ADDRESS, qr: QR_EVM },
  SOL: { address: SOL_ADDRESS, qr: QR_SOL },
  TRX: { address: TRX_ADDRESS, qr: QR_TRX },
  USDT: { chains: CHAIN_TARGETS },
  USDC: { chains: CHAIN_TARGETS }
};

export function requiresChain(coin) {
  return Boolean(COIN_TARGETS[coin]?.chains);
}

export function getDonationTarget(coin, chain) {
  const entry = COIN_TARGETS[coin];
  if (!entry) return null;

  if (entry.chains) {
    const target = chain ? entry.chains[chain] : null;
    return target ? { ...target, label: `${coin} — ${chain}` } : null;
  }

  return { ...entry, label: coin };
}
