import { useEffect, useRef } from 'react';
import { ActivityIndicator, Platform, Pressable, Text, View } from 'react-native';
import * as Google from 'expo-auth-session/providers/google';
import * as WebBrowser from 'expo-web-browser';

WebBrowser.maybeCompleteAuthSession();

const webClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;
const iosClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;
const androidClientId = process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID;
const platformClientId = Platform.OS === 'ios'
  ? iosClientId
  : Platform.OS === 'android'
    ? androidClientId
    : webClientId;

export function GoogleSignInButton({
  onCredential,
  onError,
}: {
  onCredential: (idToken: string) => void;
  onError: (message: string) => void;
}) {
  const [request, response, promptAsync] = Google.useIdTokenAuthRequest({
    webClientId,
    iosClientId,
    androidClientId,
    scopes: ['openid', 'profile', 'email'],
  });
  const onCredentialRef = useRef(onCredential);
  const onErrorRef = useRef(onError);

  useEffect(() => {
    onCredentialRef.current = onCredential;
    onErrorRef.current = onError;
  }, [onCredential, onError]);

  useEffect(() => {
    if (response?.type !== 'success') return;
    const idToken = response.params.id_token;
    if (idToken) onCredentialRef.current(idToken);
    else onErrorRef.current('Google did not return an ID token. Try again.');
  }, [response]);

  const configured = Boolean(platformClientId);
  const disabled = !configured || !request;

  return (
    <View style={{ gap: 8 }}>
      <Pressable
        accessibilityRole="button"
        style={{
          minHeight: 48,
          borderRadius: 10,
          borderWidth: 1,
          borderColor: '#d9e0eb',
          backgroundColor: '#fff',
          alignItems: 'center',
          justifyContent: 'center',
          opacity: disabled ? 0.6 : 1,
        }}
        disabled={disabled}
        onPress={() => {
          void promptAsync().catch(() => onErrorRef.current('Google sign-in could not be started.'));
        }}
      >
        {disabled && configured
          ? <ActivityIndicator color="#3157d5" />
          : <Text style={{ color: '#17285f', fontSize: 14, fontWeight: '700' }}>Continue with Google</Text>}
      </Pressable>
      {!configured && (
        <Text style={{ color: '#718096', fontSize: 12, textAlign: 'center' }}>
          Google sign-in is waiting for the OAuth client ID configuration.
        </Text>
      )}
    </View>
  );
}
