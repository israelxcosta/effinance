// Loan math (Price table: equal installments, the first one month after the credit).

/** Monthly rate `i` such that `principal = installment × (1 − (1+i)^−n) / i`. 0 when there is no interest. */
export function loanMonthlyRate(principal: number, installments: number, installment: number): number {
  if (principal <= 0 || installments <= 0 || installment <= 0) return 0;
  if (installment * installments <= principal) return 0;
  const pv = (i: number) => (i === 0 ? installment * installments : (installment * (1 - (1 + i) ** -installments)) / i);
  // pv(i) decreases as i grows: bisection between 0 and a rate high enough to undershoot.
  let lo = 0;
  let hi = 1;
  while (pv(hi) > principal && hi < 1e6) hi *= 2;
  for (let k = 0; k < 200; k++) {
    const mid = (lo + hi) / 2;
    if (pv(mid) > principal) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

export interface LoanSummary {
  /** Sum of the installments. */
  total: number;
  /** total − principal. */
  interest: number;
  /** Effective monthly rate (0.0199 = 1,99% a.m.). */
  monthlyRate: number;
  /** (1 + monthly)^12 − 1. */
  annualRate: number;
}

/** Interest and rates of a loan of `principal` paid as `installments` that add up to `total` (cents). */
export function loanSummary(principal: number, installments: number, total: number): LoanSummary {
  const monthlyRate = loanMonthlyRate(principal, installments, total / installments);
  return {
    total,
    interest: total - principal,
    monthlyRate,
    annualRate: (1 + monthlyRate) ** 12 - 1,
  };
}
