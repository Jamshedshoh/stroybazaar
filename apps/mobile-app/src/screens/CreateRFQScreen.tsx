import React, { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { createRFQ, searchProducts, type CreateRFQInput } from '@/api/client';
import { RequireSession } from '@/components/SignIn';
import { Button, Card } from '@/components/ui';
import { useScreenTitle } from '@/hooks/useScreenTitle';
import type { RootProps } from '@/navigation/types';
import { useStore } from '@/store/useStore';
import type { City, ProductSuggestion } from '@/types';
import { colors, radius, spacing } from '@/theme';
import { cityLabel, localize } from '@/utils/format';

/** A line of the request: nothing chosen yet, a catalog product, or an item the buyer typed. */
interface DraftItem {
  key: number;
  kind: 'empty' | 'product' | 'custom';
  product?: ProductSuggestion;
  name: string;
  unit: string;
  description: string;
  quantity: string;
}

const emptyItem = (key: number): DraftItem => ({ key, kind: 'empty', name: '', unit: '', description: '', quantity: '' });

const defaultDate = () => {
  const d = new Date();
  d.setDate(d.getDate() + 7);
  return d.toISOString().slice(0, 10);
};

export default function CreateRFQScreen(props: RootProps<'CreateRFQ'>) {
  useScreenTitle(props.navigation, 'createRfq.title');
  const { t } = useTranslation();
  return (
    <RequireSession reason={t('auth.rfqReason')}>
      <CreateRFQ {...props} />
    </RequireSession>
  );
}

function CreateRFQ({ navigation }: RootProps<'CreateRFQ'>) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const city = useStore((state) => state.city);
  const nextKey = useRef(1);
  const [items, setItems] = useState<DraftItem[]>([emptyItem(0)]);
  const [location, setLocation] = useState('');
  const [neededBy, setNeededBy] = useState(defaultDate());
  const [searchingKey, setSearchingKey] = useState<number | null>(null);

  const mutation = useMutation({
    mutationFn: (input: CreateRFQInput) => createRFQ(input),
    onSuccess: async (rfq) => {
      await queryClient.invalidateQueries({ queryKey: ['rfqs'] });
      navigation.replace('RFQDetail', { rfqId: rfq.id });
    },
  });

  const change = (key: number, values: Partial<DraftItem>) => {
    setItems((current) => current.map((item) => (item.key === key ? { ...item, ...values } : item)));
  };

  const choose = (values: Partial<DraftItem>) => {
    if (searchingKey !== null) change(searchingKey, values);
    setSearchingKey(null);
  };

  const submit = () => {
    const incomplete = items.some(
      (item) => item.kind === 'custom' && !(item.name.trim() && item.unit.trim() && Number(item.quantity) > 0),
    );
    if (incomplete) {
      Alert.alert(t('createRfq.customIncomplete'));
      return;
    }
    const rfqItems = items.flatMap((item): CreateRFQInput['items'] => {
      const quantity = Number(item.quantity);
      if (!(quantity > 0)) return [];
      if (item.product) return [{ productId: item.product.id, quantity }];
      if (item.kind === 'custom') return [{ name: item.name, unit: item.unit, description: item.description, quantity }];
      return [];
    });
    if (rfqItems.length === 0) {
      Alert.alert(t('createRfq.atLeastOne'));
      return;
    }
    if (!location.trim()) {
      Alert.alert(t('createRfq.locationRequired'));
      return;
    }
    mutation.mutate({ items: rfqItems, city, deliveryLocation: location.trim(), neededBy });
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.hint}>{t('createRfq.hint')}</Text>
      <Text style={styles.hint}>
        {t('city.label')}: {cityLabel(city)}
      </Text>

      {items.map((item) => (
        <Card key={item.key} style={styles.itemCard}>
          <View style={styles.itemHeader}>
            <Text style={item.kind === 'custom' ? styles.customBadge : styles.itemLabel}>
              {t(item.kind === 'custom' ? 'createRfq.custom' : 'createRfq.selectProduct')}
            </Text>
            {items.length > 1 ? (
              <Ionicons
                name="trash-outline"
                size={18}
                color={colors.danger}
                onPress={() => setItems((current) => current.filter((other) => other.key !== item.key))}
              />
            ) : null}
          </View>
          {item.kind === 'custom' ? (
            <>
              <Text style={[styles.itemLabel, styles.qtyLabel]}>{t('createRfq.customName')}</Text>
              <TextInput value={item.name} onChangeText={(name) => change(item.key, { name })} maxLength={200} style={styles.input} />
              <Text style={[styles.itemLabel, styles.qtyLabel]}>{t('createRfq.customUnit')}</Text>
              <TextInput
                value={item.unit}
                onChangeText={(unit) => change(item.key, { unit })}
                maxLength={30}
                placeholder={t('createRfq.customUnitPlaceholder')}
                placeholderTextColor={colors.muted}
                style={styles.input}
              />
              <Text style={[styles.itemLabel, styles.qtyLabel]}>{t('createRfq.customDescription')}</Text>
              <TextInput
                value={item.description}
                onChangeText={(description) => change(item.key, { description })}
                maxLength={1000}
                multiline
                placeholder={t('createRfq.customDescriptionPlaceholder')}
                placeholderTextColor={colors.muted}
                style={[styles.input, styles.multiline]}
              />
            </>
          ) : (
            <Pressable style={styles.selectButton} onPress={() => setSearchingKey(item.key)}>
              <Ionicons name="search-outline" size={18} color={colors.primaryDark} />
              <Text style={[styles.selectText, !item.product && styles.selectPlaceholder]}>
                {item.product ? localize(item.product.name) : t('createRfq.search')}
              </Text>
            </Pressable>
          )}
          <Text style={[styles.itemLabel, styles.qtyLabel]}>{t('createRfq.quantity')}</Text>
          <TextInput
            value={item.quantity}
            onChangeText={(value) => change(item.key, { quantity: value.replace(/[^0-9.]/g, '') })}
            keyboardType="numeric"
            placeholder="0"
            style={styles.input}
          />
          {item.product ? <Text style={styles.unitHint}>/ {localize(item.product.unit)}</Text> : null}
        </Card>
      ))}

      <Button
        label={t('createRfq.addItem')}
        variant="outline"
        icon="add-outline"
        onPress={() => setItems((current) => [...current, emptyItem(nextKey.current++)])}
      />

      <Text style={[styles.itemLabel, styles.fieldLabel]}>{t('createRfq.deliveryLocation')}</Text>
      <TextInput
        value={location}
        onChangeText={setLocation}
        placeholder={t('checkout.addressPlaceholder')}
        placeholderTextColor={colors.muted}
        style={styles.input}
      />

      <Text style={[styles.itemLabel, styles.fieldLabel]}>{t('createRfq.neededBy')}</Text>
      <TextInput
        value={neededBy}
        onChangeText={setNeededBy}
        placeholder="YYYY-MM-DD"
        placeholderTextColor={colors.muted}
        style={styles.input}
      />

      <Button
        label={t('createRfq.submit')}
        icon="send-outline"
        disabled={mutation.isPending}
        onPress={submit}
        style={styles.submitButton}
      />
      {mutation.error ? <Text style={styles.error}>{mutation.error.message}</Text> : null}

      <Modal visible={searchingKey !== null} animationType="slide" transparent={false} onRequestClose={() => setSearchingKey(null)}>
        <ProductSearch
          city={city}
          onClose={() => setSearchingKey(null)}
          onPick={(product) => choose({ kind: 'product', product })}
          onCustom={(name) => choose({ kind: 'custom', name })}
        />
      </Modal>
    </ScrollView>
  );
}

/**
 * Finds a product as the buyer types. The last row always adds the typed text as it is, so an item
 * nobody lists can be asked for, also while the search is loading or can't be reached.
 */
function ProductSearch({
  city,
  onClose,
  onPick,
  onCustom,
}: {
  city: City;
  onClose: () => void;
  onPick: (product: ProductSuggestion) => void;
  onCustom: (name: string) => void;
}) {
  const { t } = useTranslation();
  const [value, setValue] = useState('');
  const [search, setSearch] = useState('');
  const typed = value.trim();
  useEffect(() => {
    const timer = setTimeout(() => setSearch(typed), 250);
    return () => clearTimeout(timer);
  }, [typed]);
  const { data, isError } = useQuery({
    queryKey: ['product-suggestions', city, search],
    queryFn: () => searchProducts(search, city),
    enabled: search !== '',
    retry: false,
  });
  // Only the answer for what is typed now.
  const products = typed && search === typed ? data : undefined;
  const failed = search === typed && isError;

  return (
    <View style={styles.modal}>
      <View style={styles.modalHeader}>
        <Text style={styles.modalTitle}>{t('createRfq.selectProduct')}</Text>
        <Ionicons name="close-outline" size={26} color={colors.ink} onPress={onClose} />
      </View>
      <TextInput
        value={value}
        onChangeText={setValue}
        autoFocus
        autoCorrect={false}
        maxLength={100}
        placeholder={t('createRfq.search')}
        placeholderTextColor={colors.muted}
        style={[styles.input, styles.searchInput]}
      />
      <ScrollView keyboardShouldPersistTaps="handled">
        {!typed ? <Text style={styles.searchNote}>{t('createRfq.searchHint')}</Text> : null}
        {products?.map((product) => (
          <Pressable key={product.id} style={styles.modalRow} onPress={() => onPick(product)}>
            <Ionicons name="cube-outline" size={20} color={colors.primaryDark} />
            <View style={styles.modalRowInfo}>
              <Text style={styles.modalRowName}>{localize(product.name)}</Text>
              <Text style={styles.modalRowMeta}>
                {product.supplierName} · {localize(product.unit)}
              </Text>
            </View>
          </Pressable>
        ))}
        {typed && !products?.length ? (
          <Text style={styles.searchNote}>
            {t(failed ? 'createRfq.searchFailed' : products ? 'createRfq.nothingFound' : 'common.loading')}
          </Text>
        ) : null}
        {typed ? (
          <Pressable style={styles.modalRow} onPress={() => onCustom(typed)}>
            <Ionicons name="create-outline" size={20} color={colors.primaryDark} />
            <Text style={[styles.modalRowInfo, styles.modalRowName]}>{t('createRfq.addCustom', { name: typed })}</Text>
          </Pressable>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: 40 },
  hint: { fontSize: 13, color: colors.muted, marginBottom: spacing.lg },
  error: { color: colors.danger, fontSize: 13, marginTop: spacing.sm, textAlign: 'center' },
  itemCard: { marginBottom: spacing.md },
  itemHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  itemLabel: { fontSize: 12, fontWeight: '700', color: colors.ink },
  qtyLabel: { marginTop: spacing.md, marginBottom: 6 },
  fieldLabel: { marginTop: spacing.lg, marginBottom: 6 },
  selectButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.sm,
    padding: 12,
    marginTop: 8,
  },
  selectText: { flex: 1, fontSize: 14, color: colors.ink },
  selectPlaceholder: { color: colors.muted },
  input: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.sm,
    paddingHorizontal: 12,
    height: 44,
    color: colors.ink,
  },
  multiline: { height: 80, paddingVertical: 10, textAlignVertical: 'top' },
  customBadge: { fontSize: 12, fontWeight: '700', color: colors.primaryDark },
  searchInput: { marginHorizontal: spacing.lg, marginBottom: spacing.md },
  searchNote: { fontSize: 13, color: colors.muted, marginHorizontal: spacing.lg, marginBottom: spacing.md },
  unitHint: { fontSize: 11, color: colors.muted, marginTop: 4 },
  submitButton: { marginTop: spacing.xl },
  modal: { flex: 1, backgroundColor: colors.background, paddingTop: 48 },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: spacing.lg,
  },
  modalTitle: { fontSize: 18, fontWeight: '800', color: colors.ink },
  modalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.surface,
    padding: spacing.md,
    marginHorizontal: spacing.lg,
    marginBottom: 8,
    borderRadius: radius.sm,
  },
  modalRowInfo: { flex: 1 },
  modalRowName: { fontSize: 14, fontWeight: '600', color: colors.ink },
  modalRowMeta: { fontSize: 12, color: colors.muted },
});
