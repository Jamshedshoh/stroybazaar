import { describe, expect, it } from 'vitest';
import { queryClient } from '@/api/queryClient';
import { useSession } from './session';

describe('session', () => {
  it('switching supplier clears the query cache', () => {
    useSession.getState().signIn('tok', '+992900000001');
    useSession.getState().chooseSupplier('s1');
    queryClient.setQueryData(['orders'], [1]);
    useSession.getState().chooseSupplier('s2');
    expect(queryClient.getQueryData(['orders'])).toBeUndefined();
    expect(useSession.getState().supplierId).toBe('s2');
  });

  it('signing out forgets the login, the supplier and the cache', () => {
    useSession.getState().signIn('tok', '+992900000001');
    useSession.getState().chooseSupplier('s1');
    queryClient.setQueryData(['me'], { x: 1 });
    useSession.getState().signOut();
    expect(useSession.getState()).toMatchObject({ token: null, phone: null, supplierId: null });
    expect(queryClient.getQueryData(['me'])).toBeUndefined();
  });

  it('signing in as someone else starts without a supplier', () => {
    useSession.getState().signIn('a', '+1');
    useSession.getState().chooseSupplier('s1');
    useSession.getState().signIn('b', '+2');
    expect(useSession.getState().supplierId).toBeNull();
  });
});
