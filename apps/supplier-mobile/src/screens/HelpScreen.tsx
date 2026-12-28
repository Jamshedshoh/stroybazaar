import type { SupplierApi } from '@stroybazaar/api-client';
import { paragraphs } from '@stroybazaar/shared';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery } from '@tanstack/react-query';
import React, { useState } from 'react';
import { useNavigation } from '@react-navigation/native';
import { Linking, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { supplier } from '@/api/client';
import { Button, Card, EmptyState, ErrorState, LoadingState, SectionHeader } from '@/components/ui';
import { useRefresh } from '@/hooks/useRefresh';
import { useT } from '@/i18n';
import type { Nav } from '@/navigation/types';
import { colors, spacing } from '@/theme';

/**
 * The suppliers' FAQs (tap a question to open its answer), the Telegram links, the suppliers' group among them,
 * and "Write to us".
 */
export default function HelpScreen() {
  const { t, text } = useT();
  const navigation = useNavigation<Nav>();
  const [open, setOpen] = useState<Set<string>>(new Set());
  const help = useQuery({ queryKey: ['help'], queryFn: () => supplier.get<SupplierApi['HelpPage']>('/help') });
  const refresh = useRefresh(help.refetch);

  if (help.isPending) return <LoadingState />;
  if (help.isError) return <ErrorState error={help.error} onRetry={refresh.onRefresh} />;

  const page = help.data;
  const toggle = (id: string) =>
    setOpen((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const links = (
    [
      ['help.news', page.links.news, 'megaphone-outline'],
      ['help.group', page.links.group, 'people-outline'],
      ['help.support', page.links.support, 'chatbubble-ellipses-outline'],
    ] as const
  ).flatMap(([label, url, icon]) => (url ? [{ label, url, icon }] : []));

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content} refreshControl={<RefreshControl {...refresh} />}>
      <Text style={styles.subtitle}>{t('help.subtitle')}</Text>
      {page.sections.length === 0 ? <EmptyState icon="help-buoy-outline" title={t('help.empty')} /> : null}
      {page.sections.map((section) => (
        <View key={section.id}>
          <SectionHeader title={text(section.title)} />
          <Card style={styles.list}>
            {section.entries.map((entry, index) => {
              const expanded = open.has(entry.id);
              return (
                <View key={entry.id} style={[styles.entry, index > 0 && styles.entryBorder]}>
                  <Pressable onPress={() => toggle(entry.id)} style={styles.question} accessibilityRole="button" accessibilityState={{ expanded }}>
                    <Text style={styles.questionText}>{text(entry.question)}</Text>
                    <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={18} color={colors.muted} />
                  </Pressable>
                  {expanded
                    ? paragraphs(text(entry.answer)).map((paragraph, i) => (
                        <Text key={i} style={styles.answer}>
                          {paragraph}
                        </Text>
                      ))
                    : null}
                </View>
              );
            })}
          </Card>
        </View>
      ))}
      {links.length > 0 ? (
        <>
          <SectionHeader title={t('help.community')} />
          <Card style={styles.links}>
            {links.map((link) => (
              <Button
                key={link.label}
                label={t(link.label)}
                icon={link.icon}
                variant={link.label === 'help.support' ? 'outline' : 'primary'}
                onPress={() => void Linking.openURL(link.url)}
              />
            ))}
          </Card>
        </>
      ) : null}
      <SectionHeader title={t('help.writeTitle')} />
      <Card style={styles.links}>
        <Text style={styles.writeIntro}>{t('help.writeIntro')}</Text>
        <Button label={t('requests.new')} icon="create-outline" onPress={() => navigation.navigate('NewHelpRequest')} />
        <Button label={t('requests.title')} icon="chatbubbles-outline" variant="outline" onPress={() => navigation.navigate('HelpRequests')} />
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: 40 },
  subtitle: { fontSize: 13, color: colors.muted, marginBottom: spacing.sm },
  list: { paddingVertical: 0 },
  entry: { paddingVertical: 12 },
  entryBorder: { borderTopWidth: 1, borderTopColor: colors.line },
  question: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: spacing.sm },
  questionText: { flex: 1, fontSize: 15, fontWeight: '600', color: colors.ink, lineHeight: 21 },
  answer: { fontSize: 14, color: colors.ink, lineHeight: 21, marginTop: spacing.sm },
  links: { gap: spacing.sm },
  writeIntro: { fontSize: 13, color: colors.muted, lineHeight: 19 },
});
