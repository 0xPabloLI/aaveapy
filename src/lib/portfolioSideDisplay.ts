import type { PortfolioInputMode, PortfolioSideData } from '@/types/portfolio';
import { formatNumberInput, parseNumberInput } from '@/lib/numberFormat';

/** Sub-cent differences are display noise, not a position change. */
export const DELTA_EPSILON = 0.005;

export type PortfolioSideDirection = 'up' | 'down' | 'flat';

/**
 * Display model for one portfolio side.
 *
 * `amount` is the user's override string; empty means "use the wallet value".
 * Rendering must never read `amount` directly for a read-only side — wallet
 * positions keep their value in `walletValue` while `amount` stays empty.
 */
export interface PortfolioSideView {
  hasWallet: boolean;
  hasOverride: boolean;
  hasPosition: boolean;
  walletText: string;
  walletUnit: PortfolioInputMode;
  valueText: string;
  valueUnit: PortfolioInputMode;
  direction: PortfolioSideDirection;
  effectiveUsd: number;
}

function formatUsd(value: number): string {
  return formatNumberInput(value.toFixed(2));
}

function formatToken(valueUsd: number, tokenPrice: number): string {
  return formatNumberInput((valueUsd / tokenPrice).toFixed(4));
}

function resolveWalletUnit(inputMode: PortfolioInputMode, tokenPriceInUsd?: number): PortfolioInputMode {
  return inputMode === 'token' && tokenPriceInUsd != null && tokenPriceInUsd > 0 ? 'token' : 'usd';
}

function resolveWalletText(walletUsd: number, walletUnit: PortfolioInputMode, tokenPriceInUsd?: number): string {
  if (walletUnit === 'token') return formatToken(walletUsd, tokenPriceInUsd!);
  return formatUsd(walletUsd);
}

function resolveDirection(
  hasOverride: boolean,
  hasWalletPosition: boolean,
  effectiveUsd: number,
  walletUsd: number,
): PortfolioSideDirection {
  if (!hasOverride || !hasWalletPosition) return 'flat';
  if (effectiveUsd > walletUsd + DELTA_EPSILON) return 'up';
  if (effectiveUsd < walletUsd - DELTA_EPSILON) return 'down';
  return 'flat';
}

export function resolvePortfolioSideView(sideData: PortfolioSideData, tokenPriceInUsd?: number): PortfolioSideView {
  const walletUsd = sideData.walletValue ?? 0;
  const hasWalletPosition = sideData.walletValue !== null && walletUsd > 0;
  const walletUnit = resolveWalletUnit(sideData.inputMode, tokenPriceInUsd);
  const walletText = hasWalletPosition ? resolveWalletText(walletUsd, walletUnit, tokenPriceInUsd) : '';

  const hasOverride = sideData.amount.trim() !== '';
  const parsedAmount = parseNumberInput(sideData.amount);
  const hasValidTokenPrice = tokenPriceInUsd != null && Number.isFinite(tokenPriceInUsd) && tokenPriceInUsd > 0;
  const effectiveUsd = hasOverride
    ? sideData.inputMode === 'token'
      ? parsedAmount * (tokenPriceInUsd ?? 0)
      : parsedAmount
    : walletUsd;

  // A token override without a price cannot be compared with a USD wallet baseline.
  const canCompare = !(hasOverride && sideData.inputMode === 'token' && !hasValidTokenPrice);

  return {
    hasWallet: hasWalletPosition,
    hasOverride,
    hasPosition: hasWalletPosition || hasOverride,
    walletText,
    walletUnit,
    valueText: hasOverride ? formatNumberInput(sideData.amount) : walletText,
    valueUnit: hasOverride ? sideData.inputMode : walletUnit,
    direction: canCompare ? resolveDirection(hasOverride, hasWalletPosition, effectiveUsd, walletUsd) : 'flat',
    effectiveUsd,
  };
}
