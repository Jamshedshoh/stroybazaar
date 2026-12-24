import { passwordProblem } from '@stroybazaar/shared';
import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import {
  ApiError,
  confirmReset,
  confirmSignUp,
  passwordLogin,
  requestEmailCode,
  requestReset,
  requestSetupCode,
  requestSignUp,
  resendLoginCode,
  setPassword as savePassword,
  verifyEmailCode,
  verifyLoginCode,
  verifySetupCode,
} from '@/api/client';
import { useStore } from '@/store/useStore';
import { colors, radius, spacing } from '@/theme';
import { Button, Card, Chip } from './ui';

type Mode = 'phone' | 'email' | 'signup';

/**
 * Phone + password (no SMS), email + password + an emailed code, or signing up with one SMS code.
 * Accounts without a password get one SMS code to set one; "Forgot password?" sends a code by
 * email when the account has one, else by SMS.
 */
export function SignInForm({ reason }: { reason?: string }) {
  const { t } = useTranslation();
  const [mode, setMode] = useState<Mode>('phone');
  return (
    <Card>
      <Text style={styles.title}>{t(mode === 'signup' ? 'auth.signupTitle' : 'auth.title')}</Text>
      <Text style={styles.hint}>{mode === 'signup' ? t('auth.signupHint') : (reason ?? t('auth.hint'))}</Text>
      {mode !== 'signup' ? (
        <View style={styles.modes}>
          <Chip label={t('auth.usePhone')} selected={mode === 'phone'} onPress={() => setMode('phone')} />
          <Chip label={t('auth.useEmail')} selected={mode === 'email'} onPress={() => setMode('email')} />
        </View>
      ) : null}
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
  | { kind: 'emailCode' }
  | { kind: 'signupCode'; withoutCode: boolean }
  | { kind: 'loginCode'; challengeToken: string; to: string }
  | { kind: 'forgot' }
  | { kind: 'resetCode'; channel: 'sms' | 'email'; to: string };

function Flow({ mode }: { mode: Mode }) {
  const { t } = useTranslation();
  const setSession = useStore((state) => state.setSession);
  const [step, setStep] = useState<Step>({ kind: 'start' });
  const [phone, setPhone] = useState('+992');
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const normalized = phone.replace(/[^\d+]/g, '');
  const identity = mode === 'email' ? email.trim().toLowerCase() : normalized;
  const who: { phone: string } | { email: string } = mode === 'email' ? { email: identity } : { phone: identity };
  const problem = newPassword ? passwordProblem(newPassword) : null;
  const strong = Boolean(newPassword) && !problem;
  // The profile shows `phone` as "signed in as": the phone or email this login used.
  const signIn = ({ token }: { token: string }) => setSession({ token, phone: identity });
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
  const phoneField = input(t('auth.phone'), phone, setPhone, { keyboardType: 'phone-pad', autoComplete: 'tel', placeholder: '+992 90 000 0000' });
  const emailField = input(t('auth.email'), email, setEmail, { keyboardType: 'email-address', autoCapitalize: 'none', autoComplete: 'email' });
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
            {mode === 'email' ? <Text style={styles.hint}>{t('auth.emailHint')}</Text> : null}
            {mode === 'email' ? emailField : phoneField}
            {input(t('auth.password'), password, setPassword, { secureTextEntry: true, autoComplete: 'password' })}
            <Button
              label={mode === 'email' ? t('auth.sendCode') : t('auth.signIn')}
              icon={mode === 'email' ? 'mail-outline' : 'log-in-outline'}
              disabled={busy || !password || (mode === 'email' ? !email.includes('@') : normalized.length < 8)}
              onPress={() =>
                run(async () => {
                  if (mode === 'email') {
                    await requestEmailCode(email, password);
                    setPassword('');
                    return go({ kind: 'emailCode' });
                  }
                  const result = await passwordLogin(normalized, password);
                  if ('codeRequired' in result) {
                    setPassword('');
                    return go({ kind: 'loginCode', challengeToken: result.challengeToken, to: result.to });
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
    case 'emailCode':
      body = (
        <>
          {codeField(t('auth.emailCode', { email: identity }))}
          <Button
            label={t('auth.signIn')}
            icon="log-in-outline"
            disabled={busy || code.length !== 6}
            onPress={() => run(async () => signIn(await verifyEmailCode(identity, code)))}
          />
          <Button label={t('auth.changeEmail')} variant="outline" small style={styles.secondary} onPress={() => go({ kind: 'start' })} />
        </>
      );
      break;
    case 'loginCode':
      body = (
        <>
          <Text style={styles.hint}>{t('auth.codeSentTo', { to: step.to })}</Text>
          {codeField(t('auth.code', { phone: step.to }))}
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
            onPress={() => run(async () => go({ ...step, to: (await resendLoginCode(step.challengeToken)).to }))}
          />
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
          {mode === 'email' ? emailField : phoneField}
          <Button
            label={t('auth.sendCode')}
            icon="key-outline"
            disabled={busy || (mode === 'email' ? !email.includes('@') : normalized.length < 8)}
            onPress={() => run(async () => go({ kind: 'resetCode', ...(await requestReset(who)) }))}
          />
          {back}
        </>
      );
      break;
    case 'resetCode':
      body = (
        <>
          <Text style={styles.hint}>{t(step.channel === 'email' ? 'auth.resetSentEmail' : 'auth.resetSentSms', { to: step.to })}</Text>
          {codeField(step.channel === 'email' ? t('emailSignIn.code') : t('auth.code', { phone: step.to }))}
          {newPasswordField}
          <Button
            label={t('auth.resetSave')}
            icon="log-in-outline"
            disabled={busy || code.length !== 6 || !strong}
            onPress={() => run(async () => signIn(await confirmReset(who, code, newPassword)))}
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
  secondary: { marginTop: spacing.sm },
  modes: { flexDirection: 'row', marginBottom: spacing.md },
  error: { color: colors.danger, fontSize: 13, marginTop: spacing.sm, marginBottom: spacing.sm },
});
