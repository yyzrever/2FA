const EVM_ADDRESS = "0x9115Ed404D6B6675050e5Febc283072659884D78";
const SOL_ADDRESS = "4s8ttbyezAtW4HeKRWd3We1xtqDoNKTxcXrxfa7za2AZ";
const TRX_ADDRESS = "TS6qmEkJBcNF3VssbvUquekNo1an6VTTVy";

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
  BTC: { address: "bc1qn75xha9nn0jn3f4gfkxvndakcyudtm49xu90pa", qr: "qr/btc.png" },
  LTC: { address: "ltc1q53c962p9ywjtjhya8g2lqujyvwc3u6pz6j06hp", qr: "qr/ltc.png" },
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
