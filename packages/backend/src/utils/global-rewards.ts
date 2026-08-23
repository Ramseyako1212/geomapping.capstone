/**
 * Compatibility layer — all loyalty operations are per-shop wallets.
 * Prefer importing from `./shop-rewards` in new code.
 */
export {
  capRedeemAmount,
  applyShopServiceRewards as applyGlobalServiceRewards,
  debitShopPoints as debitGlobalPoints,
  refundShopPoints as refundGlobalPoints,
  getShopWalletBalance,
  getShopLoyaltyRules,
  computeRedeemDiscount,
} from './shop-rewards';
