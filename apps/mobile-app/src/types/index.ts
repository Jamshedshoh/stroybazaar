// Domain types are the public API's (apps/api), generated into @stroybazaar/api-client.
// Type-only imports: nothing from the client package is bundled into the app.
import type { Api, Auth, DeliveryApi, TrackerApi, HelpApi } from '@stroybazaar/api-client';
import type { City } from '@stroybazaar/shared';

export type { City };
export type Language = Api['Language'];
/** Sign-in codes in Telegram (auth-api): whether it can be connected, and the connection. */
export type TelegramStatus = Auth['TelegramStatus'];
export type TelegramLink = Auth['TelegramLink'];
export type LocalizedText = Api['LocalizedText'];
export type HelpPage = Api['HelpPage'];
export type HelpTopic = HelpApi['HelpTopic'];
export type MyHelpRequest = HelpApi['MyHelpRequest'];
export type MyHelpRequestThread = HelpApi['MyHelpRequestThread'];
export type HelpMessage = HelpApi['PersonHelpMessage'];
export type CatalogIcon = Api['CatalogIcon'];
export type CatalogNodeCard = Api['CatalogNodeCard'];
export type CatalogNodePage = Api['CatalogNodePage'];
export type CatalogFacets = Api['CatalogFacets'];
export type Facet = Api['Facet'];
export type SpecDisplay = Api['SpecDisplay'];
export type Supplier = Api['Supplier'];
export type WholesaleTier = Api['WholesaleTier'];
export type Product = Api['Product'];
export type PaymentMethod = Api['PaymentMethod'];
export type OrderStatus = Api['OrderStatus'];
export type OrderLine = Api['OrderLine'];
export type Order = Api['Order'];
/** What a supplier offers in a city. */
export type SupplierWays = Api['SupplierWays'];
/** How an order can get to the buyer. */
export type DeliveryWay = SupplierWays['ways'][number];
/** A driver from the load board of before who brings an order (delivery-api). */
export type BuyerDelivery = NonNullable<DeliveryApi['BuyerDelivery']['delivery']>;
export type Tracking = TrackerApi['Tracking'];
export type ProductSuggestion = Api['ProductSuggestion'];
export type RFQItem = Api['RFQItem'];
export type RFQStatus = Api['RFQStatus'];
export type Quote = Api['Quote'];
export type RFQ = Api['RFQ'];
export type Review = Api['Review'];
export type User = Api['User'];
export type Deal = Api['Deal'];
export type CartPricing = Api['CartPricing'];
export type CartPricingGroup = CartPricing['suppliers'][number];

export interface CartItem {
  productId: string;
  quantity: number;
}
