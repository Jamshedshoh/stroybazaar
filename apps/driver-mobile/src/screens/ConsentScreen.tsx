import Ionicons from '@expo/vector-icons/Ionicons';
import { useNavigation } from '@react-navigation/native';
import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Button } from '@/components/ui';
import { useT } from '@/i18n';
import { decide } from '@/sharing/share';
import { colors, spacing } from '@/theme';

/** Says what is shared, with whom and until when, before the phone asks its own question. */
export default function ConsentScreen() {
  const { t } = useT();
  const navigation = useNavigation();
  const [busy, setBusy] = useState(false);
  const answer = (agreed: boolean) => {
    setBusy(true);
    void decide(agreed).finally(() => navigation.goBack());
  };
  return (
    <ScrollView contentContainerStyle={styles.content}>
      {([['eye-outline', 'share.what'], ['time-outline', 'share.when'], ['hand-left-outline', 'share.free']] as const).map(([icon, text]) => (
        <View key={text} style={styles.row}>
          <Ionicons name={icon} size={24} color={colors.primaryDark} />
          <Text style={styles.text}>{t(text)}</Text>
        </View>
      ))}
      <Button label={t('share.yes')} icon="location-outline" disabled={busy} onPress={() => answer(true)} />
      <Button label={t('share.no')} variant="outline" disabled={busy} onPress={() => answer(false)} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.xl, gap: spacing.lg },
  row: { flexDirection: 'row', gap: spacing.md },
  text: { flex: 1, fontSize: 16, lineHeight: 23, color: colors.ink },
});
