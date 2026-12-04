// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { TooltipProvider } from '@/components/ui/tooltip';
import type { PortfolioSimulationActions } from '@/hooks/usePortfolioSimulation';
import type { PortfolioSideData } from '@/types/portfolio';
import { CompactInput } from './PortfolioTablePrimitives';

const makeActions = (): PortfolioSimulationActions => ({
  setActive: vi.fn(),
  addReserve: vi.fn(),
  updateReserve: vi.fn(),
  hideReserve: vi.fn(),
  unhideReserve: vi.fn(),
  importReserves: vi.fn(),
  forceSyncReserves: vi.fn(),
  restoreToWallet: vi.fn(),
  removeWalletEntries: vi.fn(() => 0),
  removeReserve: vi.fn(),
  clearAll: vi.fn(),
  saveSnapshot: vi.fn(),
  deleteSnapshot: vi.fn(),
});

const makeSide = (overrides: Partial<PortfolioSideData> = {}): PortfolioSideData => ({
  amount: '',
  inputMode: 'usd',
  walletValue: null,
  ...overrides,
});

function renderInput({
  sideData = makeSide(),
  side = 'borrow',
  readOnly = false,
  readOnlyReason = null,
  actions = makeActions(),
  tokenPriceInUsd = 1,
}: {
  sideData?: PortfolioSideData;
  side?: 'supply' | 'borrow';
  readOnly?: boolean;
  readOnlyReason?: string | null;
  actions?: PortfolioSimulationActions;
  tokenPriceInUsd?: number;
} = {}) {
  const result = render(
    <TooltipProvider>
      <CompactInput
        sideData={sideData}
        side={side}
        tokenSymbol="USDC"
        tokenPriceInUsd={tokenPriceInUsd}
        reserveId="r-usdc"
        actions={actions}
        readOnly={readOnly}
        readOnlyReason={readOnlyReason}
      />
    </TooltipProvider>,
  );
  return { ...result, actions };
}

describe('CompactInput — read-only side positions', () => {
  afterEach(() => cleanup());

  it('keeps an unmodified wallet borrow position visible', () => {
    renderInput({
      sideData: makeSide({ walletValue: 1234.56 }),
      readOnly: true,
      readOnlyReason: 'Borrow unavailable',
    });

    expect(screen.getByText('1,234.56')).toBeInTheDocument();
    expect(screen.getByRole('group', { name: /borrow.*read-only.*Borrow unavailable/i })).toBeInTheDocument();
    expect(screen.queryByLabelText(/Switch to token input/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    const staticValue = screen.getByTestId('read-only-side-value');
    expect(staticValue.tagName).toBe('SPAN');
    expect(staticValue).not.toHaveAttribute('tabindex');
    expect(staticValue).toHaveClass('break-all');
    expect(staticValue).not.toHaveClass('whitespace-nowrap');
  });

  it('shows wallet baseline and effective value when a read-only position has an override', () => {
    renderInput({
      sideData: makeSide({ walletValue: 1000, amount: '1500' }),
      readOnly: true,
      readOnlyReason: 'Borrow unavailable',
    });

    expect(screen.getByText('1,500')).toBeInTheDocument();
    expect(screen.getByText('1,000.00')).toBeInTheDocument();
    expect(screen.getByText('→')).toBeInTheDocument();
    expect(screen.getByRole('group', { name: /wallet 1,000.00 USD → 1,500 USD.*read-only/i })).toBeInTheDocument();
  });

  it('does not duplicate a read-only baseline when the override equals the wallet', () => {
    renderInput({
      sideData: makeSide({ walletValue: 1500, amount: '1500' }),
      readOnly: true,
      readOnlyReason: 'Borrow unavailable',
    });

    expect(screen.getByText('1,500')).toBeInTheDocument();
    expect(screen.queryByText('1,500.00')).not.toBeInTheDocument();
    expect(screen.queryByText('→')).not.toBeInTheDocument();
  });

  it('does not show a direction for a token override without a price', () => {
    renderInput({
      sideData: makeSide({ walletValue: 1000, inputMode: 'token', amount: '500' }),
      tokenPriceInUsd: 0,
      readOnly: true,
      readOnlyReason: 'Borrow unavailable',
    });

    expect(screen.getByText('500')).toBeInTheDocument();
    expect(screen.queryByText('→')).not.toBeInTheDocument();
    expect(screen.queryByText('1,000.00')).not.toBeInTheDocument();
  });

  it('keeps a legacy manual amount visible when the side becomes read-only', () => {
    renderInput({
      sideData: makeSide({ amount: '2000' }),
      readOnly: true,
      readOnlyReason: 'Reserve unavailable',
    });

    expect(screen.getByText('2,000')).toBeInTheDocument();
  });

  it('does not invent a position when a read-only side is empty', () => {
    renderInput({ readOnly: true, readOnlyReason: 'Borrow unavailable' });

    expect(screen.getByText('—')).toBeInTheDocument();
    expect(screen.queryByText('0')).not.toBeInTheDocument();
    const lock = screen.getByTestId('read-only-lock');
    expect(lock.tagName).toBe('BUTTON');
    expect(lock).toHaveAccessibleName(/Read-only: Borrow unavailable/i);
    expect((lock as HTMLButtonElement).tabIndex).toBe(0);
    expect(lock).toHaveClass('h-11', 'w-11', 'active:bg-muted/40', 'md:hover:bg-muted/40', 'focus-visible:ring-2');
    expect(screen.getByRole('group', { name: /no position.*read-only.*Borrow unavailable/i })).toBeInTheDocument();
  });

  it('applies the same read-only position rendering to the supply side', () => {
    renderInput({
      sideData: makeSide({ walletValue: 500 }),
      side: 'supply',
      readOnly: true,
      readOnlyReason: 'Supply unavailable',
    });

    expect(screen.getByText('500.00')).toBeInTheDocument();
    expect(screen.getByRole('group', { name: /supply.*read-only.*Supply unavailable/i })).toBeInTheDocument();
  });

  it('keeps an unmodified editable wallet position neutral instead of showing a red decrease', () => {
    renderInput({ sideData: makeSide({ walletValue: 1234.56 }) });

    const arrow = screen.getByText('→');
    expect(arrow).toHaveClass('text-muted-foreground');
    expect(arrow).not.toHaveClass('text-red-500');
    expect(screen.getByPlaceholderText('1,234.56')).toBeInTheDocument();
  });

  it('still commits an edited value when the side is editable', () => {
    const { actions } = renderInput({ sideData: makeSide({ walletValue: 1000 }) });

    const input = screen.getByPlaceholderText('1,000.00');
    fireEvent.change(input, { target: { value: '1500' } });
    fireEvent.blur(input);

    expect(actions.updateReserve).toHaveBeenCalledWith('r-usdc', {
      borrowAmount: '1,500',
      borrowDeltaSign: 1,
      borrowDeltaRawUsd: 500,
    });
  });
});
