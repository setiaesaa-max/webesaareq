export const DEPOSIT_FEE_PERCENT = 2

export function calculateDepositFee(amount: number) {
  return Math.ceil((amount * DEPOSIT_FEE_PERCENT) / 100)
}

export function calculateDepositNet(amount: number) {
  return amount - calculateDepositFee(amount)
}
