import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useSyncExternalStore, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { cancelAllReminders } from '@/lib/notifications';
import { sessionManager, type AuthState } from './session-manager';

/** Connects the session manager to React Query, notifications and AppState. */
export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();

  useEffect(() => {
    sessionManager.onSignedOut = async () => {
      queryClient.clear();
      await cancelAllReminders();
    };
    void sessionManager.restore();

    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') sessionManager.handleForeground();
    });
    return () => {
      sub.remove();
      sessionManager.onSignedOut = null;
    };
  }, [queryClient]);

  return children;
}

export function useAuth(): AuthState & {
  signIn: typeof sessionManager.signIn;
  register: typeof sessionManager.register;
  signOut: typeof sessionManager.signOut;
  setUser: typeof sessionManager.setUser;
  clearNotice: typeof sessionManager.clearNotice;
} {
  const state = useSyncExternalStore(sessionManager.subscribe, sessionManager.getState);
  return {
    ...state,
    signIn: (email, password) => sessionManager.signIn(email, password),
    register: (fullName, email, password) => sessionManager.register(fullName, email, password),
    signOut: () => sessionManager.signOut(),
    setUser: (user) => sessionManager.setUser(user),
    clearNotice: () => sessionManager.clearNotice(),
  };
}
