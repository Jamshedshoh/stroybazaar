import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { colors, radius, shadow, spacing } from '@/theme';

/** One number on the overview, like the website's Stat card; tappable when it links somewhere. */
export function StatCard({ label, value, hint, onPress }: { label: string; value: string; hint?: string; onPress?: () => void }) {
  return (
    <Pressable style={styles.stat} onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : undefined}>
      <Text style={styles.label}>{label}</Text>
      <Text style={styles.value}>{value}</Text>
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </Pressable>
  );
}

/** A titled card with a "View all" link, holding a short list. */
export function Section({ title, more, onMore, children }: { title: string; more?: string; onMore?: () => void; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <View style={styles.sectionHead}>
        <Text style={styles.sectionTitle}>{title}</Text>
        {more && onMore ? (
          <Pressable onPress={onMore} accessibilityRole="link" style={styles.more}>
            <Text style={styles.moreText}>{more}</Text>
            <Ionicons name="chevron-forward" size={14} color={colors.primaryDark} />
          </Pressable>
        ) : null}
      </View>
      {children}
    </View>
  );
}

/** A yellow (warning) or red notice across the top of a screen. */
export function Notice({ text, tone = 'warning' }: { text: string; tone?: 'warning' | 'danger' }) {
  return (
    <View style={[styles.notice, tone === 'danger' ? styles.noticeDanger : styles.noticeWarning]} accessibilityRole="alert">
      <Ionicons name={tone === 'danger' ? 'alert-circle' : 'time-outline'} size={18} color={tone === 'danger' ? colors.danger : colors.primaryDark} />
      <Text style={styles.noticeText}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  stat: { flexBasis: '47%', flexGrow: 1, backgroundColor: colors.surface, borderRadius: radius.md, padding: spacing.md, ...shadow.card },
  label: { fontSize: 12, color: colors.muted, fontWeight: '600' },
  value: { fontSize: 22, fontWeight: '800', color: colors.ink, marginTop: 4 },
  hint: { fontSize: 11, color: colors.muted, marginTop: 4 },
  section: { backgroundColor: colors.surface, borderRadius: radius.md, overflow: 'hidden', ...shadow.card },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.md, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.line },
  sectionTitle: { fontSize: 15, fontWeight: '800', color: colors.ink },
  more: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  moreText: { fontSize: 13, color: colors.primaryDark, fontWeight: '600' },
  notice: { flexDirection: 'row', gap: spacing.sm, padding: spacing.md, borderRadius: radius.md, borderWidth: 1 },
  noticeWarning: { backgroundColor: colors.primaryLight, borderColor: colors.primary },
  noticeDanger: { backgroundColor: '#FEE2E2', borderColor: colors.danger },
  noticeText: { flex: 1, fontSize: 13, color: colors.ink, lineHeight: 19 },
});
