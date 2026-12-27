import React from 'react';
import { PHONE_FIELD_CODE, phoneRest } from '@stroybazaar/shared';
import { StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';
import { colors, radius, spacing } from '@/theme';

/** A labelled text input with an optional error under it. */
export function Field({ label, error, style, ...input }: TextInputProps & { label: string; error?: string | null }) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        placeholderTextColor={colors.muted}
        {...input}
        style={[styles.input, input.multiline && styles.multiline, error ? styles.inputError : null, style]}
        accessibilityLabel={label}
      />
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

/**
 * A phone field: +992 in gray on the left, the rest of the number typed after it (`value`). A number autofilled
 * or pasted in full loses its +992 as it comes in.
 */
export function PhoneField({ label, value, onChangeText }: { label: string; value: string; onChangeText: (rest: string) => void }) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <View style={[styles.input, styles.phoneBox]}>
        <View style={styles.phoneCode}>
          <Text style={styles.phoneCodeText}>{PHONE_FIELD_CODE}</Text>
        </View>
        <TextInput
          value={value}
          onChangeText={(text) => onChangeText(phoneRest(text))}
          style={styles.phoneInput}
          accessibilityLabel={label}
          placeholder="92 555 01 01"
          placeholderTextColor={colors.muted}
          keyboardType="phone-pad"
          autoComplete="tel-national"
          textContentType="telephoneNumber"
        />
      </View>
    </View>
  );
}

/** An error from the server or a form, shown in red. */
export function FormError({ message }: { message?: string | null }) {
  return message ? (
    <Text style={styles.formError} accessibilityRole="alert">
      {message}
    </Text>
  ) : null;
}

export const formStyles = StyleSheet.create({
  title: { fontSize: 20, fontWeight: '800', color: colors.ink },
  hint: { fontSize: 13, color: colors.muted, marginTop: 4, marginBottom: spacing.md, lineHeight: 19 },
});

const styles = StyleSheet.create({
  field: { marginBottom: spacing.md },
  label: { fontSize: 12, fontWeight: '700', color: colors.ink, marginBottom: 6 },
  input: {
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    height: 46,
    fontSize: 16,
    color: colors.ink,
    backgroundColor: colors.surface,
  },
  multiline: { height: 90, paddingTop: 10, textAlignVertical: 'top' },
  phoneBox: { flexDirection: 'row', paddingHorizontal: 0, overflow: 'hidden' },
  phoneCode: { justifyContent: 'center', paddingHorizontal: 12, backgroundColor: colors.background, borderRightWidth: 1, borderRightColor: colors.line },
  phoneCodeText: { fontSize: 16, color: colors.muted },
  phoneInput: { flex: 1, paddingHorizontal: 12, fontSize: 16, color: colors.ink },
  inputError: { borderColor: colors.danger },
  error: { color: colors.danger, fontSize: 12, marginTop: 4 },
  formError: { color: colors.danger, fontSize: 13, marginVertical: spacing.sm },
});
