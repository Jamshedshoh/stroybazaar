import type { ConfigContext, ExpoConfig } from 'expo/config';

// app.json holds the app's settings. This adds push: the notifications plugin, and the EAS project id that Expo
// push addresses need (EXPO_PUBLIC_EAS_PROJECT_ID, from `eas init`). Without an id the app records no device.
export default ({ config }: ConfigContext): ExpoConfig => ({
  ...(config as ExpoConfig),
  plugins: [...(config.plugins ?? []), 'expo-notifications'],
  extra: { ...config.extra, eas: { projectId: process.env.EXPO_PUBLIC_EAS_PROJECT_ID ?? config.extra?.eas?.projectId } },
});
