import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
} from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { fetchGateway, warmupResolveBaseUrl } from '../../src/services/gateway';

type CapturedSignal = {
  protocol: string;
  protocol_id: number;
  value: number;
  bits: number;
  has_raw: boolean;
  raw_data?: number[];
};

function normalizeBaseUrl(input: string) {
  const trimmed = input.trim();
  if (!trimmed) return '';
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
  return withScheme.replace(/\/+$/, '');
}

function signalKey(signal: CapturedSignal) {
  if (signal.has_raw && Array.isArray(signal.raw_data)) {
    const preview = signal.raw_data.slice(0, 6).join(',');
    return `raw:${signal.raw_data.length}:${preview}`;
  }
  return `${signal.protocol_id}:${signal.value}:${signal.bits}`;
}

function rawPreview(raw: number[] | undefined, max = 8) {
  if (!raw || raw.length === 0) return '';
  const head = raw.slice(0, max).join(', ');
  return raw.length > max ? `${head}, ...` : head;
}

function storageKeyForDevice(baseUrl: string) {
  return `remotecontrolui:savedButtons:${baseUrl}`;
}

export default function LearnScreen() {
  const colorScheme = useColorScheme();
  const theme = Colors[colorScheme ?? 'light'];

  const [deviceBaseUrl, setDeviceBaseUrl] = useState('http://ir-gateway.local:8088');
  const baseUrl = useMemo(() => normalizeBaseUrl(deviceBaseUrl), [deviceBaseUrl]);

  useEffect(() => {
    if (baseUrl) warmupResolveBaseUrl(baseUrl);
  }, [baseUrl]);

  const [learningActive, setLearningActive] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [captured, setCaptured] = useState<CapturedSignal[]>([]);

  const [selectedKeys, setSelectedKeys] = useState<Record<string, boolean>>({});
  const [saved, setSaved] = useState<CapturedSignal[]>([]);

  useEffect(() => {
    async function loadSaved() {
      if (!baseUrl) {
        setSaved([]);
        return;
      }
      try {
        const raw = await AsyncStorage.getItem(storageKeyForDevice(baseUrl));
        if (!raw) {
          setSaved([]);
          return;
        }
        const parsed = JSON.parse(raw) as CapturedSignal[];
        setSaved(Array.isArray(parsed) ? parsed : []);
      } catch {
        setSaved([]);
      }
    }
    loadSaved();
    setSelectedKeys({});
  }, [baseUrl]);

  async function startLearning() {
    if (!baseUrl) {
      Alert.alert('Eksik bilgi', 'Cihaz adresi/IP girmen gerekiyor.');
      return;
    }

    setIsBusy(true);
    try {
      const res = await fetchGateway(baseUrl, '/ir/learn', { method: 'GET' });
      const okText = await res.text().catch(() => '');
      if (!res.ok) {
        Alert.alert('Hata', okText || `HTTP ${res.status}`);
        return;
      }
      setLearningActive(true);
      Alert.alert('Öğrenme modu', 'Kumandadan tuşlara bas. Sonra "Tuşları Getir" de.');
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      Alert.alert('Bağlantı hatası', msg);
    } finally {
      setIsBusy(false);
    }
  }

  async function fetchCaptured() {
    if (!baseUrl) {
      Alert.alert('Eksik bilgi', 'Cihaz adresi/IP girmen gerekiyor.');
      return;
    }

    setIsBusy(true);
    try {
      const res = await fetchGateway(baseUrl, '/ir/data', { method: 'GET' });
      if (res.status === 204) {
        setCaptured([]);
        setSelectedKeys({});
        setLearningActive(false);
        Alert.alert('Bilgi', 'Henüz tuş yakalanmadı.');
        return;
      }

      if (!res.ok) {
        const text = await res.text().catch(() => '');
        Alert.alert('Hata', text || `HTTP ${res.status}`);
        return;
      }

      const text = await res.text().catch(() => '');
      let json: unknown = [];
      try {
        json = text ? JSON.parse(text) : [];
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        const preview = text.length > 220 ? `${text.slice(0, 220)}...` : text;
        Alert.alert('Yanıt okunamadı', `${msg}${preview ? `\n\n${preview}` : ''}`);
        return;
      }

      const list = Array.isArray(json) ? (json as CapturedSignal[]) : [];
      setCaptured(list);
      setSelectedKeys({});
      if (list.length === 0) {
        // Firmware: öğrenme açıkken buffer boşsa 200 + [] dönebiliyor.
        // Bu durumda öğrenmeyi kapatmayalım; kullanıcı tuşlara basıp tekrar "Tuşları Getir" diyebilsin.
        setLearningActive(true);
        Alert.alert('Bilgi', 'Henüz tuş yakalanmadı. Öğrenme açık; tuşlara basıp tekrar dene.');
      } else {
        // Firmware: veri çekilince buffer temizleniyor ve öğrenme kapanıyor.
        setLearningActive(false);
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      Alert.alert('Bağlantı hatası', msg);
    } finally {
      setIsBusy(false);
    }
  }

  async function sendSignal(signal: CapturedSignal) {
    if (!baseUrl) {
      Alert.alert('Eksik bilgi', 'Cihaz adresi/IP girmen gerekiyor.');
      return;
    }

    setIsBusy(true);
    try {
      const body = signal.has_raw && Array.isArray(signal.raw_data)
        ? { raw_data: signal.raw_data, freq: 38 }
        : { protocol_id: signal.protocol_id, value: signal.value, bits: signal.bits };

      const res = await fetchGateway(baseUrl, '/ir/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

      if (!res.ok) {
        const text = await res.text().catch(() => '');
        Alert.alert('Hata', text || `HTTP ${res.status}`);
        return;
      }

      Alert.alert('Gönderildi', 'Sinyal gönderildi.');
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      Alert.alert('Bağlantı hatası', msg);
    } finally {
      setIsBusy(false);
    }
  }

  function toggleSelect(signal: CapturedSignal) {
    const key = signalKey(signal);
    setSelectedKeys((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  async function saveSelected() {
    if (!baseUrl) {
      Alert.alert('Eksik bilgi', 'Cihaz adresi/IP girmen gerekiyor.');
      return;
    }

    const selected = captured.filter((s) => selectedKeys[signalKey(s)]);
    if (selected.length === 0) {
      Alert.alert('Bilgi', 'Kaydetmek için en az 1 tuş seç.');
      return;
    }

    const existingKeys = new Set(saved.map(signalKey));
    const merged = [...saved];
    for (const s of selected) {
      const k = signalKey(s);
      if (!existingKeys.has(k)) {
        merged.push(s);
        existingKeys.add(k);
      }
    }

    try {
      await AsyncStorage.setItem(storageKeyForDevice(baseUrl), JSON.stringify(merged));
      setSaved(merged);
      setSelectedKeys({});
      Alert.alert('Kaydedildi', `${selected.length} tuş seçildi, kayıt güncellendi.`);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      Alert.alert('Kayıt hatası', msg);
    }
  }

  const selectedCount = Object.values(selectedKeys).filter(Boolean).length;

  return (
    <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
      <ThemedView style={styles.header}>
        <ThemedText type="title">Learn</ThemedText>
        <ThemedText style={styles.subTitle}>
          Öğrenilen tuşları çek, tek tek dene, seçip kaydet.
        </ThemedText>
      </ThemedView>

      <ThemedView style={styles.card}>
        <ThemedText type="defaultSemiBold">Cihaz adresi</ThemedText>
        <ThemedText style={styles.helperText}>
          STA (normal): ir-gateway.local:8088 · Setup AP: 192.168.4.1:8088
        </ThemedText>
        <TextInput
          value={deviceBaseUrl}
          onChangeText={setDeviceBaseUrl}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          placeholder="http://ir-gateway.local:8088"
          placeholderTextColor={theme.icon}
          style={[styles.input, { borderColor: theme.icon, color: theme.text }]}
        />

        <ThemedView style={styles.row}>
          <Pressable
            onPress={startLearning}
            disabled={isBusy}
            style={({ pressed }) => [
              styles.button,
              { backgroundColor: theme.tint, opacity: isBusy ? 0.6 : pressed ? 0.85 : 1 },
            ]}>
            {isBusy ? (
              <ActivityIndicator />
            ) : (
              <ThemedText type="defaultSemiBold" style={[styles.buttonText, { color: theme.background }]}>
                Öğrenmeyi Başlat
              </ThemedText>
            )}
          </Pressable>

          <Pressable
            onPress={fetchCaptured}
            disabled={isBusy}
            style={({ pressed }) => [
              styles.button,
              { backgroundColor: theme.tint, opacity: isBusy ? 0.6 : pressed ? 0.85 : 1 },
            ]}>
            {isBusy ? (
              <ActivityIndicator />
            ) : (
              <ThemedText type="defaultSemiBold" style={[styles.buttonText, { color: theme.background }]}>
                Tuşları Getir
              </ThemedText>
            )}
          </Pressable>
        </ThemedView>

        <ThemedText style={styles.helperText}>
          Durum: {learningActive ? 'Öğrenme açık (kumandadan tuşlara bas)' : 'Beklemede'}
        </ThemedText>
      </ThemedView>

      <ThemedView style={styles.section}>
        <ThemedText type="defaultSemiBold">ESP’den gelen tuşlar</ThemedText>
        <ThemedText style={styles.helperText}>
          Not: `GET /ir/data` çağrısı cihazdaki buffer’ı temizler. Bu yüzden önce buraya çekiyoruz,
          sonra buradan test ediyoruz.
        </ThemedText>

        {captured.length === 0 ? (
          <ThemedText style={styles.helperText}>Henüz liste yok.</ThemedText>
        ) : (
          <ThemedView style={styles.list}>
            {captured.map((s, idx) => {
              const key = signalKey(s);
              const selected = !!selectedKeys[key];
              const title = s.has_raw
                ? `${idx + 1}. ${s.protocol || 'UNKNOWN'} RAW (${s.raw_data?.length ?? 0})`
                : `${idx + 1}. ${s.protocol} (${s.bits} bit)`;
              const subtitle = s.has_raw
                ? `raw: ${rawPreview(s.raw_data)}`
                : `value=${s.value}`;
              return (
                <ThemedView key={`${key}:${idx}`} style={[styles.item, { borderColor: theme.icon }]}>
                  <ThemedView style={styles.itemText}>
                    <ThemedText type="defaultSemiBold">{title}</ThemedText>
                    {!!subtitle && <ThemedText style={styles.helperText}>{subtitle}</ThemedText>}
                  </ThemedView>

                  <ThemedView style={styles.itemActions}>
                    <Pressable
                      onPress={() => sendSignal(s)}
                      disabled={isBusy}
                      style={({ pressed }) => [
                        styles.smallButton,
                        { borderColor: theme.tint, opacity: isBusy ? 0.6 : pressed ? 0.85 : 1 },
                      ]}>
                      <ThemedText type="defaultSemiBold" style={{ color: theme.tint }}>
                        Test
                      </ThemedText>
                    </Pressable>

                    <Pressable
                      onPress={() => toggleSelect(s)}
                      disabled={isBusy}
                      style={({ pressed }) => [
                        styles.smallButton,
                        {
                          borderColor: theme.icon,
                          opacity: isBusy ? 0.6 : pressed ? 0.85 : 1,
                          backgroundColor: selected ? theme.tint : 'transparent',
                        },
                      ]}>
                      <ThemedText
                        type="defaultSemiBold"
                        style={{ color: selected ? theme.background : theme.text }}>
                        {selected ? 'Seçildi' : 'Seç'}
                      </ThemedText>
                    </Pressable>
                  </ThemedView>
                </ThemedView>
              );
            })}
          </ThemedView>
        )}

        <Pressable
          onPress={saveSelected}
          disabled={isBusy}
          style={({ pressed }) => [
            styles.button,
            { backgroundColor: theme.tint, opacity: isBusy ? 0.6 : pressed ? 0.85 : 1 },
          ]}>
          <ThemedText type="defaultSemiBold" style={[styles.buttonText, { color: theme.background }]}>
            Seçilenleri Kaydet ({selectedCount})
          </ThemedText>
        </Pressable>
      </ThemedView>

      <ThemedView style={styles.section}>
        <ThemedText type="defaultSemiBold">Kayıtlı tuşlar</ThemedText>
        {saved.length === 0 ? (
          <ThemedText style={styles.helperText}>Henüz kayıt yok.</ThemedText>
        ) : (
          <ThemedView style={styles.list}>
            {saved.map((s, idx) => {
              const title = s.has_raw ? `${idx + 1}. RAW (${s.raw_data?.length ?? 0})` : `${idx + 1}. ${s.protocol} (${s.bits} bit)`;
              const subtitle = s.has_raw ? '' : `value=${s.value}`;
              return (
                <ThemedView key={`saved:${signalKey(s)}:${idx}`} style={[styles.item, { borderColor: theme.icon }]}>
                  <ThemedView style={styles.itemText}>
                    <ThemedText type="defaultSemiBold">{title}</ThemedText>
                    {!!subtitle && <ThemedText style={styles.helperText}>{subtitle}</ThemedText>}
                  </ThemedView>
                  <Pressable
                    onPress={() => sendSignal(s)}
                    disabled={isBusy}
                    style={({ pressed }) => [
                      styles.smallButton,
                      { borderColor: theme.tint, opacity: isBusy ? 0.6 : pressed ? 0.85 : 1 },
                    ]}>
                    <ThemedText type="defaultSemiBold" style={{ color: theme.tint }}>
                      Gönder
                    </ThemedText>
                  </Pressable>
                </ThemedView>
              );
            })}
          </ThemedView>
        )}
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
  section: {
    gap: 8,
    marginTop: 6,
  },
  helperText: {
    opacity: 0.75,
  },
  row: {
    flexDirection: 'row',
    gap: 10,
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
    marginTop: 6,
    flex: 1,
  },
  buttonText: {},
  list: {
    gap: 8,
  },
  item: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    gap: 10,
  },
  itemText: {
    gap: 4,
  },
  itemActions: {
    flexDirection: 'row',
    gap: 10,
  },
  smallButton: {
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 8,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
