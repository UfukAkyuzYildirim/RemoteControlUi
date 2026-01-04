import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { runOnJS } from 'react-native-reanimated';
import {
  GestureHandlerRootView,
  Gesture,
  GestureDetector,
} from 'react-native-gesture-handler';

import { RemoteButton, RemoteProfile, getAllRemotes, saveAllRemotes } from '../../src/data/remotes';
import { fetchGateway, warmupResolveBaseUrl } from '../../src/services/gateway';

type CapturedSignal = {
  protocol: string;
  protocol_id: number;
  value: number;
  bits: number;
  has_raw: boolean;
  raw_data?: number[];
};

const ICON_CHOICES: Array<{ label: string; name: string }> = [
  { label: 'Power', name: 'power-outline' },
  { label: 'Home', name: 'home-outline' },
  { label: 'OK', name: 'checkmark-circle-outline' },
  { label: 'Back', name: 'arrow-back-outline' },
  { label: 'Up', name: 'arrow-up-outline' },
  { label: 'Down', name: 'arrow-down-outline' },
  { label: 'Left', name: 'arrow-back-outline' },
  { label: 'Right', name: 'arrow-forward-outline' },
  { label: 'Vol+', name: 'volume-high-outline' },
  { label: 'Vol-', name: 'volume-low-outline' },
  { label: 'Mute', name: 'volume-mute-outline' },
  { label: 'Play', name: 'play-outline' },
  { label: 'Pause', name: 'pause-outline' },
  { label: 'Stop', name: 'stop-outline' },
  { label: 'Settings', name: 'settings-outline' },
];

const DEFAULT_BASE_URL = 'http://ir-gateway.local:8088';

function uuid() {
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

function defaultLabelForSignal(signal: CapturedSignal) {
  if (signal.has_raw) return 'RAW';
  const proto = signal.protocol || 'IR';
  return `${proto}-${signal.value}`;
}

function describeSignal(signal: any) {
  if (!signal) return 'Unknown';
  if (signal?.has_raw && Array.isArray(signal.raw_data)) return `RAW (${signal.raw_data.length} öğe)`;
  const proto = signal.protocol || 'IR';
  const value = typeof signal.value === 'number' ? signal.value : '?';
  const bits = typeof signal.bits === 'number' ? signal.bits : undefined;
  return bits ? `${proto} ${value} (${bits} bit)` : `${proto} ${value}`;
}

export default function RemoteScreen() {
  const dropZoneRef = useRef<View>(null);
  const [dropZone, setDropZone] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [canvasSize, setCanvasSize] = useState<{ w: number; h: number } | null>(null);

  const [remotes, setRemotes] = useState<RemoteProfile[]>([]);
  const [selectedRemoteId, setSelectedRemoteId] = useState<string | null>(null);

  const [showRemoteDropdown, setShowRemoteDropdown] = useState(false);
  const [showAddRemote, setShowAddRemote] = useState(false);
  const [newRemoteName, setNewRemoteName] = useState('');

  const [showAddButton, setShowAddButton] = useState(false);
  const [newButtonLabel, setNewButtonLabel] = useState('');

  const [isLearning, setIsLearning] = useState(false);
  const [isFetching, setIsFetching] = useState(false);

  const [showLearnedModal, setShowLearnedModal] = useState(false);
  const [learnedButtons, setLearnedButtons] = useState<CapturedSignal[]>([]);

  const [tapFlashKey, setTapFlashKey] = useState<string | null>(null);

  const [dragging, setDragging] = useState<{
    active: boolean;
    sourceButtonId: string | null;
    startAbsX: number;
    startAbsY: number;
    startButtonX: number;
    startButtonY: number;
    absX: number;
    absY: number;
    didMove: boolean;
  }>({
    active: false,
    sourceButtonId: null,
    startAbsX: 0,
    startAbsY: 0,
    startButtonX: 0,
    startButtonY: 0,
    absX: 0,
    absY: 0,
    didMove: false,
  });

  const [contextMenu, setContextMenu] = useState<{
    visible: boolean;
    buttonId: string | null;
    x: number;
    y: number;
  }>({ visible: false, buttonId: null, x: 0, y: 0 });

  const [resizeModeButtonId, setResizeModeButtonId] = useState<string | null>(null);

  const [showEditButton, setShowEditButton] = useState(false);
  const [editButtonId, setEditButtonId] = useState<string | null>(null);
  const [editButtonLabel, setEditButtonLabel] = useState('');
  const [editButtonIcon, setEditButtonIcon] = useState<string | null>(null);

  const cycleIndexRef = useRef<Record<string, number>>({});

  const pendingResizeRef = useRef<Record<string, { w: number; h: number }>>({});
  const resizeRafRef = useRef<number | null>(null);

  const resizeSessionRef = useRef<
    | null
    | {
        buttonId: string;
        startPageX: number;
        startPageY: number;
        baseWNorm: number;
        baseHNorm: number;
        canvasW: number;
        canvasH: number;
      }
  >(null);

  const remotesRef = useRef<RemoteProfile[]>([]);
  useEffect(() => {
    remotesRef.current = remotes;
  }, [remotes]);

  const dragSessionRef = useRef<{
    active: boolean;
    sourceButtonId: string | null;
    startAbsX: number;
    startAbsY: number;
    startButtonX: number;
    startButtonY: number;
    didMove: boolean;
  }>({
    active: false,
    sourceButtonId: null,
    startAbsX: 0,
    startAbsY: 0,
    startButtonX: 0,
    startButtonY: 0,
    didMove: false,
  });

  const selectedRemote = useMemo(
    () => remotes.find((r) => r.id === selectedRemoteId) || null,
    [remotes, selectedRemoteId]
  );

  useEffect(() => {
    getAllRemotes().then((list) => {
      const migrated = migrateRemotesLayout(list);
      setRemotes(migrated);
      if (!selectedRemoteId && migrated.length > 0) setSelectedRemoteId(migrated[0].id);
      // Persist migration only if something changed
      if (JSON.stringify(migrated) !== JSON.stringify(list)) saveAllRemotes(migrated);
    });
    warmupResolveBaseUrl(DEFAULT_BASE_URL);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!showLearnedModal) return;
    // Drop zone ölçümü (modal açılınca)
    requestAnimationFrame(() => {
      dropZoneRef.current?.measureInWindow((x, y, w, h) => {
        setDropZone({ x, y, w, h });
      });
    });
  }, [showLearnedModal]);

  function persist(updated: RemoteProfile[]) {
    setRemotes(updated);
    saveAllRemotes(updated);
  }

  function updateButtonMeta(buttonId: string, patch: { label?: string; icon?: string | null }) {
    if (!selectedRemoteId) return;
    const updated = remotesRef.current.map((r) => {
      if (r.id !== selectedRemoteId) return r;
      return {
        ...r,
        buttons: r.buttons.map((b) => (b.id === buttonId ? { ...b, ...patch } : b)),
      };
    });
    persist(updated);
  }

  function openEditButtonModal(buttonId: string) {
    const b = selectedRemote?.buttons.find((x) => x.id === buttonId);
    if (!b) return;
    setEditButtonId(buttonId);
    setEditButtonLabel(b.label ?? '');
    setEditButtonIcon((b as any).icon ?? null);
    setShowEditButton(true);
  }

  function closeEditButtonModal() {
    setShowEditButton(false);
    setEditButtonId(null);
    setEditButtonLabel('');
    setEditButtonIcon(null);
  }

  function saveEditButtonModal() {
    if (!editButtonId) return;
    updateButtonMeta(editButtonId, { label: editButtonLabel.trim() || 'Buton', icon: editButtonIcon });
    closeEditButtonModal();
  }

  function commitRemotes(next?: RemoteProfile[]) {
    saveAllRemotes(next ?? remotesRef.current);
  }

  function clamp01(n: number) {
    if (Number.isNaN(n)) return 0;
    return Math.max(0, Math.min(1, n));
  }

  function migrateRemotesLayout(list: RemoteProfile[]): RemoteProfile[] {
    // Old data had buttons with no x/y/w/h. We assign a simple 3-column grid layout.
    const cols = 3;
    const cellW = 1 / cols;
    const cellH = 0.18; // reasonable default height fraction

    return list.map((r) => {
      let changed = false;
      const buttons = (r.buttons || []).map((b, idx) => {
        const hasLayout =
          typeof (b as any).x === 'number' &&
          typeof (b as any).y === 'number' &&
          typeof (b as any).w === 'number' &&
          typeof (b as any).h === 'number';

        if (hasLayout) return b;
        changed = true;
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        const x = col * cellW + 0.02;
        const y = row * (cellH + 0.04) + 0.02;
        return {
          ...b,
          x: clamp01(x),
          y: clamp01(y),
          w: clamp01(cellW - 0.04),
          h: clamp01(cellH),
        };
      });
      return changed ? { ...r, buttons } : r;
    });
  }

  function normalizeToMacro(signal: any | any[]) {
    if (Array.isArray(signal)) return signal;
    if (!signal || (typeof signal === 'object' && Object.keys(signal).length === 0)) return [];
    return [signal];
  }

  function handleAddRemoteConfirm() {
    const name = newRemoteName.trim();
    if (!name) return;
    const remote: RemoteProfile = { id: uuid(), name, buttons: [] };
    const updated = [...remotes, remote];
    persist(updated);
    setSelectedRemoteId(remote.id);
    setNewRemoteName('');
    setShowAddRemote(false);
  }

  function handleDeleteRemote(id: string) {
    Alert.alert('Kumanda Sil', 'Bu kumanda silinsin mi?', [
      { text: 'İptal', style: 'cancel' },
      {
        text: 'Sil',
        style: 'destructive',
        onPress: () => {
          const updated = remotes.filter((r) => r.id !== id);
          persist(updated);
          if (selectedRemoteId === id) setSelectedRemoteId(updated[0]?.id ?? null);
          setShowRemoteDropdown(false);
        },
      },
    ]);
  }

  function addButtonToSelectedRemote(button: RemoteButton) {
    if (!selectedRemoteId) {
      Alert.alert('Kumanda seç', 'Önce bir kumanda seçmelisin.');
      return;
    }
    const updated = remotes.map((r) =>
      r.id === selectedRemoteId ? { ...r, buttons: [...r.buttons, button] } : r
    );
    persist(updated);
  }

  function removeButtonFromSelectedRemote(buttonId: string) {
    if (!selectedRemoteId) return;
    const updated = remotes.map((r) =>
      r.id === selectedRemoteId ? { ...r, buttons: r.buttons.filter((b) => b.id !== buttonId) } : r
    );
    persist(updated);
  }

  function handleAddManualButtonConfirm() {
    const label = newButtonLabel.trim();
    if (!label) return;
    addButtonToSelectedRemote({ id: uuid(), label, signal: {} });
    setNewButtonLabel('');
    setShowAddButton(false);
  }

  async function handleSendSignal(signal: any) {
    try {
      const s = signal;
      if (!s) return;
      const body = s?.has_raw && Array.isArray(s.raw_data)
        ? { raw_data: s.raw_data, freq: 38 }
        : { protocol_id: s.protocol_id, value: s.value, bits: s.bits };
      const res = await fetchGateway(DEFAULT_BASE_URL, '/ir/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const t = await res.text().catch(() => '');
        Alert.alert('Hata', t || `HTTP ${res.status}`);
        return;
      }
    } catch (e) {
      Alert.alert('Bağlantı hatası', e instanceof Error ? e.message : String(e));
    }
  }

  function getNextMacroSignal(buttonId: string, signal: any | any[]) {
    const macro = normalizeToMacro(signal);
    if (macro.length === 0) return null;
    const current = cycleIndexRef.current[buttonId] ?? 0;
    const idx = ((current % macro.length) + macro.length) % macro.length;
    const next = macro[idx];
    cycleIndexRef.current[buttonId] = (idx + 1) % macro.length;
    return next;
  }

  function handleTapRemoteButton(buttonId: string) {
    const button = selectedRemote?.buttons.find((b) => b.id === buttonId);
    if (!button) return;
    const next = getNextMacroSignal(buttonId, button.signal);
    if (next) handleSendSignal(next);
  }

  async function handleLearn() {
    setIsLearning(true);
    try {
      const res = await fetchGateway(DEFAULT_BASE_URL, '/ir/learn', { method: 'GET' });
      const text = await res.text().catch(() => '');
      if (!res.ok) {
        Alert.alert('Hata', text || `HTTP ${res.status}`);
        return;
      }
    } catch (e) {
      Alert.alert('Bağlantı hatası', e instanceof Error ? e.message : String(e));
    } finally {
      setIsLearning(false);
    }
  }

  async function handleGetButtonList() {
    setIsFetching(true);
    try {
      const res = await fetchGateway(DEFAULT_BASE_URL, '/ir/data', { method: 'GET' });
      const text = await res.text().catch(() => '');
      let json: unknown = [];
      try {
        json = text ? JSON.parse(text) : [];
      } catch {
        json = [];
      }
      const list = Array.isArray(json) ? (json as CapturedSignal[]) : [];
      setLearnedButtons(list);
      setShowLearnedModal(true);
    } catch (e) {
      setLearnedButtons([]);
      setShowLearnedModal(true);
      Alert.alert('Bağlantı hatası', e instanceof Error ? e.message : String(e));
    } finally {
      setIsFetching(false);
    }
  }

  function openAddFromLearned(signal: CapturedSignal) {
    if (!selectedRemoteId) {
      Alert.alert('Kumanda seç', 'Önce bir kumanda seçmelisin.');
      return;
    }
    addButtonToSelectedRemote({ id: uuid(), label: defaultLabelForSignal(signal), signal });
  }

  function getButtonRectPx(button: RemoteButton) {
    if (!canvasSize || !dropZone) return null;
    const x = clamp01(button.x ?? 0) * canvasSize.w;
    const y = clamp01(button.y ?? 0) * canvasSize.h;
    const w = clamp01(button.w ?? 0.25) * canvasSize.w;
    const h = clamp01(button.h ?? 0.16) * canvasSize.h;
    return { x: dropZone.x + x, y: dropZone.y + y, w, h };
  }

  function closeContextMenuIfButton(buttonId: string) {
    setContextMenu((prev) =>
      prev.visible && prev.buttonId === buttonId
        ? { visible: false, buttonId: null, x: 0, y: 0 }
        : prev
    );
  }

  function findButtonAtAbsPoint(absX: number, absY: number, excludeId: string | null) {
    if (!selectedRemote) return null;
    for (const b of selectedRemote.buttons) {
      if (excludeId && b.id === excludeId) continue;
      const r = getButtonRectPx(b);
      if (!r) continue;
      if (absX >= r.x && absX <= r.x + r.w && absY >= r.y && absY <= r.y + r.h) return b.id;
    }
    return null;
  }

  function getMergeTargetForSource(sourceId: string) {
    if (!selectedRemote) return null;
    const source = selectedRemote.buttons.find((b) => b.id === sourceId);
    if (!source) return null;
    const srcRect = getButtonRectPx(source);
    if (!srcRect) return null;

    const cx = srcRect.x + srcRect.w / 2;
    const cy = srcRect.y + srcRect.h / 2;

    let best: { id: string; dist2: number } | null = null;
    for (const target of selectedRemote.buttons) {
      if (target.id === sourceId) continue;
      const tr = getButtonRectPx(target);
      if (!tr) continue;

      // Target central 20% area (i.e., 40%..60% on each axis)
      const minX = tr.x + tr.w * 0.4;
      const maxX = tr.x + tr.w * 0.6;
      const minY = tr.y + tr.h * 0.4;
      const maxY = tr.y + tr.h * 0.6;

      if (cx >= minX && cx <= maxX && cy >= minY && cy <= maxY) {
        const tcx = tr.x + tr.w / 2;
        const tcy = tr.y + tr.h / 2;
        const d2 = (cx - tcx) * (cx - tcx) + (cy - tcy) * (cy - tcy);
        if (!best || d2 < best.dist2) best = { id: target.id, dist2: d2 };
      }
    }

    return best?.id ?? null;
  }

  function getMergeTargetForGesture(absX: number, absY: number, sourceId: string) {
    // Primary rule (as requested): if finger is inside another button at release => merge.
    const byFinger = findButtonAtAbsPoint(absX, absY, sourceId);
    if (byFinger) return byFinger;
    // Fallback: if layouts overlap but finger isn't strictly inside (rare), use center-20% rule.
    return getMergeTargetForSource(sourceId);
  }

  function openContextMenuForButton(buttonId: string) {
    const button = selectedRemote?.buttons.find((b) => b.id === buttonId);
    if (!button) return;
    const rect = getButtonRectPx(button);
    if (!rect) return;
    // Place menu to the right of the button, vertically centered
    setContextMenu({
      visible: true,
      buttonId,
      x: rect.x + rect.w + 8,
      y: rect.y + rect.h / 2,
    });
  }

  function closeContextMenu() {
    setContextMenu({ visible: false, buttonId: null, x: 0, y: 0 });
  }

  function startRemoteButtonDrag(buttonId: string, absX: number, absY: number) {
    const button = selectedRemote?.buttons.find((b) => b.id === buttonId);
    if (!button) return;
    openContextMenuForButton(buttonId);

    dragSessionRef.current = {
      active: true,
      sourceButtonId: buttonId,
      startAbsX: absX,
      startAbsY: absY,
      startButtonX: clamp01(button.x ?? 0),
      startButtonY: clamp01(button.y ?? 0),
      didMove: false,
    };

    setDragging({
      active: true,
      sourceButtonId: buttonId,
      startAbsX: absX,
      startAbsY: absY,
      startButtonX: clamp01(button.x ?? 0),
      startButtonY: clamp01(button.y ?? 0),
      absX,
      absY,
      didMove: false,
    });
  }

  function updateRemoteButtonDrag(absX: number, absY: number) {
    const MOVE_THRESHOLD_PX = 18;

    const session = dragSessionRef.current;
    if (session.active && session.sourceButtonId && canvasSize && dropZone) {
      const dx = absX - session.startAbsX;
      const dy = absY - session.startAbsY;
      const movedNow = dx * dx + dy * dy > MOVE_THRESHOLD_PX * MOVE_THRESHOLD_PX;

      if (movedNow && !session.didMove) {
        session.didMove = true;
        closeContextMenuIfButton(session.sourceButtonId);
      }

      if (session.didMove) {
        const nx = clamp01(session.startButtonX + dx / canvasSize.w);
        const ny = clamp01(session.startButtonY + dy / canvasSize.h);
        moveButtonInMemory(session.sourceButtonId, nx, ny);
      }
    }

    setDragging((prev) => {
      if (!prev.active || !prev.sourceButtonId) return prev;
      if (!canvasSize || !dropZone) return { ...prev, absX, absY };

      const dx = absX - prev.startAbsX;
      const dy = absY - prev.startAbsY;
      const moved = prev.didMove || dx * dx + dy * dy > MOVE_THRESHOLD_PX * MOVE_THRESHOLD_PX;

      // Only close the menu once we *actually* start dragging
      if (moved && !prev.didMove) closeContextMenuIfButton(prev.sourceButtonId);

      if (moved) {
        const nx = clamp01(prev.startButtonX + dx / canvasSize.w);
        const ny = clamp01(prev.startButtonY + dy / canvasSize.h);
        // move is handled via dragSessionRef path (above) to avoid relying on setState timing
      }

      return { ...prev, absX, absY, didMove: moved };
    });
  }

  function finishRemoteButtonDrag(buttonId: string, absX: number, absY: number) {
    const session = dragSessionRef.current;
    const didMove = session.active && session.sourceButtonId === buttonId && session.didMove;

    dragSessionRef.current = {
      active: false,
      sourceButtonId: null,
      startAbsX: 0,
      startAbsY: 0,
      startButtonX: 0,
      startButtonY: 0,
      didMove: false,
    };

    setDragging({
      active: false,
      sourceButtonId: null,
      startAbsX: 0,
      startAbsY: 0,
      startButtonX: 0,
      startButtonY: 0,
      absX: 0,
      absY: 0,
      didMove: false,
    });
    if (!didMove) {
      // Long-press without dragging: keep menu open
      return;
    }
    closeContextMenu();
    const targetId = getMergeTargetForGesture(absX, absY, buttonId);
    if (targetId) {
      mergeButtons(buttonId, targetId);
    }
    commitRemotes();
  }

  function cancelRemoteButtonDrag() {
    dragSessionRef.current = {
      active: false,
      sourceButtonId: null,
      startAbsX: 0,
      startAbsY: 0,
      startButtonX: 0,
      startButtonY: 0,
      didMove: false,
    };
    setDragging({
      active: false,
      sourceButtonId: null,
      startAbsX: 0,
      startAbsY: 0,
      startButtonX: 0,
      startButtonY: 0,
      absX: 0,
      absY: 0,
      didMove: false,
    });
  }

  function moveButtonInMemory(buttonId: string, x: number, y: number) {
    if (!selectedRemoteId) return;
    setRemotes((prev) =>
      prev.map((r) => {
        if (r.id !== selectedRemoteId) return r;
        return {
          ...r,
          buttons: r.buttons.map((b) => (b.id === buttonId ? { ...b, x: clamp01(x), y: clamp01(y) } : b)),
        };
      })
    );
  }

  function resizeButtonInMemory(buttonId: string, w: number, h: number) {
    if (!selectedRemoteId) return;
    setRemotes((prev) =>
      prev.map((r) => {
        if (r.id !== selectedRemoteId) return r;
        return {
          ...r,
          buttons: r.buttons.map((b) => (b.id === buttonId ? { ...b, w: clamp01(w), h: clamp01(h) } : b)),
        };
      })
    );
  }

  function flushQueuedResize() {
    resizeRafRef.current = null;
    const queued = pendingResizeRef.current;
    pendingResizeRef.current = {};
    const entries = Object.entries(queued);
    if (entries.length === 0) return;

    if (!selectedRemoteId) return;
    setRemotes((prev) =>
      prev.map((r) => {
        if (r.id !== selectedRemoteId) return r;
        return {
          ...r,
          buttons: r.buttons.map((b) => {
            const upd = queued[b.id];
            return upd ? { ...b, w: clamp01(upd.w), h: clamp01(upd.h) } : b;
          }),
        };
      })
    );
  }

  function queueResize(buttonId: string, w: number, h: number) {
    pendingResizeRef.current[buttonId] = { w, h };
    if (resizeRafRef.current != null) return;
    // Schedule at most one React update per frame
    resizeRafRef.current = requestAnimationFrame(() => {
      flushQueuedResize();
    });
  }

  // Resize base sizes are stored in gesture worklet context (ctx) to avoid
  // mutating JS objects that have been serialized into a worklet.

  function mergeButtons(sourceId: string, targetId: string) {
    if (!selectedRemoteId) return;
    const remote = remotesRef.current.find((r) => r.id === selectedRemoteId);
    if (!remote) return;
    const source = remote.buttons.find((b) => b.id === sourceId);
    const target = remote.buttons.find((b) => b.id === targetId);
    if (!source || !target) return;

    const merged = [...normalizeToMacro(target.signal), ...normalizeToMacro(source.signal)];
    const updated = remotesRef.current.map((r) => {
      if (r.id !== selectedRemoteId) return r;
      return {
        ...r,
        buttons: r.buttons
          .map((b) => (b.id === targetId ? { ...b, signal: merged } : b))
          .filter((b) => b.id !== sourceId),
      };
    });
    persist(updated);
  }

  function flashTap(key: string) {
    setTapFlashKey(key);
    setTimeout(() => {
      setTapFlashKey((prev) => (prev === key ? null : prev));
    }, 140);
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <View style={styles.container}>
      {/* Üst bar: Kumanda seçici + ekle */}
      <View style={styles.topBar}>
        <View style={styles.dropdownContainer}>
          <TouchableOpacity style={styles.dropdown} onPress={() => setShowRemoteDropdown(true)}>
            <Text style={styles.dropdownText}>
              {selectedRemote ? selectedRemote.name : 'Kumanda seç'}
            </Text>
            <Ionicons name="chevron-down" size={20} color="#333" />
          </TouchableOpacity>
          <TouchableOpacity style={styles.addRemoteBtn} onPress={() => setShowAddRemote(true)}>
            <Ionicons name="add-circle-outline" size={24} color="#007AFF" />
          </TouchableOpacity>
        </View>
      </View>

      {/* Kumanda seçici dropdown modal */}
      <Modal visible={showRemoteDropdown} transparent animationType="fade">
        <Pressable style={styles.modalBg} onPress={() => setShowRemoteDropdown(false)}>
          <View style={[styles.modalCard, { minWidth: 200, padding: 0 }]}> 
            <ScrollView>
              {remotes.map((r) => (
                <View key={r.id} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 8 }}>
                  <Pressable style={{ flex: 1, padding: 8 }} onPress={() => handleSelectRemote(r.id)}>
                    <Text style={{ fontSize: 16 }}>{r.name}</Text>
                  </Pressable>
                  <Pressable onPress={() => handleDeleteRemote(r.id)}>
                    <Ionicons name="trash-outline" size={20} color="#d00" />
                  </Pressable>
                </View>
              ))}
            </ScrollView>
          </View>
        </Pressable>
      </Modal>

      {/* Kumanda butonları grid (drop zone) */}
      <View
        ref={dropZoneRef}
        style={styles.buttonGrid}
        onLayout={() => {
          // Measure canvas global bounds for absolute gesture coords
          requestAnimationFrame(() => {
            dropZoneRef.current?.measureInWindow((x, y, w, h) => {
              setDropZone({ x, y, w, h });
              setCanvasSize({ w, h });
            });
          });
        }}
      >
        {selectedRemote && selectedRemote.buttons.length > 0 && canvasSize ? (
          <View style={{ flex: 1 }}>
            {/* Close menu / resize mode when tapping empty space */}
            <Pressable
              style={StyleSheet.absoluteFillObject}
              onPress={() => {
                closeContextMenu();
                setResizeModeButtonId(null);
              }}
            />

            {selectedRemote.buttons.map((item) => {
              const x = clamp01(item.x ?? 0) * canvasSize.w;
              const y = clamp01(item.y ?? 0) * canvasSize.h;
              const w = Math.max(56, clamp01(item.w ?? 0.28) * canvasSize.w);
              const h = Math.max(44, clamp01(item.h ?? 0.16) * canvasSize.h);
              const canvasW = canvasSize.w;
              const canvasH = canvasSize.h;

              const baseWNorm = Math.max(0, Math.min(1, typeof item.w === 'number' ? item.w : 0.28));
              const baseHNorm = Math.max(0, Math.min(1, typeof item.h === 'number' ? item.h : 0.16));

              const isBeingDragged = dragging.active && dragging.sourceButtonId === item.id && dragging.didMove;
              const isDropTarget =
                dragging.active &&
                dragging.didMove &&
                dragging.sourceButtonId !== item.id &&
                (dragging.sourceButtonId
                  ? getMergeTargetForGesture(dragging.absX, dragging.absY, dragging.sourceButtonId) === item.id
                  : false);

              const showResizeHandle = resizeModeButtonId === item.id;

              return (
                <View
                  key={item.id}
                  style={{
                    position: 'absolute',
                    left: x,
                    top: y,
                    width: w,
                    height: h,
                  }}
                >
                  {showResizeHandle ? (
                    // Resize mode: remove outer gestures to avoid nested-gesture crashes on Android.
                    <View
                      style={[
                        styles.remoteBtn,
                        { width: '100%', height: '100%' },
                        isBeingDragged && { opacity: 0.65 },
                        isDropTarget && { opacity: 0.9 },
                      ]}
                    >
                      <Text style={styles.remoteBtnText} numberOfLines={2}>{item.label}</Text>
                      <View style={styles.resizeHandleWrap}>
                        <View
                          style={styles.resizeHandleHit}
                          onStartShouldSetResponder={() => true}
                          onMoveShouldSetResponder={() => true}
                          onResponderGrant={(e) => {
                            resizeSessionRef.current = {
                              buttonId: item.id,
                              startPageX: e.nativeEvent.pageX,
                              startPageY: e.nativeEvent.pageY,
                              baseWNorm,
                              baseHNorm,
                              canvasW,
                              canvasH,
                            };
                          }}
                          onResponderMove={(e) => {
                            const session = resizeSessionRef.current;
                            if (!session || session.buttonId !== item.id) return;
                            const dx = e.nativeEvent.pageX - session.startPageX;
                            const dy = e.nativeEvent.pageY - session.startPageY;
                            const nw = Math.max(0, Math.min(1, session.baseWNorm + dx / session.canvasW));
                            const nh = Math.max(0, Math.min(1, session.baseHNorm + dy / session.canvasH));
                            queueResize(item.id, Math.max(nw, 0.12), Math.max(nh, 0.1));
                          }}
                          onResponderRelease={() => {
                            resizeSessionRef.current = null;
                            flushQueuedResize();
                            commitRemotes();
                          }}
                          onResponderTerminate={() => {
                            resizeSessionRef.current = null;
                            flushQueuedResize();
                            commitRemotes();
                          }}
                        >
                          <View style={styles.resizeHandle}>
                            <Ionicons name="expand-outline" size={18} color="#fff" />
                          </View>
                        </View>
                      </View>
                    </View>
                  ) : (
                    (() => {
                      const dragGesture = Gesture.Pan()
                        .activateAfterLongPress(350)
                        .onStart((e) => {
                          runOnJS(startRemoteButtonDrag)(item.id, e.absoluteX, e.absoluteY);
                        })
                        .onUpdate((e) => {
                          runOnJS(updateRemoteButtonDrag)(e.absoluteX, e.absoluteY);
                        })
                        .onEnd((e) => {
                          runOnJS(finishRemoteButtonDrag)(item.id, e.absoluteX, e.absoluteY);
                        })
                        .onFinalize(() => {
                          runOnJS(cancelRemoteButtonDrag)();
                        });

                      const tapGesture = Gesture.Tap().onEnd((_e, success) => {
                        if (!success) return;
                        runOnJS(handleTapRemoteButton)(item.id);
                      });

                      const combined = Gesture.Race(dragGesture, tapGesture);

                      return (
                        <GestureDetector gesture={combined}>
                          <View
                            style={[
                              styles.remoteBtn,
                              { width: '100%', height: '100%' },
                              isBeingDragged && { opacity: 0.65 },
                              isDropTarget && { opacity: 0.9 },
                            ]}
                          >
                            {item.icon ? (
                              <Ionicons name={item.icon as any} size={22} color="#333" />
                            ) : null}
                            <Text style={styles.remoteBtnText} numberOfLines={2}>{item.label}</Text>
                          </View>
                        </GestureDetector>
                      );
                    })()
                  )}
                </View>
              );
            })}

            {/* Bubble context menu */}
            {contextMenu.visible && contextMenu.buttonId ? (
              <View
                style={[
                  styles.bubbleMenu,
                  {
                    left: Math.min(contextMenu.x, (dropZone?.x ?? 0) + (dropZone?.w ?? 0) - 140),
                    top: Math.max((dropZone?.y ?? 0) + 8, contextMenu.y - 86),
                  },
                ]}
              >
                <Pressable
                  style={styles.bubbleItem}
                  onPress={() => {
                    const id = contextMenu.buttonId!;
                    closeContextMenu();
                    openEditButtonModal(id);
                  }}
                >
                  <Text style={styles.bubbleText}>Düzenle</Text>
                </Pressable>
                <Pressable
                  style={styles.bubbleItem}
                  onPress={() => {
                    const id = contextMenu.buttonId!;
                    closeContextMenu();
                    removeButtonFromSelectedRemote(id);
                  }}
                >
                  <Text style={styles.bubbleText}>Sil</Text>
                </Pressable>
                <Pressable
                  style={styles.bubbleItem}
                  onPress={() => {
                    const id = contextMenu.buttonId!;
                    const b = selectedRemote?.buttons.find((x) => x.id === id);
                    if (!b) return;
                    const macro = normalizeToMacro(b.signal);
                    const macroLen = macro.length;
                    closeContextMenu();
                    const lines = macro.slice(0, 8).map((s, idx) => `${idx + 1}. ${describeSignal(s)}`);
                    const more = macroLen > 8 ? `\n+${macroLen - 8} daha...` : '';
                    Alert.alert('İncele', `${b.label}\nİçerik (${macroLen}):\n${lines.join('\n')}${more}`);
                  }}
                >
                  <Text style={styles.bubbleText}>İncele</Text>
                </Pressable>
                <Pressable
                  style={styles.bubbleItem}
                  onPress={() => {
                    const id = contextMenu.buttonId!;
                    closeContextMenu();
                    setResizeModeButtonId(id);
                  }}
                >
                  <Text style={styles.bubbleText}>Boyutlandır</Text>
                </Pressable>
                <Pressable
                  style={styles.bubbleItem}
                  onPress={() => {
                    closeContextMenu();
                    setResizeModeButtonId(null);
                  }}
                >
                  <Text style={styles.bubbleText}>İptal</Text>
                </Pressable>
              </View>
            ) : null}
          </View>
        ) : (
          <Text style={{ opacity: 0.6, textAlign: 'center' }}>Henüz buton yok</Text>
        )}
      </View>

      {/* Sağ altta + ile buton ekle */}
      <TouchableOpacity style={styles.fab} onPress={() => setShowAddButton(true)}>
        <Ionicons name="add" size={32} color="#fff" />
      </TouchableOpacity>

      {/* Alt bar: Learn ve Get Button List */}
      <View style={styles.bottomBar}>
        <Pressable style={styles.actionBtn} onPress={handleLearn} disabled={isLearning}>
          <Text style={styles.actionBtnText}>{isLearning ? 'Bekleyin...' : 'Learn'}</Text>
        </Pressable>
        <Pressable style={styles.actionBtn} onPress={handleGetButtonList} disabled={isFetching}>
          <Text style={styles.actionBtnText}>{isFetching ? '...' : 'Get Button List'}</Text>
        </Pressable>
      </View>

      {/* Yakalanan tuşlar: alttan açılan sheet */}
      <Modal visible={showLearnedModal} transparent animationType="fade">
        {/* NOTE: RN Modal renders in a separate root on Android; wrap with GestureHandlerRootView so RNGH gestures work. */}
        <GestureHandlerRootView style={{ flex: 1 }}>
          <View style={styles.sheetOverlay}>
            <Pressable style={StyleSheet.absoluteFillObject} onPress={() => setShowLearnedModal(false)} />
            <View style={styles.sheet}>
            <View style={styles.sheetHeader}>
              <Text style={{ fontWeight: 'bold', fontSize: 16 }}>Yakalanan Tuşlar</Text>
              <Text style={{ fontSize: 12, opacity: 0.6 }}>Tıkla: test · Basılı tutup yukarı sürükle: ekle</Text>
            </View>

            <ScrollView style={{ maxHeight: 320 }} scrollEnabled={!dragging.active}>
              {learnedButtons.length === 0 && <Text style={{ padding: 12 }}>Henüz tuş yok</Text>}
              {learnedButtons.map((btn, i) => (
                (() => {
                  const key = `${i}:${btn.protocol_id}:${btn.value}:${btn.bits}:${btn.has_raw ? 'raw' : 'std'}`;

                  const longPressAdd = Gesture.LongPress()
                    .minDuration(1000)
                    .onStart(() => {
                      runOnJS(openAddFromLearned)(btn);
                    });

                  const tapGesture = Gesture.Tap().onEnd((_e, success) => {
                    if (!success) return;
                    runOnJS(flashTap)(key);
                    runOnJS(handleSendSignal)(btn);
                  });

                  // Tap => send to ESP
                  // 1s long-press => add to remote immediately (no drag/release needed)
                  const combined = Gesture.Race(longPressAdd, tapGesture);

                  const flashing = tapFlashKey === key;

                  return (
                    <GestureDetector key={key} gesture={combined}>
                      <View style={[styles.learnedRow, flashing && styles.learnedRowPressed]}>
                        <Text style={{ fontWeight: 'bold' }}>{btn.protocol || 'UNKNOWN'} {btn.has_raw ? 'RAW' : ''} {btn.bits ? `(${btn.bits} bit)` : ''}</Text>
                        {btn.has_raw && btn.raw_data ? (
                          <Text style={styles.learnedSub}>RAW: {btn.raw_data.slice(0, 8).join(', ')}{btn.raw_data.length > 8 ? ', ...' : ''}</Text>
                        ) : (
                          <Text style={styles.learnedSub}>Value: {btn.value}</Text>
                        )}
                      </View>
                    </GestureDetector>
                  );
                })()
              ))}
            </ScrollView>

            <View style={{ flexDirection: 'row', gap: 12, padding: 12 }}>
              <Pressable style={styles.modalBtn} onPress={() => setShowLearnedModal(false)}>
                <Text>Kapat</Text>
              </Pressable>
            </View>
            </View>
          </View>
        </GestureHandlerRootView>
      </Modal>

      {/* Drag overlay (optional hint while moving) */}
      {dragging.active && dragging.sourceButtonId && dragging.didMove ? (
        <View
          pointerEvents="none"
          style={[
            styles.dragOverlay,
            {
              left: dragging.absX - 60,
              top: dragging.absY - 25,
              borderColor: getMergeTargetForGesture(dragging.absX, dragging.absY, dragging.sourceButtonId) ? '#007AFF' : '#ddd',
            },
          ]}
        >
          <Text style={{ fontWeight: 'bold' }}>
            {selectedRemote?.buttons.find((b) => b.id === dragging.sourceButtonId)?.label ?? 'Buton'}
          </Text>
        </View>
      ) : null}

      {/* Button edit modal (label + icon) */}
      <Modal visible={showEditButton} transparent animationType="fade">
        <View style={styles.modalBg}>
          <View style={styles.modalCard}>
            <Text style={{ fontWeight: 'bold', fontSize: 16, marginBottom: 8 }}>Buton Düzenle</Text>
            <TextInput
              value={editButtonLabel}
              onChangeText={setEditButtonLabel}
              placeholder="Buton adı"
              style={styles.input}
              autoFocus
            />

            <Text style={{ marginTop: 12, marginBottom: 6, fontWeight: '600' }}>İkon</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
              <Pressable
                onPress={() => setEditButtonIcon(null)}
                style={{
                  width: 46,
                  height: 46,
                  borderRadius: 10,
                  borderWidth: 1,
                  borderColor: editButtonIcon == null ? '#007AFF' : '#ddd',
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: '#f2f2f2',
                }}
              >
                <Text style={{ fontSize: 12, fontWeight: '600' }}>Yok</Text>
              </Pressable>
              {ICON_CHOICES.map((ic) => (
                <Pressable
                  key={`${ic.label}:${ic.name}`}
                  onPress={() => setEditButtonIcon(ic.name)}
                  style={{
                    width: 46,
                    height: 46,
                    borderRadius: 10,
                    borderWidth: 1,
                    borderColor: editButtonIcon === ic.name ? '#007AFF' : '#ddd',
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: '#f2f2f2',
                  }}
                >
                  <Ionicons name={ic.name as any} size={22} color="#333" />
                </Pressable>
              ))}
            </View>

            <View style={{ flexDirection: 'row', gap: 12, marginTop: 14 }}>
              <Pressable style={styles.modalBtn} onPress={closeEditButtonModal}>
                <Text>İptal</Text>
              </Pressable>
              <Pressable style={styles.modalBtn} onPress={saveEditButtonModal}>
                <Text>Kaydet</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Kumanda ekleme modalı */}
      <Modal visible={showAddRemote} transparent animationType="fade">
        <View style={styles.modalBg}>
          <View style={styles.modalCard}>
            <Text style={{ fontWeight: 'bold', fontSize: 16, marginBottom: 8 }}>Kumanda Adı</Text>
            <TextInput
              value={newRemoteName}
              onChangeText={setNewRemoteName}
              placeholder="Örn: Salon TV"
              style={styles.input}
              autoFocus
            />
            <View style={{ flexDirection: 'row', gap: 12, marginTop: 12 }}>
              <Pressable style={styles.modalBtn} onPress={() => setShowAddRemote(false)}>
                <Text>İptal</Text>
              </Pressable>
              <Pressable style={styles.modalBtn} onPress={handleAddRemoteConfirm}>
                <Text>Ekle</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Buton ekleme modalı */}
      <Modal visible={showAddButton} transparent animationType="fade">
        <View style={styles.modalBg}>
          <View style={styles.modalCard}>
            <Text style={{ fontWeight: 'bold', fontSize: 16, marginBottom: 8 }}>Buton Adı</Text>
            <TextInput
              value={newButtonLabel}
              onChangeText={setNewButtonLabel}
              placeholder="Örn: Power"
              style={styles.input}
              autoFocus
            />
            <View style={{ flexDirection: 'row', gap: 12, marginTop: 12 }}>
              <Pressable style={styles.modalBtn} onPress={() => setShowAddButton(false)}>
                <Text>İptal</Text>
              </Pressable>
              <Pressable style={styles.modalBtn} onPress={handleAddManualButtonConfirm}>
                <Text>Ekle</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
      </View>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  topBar: { flexDirection: 'row', alignItems: 'center', padding: 12, borderBottomWidth: 1, borderColor: '#eee' },
  dropdownContainer: { flexDirection: 'row', alignItems: 'center', flex: 1 },
  dropdown: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 8, borderWidth: 1, borderColor: '#ddd', borderRadius: 8, flex: 1 },
  dropdownText: { fontSize: 16, flex: 1 },
  addRemoteBtn: { marginLeft: 8 },
  buttonGrid: { flex: 1, padding: 16, justifyContent: 'center' },
  remoteBtn: { minWidth: 80, minHeight: 60, backgroundColor: '#f2f2f2', borderRadius: 12, alignItems: 'center', justifyContent: 'center', margin: 4, gap: 6 },
  remoteBtnText: { fontSize: 16, fontWeight: 'bold', textAlign: 'center' },

  bubbleMenu: {
    position: 'absolute',
    width: 132,
    backgroundColor: '#fff',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#ddd',
    paddingVertical: 6,
    overflow: 'hidden',
    elevation: 6,
  },
  bubbleItem: {
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  bubbleText: {
    fontSize: 14,
    fontWeight: '600',
  },

  resizeHandleWrap: {
    position: 'absolute',
    right: 6,
    bottom: 6,
  },
  resizeHandleHit: {
    width: 34,
    height: 34,
    alignItems: 'flex-end',
    justifyContent: 'flex-end',
  },
  resizeHandle: {
    width: 24,
    height: 24,
    borderRadius: 6,
    backgroundColor: '#007AFF',
    opacity: 0.9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fab: { position: 'absolute', right: 24, bottom: 90, backgroundColor: '#007AFF', borderRadius: 32, width: 56, height: 56, alignItems: 'center', justifyContent: 'center', elevation: 4 },
  bottomBar: { flexDirection: 'row', justifyContent: 'space-around', alignItems: 'center', padding: 12, borderTopWidth: 1, borderColor: '#eee', backgroundColor: '#fafafa' },
  actionBtn: { backgroundColor: '#007AFF', borderRadius: 10, paddingVertical: 10, paddingHorizontal: 18 },
  actionBtnText: { color: '#fff', fontWeight: 'bold', fontSize: 16 },
  modalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.2)', justifyContent: 'center', alignItems: 'center' },
  modalCard: { backgroundColor: '#fff', borderRadius: 12, padding: 20, minWidth: 260, elevation: 6 },
  input: { borderWidth: 1, borderColor: '#ddd', borderRadius: 8, padding: 10, fontSize: 16 },
  modalBtn: { flex: 1, alignItems: 'center', padding: 10, borderRadius: 8, backgroundColor: '#f2f2f2' },
  sheetOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.15)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: '#fff', borderTopLeftRadius: 16, borderTopRightRadius: 16, overflow: 'hidden' },
  sheetHeader: { padding: 12, borderBottomWidth: 1, borderColor: '#eee', gap: 4 },
  learnedRow: { padding: 12, borderBottomWidth: 1, borderColor: '#f0f0f0' },
  learnedRowPressed: { backgroundColor: '#f2f2f2' },
  learnedSub: { fontSize: 12, opacity: 0.7, marginTop: 4 },
  dragOverlay: { position: 'absolute', backgroundColor: '#fff', borderWidth: 2, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8, elevation: 6 },
});
