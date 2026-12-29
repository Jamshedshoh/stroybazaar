import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useRef, useState } from 'react';
import { ActivityIndicator, Image, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { agent, ApiError } from '@/api/client';
import type { SendResult } from '@/hooks/useAssistant';
import { useT } from '@/i18n';
import { filePart, forChat, pickPhotos, type Photo, type PhotoSource } from '@/lib/photo';
import { colors, radius, spacing } from '@/theme';
import { Notice } from './Notice';

const PHOTOS_MAX = 5;
const TEXT_MAX = 2000;

type Chosen = { photo: Photo; id?: string };

export function Composer({ working, disabled, onSend }: { working: boolean; disabled: boolean; onSend: (text: string, fileIds: string[]) => Promise<SendResult> }) {
  const { t } = useT();
  const [text, setText] = useState('');
  const [photos, setPhotos] = useState<Chosen[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [sending, setSending] = useState(false);
  const busy = useRef(false);

  const add = async (source: PhotoSource) => {
    setError(null);
    const room = PHOTOS_MAX - photos.length;
    if (room < 1) return setError(t('assistant.photosMax', { n: PHOTOS_MAX }));
    setPicking(true);
    try {
      const picked = await pickPhotos(source, room);
      if (!picked) return setError(t('photo.permission'));
      for (const photo of picked) {
        const ready = await forChat(photo);
        setPhotos((all) => [...all, { photo: ready }].slice(0, PHOTOS_MAX));
      }
    } catch {
      setError(t('assistant.photoUnreadable'));
    } finally {
      setPicking(false);
    }
  };

  const ready = !disabled && !working && !sending && !picking && (text.trim().length > 0 || photos.length > 0);
  const send = async () => {
    if (!ready || busy.current) return;
    busy.current = true;
    setSending(true);
    setError(null);
    try {
      const uploaded = await Promise.all(photos.map(async (chosen) => ({ ...chosen, id: chosen.id ?? (await agent.upload(await filePart(chosen.photo), chosen.photo.name)).id })));
      // Kept, so that trying again doesn't upload them twice.
      setPhotos(uploaded);
      const result = await onSend(text.trim(), uploaded.map((chosen) => chosen.id));
      if (result === 'photosGone') setPhotos(uploaded.map(({ photo }) => ({ photo })));
      if (result === 'sent') {
        setPhotos([]);
        setText('');
      }
    } catch (failure) {
      setError(t(failure instanceof ApiError && failure.code === 'TOO_MANY_PHOTOS' ? 'assistant.tooManyPhotos' : 'assistant.photoFailed'));
    } finally {
      busy.current = false;
      setSending(false);
    }
  };

  const tool = (icon: string, label: string, source: PhotoSource) => (
    <Pressable
      style={styles.tool}
      disabled={disabled || sending || picking}
      onPress={() => void add(source)}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={4}
    >
      <Ionicons name={icon as never} size={24} color={disabled ? colors.line : colors.muted} />
    </Pressable>
  );

  return (
    <View style={styles.root}>
      {error ? <Notice>{error}</Notice> : null}
      {photos.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.photos} keyboardShouldPersistTaps="handled">
          {photos.map((chosen) => (
            <View key={chosen.photo.uri}>
              <Image source={{ uri: chosen.photo.uri }} style={styles.photo} accessibilityLabel={t('assistant.photo')} />
              <Pressable
                style={styles.remove}
                disabled={sending}
                onPress={() => setPhotos((all) => all.filter((other) => other !== chosen))}
                accessibilityRole="button"
                accessibilityLabel={t('assistant.removePhoto')}
                hitSlop={8}
              >
                <Ionicons name="close" size={14} color={colors.white} />
              </Pressable>
            </View>
          ))}
        </ScrollView>
      ) : null}
      <View style={styles.row}>
        {/* A browser has no camera screen of its own here. */}
        {Platform.OS !== 'web' ? tool('camera-outline', t('photo.camera'), 'camera') : null}
        {tool('images-outline', t('photo.gallery'), 'gallery')}
        <TextInput
          style={styles.input}
          value={text}
          onChangeText={setText}
          editable={!sending}
          multiline
          maxLength={TEXT_MAX}
          placeholder={t('assistant.write')}
          placeholderTextColor={colors.muted}
          accessibilityLabel={t('assistant.write')}
        />
        <Pressable style={[styles.send, !ready && styles.sendOff]} disabled={!ready} onPress={() => void send()} accessibilityRole="button" accessibilityLabel={t('assistant.send')}>
          {sending || picking ? <ActivityIndicator size="small" color={colors.muted} /> : <Ionicons name="send" size={18} color={ready ? colors.white : colors.muted} />}
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: spacing.sm },
  photos: { gap: spacing.sm, paddingTop: 6, paddingRight: 6 },
  photo: { width: 64, height: 64, borderRadius: radius.sm, backgroundColor: colors.line },
  remove: { position: 'absolute', top: -6, right: -6, width: 22, height: 22, borderRadius: 11, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: 6 },
  tool: { width: 36, height: 44, alignItems: 'center', justifyContent: 'center' },
  input: {
    flex: 1,
    minWidth: 0,
    minHeight: 44,
    maxHeight: 130,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingTop: 11,
    paddingBottom: 11,
    fontSize: 16,
    color: colors.ink,
    backgroundColor: colors.surface,
  },
  send: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  sendOff: { backgroundColor: colors.line },
});
