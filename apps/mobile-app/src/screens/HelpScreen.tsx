import React, { useState } from 'react';
import { Linking, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { paragraphs, pickText } from '@stroybazaar/shared';
import { fetchHelp } from '@/api/client';
import { Button, Card, EmptyState, ErrorState, LoadingState, SectionHeader } from '@/components/ui';
import { useScreenTitle } from '@/hooks/useScreenTitle';
import type { RootProps } from '@/navigation/types';
import { useStore } from '@/store/useStore';
import { colors, spacing } from '@/theme';

/**
 * The buyers' FAQs (tap a question to open its answer), the Telegram links admins set, and "Write to us".
 * No sign-in needed to read; writing asks to sign in.
 */
export default function HelpScreen({ navigation }: RootProps<'Help'>) {
  useScreenTitle(navigation, 'help.title');
  const { t } = useTranslation();
  const language = useStore((state) => state.language);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const { data: page, isLoading, isRefetching, error, refetch } = useQuery({ queryKey: ['help'], queryFn: fetchHelp });

  const toggle = (id: string) =>
    setOpen((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const links = page
    ? ([
        ['help.news', page.links.news, 'megaphone-outline'],
        ['help.group', page.links.group, 'people-outline'],
        ['help.support', page.links.support, 'chatbubble-ellipses-outline'],
      ] as const).flatMap(([label, url, icon]) => (url ? [{ label, url, icon }] : []))
    : [];

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => void refetch()} />}
    >
      {error ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : isLoading || !page ? (
        <LoadingState />
      ) : (
        <>
          <Text style={styles.subtitle}>{t('help.subtitle')}</Text>
          {page.sections.length === 0 ? <EmptyState icon="help-buoy-outline" title={t('help.empty')} /> : null}
          {page.sections.map((section) => (
            <View key={section.id}>
              <SectionHeader title={pickText(section.title, language)} />
              <Card style={styles.list}>
                {section.entries.map((entry, index) => {
                  const expanded = open.has(entry.id);
                  return (
                    <View key={entry.id} style={[styles.entry, index > 0 && styles.entryBorder]}>
                      <Pressable
                        onPress={() => toggle(entry.id)}
                        style={styles.question}
                        accessibilityRole="button"
                        accessibilityState={{ expanded }}
                      >
                        <Text style={styles.questionText}>{pickText(entry.question, language)}</Text>
                        <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={18} color={colors.muted} />
                      </Pressable>
                      {expanded
                        ? paragraphs(pickText(entry.answer, language)).map((paragraph, i) => (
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
            <Button
              label={t('requests.title')}
              icon="chatbubbles-outline"
              variant="outline"
              onPress={() => navigation.navigate('HelpRequests')}
            />
          </Card>
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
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
