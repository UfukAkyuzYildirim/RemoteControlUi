
import AsyncStorage from '@react-native-async-storage/async-storage';
// Kumanda ve buton veri modeli, AsyncStorage anahtarları ve yardımcı fonksiyonlar

export type RemoteButton = {
  id: string; // uuid
  label: string;
  // Optional Ionicons icon name (e.g. "power-outline")
  icon?: string | null;
  signal: any | any[]; // CapturedSignal (raw/protocol) or a macro list

  // Free-layout canvas (normalized 0..1 relative to canvas size)
  // Defaults are applied on load for older saved data.
  x?: number;
  y?: number;
  w?: number;
  h?: number;
};

export type RemoteProfile = {
  id: string; // uuid
  name: string;
  buttons: RemoteButton[];
};

export const REMOTE_LIST_KEY = 'remotecontrolui:remotes';

// AsyncStorage'da tüm kumanda profillerini getirir
export async function getAllRemotes(): Promise<RemoteProfile[]> {
  try {
    const raw = await AsyncStorage.getItem(REMOTE_LIST_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

// AsyncStorage'a tüm kumanda profillerini kaydeder
export async function saveAllRemotes(remotes: RemoteProfile[]): Promise<void> {
  await AsyncStorage.setItem(REMOTE_LIST_KEY, JSON.stringify(remotes));
}
