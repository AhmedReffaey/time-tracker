import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { Pressable, View, type TextInputInstance } from 'react-native';
import { errorMessage } from '@/api/client';
import { useAuth } from '@/auth/AuthProvider';
import { AuthShell } from '@/components/auth/AuthShell';
import { Banner, Button, EmptyState, Text, TextField } from '@/components/ui';
import { validateEmail, validateName, validateNewPassword } from '@/lib/validation';
import { useTheme } from '@/theme/ThemeProvider';

type Field = 'fullName' | 'email' | 'password';

export default function RegisterScreen() {
  const { register } = useAuth();
  const { spacing } = useTheme();
  const emailRef = useRef<TextInputInstance>(null);
  const passwordRef = useRef<TextInputInstance>(null);

  const [values, setValues] = useState<Record<Field, string>>({ fullName: '', email: '', password: '' });
  const [errors, setErrors] = useState<Partial<Record<Field, string | null>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [confirmEmail, setConfirmEmail] = useState<string | null>(null);

  const update = (field: Field) => (value: string) => {
    setValues((v) => ({ ...v, [field]: value }));
    if (errors[field]) setErrors((e) => ({ ...e, [field]: null }));
  };

  const submit = async () => {
    const next = {
      fullName: validateName(values.fullName),
      email: validateEmail(values.email),
      password: validateNewPassword(values.password),
    };
    setErrors(next);
    setFormError(null);
    if (next.fullName || next.email || next.password) return;

    setSubmitting(true);
    try {
      const result = await register(values.fullName, values.email, values.password);
      if (result.requiresEmailConfirmation) setConfirmEmail(result.user.email);
      // with a session the root navigator switches to the tabs automatically
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  if (confirmEmail) {
    return (
      <AuthShell title="Check your inbox" subtitle="One more step to activate your account.">
        <EmptyState
          icon="mail-unread-outline"
          title="Confirm your email"
          message={`We sent a confirmation link to ${confirmEmail}. Open it, then sign in.`}
        />
        <Button label="Back to sign in" onPress={() => router.replace('/login')} />
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Create your account"
      subtitle="Track your working time in seconds."
      footer={
        <View style={{ flexDirection: 'row', gap: 4 }}>
          <Text color="textMuted">Already have an account?</Text>
          <Pressable accessibilityRole="link" hitSlop={8} onPress={() => router.back()}>
            <Text variant="bodyMedium" color="primary">
              Sign in
            </Text>
          </Pressable>
        </View>
      }>
      {formError ? <Banner tone="danger" title="Couldn't create the account" message={formError} /> : null}

      <TextField
        label="Full name"
        icon="person-outline"
        value={values.fullName}
        onChangeText={update('fullName')}
        error={errors.fullName}
        placeholder="Sara Ahmed"
        autoComplete="name"
        textContentType="name"
        returnKeyType="next"
        onSubmitEditing={() => emailRef.current?.focus()}
      />
      <TextField
        ref={emailRef}
        label="Email"
        icon="mail-outline"
        value={values.email}
        onChangeText={update('email')}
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
        value={values.password}
        onChangeText={update('password')}
        error={errors.password}
        placeholder="At least 8 characters"
        secure
        autoComplete="new-password"
        textContentType="newPassword"
        returnKeyType="go"
        onSubmitEditing={submit}
      />
      <Text variant="caption" color="textMuted" style={{ marginTop: -spacing.sm }}>
        Use 8+ characters with at least one letter and one number.
      </Text>

      <Button label="Create account" icon="person-add-outline" onPress={submit} loading={submitting} style={{ marginTop: spacing.sm }} />
    </AuthShell>
  );
}
