import Ionicons from '@expo/vector-icons/Ionicons';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import Constants from 'expo-constants';
import * as ImagePicker from 'expo-image-picker';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Platform, Pressable, Switch, View } from 'react-native';
import { API_URL, errorMessage } from '@/api/client';
import { authApi, queryKeys } from '@/api/endpoints';
import type { ShiftDto } from '@/api/types';
import { useAuth } from '@/auth/AuthProvider';
import {
  Avatar,
  Badge,
  Button,
  Card,
  ProgressBar,
  Screen,
  ScreenHeader,
  SectionTitle,
  SegmentedControl,
  Skeleton,
  Text,
  TextField,
  useToast,
} from '@/components/ui';
import { useClockStatus } from '@/hooks/useClock';
import { usePullToRefresh } from '@/hooks/usePullToRefresh';
import { describeRule } from '@/lib/break-rules';
import { formatDuration } from '@/lib/format';
import { notificationsEnabled, setNotificationsEnabled, syncShiftReminders } from '@/lib/notifications';
import { validateName } from '@/lib/validation';
import { useTheme, type ThemePreference } from '@/theme/ThemeProvider';

const MAX_AVATAR_BYTES = 2 * 1024 * 1024;
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

/** A render crash shows a recoverable error state instead of a blank screen. */
export { RouteErrorBoundary as ErrorBoundary } from '@/components/RouteErrorBoundary';

export default function ProfileScreen() {
  const { user, setUser, signOut } = useAuth();
  const { colors, spacing, preference, setPreference } = useTheme();
  const toast = useToast();
  const queryClient = useQueryClient();
  const status = useClockStatus();
  const pull = usePullToRefresh(status.refetch);

  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(user?.fullName ?? '');
  const [nameError, setNameError] = useState<string | null>(null);
  const [notifications, setNotifications] = useState(true);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    void notificationsEnabled().then(setNotifications);
  }, []);

  const updateName = useMutation({
    mutationFn: (fullName: string) => authApi.updateMe(fullName),
    onSuccess: (profile) => {
      setUser(profile);
      setEditing(false);
      toast.show('success', 'Profile updated');
      void queryClient.invalidateQueries({ queryKey: queryKeys.me });
    },
    onError: (err) => toast.show('error', "Couldn't update your name", errorMessage(err)),
  });

  const uploadAvatar = useMutation({
    mutationFn: authApi.uploadAvatar,
    onSuccess: (profile) => {
      setUser(profile);
      toast.show('success', 'Profile photo updated');
    },
    onError: (err) => toast.show('error', "Couldn't upload the photo", errorMessage(err)),
  });

  const pickAvatar = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      toast.show('error', 'Photo access needed', 'Allow access to your photos in Settings to set a profile picture.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.7,
    });
    const asset = result.canceled ? null : result.assets[0];
    if (!asset) return;

    const type = asset.mimeType && ALLOWED_TYPES.includes(asset.mimeType) ? asset.mimeType : 'image/jpeg';
    if (asset.fileSize && asset.fileSize > MAX_AVATAR_BYTES) {
      toast.show('error', 'Photo too large', 'Please choose an image under 2 MB.');
      return;
    }
    const extension = type === 'image/png' ? 'png' : type === 'image/webp' ? 'webp' : 'jpg';
    uploadAvatar.mutate({ uri: asset.uri, name: `avatar.${extension}`, type });
  };

  const saveName = () => {
    const invalid = validateName(name);
    setNameError(invalid);
    if (!invalid) updateName.mutate(name.trim());
  };

  const toggleNotifications = async (next: boolean) => {
    setNotifications(next);
    const applied = await setNotificationsEnabled(next);
    setNotifications(applied);
    if (applied) {
      // The tab layout only re-syncs when the shift data changes, so schedule the reminders now
      void syncShiftReminders(queryClient.getQueryData<ShiftDto[]>(queryKeys.shifts) ?? []);
      // and let the clock screen re-evaluate the "break due" reminder
      void queryClient.invalidateQueries({ queryKey: queryKeys.clock });
    }
    if (next && !applied) {
      toast.show('error', 'Notifications are blocked', 'Enable notifications for Time Tracker in your device settings.');
    } else {
      toast.show('info', applied ? 'Reminders on' : 'Reminders off', applied ? "We'll remind you before shifts and when a break is due." : undefined);
    }
  };

  const confirmSignOut = () => {
    const run = async () => {
      setSigningOut(true);
      await signOut();
    };
    if (Platform.OS === 'web') {
      void run();
      return;
    }
    Alert.alert('Sign out?', 'You will need to sign in again to clock in.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign out', style: 'destructive', onPress: () => void run() },
    ]);
  };

  const week = status.data?.week;
  const weekProgress = week && week.targetMinutes > 0 ? week.workedMinutes / week.targetMinutes : 0;

  return (
    <Screen refreshing={pull.refreshing} onRefresh={pull.onRefresh}>
      <ScreenHeader title="Profile" subtitle="Account & preferences" />

      {/* identity */}
      <Card>
        <View style={{ alignItems: 'center', gap: spacing.md }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Change profile photo"
            onPress={pickAvatar}
            disabled={uploadAvatar.isPending}>
            <Avatar name={user?.fullName} url={user?.avatarUrl} size={92} />
            <View
              style={{
                position: 'absolute',
                right: -2,
                bottom: -2,
                width: 32,
                height: 32,
                borderRadius: 16,
                backgroundColor: colors.primary,
                borderWidth: 3,
                borderColor: colors.surface,
                alignItems: 'center',
                justifyContent: 'center',
              }}>
              {uploadAvatar.isPending ? (
                <ActivityIndicator size="small" color={colors.onPrimary} />
              ) : (
                <Ionicons name="camera" size={15} color={colors.onPrimary} />
              )}
            </View>
          </Pressable>

          {editing ? (
            <View style={{ alignSelf: 'stretch', gap: spacing.md }}>
              <TextField
                label="Full name"
                icon="person-outline"
                value={name}
                onChangeText={(v) => {
                  setName(v);
                  if (nameError) setNameError(null);
                }}
                error={nameError}
                autoFocus
                returnKeyType="done"
                onSubmitEditing={saveName}
              />
              <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                <Button
                  label="Cancel"
                  variant="secondary"
                  size="md"
                  style={{ flex: 1 }}
                  onPress={() => {
                    setEditing(false);
                    setName(user?.fullName ?? '');
                    setNameError(null);
                  }}
                />
                <Button label="Save" size="md" style={{ flex: 1 }} onPress={saveName} loading={updateName.isPending} />
              </View>
            </View>
          ) : (
            <View style={{ alignItems: 'center', gap: 4 }}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Edit name"
                onPress={() => {
                  setName(user?.fullName ?? '');
                  setEditing(true);
                }}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Text variant="heading">{user?.fullName ?? '—'}</Text>
                <Ionicons name="pencil" size={14} color={colors.textMuted} />
              </Pressable>
              <Text color="textMuted">{user?.email}</Text>
              <View style={{ marginTop: 4 }}>
                <Badge
                  label={user ? user.role.charAt(0).toUpperCase() + user.role.slice(1) : '—'}
                  tone={user?.role === 'employee' ? 'neutral' : 'primary'}
                  icon="briefcase-outline"
                />
              </View>
            </View>
          )}
        </View>
      </Card>

      {/* this week */}
      <View>
        <SectionTitle title="This week" />
        <Card>
          {status.isPending ? (
            <View style={{ gap: spacing.sm }}>
              <Skeleton width="50%" height={18} />
              <Skeleton height={8} />
            </View>
          ) : week ? (
            <View style={{ gap: spacing.md }}>
              <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' }}>
                <View>
                  <Text variant="title" tabular>
                    {formatDuration(week.workedMinutes)}
                  </Text>
                  <Text variant="label" color="textMuted">
                    of {formatDuration(week.targetMinutes)} weekly target
                  </Text>
                </View>
                {week.overtimeMinutes > 0 ? (
                  <Badge label={`+${formatDuration(week.overtimeMinutes)} overtime`} tone="primary" icon="trending-up" />
                ) : null}
              </View>
              <ProgressBar value={weekProgress} color={weekProgress >= 1 ? 'success' : 'primary'} height={10} />
            </View>
          ) : (
            <Text color="textMuted">{"Couldn't load this week's hours. Pull to refresh."}</Text>
          )}
        </Card>
      </View>

      {/* preferences */}
      <View>
        <SectionTitle title="Preferences" />
        <Card>
          <View style={{ gap: spacing.lg }}>
            <View style={{ gap: spacing.sm }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                <Ionicons name="contrast-outline" size={18} color={colors.primary} />
                <Text variant="subheading">Appearance</Text>
              </View>
              <SegmentedControl<ThemePreference>
                value={preference}
                onChange={setPreference}
                options={[
                  { value: 'system', label: 'System' },
                  { value: 'light', label: 'Light' },
                  { value: 'dark', label: 'Dark' },
                ]}
              />
            </View>
            <View style={{ height: 1, backgroundColor: colors.border }} />
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
              <Ionicons name="notifications-outline" size={18} color={colors.primary} />
              <View style={{ flex: 1 }}>
                <Text variant="subheading">Reminders</Text>
                <Text variant="caption" color="textMuted">
                  15 min before a shift and when a break is due
                </Text>
              </View>
              <Switch
                value={notifications}
                onValueChange={(v) => void toggleNotifications(v)}
                trackColor={{ true: colors.primary, false: colors.surfaceMuted }}
                thumbColor={colors.surface}
                accessibilityLabel="Shift and break reminders"
              />
            </View>
          </View>
        </Card>
      </View>

      {/* rules */}
      {status.data?.breakRules.length ? (
        <View>
          <SectionTitle title="Break rules" />
          <Card>
            <View style={{ gap: spacing.md }}>
              {status.data.breakRules.map((rule) => (
                <View key={rule.id} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                  <Ionicons name="cafe-outline" size={16} color={colors.textMuted} />
                  <Text variant="label" style={{ flex: 1 }}>
                    {describeRule(rule)}
                  </Text>
                </View>
              ))}
            </View>
          </Card>
        </View>
      ) : null}

      <Button label="Sign out" icon="log-out-outline" variant="dangerOutline" onPress={confirmSignOut} loading={signingOut} />

      <Text variant="caption" color="textSubtle" align="center">
        Time Tracker {Constants.expoConfig?.version ?? ''} · {API_URL.replace(/^https?:\/\//, '')}
      </Text>
    </Screen>
  );
}
