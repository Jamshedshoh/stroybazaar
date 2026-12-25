import type { SupplierApi } from '@stroybazaar/api-client';
import { SPEC_TEXT_MAX } from '@stroybazaar/shared';
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Field } from '@/components/Field';
import { Chip } from '@/components/ui';
import { useT } from '@/i18n';
import type { SpecDraft } from '@/lib/productForm';
import { colors, spacing } from '@/theme';

type Label = SupplierApi['SupplierTypeLabel'];

const isChoice = (label: Label) => label.fieldType === 'single' || label.fieldType === 'multi';

/**
 * A product type's labels as form fields, in the website's order: required ones first, then
 * recommended ones, then the optional ones folded away. Required labels still empty are marked.
 */
export function SpecFields({
  labels,
  specs,
  suggestions,
  missing,
  errorFor,
  onSpec,
  onSuggest,
}: {
  labels: Label[];
  specs: Record<string, SpecDraft>;
  suggestions: Record<string, string>;
  /** Required labels still empty. */
  missing: string[];
  /** The message for a label's field, if it is the wrong one. */
  errorFor: (key: string) => string | null;
  onSpec: (key: string, value: SpecDraft) => void;
  onSuggest: (key: string, text: string) => void;
}) {
  const { t, text } = useT();
  const optional = labels.filter((l) => l.requirement === 'optional');
  const [showOptional, setShowOptional] = useState(() => optional.some((l) => specs[l.key] !== undefined && specs[l.key] !== ''));

  const nameOf = (key: string) => {
    const label = labels.find((l) => l.key === key);
    return label ? text(label.name) : key;
  };
  const valueName = (key: string, value: string) => {
    const found = labels.find((l) => l.key === key)?.values.find((v) => v.key === value);
    return found ? text(found.name) : value;
  };

  const field = (label: Label) => {
    const value = specs[label.key];
    const list = value === undefined || value === '' ? [] : Array.isArray(value) ? value : [String(value)];
    const offered = new Set(label.values.map((v) => v.key));
    // A value no longer offered stays visible, so saving doesn't quietly drop it; the API asks for another.
    const retired = isChoice(label) ? list.filter((v) => !offered.has(v)) : [];
    const choices = [
      ...label.values.map((v) => ({ key: v.key, label: v.status === 'pending' ? t('specs.pending', { name: text(v.name) }) : text(v.name) })),
      ...retired.map((v) => ({ key: v, label: t('specs.retired', { value: v }) })),
    ];
    const error = errorFor(label.key);
    const condition = label.requirement === 'conditional' && label.condition;
    const title = `${text(label.name)}${label.unit ? ` (${label.unit})` : ''}`;

    let control: React.ReactNode;
    switch (label.fieldType) {
      case 'single':
        control = (
          <View style={styles.chips}>
            {choices.map((c) => (
              <Chip key={c.key} label={c.label} selected={list[0] === c.key} onPress={() => onSpec(label.key, list[0] === c.key ? '' : c.key)} />
            ))}
          </View>
        );
        break;
      case 'multi':
        control = (
          <View style={styles.chips}>
            {choices.map((c) => (
              <Chip
                key={c.key}
                label={c.label}
                selected={list.includes(c.key)}
                onPress={() => onSpec(label.key, list.includes(c.key) ? list.filter((v) => v !== c.key) : [...list, c.key])}
              />
            ))}
          </View>
        );
        break;
      case 'boolean':
        control = (
          <View style={styles.chips}>
            <Chip label={t('specs.yes')} selected={value === true} onPress={() => onSpec(label.key, value === true ? '' : true)} />
            <Chip label={t('specs.no')} selected={value === false} onPress={() => onSpec(label.key, value === false ? '' : false)} />
          </View>
        );
        break;
      case 'number':
        control = <Field label={title} value={typeof value === 'string' ? value : ''} onChangeText={(v) => onSpec(label.key, v)} keyboardType="decimal-pad" error={error} />;
        break;
      case 'text':
        control = <Field label={title} value={typeof value === 'string' ? value : ''} onChangeText={(v) => onSpec(label.key, v)} maxLength={SPEC_TEXT_MAX} error={error} />;
        break;
    }
    // Number and text fields carry their own title and error.
    const ownTitle = label.fieldType === 'number' || label.fieldType === 'text';

    return (
      <View key={label.key} style={[styles.field, missing.includes(label.key) && styles.missing]}>
        <View style={styles.head}>
          {!ownTitle ? <Text style={styles.title}>{title}</Text> : null}
          {label.requirement === 'required' ? <Text style={styles.required}>{t('specs.required')}</Text> : null}
          {condition ? <Text style={styles.note}>{t('specs.requiredWhen', { label: nameOf(condition.label), value: valueName(condition.label, condition.value) })}</Text> : null}
        </View>
        {label.description ? <Text style={styles.note}>{text(label.description)}</Text> : null}
        {control}
        {isChoice(label) && label.allowSuggestions ? (
          <Field label={t('specs.suggest')} value={suggestions[label.key] ?? ''} onChangeText={(v) => onSuggest(label.key, v)} maxLength={100} />
        ) : null}
        {missing.includes(label.key) ? <Text style={styles.missingText}>{t('specs.missing')}</Text> : null}
        {!ownTitle && error ? <Text style={styles.error}>{error}</Text> : null}
      </View>
    );
  };

  if (labels.length === 0) return <Text style={styles.note}>{t('specs.none')}</Text>;
  const required = labels.filter((l) => l.requirement === 'required' || l.requirement === 'conditional');
  const recommended = labels.filter((l) => l.requirement === 'recommended');
  return (
    <View style={styles.root}>
      {required.map(field)}
      {recommended.length ? <Text style={styles.group}>{t('specs.recommended')}</Text> : null}
      {recommended.map(field)}
      {optional.length ? (
        <Pressable onPress={() => setShowOptional(!showOptional)} style={styles.fold} accessibilityRole="button" accessibilityState={{ expanded: showOptional }}>
          <Ionicons name={showOptional ? 'chevron-down' : 'chevron-forward'} size={16} color={colors.ink} />
          <Text style={styles.foldText}>{t('specs.more', { n: optional.length })}</Text>
        </Pressable>
      ) : null}
      {showOptional ? optional.map(field) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: spacing.sm },
  field: { paddingVertical: spacing.sm, paddingHorizontal: spacing.sm, borderRadius: 8, gap: 6 },
  missing: { backgroundColor: colors.primaryLight },
  head: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: spacing.sm },
  title: { fontSize: 13, fontWeight: '700', color: colors.ink },
  required: { fontSize: 12, color: colors.primaryDark },
  note: { fontSize: 12, color: colors.muted },
  chips: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 8 },
  missingText: { fontSize: 12, fontWeight: '600', color: colors.primaryDark },
  error: { fontSize: 12, color: colors.danger },
  group: { fontSize: 11, fontWeight: '800', letterSpacing: 0.5, color: colors.muted, textTransform: 'uppercase', marginTop: spacing.sm },
  fold: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: spacing.sm },
  foldText: { fontSize: 14, fontWeight: '600', color: colors.ink },
});
