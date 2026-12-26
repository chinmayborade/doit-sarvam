import React, { createContext, useContext, useEffect, useState } from 'react';
import { playCalmClick } from '../lib/sound';

export type SupportedLanguage =
  | 'en-IN'
  | 'hinglish'
  | 'hi-IN'
  | 'mr-IN'
  | 'bn-IN'
  | 'gu-IN'
  | 'kn-IN'
  | 'ml-IN'
  | 'od-IN'
  | 'pa-IN'
  | 'ta-IN'
  | 'te-IN';
export type CoachPersona = 'hinglish_buddy' | 'calm_companion' | 'strict_coach';
export type ThemeMode = 'dark' | 'light';

export const LANGUAGE_OPTIONS: { code: SupportedLanguage; label: string; short: string }[] = [
  { code: 'hinglish', label: 'Hinglish (Code-Mixed)', short: 'Hinglish' },
  { code: 'en-IN', label: 'English (India)', short: 'English' },
  { code: 'hi-IN', label: 'Hindi (हिन्दी)', short: 'हिन्दी' },
  { code: 'mr-IN', label: 'Marathi (मराठी)', short: 'मराठी' },
  { code: 'bn-IN', label: 'Bengali (বাংলা)', short: 'বাংলা' },
  { code: 'gu-IN', label: 'Gujarati (ગુજરાતી)', short: 'ગુજરાતી' },
  { code: 'kn-IN', label: 'Kannada (ಕನ್ನಡ)', short: 'ಕನ್ನಡ' },
  { code: 'ml-IN', label: 'Malayalam (മലയാളം)', short: 'മലയാളം' },
  { code: 'od-IN', label: 'Odia (ଓଡ଼ିଆ)', short: 'ଓଡ଼ିଆ' },
  { code: 'pa-IN', label: 'Punjabi (ਪੰਜਾਬੀ)', short: 'ਪੰਜਾਬੀ' },
  { code: 'ta-IN', label: 'Tamil (தமிழ்)', short: 'தமிழ்' },
  { code: 'te-IN', label: 'Telugu (తెలుగు)', short: 'తెలుగు' },
];

export const COACH_PERSONA_OPTIONS: {
  id: CoachPersona;
  name: string;
  tagline: string;
  voiceLabel: string;
}[] = [
  {
    id: 'hinglish_buddy',
    name: 'Hinglish Buddy',
    tagline: 'Warm, relatable female friend who gets you moving fast.',
    voiceLabel: 'simran_enhi_customer',
  },
  {
    id: 'calm_companion',
    name: 'Calm Companion',
    tagline: 'Gentle, low-anxiety female guide for overwhelmed days.',
    voiceLabel: 'aparna_en_companion',
  },
  {
    id: 'strict_coach',
    name: 'Strict Recovery Coach',
    tagline: 'Firm, direct no-excuses accountability push.',
    voiceLabel: 'simran_hi_recovery',
  },
];

interface PreferencesContextValue {
  language: SupportedLanguage;
  setLanguage: (lang: SupportedLanguage) => void;
  coachPersona: CoachPersona;
  setCoachPersona: (persona: CoachPersona) => void;
  voiceAutoPlay: boolean;
  setVoiceAutoPlay: (enabled: boolean) => void;
  theme: ThemeMode;
  setTheme: (mode: ThemeMode) => void;
  toggleTheme: () => void;
  clickSound: boolean;
  setClickSound: (enabled: boolean) => void;
}

const PreferencesContext = createContext<PreferencesContextValue | null>(null);
const PREFS_KEY = 'doit_user_prefs_v1';

function readPrefs(): Record<string, unknown> {
  try {
    return JSON.parse(localStorage.getItem(PREFS_KEY) || '{}') as Record<string, unknown>;
  } catch {
    return {};
  }
}

export const PreferencesProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [language, setLanguageState] = useState<SupportedLanguage>(
    () => (readPrefs().language as SupportedLanguage) || 'hinglish'
  );
  const [coachPersona, setCoachPersonaState] = useState<CoachPersona>(
    () => (readPrefs().coachPersona as CoachPersona) || 'hinglish_buddy'
  );
  const [voiceAutoPlay, setVoiceAutoPlayState] = useState<boolean>(() => {
    const v = readPrefs().voiceAutoPlay;
    return typeof v === 'boolean' ? v : false;
  });
  const [theme, setThemeState] = useState<ThemeMode>(() => {
    const t = readPrefs().theme;
    return t === 'light' || t === 'dark' ? t : 'dark';
  });
  const [clickSound, setClickSoundState] = useState<boolean>(() => {
    const c = readPrefs().clickSound;
    return typeof c === 'boolean' ? c : true;
  });

  // Persist preferences
  useEffect(() => {
    try {
      localStorage.setItem(
        PREFS_KEY,
        JSON.stringify({ language, coachPersona, voiceAutoPlay, theme, clickSound })
      );
    } catch {
      // ignore storage errors
    }
  }, [language, coachPersona, voiceAutoPlay, theme, clickSound]);

  // Apply theme attribute & meta theme-color for PWA status bar
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', theme === 'light' ? '#E7E9F2' : '#6B6E82');
    }
  }, [theme]);

  // Global calm tactile click sound for interactive controls
  useEffect(() => {
    if (!clickSound) return;
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (target.closest('button, a, select, input[type="checkbox"], [role="button"]')) {
        playCalmClick();
      }
    };
    window.addEventListener('pointerdown', handlePointerDown, { passive: true });
    return () => window.removeEventListener('pointerdown', handlePointerDown);
  }, [clickSound]);

  const toggleTheme = () => setThemeState((t) => (t === 'dark' ? 'light' : 'dark'));

  return (
    <PreferencesContext.Provider
      value={{
        language,
        setLanguage: setLanguageState,
        coachPersona,
        setCoachPersona: setCoachPersonaState,
        voiceAutoPlay,
        setVoiceAutoPlay: setVoiceAutoPlayState,
        theme,
        setTheme: setThemeState,
        toggleTheme,
        clickSound,
        setClickSound: setClickSoundState,
      }}
    >
      {children}
    </PreferencesContext.Provider>
  );
};

export function usePreferences() {
  const ctx = useContext(PreferencesContext);
  if (!ctx) throw new Error('usePreferences must be used inside PreferencesProvider');
  return ctx;
}
