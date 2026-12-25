import { GoogleAuthProvider, reauthenticateWithPopup } from 'firebase/auth';
import { Platform } from 'react-native';
import { auth } from '../../lib/firebase';

export const DRIVE_FILE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
export const CALENDAR_EVENTS_SCOPE = 'https://www.googleapis.com/auth/calendar.events';

export async function requestGoogleAccessToken(scope: string): Promise<string> {
  if (Platform.OS === 'web') {
    const provider = new GoogleAuthProvider();
    provider.addScope(scope);
    if (!auth.currentUser) throw new Error('Sign in before authorizing Google integrations');
    const result = await reauthenticateWithPopup(auth.currentUser, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) throw new Error('Google did not return an API access token');
    return credential.accessToken;
  }

  const { GoogleSignin } = await import('@react-native-google-signin/google-signin');
  GoogleSignin.configure({ webClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID });
  if (!GoogleSignin.getCurrentUser()) {
    const signIn = await GoogleSignin.signIn();
    if (signIn.type !== 'success') throw new Error('Google authorization was cancelled');
  }
  const authorized = await GoogleSignin.addScopes({ scopes: [scope] });
  if (!authorized) throw new Error('Sign in to Google before authorizing this integration');
  const tokens = await GoogleSignin.getTokens();
  return tokens.accessToken;
}
