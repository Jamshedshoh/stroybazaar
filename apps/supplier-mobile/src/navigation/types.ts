import type { SupplierApi } from '@stroybazaar/api-client';

export type TabParamList = {
  Overview: undefined;
  Products: undefined;
  Rfqs: { filter?: SupplierApi['RfqFilter'] } | undefined;
  Orders: { status?: SupplierApi['OrderStatus'] } | undefined;
  Settings: undefined;
};

export type RootStackParamList = {
  Tabs: undefined;
  OrderDetail: { orderId: string };
  RfqDetail: { rfqId: string };
  ProductForm: { productId?: string };
  ChooseSupplier: undefined;
};
