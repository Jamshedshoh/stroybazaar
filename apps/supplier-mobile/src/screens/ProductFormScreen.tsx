import { LOCALES, type Locale, type LocalizedText } from '@stroybazaar/shared';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { SupplierApi } from '@stroybazaar/api-client';
import React, { useEffect, useLayoutEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { supplier } from '@/api/client';
import { Field, FormError } from '@/components/Field';
import { ImagePicker, type ChosenImage } from '@/components/ImagePicker';
import { Button, Card, Chip, ErrorState, LoadingState } from '@/components/ui';
import { useCategories, useProduct } from '@/hooks/useProducts';
import { useT, type TextKey } from '@/i18n';
import { draftFrom, toProductRequest, type ProductDraft, type ProductField } from '@/lib/productForm';
import type { Nav, RootStackParamList } from '@/navigation/types';
import { colors, spacing } from '@/theme';

const LANGUAGE_KEYS: Record<Locale, TextKey> = { en: 'field.nameEn', ru: 'field.nameRu', tj: 'field.nameTj' };
const FIELD_ERRORS: Record<ProductField, TextKey> = {
  categoryId: 'form.required',
  name: 'products.localizedHint',
  unit: 'products.localizedHint',
  attributes: 'products.localizedHint',
  price: 'form.positiveNumber',
  stock: 'form.wholeNumber',
  image: 'form.link',
  tiers: 'form.tiers',
};

/** Add or edit a product with the website's fields, wholesale tiers and image. */
export default function ProductFormScreen() {
  const { t, text } = useT();
  const navigation = useNavigation<Nav>();
  const { productId } = useRoute<RouteProp<RootStackParamList, 'ProductForm'>>().params ?? {};
  const product = useProduct(productId);
  const categories = useCategories();
  const client = useQueryClient();

  const [draft, setDraft] = useState<ProductDraft | null>(productId ? null : draftFrom());
  const [image, setImage] = useState<ChosenImage | null>(null);
  const [invalid, setInvalid] = useState<ProductField | null>(null);

  useLayoutEffect(() => navigation.setOptions({ title: t(productId ? 'products.edit' : 'products.new') }), [navigation, productId, t]);
  // Fill the form once the product has loaded.
  useEffect(() => {
    if (product.data && !draft) {
      setDraft(draftFrom(product.data));
      setImage(product.data.media);
    }
  }, [product.data, draft]);

  const save = useMutation({
    mutationFn: (body: SupplierApi['CreateProductRequest']) =>
      productId ? supplier.patch<SupplierApi['Product']>(`/products/${encodeURIComponent(productId)}`, body) : supplier.post<SupplierApi['Product']>('/products', body),
    onSuccess: (saved) => {
      client.setQueryData(['product', saved.id], saved);
      void client.invalidateQueries({ queryKey: ['products'] });
      void client.invalidateQueries({ queryKey: ['dashboard'] });
      navigation.goBack();
    },
  });

  if (productId && product.isError) return <ErrorState error={product.error} onRetry={() => product.refetch()} />;
  if (!draft) return <LoadingState />;

  const set = (patch: Partial<ProductDraft>) => setDraft({ ...draft, ...patch });
  const error = (field: ProductField) => (invalid === field ? t(FIELD_ERRORS[field]) : null);
  const submit = () => {
    const result = toProductRequest({ ...draft, mediaId: image?.id ?? null });
    setInvalid(result.ok ? null : result.field);
    if (result.ok) save.mutate(result.body);
  };

  const localized = (field: 'name' | 'unit' | 'attributes', label: string) => (
    <View>
      {LOCALES.map((locale) => (
        <Field
          key={locale}
          label={`${label} · ${t(LANGUAGE_KEYS[locale])}`}
          value={draft[field][locale]}
          onChangeText={(value) => set({ [field]: { ...draft[field], [locale]: value } as LocalizedText })}
          error={locale === 'tj' ? error(field) : null}
        />
      ))}
    </View>
  );

  return (
    <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Card>
          <Text style={styles.label}>{t('field.category')}</Text>
          <View style={styles.chips}>
            {(categories.data ?? []).map((category) => (
              <Chip key={category.id} label={text(category.name)} selected={draft.categoryId === category.id} onPress={() => set({ categoryId: category.id })} />
            ))}
          </View>
          {error('categoryId') ? <Text style={styles.error}>{error('categoryId')}</Text> : null}
        </Card>

        <Card>
          <Text style={styles.hint}>{t('products.localizedHint')}</Text>
          {localized('name', t('field.name'))}
          {localized('unit', t('field.unit'))}
          {localized('attributes', t('field.attributes'))}
        </Card>

        <Card>
          <Field label={t('field.price')} value={draft.price} onChangeText={(price) => set({ price })} keyboardType="decimal-pad" error={error('price')} />
          <Field label={t('field.stock')} value={draft.stock} onChangeText={(stock) => set({ stock })} keyboardType="number-pad" error={error('stock')} />
          <View style={styles.switchRow}>
            <Text style={styles.switchLabel}>{t('field.active')}</Text>
            <Switch value={draft.active} onValueChange={(active) => set({ active })} trackColor={{ true: colors.primary }} accessibilityLabel={t('field.active')} />
          </View>
        </Card>

        <Card>
          <Text style={styles.section}>{t('field.tiers')}</Text>
          <Text style={styles.hint}>{t('field.tiersHint')}</Text>
          {draft.tiers.map((tier, index) => (
            <View key={index} style={styles.tier}>
              <View style={styles.tierField}>
                <Field
                  label={`${t('field.minQty')} ${index + 1}`}
                  value={tier.minQty}
                  keyboardType="number-pad"
                  onChangeText={(minQty) => set({ tiers: draft.tiers.map((x, i) => (i === index ? { ...x, minQty } : x)) })}
                />
              </View>
              <View style={styles.tierField}>
                <Field
                  label={`${t('field.tierPrice')} ${index + 1}`}
                  value={tier.pricePerUnit}
                  keyboardType="decimal-pad"
                  onChangeText={(pricePerUnit) => set({ tiers: draft.tiers.map((x, i) => (i === index ? { ...x, pricePerUnit } : x)) })}
                />
              </View>
              <Button label="✕" variant="outline" small onPress={() => set({ tiers: draft.tiers.filter((_, i) => i !== index) })} style={styles.remove} />
            </View>
          ))}
          {error('tiers') ? <Text style={styles.error}>{error('tiers')}</Text> : null}
          <Button label={t('field.addTier')} icon="add" variant="outline" small onPress={() => set({ tiers: [...draft.tiers, { minQty: '', pricePerUnit: '' }] })} />
        </Card>

        <Card>
          <ImagePicker value={image} onChange={setImage} />
          {!image ? (
            <View style={styles.gap}>
              <Field label={t('field.image')} value={draft.image} onChangeText={(value) => set({ image: value })} autoCapitalize="none" keyboardType="url" error={error('image')} />
            </View>
          ) : null}
        </Card>

        <Button label={productId ? t('common.save') : t('common.create')} icon="checkmark" disabled={save.isPending} onPress={submit} />
        <FormError message={save.error?.message} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xxl },
  label: { fontSize: 12, fontWeight: '700', color: colors.ink, marginBottom: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 8 },
  hint: { fontSize: 12, color: colors.muted, marginBottom: spacing.md, lineHeight: 17 },
  section: { fontSize: 16, fontWeight: '800', color: colors.ink, marginBottom: 4 },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  switchLabel: { fontSize: 14, color: colors.ink, flex: 1 },
  tier: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  tierField: { flex: 1 },
  remove: { marginTop: 22, paddingHorizontal: 12 },
  error: { color: colors.danger, fontSize: 12, marginBottom: spacing.sm },
  gap: { marginTop: spacing.md },
});
