import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { colors, radius, shadow, spacing } from '@/theme';

/** One number on the overview, like the website's Stat card; tappable when it links somewhere. */
export function StatCard({ label, value, hint, onPress, featured }: { featured?: boolean; label: string; value: string; hint?: string; onPress?: () => void }) {
  return (
    <Pressable style={({ pressed }) => [styles.stat, featured && styles.featured, pressed && { backgroundColor: colors.primaryLight }]} onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : undefined}>
      <View style={styles.statHeading}>
        <Text style={styles.label}>{label}</Text>
        {onPress && <Ionicons name="arrow-forward" size={15} color={colors.primaryDark} />}
      </View>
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

const NOTICE = {
  warning: { icon: 'time-outline', color: colors.primaryDark, bg: colors.primaryLight, border: colors.primary },
  danger: { icon: 'alert-circle', color: colors.danger, bg: '#FEE2E2', border: colors.danger },
  success: { icon: 'checkmark-circle', color: colors.success, bg: colors.successLight, border: colors.success },
} as const;

/** A notice across a screen: yellow (warning), red (danger) or green (success). */
export function Notice({ text, tone = 'warning' }: { text: string; tone?: keyof typeof NOTICE }) {
  const look = NOTICE[tone];
  return (
    <View style={[styles.notice, { backgroundColor: look.bg, borderColor: look.border }]} accessibilityRole="alert">
      <Ionicons name={look.icon} size={18} color={look.color} />
      <Text style={styles.noticeText}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  statHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 4 },
  featured: { flexBasis: '100%', backgroundColor: '#FFFAEB', borderColor: '#F3D290', padding: spacing.lg },
  stat: { borderWidth: 1, borderColor: colors.line, flexBasis: '47%', flexGrow: 1, backgroundColor: colors.surface, borderRadius: radius.md, padding: spacing.md, ...shadow.card },
  label: { flexShrink: 1, fontSize: 13, color: colors.muted, fontWeight: '600' },
  value: { fontSize: 22, fontWeight: '800', color: colors.ink, marginTop: 4 },
  hint: { fontSize: 11, color: colors.muted, marginTop: 4 },
  section: { borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface, borderRadius: radius.md, overflow: 'hidden', ...shadow.card },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.md, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.line },
  sectionTitle: { flexShrink: 1, fontSize: 16, fontWeight: '800', color: colors.ink },
  more: { minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 2 },
  moreText: { fontSize: 13, color: colors.primaryDark, fontWeight: '600' },
  notice: { flexDirection: 'row', gap: spacing.sm, padding: spacing.md, borderRadius: radius.md, borderWidth: 1 },
  noticeText: { flex: 1, fontSize: 13, color: colors.ink, lineHeight: 19 },
});
