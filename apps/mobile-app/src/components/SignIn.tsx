import {
  countryById,
  HOME_COUNTRY,
  isCountryId,
  passwordProblem,
  phoneAutoComplete,
  phoneCountries,
  phoneFromField,
  phoneRest,
  splitPhone,
  type CountryId,
} from '@stroybazaar/shared';
import { useQuery } from '@tanstack/react-query';
import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import {
  ApiError,
  confirmReset,
  confirmSignUp,
  passwordLogin,
  requestReset,
  requestSetupCode,
  requestSignUp,
  resendLoginCode,
  setPassword as savePassword,
  signInCountries,
  verifyLoginCode,
  verifySetupCode,
  type CodeChannel,
} from '@/api/client';
import { useStore } from '@/store/useStore';
import { colors, radius, spacing } from '@/theme';
import { CountryPicker } from './CountryPicker';
import { Button, Card } from './ui';

type Mode = 'phone' | 'signup';

/**
 * Sign-in is by phone only: phone + password (no SMS), or signing up with one SMS code. Accounts
 * without a password get one SMS code to set one; "Forgot password?" texts a code.
 */
export function SignInForm({ reason }: { reason?: string }) {
  const { t } = useTranslation();
  const [mode, setMode] = useState<Mode>('phone');
  return (
    <Card>
      <Text style={styles.title}>{t(mode === 'signup' ? 'auth.signupTitle' : 'auth.title')}</Text>
      <Text style={styles.hint}>{mode === 'signup' ? t('auth.signupHint') : (reason ?? t('auth.hint'))}</Text>
      <Flow key={mode} mode={mode} />
      {mode === 'signup' ? (
        <Button label={t('auth.haveAccount')} variant="outline" small style={styles.secondary} onPress={() => setMode('phone')} />
      ) : (
        <Button label={`${t('auth.noAccount')} ${t('auth.signUp')}`} variant="outline" small style={styles.secondary} onPress={() => setMode('signup')} />
      )}
    </Card>
  );
}

type Step =
  | { kind: 'start' }
  | { kind: 'needsSetup' }
  | { kind: 'setupCode' }
  | { kind: 'setupPassword'; setupToken: string }
  | { kind: 'signupCode'; withoutCode: boolean }
  | { kind: 'loginChoose'; challengeToken: string; to: string }
  // telegramFailed: Telegram was asked but couldn't be reached, so the code was texted (kept while later codes go by SMS).
  // notice: right after a send, "New code sent" or that the 3 codes per 10 minutes are used up.
  | {
      kind: 'loginCode';
      challengeToken: string;
      to: string;
      channel: CodeChannel;
      telegramFailed?: boolean;
      notice?: 'auth.codeResent' | 'auth.codeLimit';
    }
  | { kind: 'forgot' }
  | { kind: 'resetCode'; to: string };

function Flow({ mode }: { mode: Mode }) {
  const { t } = useTranslation();
  const setSession = useStore((state) => state.setSession);
  const language = useStore((state) => state.language);
  const [step, setStep] = useState<Step>({ kind: 'start' });
  // The countries admins allow (Tajikistan alone until auth-api answers), the one chosen, and what's typed after its code.
  const allowed = useQuery({ queryKey: ['countries'], queryFn: signInCountries, staleTime: 5 * 60_000 }).data ?? [HOME_COUNTRY];
  const countries = phoneCountries(allowed, language);
  const [country, setCountry] = useState<CountryId>(HOME_COUNTRY);
  const [phone, setPhone] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const normalized = phoneFromField(phone, country);
  const problem = newPassword ? passwordProblem(newPassword) : null;
  const strong = Boolean(newPassword) && !problem;
  // The profile shows `phone` as "signed in as".
  const signIn = ({ token }: { token: string }) => setSession({ token, phone: normalized });
  const go = (next: Step) => {
    setError(null);
    setCode('');
    setNewPassword('');
    setStep(next);
  };
  // A number refused for its country or length, named in the app's language (as supplier-mobile's tested
  // countryRefusal); null for other errors, which keep the server's message.
  const refusal = (e: unknown): string | null => {
    if (!(e instanceof ApiError) || (e.code !== 'COUNTRY_NOT_ALLOWED' && e.code !== 'PHONE_INCOMPLETE')) return null;
    const id = String(e.details?.country ?? '');
    if (!isCountryId(id)) return e.code === 'COUNTRY_NOT_ALLOWED' ? t('auth.countryUnknown') : null;
    const refused = countryById(id);
    return e.code === 'COUNTRY_NOT_ALLOWED'
      ? t('auth.countryNotAllowed', { country: refused.names[language] })
      : t('auth.phoneIncomplete', { country: refused.names[language], digits: refused.length, code: refused.code });
  };
  const run = (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    work()
      .catch((e: unknown) => {
        const code = e instanceof ApiError ? e.code : '';
        // No password yet, or the 10 minutes to choose one ran out: (again) offer the one SMS code.
        // (Same rule as supplier-mobile's tested stepAfterError.)
        if (code === 'PASSWORD_NOT_SET' || (code === 'SETUP_INVALID' && step.kind === 'setupPassword')) go({ kind: 'needsSetup' });
        // The sign-in code step expired, or the sign-up code was turned on meanwhile: start over.
        if (code === 'CHALLENGE_INVALID' || code === 'CODE_REQUIRED') go({ kind: 'start' });
        if (code !== 'PASSWORD_NOT_SET') setError(refusal(e) ?? (e instanceof Error ? e.message : String(e)));
      })
      .finally(() => setBusy(false));
  };

  const input = (label: string, value: string, onChange: (value: string) => void, props: React.ComponentProps<typeof TextInput> = {}) => (
    <>
      <Text style={styles.label}>{label}</Text>
      <TextInput value={value} onChangeText={onChange} style={styles.input} accessibilityLabel={label} placeholderTextColor={colors.muted} {...props} />
    </>
  );
  // The country's code on the left (gray, or a picker once admins allow more countries); a number autofilled or
  // pasted in full picks its country, when allowed, and loses its code as it comes in.
  const phoneField = (
    <>
      <Text style={styles.label}>{t('auth.phone')}</Text>
      <View style={[styles.input, styles.phoneBox]}>
        <CountryPicker countries={countries} value={country} onChange={setCountry} label={t('auth.country')} />
        <TextInput
          value={phone}
          onChangeText={(value) => {
            const split = splitPhone(value, allowed);
            if (split) {
              setCountry(split.country);
              setPhone(split.rest);
            } else setPhone(phoneRest(value, country));
          }}
          style={styles.phoneInput}
          accessibilityLabel={t('auth.phone')}
          placeholder={countries.find((c) => c.id === country)?.placeholder}
          placeholderTextColor={colors.muted}
          keyboardType="phone-pad"
          autoComplete={phoneAutoComplete(countries.length)}
          textContentType="telephoneNumber"
        />
      </View>
    </>
  );
  const codeField = (label: string) =>
    input(label, code, (value) => setCode(value.replace(/\D/g, '').slice(0, 6)), {
      keyboardType: 'number-pad',
      autoComplete: 'one-time-code',
      placeholder: '000000',
    });
  const newPasswordField = (
    <>
      {input(t('auth.newPassword'), newPassword, setNewPassword, { secureTextEntry: true, autoComplete: 'new-password' })}
      <Text style={problem ? styles.error : styles.hint}>
        {problem ? t(problem === 'short' ? 'auth.passwordShort' : 'auth.passwordSpecial') : t('auth.passwordHint')}
      </Text>
    </>
  );
  const back = <Button label={t('auth.back')} variant="outline" small style={styles.secondary} onPress={() => go({ kind: 'start' })} />;

  let body: React.ReactNode;
  switch (step.kind) {
    case 'start':
      body =
        mode === 'signup' ? (
          <>
            {phoneField}
            <Button
              label={t('auth.continue')}
              icon="arrow-forward-outline"
              disabled={busy || normalized.length < 8}
              onPress={() =>
                run(async () => {
                  const { codeSent } = await requestSignUp(normalized);
                  go({ kind: 'signupCode', withoutCode: !codeSent });
                })
              }
            />
          </>
        ) : (
          <>
            {phoneField}
            {input(t('auth.password'), password, setPassword, { secureTextEntry: true, autoComplete: 'password' })}
            <Button
              label={t('auth.signIn')}
              icon="log-in-outline"
              disabled={busy || !password || normalized.length < 8}
              onPress={() =>
                run(async () => {
                  const result = await passwordLogin(normalized, password);
                  if ('codeRequired' in result) {
                    setPassword('');
                    const { challengeToken, to, channel } = result;
                    // Telegram connected: nothing was sent yet, so the person chooses where the code goes first.
                    return go(channel === null ? { kind: 'loginChoose', challengeToken, to } : { kind: 'loginCode', challengeToken, to, channel });
                  }
                  signIn(result);
                })
              }
            />
            <Button label={t('auth.forgot')} variant="outline" small style={styles.secondary} onPress={() => go({ kind: 'forgot' })} />
          </>
        );
      break;
    case 'needsSetup':
      body = (
        <>
          <Text style={styles.hint}>{t('auth.needsPassword')}</Text>
          <Button
            label={t('auth.sendSetupCode')}
            icon="chatbox-ellipses-outline"
            disabled={busy}
            onPress={() => run(async () => { await requestSetupCode(normalized); go({ kind: 'setupCode' }); })}
          />
          {back}
        </>
      );
      break;
    case 'setupCode':
      body = (
        <>
          {codeField(t('auth.code', { phone: normalized }))}
          <Button
            label={t('auth.signIn')}
            icon="checkmark"
            disabled={busy || code.length !== 6}
            onPress={() => run(async () => go({ kind: 'setupPassword', setupToken: (await verifySetupCode(normalized, code)).setupToken }))}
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
            label={t('auth.setPassword')}
            icon="log-in-outline"
            disabled={busy || !strong}
            onPress={() => run(async () => signIn(await savePassword(step.setupToken, newPassword)))}
          />
          {back}
        </>
      );
      break;
    case 'loginChoose': {
      // Each choice sends the code, then asks for it.
      const choose = (channel: CodeChannel) =>
        run(async () => {
          const sent = await resendLoginCode(step.challengeToken, channel);
          go({
            kind: 'loginCode',
            challengeToken: step.challengeToken,
            to: sent.to,
            channel: sent.channel,
            telegramFailed: channel === 'telegram' && sent.channel === 'sms',
            // A first pick needs no "new code sent"; only say when the limit stopped it.
            notice: sent.sent ? undefined : 'auth.codeLimit',
          });
        });
      body = (
        <>
          <Text style={styles.hint}>{t('auth.chooseTitle')}</Text>
          <Button label={t('auth.chooseTelegram')} icon="paper-plane-outline" disabled={busy} onPress={() => choose('telegram')} />
          <Button
            label={t('auth.chooseSms', { to: step.to })}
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
          <Text style={styles.hint}>
            {step.channel === 'telegram'
              ? t('auth.codeSentTelegram')
              : step.telegramFailed
                ? t('auth.telegramUnreachable', { to: step.to })
                : t('auth.codeSentTo', { to: step.to })}
          </Text>
          {step.notice ? (
            <Text style={step.notice === 'auth.codeResent' ? styles.noticeSent : styles.noticeLimit}>{t(step.notice)}</Text>
          ) : null}
          {codeField(step.channel === 'telegram' ? t('auth.codeTelegram') : t('auth.code', { phone: step.to }))}
          <Button
            label={t('auth.signIn')}
            icon="log-in-outline"
            disabled={busy || code.length !== 6}
            onPress={() => run(async () => signIn(await verifyLoginCode(step.challengeToken, code)))}
          />
          <Button
            label={t('auth.resend')}
            variant="outline"
            small
            style={styles.secondary}
            disabled={busy}
            // The same way: an SMS step (after "Send by SMS instead") asks for SMS again; else auth-api picks.
            onPress={() =>
              run(async () => {
                const sent = await resendLoginCode(step.challengeToken, step.channel === 'sms' ? 'sms' : undefined);
                const failed = sent.channel === 'sms' && (step.channel === 'telegram' || step.telegramFailed === true);
                go({ ...step, ...sent, telegramFailed: failed, notice: sent.sent ? 'auth.codeResent' : 'auth.codeLimit' });
              })
            }
          />
          {/* The way out when Telegram is out of reach. */}
          {step.channel === 'telegram' ? (
            <Button
              label={t('auth.sendSmsInstead')}
              variant="outline"
              small
              style={styles.secondary}
              disabled={busy}
              // The person's own choice, so no "Telegram couldn't be reached".
              onPress={() =>
                run(async () => {
                  const sent = await resendLoginCode(step.challengeToken, 'sms');
                  go({ ...step, ...sent, telegramFailed: false, notice: sent.sent ? 'auth.codeResent' : 'auth.codeLimit' });
                })
              }
            />
          ) : null}
          {back}
        </>
      );
      break;
    case 'signupCode':
      body = (
        <>
          {/* The admins turned the sign-up code off: phone and password only. */}
          {step.withoutCode ? null : codeField(t('auth.code', { phone: normalized }))}
          {input(t('auth.name'), name, setName, { autoComplete: 'name' })}
          {newPasswordField}
          <Button
            label={t('auth.create')}
            icon="person-add-outline"
            disabled={busy || (!step.withoutCode && code.length !== 6) || !strong}
            onPress={() => run(async () => signIn(await confirmSignUp(normalized, step.withoutCode ? null : code, newPassword, name)))}
          />
          <Button label={t('auth.changePhone')} variant="outline" small style={styles.secondary} onPress={() => go({ kind: 'start' })} />
        </>
      );
      break;
    case 'forgot':
      body = (
        <>
          <Text style={styles.hint}>{t('auth.resetIntro')}</Text>
          {phoneField}
          <Button
            label={t('auth.sendCode')}
            icon="key-outline"
            disabled={busy || normalized.length < 8}
            onPress={() => run(async () => go({ kind: 'resetCode', to: (await requestReset(normalized)).to }))}
          />
          {back}
        </>
      );
      break;
    case 'resetCode':
      body = (
        <>
          <Text style={styles.hint}>{t('auth.resetSentSms', { to: step.to })}</Text>
          {codeField(t('auth.code', { phone: step.to }))}
          {newPasswordField}
          <Button
            label={t('auth.resetSave')}
            icon="log-in-outline"
            disabled={busy || code.length !== 6 || !strong}
            onPress={() => run(async () => signIn(await confirmReset(normalized, code, newPassword)))}
          />
          {back}
        </>
      );
      break;
  }

  return (
    <>
      {body}
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </>
  );
}

/** Shows `children` to a signed-in buyer, and the login form to anyone else. */
export function RequireSession({ children, reason }: { children: React.ReactNode; reason?: string }) {
  const session = useStore((state) => state.session);
  if (session) return <>{children}</>;
  return (
    <View style={styles.gate}>
      <SignInForm reason={reason} />
    </View>
  );
}

const styles = StyleSheet.create({
  gate: { flex: 1, padding: spacing.lg, backgroundColor: colors.background },
  title: { fontSize: 17, fontWeight: '800', color: colors.ink },
  hint: { fontSize: 13, color: colors.muted, marginTop: 4, marginBottom: spacing.md, lineHeight: 19 },
  label: { fontSize: 12, fontWeight: '700', color: colors.ink, marginBottom: 6 },
  input: {
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    height: 46,
    fontSize: 16,
    color: colors.ink,
    marginBottom: spacing.md,
    backgroundColor: colors.surface,
  },
  phoneBox: { flexDirection: 'row', paddingHorizontal: 0, overflow: 'hidden' },
  phoneInput: { flex: 1, paddingHorizontal: 12, fontSize: 16, color: colors.ink },
  secondary: { marginTop: spacing.sm },
  noticeSent: { fontSize: 13, color: colors.success, fontWeight: '600', marginBottom: spacing.md },
  noticeLimit: { fontSize: 13, color: colors.danger, marginBottom: spacing.md, lineHeight: 19 },
  error: { color: colors.danger, fontSize: 13, marginTop: spacing.sm, marginBottom: spacing.sm },
});
