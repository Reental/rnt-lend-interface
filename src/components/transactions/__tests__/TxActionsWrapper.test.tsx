import { render, screen } from '@testing-library/react';
import { ReactNode } from 'react';
import { ModalType } from 'src/hooks/useModal';

import { TxActionsWrapper } from '../TxActionsWrapper';

let mockModalType: number;
let mockGate: { blocked: boolean; state: string };

jest.mock('@lingui/macro', () => ({
  Trans: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
jest.mock('src/hooks/useModal', () => ({
  ModalType: { Supply: 0, Withdraw: 1, Borrow: 2, Repay: 3, CollateralChange: 4, Emode: 5 },
  useModalContext: () => ({ txError: undefined, type: mockModalType }),
}));
jest.mock('src/libs/hooks/useWeb3Context', () => ({
  useWeb3Context: () => ({ readOnlyModeAddress: undefined }),
}));
jest.mock('src/libs/reental/ReentalDataProvider', () => ({ useTwoFAGate: () => mockGate }));
jest.mock('src/ui-config/errorMapping', () => ({ TxAction: {} }));
jest.mock('../../infoTooltips/ApprovalTooltip', () => ({ ApprovalTooltip: () => null }));

const renderActions = (type: ModalType) => {
  mockModalType = type;
  render(
    <TxActionsWrapper
      actionText="Confirm"
      actionInProgressText="Confirming"
      handleAction={jest.fn()}
      isWrongNetwork={false}
      mainTxState={{}}
      preparingTransactions={false}
      requiresApproval={false}
    />
  );
  return screen.getByRole('button') as HTMLButtonElement;
};

describe('TxActionsWrapper 2FA time window', () => {
  beforeEach(() => (mockGate = { blocked: true, state: 'closed' }));

  it.each([
    ['Borrow', ModalType.Borrow],
    ['Withdraw', ModalType.Withdraw],
    ['CollateralChange', ModalType.CollateralChange],
    ['Emode', ModalType.Emode],
  ])('blocks %s while the window is closed', (_, type) => {
    expect(renderActions(type).disabled).toBe(true);
    expect(screen.queryByText(/Open your time window/)).not.toBeNull();
  });

  it.each([
    ['Supply', ModalType.Supply],
    ['Repay', ModalType.Repay],
  ])('leaves %s available', (_, type) => {
    expect(renderActions(type).disabled).toBe(false);
    expect(screen.queryByText(/Open your time window/)).toBeNull();
  });

  it('enables Borrow once the window is open', () => {
    mockGate = { blocked: false, state: 'open' };
    expect(renderActions(ModalType.Borrow).disabled).toBe(false);
  });
});
