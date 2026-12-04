/**
 * PortfolioTablePrimitives — shared UI sub-components used by both
 * PortfolioUnifiedTable (desktop) and MobilePortfolioCard (mobile).
 *
 * Extracted from PortfolioUnifiedTable to avoid duplicating input logic,
 * metric tooltip behavior, and warning marker rendering across the two
 * layouts. CSS responsive (Tailwind mobile-first + `md:` override) is used
 * for touch-target sizing — desktop behavior is unchanged.
 *
 * Components:
 * - CompactInput — per-side amount input with wallet display, $/T toggle,
 *   cap clamping, CJK normalization, and cursor management.
 * - MetricValue — displays a metric with dotted underline + tooltip
 *   when simulation changed the value (current → after + delta).
 * - WarningMarker — small colored dot with tooltip for cap warnings.
 *   Amber = binding cap, muted = informational.
 */
import { useCallback, useRef } from 'react';
import { Eraser, Lock } from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatNumberInput, parseNumberInput } from '@/lib/numberFormat';
import { formatConvertedAmount } from '@/lib/portfolioCalculator';
import { cnDsInputSurface } from '@/lib/dsInputSurface';
import {
  resolvePortfolioSideView,
  type PortfolioSideDirection,
  type PortfolioSideView,
} from '@/lib/portfolioSideDisplay';
import {
  formatPercent,
  formatUsd,
  formatSpread,
  formatReserveSizeUsd,
  formatSignedReserveSizeUsd,
} from '@/lib/formatters';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useDebouncedInput } from '@/hooks/useDebouncedInput';
import { PORTFOLIO_THEME } from './portfolioTheme';
import type { PortfolioSideData, PortfolioInputMode, DeltaSign } from '@/types/portfolio';
import type { PortfolioSimulationActions } from '@/hooks/usePortfolioSimulation';
import {
  formatProtocolCapText,
  type IncentiveCapWarning,
  type IncentiveOffsetWarning,
  type PortfolioCapWarning,
} from '@/lib/portfolioCapWarnings';

/* ── Constants ───────────────────────────────────────────────────── */

/* ── Metric value with simulation tooltip ───────────────────────── */

/**
 * Metric shape: current / after / delta triple.
 * Reused from PortfolioSimulationMetric but kept structural to avoid
 * importing the full type (keeps the primitive standalone).
 */
export interface MetricShape {
  current: number | null;
  after: number | null;
  delta: number | null;
}

/**
 * Displays a metric value. When the simulation changed it (current → after),
 * the value gets a dotted underline and a hover tooltip showing the change.
 * This gives users the current/after context that was missing when we removed
 * the delta column.
 */
export function MetricValue({
  afterValue,
  metric,
  formatFn,
  skipTooltip = false,
}: {
  afterValue: number;
  metric?: MetricShape;
  formatFn: (v: number) => string;
  /** Skip tooltip wrapper (mobile). When true, renders plain span without dotted underline. */
  skipTooltip?: boolean;
}) {
  const hasChange = metric?.current != null && metric.after != null && Math.abs(metric.current - metric.after) >= 0.005;

  if (!hasChange || skipTooltip) {
    return (
      <span data-current={metric?.current?.toFixed(4)} data-after={afterValue.toFixed(4)}>
        {formatFn(afterValue)}
      </span>
    );
  }

  const delta = metric!.delta ?? metric!.after! - metric!.current!;
  const deltaStr = formatSpread(delta);
  const deltaColor = delta >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-500 dark:text-red-400';

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          className="underline decoration-dotted underline-offset-2 cursor-auto"
          data-current={metric!.current!.toFixed(4)}
          data-after={metric!.after!.toFixed(4)}
        >
          {formatFn(afterValue)}
        </span>
      </TooltipTrigger>
      <TooltipContent side="top" className="ds-text-11">
        <div className="flex items-center gap-1.5">
          <span className="text-muted-foreground">Current</span>
          <span className="tabular-nums">{formatFn(metric!.current!)}</span>
          <span className="text-muted-foreground">→</span>
          <span className="font-semibold tabular-nums">{formatFn(metric!.after!)}</span>
          <span className={cn('tabular-nums font-semibold', deltaColor)}>{deltaStr}</span>
        </div>
      </TooltipContent>
    </Tooltip>
  );
}

/* ── Inline warning marker (tooltip-only) ────────────────────────── */

/**
 * Small colored dot with tooltip — shows full warning text on hover.
 * Less visually aggressive than ⚠ triangle; standard in financial UIs
 * for inline annotations. Amber = binding cap, muted = informational.
 */
export function WarningMarker({ warnings }: { warnings: PortfolioCapWarning[] }) {
  if (warnings.length === 0) return null;

  const hasAmber = warnings.some((w) => {
    if (w.kind === 'protocol_cap' || w.kind === 'ltv_cap') return true;
    const notes = w.kind === 'incentive_cap' ? (w as IncentiveCapWarning).notes : (w as IncentiveOffsetWarning).notes;
    return notes?.some((n) => n.color === 'amber');
  });

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          className={cn(
            'inline-flex shrink-0 cursor-auto align-middle items-center justify-center p-1 md:p-0',
            hasAmber ? 'text-amber-500 dark:text-amber-400' : 'text-muted-foreground',
          )}
        >
          <span
            className={cn(
              'inline-block size-1.5 rounded-full',
              hasAmber ? 'bg-amber-500 dark:bg-amber-400' : 'bg-muted-foreground/60',
            )}
            aria-label="Cap warning"
          />
        </span>
      </TooltipTrigger>
      <TooltipContent side="top" className="ds-text-11 max-w-[320px]">
        <div className="flex flex-col gap-1">
          {warnings.map((w, i) => {
            if (w.kind === 'protocol_cap') {
              const label = formatProtocolCapText({
                side: w.side,
                availableFormatted: formatUsd(w.adjustToUsd),
                limitedByLiquidity: w.limitedByLiquidity,
              });
              return (
                <div key={i} className="text-amber-600 dark:text-amber-400">
                  {label}
                </div>
              );
            }
            if (w.kind === 'ltv_cap') {
              return (
                <div key={i} className="text-amber-600 dark:text-amber-400">
                  Borrow limited by LTV: max {formatUsd(w.clampedUsd)}
                </div>
              );
            }
            const notes =
              w.kind === 'incentive_cap' ? (w as IncentiveCapWarning).notes : (w as IncentiveOffsetWarning).notes;
            const source =
              w.kind === 'incentive_cap' ? (w as IncentiveCapWarning).source : (w as IncentiveOffsetWarning).source;
            return (
              <div key={i} className="flex flex-col gap-0.5">
                <span className="font-semibold capitalize text-muted-foreground">{source}</span>
                {notes?.map((note, ni) => (
                  <span
                    key={ni}
                    className={note.color === 'amber' ? 'text-amber-600 dark:text-amber-400' : 'text-muted-foreground'}
                  >
                    {note.text}
                  </span>
                ))}
              </div>
            );
          })}
        </div>
      </TooltipContent>
    </Tooltip>
  );
}

/* ── Compact table input ─────────────────────────────────────────── */

function directionArrowClass(direction: PortfolioSideDirection): string {
  if (direction === 'up') return 'text-emerald-600 dark:text-emerald-400';
  if (direction === 'down') return 'text-red-500 dark:text-red-400';
  return 'text-muted-foreground';
}

interface ReadOnlySideValueProps {
  view: PortfolioSideView;
  side: 'supply' | 'borrow';
  tokenSymbol: string;
  reason: string;
}

/**
 * Read-only side cell. Position data survives even when editing is
 * unavailable: the effective value is always rendered, the wallet baseline is
 * shown only when an override exists, and the value is a static text surface —
 * not a focusable input — so a click cannot put the cell into edit mode.
 */
function ReadOnlySideValue({ view, side, tokenSymbol, reason }: ReadOnlySideValueProps) {
  const unitLabel = view.valueUnit === 'usd' ? 'USD' : tokenSymbol;
  const walletUnitLabel = view.walletUnit === 'usd' ? 'USD' : tokenSymbol;
  const hasBaseline = view.hasWallet && view.hasOverride && view.direction !== 'flat';
  const positionLabel = hasBaseline
    ? `wallet ${view.walletText} ${walletUnitLabel} → ${view.valueText} ${unitLabel}`
    : view.valueText
      ? `${view.valueText} ${unitLabel}`
      : 'no position';
  const label = `${side} position for ${tokenSymbol}: ${positionLabel} (read-only). ${reason}`;

  return (
    <div
      role="group"
      aria-label={label}
      className="flex min-w-0 items-center gap-0.5 py-1 md:py-0"
    >
      <span aria-hidden className="shrink-0 ds-text-9 font-semibold text-muted-foreground/60">
        {view.valueUnit === 'usd' ? '$' : 'T'}
      </span>
      {hasBaseline && (
        <span className="shrink-0 ds-text-9 tabular-nums leading-none whitespace-nowrap text-muted-foreground/70">
          {view.walletText}
          <span className={cn('ml-0.5', directionArrowClass(view.direction))}>→</span>
        </span>
      )}
      <span
        data-testid="read-only-side-value"
        className={cn(
          'min-h-9 md:min-h-5 w-full min-w-[2rem] flex-1 ds-text-11 tabular-nums text-muted-foreground px-1 flex items-center cursor-default select-text whitespace-normal break-all leading-tight',
          !view.valueText && 'italic text-muted-foreground/40',
        )}
      >
        {view.valueText || '—'}
      </span>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            data-testid="read-only-lock"
            aria-label={`Read-only: ${reason}`}
            className="inline-flex h-11 w-11 -my-1 shrink-0 cursor-auto items-center justify-center rounded text-muted-foreground/60 transition-colors active:bg-muted/40 active:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:my-0 md:h-5 md:w-5 md:hover:bg-muted/40 md:hover:text-foreground"
          >
            <Lock className="size-3" aria-hidden />
          </button>
        </TooltipTrigger>
        <TooltipContent side="top" className="ds-text-11">
          {reason}
        </TooltipContent>
      </Tooltip>
    </div>
  );
}

export interface CompactInputProps {
  sideData: PortfolioSideData;
  side: 'supply' | 'borrow';
  tokenSymbol: string;
  tokenPriceInUsd?: number;
  reserveId: string;
  actions: PortfolioSimulationActions;
  readOnly?: boolean;
  readOnlyReason?: string | null;
  capLimitUsd?: number;
}

export function CompactInput({
  sideData,
  side,
  tokenSymbol,
  tokenPriceInUsd,
  reserveId,
  actions,
  readOnly,
  readOnlyReason,
  capLimitUsd,
}: CompactInputProps) {
  const isBorrow = side === 'borrow';
  const inputVariant = isBorrow ? ('borrow' as const) : ('supply' as const);
  const view = resolvePortfolioSideView(sideData, tokenPriceInUsd);
  const hasWallet = view.hasWallet;

  // Option E: input always shows the full effective value (not delta).
  // For wallet positions, the input value IS the effective position.
  // For non-wallet entries, it's the raw amount.
  const effectiveDisplay = sideData.amount;
  const hasValue = view.hasOverride;

  const deltaCommitRef = useRef({ initialHasValue: hasValue });
  if (deltaCommitRef.current.initialHasValue !== hasValue) {
    deltaCommitRef.current = { initialHasValue: hasValue };
  }

  // Option E: handleDeltaCommit receives the full effective value (not delta).
  // For wallet positions, delta is derived as effective - wallet.
  const handleDeltaCommit = useCallback(
    (formattedValue: string) => {
      if (!formattedValue.trim()) {
        if (!deltaCommitRef.current.initialHasValue) return;
        if (!hasWallet) {
          actions.updateReserve(reserveId, side === 'supply' ? { supplyAmount: '' } : { borrowAmount: '' });
          return;
        }
        // Clear = empty input, delta = 0 (simulator uses walletValue as total).
        const clearPatch =
          side === 'supply'
            ? { supplyAmount: '' as const, supplyDeltaSign: 1 as DeltaSign, supplyDeltaRawUsd: null as number | null }
            : { borrowAmount: '' as const, borrowDeltaSign: 1 as DeltaSign, borrowDeltaRawUsd: null as number | null };
        actions.updateReserve(reserveId, clearPatch);
        return;
      }
      // Parse the effective value the user typed.
      const inputUsd =
        sideData.inputMode === 'token'
          ? parseNumberInput(formattedValue) * (tokenPriceInUsd ?? 0)
          : parseNumberInput(formattedValue);
      // Clamp to cap if present.
      const clampedUsd = capLimitUsd != null ? Math.min(inputUsd, capLimitUsd) : inputUsd;
      const wasClamped = capLimitUsd != null && inputUsd > capLimitUsd;
      // Format the (possibly clamped) amount for the store.
      const amountValue = wasClamped
        ? sideData.inputMode === 'usd'
          ? formatNumberInput(formatConvertedAmount(clampedUsd))
          : tokenPriceInUsd != null
            ? formatNumberInput(formatConvertedAmount(clampedUsd / tokenPriceInUsd))
            : formatNumberInput(formatConvertedAmount(clampedUsd))
        : formattedValue;
      const amountPatch = side === 'supply' ? { supplyAmount: amountValue } : { borrowAmount: amountValue };
      if (!hasWallet) {
        actions.updateReserve(reserveId, amountPatch);
        return;
      }
      // Derive sign and delta from effective vs wallet.
      const deltaUsd = clampedUsd - sideData.walletValue!;
      const sign: DeltaSign = deltaUsd >= 0 ? 1 : -1;
      const signPatch = side === 'supply' ? { supplyDeltaSign: sign } : { borrowDeltaSign: sign };
      const deltaRawUsdPatch =
        side === 'supply'
          ? { supplyDeltaRawUsd: deltaUsd as number | null }
          : { borrowDeltaRawUsd: deltaUsd as number | null };
      actions.updateReserve(reserveId, { ...signPatch, ...amountPatch, ...deltaRawUsdPatch });
    },
    [hasWallet, actions, reserveId, side, sideData.walletValue, sideData.inputMode, tokenPriceInUsd, capLimitUsd],
  );

  // ClampFn: real-time cap clamping during input to prevent flicker.
  // Converts input to USD, clamps to capLimitUsd, converts back to input mode.
  const clampFn = useCallback(
    (formattedValue: string): string => {
      if (capLimitUsd == null) return formattedValue;
      const numUsd =
        sideData.inputMode === 'token'
          ? parseNumberInput(formattedValue) * (tokenPriceInUsd ?? 0)
          : parseNumberInput(formattedValue);
      if (numUsd <= capLimitUsd) return formattedValue;
      const clampedAmount =
        sideData.inputMode === 'usd'
          ? formatNumberInput(formatConvertedAmount(capLimitUsd))
          : tokenPriceInUsd != null
            ? formatNumberInput(formatConvertedAmount(capLimitUsd / tokenPriceInUsd))
            : formatNumberInput(formatConvertedAmount(capLimitUsd));
      return clampedAmount;
    },
    [capLimitUsd, sideData.inputMode, tokenPriceInUsd],
  );

  const numberInput = useDebouncedInput({
    value: effectiveDisplay,
    onCommit: handleDeltaCommit,
    debounceMs: 0,
    clampFn,
  });

  const handleToggleInputMode = useCallback(() => {
    const newMode: PortfolioInputMode = sideData.inputMode === 'usd' ? 'token' : 'usd';
    const patch = side === 'supply' ? { supplyInputMode: newMode } : { borrowInputMode: newMode };
    actions.updateReserve(reserveId, patch, tokenPriceInUsd);
  }, [sideData.inputMode, actions, reserveId, side, tokenPriceInUsd]);

  // Wallet display — shown outside the input as non-editable context.
  // Formatting and override resolution live in resolvePortfolioSideView so
  // read-only rendering cannot diverge from the editable path.
  const walletDisplay = view.walletText;

  if (readOnly) {
    return (
      <ReadOnlySideValue
        view={view}
        side={side}
        tokenSymbol={tokenSymbol}
        reason={readOnlyReason ?? `${side} unavailable`}
      />
    );
  }

  // Full wallet value for input placeholder (when input is empty).
  // Same format as walletDisplay — consistent precision.
  const placeholder = hasWallet ? walletDisplay : sideData.inputMode === 'usd' ? '10K' : '100';

  return (
    <div className="flex items-center gap-1 md:gap-0.5 py-1 md:py-0">
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            disabled={tokenPriceInUsd === undefined}
            onClick={handleToggleInputMode}
            className={cn(
              'shrink-0 rounded border border-border/40 bg-muted/60 ds-text-9 font-semibold text-muted-foreground transition-colors active:bg-muted active:text-foreground md:hover:bg-muted md:hover:text-foreground flex items-center justify-center leading-none',
              'h-9 w-9 px-1 min-h-[44px] min-w-[44px] md:h-5 md:w-auto md:px-1 md:min-h-0 md:min-w-0',
              tokenPriceInUsd === undefined && 'opacity-40 cursor-not-allowed',
            )}
            aria-label={`Switch to ${sideData.inputMode === 'usd' ? 'token' : 'USD'} input`}
          >
            {sideData.inputMode === 'usd' ? '$' : 'T'}
          </button>
        </TooltipTrigger>
        {tokenPriceInUsd === undefined && (
          <TooltipContent side="top" className="ds-text-11">
            Price unavailable
          </TooltipContent>
        )}
      </Tooltip>

      {hasWallet && (
        <span className="shrink-0 ds-text-9 tabular-nums leading-none whitespace-nowrap">
          <span className="text-muted-foreground">{walletDisplay}</span>
          <span className={cn('ml-0.5', directionArrowClass(view.direction))}>→</span>
        </span>
      )}

      <div className="relative flex-1 min-w-0">
        <input
          ref={numberInput.inputRef}
          value={numberInput.displayValue}
          onChange={numberInput.handleChange}
          onFocus={numberInput.handleFocus}
          onBlur={numberInput.handleBlur}
          inputMode="decimal"
          placeholder={placeholder}
          className={cn(
            'h-9 md:h-5 w-full min-w-[2rem] rounded ds-text-11 tabular-nums placeholder:text-muted-foreground/40 placeholder:italic',
            hasValue ? 'pl-1.5 pr-4' : 'pl-1.5 pr-1.5',
            cnDsInputSurface(hasValue, inputVariant),
          )}
          aria-label={`${side} ${hasWallet ? 'effective' : 'amount'} for ${tokenSymbol}`}
        />
        {hasValue && (
          <button
            type="button"
            onClick={() => handleDeltaCommit('')}
            className="absolute right-0 top-1/2 -translate-y-1/2 rounded p-2 md:p-0.5 text-muted-foreground active:bg-muted/60 active:text-foreground md:hover:bg-muted/60 md:hover:text-foreground transition-colors flex items-center justify-center min-h-[44px] min-w-[44px] md:min-h-0 md:min-w-0"
            aria-label={`Clear ${tokenSymbol} ${side}`}
          >
            <Eraser className="size-4 md:size-2.5" aria-hidden />
          </button>
        )}
      </div>
    </div>
  );
}
