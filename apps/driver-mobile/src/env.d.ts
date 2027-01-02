// Expo inlines EXPO_PUBLIC_* variables at build time.
declare const process: {
  env: {
    EXPO_PUBLIC_AUTH_API_URL?: string;
    EXPO_PUBLIC_DELIVERY_API_URL?: string;
    EXPO_PUBLIC_TRACKER_API_URL?: string;
    EXPO_PUBLIC_HELP_API_URL?: string;
    /** The buyers' website, which holds the privacy policy. Without it the app shows no link. */
    EXPO_PUBLIC_WEBSITE_URL?: string;
  };
};
