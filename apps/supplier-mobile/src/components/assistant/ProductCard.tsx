import type { AgentApi } from '@stroybazaar/api-client';
import { useNavigation } from '@react-navigation/native';
import React, { useRef, useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { agent, ApiError, type CardRow } from '@/api/client';
import { Field } from '@/components/Field';
import { SpecFields } from '@/components/SpecFields';
import { SubgroupSearch } from '@/components/SubgroupSearch';
import { Button, Card, Chip } from '@/components/ui';
import { useSubgroup, useUnits } from '@/hooks/useProducts';
import { useT } from '@/i18n';
import { applyEdit, fieldsFrom, specsOf } from '@/lib/cardEdit';
import type { Nav } from '@/navigation/types';
import { colors, radius, spacing } from '@/theme';
import { ChatPhoto } from './ChatPhoto';
import { Notice } from './Notice';

type Product = AgentApi['ProductCard'];

const NEEDS = ['name', 'subgroup', 'unit', 'classNote', 'price', 'stock'] as const;
const CODES = ['PHOTO_FAILED', 'UNAVAILABLE', 'CARD_INCOMPLETE'] as const;

/** A product the assistant prepared: added only by the supplier's tap, after any changes made here. */
export function ProductCard({ row, card, onCard, onStale }: { row: CardRow; card: Product; onCard: (card: CardRow) => void; onStale: () => void }) {
  const { t, text, money, number } = useT();
  const navigation = useNavigation<Nav>();
  // What the supplier changed here; sent with the tap. After a try the stored card holds it.
  const [edited, setEdited] = useState<Product | null>(null);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);

  const shown = edited ?? card;
  const { draft } = shown;
  const usable = row.status === 'open' || row.status === 'failed';
  const inProgress = saving || row.status === 'saving';
  const code = error ?? (row.status === 'failed' ? (row.error ?? 'other') : null);

  const add = async () => {
    if (busy.current) return;
    busy.current = true;
    setSaving(true);
    setError(null);
    try {
      onCard(await agent.approve(row.id, edited?.draft));
    } catch (failure) {
      const refused = failure instanceof ApiError ? failure : null;
      if (refused?.code === 'CARD_INCOMPLETE') setEdited({ ...shown, needs: (refused.details?.needs as string[]) ?? shown.needs });
      if (refused?.code !== 'CARD_NOT_OPEN') setError(refused?.code === 'CARD_INCOMPLETE' || refused?.code === 'VALIDATION_ERROR' ? refused.code : 'UNAVAILABLE');
      // It may have been saved before the connection was cut.
      if (refused?.code !== 'CARD_INCOMPLETE') onStale();
    } finally {
      busy.current = false;
      setSaving(false);
    }
  };

  if (editing && usable) {
    return (
      <Editor
        product={shown}
        photoId={card.draft.photoId}
        onCancel={() => setEditing(false)}
        onDone={(next) => {
          setEdited(next);
          setError(null);
          setEditing(false);
        }}
      />
    );
  }

  const needNames = shown.needs.map((need) => {
    const known = NEEDS.find((n) => n === need);
    return t(known ? `assistant.need.${known}` : 'assistant.need.spec');
  });
  // `push`: a product already open below this screen keeps its own form.
  const openProduct = (productId: string) => navigation.push('ProductForm', { productId });

  return (
    <Card style={[styles.card, row.status === 'replaced' && styles.old]}>
      <View style={styles.head}>
        {draft.photoId ? <ChatPhoto fileId={draft.photoId} style={styles.photo} /> : null}
        <View style={styles.body}>
          <Text style={styles.name}>{text(draft.name) || <Text style={styles.mark}>{t('assistant.need.name')}</Text>}</Text>
          {shown.path.length ? <Text style={styles.path}>{shown.path.map((node) => text(node)).join(' › ')}</Text> : <Text style={styles.mark}>{t('assistant.card.noSubgroup')}</Text>}
          <Text style={styles.text}>
            {draft.price === null ? <Text style={styles.mark}>{t('assistant.card.noPrice')}</Text> : `${money(draft.price)}${shown.unit ? ` / ${text(shown.unit)}` : ''}`}
            {' · '}
            {draft.stock === null ? <Text style={styles.mark}>{t('assistant.card.noStock')}</Text> : t('assistant.card.stock', { n: number(draft.stock) })}
          </Text>
        </View>
      </View>

      {row.status === 'done' ? (
        <>
          <Notice tone="success">{t('assistant.card.added')}</Notice>
          <Button label={t('assistant.card.openProduct')} variant="outline" small onPress={() => openProduct(row.resultId!)} />
        </>
      ) : row.status === 'replaced' ? (
        <Text style={styles.path}>{t('assistant.card.replaced')}</Text>
      ) : row.status === 'unknown' ? (
        <>
          <Notice tone="warning">{t('assistant.card.unknown')}</Notice>
          <Button label={t('assistant.card.openProducts')} variant="outline" small onPress={() => navigation.navigate('Tabs', { screen: 'Products' })} />
        </>
      ) : (
        <>
          {draft.price !== null && draft.priceSource === 'photo' ? <Notice tone="warning">{t('assistant.card.fromPhoto')}</Notice> : null}
          {shown.similar.length ? (
            <View>
              <Text style={styles.path}>{t('assistant.card.similar')}</Text>
              {shown.similar.map((product) => (
                <Pressable key={product.id} onPress={() => openProduct(product.id)} accessibilityRole="link" hitSlop={4}>
                  <Text style={styles.link}>{text(product.name)}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
          {shown.needs.length ? <Text style={styles.needs}>{t('assistant.card.needs', { what: [...new Set(needNames)].join(', ') })}</Text> : null}
          {code && !inProgress ? <Notice>{t(`assistant.error.${CODES.find((c) => c === code) ?? 'other'}`)}</Notice> : null}
          <View style={styles.buttons}>
            <Button label={inProgress ? t('assistant.card.saving') : t('assistant.card.add')} small disabled={inProgress || shown.needs.length > 0} onPress={() => void add()} />
            <Button label={t('assistant.card.change')} variant="outline" small disabled={inProgress} onPress={() => setEditing(true)} />
          </View>
        </>
      )}
    </Card>
  );
}

function Editor({ product, photoId, onCancel, onDone }: { product: Product; photoId: string | null; onCancel: () => void; onDone: (next: Product) => void }) {
  const { t, text, locale } = useT();
  const [fields, setFields] = useState(() => fieldsFrom(product.draft, locale));
  const [wrong, setWrong] = useState<string[]>([]);
  const units = useUnits();
  const subgroup = useSubgroup(fields.subgroupId || null);
  const chosen = subgroup.data && subgroup.data.id === fields.subgroupId ? subgroup.data : undefined;
  const ready = !!units.data && (!fields.subgroupId || !!chosen);
  const set = (patch: Partial<typeof fields>) => setFields((now) => ({ ...now, ...patch }));

  // As the fields stand now: what is marked follows the typing.
  const now = ready ? applyEdit(product, fields, chosen ?? null, units.data, locale) : null;
  const missing = now?.ok ? now.product.needs : [];
  const done = () => {
    if (!now) return;
    if (now.ok) onDone(now.product);
    else setWrong(now.wrong);
  };
  const stillWrong = now && !now.ok ? wrong.filter((field) => now.wrong.includes(field)) : [];
  const errorOf = (field: string, message: string) => (stillWrong.includes(field) ? message : null);
  const mark = (need: string) => (missing.includes(need) ? styles.missing : undefined);

  return (
    <Card>
      <Field label={t('field.name')} value={fields.name} onChangeText={(name) => set({ name })} maxLength={200} style={mark('name')} />
      <Text style={styles.label}>{t('field.subgroup')}</Text>
      <SubgroupSearch chosen={chosen} loading={Boolean(fields.subgroupId) && subgroup.isPending} onChoose={(subgroupId) => set({ subgroupId })} error={null} />
      {chosen?.fallback ? (
        <Field label={t('field.classNote')} value={fields.classNote} onChangeText={(classNote) => set({ classNote })} maxLength={200} style={mark('classNote')} />
      ) : null}
      <View style={styles.pair}>
        <View style={styles.half}>
          <Field label={t('field.price')} value={fields.price} onChangeText={(price) => set({ price })} keyboardType="decimal-pad" error={errorOf('price', t('form.positiveNumber'))} style={mark('price')} />
        </View>
        <View style={styles.half}>
          <Field label={t('field.stock')} value={fields.stock} onChangeText={(stock) => set({ stock })} keyboardType="number-pad" error={errorOf('stock', t('form.wholeNumber'))} style={mark('stock')} />
        </View>
      </View>
      <View style={[styles.units, mark('unit')]}>
        <Text style={styles.label}>{t('field.unit')}</Text>
        <View style={styles.chips}>
          {(units.data ?? []).map((unit) => (
            <Chip key={unit.id} label={text(unit.name)} selected={fields.unitId === unit.id} onPress={() => set({ unitId: unit.id })} />
          ))}
        </View>
      </View>
      {chosen ? (
        <SpecFields
          key={chosen.id}
          // The assistant's card has no place for a new value awaiting review: the full form has.
          labels={chosen.labels.map((label) => ({ ...label, allowSuggestions: false }))}
          specs={specsOf(fields, chosen)}
          suggestions={{}}
          missing={missing.filter((need) => need.startsWith('spec:')).map((need) => need.slice('spec:'.length))}
          errorFor={(key) => errorOf(`spec:${key}`, t('specs.notNumber'))}
          onSpec={(key, value) => setFields((before) => ({ ...before, specs: { ...before.specs, [key]: value } }))}
          onSuggest={() => undefined}
        />
      ) : null}
      {photoId ? (
        <View style={styles.photoRow}>
          <ChatPhoto fileId={photoId} style={styles.thumb} />
          <Text style={styles.photoText}>{t('assistant.card.usePhoto')}</Text>
          <Switch value={!!fields.photoId} onValueChange={(use) => set({ photoId: use ? photoId : null })} trackColor={{ true: colors.primary }} accessibilityLabel={t('assistant.card.usePhoto')} />
        </View>
      ) : null}
      {units.isError || subgroup.isError ? <Notice>{t('common.error')}</Notice> : null}
      <View style={[styles.buttons, styles.gap]}>
        <Button label={t('assistant.card.apply')} small disabled={!ready} onPress={done} />
        <Button label={t('assistant.card.cancel')} variant="outline" small onPress={onCancel} />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.sm },
  old: { opacity: 0.6 },
  head: { flexDirection: 'row', gap: spacing.md },
  photo: { width: 64, height: 64, borderRadius: radius.sm, backgroundColor: colors.line },
  body: { flex: 1, gap: 2 },
  name: { fontSize: 15, fontWeight: '800', color: colors.ink },
  path: { fontSize: 12, color: colors.muted, lineHeight: 17 },
  text: { fontSize: 14, color: colors.ink },
  mark: { fontSize: 14, fontWeight: '700', color: colors.primaryDark, backgroundColor: colors.primaryLight },
  needs: { fontSize: 13, color: colors.primaryDark },
  link: { fontSize: 14, fontWeight: '600', color: colors.primaryDark, paddingVertical: 4 },
  buttons: { flexDirection: 'row', gap: spacing.sm },
  gap: { marginTop: spacing.md },
  label: { fontSize: 12, fontWeight: '700', color: colors.ink, marginBottom: 6 },
  missing: { backgroundColor: colors.primaryLight },
  pair: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md },
  half: { flex: 1, minWidth: 0 },
  units: { borderRadius: radius.sm, marginBottom: spacing.md },
  chips: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 8 },
  photoRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.md },
  photoText: { flex: 1, fontSize: 13, color: colors.ink },
  thumb: { width: 40, height: 40, borderRadius: 6, backgroundColor: colors.line },
});
