import { useQuery } from '@tanstack/react-query';
import { agent, payments } from '@/api/client';
import { assistantHidden } from '@/lib/assistantPass';

const PASS = process.env.EXPO_PUBLIC_ASSISTANT_PASS;

export const usePayments = () => useQuery({ queryKey: ['payments'], queryFn: payments.list });
export const usePremium = () => useQuery({ queryKey: ['premium'], queryFn: payments.premium });

/** Whether the assistant is left out of this build now (lib/assistantPass.ts). Asks only in such a build. */
export function useAssistantHidden() {
  const { data } = useQuery({ queryKey: ['assistant-availability'], queryFn: agent.availability, enabled: PASS === 'off' });
  return assistantHidden(PASS, data);
}
