import { buyerWayTexts, createTranslator, deliveryTexts } from '@stroybazaar/shared';
import { useMemo } from 'react';
import { useStore } from '@/store/useStore';

/** The words for deliveries, the same as on the website, with its number and date formats. */
export function useDeliveryWords() {
  const language = useStore((state) => state.language);
  return useMemo(() => ({ language, ...createTranslator({ ...deliveryTexts[language], ...buyerWayTexts[language] }, language) }), [language]);
}
