import { useEffect, useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { getHealth, type HealthResponse } from './api';

export default function App() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = async () => {
    setLoading(true);
    setError(null);

    try {
      setHealth(await getHealth());
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to reach DrawApi');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void refresh();
  }, []);

  return (
    <View style={styles.container}>
      <Text style={styles.eyebrow}>DrawHub</Text>
      <Text style={styles.title}>DrawMobile</Text>
      <Text style={styles.copy}>React Native client for DrawApi.</Text>

      {loading && <ActivityIndicator color="#2563eb" />}
      {health && (
        <View style={[styles.status, styles[health.status]]}>
          <Text style={styles.statusTitle}>{health.status}</Text>
          <Text>{health.database}</Text>
        </View>
      )}
      {error && <Text style={styles.error}>{error}</Text>}

      <Pressable style={styles.button} onPress={() => void refresh()}>
        <Text style={styles.buttonText}>Refresh API status</Text>
      </Pressable>
      <StatusBar style="auto" />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f8fafc',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
  },
  eyebrow: {
    color: '#2563eb',
    fontWeight: '700',
    letterSpacing: 2,
    textTransform: 'uppercase',
  },
  title: {
    marginTop: 8,
    fontSize: 36,
    fontWeight: '700',
    color: '#0f172a',
  },
  copy: {
    marginTop: 8,
    marginBottom: 32,
    color: '#475569',
  },
  status: {
    width: '100%',
    alignItems: 'center',
    padding: 20,
    borderRadius: 16,
    marginBottom: 24,
  },
  healthy: {
    backgroundColor: '#dcfce7',
  },
  degraded: {
    backgroundColor: '#ffedd5',
  },
  unconfigured: {
    backgroundColor: '#ffedd5',
  },
  statusTitle: {
    fontSize: 18,
    fontWeight: '700',
    textTransform: 'capitalize',
  },
  error: {
    color: '#b91c1c',
    marginBottom: 24,
  },
  button: {
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: '#2563eb',
  },
  buttonText: {
    color: '#ffffff',
    fontWeight: '700',
  },
});
