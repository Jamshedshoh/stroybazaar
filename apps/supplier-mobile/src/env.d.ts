// Expo inlines EXPO_PUBLIC_* variables at build time.
declare const process: {
  env: {
    EXPO_PUBLIC_AUTH_API_URL?: string;
    EXPO_PUBLIC_SUPPLIER_API_URL?: string;
    EXPO_PUBLIC_MEDIA_API_URL?: string;
    EXPO_PUBLIC_MESSAGE_API_URL?: string;
    EXPO_PUBLIC_HELP_API_URL?: string;
    EXPO_PUBLIC_DELIVERY_API_URL?: string;
    EXPO_PUBLIC_TRACKER_API_URL?: string;
    EXPO_PUBLIC_AGENT_API_URL?: string;
    EXPO_PUBLIC_PAYMENT_API_URL?: string;
    /** `off`: this build hides the assistant while it is paid for (lib/assistantPass.ts). */
    EXPO_PUBLIC_ASSISTANT_PASS?: string;
    /** The EAS project (`eas init`): Expo push addresses need it. */
    EXPO_PUBLIC_EAS_PROJECT_ID?: string;
  };
};
