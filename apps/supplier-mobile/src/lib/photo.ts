import * as FileSystem from 'expo-file-system';
import * as ImageManipulator from 'expo-image-manipulator';
import * as Picker from 'expo-image-picker';
import { Platform } from 'react-native';
import { fitSteps, MAX_UPLOAD_BYTES } from './imageFit';

export type Photo = { uri: string; width: number; height: number; type: string; name: string };
export type PhotoSource = 'camera' | 'gallery';

/** Bytes of a local file: expo-file-system on a phone, a fetch of the blob URL on web. */
async function sizeOf(uri: string): Promise<number> {
  if (Platform.OS === 'web') return (await (await fetch(uri)).blob()).size;
  const info = await FileSystem.getInfoAsync(uri, { size: true } as never);
  return info.exists ? (info as { size: number }).size : 0;
}

const jpegName = (name: string) => `${name.replace(/\.\w+$/, '')}.jpg`;

/** Shrinks a photo until it fits media-api's 5 MB limit (Review Focus: big camera photos). */
export async function fit(photo: Photo): Promise<Photo | null> {
  const bytes = await sizeOf(photo.uri);
  const steps = fitSteps(photo.width, photo.height, bytes);
  if (steps.length === 0) return photo;
  for (const step of steps) {
    const out = await ImageManipulator.manipulateAsync(photo.uri, [{ resize: { width: step.width } }], {
      compress: step.quality,
      format: ImageManipulator.SaveFormat.JPEG,
    });
    if ((await sizeOf(out.uri)) <= MAX_UPLOAD_BYTES) return { uri: out.uri, width: out.width, height: out.height, type: 'image/jpeg', name: jpegName(photo.name) };
  }
  return null;
}

const CHAT_SIDE = 2000;
/** A photo as the assistant takes it: always JPEG (an iPhone's are HEIC), at most 2000 px. */
export async function forChat(photo: Photo): Promise<Photo> {
  const scale = CHAT_SIDE / Math.max(photo.width, photo.height);
  const out = await ImageManipulator.manipulateAsync(photo.uri, scale < 1 ? [{ resize: { width: Math.round(photo.width * scale) } }] : [], {
    compress: 0.8,
    format: ImageManipulator.SaveFormat.JPEG,
  });
  return { uri: out.uri, width: out.width, height: out.height, type: 'image/jpeg', name: jpegName(photo.name) };
}

/** Photos from the camera or the gallery, up to `max`; empty when cancelled, null without permission. */
export async function pickPhotos(source: PhotoSource, max = 1): Promise<Photo[] | null> {
  const permission = source === 'camera' ? await Picker.requestCameraPermissionsAsync() : await Picker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) return null;
  const options: Picker.ImagePickerOptions = { mediaTypes: Picker.MediaTypeOptions.Images, quality: 1 };
  const result =
    source === 'camera'
      ? await Picker.launchCameraAsync(options)
      : await Picker.launchImageLibraryAsync({ ...options, ...(max > 1 && { allowsMultipleSelection: true, selectionLimit: max }) });
  if (result.canceled) return [];
  return result.assets.slice(0, max).map((asset, i) => ({
    uri: asset.uri,
    width: asset.width,
    height: asset.height,
    type: asset.mimeType ?? 'image/jpeg',
    name: asset.fileName ?? `photo-${Date.now()}-${i}.jpg`,
  }));
}

/** The photo as a form's file part: a Blob in a browser, its address on a phone. */
export const filePart = async (photo: Photo) =>
  Platform.OS === 'web' ? (await fetch(photo.uri)).blob() : { uri: photo.uri, name: photo.name, type: photo.type };
