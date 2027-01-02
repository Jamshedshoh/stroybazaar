import { createNativeStackNavigator, type NativeStackNavigationProp } from '@react-navigation/native-stack';
import React from 'react';
import { useT } from '@/i18n';
import ConsentScreen from '@/screens/ConsentScreen';
import OrderScreen from '@/screens/OrderScreen';
import OrdersScreen from '@/screens/OrdersScreen';
import ProfileScreen from '@/screens/ProfileScreen';
import SignInScreen from '@/screens/SignInScreen';
import { useSession } from '@/store/session';
import { colors } from '@/theme';

export type Screens = { Orders: undefined; Order: { id: string }; Consent: undefined; Profile: undefined; SignIn: undefined };
export type Nav = NativeStackNavigationProp<Screens>;

const Stack = createNativeStackNavigator<Screens>();

export default function RootNavigator() {
  const { t } = useT();
  const signedIn = useSession((state) => state.token !== null);
  return (
    <Stack.Navigator screenOptions={{ headerTintColor: colors.ink, headerBackButtonDisplayMode: 'minimal', contentStyle: { backgroundColor: colors.background } }}>
      {signedIn ? (
        <>
          <Stack.Screen name="Orders" component={OrdersScreen} options={{ title: t('orders.title') }} />
          <Stack.Screen name="Order" component={OrderScreen} options={{ title: '' }} />
          <Stack.Screen name="Consent" component={ConsentScreen} options={{ title: t('share.title'), presentation: 'modal' }} />
          <Stack.Screen name="Profile" component={ProfileScreen} options={{ title: t('profile.title') }} />
        </>
      ) : (
        <Stack.Screen name="SignIn" component={SignInScreen} options={{ headerShown: false }} />
      )}
    </Stack.Navigator>
  );
}
