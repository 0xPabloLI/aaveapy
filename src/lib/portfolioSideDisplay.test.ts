import { describe, expect, it } from 'vitest';
import type { PortfolioSideData } from '@/types/portfolio';
import { resolvePortfolioSideView } from './portfolioSideDisplay';

const makeSide = (overrides: Partial<PortfolioSideData> = {}): PortfolioSideData => ({
  amount: '',
  inputMode: 'usd',
  walletValue: null,
  ...overrides,
});

describe('resolvePortfolioSideView', () => {
  it('wallet-only USD position resolves to the wallet value with no delta', () => {
    const view = resolvePortfolioSideView(makeSide({ walletValue: 1234.56 }));

    expect(view).toMatchObject({
      hasWallet: true,
      hasOverride: false,
      hasPosition: true,
      walletText: '1,234.56',
      walletUnit: 'usd',
      valueText: '1,234.56',
      valueUnit: 'usd',
      direction: 'flat',
      effectiveUsd: 1234.56,
    });
  });

  it('wallet + higher override resolves upward', () => {
    const view = resolvePortfolioSideView(makeSide({ walletValue: 1000, amount: '1500' }));

    expect(view).toMatchObject({
      hasOverride: true,
      walletText: '1,000.00',
      valueText: '1,500',
      direction: 'up',
      effectiveUsd: 1500,
    });
  });

  it('wallet + lower override resolves downward', () => {
    const view = resolvePortfolioSideView(makeSide({ walletValue: 1000, amount: '999' }));

    expect(view.direction).toBe('down');
    expect(view.effectiveUsd).toBe(999);
  });

  it('wallet + equal override resolves flat', () => {
    const view = resolvePortfolioSideView(makeSide({ walletValue: 1000, amount: '1,000' }));

    expect(view.direction).toBe('flat');
  });

  it('wallet-only position resolves flat even though the input string is empty', () => {
    const view = resolvePortfolioSideView(makeSide({ walletValue: 1042.57 }));

    expect(view.direction).toBe('flat');
  });

  it('manual amount resolves without a wallet baseline', () => {
    const view = resolvePortfolioSideView(makeSide({ amount: '2000' }));

    expect(view).toMatchObject({
      hasWallet: false,
      hasOverride: true,
      hasPosition: true,
      walletText: '',
      valueText: '2,000',
      valueUnit: 'usd',
      direction: 'flat',
      effectiveUsd: 2000,
    });
  });

  it('empty side resolves to no position', () => {
    const view = resolvePortfolioSideView(makeSide());

    expect(view).toMatchObject({
      hasWallet: false,
      hasOverride: false,
      hasPosition: false,
      valueText: '',
      direction: 'flat',
    });
  });

  it('zero wallet balance resolves to no position', () => {
    const view = resolvePortfolioSideView(makeSide({ walletValue: 0 }));

    expect(view.hasPosition).toBe(false);
    expect(view.valueText).toBe('');
  });

  it('token mode wallet position converts using the token price', () => {
    const view = resolvePortfolioSideView(makeSide({ walletValue: 2000, inputMode: 'token' }), 2);

    expect(view).toMatchObject({
      hasWallet: true,
      walletUnit: 'token',
      walletText: '1,000.0000',
      valueText: '1,000.0000',
      valueUnit: 'token',
      direction: 'flat',
    });
  });

  it('token mode override resolves upward in token units', () => {
    const view = resolvePortfolioSideView(makeSide({ walletValue: 2000, inputMode: 'token', amount: '1500' }), 2);

    expect(view).toMatchObject({
      valueText: '1,500',
      valueUnit: 'token',
      direction: 'up',
      effectiveUsd: 3000,
    });
    expect(view.walletText).toBe('1,000.0000');
  });

  it.each([undefined, 0])(
    'token override without a valid price (%s) has no comparable direction',
    (tokenPriceInUsd) => {
      const view = resolvePortfolioSideView(
        makeSide({ walletValue: 2000, inputMode: 'token', amount: '1500' }),
        tokenPriceInUsd,
      );

      expect(view).toMatchObject({
        valueText: '1,500',
        valueUnit: 'token',
        direction: 'flat',
        effectiveUsd: 0,
      });
    },
  );

  it('token mode without a price falls back to USD for the wallet value', () => {
    const view = resolvePortfolioSideView(makeSide({ walletValue: 2000, inputMode: 'token' }));

    expect(view).toMatchObject({
      walletUnit: 'usd',
      walletText: '2,000.00',
      valueUnit: 'usd',
      valueText: '2,000.00',
    });
  });

  it('token mode manual amount keeps token units even without a price', () => {
    const view = resolvePortfolioSideView(makeSide({ inputMode: 'token', amount: '500' }));

    expect(view).toMatchObject({
      valueText: '500',
      valueUnit: 'token',
      direction: 'flat',
    });
  });

  it('explicit zero override resolves downward against a positive wallet', () => {
    const view = resolvePortfolioSideView(makeSide({ walletValue: 1000, amount: '0' }));

    expect(view).toMatchObject({
      hasOverride: true,
      valueText: '0',
      direction: 'down',
      effectiveUsd: 0,
    });
  });
});
