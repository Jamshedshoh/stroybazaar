import Ionicons from '@expo/vector-icons/Ionicons';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { AppState } from 'react-native';
import React, { useEffect } from 'react';
import { ApiError, renewLogin } from '@/api/client';
import { registerDevice, showNotifications } from '@/lib/pushDevice';
import { AssistantButton } from '@/components/assistant/AssistantButton';
import { ErrorState, LoadingState } from '@/components/ui';
import { useMe } from '@/hooks/useMe';
import { useT } from '@/i18n';
import AssistantScreen from '@/screens/AssistantScreen';
import ChooseSupplierScreen, { ChooseSupplier } from '@/screens/ChooseSupplierScreen';
import NoAccessScreen from '@/screens/NoAccessScreen';
import HelpRequestScreen from '@/screens/HelpRequestScreen';
import HelpRequestsScreen from '@/screens/HelpRequestsScreen';
import DeliveryScreen from '@/screens/DeliveryScreen';
import PaymentsScreen from '@/screens/PaymentsScreen';
import HelpScreen from '@/screens/HelpScreen';
import NewHelpRequestScreen from '@/screens/NewHelpRequestScreen';
import OrderDetailScreen from '@/screens/OrderDetailScreen';
import OrdersScreen from '@/screens/OrdersScreen';
import OverviewScreen from '@/screens/OverviewScreen';
import ProductFormScreen from '@/screens/ProductFormScreen';
import ProductsScreen from '@/screens/ProductsScreen';
import RfqDetailScreen from '@/screens/RfqDetailScreen';
import RfqsScreen from '@/screens/RfqsScreen';
import SettingsScreen from '@/screens/SettingsScreen';
import StaffScreen from '@/screens/StaffScreen';
import SignInScreen from '@/screens/SignInScreen';
import { useSession } from '@/store/session';
import { colors } from '@/theme';
import type { RootStackParamList, TabParamList } from './types';

const Tab = createBottomTabNavigator<TabParamList>();
const Stack = createNativeStackNavigator<RootStackParamList>();

const tabIcons: Record<keyof TabParamList, [string, string]> = {
  Overview: ['speedometer', 'speedometer-outline'],
  Products: ['cube', 'cube-outline'],
  Rfqs: ['clipboard', 'clipboard-outline'],
  Orders: ['receipt', 'receipt-outline'],
  Settings: ['settings', 'settings-outline'],
};

function MainTabs() {
  const { t } = useT();
  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerTitleStyle: { fontWeight: '800', color: colors.ink },
        headerRight: () => <AssistantButton page={{ screen: route.name === 'Products' ? 'products' : route.name === 'Orders' ? 'orders' : 'other' }} />,
        tabBarActiveTintColor: colors.primaryDark,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: { borderTopColor: colors.line, height: 62, paddingBottom: 6 },
        tabBarLabelStyle: { fontSize: 11, fontWeight: '600' },
        tabBarIcon: ({ color, size, focused }) => (
          <Ionicons name={tabIcons[route.name][focused ? 0 : 1] as never} size={size ?? 22} color={color} />
        ),
      })}
    >
      <Tab.Screen name="Overview" component={OverviewScreen} options={{ title: t('nav.overview') }} />
      <Tab.Screen name="Products" component={ProductsScreen} options={{ title: t('nav.products') }} />
      <Tab.Screen name="Rfqs" component={RfqsScreen} options={{ title: t('nav.rfqs') }} />
      <Tab.Screen name="Orders" component={OrdersScreen} options={{ title: t('nav.orders') }} />
      <Tab.Screen name="Settings" component={SettingsScreen} options={{ title: t('nav.settings') }} />
    </Tab.Navigator>
  );
}

function SupplierApp() {
  const { t } = useT();
  return (
    <Stack.Navigator screenOptions={{ headerTintColor: colors.primaryDark, headerTitleStyle: { color: colors.ink }, headerBackTitle: t('common.back') }}>
      <Stack.Screen name="Tabs" component={MainTabs} options={{ headerShown: false }} />
      <Stack.Screen
        name="OrderDetail"
        component={OrderDetailScreen}
        options={({ route }) => ({ title: t('nav.orders'), headerRight: () => <AssistantButton page={{ screen: 'order', id: route.params.orderId }} /> })}
      />
      <Stack.Screen name="RfqDetail" component={RfqDetailScreen} options={{ title: t('nav.rfqs') }} />
      <Stack.Screen
        name="ProductForm"
        component={ProductFormScreen}
        options={({ route }) => ({
          title: t('nav.products'),
          headerRight: () => <AssistantButton page={route.params?.productId ? { screen: 'product', id: route.params.productId } : { screen: 'products' }} />,
        })}
      />
      <Stack.Screen name="Assistant" component={AssistantScreen} options={{ title: t('assistant.title'), animation: 'slide_from_right' }} />
      <Stack.Screen name="Delivery" component={DeliveryScreen} options={{ title: t('nav.delivery') }} />
      <Stack.Screen name="Staff" component={StaffScreen} options={{ title: t('staff.title') }} />
      <Stack.Screen name="Payments" component={PaymentsScreen} options={{ title: t('payments.title') }} />
      <Stack.Screen name="Help" component={HelpScreen} options={{ title: t('help.title') }} />
      <Stack.Screen name="HelpRequests" component={HelpRequestsScreen} options={{ title: t('requests.title') }} />
      <Stack.Screen name="NewHelpRequest" component={NewHelpRequestScreen} options={{ title: t('requests.new') }} />
      <Stack.Screen name="HelpRequest" component={HelpRequestScreen} options={{ title: t('requests.title') }} />
      <Stack.Screen
        name="ChooseSupplier"
        component={ChooseSupplierScreen as never}
        options={{ title: t('nav.switchSupplier'), presentation: 'modal' }}
      />
    </Stack.Navigator>
  );
}

/**
 * Signed out → sign in. Not staff of any supplier → no access. Staff of several and none
 * chosen → choose. Otherwise the app, working as the chosen (or only) supplier.
 */
export default function RootNavigator() {
  const { token, supplierId, chooseSupplier } = useSession();
  const me = useMe();
  const error = me.error instanceof ApiError ? me.error : null;

  useEffect(() => {
    showNotifications();
  }, []);

  useEffect(() => {
    // Record the phone for push after every sign-in, renewal or password change (each gives a new token).
    if (token) void registerDevice(token, 'supplier');
  }, [token]);

  useEffect(() => {
    // Keep a login in regular use alive: renew on start and whenever the app comes back.
    void renewLogin();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void renewLogin();
    });
    return () => subscription.remove();
  }, [token]);

  useEffect(() => {
    // The chosen supplier no longer has this person as staff: choose again.
    if (error?.code === 'NOT_STAFF_OF_SUPPLIER' && supplierId) chooseSupplier(null);
  }, [error?.code, supplierId, chooseSupplier]);

  useEffect(() => {
    // Staff of one supplier work as it without choosing.
    const only = me.data?.suppliers.length === 1 ? me.data.suppliers[0] : undefined;
    if (only && supplierId !== only.id) chooseSupplier(only.id);
  }, [me.data, supplierId, chooseSupplier]);

  if (!token) return <SignInScreen />;
  if (error?.code === 'NO_SUPPLIER') return <NoAccessScreen />;
  if (me.isPending) return <LoadingState />;
  if (me.isError) return <ErrorState error={me.error} onRetry={() => me.refetch()} />;
  if (!me.data.supplier) return <ChooseSupplier suppliers={me.data.suppliers} />;
  return <SupplierApp />;
}
