import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
} from 'react';
import {AlertTriangle, Trash2} from 'lucide-react';
import {
  AudioPreviewModal,
  type AudioPreviewConfirmPayload,
} from './components/AudioPreviewModal';
import {BottomToolDock} from './components/BottomToolDock';
import {ExportModal} from './components/ExportModal';
import {Header, type ProjectSaveStatus} from './components/Header';
import {PlaybackControlStrip} from './components/PlaybackControlStrip';
import {PreviewCanvasPlayer} from './components/PreviewCanvasPlayer';
import {TimelinePanel} from './components/TimelinePanel';
import {
  DEFAULT_AUDIO_EFFECTS,
  DEFAULT_BG_REMOVAL,
  DEFAULT_MOTION_TRANSFORM,
  type AIStudioCaption,
  type AspectRatioPreset,
  type AudioAsset,
  type AudioSettings,
  type BackgroundRemovalConfig,
  type BeatSyncAnalysis,
  type BottomToolId,
  type BuiltInSfxKind,
  type ClipTransition,
  type FilterPreset,
  type MediaAsset,
  type MotionTransform,
  type OverlayLayerItem,
  type SelectedTimelineItem,
  type StickerKind,
  type TextOverlayItem,
  type TimelineAudioClip,
  type TimelineEffectItem,
  type TimelineEffectType,
  type TimelineVideoClip,
  type VideoFilters,
  type VideoFitMode,
} from './types/editor';
import {clearMaskCache} from './utils/backgroundRemover';
import {extractAudioWavFromVideoUrl} from './utils/audioTools';
import {analyzeAudioClipBeats} from './utils/beatAnalyzer';
import {
  clearRendererScratchPools,
  FILTER_PRESET_VALUES,
  pruneRendererScratchPools,
} from './utils/canvasRenderer';
import {
  clearFx34ScratchPools,
  pruneFx34ScratchPool,
} from './utils/fx34Renderer';
import {
  getEffectCatalogEntry,
  JIT_LOGO_URL,
  WATERMARK_CORNER_POSITIONS,
  type WatermarkCorner,
} from './utils/effectCatalog';
import {exportEditedVideo} from './utils/exportVideo';
import {
  clearProjectFromIndexedDB,
  hasPersistableProjectContent,
  loadProjectFromIndexedDB,
  saveProjectToIndexedDB,
  type PersistedProjectState,
} from './utils/projectStorage';
import {
  BUILT_IN_SFX_LIST,
  generateBuiltInSfxAsset,
} from './utils/soundEffects';
import {getStickerDefinition} from './utils/stickerRenderer';
import {
  computeTotalTimelineDuration,
  computeVideoTimelineSegments,
  extractAudioDuration,
  resolveSegmentSourceTime,
  resolveVideoStateAtTime,
} from './utils/timelineMath';
import {
  extractImageMetadata,
  extractVideoMetadata,
} from './utils/videoThumbnail';

const SUPPORTED_VIDEO_EXT = ['.mp4', '.webm', '.mov', '.m4v', '.ogg'];
const SUPPORTED_VIDEO_MIME = new Set([
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'video/x-m4v',
  'video/ogg',
]);
const SUPPORTED_IMAGE_EXT = [
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
  '.avif',
  '.bmp',
];
const SUPPORTED_IMAGE_MIME = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'image/avif',
  'image/bmp',
]);
const SUPPORTED_AUDIO_EXT = ['.mp3', '.wav', '.m4a', '.aac', '.ogg'];
const SUPPORTED_AUDIO_MIME = new Set([
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/x-wav',
  'audio/wave',
  'audio/mp4',
  'audio/m4a',
  'audio/x-m4a',
  'audio/aac',
  'audio/x-aac',
  'audio/ogg',
  'audio/vorbis',
]);

function isSupportedVideo(file: File): boolean {
  const mime = file.type.toLowerCase();
  if (mime.startsWith('video/') || SUPPORTED_VIDEO_MIME.has(mime)) return true;
  const lower = file.name.toLowerCase();
  return SUPPORTED_VIDEO_EXT.some((ext) => lower.endsWith(ext));
}

function isSupportedImage(file: File): boolean {
  const mime = file.type.toLowerCase();
  if (mime.startsWith('image/') || SUPPORTED_IMAGE_MIME.has(mime)) return true;
  const lower = file.name.toLowerCase();
  return SUPPORTED_IMAGE_EXT.some((ext) => lower.endsWith(ext));
}

function isSupportedAudio(file: File): boolean {
  const mime = file.type.toLowerCase();
  if (mime.startsWith('audio/') || SUPPORTED_AUDIO_MIME.has(mime)) return true;
  const lower = file.name.toLowerCase();
  return SUPPORTED_AUDIO_EXT.some((ext) => lower.endsWith(ext));
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

type PendingInsertTarget =
  | {mode: 'end'}
  | {mode: 'library'}
  | {mode: 'pip'}
  | {mode: 'at-index'; index: number}
  | {mode: 'playhead'; time: number};

const DEFAULT_FILTERS: VideoFilters = {
  brightness: 100,
  contrast: 100,
  saturation: 100,
  blur: 0,
  hueRotate: 0,
  vignette: 0,
  sharpen: 0,
  faceGlow: 0,
  preset: 'none',
};

const DEFAULT_AUDIO_SETTINGS: AudioSettings = {
  videoVolume: 1,
  videoMuted: false,
  musicVolume: 0.7,
  musicMuted: false,
  voiceoverVolume: 1,
  voiceoverMuted: false,
  autoDuckingEnabled: true,
  playbackSpeed: 1,
  effects: {...DEFAULT_AUDIO_EFFECTS},
};

const DEFAULT_TRANSITION: ClipTransition = {
  type: 'none',
  duration: 0.8,
};

const MAX_HISTORY_STATES = 30;

interface EditorHistorySnapshot {
  videoClips: TimelineVideoClip[];
  effectItems: TimelineEffectItem[];
  overlayLayers: OverlayLayerItem[];
  audioClips: TimelineAudioClip[];
  textOverlays: TextOverlayItem[];
  filters: VideoFilters;
  motionTransform: MotionTransform;
  mainBgRemoval: BackgroundRemovalConfig;
  audioSettings: AudioSettings;
}

function areSnapshotsEqual(
  a: EditorHistorySnapshot,
  b: EditorHistorySnapshot
): boolean {
  return (
    a.videoClips === b.videoClips &&
    a.effectItems === b.effectItems &&
    a.overlayLayers === b.overlayLayers &&
    a.audioClips === b.audioClips &&
    a.textOverlays === b.textOverlays &&
    a.filters === b.filters &&
    a.motionTransform === b.motionTransform &&
    a.mainBgRemoval === b.mainBgRemoval &&
    a.audioSettings === b.audioSettings
  );
}

function haveSameItemIds(
  a: ReadonlyArray<{id: string}>,
  b: ReadonlyArray<{id: string}>
): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i].id !== b[i].id) return false;
  }
  return true;
}

function isStructuralHistoryChange(
  a: EditorHistorySnapshot,
  b: EditorHistorySnapshot
): boolean {
  if (!haveSameItemIds(a.videoClips, b.videoClips)) return true;
  if (!haveSameItemIds(a.effectItems, b.effectItems)) return true;
  if (!haveSameItemIds(a.overlayLayers, b.overlayLayers)) return true;
  if (!haveSameItemIds(a.audioClips, b.audioClips)) return true;
  if (!haveSameItemIds(a.textOverlays, b.textOverlays)) return true;
  if (a.filters.preset !== b.filters.preset) return true;
  if (
    a.motionTransform.flipH !== b.motionTransform.flipH ||
    a.motionTransform.flipV !== b.motionTransform.flipV
  ) {
    return true;
  }
  if (a.mainBgRemoval.mode !== b.mainBgRemoval.mode) return true;
  if (
    a.audioSettings.videoMuted !== b.audioSettings.videoMuted ||
    a.audioSettings.musicMuted !== b.audioSettings.musicMuted ||
    a.audioSettings.voiceoverMuted !== b.audioSettings.voiceoverMuted ||
    a.audioSettings.autoDuckingEnabled !== b.audioSettings.autoDuckingEnabled ||
    a.audioSettings.playbackSpeed !== b.audioSettings.playbackSpeed
  ) {
    return true;
  }
  return false;
}

export default function App() {
  // Fullscreen & Docked Bottom Tool State
  const [isFullPreview, setIsFullPreview] = useState(false);
  const [isDocFullscreen, setIsDocFullscreen] = useState(false);
  const [activeBottomTool, setActiveBottomTool] =
    useState<BottomToolId | null>(null);
  const [transitionTargetClipId, setTransitionTargetClipId] = useState<
    string | null
  >(null);

  // Media Libraries
  const [mediaAssets, setMediaAssets] = useState<MediaAsset[]>([]);
  const [audioAssets, setAudioAssets] = useState<AudioAsset[]>([]);
  const [uploadError, setUploadError] = useState<string | null>(null);

  // Multi-Track Timeline State
  const [videoClips, setVideoClips] = useState<TimelineVideoClip[]>([]);
  const [effectItems, setEffectItems] = useState<TimelineEffectItem[]>([]);
  const [overlayLayers, setOverlayLayers] = useState<OverlayLayerItem[]>([]);
  const [audioClips, setAudioClips] = useState<TimelineAudioClip[]>([]);
  const [textOverlays, setTextOverlays] = useState<TextOverlayItem[]>([]);
  const [selectedItem, setSelectedItem] = useState<SelectedTimelineItem>(null);

  // Canvas & Effects State
  const [aspectRatio, setAspectRatio] = useState<AspectRatioPreset>('16:9');
  const [fitMode, setFitMode] = useState<VideoFitMode>('contain');
  const [filters, setFilters] = useState<VideoFilters>(DEFAULT_FILTERS);
  const [motionTransform, setMotionTransform] = useState<MotionTransform>(
    DEFAULT_MOTION_TRANSFORM
  );
  const [mainBgRemoval, setMainBgRemoval] = useState<BackgroundRemovalConfig>({
    ...DEFAULT_BG_REMOVAL,
  });
  const [bgTargetKey, setBgTargetKey] = useState<string>('main');
  const [audioSettings, setAudioSettings] = useState<AudioSettings>(
    DEFAULT_AUDIO_SETTINGS
  );
  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);

  // Audio Beat Sync & Voiceover / Extraction State
  const [beatSync, setBeatSync] = useState<BeatSyncAnalysis | null>(null);
  const [beatAnalyzing, setBeatAnalyzing] = useState(false);
  const [beatError, setBeatError] = useState<string | null>(null);
  const [isExtractingAudio, setIsExtractingAudio] = useState(false);
  const [audioToolError, setAudioToolError] = useState<string | null>(null);
  const [pendingAudioAsset, setPendingAudioAsset] = useState<AudioAsset | null>(
    null
  );

  // Export Modal State
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [exportPhase, setExportPhase] = useState('');
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportDownloadUrl, setExportDownloadUrl] = useState<string | null>(
    null
  );
  const [exportFilename, setExportFilename] = useState('jit-video-export.webm');

  // IndexedDB Auto-Save & Project Wipe State
  const [saveStatus, setSaveStatus] = useState<ProjectSaveStatus>('idle');
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const pendingInsertTargetRef = useRef<PendingInsertTarget>({mode: 'end'});
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const captureRawFrameRef = useRef<(() => string | null) | null>(null);
  const ensureAudioReadyRef = useRef<(() => void) | null>(null);
  const urlsRef = useRef<Set<string>>(new Set());
  const exportAbortRef = useRef<AbortController | null>(null);
  const blobCacheRef = useRef<Map<string, Blob>>(new Map());
  const hasHydratedRef = useRef(false);
  const skipNextSaveRef = useRef(false);
  const autoSaveTimerRef = useRef<number | null>(null);
  const currentTimeRef = useRef(0);
  currentTimeRef.current = currentTime;

  // 30-State Undo / Redo History Engine
  const initialSnapshotRef = useRef<EditorHistorySnapshot | null>(null);
  if (!initialSnapshotRef.current) {
    initialSnapshotRef.current = {
      videoClips,
      effectItems,
      overlayLayers,
      audioClips,
      textOverlays,
      filters,
      motionTransform,
      mainBgRemoval,
      audioSettings,
    };
  }
  const historyRef = useRef<{
    past: EditorHistorySnapshot[];
    future: EditorHistorySnapshot[];
  }>({past: [], future: []});
  const [historyCounts, setHistoryCounts] = useState({
    canUndo: false,
    canRedo: false,
  });
  const prevCommittedRef = useRef<EditorHistorySnapshot>(
    initialSnapshotRef.current
  );
  const pendingBaseRef = useRef<EditorHistorySnapshot | null>(null);
  const pendingLatestRef = useRef<EditorHistorySnapshot | null>(null);
  const historyDebounceRef = useRef<number | null>(null);
  const isRestoringHistoryRef = useRef(false);

  const currentSnapshot = useMemo<EditorHistorySnapshot>(
    () => ({
      videoClips,
      effectItems,
      overlayLayers,
      audioClips,
      textOverlays,
      filters,
      motionTransform,
      mainBgRemoval,
      audioSettings,
    }),
    [
      videoClips,
      effectItems,
      overlayLayers,
      audioClips,
      textOverlays,
      filters,
      motionTransform,
      mainBgRemoval,
      audioSettings,
    ]
  );

  const syncHistoryFlags = useCallback(() => {
    const canUndo =
      historyRef.current.past.length > 0 || pendingBaseRef.current !== null;
    const canRedo = historyRef.current.future.length > 0;
    setHistoryCounts((prev) =>
      prev.canUndo === canUndo && prev.canRedo === canRedo
        ? prev
        : {canUndo, canRedo}
    );
  }, []);

  const flushPendingHistory = useCallback(() => {
    if (historyDebounceRef.current !== null) {
      window.clearTimeout(historyDebounceRef.current);
      historyDebounceRef.current = null;
    }
    if (pendingBaseRef.current && pendingLatestRef.current) {
      historyRef.current.past = [
        ...historyRef.current.past,
        pendingBaseRef.current,
      ].slice(-MAX_HISTORY_STATES);
      historyRef.current.future = [];
      prevCommittedRef.current = pendingLatestRef.current;
      pendingBaseRef.current = null;
      pendingLatestRef.current = null;
      syncHistoryFlags();
    }
  }, [syncHistoryFlags]);

  useEffect(() => {
    if (isRestoringHistoryRef.current) {
      isRestoringHistoryRef.current = false;
      prevCommittedRef.current = currentSnapshot;
      return;
    }

    if (areSnapshotsEqual(prevCommittedRef.current, currentSnapshot)) {
      return;
    }

    const baseForComparison =
      pendingLatestRef.current ?? prevCommittedRef.current;

    if (isStructuralHistoryChange(baseForComparison, currentSnapshot)) {
      flushPendingHistory();
      historyRef.current.past = [
        ...historyRef.current.past,
        prevCommittedRef.current,
      ].slice(-MAX_HISTORY_STATES);
      historyRef.current.future = [];
      prevCommittedRef.current = currentSnapshot;
      syncHistoryFlags();
    } else {
      if (!pendingBaseRef.current) {
        pendingBaseRef.current = prevCommittedRef.current;
      }
      pendingLatestRef.current = currentSnapshot;
      historyRef.current.future = [];
      syncHistoryFlags();

      if (historyDebounceRef.current !== null) {
        window.clearTimeout(historyDebounceRef.current);
      }
      historyDebounceRef.current = window.setTimeout(() => {
        flushPendingHistory();
      }, 300);
    }
  }, [currentSnapshot, flushPendingHistory, syncHistoryFlags]);

  useEffect(() => {
    return () => {
      if (historyDebounceRef.current !== null) {
        window.clearTimeout(historyDebounceRef.current);
      }
    };
  }, []);

  const applyHistorySnapshot = useCallback((snap: EditorHistorySnapshot) => {
    isRestoringHistoryRef.current = true;
    prevCommittedRef.current = snap;
    setIsPlaying(false);
    setVideoClips(snap.videoClips);
    setEffectItems(snap.effectItems);
    setOverlayLayers(snap.overlayLayers);
    setAudioClips(snap.audioClips);
    setTextOverlays(snap.textOverlays);
    setFilters(snap.filters);
    setMotionTransform(snap.motionTransform);
    setMainBgRemoval(snap.mainBgRemoval);
    setAudioSettings(snap.audioSettings);

    setSelectedItem((prev) => {
      if (!prev) return null;
      if (prev.track === 'video') {
        return snap.videoClips.some((c) => c.id === prev.id) ? prev : null;
      }
      if (prev.track === 'effect') {
        return snap.effectItems.some((e) => e.id === prev.id) ? prev : null;
      }
      if (prev.track === 'overlay') {
        return snap.overlayLayers.some((o) => o.id === prev.id) ? prev : null;
      }
      if (prev.track === 'audio') {
        return snap.audioClips.some((a) => a.id === prev.id) ? prev : null;
      }
      if (prev.track === 'text') {
        return snap.textOverlays.some((t) => t.id === prev.id) ? prev : null;
      }
      return null;
    });

    setBgTargetKey((prevKey) =>
      prevKey !== 'main' &&
      !snap.overlayLayers.some((o) => o.id === prevKey)
        ? 'main'
        : prevKey
    );
  }, []);

  const handleUndo = useCallback(() => {
    flushPendingHistory();
    const past = historyRef.current.past;
    if (past.length === 0) return;
    const previous = past[past.length - 1];
    historyRef.current.past = past.slice(0, -1);
    historyRef.current.future = [
      currentSnapshot,
      ...historyRef.current.future,
    ].slice(0, MAX_HISTORY_STATES);
    applyHistorySnapshot(previous);
    syncHistoryFlags();
  }, [
    currentSnapshot,
    flushPendingHistory,
    applyHistorySnapshot,
    syncHistoryFlags,
  ]);

  const handleRedo = useCallback(() => {
    flushPendingHistory();
    const future = historyRef.current.future;
    if (future.length === 0) return;
    const next = future[0];
    historyRef.current.future = future.slice(1);
    historyRef.current.past = [
      ...historyRef.current.past,
      currentSnapshot,
    ].slice(-MAX_HISTORY_STATES);
    applyHistorySnapshot(next);
    syncHistoryFlags();
  }, [
    currentSnapshot,
    flushPendingHistory,
    applyHistorySnapshot,
    syncHistoryFlags,
  ]);

  const hasProjectData = useMemo(
    () =>
      hasPersistableProjectContent({
        videoClips,
        effectItems,
        overlayLayers,
        audioClips,
        textOverlays,
        mediaAssets,
        audioAssets,
      }),
    [
      videoClips,
      effectItems,
      overlayLayers,
      audioClips,
      textOverlays,
      mediaAssets,
      audioAssets,
    ]
  );

  const persistPayload = useMemo<PersistedProjectState>(
    () => ({
      videoClips,
      effectItems,
      overlayLayers,
      audioClips,
      textOverlays,
      mediaAssets,
      audioAssets,
      aspectRatio,
      fitMode,
      filters,
      motionTransform,
      mainBgRemoval,
      audioSettings,
      beatSync,
      currentTime: currentTimeRef.current,
      updatedAt: 0,
    }),
    [
      videoClips,
      effectItems,
      overlayLayers,
      audioClips,
      textOverlays,
      mediaAssets,
      audioAssets,
      aspectRatio,
      fitMode,
      filters,
      motionTransform,
      mainBgRemoval,
      audioSettings,
      beatSync,
    ]
  );

  const latestPersistPayloadRef = useRef<PersistedProjectState>(persistPayload);
  latestPersistPayloadRef.current = persistPayload;

  // Restore saved project & media blobs from IndexedDB on load
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const saved = await loadProjectFromIndexedDB(
        blobCacheRef.current,
        (url) => urlsRef.current.add(url)
      );
      if (cancelled) return;
      if (saved) {
        isRestoringHistoryRef.current = true;
        skipNextSaveRef.current = true;
        if (historyDebounceRef.current !== null) {
          window.clearTimeout(historyDebounceRef.current);
          historyDebounceRef.current = null;
        }
        pendingBaseRef.current = null;
        pendingLatestRef.current = null;
        historyRef.current = {past: [], future: []};
        syncHistoryFlags();

        setMediaAssets(saved.mediaAssets ?? []);
        setAudioAssets(saved.audioAssets ?? []);
        setVideoClips(saved.videoClips ?? []);
        setEffectItems(saved.effectItems ?? []);
        setOverlayLayers(saved.overlayLayers ?? []);
        setAudioClips(saved.audioClips ?? []);
        setTextOverlays(saved.textOverlays ?? []);
        setAspectRatio(saved.aspectRatio ?? '16:9');
        setFitMode(saved.fitMode ?? 'contain');
        setFilters(saved.filters ?? DEFAULT_FILTERS);
        setMotionTransform(saved.motionTransform ?? DEFAULT_MOTION_TRANSFORM);
        setMainBgRemoval(saved.mainBgRemoval ?? {...DEFAULT_BG_REMOVAL});
        setAudioSettings(
          saved.audioSettings
            ? {
                ...DEFAULT_AUDIO_SETTINGS,
                ...saved.audioSettings,
                effects: {
                  ...DEFAULT_AUDIO_EFFECTS,
                  ...(saved.audioSettings.effects ?? {}),
                },
              }
            : DEFAULT_AUDIO_SETTINGS
        );
        setBeatSync(saved.beatSync ?? null);
        setCurrentTime(saved.currentTime ?? 0);
        setSaveStatus('saved');
      }
      hasHydratedRef.current = true;
    })();
    return () => {
      cancelled = true;
    };
  }, [syncHistoryFlags]);

  // Auto-save active project + blobs to IndexedDB every 1.5 seconds
  useEffect(() => {
    if (!hasHydratedRef.current) return;
    if (skipNextSaveRef.current) {
      skipNextSaveRef.current = false;
      return;
    }

    setSaveStatus('saving');
    if (autoSaveTimerRef.current !== null) {
      window.clearTimeout(autoSaveTimerRef.current);
    }

    autoSaveTimerRef.current = window.setTimeout(() => {
      autoSaveTimerRef.current = null;
      const payloadToSave: PersistedProjectState = {
        ...latestPersistPayloadRef.current,
        currentTime: currentTimeRef.current,
        updatedAt: Date.now(),
      };
      void saveProjectToIndexedDB(payloadToSave, blobCacheRef.current)
        .then(() => {
          setSaveStatus('saved');
        })
        .catch(() => {
          setSaveStatus('error');
        });
    }, 1500);

    return () => {
      if (autoSaveTimerRef.current !== null) {
        window.clearTimeout(autoSaveTimerRef.current);
        autoSaveTimerRef.current = null;
      }
    };
  }, [persistPayload]);

  // Flush pending auto-save immediately if tab loses visibility or hides
  useEffect(() => {
    const flushPendingAutoSave = () => {
      if (autoSaveTimerRef.current === null) return;
      window.clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
      const payloadToSave: PersistedProjectState = {
        ...latestPersistPayloadRef.current,
        currentTime: currentTimeRef.current,
        updatedAt: Date.now(),
      };
      void saveProjectToIndexedDB(payloadToSave, blobCacheRef.current)
        .then(() => {
          setSaveStatus('saved');
        })
        .catch(() => {
          setSaveStatus('error');
        });
    };

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        flushPendingAutoSave();
      }
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', flushPendingAutoSave);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', flushPendingAutoSave);
    };
  }, []);

  const handleConfirmDeleteProject = useCallback(async () => {
    if (autoSaveTimerRef.current !== null) {
      window.clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }
    if (historyDebounceRef.current !== null) {
      window.clearTimeout(historyDebounceRef.current);
      historyDebounceRef.current = null;
    }

    isRestoringHistoryRef.current = true;
    skipNextSaveRef.current = true;
    pendingBaseRef.current = null;
    pendingLatestRef.current = null;
    historyRef.current = {past: [], future: []};
    syncHistoryFlags();

    clearMaskCache();
    clearRendererScratchPools();
    clearFx34ScratchPools();

    urlsRef.current.forEach((url) => URL.revokeObjectURL(url));
    urlsRef.current.clear();

    setIsPlaying(false);
    setCurrentTime(0);
    setSelectedItem(null);
    setMediaAssets([]);
    setAudioAssets([]);
    setVideoClips([]);
    setEffectItems([]);
    setOverlayLayers([]);
    setAudioClips([]);
    setTextOverlays([]);
    setAspectRatio('16:9');
    setFitMode('contain');
    setFilters(DEFAULT_FILTERS);
    setMotionTransform(DEFAULT_MOTION_TRANSFORM);
    setMainBgRemoval({...DEFAULT_BG_REMOVAL});
    setBgTargetKey('main');
    setAudioSettings(DEFAULT_AUDIO_SETTINGS);
    setBeatSync(null);
    setBeatError(null);
    setAudioToolError(null);
    setIsExtractingAudio(false);
    setUploadError(null);
    if (exportDownloadUrl) {
      setExportDownloadUrl(null);
    }

    try {
      await clearProjectFromIndexedDB(blobCacheRef.current);
    } catch {
      // ignore IndexedDB wipe errors
    }

    setSaveStatus('idle');
    setDeleteConfirmOpen(false);
  }, [overlayLayers, exportDownloadUrl, syncHistoryFlags]);

  const handleSaveProjectNow = useCallback(() => {
    if (autoSaveTimerRef.current !== null) {
      window.clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }
    setSaveStatus('saving');
    const payloadToSave: PersistedProjectState = {
      ...latestPersistPayloadRef.current,
      currentTime: currentTimeRef.current,
      updatedAt: Date.now(),
    };
    void saveProjectToIndexedDB(payloadToSave, blobCacheRef.current)
      .then(() => {
        setSaveStatus('saved');
      })
      .catch(() => {
        setSaveStatus('error');
      });
  }, []);

  useEffect(() => {
    pruneFx34ScratchPool(new Set(effectItems.map((ef) => ef.id)));
  }, [effectItems]);

  useEffect(() => {
    pruneRendererScratchPools(new Set(overlayLayers.map((ov) => ov.id)));
  }, [overlayLayers]);

  useEffect(() => {
    const activeUrls = urlsRef.current;
    return () => {
      activeUrls.forEach((url) => URL.revokeObjectURL(url));
      activeUrls.clear();
      clearMaskCache();
      clearRendererScratchPools();
      clearFx34ScratchPools();
    };
  }, []);

  useEffect(() => {
    const syncFullscreen = () => {
      const doc = document as Document & {
        webkitFullscreenElement?: Element | null;
      };
      setIsDocFullscreen(
        Boolean(document.fullscreenElement || doc.webkitFullscreenElement)
      );
    };
    document.addEventListener('fullscreenchange', syncFullscreen);
    document.addEventListener('webkitfullscreenchange', syncFullscreen);
    return () => {
      document.removeEventListener('fullscreenchange', syncFullscreen);
      document.removeEventListener('webkitfullscreenchange', syncFullscreen);
    };
  }, []);

  const handleToggleFullscreen = useCallback(async () => {
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void> | void;
    };
    const rootEl = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    };

    try {
      if (document.fullscreenElement || doc.webkitFullscreenElement) {
        if (document.exitFullscreen) {
          await document.exitFullscreen();
        } else if (doc.webkitExitFullscreen) {
          await doc.webkitExitFullscreen();
        }
        return;
      }

      if (rootEl.requestFullscreen) {
        await rootEl.requestFullscreen();
        return;
      }
      if (rootEl.webkitRequestFullscreen) {
        await rootEl.webkitRequestFullscreen();
        return;
      }
    } catch {
      // Fallback for iOS Safari / restricted iframes where Fullscreen API is unavailable
    }
    setIsFullPreview((f) => !f);
  }, []);


  const totalDuration = useMemo(
    () =>
      computeTotalTimelineDuration(
        videoClips,
        overlayLayers,
        audioClips,
        textOverlays,
        audioSettings.playbackSpeed,
        effectItems
      ),
    [
      videoClips,
      effectItems,
      overlayLayers,
      audioClips,
      textOverlays,
      audioSettings.playbackSpeed,
    ]
  );

  useEffect(() => {
    if (totalDuration === 0 && currentTime !== 0) {
      setCurrentTime(0);
      setIsPlaying(false);
    } else if (totalDuration > 0 && currentTime > totalDuration) {
      setCurrentTime(totalDuration);
    }
  }, [totalDuration, currentTime]);

  const selectedVideoClipId =
    selectedItem?.track === 'video' ? selectedItem.id : null;
  const selectedOverlayId =
    selectedItem?.track === 'overlay' ? selectedItem.id : null;
  const selectedTextId =
    selectedItem?.track === 'text' ? selectedItem.id : null;
  const selectedEffect = useMemo(
    () =>
      selectedItem?.track === 'effect'
        ? effectItems.find((e) => e.id === selectedItem.id) ?? null
        : null,
    [selectedItem, effectItems]
  );
  const selectedAudioClip = useMemo(
    () =>
      selectedItem?.track === 'audio'
        ? audioClips.find((c) => c.id === selectedItem.id) ?? null
        : null,
    [selectedItem, audioClips]
  );
  const selectedOverlay = useMemo(
    () =>
      selectedOverlayId
        ? overlayLayers.find((o) => o.id === selectedOverlayId) ?? null
        : null,
    [selectedOverlayId, overlayLayers]
  );
  const beatTimes = useMemo(() => beatSync?.beatTimes ?? [], [beatSync]);

  const videoSegments = useMemo(
    () =>
      computeVideoTimelineSegments(
        videoClips,
        audioSettings.playbackSpeed,
        effectItems
      ),
    [videoClips, audioSettings.playbackSpeed, effectItems]
  );

  // Keep the active video/photo clip under the red playhead automatically selected
  // whenever playback/scrubbing moves or clips are split/inserted/deleted.
  const prevAutoSyncTimeRef = useRef<number | null>(null);
  const prevAutoSyncSegmentsRef = useRef(videoSegments);

  useEffect(() => {
    if (videoSegments.length === 0) {
      prevAutoSyncTimeRef.current = currentTime;
      prevAutoSyncSegmentsRef.current = videoSegments;
      return;
    }

    const activeSeg =
      resolveVideoStateAtTime(videoSegments, currentTime).primary ??
      videoSegments[videoSegments.length - 1];
    if (!activeSeg) return;

    const timeChanged = prevAutoSyncTimeRef.current !== currentTime;
    const segmentsChanged = prevAutoSyncSegmentsRef.current !== videoSegments;
    prevAutoSyncTimeRef.current = currentTime;
    prevAutoSyncSegmentsRef.current = videoSegments;

    const selectedStillExists =
      selectedItem?.track === 'video' &&
      videoSegments.some((s) => s.clip.id === selectedItem.id);

    if (
      selectedItem === null ||
      (selectedItem.track === 'video' &&
        (!selectedStillExists || timeChanged || segmentsChanged))
    ) {
      if (
        selectedItem?.track !== 'video' ||
        selectedItem.id !== activeSeg.clip.id
      ) {
        setSelectedItem({track: 'video', id: activeSeg.clip.id});
      }
    }
  }, [currentTime, videoSegments, selectedItem]);

  const activeVideoClip = useMemo(() => {
    if (selectedVideoClipId) {
      const explicit = videoClips.find((c) => c.id === selectedVideoClipId);
      if (explicit) return explicit;
    }
    const seg = resolveVideoStateAtTime(videoSegments, currentTime).primary;
    return seg?.clip ?? videoClips[0] ?? null;
  }, [selectedVideoClipId, videoClips, videoSegments, currentTime]);

  const effectiveFilters = useMemo<VideoFilters>(
    () => activeVideoClip?.filters ?? filters,
    [activeVideoClip, filters]
  );

  const effectiveMotionTransform = useMemo<MotionTransform>(
    () =>
      activeVideoClip
        ? {
            ...motionTransform,
            rotate: activeVideoClip.rotate ?? motionTransform.rotate,
            flipH: activeVideoClip.flipH ?? motionTransform.flipH,
            flipV: activeVideoClip.flipV ?? motionTransform.flipV,
          }
        : motionTransform,
    [activeVideoClip, motionTransform]
  );

  const canFreeze = useMemo(() => {
    const state = resolveVideoStateAtTime(videoSegments, currentTime);
    return Boolean(state.primary);
  }, [videoSegments, currentTime]);

  const canSplit = useMemo(() => {
    if (!selectedItem || selectedItem.track === 'video') {
      const seg =
        (selectedItem?.track === 'video'
          ? videoSegments.find((s) => s.clip.id === selectedItem.id)
          : null) ?? resolveVideoStateAtTime(videoSegments, currentTime).primary;
      if (!seg) return false;
      return (
        currentTime > seg.timelineStart + 0.05 &&
        currentTime < seg.timelineEnd - 0.05
      );
    }
    if (selectedItem.track === 'effect') {
      const ef = effectItems.find((e) => e.id === selectedItem.id);
      if (!ef) return false;
      return currentTime > ef.startTime + 0.05 && currentTime < ef.endTime - 0.05;
    }
    if (selectedItem.track === 'overlay') {
      const ov = overlayLayers.find((o) => o.id === selectedItem.id);
      if (!ov) return false;
      return currentTime > ov.startTime + 0.05 && currentTime < ov.endTime - 0.05;
    }
    if (selectedItem.track === 'audio') {
      const ac = audioClips.find((c) => c.id === selectedItem.id);
      if (!ac) return false;
      const end = ac.startTime + (ac.trimEnd - ac.trimStart);
      return currentTime > ac.startTime + 0.05 && currentTime < end - 0.05;
    }
    if (selectedItem.track === 'text') {
      const txt = textOverlays.find((t) => t.id === selectedItem.id);
      if (!txt) return false;
      return currentTime > txt.startTime + 0.05 && currentTime < txt.endTime - 0.05;
    }
    return false;
  }, [
    selectedItem,
    videoSegments,
    effectItems,
    overlayLayers,
    audioClips,
    textOverlays,
    currentTime,
  ]);

  const handleSelectBottomTool = useCallback((tool: BottomToolId | null) => {
    if (tool !== 'trim') {
      setTransitionTargetClipId(null);
    }
    setActiveBottomTool(tool);
  }, []);

  const handleOpenTransitionForClip = useCallback((clipId: string) => {
    setSelectedItem({track: 'video', id: clipId});
    setTransitionTargetClipId(clipId);
    setActiveBottomTool('trim');
  }, []);

  const handleToggleReverseClip = useCallback(
    (clipId?: string) => {
      const targetId =
        clipId ??
        selectedVideoClipId ??
        resolveVideoStateAtTime(videoSegments, currentTime).primary?.clip.id ??
        videoClips[0]?.id;
      if (!targetId) return;
      setIsPlaying(false);
      setVideoClips((prev) =>
        prev.map((c) =>
          c.id === targetId && c.kind === 'video'
            ? {...c, reversed: !c.reversed}
            : c
        )
      );
    },
    [selectedVideoClipId, videoSegments, currentTime, videoClips]
  );

  const handleTogglePlay = useCallback(() => {
    if (totalDuration <= 0) return;
    if (!isPlaying) {
      ensureAudioReadyRef.current?.();
      if (currentTime >= totalDuration - 0.05) {
        setCurrentTime(0);
      }
    }
    setIsPlaying((p) => !p);
  }, [totalDuration, isPlaying, currentTime]);

  const handleResetToStart = useCallback(() => {
    setIsPlaying(false);
    setCurrentTime(0);
  }, []);

  const buildMainTrackClipFromAsset = useCallback(
    (asset: MediaAsset): TimelineVideoClip => {
      if (asset.kind === 'image') {
        return {
          id: makeId('imgclip'),
          kind: 'image',
          assetId: asset.id,
          name: asset.name,
          url: asset.url,
          thumbnailUrl: asset.thumbnailUrl,
          sourceDuration: 60,
          trimStart: 0,
          trimEnd: 3,
          transitionIn: {...DEFAULT_TRANSITION},
        };
      }
      return {
        id: makeId('vclip'),
        kind: 'video',
        assetId: asset.id,
        name: asset.name,
        url: asset.url,
        thumbnailUrl: asset.thumbnailUrl,
        sourceDuration: asset.duration,
        trimStart: 0,
        trimEnd: asset.duration,
        transitionIn: {...DEFAULT_TRANSITION},
      };
    },
    []
  );

  const insertClipsIntoTimeline = useCallback(
    (newClips: TimelineVideoClip[], target: PendingInsertTarget) => {
      if (
        newClips.length === 0 ||
        target.mode === 'library' ||
        target.mode === 'pip'
      ) {
        return;
      }

      const copy = [...videoClips];

      if (target.mode === 'end') {
        copy.push(...newClips);
      } else if (target.mode === 'at-index') {
        const safeIdx = Math.max(0, Math.min(target.index, copy.length));
        copy.splice(safeIdx, 0, ...newClips);
      } else {
        // target.mode === 'playhead'
        const t = target.time;
        const segments = computeVideoTimelineSegments(
          copy,
          audioSettings.playbackSpeed,
          effectItems
        );
        if (
          segments.length === 0 ||
          t >= segments[segments.length - 1].timelineEnd - 0.05
        ) {
          copy.push(...newClips);
        } else if (t <= 0.05) {
          copy.splice(0, 0, ...newClips);
        } else {
          const seamBeforeIdx = segments.findIndex(
            (s) => Math.abs(t - s.timelineStart) <= 0.05
          );
          const seamAfterIdx = segments.findIndex(
            (s) => Math.abs(t - s.timelineEnd) <= 0.05
          );

          if (seamBeforeIdx !== -1) {
            copy.splice(seamBeforeIdx, 0, ...newClips);
          } else if (seamAfterIdx !== -1) {
            copy.splice(seamAfterIdx + 1, 0, ...newClips);
          } else {
            const activeSeg =
              segments.find(
                (s) => t > s.timelineStart + 0.05 && t < s.timelineEnd - 0.05
              ) ?? resolveVideoStateAtTime(segments, t).primary;
            const segIdx = activeSeg
              ? copy.findIndex((c) => c.id === activeSeg.clip.id)
              : -1;

            if (activeSeg && segIdx !== -1) {
              const isStill =
                activeSeg.clip.kind === 'freeze' ||
                activeSeg.clip.kind === 'image';
              const splitSource = isStill
                ? activeSeg.clip.trimStart + (t - activeSeg.timelineStart)
                : resolveSegmentSourceTime(
                    activeSeg,
                    t,
                    audioSettings.playbackSpeed,
                    effectItems
                  );

              const firstHalf: TimelineVideoClip = {
                ...activeSeg.clip,
                ...(activeSeg.clip.filters
                  ? {filters: {...activeSeg.clip.filters}}
                  : {}),
                ...(activeSeg.clip.reversed
                  ? {trimStart: splitSource}
                  : {trimEnd: splitSource}),
              };
              const secondHalf: TimelineVideoClip = {
                ...activeSeg.clip,
                id: makeId(
                  activeSeg.clip.kind === 'freeze'
                    ? 'freeze'
                    : activeSeg.clip.kind === 'image'
                      ? 'imgclip'
                      : 'vclip'
                ),
                ...(activeSeg.clip.filters
                  ? {filters: {...activeSeg.clip.filters}}
                  : {}),
                ...(activeSeg.clip.reversed
                  ? {trimEnd: splitSource}
                  : {trimStart: splitSource}),
                transitionIn: {...DEFAULT_TRANSITION},
              };
              copy.splice(segIdx, 1, firstHalf, ...newClips, secondHalf);
            } else {
              copy.push(...newClips);
            }
          }
        }
      }

      if (copy.length > 0 && copy[0].transitionIn.type !== 'none') {
        copy[0] = {...copy[0], transitionIn: {...DEFAULT_TRANSITION}};
      }

      const updatedSegments = computeVideoTimelineSegments(
        copy,
        audioSettings.playbackSpeed,
        effectItems
      );
      const insertedSeg = updatedSegments.find(
        (s) => s.clip.id === newClips[0].id
      );

      setIsPlaying(false);
      setVideoClips(copy);
      setSelectedItem({track: 'video', id: newClips[0].id});
      if (insertedSeg) {
        setCurrentTime(insertedSeg.timelineStart);
      }
    },
    [videoClips, audioSettings.playbackSpeed, effectItems]
  );

  const handleAddOverlayToTimeline = useCallback(
    (asset: MediaAsset) => {
      const start = Math.max(0, Number(currentTime.toFixed(2)));
      const dur = asset.kind === 'video' ? Math.max(1, asset.duration) : 4;
      const naturalAspect =
        asset.width > 0 && asset.height > 0 ? asset.width / asset.height : 1;

      const newLayer: OverlayLayerItem = {
        id: makeId('overlay'),
        assetId: asset.id,
        kind: asset.kind,
        name: asset.name,
        url: asset.url,
        thumbnailUrl: asset.thumbnailUrl,
        sourceDuration: asset.kind === 'video' ? asset.duration : 0,
        sourceTrimStart: 0,
        startTime: start,
        endTime: start + dur,
        x: 0.72,
        y: 0.7,
        width: 0.34,
        aspectRatio: naturalAspect,
        opacity: 1,
        borderRadius: 0,
        bgRemoval: {...DEFAULT_BG_REMOVAL, replacementType: 'transparent'},
      };

      setOverlayLayers((prev) => [...prev, newLayer]);
      setSelectedItem({track: 'overlay', id: newLayer.id});
      setBgTargetKey(newLayer.id);
    },
    [currentTime]
  );

  const triggerMediaPicker = useCallback((target: PendingInsertTarget) => {
    pendingInsertTargetRef.current = target;
    setIsPlaying(false);
    fileInputRef.current?.click();
  }, []);

  // Upload Videos & Images
  const handleUploadMediaFiles = useCallback(
    async (fileList: FileList | File[]) => {
      const target = pendingInsertTargetRef.current;
      pendingInsertTargetRef.current = {mode: 'end'};

      const incoming = Array.from(fileList);
      if (incoming.length === 0) return;

      const validFiles = incoming.filter(
        (f) => isSupportedVideo(f) || isSupportedImage(f)
      );
      const rejected = incoming.length - validFiles.length;

      if (rejected > 0) {
        setUploadError(
          rejected === incoming.length
            ? 'Unsupported format. Upload video (MP4/WebM/MOV) or image (PNG/JPG/WebP) files.'
            : `${rejected} unsupported file(s) skipped.`
        );
      } else {
        setUploadError(null);
      }

      if (validFiles.length === 0) return;

      const newAssets: MediaAsset[] = await Promise.all(
        validFiles.map(async (file) => {
          const objectUrl = URL.createObjectURL(file);
          urlsRef.current.add(objectUrl);

          if (isSupportedImage(file)) {
            const imgMeta = await extractImageMetadata(objectUrl);
            return {
              id: makeId('asset'),
              kind: 'image',
              name: file.name,
              url: objectUrl,
              size: file.size,
              type: file.type,
              duration: 3,
              width: imgMeta.width,
              height: imgMeta.height,
              thumbnailUrl: imgMeta.thumbnailUrl,
            };
          }

          const vidMeta = await extractVideoMetadata(objectUrl);
          return {
            id: makeId('asset'),
            kind: 'video',
            name: file.name,
            url: objectUrl,
            size: file.size,
            type: file.type,
            duration: Math.max(0.5, vidMeta.duration),
            width: vidMeta.width,
            height: vidMeta.height,
            thumbnailUrl: vidMeta.thumbnailUrl,
          };
        })
      );

      setMediaAssets((prev) => [...prev, ...newAssets]);

      if (target.mode === 'pip') {
        newAssets.forEach((asset) => {
          handleAddOverlayToTimeline(asset);
        });
        setActiveBottomTool('pip');
      } else if (target.mode !== 'library') {
        const createdClips = newAssets.map(buildMainTrackClipFromAsset);
        insertClipsIntoTimeline(createdClips, target);
      }
    },
    [
      buildMainTrackClipFromAsset,
      handleAddOverlayToTimeline,
      insertClipsIntoTimeline,
    ]
  );

  const handleFileInputChange = useCallback(
    (event: ChangeEvent<HTMLInputElement>) => {
      if (event.target.files && event.target.files.length > 0) {
        void handleUploadMediaFiles(event.target.files);
        event.target.value = '';
      }
    },
    [handleUploadMediaFiles]
  );

  const handleAddVideoToTimeline = useCallback(
    (asset: MediaAsset) => {
      const newClip = buildMainTrackClipFromAsset(asset);
      insertClipsIntoTimeline([newClip], {mode: 'end'});
    },
    [buildMainTrackClipFromAsset, insertClipsIntoTimeline]
  );

  const handleRemoveAsset = useCallback(
    (assetId: string) => {
      if (historyDebounceRef.current !== null) {
        window.clearTimeout(historyDebounceRef.current);
        historyDebounceRef.current = null;
      }
      pendingBaseRef.current = null;
      pendingLatestRef.current = null;
      historyRef.current = {past: [], future: []};
      syncHistoryFlags();

      setMediaAssets((prev) => {
        const target = prev.find((a) => a.id === assetId);
        if (target) {
          URL.revokeObjectURL(target.url);
          urlsRef.current.delete(target.url);
        }
        return prev.filter((a) => a.id !== assetId);
      });
      setVideoClips((prev) => prev.filter((c) => c.assetId !== assetId));
      setOverlayLayers((prev) => prev.filter((o) => o.assetId !== assetId));
      setSelectedItem(null);
      if (mainBgRemoval.replacementAssetId === assetId) {
        setMainBgRemoval((prev) => ({
          ...prev,
          replacementAssetId: null,
          replacementAssetUrl: null,
          replacementAssetKind: null,
          replacementAssetName: null,
        }));
      }
    },
    [mainBgRemoval.replacementAssetId, syncHistoryFlags]
  );

  // Freeze Frame Insertion (3-second still image segment at playhead)
  const handleFreezeFrame = useCallback(() => {
    const captureFn = captureRawFrameRef.current;
    if (!captureFn) return;
    const dataUrl = captureFn();
    if (!dataUrl) return;

    const segments = computeVideoTimelineSegments(
      videoClips,
      audioSettings.playbackSpeed,
      effectItems
    );
    const activeState = resolveVideoStateAtTime(segments, currentTime);
    const seg = activeState.primary;
    if (!seg) return;

    const freezeClip: TimelineVideoClip = {
      id: makeId('freeze'),
      kind: 'freeze',
      assetId: seg.clip.assetId,
      name: `Freeze · ${seg.clip.name}`,
      url: dataUrl,
      thumbnailUrl: dataUrl,
      sourceDuration: 30,
      trimStart: 0,
      trimEnd: 3,
      transitionIn: {...DEFAULT_TRANSITION},
    };

    const elapsedInSeg = currentTime - seg.timelineStart;
    const isNearStart = elapsedInSeg <= 0.1;
    const isNearEnd = seg.timelineEnd - currentTime <= 0.1;

    setVideoClips((prev) => {
      const idx = prev.findIndex((c) => c.id === seg.clip.id);
      if (idx === -1) return prev;
      const copy = [...prev];

      if (isNearStart) {
        copy.splice(idx, 0, freezeClip);
      } else if (isNearEnd) {
        copy.splice(idx + 1, 0, freezeClip);
      } else {
        const isStill =
          seg.clip.kind === 'freeze' || seg.clip.kind === 'image';
        const splitSource = isStill
          ? seg.clip.trimStart + (currentTime - seg.timelineStart)
          : resolveSegmentSourceTime(
              seg,
              currentTime,
              audioSettings.playbackSpeed,
              effectItems
            );
        const firstHalf: TimelineVideoClip = {
          ...seg.clip,
          ...(seg.clip.filters ? {filters: {...seg.clip.filters}} : {}),
          ...(seg.clip.reversed
            ? {trimStart: splitSource}
            : {trimEnd: splitSource}),
        };
        const secondHalf: TimelineVideoClip = {
          ...seg.clip,
          id: makeId(
            seg.clip.kind === 'freeze'
              ? 'freeze'
              : seg.clip.kind === 'image'
                ? 'imgclip'
                : 'vclip'
          ),
          ...(seg.clip.filters ? {filters: {...seg.clip.filters}} : {}),
          ...(seg.clip.reversed
            ? {trimEnd: splitSource}
            : {trimStart: splitSource}),
          transitionIn: {...DEFAULT_TRANSITION},
        };
        copy.splice(idx, 1, firstHalf, freezeClip, secondHalf);
      }
      return copy;
    });

    setIsPlaying(false);
    setSelectedItem({track: 'video', id: freezeClip.id});
  }, [videoClips, effectItems, audioSettings.playbackSpeed, currentTime]);

  const handleUpdateClipTransition = useCallback(
    (clipId: string, transition: ClipTransition) => {
      setVideoClips((prev) =>
        prev.map((c) => (c.id === clipId ? {...c, transitionIn: transition} : c))
      );
    },
    []
  );

  const handleApplyTransitionToAll = useCallback(
    (transition: ClipTransition) => {
      setVideoClips((prev) =>
        prev.map((c, idx) =>
          idx === 0 ? c : {...c, transitionIn: {...transition}}
        )
      );
    },
    []
  );

  // Overlay PIP Management
  const handleSelectOverlay = useCallback((id: string) => {
    setSelectedItem({track: 'overlay', id});
    setBgTargetKey(id);
  }, []);

  const handleUpdateOverlay = useCallback(
    (id: string, patch: Partial<OverlayLayerItem>) => {
      setOverlayLayers((prev) =>
        prev.map((layer) => (layer.id === id ? {...layer, ...patch} : layer))
      );
    },
    []
  );

  const handleDeleteOverlay = useCallback(
    (id: string) => {
      clearMaskCache(`overlay-${id}`);
      setOverlayLayers((prev) => prev.filter((layer) => layer.id !== id));
      if (selectedItem?.track === 'overlay' && selectedItem.id === id) {
        setSelectedItem(null);
      }
      if (bgTargetKey === id) {
        setBgTargetKey('main');
      }
    },
    [selectedItem, bgTargetKey]
  );

  const handleOpenBgRemoveForOverlay = useCallback((id: string) => {
    setBgTargetKey(id);
    setActiveBottomTool('pip');
  }, []);

  // Background Removal Updates
  const handleUpdateMainBgRemoval = useCallback(
    (patch: Partial<BackgroundRemovalConfig>) => {
      setMainBgRemoval((prev) => ({...prev, ...patch}));
    },
    []
  );

  const handleUpdateOverlayBgRemoval = useCallback(
    (overlayId: string, patch: Partial<BackgroundRemovalConfig>) => {
      setOverlayLayers((prev) =>
        prev.map((layer) =>
          layer.id === overlayId
            ? {...layer, bgRemoval: {...layer.bgRemoval, ...patch}}
            : layer
        )
      );
    },
    []
  );

  const handleUploadBackgroundReplacement = useCallback(async (file: File) => {
    const isImg = isSupportedImage(file);
    const isVid = isSupportedVideo(file);
    if (!isImg && !isVid) return;

    const objectUrl = URL.createObjectURL(file);
    urlsRef.current.add(objectUrl);

    const kind: 'image' | 'video' = isImg ? 'image' : 'video';
    setMainBgRemoval((prev) => ({
      ...prev,
      replacementType: kind,
      replacementAssetId: makeId('bg'),
      replacementAssetUrl: objectUrl,
      replacementAssetKind: kind,
      replacementAssetName: file.name,
    }));
  }, []);

  // Audio Upload & Mandatory Preview/Trim Flow Before Track 2 Insertion
  const handleUploadAudioFiles = useCallback(
    async (fileList: FileList | File[]) => {
      const incoming = Array.from(fileList).filter(isSupportedAudio);
      if (incoming.length === 0) {
        setAudioToolError(
          'Please select an audio file (.mp3, .wav, .m4a, .aac, .ogg).'
        );
        return;
      }
      setAudioToolError(null);

      const created: AudioAsset[] = await Promise.all(
        incoming.map(async (file) => {
          const objectUrl = URL.createObjectURL(file);
          urlsRef.current.add(objectUrl);
          const dur = await extractAudioDuration(objectUrl);
          return {
            id: makeId('audio'),
            name: file.name,
            url: objectUrl,
            size: file.size,
            duration: Math.max(0.5, dur),
          };
        })
      );

      setAudioAssets((prev) => [...prev, ...created]);
      if (created[0]) {
        setIsPlaying(false);
        setPendingAudioAsset(created[0]);
      }
    },
    []
  );

  const handleAddAudioToTimeline = useCallback((asset: AudioAsset) => {
    setAudioToolError(null);
    setIsPlaying(false);
    setPendingAudioAsset(asset);
  }, []);

  const handleConfirmAudioPreview = useCallback(
    (payload: AudioPreviewConfirmPayload) => {
      const safeStart = Math.max(0, payload.trimStart);
      const safeEnd = Math.max(safeStart + 0.2, payload.trimEnd);
      const clip: TimelineAudioClip = {
        id: makeId('aclip'),
        assetId: payload.asset.id,
        name: payload.asset.name,
        url: payload.asset.url,
        sourceDuration: Math.max(payload.asset.duration, safeEnd),
        startTime: currentTime,
        trimStart: safeStart,
        trimEnd: safeEnd,
        volume: Math.max(0, Math.min(1.5, payload.volume)),
        fadeIn: payload.fadeIn > 0 ? payload.fadeIn : undefined,
        fadeOut: payload.fadeOut > 0 ? payload.fadeOut : undefined,
      };
      setAudioClips((prev) => [...prev, clip]);
      setSelectedItem({track: 'audio', id: clip.id});
      setPendingAudioAsset(null);
    },
    [currentTime]
  );

  const handleAnalyzeBeats = useCallback(
    async (clipId: string) => {
      const targetClip = audioClips.find((c) => c.id === clipId);
      if (!targetClip) return;
      setBeatAnalyzing(true);
      setBeatError(null);
      try {
        const analysis = await analyzeAudioClipBeats(targetClip);
        setBeatSync(analysis);
      } catch (err) {
        setBeatError(
          err instanceof Error ? err.message : 'Unable to analyze audio beats.'
        );
      } finally {
        setBeatAnalyzing(false);
      }
    },
    [audioClips]
  );

  const handleClearBeats = useCallback(() => {
    setBeatSync(null);
    setBeatError(null);
  }, []);

  // Effects Track (Weather, Animated Motion, Studio/Cinema VFX, Color Filters)
  const handleAddTimelineEffect = useCallback(
    (type: TimelineEffectType) => {
      const entry = getEffectCatalogEntry(type);
      const start = Math.max(0, Number(currentTime.toFixed(2)));
      const end = Number((start + 4).toFixed(2));
      const isZoom = type === 'zoom-in' || type === 'zoom-out';
      const item: TimelineEffectItem = {
        id: makeId('effect'),
        type,
        category: entry.category,
        name: entry.name,
        icon: entry.icon,
        intensity: entry.defaultIntensity,
        opacity: entry.defaultOpacity,
        startTime: start,
        endTime: end,
        ...(isZoom
          ? {
              targetZoom: 165,
              zoomCenterX: 50,
              zoomCenterY: 50,
            }
          : {}),
        ...(type === 'speed-ramp' ? {speedRampMode: 'slow-mo' as const} : {}),
      };
      setEffectItems((prev) => [...prev, item]);
      setSelectedItem({track: 'effect', id: item.id});
    },
    [currentTime]
  );

  const handleSelectEffectItem = useCallback((id: string) => {
    setSelectedItem({track: 'effect', id});
    setActiveBottomTool('effect');
  }, []);

  const handleUpdateEffectItem = useCallback(
    (id: string, patch: Partial<TimelineEffectItem>) => {
      setEffectItems((prev) =>
        prev.map((item) => (item.id === id ? {...item, ...patch} : item))
      );
    },
    []
  );

  const handleDeleteEffectItem = useCallback(
    (id: string) => {
      setEffectItems((prev) => prev.filter((item) => item.id !== id));
      if (selectedItem?.track === 'effect' && selectedItem.id === id) {
        setSelectedItem(null);
      }
    },
    [selectedItem]
  );

  // Stickers & Masks + Official JIT Logo Watermark on Overlay Track
  const handleAddStickerOverlay = useCallback(
    (stickerKind: StickerKind) => {
      const def = getStickerDefinition(stickerKind);
      const start = Math.max(0, Number(currentTime.toFixed(2)));
      const defaultDur = 3;
      const end =
        totalDuration > start + 0.5
          ? Math.min(totalDuration, start + defaultDur)
          : start + defaultDur;
      const newLayer: OverlayLayerItem = {
        id: makeId('sticker'),
        assetId: `sticker-${stickerKind}`,
        kind: 'sticker',
        stickerKind,
        name: def.label,
        url: def.dataUrl,
        thumbnailUrl: def.dataUrl,
        sourceDuration: 0,
        sourceTrimStart: 0,
        startTime: start,
        endTime: Math.max(start + 0.5, end),
        x: 0.5,
        y: 0.5,
        width: def.defaultWidth,
        baseWidth: def.defaultWidth,
        scale: 1.0,
        aspectRatio: def.aspectRatio,
        opacity: 1,
        animation: def.animated ? 'pop' : 'none',
        bgRemoval: {...DEFAULT_BG_REMOVAL, replacementType: 'transparent'},
      };
      setOverlayLayers((prev) => [...prev, newLayer]);
      setSelectedItem({track: 'overlay', id: newLayer.id});
      setActiveBottomTool('sticker');
    },
    [currentTime, totalDuration]
  );

  const handleUploadCustomSticker = useCallback(
    async (file: File) => {
      if (!isSupportedImage(file)) {
        setUploadError(
          'Please upload an image file (PNG, WebP, JPG, GIF) as a custom sticker.'
        );
        return;
      }
      setUploadError(null);
      const objectUrl = URL.createObjectURL(file);
      urlsRef.current.add(objectUrl);

      let aspectRatio = 1;
      try {
        const meta = await extractImageMetadata(objectUrl);
        if (meta.width > 0 && meta.height > 0) {
          aspectRatio = meta.width / meta.height;
        }
      } catch {
        aspectRatio = 1;
      }

      const start = Math.max(0, Number(currentTime.toFixed(2)));
      const defaultDur = 3;
      const end =
        totalDuration > start + 0.5
          ? Math.min(totalDuration, start + defaultDur)
          : start + defaultDur;
      const defaultWidth = 0.26;

      const newLayer: OverlayLayerItem = {
        id: makeId('sticker-custom'),
        assetId: makeId('sticker-asset'),
        kind: 'image',
        isCustomSticker: true,
        name: file.name.replace(/\.[^.]+$/, '') || 'Custom Sticker',
        url: objectUrl,
        thumbnailUrl: objectUrl,
        sourceDuration: 0,
        sourceTrimStart: 0,
        startTime: start,
        endTime: Math.max(start + 0.5, end),
        x: 0.5,
        y: 0.5,
        width: defaultWidth,
        baseWidth: defaultWidth,
        scale: 1.0,
        aspectRatio,
        opacity: 1,
        animation: 'pop',
        bgRemoval: {...DEFAULT_BG_REMOVAL, replacementType: 'transparent'},
      };

      setOverlayLayers((prev) => [...prev, newLayer]);
      setSelectedItem({track: 'overlay', id: newLayer.id});
      setActiveBottomTool('sticker');
    },
    [currentTime, totalDuration]
  );

  const handleAddJitLogoWatermark = useCallback(
    async (corner: WatermarkCorner) => {
      let aspectRatio = 0.95;
      try {
        const meta = await extractImageMetadata(JIT_LOGO_URL);
        if (meta.width > 0 && meta.height > 0) {
          aspectRatio = meta.width / meta.height;
        }
      } catch {
        aspectRatio = 0.95;
      }
      const {x, y} = WATERMARK_CORNER_POSITIONS[corner];
      const newLayer: OverlayLayerItem = {
        id: makeId('watermark'),
        assetId: 'jit-watermark',
        kind: 'image',
        isLogo: true,
        name: 'JIT Logo Watermark',
        url: JIT_LOGO_URL,
        thumbnailUrl: JIT_LOGO_URL,
        sourceDuration: 0,
        sourceTrimStart: 0,
        startTime: 0,
        endTime: Math.max(4, totalDuration > 0 ? Number(totalDuration.toFixed(2)) : 5),
        x,
        y,
        width: 0.14,
        aspectRatio,
        opacity: 0.92,
        bgRemoval: {...DEFAULT_BG_REMOVAL, replacementType: 'transparent'},
      };
      setOverlayLayers((prev) => [...prev, newLayer]);
      setSelectedItem({track: 'overlay', id: newLayer.id});
    },
    [totalDuration]
  );

  const handleUploadCustomLogo = useCallback(
    async (file: File, corner: WatermarkCorner) => {
      if (!isSupportedImage(file)) {
        setUploadError('Please upload an image file (PNG, WebP, JPG) for your logo.');
        return;
      }
      setUploadError(null);
      const objectUrl = URL.createObjectURL(file);
      urlsRef.current.add(objectUrl);

      let aspectRatio = 1;
      try {
        const meta = await extractImageMetadata(objectUrl);
        if (meta.width > 0 && meta.height > 0) {
          aspectRatio = meta.width / meta.height;
        }
      } catch {
        aspectRatio = 1;
      }

      const {x, y} = WATERMARK_CORNER_POSITIONS[corner];
      const newLayer: OverlayLayerItem = {
        id: makeId('logo'),
        assetId: makeId('logo-asset'),
        kind: 'image',
        isLogo: true,
        name: file.name.replace(/\.[^.]+$/, '') || 'Custom Logo',
        url: objectUrl,
        thumbnailUrl: objectUrl,
        sourceDuration: 0,
        sourceTrimStart: 0,
        startTime: 0,
        endTime: Math.max(
          4,
          totalDuration > 0 ? Number(totalDuration.toFixed(2)) : 5
        ),
        x,
        y,
        width: 0.2,
        aspectRatio,
        opacity: 0.85,
        bgRemoval: {...DEFAULT_BG_REMOVAL, replacementType: 'transparent'},
      };

      setOverlayLayers((prev) => [...prev, newLayer]);
      setSelectedItem({track: 'overlay', id: newLayer.id});
      setActiveBottomTool('logo');
    },
    [totalDuration]
  );

  // Built-in Synthesized SFX Insertion at Playhead
  const handleAddBuiltInSfx = useCallback(
    async (kind: BuiltInSfxKind) => {
      const def =
        BUILT_IN_SFX_LIST.find((s) => s.kind === kind) ?? BUILT_IN_SFX_LIST[0];
      const asset = await generateBuiltInSfxAsset(kind);
      const start = Math.max(0, Number(currentTime.toFixed(2)));
      const clip: TimelineAudioClip = {
        id: makeId('sfx'),
        assetId: `sfx-${kind}`,
        name: `SFX · ${def.name}`,
        url: asset.url,
        sourceDuration: asset.duration,
        startTime: start,
        trimStart: 0,
        trimEnd: asset.duration,
        volume: 1,
        isSfx: true,
      };
      setAudioClips((prev) => [...prev, clip]);
      setSelectedItem({track: 'audio', id: clip.id});
    },
    [currentTime]
  );

  // Voiceover Recording Insertion & Video Audio Extraction
  const handleAddRecordedVoiceover = useCallback(
    (blob: Blob, startTime: number, durationSec: number) => {
      const objectUrl = URL.createObjectURL(blob);
      urlsRef.current.add(objectUrl);
      const safeDuration = Math.max(0.25, durationSec);
      const label = `Voiceover ${new Date().toLocaleTimeString([], {
        minute: '2-digit',
        second: '2-digit',
      })}`;
      const assetId = makeId('vo-asset');
      const clipId = makeId('vo');

      const asset: AudioAsset = {
        id: assetId,
        name: label,
        url: objectUrl,
        size: blob.size,
        duration: safeDuration,
      };
      const clip: TimelineAudioClip = {
        id: clipId,
        assetId,
        name: label,
        url: objectUrl,
        sourceDuration: safeDuration,
        startTime: Math.max(0, Number(startTime.toFixed(2))),
        trimStart: 0,
        trimEnd: safeDuration,
        volume: 1.2,
        isVoiceover: true,
      };

      setAudioAssets((prev) => [...prev, asset]);
      setAudioClips((prev) => [...prev, clip]);
      setSelectedItem({track: 'audio', id: clipId});
      setAudioToolError(null);

      void extractAudioDuration(objectUrl).then((measured) => {
        if (Number.isFinite(measured) && measured > 0.25) {
          setAudioAssets((prev) =>
            prev.map((a) => (a.id === assetId ? {...a, duration: measured} : a))
          );
          setAudioClips((prev) =>
            prev.map((c) =>
              c.id === clipId
                ? {...c, sourceDuration: measured, trimEnd: measured}
                : c
            )
          );
        }
      });
    },
    []
  );

  const handleExtractVideoAudio = useCallback(
    async (clipId?: string) => {
      const activeSeg = resolveVideoStateAtTime(
        videoSegments,
        currentTime
      ).primary;
      const target =
        (clipId ? videoClips.find((c) => c.id === clipId) : null) ??
        (selectedVideoClipId
          ? videoClips.find((c) => c.id === selectedVideoClipId)
          : null) ??
        activeSeg?.clip ??
        videoClips.find((c) => c.kind === 'video') ??
        null;

      if (!target || target.kind !== 'video') {
        setAudioToolError('Select a video clip on the timeline to extract audio.');
        return;
      }

      setIsExtractingAudio(true);
      setAudioToolError(null);
      try {
        const {blob, duration} = await extractAudioWavFromVideoUrl(
          target.url,
          target.trimStart,
          target.trimEnd
        );
        const objectUrl = URL.createObjectURL(blob);
        urlsRef.current.add(objectUrl);

        const seg = videoSegments.find((s) => s.clip.id === target.id);
        const startTime = Math.max(
          0,
          Number((seg ? seg.timelineStart : currentTime).toFixed(2))
        );
        const cleanName = target.name.replace(/\.[^.]+$/, '') || 'Clip';
        const label = `Audio · ${cleanName}`;
        const assetId = makeId('extracted-audio');
        const newClipId = makeId('aclip');

        const asset: AudioAsset = {
          id: assetId,
          name: label,
          url: objectUrl,
          size: blob.size,
          duration,
        };
        const clip: TimelineAudioClip = {
          id: newClipId,
          assetId,
          name: label,
          url: objectUrl,
          sourceDuration: duration,
          startTime,
          trimStart: 0,
          trimEnd: duration,
          volume: 1,
        };

        setAudioAssets((prev) => [...prev, asset]);
        setAudioClips((prev) => [...prev, clip]);
        setSelectedItem({track: 'audio', id: newClipId});
      } catch (err) {
        setAudioToolError(
          err instanceof Error
            ? err.message
            : 'Unable to extract audio from this video clip.'
        );
      } finally {
        setIsExtractingAudio(false);
      }
    },
    [videoClips, selectedVideoClipId, videoSegments, currentTime]
  );

  const handleStartVoiceoverPlayback = useCallback((atTime: number) => {
    setCurrentTime(Math.max(0, atTime));
    ensureAudioReadyRef.current?.();
    setIsPlaying(true);
  }, []);

  const handleStopVoiceoverPlayback = useCallback(() => {
    setIsPlaying(false);
  }, []);

  // Text Overlays
  const handleAddTextOverlay = useCallback(() => {
    const start = Math.max(0, Number(currentTime.toFixed(2)));
    const defaultDur = 3;
    const end =
      totalDuration > start + 0.5
        ? Math.min(totalDuration, start + defaultDur)
        : start + defaultDur;

    const item: TextOverlayItem = {
      id: makeId('text'),
      text: 'Your Title Here',
      x: 0.5,
      y: 0.5,
      fontFamily: 'Poppins',
      fontSize: 42,
      color: '#FFFFFF',
      opacity: 1,
      backgroundColor: '#000000',
      backgroundOpacity: 0.85,
      hasBackground: true,
      hasOutline: false,
      hasShadow: true,
      startTime: start,
      endTime: Math.max(start + 0.5, end),
    };
    setTextOverlays((prev) => [...prev, item]);
    setSelectedItem({track: 'text', id: item.id});
    setActiveBottomTool('text');
  }, [currentTime, totalDuration]);

  const handleSelectTextOverlay = useCallback((id: string) => {
    setSelectedItem({track: 'text', id});
    setActiveBottomTool('text');
  }, []);

  const handleUpdateTextOverlay = useCallback(
    (id: string, patch: Partial<TextOverlayItem>) => {
      setTextOverlays((prev) =>
        prev.map((item) => (item.id === id ? {...item, ...patch} : item))
      );
    },
    []
  );

  const handleDeleteTextOverlay = useCallback(
    (id: string) => {
      setTextOverlays((prev) => prev.filter((item) => item.id !== id));
      if (selectedItem?.track === 'text' && selectedItem.id === id) {
        setSelectedItem(null);
      }
    },
    [selectedItem]
  );

  // AI Studio Caption Insertion
  const handleAddAICaption = useCallback((caption: AIStudioCaption) => {
    const start = Math.max(0, Number(caption.startTime.toFixed(2)));
    const end = Math.max(start + 0.5, Number(caption.endTime.toFixed(2)));
    const newItem: TextOverlayItem = {
      id: makeId('text'),
      text: caption.text,
      x: 0.5,
      y: 0.82,
      fontFamily: 'Outfit',
      fontSize: 36,
      color: '#FFFFFF',
      backgroundColor: '#09090B',
      hasBackground: true,
      startTime: start,
      endTime: end,
    };
    setTextOverlays((prev) => [...prev, newItem]);
    setSelectedItem({track: 'text', id: newItem.id});
  }, []);

  const handleAddAllAICaptions = useCallback((captions: AIStudioCaption[]) => {
    const created: TextOverlayItem[] = captions.map((caption) => {
      const start = Math.max(0, Number(caption.startTime.toFixed(2)));
      const end = Math.max(start + 0.5, Number(caption.endTime.toFixed(2)));
      return {
        id: makeId('text'),
        text: caption.text,
        x: 0.5,
        y: 0.82,
        fontFamily: 'Outfit',
        fontSize: 36,
        color: '#FFFFFF',
        backgroundColor: '#09090B',
        hasBackground: true,
        startTime: start,
        endTime: end,
      };
    });
    setTextOverlays((prev) => [...prev, ...created]);
    if (created[0]) {
      setSelectedItem({track: 'text', id: created[0].id});
    }
  }, []);

  // Timeline Split & Delete & Trim
  const handleSplitSelected = useCallback(() => {
    if (!selectedItem || selectedItem.track === 'video') {
      const segments = computeVideoTimelineSegments(
        videoClips,
        audioSettings.playbackSpeed,
        effectItems
      );
      const seg =
        (selectedItem?.track === 'video'
          ? segments.find((s) => s.clip.id === selectedItem.id)
          : null) ?? resolveVideoStateAtTime(segments, currentTime).primary;
      if (!seg) return;
      if (
        currentTime <= seg.timelineStart + 0.05 ||
        currentTime >= seg.timelineEnd - 0.05
      ) {
        return;
      }

      const isStill = seg.clip.kind === 'freeze' || seg.clip.kind === 'image';
      const splitSourceTime = isStill
        ? seg.clip.trimStart + (currentTime - seg.timelineStart)
        : resolveSegmentSourceTime(
            seg,
            currentTime,
            audioSettings.playbackSpeed,
            effectItems
          );

      const firstHalf: TimelineVideoClip = {
        ...seg.clip,
        ...(seg.clip.filters ? {filters: {...seg.clip.filters}} : {}),
        ...(seg.clip.reversed
          ? {trimStart: splitSourceTime}
          : {trimEnd: splitSourceTime}),
      };
      const secondHalf: TimelineVideoClip = {
        ...seg.clip,
        id: makeId(
          seg.clip.kind === 'freeze'
            ? 'freeze'
            : seg.clip.kind === 'image'
              ? 'imgclip'
              : 'vclip'
        ),
        ...(seg.clip.filters ? {filters: {...seg.clip.filters}} : {}),
        ...(seg.clip.reversed
          ? {trimEnd: splitSourceTime}
          : {trimStart: splitSourceTime}),
        transitionIn: {...DEFAULT_TRANSITION},
      };

      setIsPlaying(false);
      setVideoClips((prev) => {
        const idx = prev.findIndex((c) => c.id === seg.clip.id);
        if (idx === -1) return prev;
        const copy = [...prev];
        copy.splice(idx, 1, firstHalf, secondHalf);
        return copy;
      });
      setSelectedItem({track: 'video', id: secondHalf.id});
    } else if (selectedItem.track === 'overlay') {
      const ov = overlayLayers.find((o) => o.id === selectedItem.id);
      if (!ov) return;
      if (
        currentTime <= ov.startTime + 0.05 ||
        currentTime >= ov.endTime - 0.05
      ) {
        return;
      }
      const offset = currentTime - ov.startTime;
      const firstHalf: OverlayLayerItem = {
        ...ov,
        endTime: currentTime,
      };
      const secondHalf: OverlayLayerItem = {
        ...ov,
        id: makeId('overlay'),
        startTime: currentTime,
        sourceTrimStart:
          ov.kind === 'video' ? ov.sourceTrimStart + offset : ov.sourceTrimStart,
        bgRemoval: {...ov.bgRemoval},
      };
      setIsPlaying(false);
      setOverlayLayers((prev) => {
        const idx = prev.findIndex((o) => o.id === ov.id);
        if (idx === -1) return prev;
        const copy = [...prev];
        copy.splice(idx, 1, firstHalf, secondHalf);
        return copy;
      });
      setSelectedItem({track: 'overlay', id: secondHalf.id});
    } else if (selectedItem.track === 'audio') {
      const clip = audioClips.find((c) => c.id === selectedItem.id);
      if (!clip) return;
      const clipEnd = clip.startTime + (clip.trimEnd - clip.trimStart);
      if (
        currentTime <= clip.startTime + 0.05 ||
        currentTime >= clipEnd - 0.05
      ) {
        return;
      }
      const splitOffset = currentTime - clip.startTime;
      const splitSource = clip.trimStart + splitOffset;

      const firstHalf: TimelineAudioClip = {
        ...clip,
        trimEnd: splitSource,
      };
      const secondHalf: TimelineAudioClip = {
        ...clip,
        id: makeId('aclip'),
        startTime: currentTime,
        trimStart: splitSource,
      };

      setIsPlaying(false);
      setAudioClips((prev) => {
        const idx = prev.findIndex((c) => c.id === clip.id);
        if (idx === -1) return prev;
        const copy = [...prev];
        copy.splice(idx, 1, firstHalf, secondHalf);
        return copy;
      });
      setSelectedItem({track: 'audio', id: secondHalf.id});
    } else if (selectedItem.track === 'text') {
      const txt = textOverlays.find((t) => t.id === selectedItem.id);
      if (!txt) return;
      if (
        currentTime <= txt.startTime + 0.05 ||
        currentTime >= txt.endTime - 0.05
      ) {
        return;
      }

      const firstHalf: TextOverlayItem = {
        ...txt,
        endTime: currentTime,
      };
      const secondHalf: TextOverlayItem = {
        ...txt,
        id: makeId('text'),
        startTime: currentTime,
      };

      setIsPlaying(false);
      setTextOverlays((prev) => {
        const idx = prev.findIndex((t) => t.id === txt.id);
        if (idx === -1) return prev;
        const copy = [...prev];
        copy.splice(idx, 1, firstHalf, secondHalf);
        return copy;
      });
      setSelectedItem({track: 'text', id: secondHalf.id});
    } else if (selectedItem.track === 'effect') {
      const ef = effectItems.find((e) => e.id === selectedItem.id);
      if (!ef) return;
      if (
        currentTime <= ef.startTime + 0.05 ||
        currentTime >= ef.endTime - 0.05
      ) {
        return;
      }
      const firstHalf: TimelineEffectItem = {
        ...ef,
        endTime: currentTime,
      };
      const secondHalf: TimelineEffectItem = {
        ...ef,
        id: makeId('effect'),
        startTime: currentTime,
      };
      setIsPlaying(false);
      setEffectItems((prev) => {
        const idx = prev.findIndex((e) => e.id === ef.id);
        if (idx === -1) return prev;
        const copy = [...prev];
        copy.splice(idx, 1, firstHalf, secondHalf);
        return copy;
      });
      setSelectedItem({track: 'effect', id: secondHalf.id});
    }
  }, [
    selectedItem,
    videoClips,
    effectItems,
    overlayLayers,
    audioClips,
    textOverlays,
    audioSettings.playbackSpeed,
    currentTime,
  ]);

  const handleDeleteSpecificItem = useCallback(
    (target: NonNullable<SelectedTimelineItem>) => {
      setIsPlaying(false);
      if (target.track === 'video') {
        setVideoClips((prev) => {
          const filtered = prev.filter((c) => c.id !== target.id);
          if (filtered.length > 0 && filtered[0].transitionIn.type !== 'none') {
            filtered[0] = {
              ...filtered[0],
              transitionIn: {...DEFAULT_TRANSITION},
            };
          }
          return filtered;
        });
      } else if (target.track === 'effect') {
        setEffectItems((prev) => prev.filter((e) => e.id !== target.id));
      } else if (target.track === 'overlay') {
        clearMaskCache(`overlay-${target.id}`);
        setOverlayLayers((prev) => prev.filter((o) => o.id !== target.id));
        if (bgTargetKey === target.id) {
          setBgTargetKey('main');
        }
      } else if (target.track === 'audio') {
        setAudioClips((prev) => prev.filter((c) => c.id !== target.id));
        if (beatSync?.clipId === target.id) {
          setBeatSync(null);
        }
      } else if (target.track === 'text') {
        setTextOverlays((prev) => prev.filter((t) => t.id !== target.id));
      }

      setSelectedItem((prev) =>
        prev?.track === target.track && prev.id === target.id ? null : prev
      );
    },
    [bgTargetKey, beatSync]
  );

  const handleDeleteSelected = useCallback(() => {
    if (!selectedItem) return;
    handleDeleteSpecificItem(selectedItem);
  }, [selectedItem, handleDeleteSpecificItem]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isFullPreview) {
        setIsFullPreview(false);
        return;
      }

      const targetEl = e.target as HTMLElement | null;
      const isTextInputFocused = (() => {
        if (!targetEl) return false;
        const tag = targetEl.tagName;
        if (
          tag === 'TEXTAREA' ||
          tag === 'SELECT' ||
          targetEl.isContentEditable
        ) {
          return true;
        }
        if (tag === 'INPUT') {
          const inputType = (targetEl as HTMLInputElement).type;
          return (
            inputType !== 'range' &&
            inputType !== 'checkbox' &&
            inputType !== 'button' &&
            inputType !== 'radio'
          );
        }
        return false;
      })();

      if (isTextInputFocused) return;

      if (
        (e.key === 'Delete' || e.key === 'Backspace') &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey
      ) {
        if (selectedItem) {
          e.preventDefault();
          handleDeleteSelected();
        }
        return;
      }

      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;

      const key = e.key.toLowerCase();
      if (key === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
      } else if (key === 'y' && !e.shiftKey) {
        e.preventDefault();
        handleRedo();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isFullPreview, handleUndo, handleRedo, selectedItem, handleDeleteSelected]);

  const handleTrimVideoClip = useCallback(
    (id: string, trimStart: number, trimEnd: number) => {
      setVideoClips((prev) =>
        prev.map((c) => (c.id === id ? {...c, trimStart, trimEnd} : c))
      );
    },
    []
  );

  const handleUpdateAudioClip = useCallback(
    (id: string, patch: Partial<TimelineAudioClip>) => {
      setAudioClips((prev) =>
        prev.map((c) => (c.id === id ? {...c, ...patch} : c))
      );
    },
    []
  );

  // Per-Clip Filters & Rotation/Flip (falling back to global state when no main clips exist)
  const handleUpdateFilters = useCallback(
    (patch: Partial<VideoFilters>) => {
      if (activeVideoClip) {
        const targetId = activeVideoClip.id;
        setVideoClips((prev) =>
          prev.map((c) =>
            c.id === targetId
              ? {...c, filters: {...(c.filters ?? filters), ...patch}}
              : c
          )
        );
        return;
      }
      setFilters((prev) => ({...prev, ...patch}));
    },
    [activeVideoClip, filters]
  );

  const handleApplyFilterPreset = useCallback(
    (preset: FilterPreset) => {
      const presetValues = FILTER_PRESET_VALUES[preset];
      if (activeVideoClip) {
        const targetId = activeVideoClip.id;
        setVideoClips((prev) =>
          prev.map((c) => {
            if (c.id !== targetId) return c;
            const prevFilters = c.filters ?? filters;
            return {
              ...c,
              filters: {
                preset,
                ...presetValues,
                faceGlow: prevFilters.faceGlow,
              },
            };
          })
        );
        return;
      }
      setFilters((prev) => ({
        preset,
        ...presetValues,
        faceGlow: prev.faceGlow,
      }));
    },
    [activeVideoClip, filters]
  );

  const handleResetFilters = useCallback(() => {
    if (activeVideoClip) {
      const targetId = activeVideoClip.id;
      setVideoClips((prev) =>
        prev.map((c) =>
          c.id === targetId ? {...c, filters: {...DEFAULT_FILTERS}} : c
        )
      );
      return;
    }
    setFilters(DEFAULT_FILTERS);
  }, [activeVideoClip]);

  const handleUpdateMotionTransform = useCallback(
    (patch: Partial<MotionTransform>) => {
      const hasPerClipKeys =
        patch.rotate !== undefined ||
        patch.flipH !== undefined ||
        patch.flipV !== undefined;

      if (activeVideoClip && hasPerClipKeys) {
        const targetId = activeVideoClip.id;
        setVideoClips((prev) =>
          prev.map((c) =>
            c.id === targetId
              ? {
                  ...c,
                  ...(patch.rotate !== undefined ? {rotate: patch.rotate} : {}),
                  ...(patch.flipH !== undefined ? {flipH: patch.flipH} : {}),
                  ...(patch.flipV !== undefined ? {flipV: patch.flipV} : {}),
                }
              : c
          )
        );
      }

      const globalPatch: Partial<MotionTransform> = {};
      if (patch.zoom !== undefined) globalPatch.zoom = patch.zoom;
      if (patch.panX !== undefined) globalPatch.panX = patch.panX;
      if (patch.panY !== undefined) globalPatch.panY = patch.panY;
      if (patch.preset !== undefined) globalPatch.preset = patch.preset;
      if (!activeVideoClip) {
        if (patch.rotate !== undefined) globalPatch.rotate = patch.rotate;
        if (patch.flipH !== undefined) globalPatch.flipH = patch.flipH;
        if (patch.flipV !== undefined) globalPatch.flipV = patch.flipV;
      }

      if (Object.keys(globalPatch).length > 0) {
        setMotionTransform((prev) => ({...prev, ...globalPatch}));
      }
    },
    [activeVideoClip]
  );

  const handleResetMotionTransform = useCallback(() => {
    if (activeVideoClip) {
      const targetId = activeVideoClip.id;
      setVideoClips((prev) =>
        prev.map((c) =>
          c.id === targetId ? {...c, rotate: 0, flipH: false, flipV: false} : c
        )
      );
    }
    setMotionTransform(DEFAULT_MOTION_TRANSFORM);
  }, [activeVideoClip]);

  const handleCaptureFrameDataUrl = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || (videoClips.length === 0 && overlayLayers.length === 0)) {
      return null;
    }
    try {
      return canvas.toDataURL('image/jpeg', 0.7);
    } catch {
      return null;
    }
  }, [videoClips.length, overlayLayers.length]);

  // Export Video
  const handleStartExport = useCallback(async () => {
    if (
      (videoClips.length === 0 && overlayLayers.length === 0) ||
      isExporting
    ) {
      return;
    }

    setIsPlaying(false);
    setCurrentTime(0);
    setSelectedItem(null);
    setExportError(null);
    setExportProgress(0);
    setExportPhase('Rendering 1080p Full HD Video... (0%)');
    if (exportDownloadUrl) {
      URL.revokeObjectURL(exportDownloadUrl);
      urlsRef.current.delete(exportDownloadUrl);
      setExportDownloadUrl(null);
    }

    const controller = new AbortController();
    exportAbortRef.current = controller;
    setExportModalOpen(true);
    setIsExporting(true);

    try {
      const result = await exportEditedVideo({
        videoClips,
        effectItems,
        overlayLayers,
        audioClips,
        textOverlays,
        aspectRatio,
        fitMode,
        filters,
        motionTransform,
        mainBgRemoval,
        audioSettings,
        beatTimes,
        onProgress: (pct, phase) => {
          setExportProgress(pct);
          setExportPhase(phase);
        },
        signal: controller.signal,
      });

      const filename = `jit-video-export-${Date.now()}.${result.extension}`;
      const blobUrl = URL.createObjectURL(result.blob);
      urlsRef.current.add(blobUrl);

      setExportFilename(filename);
      setExportDownloadUrl(blobUrl);
      setIsExporting(false);

      const anchor = document.createElement('a');
      anchor.href = blobUrl;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
    } catch (err) {
      setIsExporting(false);
      const message =
        err instanceof Error ? err.message : 'Failed to export video.';
      if (message === 'Export cancelled.') {
        setExportModalOpen(false);
      } else {
        setExportError(message);
      }
    } finally {
      exportAbortRef.current = null;
    }
  }, [
    videoClips,
    effectItems,
    overlayLayers,
    audioClips,
    textOverlays,
    aspectRatio,
    fitMode,
    filters,
    motionTransform,
    mainBgRemoval,
    audioSettings,
    beatTimes,
    isExporting,
    exportDownloadUrl,
  ]);

  const handleCancelExport = useCallback(() => {
    exportAbortRef.current?.abort();
  }, []);

  const clipNames = useMemo(
    () => videoClips.map((c) => c.name),
    [videoClips]
  );

  const handleSelectTimelineItem = useCallback(
    (item: SelectedTimelineItem) => {
      setSelectedItem(item);
      if (item?.track === 'overlay') {
        const target = overlayLayers.find((o) => o.id === item.id);
        if (target && target.kind !== 'sticker' && !target.isCustomSticker) {
          setBgTargetKey(item.id);
        }
        if (target?.isLogo || target?.assetId === 'jit-watermark') {
          setActiveBottomTool('logo');
        } else if (target?.kind === 'sticker' || target?.isCustomSticker) {
          setActiveBottomTool('sticker');
        }
      } else if (item?.track === 'video') {
        setBgTargetKey('main');
      } else if (item?.track === 'effect') {
        setActiveBottomTool('effect');
      } else if (item?.track === 'text') {
        setActiveBottomTool('text');
      } else if (item?.track === 'audio') {
        setActiveBottomTool('music');
      }
    },
    [overlayLayers]
  );

  const previewNode = (
    <PreviewCanvasPlayer
      videoClips={videoClips}
      effectItems={effectItems}
      overlayLayers={overlayLayers}
      audioClips={audioClips}
      textOverlays={textOverlays}
      selectedOverlayId={selectedOverlayId}
      selectedTextId={selectedTextId}
      aspectRatio={aspectRatio}
      fitMode={fitMode}
      filters={filters}
      motionTransform={motionTransform}
      mainBgRemoval={mainBgRemoval}
      audioSettings={audioSettings}
      beatTimes={beatTimes}
      currentTime={currentTime}
      totalDuration={totalDuration}
      isPlaying={isPlaying}
      isFullPreview={isFullPreview}
      isExporting={isExporting}
      onTimeChange={setCurrentTime}
      onPlayStateChange={setIsPlaying}
      onSelectOverlay={(id) => {
        handleSelectOverlay(id);
        const layer = overlayLayers.find((l) => l.id === id);
        if (layer?.isLogo || layer?.assetId === 'jit-watermark') {
          setActiveBottomTool('logo');
        } else if (layer?.kind === 'sticker' || layer?.isCustomSticker) {
          setActiveBottomTool('sticker');
        } else {
          setActiveBottomTool('pip');
        }
      }}
      onUpdateOverlay={handleUpdateOverlay}
      onDeleteSelectedOverlay={handleDeleteOverlay}
      onSelectTextOverlay={handleSelectTextOverlay}
      onUpdateTextOverlay={handleUpdateTextOverlay}
      onDeleteSelectedText={handleDeleteTextOverlay}
      onClearSelection={() => setSelectedItem(null)}
      onOpenUpload={() => triggerMediaPicker({mode: 'end'})}
      canvasRef={canvasRef}
      captureRawFrameRef={captureRawFrameRef}
      ensureAudioReadyRef={ensureAudioReadyRef}
    />
  );

  return (
    <div className="h-[100dvh] w-screen overflow-hidden bg-[#0B0D10] text-zinc-100 flex flex-col pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
      <Header
        canExport={videoClips.length > 0 || overlayLayers.length > 0}
        isExporting={isExporting}
        onExportClick={handleStartExport}
        saveStatus={saveStatus}
        hasProjectData={hasProjectData}
        onSaveProjectNow={handleSaveProjectNow}
        onRequestDeleteProject={() => setDeleteConfirmOpen(true)}
        aspectRatio={aspectRatio}
        onAspectRatioChange={setAspectRatio}
        fitMode={fitMode}
        onFitModeChange={setFitMode}
      />

      <input
        ref={fileInputRef}
        type="file"
        accept="video/*,image/*,.mp4,.webm,.mov,.m4v,.png,.jpg,.jpeg,.webp,.gif"
        multiple
        onChange={handleFileInputChange}
        className="sr-only"
        aria-label="Upload video or photo files"
      />

      {uploadError && (
        <div
          role="alert"
          className="shrink-0 bg-amber-500/15 border-b border-amber-500/30 px-3 py-1 text-[11px] text-amber-200 flex items-center justify-between"
        >
          <span>{uploadError}</span>
          <button
            type="button"
            onClick={() => setUploadError(null)}
            className="text-amber-200 hover:text-white font-semibold px-1.5"
          >
            Dismiss
          </button>
        </div>
      )}

      <main className="flex-1 min-h-0 flex flex-col overflow-hidden">
        {/* Top 48% (or 100% in Full Preview): 100% Pure Unobstructed Video Preview Canvas */}
        <div
          className={
            isFullPreview
              ? 'flex-1 min-h-0 flex overflow-hidden'
              : 'flex-[48] min-h-0 flex flex-col overflow-hidden'
          }
        >
          {previewNode}
        </div>

        {/* Slim Playback Control Strip */}
        <PlaybackControlStrip
          currentTime={currentTime}
          totalDuration={totalDuration}
          isPlaying={isPlaying}
          canUndo={historyCounts.canUndo}
          canRedo={historyCounts.canRedo}
          isFullscreen={isFullPreview || isDocFullscreen}
          onResetToStart={handleResetToStart}
          onTogglePlay={handleTogglePlay}
          onUndo={handleUndo}
          onRedo={handleRedo}
          onToggleFullscreen={() => {
            void handleToggleFullscreen();
          }}
        />

        {!isFullPreview && (
          <>
            {/* Middle 26%: Fixed-Center-Playhead Scrolling Multi-Track Timeline */}
            <div className="flex-[26] min-h-[124px] flex flex-col overflow-hidden">
              <TimelinePanel
                videoClips={videoClips}
                effectItems={effectItems}
                overlayLayers={overlayLayers}
                audioClips={audioClips}
                textOverlays={textOverlays}
                selectedItem={selectedItem}
                currentTime={currentTime}
                totalDuration={totalDuration}
                playbackSpeed={audioSettings.playbackSpeed}
                beatTimes={beatTimes}
                onSelectItem={handleSelectTimelineItem}
                onDeleteItem={handleDeleteSpecificItem}
                onSeek={(time) => {
                  setIsPlaying(false);
                  setCurrentTime(time);
                }}
                onOpenTransitionForClip={handleOpenTransitionForClip}
                onInsertAtIndex={(insertIndex) =>
                  triggerMediaPicker({mode: 'at-index', index: insertIndex})
                }
                onOpenUpload={() => triggerMediaPicker({mode: 'end'})}
                onTrimVideoClip={handleTrimVideoClip}
                onUpdateEffectItem={handleUpdateEffectItem}
                onUpdateOverlay={handleUpdateOverlay}
                onUpdateAudioClip={handleUpdateAudioClip}
                onUpdateTextOverlay={handleUpdateTextOverlay}
              />
            </div>

            {/* Bottom 20%: Docked Icon Toolbar & Sub-Option Tray */}
            <div
              className={`${
                activeBottomTool === 'text'
                  ? 'flex-[34] min-h-[160px] max-h-[38vh]'
                  : activeBottomTool
                    ? 'flex-[26] min-h-[136px] max-h-[240px]'
                    : 'flex-[20] min-h-[80px] max-h-[112px]'
              } flex flex-col overflow-hidden transition-all duration-150`}
            >
              <BottomToolDock
                activeTool={activeBottomTool}
                onSelectTool={handleSelectBottomTool}
                selectedItem={selectedItem}
                currentTime={currentTime}
                totalDuration={totalDuration}
                canSplit={canSplit}
                canFreeze={canFreeze}
                onSplitSelected={handleSplitSelected}
                onInsertHere={() =>
                  triggerMediaPicker({mode: 'playhead', time: currentTime})
                }
                onFreezeFrame={handleFreezeFrame}
                onDeleteSelected={handleDeleteSelected}
                videoClips={videoClips}
                selectedVideoClipId={selectedVideoClipId}
                transitionTargetClipId={transitionTargetClipId}
                onSelectVideoClip={(id) => setSelectedItem({track: 'video', id})}
                onTrimVideoClip={handleTrimVideoClip}
                onToggleReverseClip={handleToggleReverseClip}
                onUpdateClipTransition={handleUpdateClipTransition}
                onApplyTransitionToAll={handleApplyTransitionToAll}
                motionTransform={effectiveMotionTransform}
                onUpdateMotionTransform={handleUpdateMotionTransform}
                onResetMotionTransform={handleResetMotionTransform}
                effectItems={effectItems}
                selectedEffect={selectedEffect}
                onSelectEffectItem={handleSelectEffectItem}
                onAddTimelineEffect={handleAddTimelineEffect}
                onUpdateEffectItem={handleUpdateEffectItem}
                onDeleteEffectItem={handleDeleteEffectItem}
                filters={effectiveFilters}
                onUpdateFilters={handleUpdateFilters}
                onApplyFilterPreset={handleApplyFilterPreset}
                onResetFilters={handleResetFilters}
                mediaAssets={mediaAssets}
                onTriggerMediaUpload={() =>
                  triggerMediaPicker({
                    mode: videoClips.length === 0 ? 'end' : 'library',
                  })
                }
                onAddVideoToTimeline={handleAddVideoToTimeline}
                onAddOverlayToTimeline={handleAddOverlayToTimeline}
                onRemoveMediaAsset={handleRemoveAsset}
                overlayLayers={overlayLayers}
                selectedOverlay={selectedOverlay}
                onSelectOverlay={handleSelectOverlay}
                onUpdateOverlay={handleUpdateOverlay}
                onDeleteOverlay={handleDeleteOverlay}
                onAddStickerOverlay={handleAddStickerOverlay}
                onUploadCustomSticker={(file) => {
                  void handleUploadCustomSticker(file);
                }}
                onAddJitLogoWatermark={(corner) => {
                  void handleAddJitLogoWatermark(corner);
                }}
                onUploadCustomLogo={(file, corner) => {
                  void handleUploadCustomLogo(file, corner);
                }}
                bgTargetKey={bgTargetKey}
                onChangeBgTargetKey={setBgTargetKey}
                mainBgRemoval={mainBgRemoval}
                onUpdateMainBgRemoval={handleUpdateMainBgRemoval}
                onUpdateOverlayBgRemoval={handleUpdateOverlayBgRemoval}
                onUploadBackgroundReplacement={handleUploadBackgroundReplacement}
                textOverlays={textOverlays}
                selectedTextId={selectedTextId}
                onAddTextOverlay={handleAddTextOverlay}
                onSelectTextOverlay={handleSelectTextOverlay}
                onUpdateTextOverlay={handleUpdateTextOverlay}
                onDeleteTextOverlay={handleDeleteTextOverlay}
                audioAssets={audioAssets}
                audioClips={audioClips}
                audioSettings={audioSettings}
                selectedAudioClip={selectedAudioClip}
                beatSync={beatSync}
                beatAnalyzing={beatAnalyzing}
                beatError={beatError}
                onAnalyzeBeats={(clipId) => {
                  void handleAnalyzeBeats(clipId);
                }}
                onClearBeats={handleClearBeats}
                onSeek={(time) => {
                  setIsPlaying(false);
                  setCurrentTime(time);
                }}
                onUploadAudioFiles={handleUploadAudioFiles}
                onAddAudioToTimeline={handleAddAudioToTimeline}
                onUpdateAudioClip={handleUpdateAudioClip}
                onAddBuiltInSfx={(kind) => {
                  void handleAddBuiltInSfx(kind);
                }}
                onUpdateAudioSettings={(patch) =>
                  setAudioSettings((prev) => ({...prev, ...patch}))
                }
                onTriggerPipUpload={() => triggerMediaPicker({mode: 'pip'})}
                onAddRecordedVoiceover={handleAddRecordedVoiceover}
                onExtractVideoAudio={(clipId) => {
                  void handleExtractVideoAudio(clipId);
                }}
                isExtractingAudio={isExtractingAudio}
                audioToolError={audioToolError}
                onStartVoiceoverPlayback={handleStartVoiceoverPlayback}
                onStopVoiceoverPlayback={handleStopVoiceoverPlayback}
                clipNames={clipNames}
                aspectRatio={aspectRatio}
                onCaptureFrameDataUrl={handleCaptureFrameDataUrl}
                onAddAICaption={handleAddAICaption}
                onAddAllAICaptions={handleAddAllAICaptions}
              />
            </div>
          </>
        )}
      </main>

      <AudioPreviewModal
        asset={pendingAudioAsset}
        onConfirm={handleConfirmAudioPreview}
        onCancel={() => setPendingAudioAsset(null)}
      />

      <ExportModal
        isOpen={exportModalOpen}
        isExporting={isExporting}
        progress={exportProgress}
        phase={exportPhase}
        error={exportError}
        downloadUrl={exportDownloadUrl}
        downloadFilename={exportFilename}
        onCancel={handleCancelExport}
        onClose={() => setExportModalOpen(false)}
      />

      {deleteConfirmOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-project-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
        >
          <div className="w-full max-w-sm rounded-xl border border-zinc-800 bg-[#141820] p-5 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-rose-500/15 border border-rose-500/30 flex items-center justify-center shrink-0">
                <AlertTriangle
                  className="w-4 h-4 text-rose-400"
                  aria-hidden="true"
                />
              </div>
              <div className="min-w-0">
                <h2
                  id="delete-project-title"
                  className="text-sm font-semibold text-zinc-100"
                >
                  Delete Saved Project?
                </h2>
                <p className="mt-1 text-xs text-zinc-400 leading-relaxed">
                  This permanently removes your timeline clips, effects, text
                  layers, and stored media blobs from this device.
                </p>
              </div>
            </div>

            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteConfirmOpen(false)}
                className="px-3.5 py-2 rounded-lg border border-zinc-700 bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-zinc-200 transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  void handleConfirmDeleteProject();
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-xs font-semibold text-white transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Delete Project</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
