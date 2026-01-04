import { useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, TextInput } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';

function normalizeBaseUrl(input: string) {
  const trimmed = input.trim();
  if (!trimmed) return '';
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
  return withScheme.replace(/\/+$/, '');
}

export default function SetupScreen() {
  const colorScheme = useColorScheme();
  const theme = Colors[colorScheme ?? 'light'];

  const [deviceBaseUrl, setDeviceBaseUrl] = useState('http://192.168.4.1:8088');
  const [ssid, setSsid] = useState('');
  const [password, setPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const endpoint = useMemo(() => {
    const base = normalizeBaseUrl(deviceBaseUrl);
    return base ? `${base}/wifi/config` : '';
  }, [deviceBaseUrl]);

  async function onSubmit() {
    const base = normalizeBaseUrl(deviceBaseUrl);
    if (!base) {
      Alert.alert('Eksik bilgi', 'Cihaz adresi/IP girmen gerekiyor.');
      return;
    }
    if (!ssid.trim()) {
      Alert.alert('Eksik bilgi', 'WiFi adını (SSID) girmen gerekiyor.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch(`${base}/wifi/config`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ssid: ssid.trim(), pass: password }),
      });

      if (res.ok) {
        Alert.alert('Başarılı', 'WiFi bilgileri kaydedildi. Cihaz restart olacak.');
        return;
      }

      const text = await res.text().catch(() => '');
      const message = text || `HTTP ${res.status}`;
      Alert.alert('Hata', message);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      Alert.alert('Bağlantı hatası', msg);
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
      <ThemedView style={styles.header}>
        <ThemedText type="title">WiFi Setup</ThemedText>
        <ThemedText style={styles.subTitle}>
          ESP8266 cihazını ağa almak için SSID/şifre gönder.
        </ThemedText>
      </ThemedView>

      <ThemedView style={styles.card}>
        <ThemedText type="defaultSemiBold">Cihaz adresi</ThemedText>
        <ThemedText style={styles.helperText}>
          Setup AP: 192.168.4.1:8088 · STA (normal): ir-gateway.local:8088
        </ThemedText>
        <TextInput
          value={deviceBaseUrl}
          onChangeText={setDeviceBaseUrl}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          placeholder="http://192.168.4.1:8088"
          placeholderTextColor={theme.icon}
          style={[styles.input, { borderColor: theme.icon, color: theme.text }]}
        />

        <ThemedText type="defaultSemiBold" style={styles.fieldTitle}>
          WiFi adı (SSID)
        </ThemedText>
        <TextInput
          value={ssid}
          onChangeText={setSsid}
          autoCapitalize="none"
          autoCorrect={false}
          placeholder="YOUR_WIFI"
          placeholderTextColor={theme.icon}
          style={[styles.input, { borderColor: theme.icon, color: theme.text }]}
        />

        <ThemedText type="defaultSemiBold" style={styles.fieldTitle}>
          WiFi şifresi
        </ThemedText>
        <TextInput
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          placeholder="(boş olabilir)"
          placeholderTextColor={theme.icon}
          style={[styles.input, { borderColor: theme.icon, color: theme.text }]}
        />

        <Pressable
          onPress={onSubmit}
          disabled={isSubmitting}
          style={({ pressed }) => [
            styles.button,
            { backgroundColor: theme.tint, opacity: isSubmitting ? 0.6 : pressed ? 0.85 : 1 },
          ]}>
          {isSubmitting ? (
            <ActivityIndicator />
          ) : (
            <ThemedText type="defaultSemiBold" style={[styles.buttonText, { color: theme.background }]}>
              WiFi Ayarla
            </ThemedText>
          )}
        </Pressable>

        <ThemedText style={styles.helperText}>
          Not: Bu işlemin çalışması için telefonun, cihazın “Setup AP” WiFi ağına bağlı olması
          gerekir.
        </ThemedText>

        <ThemedText style={styles.endpointText}>Endpoint: {endpoint || '-'}</ThemedText>
      </ThemedView>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 16,
    gap: 12,
  },
  header: {
    gap: 6,
  },
  subTitle: {
    opacity: 0.8,
  },
  card: {
    gap: 8,
  },
  fieldTitle: {
    marginTop: 8,
  },
  helperText: {
    opacity: 0.75,
  },
  endpointText: {
    opacity: 0.6,
    marginTop: 6,
  },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  button: {
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 10,
  },
  buttonText: {
  },
});
