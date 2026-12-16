import { Link } from 'expo-router';
import { useRef, useState } from 'react';
import { Pressable, View, type TextInputInstance } from 'react-native';
import { errorMessage } from '@/api/client';
import { useAuth } from '@/auth/AuthProvider';
import { AuthShell } from '@/components/auth/AuthShell';
import { Banner, Button, Text, TextField } from '@/components/ui';
import { validateEmail } from '@/lib/validation';
import { useTheme } from '@/theme/ThemeProvider';

export default function LoginScreen() {
  const { signIn, notice, clearNotice } = useAuth();
  const { spacing } = useTheme();
  const passwordRef = useRef<TextInputInstance>(null);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<{ email?: string | null; password?: string | null }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const submit = async () => {
    const next = { email: validateEmail(email), password: password ? null : 'Password is required' };
    setErrors(next);
    setFormError(null);
    if (next.email || next.password) return;

    setSubmitting(true);
    try {
      clearNotice();
      await signIn(email, password);
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell
      title="Welcome back"
      subtitle="Sign in to clock in, take breaks and see your shifts."
      footer={
        <View style={{ flexDirection: 'row', gap: 4 }}>
          <Text color="textMuted">New here?</Text>
          <Link href="/register" asChild>
            <Pressable accessibilityRole="link" hitSlop={8}>
              <Text variant="bodyMedium" color="primary">
                Create an account
              </Text>
            </Pressable>
          </Link>
        </View>
      }>
      {notice ? <Banner tone="warning" title="Signed out" message={notice} icon="lock-closed-outline" /> : null}
      {formError ? <Banner tone="danger" title="Couldn't sign in" message={formError} /> : null}

      <TextField
        label="Email"
        icon="mail-outline"
        value={email}
        onChangeText={(v) => {
          setEmail(v);
          if (errors.email) setErrors((e) => ({ ...e, email: null }));
        }}
        error={errors.email}
        placeholder="you@company.com"
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        textContentType="emailAddress"
        returnKeyType="next"
        onSubmitEditing={() => passwordRef.current?.focus()}
      />
      <TextField
        ref={passwordRef}
        label="Password"
        icon="lock-closed-outline"
        value={password}
        onChangeText={(v) => {
          setPassword(v);
          if (errors.password) setErrors((e) => ({ ...e, password: null }));
        }}
        error={errors.password}
        placeholder="Your password"
        secure
        autoComplete="current-password"
        textContentType="password"
        returnKeyType="go"
        onSubmitEditing={submit}
      />

      <Link href="/forgot-password" asChild>
        <Pressable accessibilityRole="link" hitSlop={8} style={{ alignSelf: 'flex-end', marginTop: -spacing.xs }}>
          <Text variant="label" color="primary">
            Forgot password?
          </Text>
        </Pressable>
      </Link>

      <Button label="Sign in" icon="log-in-outline" onPress={submit} loading={submitting} style={{ marginTop: spacing.sm }} />
    </AuthShell>
  );
}
