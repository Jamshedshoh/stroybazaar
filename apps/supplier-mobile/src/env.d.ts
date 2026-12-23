// Expo inlines EXPO_PUBLIC_* variables at build time.
declare const process: {
  env: {
    EXPO_PUBLIC_AUTH_API_URL?: string;
    EXPO_PUBLIC_SUPPLIER_API_URL?: string;
    EXPO_PUBLIC_MEDIA_API_URL?: string;
  };
};
