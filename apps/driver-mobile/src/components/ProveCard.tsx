import { useMutation, useQueryClient } from '@tanstack/react-query';
import React, { useState } from 'react';
import { Text } from 'react-native';
import { auth } from '@/api/client';
import { useT } from '@/i18n';
import { Field, FormError, formStyles } from './Field';
import { Button, Card } from './ui';

/** One code by SMS: the number is theirs, so their orders can be shown. */
export function ProveCard({ phone }: { phone: string }) {
  const { t } = useT();
  const client = useQueryClient();
  const [code, setCode] = useState('');
  const send = useMutation({ mutationFn: auth.sendProofCode });
  const check = useMutation({ mutationFn: () => auth.proveNumber(code), onSuccess: () => client.invalidateQueries() });
  // A code that came before still works when asking for another one fails.
  const [sent, setSent] = useState(false);
  return (
    <Card>
      <Text style={formStyles.title}>{t('prove.title')}</Text>
      <Text style={formStyles.hint}>{sent ? t('login.codeSent', { phone }) : t('prove.intro', { phone })}</Text>
      {sent ? (
        <>
          <Field label={t('prove.code')} value={code} onChangeText={(text) => setCode(text.replace(/\D/g, '').slice(0, 6))} keyboardType="number-pad" autoComplete="one-time-code" placeholder="000000" />
          <Button label={t('prove.check')} disabled={code.length !== 6 || check.isPending} onPress={() => check.mutate()} />
        </>
      ) : null}
      <FormError message={(check.error ?? send.error)?.message} />
      <Button label={t(sent ? 'login.resend' : 'prove.send')} variant={sent ? 'outline' : 'primary'} disabled={send.isPending} style={{ marginTop: 8 }} onPress={() => send.mutate(undefined, { onSuccess: () => setSent(true) })} />
    </Card>
  );
}
