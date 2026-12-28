import { passwordProblem, PHONE_FIELD_CODE, phoneFromField, phoneRest } from '@stroybazaar/shared';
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
  verifyLoginCode,
  verifySetupCode,
  type CodeChannel,
} from '@/api/client';
import { useStore } from '@/store/useStore';
import { colors, radius, spacing } from '@/theme';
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
  | { kind: 'loginCode'; challengeToken: string; to: string; channel: CodeChannel }
  | { kind: 'forgot' }
  | { kind: 'resetCode'; to: string };

function Flow({ mode }: { mode: Mode }) {
  const { t } = useTranslation();
  const setSession = useStore((state) => state.setSession);
  const [step, setStep] = useState<Step>({ kind: 'start' });
  // What's typed after the gray +992.
  const [phone, setPhone] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const normalized = phoneFromField(phone);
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
        if (code !== 'PASSWORD_NOT_SET') setError(e instanceof Error ? e.message : String(e));
      })
      .finally(() => setBusy(false));
  };

  const input = (label: string, value: string, onChange: (value: string) => void, props: React.ComponentProps<typeof TextInput> = {}) => (
    <>
      <Text style={styles.label}>{label}</Text>
      <TextInput value={value} onChangeText={onChange} style={styles.input} accessibilityLabel={label} placeholderTextColor={colors.muted} {...props} />
    </>
  );
  // +992 in gray on the left; a number autofilled or pasted in full loses its +992 as it comes in.
  const phoneField = (
    <>
      <Text style={styles.label}>{t('auth.phone')}</Text>
      <View style={[styles.input, styles.phoneBox]}>
        <View style={styles.phoneCode}>
          <Text style={styles.phoneCodeText}>{PHONE_FIELD_CODE}</Text>
        </View>
        <TextInput
          value={phone}
          onChangeText={(value) => setPhone(phoneRest(value))}
          style={styles.phoneInput}
          accessibilityLabel={t('auth.phone')}
          placeholder="92 555 01 01"
          placeholderTextColor={colors.muted}
          keyboardType="phone-pad"
          autoComplete="tel-national"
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
                    return go({ kind: 'loginCode', challengeToken: result.challengeToken, to: result.to, channel: result.channel });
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
    case 'loginCode':
      body = (
        <>
          <Text style={styles.hint}>
            {step.channel === 'telegram' ? t('auth.codeSentTelegram') : t('auth.codeSentTo', { to: step.to })}
          </Text>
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
            onPress={() => run(async () => go({ ...step, ...(await resendLoginCode(step.challengeToken, step.channel === 'sms' ? 'sms' : undefined)) }))}
          />
          {/* The way out when Telegram is out of reach. */}
          {step.channel === 'telegram' ? (
            <Button
              label={t('auth.sendSmsInstead')}
              variant="outline"
              small
              style={styles.secondary}
              disabled={busy}
              onPress={() => run(async () => go({ ...step, ...(await resendLoginCode(step.challengeToken, 'sms')) }))}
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
  phoneCode: { justifyContent: 'center', paddingHorizontal: 12, backgroundColor: colors.background, borderRightWidth: 1, borderRightColor: colors.line },
  phoneCodeText: { fontSize: 16, color: colors.muted },
  phoneInput: { flex: 1, paddingHorizontal: 12, fontSize: 16, color: colors.ink },
  secondary: { marginTop: spacing.sm },
  error: { color: colors.danger, fontSize: 13, marginTop: spacing.sm, marginBottom: spacing.sm },
});
