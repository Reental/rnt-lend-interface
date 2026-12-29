import { act, renderHook } from '@testing-library/react';
import { PropsWithChildren } from 'react';

import { ReentalDataProvider, useTwoFAGate } from '../ReentalDataProvider';

const NOW = new Date('2026-12-28T10:00:00Z');
const nowSeconds = NOW.getTime() / 1000;

let mockStore: Record<string, unknown>;
let mockQuery: Record<string, unknown>;
let mockBalances: Record<string, unknown>;
let mockAppData: Record<string, unknown>;

// viem needs TextEncoder, which jsdom lacks; the provider only takes this constant from it
jest.mock('viem', () => ({ maxUint160: BigInt(1) }));
jest.mock('src/store/root', () => ({
  useRootStore: (selector: (store: unknown) => unknown) => selector(mockStore),
}));
jest.mock('src/store/v3MigrationSelectors', () => ({ selectIsMigrationAvailable: () => false }));
jest.mock('src/utils/marketsAndNetworksConfig', () => ({
  isFeatureEnabled: { twoFA: (market: { twoFA: boolean }) => market.twoFA },
}));
jest.mock('src/hooks/app-data-provider/useWalletBalances', () => ({
  useWalletBalances: () => mockBalances,
}));
jest.mock('src/hooks/app-data-provider/useAppDataProvider', () => ({
  useAppDataContext: () => mockAppData,
}));
jest.mock('../2fa/services', () => ({ use2FA: () => mockQuery }));
jest.mock('src/components/Reental/TwoFABanner/TwoFABanner', () => ({ TwoFABanner: () => null }));
jest.mock('src/components/Reental/TwoFACoundown/TwoFACountdown', () => ({
  TwoFACountdown: () => null,
}));

const account = (expiresAt: number) => ({
  twoFaAccount: { expiresAt, updatedAt: expiresAt - 1800 },
});

const wrapper = ({ children }: PropsWithChildren) => (
  <ReentalDataProvider>{children}</ReentalDataProvider>
);

const renderGate = () => renderHook(() => useTwoFAGate(), { wrapper });

beforeEach(() => {
  jest.useFakeTimers().setSystemTime(NOW);
  mockStore = { account: '0xuser', currentMarketData: { twoFA: true, chainId: 137 } };
  mockQuery = {
    data: account(nowSeconds + 600),
    isLoading: false,
    errorUpdateCount: 0,
    dataUpdatedAt: 1,
    refetch: jest.fn(),
  };
  mockBalances = { walletBalances: {}, loading: false };
  mockAppData = {
    reserves: [{ underlyingAsset: '0xtoken', usageAsCollateralEnabled: true }],
    userReserves: [{ underlyingAsset: '0xtoken', scaledATokenBalance: '10' }],
    loading: false,
  };
});

afterEach(() => jest.useRealTimers());

describe('useTwoFAGate', () => {
  it('fails loudly outside the provider', () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(() => renderHook(() => useTwoFAGate())).toThrow('within ReentalDataProvider');
    jest.restoreAllMocks();
  });

  it('lets the user operate while the window is open', () => {
    expect(renderGate().result.current).toMatchObject({ state: 'open', blocked: false });
  });

  it('blocks while the first request is in flight', () => {
    mockQuery = { ...mockQuery, data: undefined, isLoading: true };
    expect(renderGate().result.current).toMatchObject({ state: 'checking', blocked: true });
  });

  it('stays blocked when the indexer fails, including during retries', () => {
    mockQuery = { ...mockQuery, data: undefined, isLoading: true, errorUpdateCount: 1 };
    expect(renderGate().result.current).toMatchObject({ state: 'error', blocked: true });
  });

  it('blocks an expired window', () => {
    mockQuery = { ...mockQuery, data: account(nowSeconds - 1) };
    expect(renderGate().result.current).toMatchObject({ state: 'closed', blocked: true });
  });

  it('closes on the clock even if the refetch brings nothing new', () => {
    const { result } = renderGate();
    act(() => {
      jest.advanceTimersByTime(601_000);
    });
    expect(result.current).toMatchObject({ state: 'closed', blocked: true });
    expect(mockQuery.refetch).toHaveBeenCalled();
  });

  it('blocks while collateral is still unknown', () => {
    mockQuery = { ...mockQuery, data: { twoFaAccount: null } };
    mockAppData = { reserves: [], userReserves: [], loading: true };
    expect(renderGate().result.current).toMatchObject({ state: 'checking', blocked: true });
  });

  it.each([
    ['the wallet has no collateral', () => (mockAppData = { ...mockAppData, userReserves: [] })],
    ['no wallet is connected', () => (mockStore = { ...mockStore, account: '' })],
    [
      'the market has no 2FA',
      () => (mockStore = { ...mockStore, currentMarketData: { twoFA: false, chainId: 1 } }),
    ],
  ])('is not required when %s', (_, arrange) => {
    mockQuery = { ...mockQuery, data: undefined };
    arrange();
    expect(renderGate().result.current).toMatchObject({ state: 'notRequired', blocked: false });
  });
});
