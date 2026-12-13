import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { LoanInput, LoanResponse } from '@effinance/shared';
import { api } from '@/lib/api';
import { invalidateFinancialData } from '@/lib/query-keys';

export function useCreateLoan() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: LoanInput) => api<LoanResponse>('/loans', { method: 'POST', body: input }),
    onSuccess: () => invalidateFinancialData(qc),
  });
}
