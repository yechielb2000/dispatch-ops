import { Platform } from 'react-native';

export type UpdateCheckResult =
  | { status: 'available'; version: string }
  | { status: 'current' | 'checking' | 'unavailable' }
  | { status: 'error'; message: string };

declare global {
  interface Window {
    desktopUpdates?: {
      getVersion: () => Promise<string>;
      checkForUpdates: () => Promise<UpdateCheckResult>;
      installUpdate: () => Promise<{
        status: 'downloaded' | 'unavailable' | 'error';
        message?: string;
      }>;
      openLogs: () => Promise<string>;
    };
  }
}

export const desktopUpdates = Platform.OS === 'web' ? window.desktopUpdates : undefined;
