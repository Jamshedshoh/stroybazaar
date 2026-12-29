import type { MediaApi } from '@stroybazaar/api-client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import React, { useState } from 'react';
import { FlatList, Image, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { media } from '@/api/client';
import { useT } from '@/i18n';
import { filePart, fit, pickPhotos, type Photo, type PhotoSource } from '@/lib/photo';
import { colors, radius, spacing } from '@/theme';
import { Field, FormError } from './Field';
import { Button, Chip } from './ui';

export type Media = MediaApi['Media'];
/** What the form needs to show the chosen image. */
export type ChosenImage = Pick<Media, 'id' | 'url' | 'caption' | 'textStatus'>;

type Tab = 'library' | 'uploads' | 'upload';

/**
 * Product image, as on the website: a library image, one of your uploads, or a new upload —
 * here from the phone's camera or gallery.
 */
export function ImagePicker({ value, onChange }: { value: ChosenImage | null; onChange: (image: ChosenImage | null) => void }) {
  const { t, text } = useT();
  const client = useQueryClient();
  const [tab, setTab] = useState<Tab>('library');
  const [search, setSearch] = useState('');
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [caption, setCaption] = useState('');
  const [problem, setProblem] = useState<string | null>(null);

  const library = useQuery({
    queryKey: ['library'],
    queryFn: () => media.get<{ items: Media[] }>('/library?pageSize=100').then((page) => page.items),
  });
  const uploads = useQuery({ queryKey: ['uploads'], queryFn: () => media.get<Media[]>('/uploads') });

  const upload = useMutation({
    mutationFn: async (chosen: Photo) => media.upload(await filePart(chosen), chosen.name, caption),
    onSuccess: (uploaded) => {
      client.setQueryData<Media[]>(['uploads'], (current: Media[] | undefined) => [uploaded, ...(current ?? [])]);
      onChange(uploaded);
      setPhoto(null);
      setCaption('');
      setTab('uploads');
    },
  });

  const pick = async (source: PhotoSource) => {
    setProblem(null);
    const picked = await pickPhotos(source);
    if (!picked) return setProblem(t('photo.permission'));
    if (!picked[0]) return;
    const fitted = await fit(picked[0]);
    if (!fitted) return setProblem(t('photo.tooLarge'));
    setPhoto(fitted);
  };

  const query = search.trim().toLowerCase();
  const filtered = (library.data ?? []).filter(
    (m) => !query || [m.caption, m.description].some((x) => x && Object.values(x).some((v) => v.toLowerCase().includes(query))),
  );

  const grid = (items: Media[] | undefined, loading: boolean) =>
    loading ? (
      <Text style={styles.empty}>…</Text>
    ) : !items?.length ? (
      <Text style={styles.empty}>{t('image.empty')}</Text>
    ) : (
      <FlatList
        data={items}
        keyExtractor={(m) => m.id}
        numColumns={3}
        scrollEnabled={false}
        columnWrapperStyle={styles.gridRow}
        renderItem={({ item }) => {
          const selected = value?.id === item.id;
          const label = item.caption ? text(item.caption) : item.id;
          return (
            <Pressable
              style={[styles.thumb, selected && styles.thumbSelected]}
              onPress={() => onChange(item)}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              accessibilityLabel={label}
            >
              <Image source={{ uri: item.url }} style={styles.thumbImage} />
              {selected ? (
                <View style={styles.check}>
                  <Ionicons name="checkmark" size={12} color={colors.white} />
                </View>
              ) : null}
            </Pressable>
          );
        }}
      />
    );

  return (
    <View>
      <Text style={styles.title}>{t('image.title')}</Text>
      {value ? (
        <View style={styles.current}>
          <Image source={{ uri: value.url }} style={styles.currentImage} accessibilityLabel={value.caption ? text(value.caption) : t('image.title')} />
          <View style={styles.currentBody}>
            {value.caption ? <Text style={styles.caption}>{text(value.caption)}</Text> : null}
            {value.textStatus === 'pending' ? <Text style={styles.status}>{t('image.pending')}</Text> : null}
            {value.textStatus === 'rejected' ? <Text style={[styles.status, styles.rejected]}>{t('image.rejected')}</Text> : null}
            <Button label={t('image.remove')} variant="outline" small icon="close" onPress={() => onChange(null)} />
          </View>
        </View>
      ) : (
        <Text style={styles.empty}>{t('image.none')}</Text>
      )}

      <View style={styles.tabs}>
        {(['library', 'uploads', 'upload'] as const).map((option) => (
          <Chip key={option} label={t(`image.${option}`)} selected={tab === option} onPress={() => setTab(option)} />
        ))}
      </View>

      {tab === 'library' ? (
        <>
          <Field label={t('image.search')} value={search} onChangeText={setSearch} autoCapitalize="none" />
          {library.isError ? <FormError message={library.error.message} /> : grid(filtered, library.isPending)}
        </>
      ) : tab === 'uploads' ? (
        uploads.isError ? <FormError message={uploads.error.message} /> : grid(uploads.data, uploads.isPending)
      ) : (
        <View>
          <Text style={styles.hint}>{t('image.file')}</Text>
          <View style={styles.sources}>
            {Platform.OS !== 'web' ? (
              <Button label={t('photo.camera')} icon="camera-outline" variant="outline" small onPress={() => void pick('camera')} style={styles.source} />
            ) : null}
            <Button label={t('photo.gallery')} icon="images-outline" variant="outline" small onPress={() => void pick('gallery')} style={styles.source} />
          </View>
          {photo ? (
            <>
              <Image source={{ uri: photo.uri }} style={styles.preview} resizeMode="contain" />
              <Field label={t('image.caption')} value={caption} onChangeText={setCaption} maxLength={200} />
              <Button label={t('image.uploadButton')} icon="cloud-upload-outline" disabled={upload.isPending} onPress={() => upload.mutate(photo)} />
            </>
          ) : null}
          <FormError message={problem ?? upload.error?.message} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 16, fontWeight: '800', color: colors.ink, marginBottom: spacing.sm },
  current: { flexDirection: 'row', gap: spacing.md, marginBottom: spacing.md },
  currentImage: { width: 96, height: 96, borderRadius: radius.md, backgroundColor: colors.line },
  currentBody: { flex: 1, gap: 6, alignItems: 'flex-start' },
  caption: { fontSize: 13, color: colors.ink },
  status: { fontSize: 12, color: colors.primaryDark },
  rejected: { color: colors.danger },
  tabs: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 8, marginBottom: spacing.md },
  empty: { fontSize: 13, color: colors.muted, paddingVertical: spacing.md },
  gridRow: { gap: spacing.sm, marginBottom: spacing.sm },
  thumb: { flex: 1 / 3, aspectRatio: 1, borderRadius: radius.sm, overflow: 'hidden', borderWidth: 2, borderColor: 'transparent', backgroundColor: colors.line },
  thumbSelected: { borderColor: colors.primary },
  thumbImage: { width: '100%', height: '100%' },
  check: { position: 'absolute', top: 4, right: 4, backgroundColor: colors.primary, borderRadius: 10, padding: 2 },
  hint: { fontSize: 12, color: colors.muted, marginBottom: spacing.sm },
  sources: { flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.md },
  source: { flex: 1 },
  preview: { width: '100%', height: 200, borderRadius: radius.md, backgroundColor: colors.line, marginBottom: spacing.md },
});
