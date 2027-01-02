import type { SupplierApi } from '@stroybazaar/api-client';
import type { AssistantPage } from '@stroybazaar/shared';
import type { NavigatorScreenParams } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

export type TabParamList = {
  Overview: undefined;
  Products: undefined;
  Rfqs: { filter?: SupplierApi['RfqFilter'] } | undefined;
  Orders: { status?: SupplierApi['OrderStatus'] } | undefined;
  Settings: undefined;
};

export type RootStackParamList = {
  Tabs: NavigatorScreenParams<TabParamList> | undefined;
  OrderDetail: { orderId: string };
  RfqDetail: { rfqId: string };
  ProductForm: { productId?: string };
  /** `page`: what the supplier was looking at. */
  Assistant: { page: AssistantPage };
  ChooseSupplier: undefined;
  Delivery: undefined;
  Staff: undefined;
  Payments: undefined;
  Help: undefined;
  HelpRequests: undefined;
  NewHelpRequest: undefined;
  HelpRequest: { requestId: string };
};

/** For any screen: open stack screens and switch tabs. */
export type Nav = NativeStackNavigationProp<RootStackParamList>;
