import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import type { CompositeScreenProps, NavigatorScreenParams } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

export type RootStackParamList = {
  Tabs: NavigatorScreenParams<TabParamList> | undefined;
  ProductDetail: { productId: string };
  Cart: undefined;
  Checkout: undefined;
  CreateRFQ: undefined;
  RFQDetail: { rfqId: string };
  Suppliers: undefined;
  SupplierDetail: { supplierId: string };
  Reviews: { supplierId: string; orderId?: string };
  OrderDelivery: { orderId: string };
  Help: undefined;
  HelpRequests: undefined;
  NewHelpRequest: undefined;
  HelpRequest: { requestId: string };
};

export type TabParamList = {
  Home: undefined;
  /** A catalog level (the categories when none) and its spec filters, as the website's links carry them. */
  Catalog: { nodeId?: string; filters?: string } | undefined;
  RFQ: undefined;
  Orders: undefined;
  Profile: undefined;
};

export type RootProps<K extends keyof RootStackParamList> = NativeStackScreenProps<
  RootStackParamList,
  K
>;

export type TabProps<K extends keyof TabParamList> = CompositeScreenProps<
  BottomTabScreenProps<TabParamList, K>,
  NativeStackScreenProps<RootStackParamList>
>;
