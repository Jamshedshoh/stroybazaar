// expo-notifications for unit tests: no permission and no push address (tests that need them mock this module).
export const AndroidImportance = { DEFAULT: 3 };
export const getPermissionsAsync = async () => ({ status: 'denied' });
export const requestPermissionsAsync = async () => ({ status: 'denied' });
export const getExpoPushTokenAsync = async (): Promise<{ data: string }> => {
  throw new Error('no push in unit tests');
};
export const setNotificationChannelAsync = async () => null;
export const setNotificationHandler = () => undefined;
