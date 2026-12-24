import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  StatusBar,
  TouchableOpacity,
  Image,
  Alert,
  Linking,
  ActivityIndicator,
  ScrollView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme/colors';
import { spacing, borderRadius } from '../theme/spacing';
import { typography } from '../theme/typography';
import { useAuth } from '../context/AuthContext';
import { PRIVACY_POLICY_URL, type ApiError } from '../api/client';

export function SettingsScreen() {
  const { user, isAuthenticated, signOut, deleteAccount, showSignIn } = useAuth();
  const [deleting, setDeleting] = useState(false);

  const handleSignOut = () => {
    Alert.alert('Sign out', 'Are you sure you want to sign out?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign Out', style: 'destructive', onPress: () => void signOut() },
    ]);
  };

  const handleDeleteAccount = () => {
    Alert.alert(
      'Delete account?',
      'This permanently deletes your Midpoint account and all of your saved spots, people, searches, and preferences. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete Account',
          style: 'destructive',
          onPress: confirmDelete,
        },
      ]
    );
  };

  const confirmDelete = async () => {
    setDeleting(true);
    try {
      const deleted = await deleteAccount();
      if (!deleted) setDeleting(false);
      // On success, auth state clears and the app automatically returns to the
      // SignInScreen — no manual navigation needed.
    } catch (err) {
      setDeleting(false);
      const apiErr = err as ApiError;
      Alert.alert(
        'Could not delete account',
        apiErr?.userMessage || 'Something went wrong. Please try again.'
      );
    }
  };

  const initial = (user?.displayName || user?.email || '?').charAt(0).toUpperCase();
  const providerLabel =
    user?.provider === 'apple' ? 'Apple' : user?.provider === 'google' ? 'Google' : null;

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <StatusBar barStyle="dark-content" />
      <View style={styles.header}>
        <Text style={typography.h1}>Settings</Text>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {/* Profile card */}
        {!isAuthenticated && (
          <View style={styles.card}>
            <TouchableOpacity style={styles.row} onPress={showSignIn} activeOpacity={0.7}>
              <Ionicons name="log-in-outline" size={22} color={colors.primary} />
              <Text style={styles.rowLabel}>Sign In</Text>
              <Ionicons name="chevron-forward" size={18} color={colors.textLight} />
            </TouchableOpacity>
          </View>
        )}
        {isAuthenticated && (
        <View style={styles.card}>
          <View style={styles.profileRow}>
            {user?.avatarUrl ? (
              <Image source={{ uri: user.avatarUrl }} style={styles.avatar} />
            ) : (
              <View style={[styles.avatar, styles.avatarFallback]}>
                <Text style={styles.avatarInitial}>{initial}</Text>
              </View>
            )}
            <View style={styles.profileText}>
              {!!user?.displayName && (
                <Text style={typography.h3} numberOfLines={1}>
                  {user.displayName}
                </Text>
              )}
              {!!user?.email && (
                <Text style={typography.bodySmall} numberOfLines={1}>
                  {user.email}
                </Text>
              )}
              {!!providerLabel && (
                <Text style={styles.providerBadge}>Signed in with {providerLabel}</Text>
              )}
            </View>
          </View>
        </View>
        )}

        {/* Account actions */}
        <View style={styles.card}>
          <TouchableOpacity
            style={styles.row}
            onPress={() => {
              Linking.openURL(PRIVACY_POLICY_URL).catch(() =>
                Alert.alert('Unable to open the privacy policy'),
              );
            }}
            activeOpacity={0.7}
          >
            <Ionicons name="shield-checkmark-outline" size={22} color={colors.text} />
            <Text style={styles.rowLabel}>Privacy Policy</Text>
            <Ionicons name="chevron-forward" size={18} color={colors.textLight} />
          </TouchableOpacity>

          {isAuthenticated && (
          <>
          <View style={styles.divider} />

          <TouchableOpacity
            style={styles.row}
            onPress={handleSignOut}
            disabled={deleting}
            activeOpacity={0.7}
          >
            <Ionicons name="log-out-outline" size={22} color={colors.text} />
            <Text style={styles.rowLabel}>Sign Out</Text>
            <Ionicons name="chevron-forward" size={18} color={colors.textLight} />
          </TouchableOpacity>

          <View style={styles.divider} />

          <TouchableOpacity
            style={styles.row}
            onPress={handleDeleteAccount}
            disabled={deleting}
            activeOpacity={0.7}
          >
            {deleting ? (
              <ActivityIndicator size="small" color={colors.error} />
            ) : (
              <Ionicons name="trash-outline" size={22} color={colors.error} />
            )}
            <Text style={[styles.rowLabel, styles.destructiveLabel]}>
              {deleting ? 'Deleting…' : 'Delete Account'}
            </Text>
            {!deleting && (
              <Ionicons name="chevron-forward" size={18} color={colors.textLight} />
            )}
          </TouchableOpacity>
          </>
          )}
        </View>

        <Text style={styles.disclaimer}>
          {isAuthenticated
            ? 'Deleting your account permanently removes all of your data from Midpoint and cannot be undone.'
            : 'Your spots, people, and searches are saved on this device only. Sign in to keep them in your account.'}
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
  },
  content: {
    padding: spacing.lg,
    paddingTop: spacing.sm,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: borderRadius.lg,
    borderWidth: 1,
    borderColor: colors.borderLight,
    marginBottom: spacing.lg,
    overflow: 'hidden',
  },
  profileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.md,
  },
  avatar: {
    width: 56,
    height: 56,
    borderRadius: borderRadius.full,
    marginRight: spacing.md,
  },
  avatarFallback: {
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitial: {
    color: colors.textOnPrimary,
    fontSize: 24,
    fontWeight: '700',
  },
  profileText: {
    flex: 1,
  },
  providerBadge: {
    ...typography.caption,
    color: colors.textLight,
    marginTop: spacing.xs,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md,
  },
  rowLabel: {
    ...typography.body,
    flex: 1,
    marginLeft: spacing.md,
  },
  destructiveLabel: {
    color: colors.error,
    fontWeight: '600',
  },
  divider: {
    height: 1,
    backgroundColor: colors.borderLight,
    marginLeft: spacing.md,
  },
  disclaimer: {
    ...typography.caption,
    color: colors.textLight,
    textAlign: 'center',
    paddingHorizontal: spacing.md,
  },
});
