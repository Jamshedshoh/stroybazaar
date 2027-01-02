import { HOME_COUNTRY, passwordProblem, phoneCountries, phoneFromField, phoneLooksComplete, type CountryId } from '@stroybazaar/shared';
import { useQuery } from '@tanstack/react-query';
import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ApiError, auth, type CodeChannel } from '@/api/client';
import { Field, FormError, formStyles, PhoneField } from '@/components/Field';
import { Button, Card } from '@/components/ui';
import { LanguagePicker } from '@/components/LanguagePicker';
import { useT } from '@/i18n';
import { useSession } from '@/store/session';
import { colors, radius, spacing } from '@/theme';
import { codeLabel, codeNotice, countryRefusal, resendChannel, stepAfterError, stepAfterPassword, telegramFailed } from '@/lib/signInSteps';

/** Sign-up and sign-in by phone, with the steps of the drivers' website. */
export default function SignInScreen() {
  const { t } = useT();
  return (
    <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.brand}>
          <View style={styles.logo}>
            <Ionicons name="car" size={26} color={colors.white} />
          </View>
          <Text style={styles.brandName}>{t('app.title')}</Text>
        </View>
        <Card>
          <Flow />
          {__DEV__ ? <Text style={styles.dev}>{t('login.devHint')}</Text> : null}
        </Card>
        <LanguagePicker />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

type Step =
  | { kind: 'start' }
  | { kind: 'signUp' }
  | { kind: 'signUpPassword'; withCode: boolean }
  | { kind: 'needsSetup' }
  | { kind: 'setupCode' }
  | { kind: 'setupPassword'; setupToken: string }
  | { kind: 'loginChoose'; challengeToken: string; to: string }
  | {
      kind: 'loginCode';
      challengeToken: string;
      to: string;
      channel: CodeChannel;
      telegramFailed?: boolean;
      notice?: 'login.codeResent' | 'login.codeLimit';
    }
  | { kind: 'forgot' }
  | { kind: 'resetCode'; to: string };

function Flow() {
  const { t, locale } = useT();
  const signIn = useSession((state) => state.signIn);
  const [step, setStep] = useState<Step>({ kind: 'start' });
  // The countries admins allow (Tajikistan alone until auth-api answers), the one chosen, and what's typed after its code.
  const allowed = useQuery({ queryKey: ['countries'], queryFn: auth.countries, staleTime: 5 * 60_000 }).data ?? [HOME_COUNTRY];
  const countries = phoneCountries(allowed, locale);
  const [country, setCountry] = useState<CountryId>(HOME_COUNTRY);
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const phoneTyped = phoneLooksComplete(phone, country);
  const problem = newPassword ? passwordProblem(newPassword) : null;
  const go = (next: Step) => {
    setError(null);
    setCode('');
    setNewPassword('');
    setStep(next);
  };
  // Runs one step; refusals show under the form .
  const run = (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    work()
      .catch((e: unknown) => {
        const next = e instanceof ApiError ? stepAfterError(step.kind, e.code) : null;
        if (next) go(next);
        // An expired setup says so on the step that asks for a new code; "no password yet" explains itself.
        if (next && e instanceof ApiError && e.code === 'PASSWORD_NOT_SET') return;
        // A number refused for its country or length: named in the app's language.
        const refusal = e instanceof ApiError ? countryRefusal(e.code, e.details, locale) : null;
        if (refusal) return setError(t(refusal.key, refusal.vars));
        setError(e instanceof Error ? e.message : String(e));
      })
      .finally(() => setBusy(false));
  };
  const codeField = (label: string) => (
    <Field
      label={label}
      value={code}
      onChangeText={(value) => setCode(value.replace(/\D/g, '').slice(0, 6))}
      keyboardType="number-pad"
      autoComplete="one-time-code"
      placeholder="000000"
    />
  );
  const newPasswordField = (
    <>
      <Field
        label={t('login.newPassword')}
        value={newPassword}
        onChangeText={setNewPassword}
        secureTextEntry
        autoComplete="new-password"
        error={problem ? t(problem === 'short' ? 'password.short' : 'password.special') : null}
      />
      <Text style={formStyles.hint}>{t('login.passwordHint')}</Text>
    </>
  );
  const back = <Button label={t('login.back')} variant="outline" small style={styles.secondary} onPress={() => go({ kind: 'start' })} />;
  const strong = Boolean(newPassword) && !problem;

  let body: React.ReactNode;
  switch (step.kind) {
    case 'start':
      body = (
        <>
          <PhoneField
            label={t('login.phone')}
            value={phone}
            onChangeText={setPhone}
            country={country}
            countries={countries}
            onCountryChange={setCountry}
            countryLabel={t('login.country')}
          />
          <Field label={t('login.password')} value={password} onChangeText={setPassword} secureTextEntry autoComplete="password" />
          <Button
            label={t('login.verify')}
            icon="log-in-outline"
            disabled={busy || !password || !phoneTyped}
            onPress={() =>
              run(async () => {
                const result = await auth.passwordLogin(phoneFromField(phone, country), password);
                if ('codeRequired' in result) {
                  setPassword('');
                  return go(stepAfterPassword(result));
                }
                signIn(result.token, phoneFromField(phone, country));
              })
            }
          />
          <Button label={t('login.forgot')} variant="outline" small style={styles.secondary} onPress={() => go({ kind: 'forgot' })} />
          <Text style={styles.or}>{t('login.noAccount')}</Text>
          <Button label={t('login.signUp')} variant="outline" onPress={() => go({ kind: 'signUp' })} />
        </>
      );
      break;
    case 'signUp':
      body = (
        <>
          <Text style={formStyles.hint}>{t('signup.subtitle')}</Text>
          <PhoneField
            label={t('login.phone')}
            value={phone}
            onChangeText={setPhone}
            country={country}
            countries={countries}
            onCountryChange={setCountry}
            countryLabel={t('login.country')}
          />
          <Button
            label={t('signup.continue')}
            disabled={busy || !phoneTyped}
            onPress={() => run(async () => { const { codeSent } = await auth.requestSignUp(phoneFromField(phone, country)); go({ kind: 'signUpPassword', withCode: codeSent }); })}
          />
          {back}
        </>
      );
      break;
    case 'signUpPassword':
      body = (
        <>
          {step.withCode ? (
            <>
              <Text style={formStyles.hint}>{t('login.codeSent', { phone: phoneFromField(phone, country) })}</Text>
              {codeField(t('login.code'))}
            </>
          ) : null}
          <Field label={t('signup.name')} value={name} onChangeText={setName} autoComplete="name" maxLength={100} />
          {newPasswordField}
          <Button
            label={t('signup.create')}
            disabled={busy || !strong || (step.withCode && code.length !== 6)}
            onPress={() =>
              run(async () => {
                const number = phoneFromField(phone, country);
                const { token } = await auth.signUp({ phone: number, password: newPassword, name: name.trim() || undefined, code: step.withCode ? code : undefined });
                signIn(token, number);
              })
            }
          />
          {back}
        </>
      );
      break;
    case 'needsSetup':
      body = (
        <>
          <Text style={formStyles.hint}>{t('login.needsPassword')}</Text>
          <Button
            label={t('login.sendSetupCode')}
            icon="chatbox-ellipses-outline"
            disabled={busy}
            onPress={() => run(async () => { await auth.requestSetupCode(phoneFromField(phone, country)); go({ kind: 'setupCode' }); })}
          />
          {back}
        </>
      );
      break;
    case 'setupCode':
      body = (
        <>
          <Text style={formStyles.hint}>{t('login.codeSent', { phone: phoneFromField(phone, country) })}</Text>
          {codeField(t('login.code'))}
          <Button
            label={t('login.verify')}
            icon="checkmark"
            disabled={busy || code.length !== 6}
            onPress={() =>
              run(async () => {
                const { setupToken } = await auth.verifySetupCode(phoneFromField(phone, country), code);
                go({ kind: 'setupPassword', setupToken });
              })
            }
          />
          {back}
        </>
      );
      break;
    case 'setupPassword':
      body = (
        <>
          {newPasswordField}
          <Button
            label={t('login.setPassword')}
            icon="log-in-outline"
            disabled={busy || !strong}
            onPress={() =>
              run(async () => {
                const { token } = await auth.setPassword(step.setupToken, newPassword);
                signIn(token, phoneFromField(phone, country));
              })
            }
          />
          {back}
        </>
      );
      break;
    case 'loginChoose': {
      // Telegram connected: nothing was sent yet. Each choice sends the code, then asks for it.
      const choose = (channel: CodeChannel) =>
        run(async () => {
          const sent = await auth.resendLoginCode(step.challengeToken, channel);
          go({
            kind: 'loginCode',
            challengeToken: step.challengeToken,
            to: sent.to,
            channel: sent.channel,
            telegramFailed: telegramFailed({ askedTelegram: channel === 'telegram', sent: sent.channel }),
            notice: codeNotice({ sent: sent.sent, again: false }),
          });
        });
      body = (
        <>
          <Text style={formStyles.hint}>{t('login.chooseTitle')}</Text>
          <Button label={t('login.chooseTelegram')} icon="paper-plane-outline" disabled={busy} onPress={() => choose('telegram')} />
          <Button
            label={t('login.chooseSms', { to: step.to })}
            icon="chatbubble-outline"
            variant="outline"
            style={styles.secondary}
            disabled={busy}
            onPress={() => choose('sms')}
          />
          {back}
        </>
      );
      break;
    }
    case 'loginCode':
      body = (
        <>
          <Text style={formStyles.hint}>
            {step.channel === 'telegram'
              ? t('login.codeSentTelegram')
              : step.telegramFailed
                ? t('login.telegramUnreachable', { to: step.to })
                : t('login.codeSentTo', { to: step.to })}
          </Text>
          {step.notice ? (
            <Text style={step.notice === 'login.codeResent' ? styles.noticeSent : styles.noticeLimit}>{t(step.notice)}</Text>
          ) : null}
          {codeField(t(codeLabel(step.channel)))}
          <Button
            label={t('login.verify')}
            icon="log-in-outline"
            disabled={busy || code.length !== 6}
            onPress={() => run(async () => signIn((await auth.verifyLoginCode(step.challengeToken, code)).token, phoneFromField(phone, country)))}
          />
          <Button
            label={t('login.resend')}
            variant="outline"
            small
            style={styles.secondary}
            disabled={busy}
            onPress={() =>
              run(async () => {
                const sent = await auth.resendLoginCode(step.challengeToken, resendChannel(step.channel));
                go({
                  ...step,
                  ...sent,
                  telegramFailed: telegramFailed({ askedTelegram: step.channel === 'telegram', sent: sent.channel, before: step.telegramFailed }),
                  notice: codeNotice({ sent: sent.sent, again: true }),
                });
              })
            }
          />
          {/* The way out when Telegram is out of reach. */}
          {step.channel === 'telegram' ? (
            <Button
              label={t('login.sendSmsInstead')}
              variant="outline"
              small
              style={styles.secondary}
              disabled={busy}
              // The person's own choice, so no "Telegram couldn't be reached".
              onPress={() =>
                run(async () => {
                  const sent = await auth.resendLoginCode(step.challengeToken, 'sms');
                  go({ ...step, ...sent, telegramFailed: false, notice: codeNotice({ sent: sent.sent, again: true }) });
                })
              }
            />
          ) : null}
          {back}
        </>
      );
      break;
    case 'forgot':
      body = (
        <>
          <Text style={formStyles.hint}>{t('login.resetIntro')}</Text>
          <PhoneField
            label={t('login.phone')}
            value={phone}
            onChangeText={setPhone}
            country={country}
            countries={countries}
            onCountryChange={setCountry}
            countryLabel={t('login.country')}
          />
          <Button
            label={t('login.sendCode')}
            icon="key-outline"
            disabled={busy || !phoneTyped}
            onPress={() => run(async () => { const { to } = await auth.requestReset(phoneFromField(phone, country)); go({ kind: 'resetCode', to }); })}
          />
          {back}
        </>
      );
      break;
    case 'resetCode':
      body = (
        <>
          <Text style={formStyles.hint}>{t('login.resetSentSms', { to: step.to })}</Text>
          {codeField(t('login.code'))}
          {newPasswordField}
          <Button
            label={t('login.resetSave')}
            icon="log-in-outline"
            disabled={busy || code.length !== 6 || !strong}
            onPress={() => run(async () => signIn((await auth.confirmReset(phoneFromField(phone, country), code, newPassword)).token, phoneFromField(phone, country)))}
          />
          {back}
        </>
      );
      break;
  }

  const signingUp = step.kind === 'signUp' || step.kind === 'signUpPassword';
  return (
    <>
      <Text style={formStyles.title}>{t(signingUp ? 'signup.title' : 'login.title')}</Text>
      {signingUp ? null : <Text style={formStyles.hint}>{t('login.subtitle')}</Text>}
      {body}
      <FormError message={error} />
    </>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingTop: 64, gap: spacing.lg },
  brand: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  logo: { width: 48, height: 48, borderRadius: radius.md, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  brandName: { fontSize: 18, fontWeight: '800', color: colors.ink, flexShrink: 1 },
  secondary: { marginTop: spacing.sm },
  or: { fontSize: 14, color: colors.muted, textAlign: 'center', marginTop: spacing.lg, marginBottom: spacing.sm },
  noticeSent: { fontSize: 13, color: colors.success, fontWeight: '600', marginBottom: spacing.md },
  noticeLimit: { fontSize: 13, color: colors.danger, marginBottom: spacing.md, lineHeight: 19 },
  dev: { fontSize: 12, color: colors.muted, marginTop: spacing.md },
});
