import { router } from 'expo-router';
import { useState } from 'react';
import { errorMessage } from '@/api/client';
import { authApi } from '@/api/endpoints';
import { AuthShell } from '@/components/auth/AuthShell';
import { Banner, Button, TextField } from '@/components/ui';
import { validateEmail } from '@/lib/validation';
import { useTheme } from '@/theme/ThemeProvider';

export default function ForgotPasswordScreen() {
  const { spacing } = useTheme();
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const submit = async () => {
    const invalid = validateEmail(email);
    setError(invalid);
    setFormError(null);
    if (invalid) return;
    setSubmitting(true);
    try {
      await authApi.forgotPassword(email.trim().toLowerCase());
      setSent(true);
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell
      title="Reset your password"
      subtitle="Enter your account email and we'll send you a link to choose a new password.">
      {sent ? (
        <Banner
          tone="success"
          title="Check your inbox"
          message={`If an account exists for ${email.trim()}, a reset link is on its way. It can take a minute to arrive.`}
          icon="mail-outline"
        />
      ) : null}
      {formError ? <Banner tone="danger" title="Couldn't send the email" message={formError} /> : null}

      <TextField
        label="Email"
        icon="mail-outline"
        value={email}
        onChangeText={(v) => {
          setEmail(v);
          if (error) setError(null);
        }}
        error={error}
        placeholder="you@company.com"
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        textContentType="emailAddress"
        returnKeyType="send"
        onSubmitEditing={submit}
      />
      <Button
        label={sent ? 'Send again' : 'Send reset link'}
        icon="paper-plane-outline"
        onPress={submit}
        loading={submitting}
        style={{ marginTop: spacing.sm }}
      />
      <Button label="Back to sign in" variant="ghost" onPress={() => router.back()} />
    </AuthShell>
  );
}
