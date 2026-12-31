import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Localization from 'expo-localization';
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { I18nManager, Platform } from 'react-native';
import { resources } from './resources';

export type AppLanguage = 'he' | 'en';
const LANGUAGE_STORAGE_KEY = '@dispatch-ops/language';

export function applyLanguageDirection(language: AppLanguage) {
  const isRtl = language === 'he';
  if (Platform.OS === 'web' && typeof document !== 'undefined') {
    document.documentElement.lang = language;
    document.documentElement.dir = isRtl ? 'rtl' : 'ltr';
    document.body.dir = isRtl ? 'rtl' : 'ltr';
    document.body.style.direction = isRtl ? 'rtl' : 'ltr';
  }
  I18nManager.allowRTL(true);
  if (I18nManager.isRTL !== isRtl) I18nManager.forceRTL(isRtl);
}

export async function initializeI18n() {
  const savedLanguage = await AsyncStorage.getItem(LANGUAGE_STORAGE_KEY);
  const deviceLanguage = Localization.getLocales()[0]?.languageCode;
  const language: AppLanguage =
    savedLanguage === 'en' || savedLanguage === 'he'
      ? savedLanguage
      : deviceLanguage === 'en'
        ? 'en'
        : 'he';

  await i18n.use(initReactI18next).init({
    resources,
    lng: language,
    fallbackLng: 'he',
    interpolation: { escapeValue: false },
  });
  applyLanguageDirection(language);
  i18n.on('languageChanged', (nextLanguage) => {
    const normalized: AppLanguage = nextLanguage === 'en' ? 'en' : 'he';
    applyLanguageDirection(normalized);
    void AsyncStorage.setItem(LANGUAGE_STORAGE_KEY, normalized);
  });
}

export default i18n;
