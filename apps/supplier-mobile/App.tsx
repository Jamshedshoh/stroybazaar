import 'react-native-gesture-handler';
import React from 'react';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Text } from 'react-native';
import { Screen } from '@/components/ui';
import { useT } from '@/i18n';

function Placeholder() {
  const { t } = useT();
  return (
    <Screen>
      <Text>{t('app.title')}</Text>
    </Screen>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <Placeholder />
    </SafeAreaProvider>
  );
}
