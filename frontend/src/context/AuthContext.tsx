import React, { createContext, useContext, useState } from 'react';

const PROFILE_STORAGE_KEY = 'doit_user_profile_v1';

export interface UserProfile {
  id: string;
  name: string;
}

interface AuthContextValue {
  user: UserProfile | null;
  displayName: string;
  loading: boolean;
  isDemoMode: boolean;
  setUserName: (name: string) => void;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function loadStoredProfile(): UserProfile | null {
  try {
    const raw = localStorage.getItem(PROFILE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<UserProfile>;
    if (parsed.id && parsed.name) {
      return { id: parsed.id, name: parsed.name };
    }
  } catch {
    // ignore invalid storage
  }
  return null;
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserProfile | null>(() => loadStoredProfile());

  const setUserName = (name: string) => {
    const clean = name.trim();
    if (!clean) return;
    const existing = loadStoredProfile();
    const profile: UserProfile = {
      id: existing?.id || crypto.randomUUID(),
      name: clean,
    };
    localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
    setUser(profile);
  };

  const signOut = async () => {
    localStorage.removeItem(PROFILE_STORAGE_KEY);
    setUser(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        displayName: user?.name || 'Builder',
        loading: false,
        isDemoMode: false,
        setUserName,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
