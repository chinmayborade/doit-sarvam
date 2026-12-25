import React, { createContext, useContext, useEffect, useState } from 'react';

export type SupportedLanguage = 'en-IN' | 'hinglish' | 'hi-IN' | 'mr-IN';
export type CoachPersona = 'hinglish_buddy' | 'calm_companion' | 'strict_coach';

export const LANGUAGE_OPTIONS: { code: SupportedLanguage; label: string; short: string }[] = [
  { code: 'en-IN', label: 'English (India)', short: 'EN' },
  { code: 'hinglish', label: 'Hinglish (Code-Mixed)', short: 'Hinglish' },
  { code: 'hi-IN', label: 'Hindi (हिन्दी)', short: 'हिन्दी' },
  { code: 'mr-IN', label: 'Marathi (मराठी)', short: 'मराठी' },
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
}

const PreferencesContext = createContext<PreferencesContextValue | null>(null);
const PREFS_KEY = 'doit_user_prefs_v1';

export const PreferencesProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [language, setLanguageState] = useState<SupportedLanguage>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}');
      return (saved.language as SupportedLanguage) || 'hinglish';
    } catch {
      return 'hinglish';
    }
  });

  const [coachPersona, setCoachPersonaState] = useState<CoachPersona>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}');
      return (saved.coachPersona as CoachPersona) || 'hinglish_buddy';
    } catch {
      return 'hinglish_buddy';
    }
  });

  const [voiceAutoPlay, setVoiceAutoPlayState] = useState<boolean>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}');
      return typeof saved.voiceAutoPlay === 'boolean' ? saved.voiceAutoPlay : false;
    } catch {
      return false;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(
        PREFS_KEY,
        JSON.stringify({ language, coachPersona, voiceAutoPlay })
      );
    } catch {
      // ignore storage errors
    }
  }, [language, coachPersona, voiceAutoPlay]);

  return (
    <PreferencesContext.Provider
      value={{
        language,
        setLanguage: setLanguageState,
        coachPersona,
        setCoachPersona: setCoachPersonaState,
        voiceAutoPlay,
        setVoiceAutoPlay: setVoiceAutoPlayState,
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
