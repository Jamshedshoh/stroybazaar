import { LOCALES, type Locale, type LocalizedText } from '@stroybazaar/shared';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { SupplierApi } from '@stroybazaar/api-client';
import React, { useEffect, useLayoutEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { supplier } from '@/api/client';
import { Field, FormError } from '@/components/Field';
import { ImagePicker, type ChosenImage } from '@/components/ImagePicker';
import { SpecFields } from '@/components/SpecFields';
import { SubgroupSearch } from '@/components/SubgroupSearch';
import { Button, Card, Chip, ErrorState, LoadingState } from '@/components/ui';
import { useProduct, useSubgroup, useUnits } from '@/hooks/useProducts';
import { useT, type TextKey } from '@/i18n';
import { draftFrom, missingFor, specsIn, toProductRequest, type FieldError, type ProductDraft, type ProductField } from '@/lib/productForm';
import type { Nav, RootStackParamList } from '@/navigation/types';
import { colors, spacing } from '@/theme';

const LANGUAGE_KEYS: Record<Locale, TextKey> = { en: 'field.nameEn', ru: 'field.nameRu', tj: 'field.nameTj' };

/** Add or edit a product with the website's fields: its subgroup and specs, wholesale tiers and image. */
export default function ProductFormScreen() {
  const { t, text } = useT();
  const navigation = useNavigation<Nav>();
  const { productId } = useRoute<RouteProp<RootStackParamList, 'ProductForm'>>().params ?? {};
  const product = useProduct(productId);
  const units = useUnits();
  const client = useQueryClient();

  const [draft, setDraft] = useState<ProductDraft | null>(productId ? null : draftFrom());
  const [image, setImage] = useState<ChosenImage | null>(null);
  const [invalid, setInvalid] = useState<{ field: ProductField; error: FieldError } | null>(null);
  const subgroup = useSubgroup(draft?.subgroupId || null);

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
  const error = (field: ProductField) => (invalid?.field === field ? t(invalid.error) : null);
  const submit = () => {
    const result = toProductRequest({ ...draft, mediaId: image?.id ?? null }, subgroup.data ?? null, product.data);
    setInvalid(result.ok ? null : { field: result.field, error: result.error });
    if (result.ok) save.mutate(result.body);
  };
  const chosen = subgroup.data && subgroup.data.id === draft.subgroupId ? subgroup.data : undefined;
  const saved = product.data;

  const localized = (field: 'name' | 'attributes', label: string) => (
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
        {saved?.catalogNotice ? (
          <Card style={styles.notice}>
            <Text style={styles.noticeText}>{t('products.notice', { notice: saved.catalogNotice })}</Text>
          </Card>
        ) : null}
        {saved?.incomplete && saved.active ? (
          <Card style={styles.notice}>
            <Text style={styles.noticeText}>{t('products.incompleteListed')}</Text>
          </Card>
        ) : null}

        <Card>
          <Text style={styles.section}>{t('field.subgroup')}</Text>
          <Text style={styles.hint}>{saved && !saved.subgroupId ? t('products.chooseSubgroupOld') : t('subgroupPicker.hint')}</Text>
          <SubgroupSearch
            chosen={chosen}
            loading={Boolean(draft.subgroupId) && subgroup.isPending}
            onChoose={(subgroupId) => set({ subgroupId })}
            error={error('subgroupId')}
          />
          {chosen?.fallback ? (
            <View style={styles.gap}>
              <Field label={t('field.classNote')} value={draft.classNote} onChangeText={(classNote) => set({ classNote })} maxLength={200} error={error('classNote')} />
              <Text style={styles.hint}>{t('field.classNoteHint')}</Text>
            </View>
          ) : null}
          <Text style={[styles.label, styles.gap]}>{t('field.unit')}</Text>
          <View style={styles.chips}>
            {(units.data ?? []).map((unit) => (
              <Chip key={unit.id} label={text(unit.name)} selected={draft.unitId === unit.id} onPress={() => set({ unitId: unit.id })} />
            ))}
          </View>
          {error('unitId') ? <Text style={styles.error}>{error('unitId')}</Text> : null}
          {chosen ? (
            <View style={styles.specs}>
              <Text style={styles.section}>{t('specs.title')}</Text>
              <Text style={styles.hint}>{t('specs.intro')}</Text>
              <SpecFields
                key={chosen.id}
                labels={chosen.labels}
                specs={specsIn(draft, chosen, saved)}
                suggestions={draft.suggestions}
                missing={missingFor(draft, chosen, saved)}
                errorFor={(key) => error(`spec.${key}`)}
                onSpec={(key, value) => set({ specs: { ...draft.specs, [key]: value } })}
                onSuggest={(key, value) => set({ suggestions: { ...draft.suggestions, [key]: value } })}
              />
            </View>
          ) : null}
        </Card>

        <Card>
          <Text style={styles.hint}>{t('products.localizedHint')}</Text>
          {localized('name', t('field.name'))}
          {localized('attributes', t('field.description'))}
        </Card>

        <Card>
          <Field label={t('field.price')} value={draft.price} onChangeText={(price) => set({ price })} keyboardType="decimal-pad" error={error('price')} />
          <Field label={t('field.stock')} value={draft.stock} onChangeText={(stock) => set({ stock })} keyboardType="number-pad" error={error('stock')} />
          <View style={styles.switchRow}>
            <View style={styles.switchLabel}>
              <Text style={styles.switchText}>{t('field.active')}</Text>
              <Text style={styles.switchHint}>{t('field.activeHint')}</Text>
            </View>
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
  switchLabel: { flex: 1, paddingRight: spacing.md },
  switchText: { fontSize: 14, color: colors.ink },
  switchHint: { fontSize: 12, color: colors.muted, marginTop: 2, lineHeight: 16 },
  specs: { marginTop: spacing.lg, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line, paddingTop: spacing.md },
  notice: { backgroundColor: colors.primaryLight },
  noticeText: { fontSize: 13, color: colors.primaryDark, lineHeight: 19 },
  tier: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  tierField: { flex: 1 },
  remove: { marginTop: 22, paddingHorizontal: 12 },
  error: { color: colors.danger, fontSize: 12, marginBottom: spacing.sm },
  gap: { marginTop: spacing.md },
});
