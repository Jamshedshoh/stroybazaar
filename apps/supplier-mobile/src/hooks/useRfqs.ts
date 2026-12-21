import type { SupplierApi } from '@stroybazaar/api-client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supplier } from '@/api/client';
import { query } from '@/api/query';

type RFQ = SupplierApi['RFQ'];

export const useRfqs = (filter?: SupplierApi['RfqFilter']) =>
  useQuery({ queryKey: ['rfqs', filter ?? 'all'], queryFn: () => supplier.get<RFQ[]>(`/rfqs${query({ filter })}`) });

export const useRfq = (rfqId: string) =>
  useQuery({ queryKey: ['rfq', rfqId], queryFn: () => supplier.get<RFQ>(`/rfqs/${encodeURIComponent(rfqId)}`) });

export function useSendQuote(rfqId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: SupplierApi['CreateQuoteRequest']) => supplier.post<unknown>(`/rfqs/${encodeURIComponent(rfqId)}/quotes`, body),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['rfq', rfqId] });
      void client.invalidateQueries({ queryKey: ['rfqs'] });
      void client.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}
