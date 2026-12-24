import { passwordProblem } from '@stroybazaar/shared';
import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ApiError, auth } from '@/api/client';
import { Field, FormError, formStyles } from '@/components/Field';
import { Button, Card, Chip } from '@/components/ui';
import { LanguagePicker } from '@/components/LanguagePicker';
import { useT } from '@/i18n';
import { useSession } from '@/store/session';
import { colors, radius, spacing } from '@/theme';
import { stepAfterError } from '@/lib/signInSteps';
import { normalizePhone } from '@/utils/phone';

/**
 * Phone + password (no SMS), or email + password + an emailed code, like the supplier website.
 * Accounts without a password get one SMS code to set one; "Forgot password?" sends a code by
 * email when the account has one, else by SMS.
 */
export default function SignInScreen() {
  const { t } = useT();
  const [mode, setMode] = useState<'phone' | 'email'>('phone');

  return (
    <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.brand}>
          <View style={styles.logo}>
            <Ionicons name="business" size={26} color={colors.white} />
          </View>
          <Text style={styles.brandName}>{t('app.title')}</Text>
        </View>
        <Card>
          <Text style={formStyles.title}>{t('login.title')}</Text>
          <Text style={formStyles.hint}>{t('login.subtitle')}</Text>
          <View style={styles.modes}>
            <Chip label={t('login.usePhone')} selected={mode === 'phone'} onPress={() => setMode('phone')} />
            <Chip label={t('login.useEmail')} selected={mode === 'email'} onPress={() => setMode('email')} />
          </View>
          <Flow key={mode} mode={mode} />
          {__DEV__ ? <Text style={styles.dev}>{t('login.devHint')}</Text> : null}
        </Card>
        <LanguagePicker />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

type Step =
  | { kind: 'start' }
  | { kind: 'needsSetup' }
  | { kind: 'setupCode' }
  | { kind: 'setupPassword'; setupToken: string }
  | { kind: 'emailCode' }
  | { kind: 'loginCode'; challengeToken: string; to: string }
  | { kind: 'forgot' }
  | { kind: 'resetCode'; channel: 'sms' | 'email'; to: string };

function Flow({ mode }: { mode: 'phone' | 'email' }) {
  const { t } = useT();
  const signIn = useSession((state) => state.signIn);
  const [step, setStep] = useState<Step>({ kind: 'start' });
  const [phone, setPhone] = useState('+992 ');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const identity = mode === 'phone' ? normalizePhone(phone) : email.trim().toLowerCase();
  const who: { phone: string } | { email: string } = mode === 'phone' ? { phone: identity } : { email: identity };
  const problem = newPassword ? passwordProblem(newPassword) : null;
  const go = (next: Step) => {
    setError(null);
    setCode('');
    setNewPassword('');
    setStep(next);
  };
  // Runs one step; refusals show under the form (not staff of a supplier: the website's explanation).
  const run = (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    work()
      .catch((e: unknown) => {
        const next = e instanceof ApiError ? stepAfterError(step.kind, e.code) : null;
        if (next) go(next);
        // An expired setup says so on the step that asks for a new code; "no password yet" explains itself.
        if (next && e instanceof ApiError && e.code === 'PASSWORD_NOT_SET') return;
        setError(e instanceof ApiError && e.code === 'NO_SUPPLIER' ? t('noAccess.body') : e instanceof Error ? e.message : String(e));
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
          {mode === 'phone' ? (
            <Field label={t('login.phone')} value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel" placeholder="+992 92 555 01 01" />
          ) : (
            <>
              <Text style={formStyles.hint}>{t('login.emailHint')}</Text>
              <Field label={t('login.email')} value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" />
            </>
          )}
          <Field label={t('login.password')} value={password} onChangeText={setPassword} secureTextEntry autoComplete="password" />
          <Button
            label={mode === 'phone' ? t('login.verify') : t('login.sendCode')}
            icon={mode === 'phone' ? 'log-in-outline' : 'mail-outline'}
            disabled={busy || !password || (mode === 'phone' ? phone.replace(/\D/g, '').length < 9 : !email.includes('@'))}
            onPress={() =>
              run(async () => {
                if (mode === 'email') {
                  await auth.requestEmailCode(email, password);
                  setPassword('');
                  return go({ kind: 'emailCode' });
                }
                const result = await auth.passwordLogin(normalizePhone(phone), password);
                if ('codeRequired' in result) {
                  setPassword('');
                  return go({ kind: 'loginCode', challengeToken: result.challengeToken, to: result.to });
                }
                signIn(result.token, normalizePhone(phone));
              })
            }
          />
          <Button label={t('login.forgot')} variant="outline" small style={styles.secondary} onPress={() => go({ kind: 'forgot' })} />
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
            onPress={() => run(async () => { await auth.requestSetupCode(normalizePhone(phone)); go({ kind: 'setupCode' }); })}
          />
          {back}
        </>
      );
      break;
    case 'setupCode':
      body = (
        <>
          <Text style={formStyles.hint}>{t('login.codeSent', { phone: normalizePhone(phone) })}</Text>
          {codeField(t('login.code'))}
          <Button
            label={t('login.verify')}
            icon="checkmark"
            disabled={busy || code.length !== 6}
            onPress={() =>
              run(async () => {
                const { setupToken } = await auth.verifySetupCode(normalizePhone(phone), code);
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
                signIn(token, normalizePhone(phone));
              })
            }
          />
          {back}
        </>
      );
      break;
    case 'emailCode':
      body = (
        <>
          <Text style={formStyles.hint}>{t('login.emailCodeSent', { email: identity })}</Text>
          {codeField(t('login.emailCode'))}
          <Button
            label={t('login.verify')}
            icon="log-in-outline"
            disabled={busy || code.length !== 6}
            onPress={() => run(async () => signIn((await auth.verifyEmailCode(identity, code)).token, identity))}
          />
          <Button label={t('login.changeEmail')} variant="outline" small style={styles.secondary} onPress={() => go({ kind: 'start' })} />
        </>
      );
      break;
    case 'loginCode':
      body = (
        <>
          <Text style={formStyles.hint}>{t('login.codeSentTo', { to: step.to })}</Text>
          {codeField(t('login.code'))}
          <Button
            label={t('login.verify')}
            icon="log-in-outline"
            disabled={busy || code.length !== 6}
            onPress={() => run(async () => signIn((await auth.verifyLoginCode(step.challengeToken, code)).token, normalizePhone(phone)))}
          />
          <Button
            label={t('login.resend')}
            variant="outline"
            small
            style={styles.secondary}
            disabled={busy}
            onPress={() => run(async () => go({ ...step, to: (await auth.resendLoginCode(step.challengeToken)).to }))}
          />
          {back}
        </>
      );
      break;
    case 'forgot':
      body = (
        <>
          <Text style={formStyles.hint}>{t('login.resetIntro')}</Text>
          {mode === 'phone' ? (
            <Field label={t('login.phone')} value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel" />
          ) : (
            <Field label={t('login.email')} value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" />
          )}
          <Button
            label={t('login.sendCode')}
            icon="key-outline"
            disabled={busy || !identity}
            onPress={() => run(async () => { const sent = await auth.requestReset(who); go({ kind: 'resetCode', ...sent }); })}
          />
          {back}
        </>
      );
      break;
    case 'resetCode':
      body = (
        <>
          <Text style={formStyles.hint}>{t(step.channel === 'email' ? 'login.resetSentEmail' : 'login.resetSentSms', { to: step.to })}</Text>
          {codeField(t(step.channel === 'email' ? 'login.emailCode' : 'login.code'))}
          {newPasswordField}
          <Button
            label={t('login.resetSave')}
            icon="log-in-outline"
            disabled={busy || code.length !== 6 || !strong}
            onPress={() => run(async () => signIn((await auth.confirmReset(who, code, newPassword)).token, identity))}
          />
          {back}
        </>
      );
      break;
  }

  return (
    <>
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
  modes: { flexDirection: 'row', marginBottom: spacing.md },
  dev: { fontSize: 12, color: colors.muted, marginTop: spacing.md },
});
