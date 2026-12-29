import { useQuery } from '@tanstack/react-query';
import React from 'react';
import { Image, Platform, View, type ImageStyle, type StyleProp } from 'react-native';
import { agent } from '@/api/client';

/** A photo from the person's own chat. It needs their login, which a browser's <img> can't send. */
export function ChatPhoto({ fileId, style, label }: { fileId: string; style: StyleProp<ImageStyle>; label?: string }) {
  const source = agent.photo(fileId);
  const web = Platform.OS === 'web';
  const blob = useQuery({
    queryKey: ['assistant-photo', fileId],
    queryFn: async () => {
      const answer = await fetch(source.uri, { headers: source.headers });
      if (!answer.ok) throw new Error('photo');
      return URL.createObjectURL(await answer.blob());
    },
    enabled: web,
    staleTime: Infinity,
  });
  if (web && !blob.data) return <View style={style as never} />;
  return <Image source={web ? { uri: blob.data! } : source} style={style} accessibilityLabel={label} />;
}
