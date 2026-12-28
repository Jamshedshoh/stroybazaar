import { useIsFocused } from '@react-navigation/native';
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

/**
 * react-query's `refetchInterval` for a screen that should stay current, such as a help request: `ms` while the
 * screen is in front and the app is open, otherwise off.
 */
export function useLiveInterval(ms = 30_000): number | false {
  const focused = useIsFocused();
  const [active, setActive] = useState(AppState.currentState === 'active');
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => setActive(state === 'active'));
    return () => subscription.remove();
  }, []);
  return focused && active ? ms : false;
}
