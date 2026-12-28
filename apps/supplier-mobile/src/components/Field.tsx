import React from 'react';
import { phoneAutoComplete, phoneRest, splitPhone, type CountryId, type PhoneCountry } from '@stroybazaar/shared';
import { StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';
import { colors, radius, spacing } from '@/theme';
import { CountryPicker } from './CountryPicker';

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
 * A phone field: the country's code on the left (gray, or a picker when admins allow more than one country), the
 * rest of the number typed after it (`value`). A number autofilled or pasted in full picks its country, when
 * allowed, and loses its code as it comes in.
 */
export function PhoneField({
  label,
  value,
  onChangeText,
  country,
  countries,
  onCountryChange,
  countryLabel,
}: {
  label: string;
  value: string;
  onChangeText: (rest: string) => void;
  country: CountryId;
  /** The countries whose numbers can sign in (`phoneCountries`). */
  countries: readonly PhoneCountry[];
  onCountryChange: (id: CountryId) => void;
  /** The picker's accessible name ("Country"). */
  countryLabel: string;
}) {
  const chosen = countries.find((c) => c.id === country) ?? countries[0];
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <View style={[styles.input, styles.phoneBox]}>
        <CountryPicker countries={countries} value={country} onChange={onCountryChange} label={countryLabel} />
        <TextInput
          value={value}
          onChangeText={(text) => {
            const split = splitPhone(text, countries.map((c) => c.id));
            if (split) {
              onCountryChange(split.country);
              onChangeText(split.rest);
            } else onChangeText(phoneRest(text, country));
          }}
          style={styles.phoneInput}
          accessibilityLabel={label}
          placeholder={chosen?.placeholder}
          placeholderTextColor={colors.muted}
          keyboardType="phone-pad"
          autoComplete={phoneAutoComplete(countries.length)}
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
  phoneInput: { flex: 1, paddingHorizontal: 12, fontSize: 16, color: colors.ink },
  inputError: { borderColor: colors.danger },
  error: { color: colors.danger, fontSize: 12, marginTop: 4 },
  formError: { color: colors.danger, fontSize: 13, marginVertical: spacing.sm },
});
