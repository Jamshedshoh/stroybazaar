import 'react-native-gesture-handler';
import React, { useEffect } from 'react';
import { AppState } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { NavigationContainer } from '@react-navigation/native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renewLogin } from '@/api/client';
import '@/i18n';
import { setI18nLanguage } from '@/i18n';
import AppNavigator from '@/navigation';
import { useStore } from '@/store/useStore';
import { registerDevice, showNotifications } from '@/utils/pushDevice';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60 * 2,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

export default function App() {
  const language = useStore((state) => state.language);
  const token = useStore((state) => state.session?.token);

  useEffect(() => {
    setI18nLanguage(language);
  }, [language]);

  useEffect(() => {
    showNotifications();
  }, []);

  useEffect(() => {
    // Record the phone for push after every sign-in, renewal or password change (each gives a new token).
    if (token) void registerDevice(token, 'buyer');
  }, [token]);

  useEffect(() => {
    // Keep a login in regular use alive: renew once the saved login loads and whenever the app comes back.
    if (!token) return;
    void renewLogin();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void renewLogin();
    });
    return () => subscription.remove();
  }, [token]);

  return (
    <QueryClientProvider client={queryClient}>
      <SafeAreaProvider>
        <NavigationContainer>
          <AppNavigator />
          <StatusBar style="dark" />
        </NavigationContainer>
      </SafeAreaProvider>
    </QueryClientProvider>
  );
}
