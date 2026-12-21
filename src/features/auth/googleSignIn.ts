import { GoogleAuthProvider, signInWithCredential, signInWithPopup } from 'firebase/auth';
import { Platform } from 'react-native';
import { auth } from '../../lib/firebase';

export async function signInWithGoogle() {
  if (Platform.OS === 'web') {
    await signInWithPopup(auth, new GoogleAuthProvider());
    return;
  }
  const { GoogleSignin } = await import('@react-native-google-signin/google-signin');
  GoogleSignin.configure({ webClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID });
  await GoogleSignin.hasPlayServices();
  const result = await GoogleSignin.signIn();
  const idToken = result.data?.idToken;
  if (!idToken) throw new Error('לא התקבל אסימון התחברות מגוגל');
  await signInWithCredential(auth, GoogleAuthProvider.credential(idToken));
}
