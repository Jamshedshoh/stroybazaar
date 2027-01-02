import { hostFromUri } from '@stroybazaar/shared';
import Constants from 'expo-constants';
import { Platform } from 'react-native';

/** The computer running the dev servers, when on a phone (Expo Go); null on web and in built apps. */
export const devHost = Platform.OS === 'web' ? null : hostFromUri(Constants.expoConfig?.hostUri);
