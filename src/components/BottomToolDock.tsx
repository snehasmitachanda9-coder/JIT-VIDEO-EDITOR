import {useEffect, useRef, useState, type ChangeEvent} from 'react';
import {
  ArrowLeftRight,
  Award,
  Check,
  ChevronLeft,
  ChevronRight,
  CloudRain,
  CloudSnow,
  Copy,
  Crosshair,
  Eraser,
  Film,
  FlipHorizontal,
  FlipVertical,
  Gauge,
  Image as ImageIcon,
  Layers,
  Mic,
  Minus,
  Music,
  Play,
  Plus,
  RotateCcw,
  RotateCw,
  Scissors,
  Search,
  Sliders,
  Smile,
  Snowflake,
  Sparkles,
  Square,
  Trash2,
  Type as TypeIcon,
  Upload,
  Volume2,
  VolumeX,
  Wind,
} from 'lucide-react';
import type {
  AIStudioCaption,
  AIStudioResult,
  AspectRatioPreset,
  AudioAsset,
  AudioEffectsConfig,
  AudioSettings,
  BackgroundRemovalConfig,
  BackgroundRemovalMode,
  BackgroundReplacementType,
  BeatSyncAnalysis,
  BottomToolId,
  BuiltInSfxKind,
  ClipTransition,
  FilterPreset,
  MediaAsset,
  MotionTransform,
  OverlayAnimationPreset,
  OverlayLayerItem,
  SelectedTimelineItem,
  SpeedRampMode,
  StickerCategory,
  StickerKind,
  TextOverlayItem,
  TimelineAudioClip,
  TimelineEffectItem,
  TimelineEffectType,
  TimelineVideoClip,
  TransitionType,
  VideoFilters,
  VoiceChangerPreset,
} from '../types/editor';
import {warmUpSelfieSegmentation} from '../utils/backgroundRemover';
import {
  EFFECT_CATALOG,
  FX34_CATALOG,
  FX34_SUBGROUP_LABELS,
  JIT_LOGO_URL,
  OVERLAY_ANIMATION_OPTIONS,
  TRANSITION_OPTIONS,
  WATERMARK_CORNER_POSITIONS,
  type Effect34Subgroup,
  type WatermarkCorner,
} from '../utils/effectCatalog';
import {
  ASPECT_RATIO_DIMENSIONS,
  resolveTextFontStack,
} from '../utils/canvasRenderer';
import {formatTime} from '../utils/formatTime';
import {BUILT_IN_SFX_LIST, playSfxPreview} from '../utils/soundEffects';
import {
  getStickerDefinition,
  getStickersByCategory,
  STICKER_CATEGORY_TABS,
} from '../utils/stickerRenderer';
import {computeVideoTimelineSegments, getAudioClipDuration} from '../utils/timelineMath';
import {EffectPreviewCard} from './EffectPreviewCard';

interface BottomToolDockProps {
  activeTool: BottomToolId | null;
  onSelectTool: (tool: BottomToolId | null) => void;
  // Shared timeline / selection context
  selectedItem: SelectedTimelineItem;
  currentTime: number;
  totalDuration: number;
  canSplit: boolean;
  canFreeze: boolean;
  onSplitSelected: () => void;
  onInsertHere: () => void;
  onFreezeFrame: () => void;
  onDeleteSelected: () => void;
  // Video & Motion
  videoClips: TimelineVideoClip[];
  selectedVideoClipId: string | null;
  transitionTargetClipId: string | null;
  onSelectVideoClip: (id: string) => void;
  onTrimVideoClip: (id: string, trimStart: number, trimEnd: number) => void;
  onToggleReverseClip: (clipId?: string) => void;
  onUpdateClipTransition: (clipId: string, transition: ClipTransition) => void;
  onApplyTransitionToAll: (transition: ClipTransition) => void;
  motionTransform: MotionTransform;
  onUpdateMotionTransform: (patch: Partial<MotionTransform>) => void;
  onResetMotionTransform: () => void;
  // Effects
  effectItems: TimelineEffectItem[];
  selectedEffect: TimelineEffectItem | null;
  onSelectEffectItem: (id: string) => void;
  onAddTimelineEffect: (type: TimelineEffectType) => void;
  onUpdateEffectItem: (id: string, patch: Partial<TimelineEffectItem>) => void;
  onDeleteEffectItem: (id: string) => void;
  // Color Filters & Face Glow
  filters: VideoFilters;
  onUpdateFilters: (patch: Partial<VideoFilters>) => void;
  onApplyFilterPreset: (preset: FilterPreset) => void;
  onResetFilters: () => void;
  // Media, PIP & BG Cut
  mediaAssets: MediaAsset[];
  onTriggerMediaUpload: () => void;
  onTriggerPipUpload: () => void;
  onAddVideoToTimeline: (asset: MediaAsset) => void;
  onAddOverlayToTimeline: (asset: MediaAsset) => void;
  onRemoveMediaAsset: (id: string) => void;
  overlayLayers: OverlayLayerItem[];
  selectedOverlay: OverlayLayerItem | null;
  onSelectOverlay: (id: string) => void;
  onUpdateOverlay: (id: string, patch: Partial<OverlayLayerItem>) => void;
  onDeleteOverlay: (id: string) => void;
  onAddStickerOverlay: (kind: StickerKind) => void;
  onUploadCustomSticker: (file: File) => void;
  onAddJitLogoWatermark: (corner: WatermarkCorner) => void;
  onUploadCustomLogo: (file: File, corner: WatermarkCorner) => void;
  bgTargetKey: string;
  onChangeBgTargetKey: (key: string) => void;
  mainBgRemoval: BackgroundRemovalConfig;
  onUpdateMainBgRemoval: (patch: Partial<BackgroundRemovalConfig>) => void;
  onUpdateOverlayBgRemoval: (
    overlayId: string,
    patch: Partial<BackgroundRemovalConfig>
  ) => void;
  onUploadBackgroundReplacement: (file: File) => void;
  // Text
  textOverlays: TextOverlayItem[];
  selectedTextId: string | null;
  onAddTextOverlay: () => void;
  onSelectTextOverlay: (id: string) => void;
  onUpdateTextOverlay: (id: string, patch: Partial<TextOverlayItem>) => void;
  onDeleteTextOverlay: (id: string) => void;
  // Audio & Speed
  audioAssets: AudioAsset[];
  audioClips: TimelineAudioClip[];
  audioSettings: AudioSettings;
  selectedAudioClip: TimelineAudioClip | null;
  beatSync: BeatSyncAnalysis | null;
  beatAnalyzing: boolean;
  beatError: string | null;
  onAnalyzeBeats: (clipId: string) => void;
  onClearBeats: () => void;
  onSeek: (time: number) => void;
  onUploadAudioFiles: (files: FileList | File[]) => void;
  onAddAudioToTimeline: (asset: AudioAsset) => void;
  onUpdateAudioClip: (id: string, patch: Partial<TimelineAudioClip>) => void;
  onAddBuiltInSfx: (kind: BuiltInSfxKind) => void;
  onUpdateAudioSettings: (patch: Partial<AudioSettings>) => void;
  onAddRecordedVoiceover: (
    blob: Blob,
    startTime: number,
    durationSec: number
  ) => void;
  onExtractVideoAudio: (clipId?: string) => Promise<void> | void;
  isExtractingAudio: boolean;
  audioToolError: string | null;
  onStartVoiceoverPlayback: (atTime: number) => void;
  onStopVoiceoverPlayback: () => void;
  // AI Studio
  clipNames: string[];
  aspectRatio: AspectRatioPreset;
  onCaptureFrameDataUrl: () => string | null;
  onAddAICaption: (caption: AIStudioCaption) => void;
  onAddAllAICaptions: (captions: AIStudioCaption[]) => void;
}

const TOOL_BUTTONS: Array<{
  id: BottomToolId;
  label: string;
  icon: typeof Scissors;
}> = [
  {id: 'trim', label: 'TRIM', icon: Scissors},
  {id: 'music', label: 'MUSIC', icon: Music},
  {id: 'text', label: 'TEXT', icon: TypeIcon},
  {id: 'sticker', label: 'STICKER', icon: Smile},
  {id: 'logo', label: 'LOGO', icon: Award},
  {id: 'effect', label: 'EFFECT', icon: Sparkles},
  {id: 'filter', label: 'FILTER', icon: Sliders},
  {id: 'speed', label: 'SPEED', icon: Gauge},
  {id: 'pip', label: 'PIP', icon: Layers},
];

const FILTER_PRESETS: Array<{
  id: FilterPreset;
  label: string;
  swatch: string;
}> = [
  {id: 'none', label: 'Original', swatch: 'from-zinc-600 to-zinc-800'},
  {id: 'cinematic', label: 'Cinematic', swatch: 'from-amber-700 to-slate-800'},
  {id: 'vibrant', label: 'Vibrant', swatch: 'from-rose-500 to-amber-400'},
  {id: 'warm', label: 'Warm', swatch: 'from-orange-400 to-amber-700'},
  {id: 'hdr', label: 'HDR', swatch: 'from-sky-400 to-indigo-600'},
  {id: 'bw', label: 'B&W', swatch: 'from-zinc-300 to-zinc-700'},
  {id: 'teal-orange', label: 'Teal & Orange', swatch: 'from-cyan-500 to-orange-500'},
  {id: 'cyberpunk', label: 'Cyberpunk', swatch: 'from-fuchsia-500 to-cyan-400'},
  {id: 'noir', label: 'Noir B&W', swatch: 'from-zinc-200 to-zinc-900'},
  {id: 'warm-sunset', label: 'Sunset', swatch: 'from-amber-400 to-rose-500'},
  {id: 'vintage', label: 'Vintage', swatch: 'from-yellow-700 to-stone-700'},
  {id: 'glitch', label: 'Glitch', swatch: 'from-emerald-400 to-purple-600'},
];

const FONT_OPTIONS = [
  {label: 'Times New Roman', value: 'Times New Roman', sample: 'Times Serif'},
  {label: 'Arial', value: 'Arial', sample: 'Arial Sans'},
  {label: 'Calibri', value: 'Calibri', sample: 'Calibri'},
  {label: 'Aptos', value: 'Aptos', sample: 'Aptos'},
  {label: 'Cambria', value: 'Cambria', sample: 'Cambria'},
  {label: 'Georgia', value: 'Georgia', sample: 'Georgia'},
  {label: 'Verdana', value: 'Verdana', sample: 'Verdana'},
  {label: 'Tahoma', value: 'Tahoma', sample: 'Tahoma'},
  {label: 'Trebuchet MS', value: 'Trebuchet MS', sample: 'Trebuchet'},
  {label: 'Courier New', value: 'Courier New', sample: 'Courier'},
  {label: 'Comic Sans MS', value: 'Comic Sans MS', sample: 'Comic'},
  {label: 'Impact', value: 'Impact', sample: 'IMPACT'},
  {label: 'Modern Sans', value: 'Poppins', sample: 'Modern'},
  {label: 'Cine Title', value: 'Oswald', sample: 'CINE'},
  {label: 'Handwritten Script', value: 'Pacifico', sample: 'Script'},
  {label: 'Classic Serif', value: 'Playfair Display', sample: 'Playfair'},
  {label: 'Clean Pro', value: 'Montserrat', sample: 'Clean Pro'},
  {label: 'Bangla Clean', value: 'Hind Siliguri', sample: 'বাংলা ক্লিন'},
  {label: 'Bangla Bold', value: 'Noto Sans Bengali', sample: 'বাংলা বোল্ড'},
  {label: 'Bangla Stylish', value: 'Galada', sample: 'বাংলা স্টাইল'},
  {label: 'Bangla Classic', value: 'Noto Serif Bengali', sample: 'বাংলা ক্লাসিক'},
  {label: 'Mono Code', value: 'JetBrains Mono', sample: '01:24'},
];

const TEXT_COLORS = [
  '#FFFFFF',
  '#FACC15',
  '#38BDF8',
  '#F87171',
  '#4ADE80',
  '#F472B6',
  '#FB923C',
  '#09090B',
];

const CHROMA_SWATCHES = [
  {label: 'Green', hex: '#00FF00'},
  {label: 'Studio', hex: '#00B140'},
  {label: 'Blue', hex: '#0047BB'},
];

const SPEED_PRESETS = [0.25, 0.5, 1, 1.5, 2, 3, 4];

export function BottomToolDock(props: BottomToolDockProps) {
  const {activeTool, onSelectTool} = props;

  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const bgFileInputRef = useRef<HTMLInputElement | null>(null);
  const logoFileInputRef = useRef<HTMLInputElement | null>(null);
  const stickerFileInputRef = useRef<HTMLInputElement | null>(null);
  const fontScrollRef = useRef<HTMLDivElement | null>(null);
  const animScrollRef = useRef<HTMLDivElement | null>(null);

  const [trimSection, setTrimSection] = useState<'edit' | 'transition'>('edit');
  const [musicSection, setMusicSection] = useState<
    'tracks' | 'voiceover' | 'mix' | 'fx' | 'beats'
  >('tracks');
  const [effectSection, setEffectSection] = useState<
    'fx34' | 'weather' | 'motion' | 'selected'
  >('fx34');
  const [fxSubgroup, setFxSubgroup] = useState<Effect34Subgroup>('all');
  const [fxSearch, setFxSearch] = useState('');
  const [pipSection, setPipSection] = useState<'media' | 'bg' | 'ai'>('media');
  const [stickerCategory, setStickerCategory] =
    useState<StickerCategory>('social-cta');
  const [watermarkCorner, setWatermarkCorner] =
    useState<WatermarkCorner>('top-right');
  const [logoCorner, setLogoCorner] = useState<WatermarkCorner>('top-right');
  const [previewingSfx, setPreviewingSfx] = useState<BuiltInSfxKind | null>(
    null
  );

  // Voiceover Mic Recorder State
  const [isRecordingVo, setIsRecordingVo] = useState(false);
  const [voRecordElapsed, setVoRecordElapsed] = useState(0);
  const [voError, setVoError] = useState<string | null>(null);
  const [voSyncPlayback, setVoSyncPlayback] = useState(true);
  const voRecorderRef = useRef<MediaRecorder | null>(null);
  const voStreamRef = useRef<MediaStream | null>(null);
  const voChunksRef = useRef<BlobPart[]>([]);
  const voTimerRef = useRef<number | null>(null);
  const voStartTimelineRef = useRef<number>(0);
  const voStartPerfRef = useRef<number>(0);
  const voCancelFlagRef = useRef<boolean>(false);

  // AI Studio local state
  const [aiTopic, setAiTopic] = useState('');
  const [aiTone, setAiTone] = useState('Engaging');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiResult, setAiResult] = useState<AIStudioResult | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [addedCaptionKeys, setAddedCaptionKeys] = useState<Set<number>>(
    new Set()
  );

  const selectedText =
    props.textOverlays.find((t) => t.id === props.selectedTextId) ?? null;

  const activeVideoClip =
    props.videoClips.find((c) => c.id === props.selectedVideoClipId) ??
    (() => {
      const segs = computeVideoTimelineSegments(
        props.videoClips,
        props.audioSettings.playbackSpeed,
        props.effectItems
      );
      const match = segs.find(
        (s) =>
          props.currentTime >= s.timelineStart &&
          props.currentTime <= s.timelineEnd
      );
      return match?.clip ?? props.videoClips[0] ?? null;
    })();

  const transitionableClips = props.videoClips.slice(1);
  const activeTransitionClip =
    transitionableClips.find(
      (c) =>
        c.id === (props.transitionTargetClipId ?? props.selectedVideoClipId)
    ) ??
    transitionableClips[0] ??
    null;

  const targetOverlay =
    props.bgTargetKey !== 'main'
      ? props.overlayLayers.find((l) => l.id === props.bgTargetKey) ?? null
      : null;
  const activeBgConfig = targetOverlay
    ? targetOverlay.bgRemoval
    : props.mainBgRemoval;

  const updateTargetBgRemoval = (patch: Partial<BackgroundRemovalConfig>) => {
    if (patch.mode === 'ai-person') {
      void warmUpSelfieSegmentation();
    }
    if (targetOverlay) {
      props.onUpdateOverlayBgRemoval(targetOverlay.id, patch);
    } else {
      props.onUpdateMainBgRemoval(patch);
    }
  };

  const updateAudioEffects = (patch: Partial<AudioEffectsConfig>) => {
    props.onUpdateAudioSettings({
      effects: {
        ...props.audioSettings.effects,
        ...patch,
      },
    });
  };

  const handleAudioFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    if (event.target.files && event.target.files.length > 0) {
      props.onUploadAudioFiles(event.target.files);
      event.target.value = '';
    }
  };

  const handleBgFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      props.onUploadBackgroundReplacement(file);
      event.target.value = '';
    }
  };

  const handleLogoFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      props.onUploadCustomLogo(file, logoCorner);
      event.target.value = '';
    }
  };

  const stopMicHardware = () => {
    if (voTimerRef.current !== null) {
      window.clearInterval(voTimerRef.current);
      voTimerRef.current = null;
    }
    if (voStreamRef.current) {
      voStreamRef.current.getTracks().forEach((t) => t.stop());
      voStreamRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      voCancelFlagRef.current = true;
      if (voRecorderRef.current && voRecorderRef.current.state !== 'inactive') {
        try {
          voRecorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      stopMicHardware();
    };
  }, []);

  const handleStartVoiceoverRecording = async () => {
    if (isRecordingVo) return;
    setVoError(null);
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      setVoError('Microphone recording is unavailable in this browser.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      voStreamRef.current = stream;
      voChunksRef.current = [];
      voCancelFlagRef.current = false;
      const startAt = Math.max(0, Number(props.currentTime.toFixed(2)));
      voStartTimelineRef.current = startAt;

      const mimeCandidates = [
        'audio/webm;codecs=opus',
        'audio/webm',
        'audio/mp4',
      ];
      const chosenMime = mimeCandidates.find((m) =>
        MediaRecorder.isTypeSupported(m)
      );
      const recorder = chosenMime
        ? new MediaRecorder(stream, {mimeType: chosenMime})
        : new MediaRecorder(stream);
      voRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          voChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        const durSec = Math.max(
          0.25,
          (performance.now() - voStartPerfRef.current) / 1000
        );
        const blobType =
          recorder.mimeType || chosenMime || 'audio/webm';
        const blob = new Blob(voChunksRef.current, {type: blobType});
        voChunksRef.current = [];
        stopMicHardware();
        setIsRecordingVo(false);
        setVoRecordElapsed(0);
        props.onStopVoiceoverPlayback();

        if (!voCancelFlagRef.current && blob.size > 0) {
          props.onAddRecordedVoiceover(blob, voStartTimelineRef.current, durSec);
        }
      };

      voStartPerfRef.current = performance.now();
      setVoRecordElapsed(0);
      setIsRecordingVo(true);
      recorder.start(200);
      if (voSyncPlayback && props.totalDuration > 0) {
        props.onStartVoiceoverPlayback(startAt);
      }
      voTimerRef.current = window.setInterval(() => {
        setVoRecordElapsed((performance.now() - voStartPerfRef.current) / 1000);
      }, 100);
    } catch (err) {
      stopMicHardware();
      setIsRecordingVo(false);
      setVoError(
        err instanceof Error
          ? err.message || 'Microphone access denied.'
          : 'Microphone access denied.'
      );
    }
  };

  const handleStopVoiceoverRecording = (cancel = false) => {
    voCancelFlagRef.current = cancel;
    if (voRecorderRef.current && voRecorderRef.current.state !== 'inactive') {
      try {
        voRecorderRef.current.stop();
        return;
      } catch {
        // fallback cleanup
      }
    }
    stopMicHardware();
    setIsRecordingVo(false);
    setVoRecordElapsed(0);
    props.onStopVoiceoverPlayback();
  };

  const handleCopy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1500);
    } catch {
      // ignore
    }
  };

  const handleGenerateAI = async () => {
    setAiLoading(true);
    setAiError(null);
    setAddedCaptionKeys(new Set());
    try {
      const frameDataUrl = props.onCaptureFrameDataUrl();
      const response = await fetch('/api/gemini/studio', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          topic: aiTopic,
          clipNames: props.clipNames,
          durationSeconds: Math.max(5, props.totalDuration || 15),
          aspectRatio: props.aspectRatio,
          tone: aiTone,
          frameDataUrl: frameDataUrl ?? undefined,
        }),
      });
      const rawText = await response.text();
      let data: Partial<AIStudioResult> & {error?: string} = {};
      try {
        data = JSON.parse(rawText) as Partial<AIStudioResult> & {
          error?: string;
        };
      } catch {
        throw new Error(
          response.ok
            ? 'Received an invalid response from AI Studio.'
            : `AI Studio service unavailable (${response.status}).`
        );
      }
      if (!response.ok) {
        throw new Error(data.error || 'Failed to generate AI suggestions.');
      }
      setAiResult({
        titles: Array.isArray(data.titles) ? data.titles : [],
        description:
          typeof data.description === 'string' ? data.description : '',
        hashtags: Array.isArray(data.hashtags) ? data.hashtags : [],
        captions: Array.isArray(data.captions) ? data.captions : [],
      });
    } catch (err) {
      setAiError(
        err instanceof Error ? err.message : 'Unable to reach AI Studio.'
      );
    } finally {
      setAiLoading(false);
    }
  };

  const filteredFx34 = FX34_CATALOG.filter((item) => {
    if (fxSubgroup !== 'all' && item.subgroup !== fxSubgroup) return false;
    const q = fxSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      item.name.toLowerCase().includes(q) ||
      item.description.toLowerCase().includes(q)
    );
  });

  const weatherEffects = EFFECT_CATALOG.filter((e) => e.category === 'weather');
  const motionEffects = EFFECT_CATALOG.filter((e) => e.category === 'motion');
  const studioEffects = EFFECT_CATALOG.filter(
    (e) => e.category === 'studio' || e.category === 'cinema'
  );

  // Default state: Clean 8-button Bottom Icon Bar
  if (activeTool === null) {
    return (
      <nav
        aria-label="Editor Tool Bar"
        className="h-full min-h-[76px] border-t border-zinc-800/80 bg-[#12151B] flex items-center justify-start sm:justify-center overflow-x-auto no-scrollbar px-2 sm:px-4 gap-1 sm:gap-2"
      >
        {TOOL_BUTTONS.map(({id, label, icon: Icon}) => (
          <button
            key={id}
            type="button"
            onClick={() => onSelectTool(id)}
            className="min-w-[64px] sm:min-w-[74px] h-[64px] shrink-0 rounded-lg border border-transparent hover:border-zinc-700/80 hover:bg-[#191E27] active:bg-zinc-800 flex flex-col items-center justify-center gap-1.5 text-zinc-200 hover:text-white transition-colors"
          >
            <Icon className="w-5 h-5 text-zinc-100" aria-hidden="true" />
            <span className="text-[10px] font-semibold tracking-wider uppercase">
              {label}
            </span>
          </button>
        ))}
      </nav>
    );
  }

  const activeToolMeta = TOOL_BUTTONS.find((t) => t.id === activeTool)!;
  const effectiveTrimTab = props.transitionTargetClipId
    ? 'transition'
    : trimSection;
  const effectiveEffectTab =
    props.selectedEffect && effectSection === 'selected'
      ? 'selected'
      : effectSection === 'selected' && !props.selectedEffect
        ? 'fx34'
        : effectSection;

  return (
    <section
      aria-label={`${activeToolMeta.label} Options`}
      className="h-full min-h-[120px] border-t border-zinc-800/80 bg-[#12151B] flex flex-col overflow-hidden"
    >
      {/* Hidden File Inputs */}
      <input
        ref={audioInputRef}
        type="file"
        accept="audio/mpeg,audio/mp3,audio/wav,.mp3,.wav"
        multiple
        onChange={handleAudioFileChange}
        className="sr-only"
      />
      <input
        ref={bgFileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,video/mp4,video/webm,.png,.jpg,.jpeg,.webp,.mp4,.webm"
        onChange={handleBgFileChange}
        className="sr-only"
      />
      <input
        ref={logoFileInputRef}
        type="file"
        accept="image/*"
        onChange={handleLogoFileChange}
        className="sr-only"
      />
      <input
        ref={stickerFileInputRef}
        type="file"
        accept="image/*"
        onChange={(event: ChangeEvent<HTMLInputElement>) => {
          const file = event.target.files?.[0];
          if (file) {
            props.onUploadCustomSticker(file);
            event.target.value = '';
          }
        }}
        className="sr-only"
        aria-label="Upload custom sticker image"
      />

      {/* Compact Tray Header with Sub-Mode Tabs + Bottom-Right Checkmark (✓ Done) */}
      <div className="h-9 shrink-0 border-b border-zinc-800/80 bg-[#0F1217] px-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar min-w-0">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-200 whitespace-nowrap shrink-0 mr-1">
            {activeToolMeta.label}
          </span>

          {activeTool === 'trim' && (
            <>
              <button
                type="button"
                onClick={() => setTrimSection('edit')}
                className={`px-2 py-0.5 rounded text-[10px] font-medium whitespace-nowrap ${
                  effectiveTrimTab === 'edit'
                    ? 'bg-blue-600 text-white'
                    : 'bg-zinc-800/80 text-zinc-300 hover:text-white'
                }`}
              >
                Trim &amp; Split
              </button>
              <button
                type="button"
                onClick={() => setTrimSection('transition')}
                className={`px-2 py-0.5 rounded text-[10px] font-medium whitespace-nowrap ${
                  effectiveTrimTab === 'transition'
                    ? 'bg-blue-600 text-white'
                    : 'bg-zinc-800/80 text-zinc-300 hover:text-white'
                }`}
              >
                Transitions
              </button>
            </>
          )}

          {activeTool === 'music' &&
            (
              [
                {id: 'tracks', label: 'Tracks & SFX'},
                {id: 'voiceover', label: 'Voiceover 🎙️'},
                {id: 'mix', label: 'Volume & Mix'},
                {id: 'fx', label: 'Studio FX'},
                {id: 'beats', label: 'Beat Sync'},
              ] as const
            ).map((sub) => (
              <button
                key={sub.id}
                type="button"
                onClick={() => setMusicSection(sub.id)}
                className={`px-2 py-0.5 rounded text-[10px] font-medium whitespace-nowrap ${
                  musicSection === sub.id
                    ? 'bg-blue-600 text-white'
                    : 'bg-zinc-800/80 text-zinc-300 hover:text-white'
                }`}
              >
                {sub.label}
              </button>
            ))}

          {activeTool === 'effect' && (
            <>
              {(
                [
                  {id: 'fx34', label: '34 FX'},
                  {id: 'weather', label: 'Weather'},
                  {id: 'motion', label: 'Motion & VFX'},
                ] as const
              ).map((sub) => (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => setEffectSection(sub.id)}
                  className={`px-2 py-0.5 rounded text-[10px] font-medium whitespace-nowrap ${
                    effectiveEffectTab === sub.id
                      ? 'bg-blue-600 text-white'
                      : 'bg-zinc-800/80 text-zinc-300 hover:text-white'
                  }`}
                >
                  {sub.label}
                </button>
              ))}
              {props.selectedEffect && (
                <button
                  type="button"
                  onClick={() => setEffectSection('selected')}
                  className={`px-2 py-0.5 rounded text-[10px] font-medium whitespace-nowrap ${
                    effectiveEffectTab === 'selected'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                  }`}
                >
                  Edit FX ({Math.round(props.selectedEffect.intensity * 100)}%)
                </button>
              )}
            </>
          )}

          {activeTool === 'pip' &&
            (
              [
                {id: 'media', label: 'Media & PIP'},
                {id: 'bg', label: 'BG Cut'},
                {id: 'ai', label: 'AI Studio'},
              ] as const
            ).map((sub) => (
              <button
                key={sub.id}
                type="button"
                onClick={() => setPipSection(sub.id)}
                className={`px-2 py-0.5 rounded text-[10px] font-medium whitespace-nowrap ${
                  pipSection === sub.id
                    ? 'bg-blue-600 text-white'
                    : 'bg-zinc-800/80 text-zinc-300 hover:text-white'
                }`}
              >
                {sub.label}
              </button>
            ))}
        </div>

        {/* Universal Delete Selected + Done (✓) */}
        <div className="flex items-center gap-1.5 shrink-0">
          {props.selectedItem !== null && (
            <button
              type="button"
              onClick={props.onDeleteSelected}
              title={`Delete selected ${props.selectedItem.track}`}
              aria-label="Delete selected item"
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-rose-500/50 bg-rose-600/20 hover:bg-rose-600 text-rose-200 hover:text-white text-[10px] font-semibold transition-colors"
            >
              <Trash2 className="w-3 h-3" aria-hidden="true" />
              <span>Delete</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onSelectTool(null)}
            aria-label="Done"
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-semibold shrink-0 transition-colors"
          >
            <Check className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Done</span>
          </button>
        </div>
      </div>

      {/* Scrollable Tool Controls Content */}
      <div className="flex-1 min-h-0 overflow-y-auto px-2.5 py-2">
        {/* ================= TRIM ================= */}
        {activeTool === 'trim' && (
          <div className="space-y-2">
            {effectiveTrimTab === 'edit' ? (
              <>
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                  <button
                    type="button"
                    disabled={!props.canSplit}
                    onClick={props.onSplitSelected}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border text-[11px] font-medium whitespace-nowrap shrink-0 ${
                      props.canSplit
                        ? 'border-zinc-700 bg-zinc-800 hover:bg-zinc-700 text-zinc-100'
                        : 'border-zinc-800 bg-zinc-900/50 text-zinc-600 cursor-not-allowed'
                    }`}
                  >
                    <Scissors className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Split</span>
                  </button>

                  <button
                    type="button"
                    onClick={props.onInsertHere}
                    title="Insert video or photo at playhead (auto-splits if inside a clip)"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-emerald-500/50 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-200 text-[11px] font-semibold whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>+ Insert Clip</span>
                  </button>

                  <button
                    type="button"
                    disabled={!activeVideoClip}
                    onClick={() => {
                      const norm =
                        (((Math.round(props.motionTransform.rotate / 90) * 90) %
                          360) +
                          360) %
                        360;
                      const next = (norm + 90) % 360;
                      props.onUpdateMotionTransform({rotate: next});
                    }}
                    title="Rotate clip 90 degrees clockwise (0° → 90° → 180° → 270°)"
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border text-[11px] font-semibold whitespace-nowrap shrink-0 ${
                      !activeVideoClip
                        ? 'border-zinc-800 bg-zinc-900/50 text-zinc-600 cursor-not-allowed'
                        : ((Math.round(props.motionTransform.rotate) % 360) +
                              360) %
                              360 !==
                            0
                          ? 'border-cyan-500/60 bg-cyan-500/20 text-cyan-200 hover:bg-cyan-500/30'
                          : 'border-zinc-700 bg-[#0D1015] hover:bg-zinc-800 text-zinc-200'
                    }`}
                  >
                    <RotateCw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Rotate 90°</span>
                  </button>

                  <button
                    type="button"
                    disabled={!props.canFreeze}
                    onClick={props.onFreezeFrame}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border text-[11px] font-medium whitespace-nowrap shrink-0 ${
                      props.canFreeze
                        ? 'border-indigo-500/40 bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-200'
                        : 'border-zinc-800 bg-zinc-900/50 text-zinc-600 cursor-not-allowed'
                    }`}
                  >
                    <Snowflake className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Freeze 3s</span>
                  </button>

                  <button
                    type="button"
                    disabled={!props.selectedItem}
                    onClick={props.onDeleteSelected}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border text-[11px] font-medium whitespace-nowrap shrink-0 ${
                      props.selectedItem
                        ? 'border-rose-500/40 bg-rose-500/10 hover:bg-rose-500/20 text-rose-200'
                        : 'border-zinc-800 bg-zinc-900/50 text-zinc-600 cursor-not-allowed'
                    }`}
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Delete</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      props.onUpdateMotionTransform({
                        flipH: !props.motionTransform.flipH,
                      })
                    }
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border text-[11px] font-medium whitespace-nowrap shrink-0 ${
                      props.motionTransform.flipH
                        ? 'border-blue-500 bg-blue-600/20 text-blue-200'
                        : 'border-zinc-700 bg-[#0D1015] text-zinc-300'
                    }`}
                  >
                    <FlipHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Flip H</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      props.onUpdateMotionTransform({
                        flipV: !props.motionTransform.flipV,
                      })
                    }
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border text-[11px] font-medium whitespace-nowrap shrink-0 ${
                      props.motionTransform.flipV
                        ? 'border-blue-500 bg-blue-600/20 text-blue-200'
                        : 'border-zinc-700 bg-[#0D1015] text-zinc-300'
                    }`}
                  >
                    <FlipVertical className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Flip V</span>
                  </button>

                  <button
                    type="button"
                    onClick={props.onResetMotionTransform}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-zinc-700 bg-[#0D1015] text-zinc-300 hover:text-white text-[11px] font-medium whitespace-nowrap shrink-0"
                  >
                    <RotateCcw className="w-3 h-3" aria-hidden="true" />
                    <span>Reset Crop</span>
                  </button>
                </div>

                {activeVideoClip && (
                  <div className="space-y-1.5 pt-1 border-t border-zinc-800/70">
                    <div className="flex items-center justify-between text-[10px] text-zinc-400">
                      <span className="truncate">
                        Active Clip:{' '}
                        <strong className="text-zinc-200 font-medium">
                          {activeVideoClip.name}
                        </strong>
                      </span>
                      <span className="font-mono text-zinc-400 shrink-0">
                        {(activeVideoClip.trimEnd - activeVideoClip.trimStart).toFixed(1)}s
                      </span>
                    </div>
                    <div
                      className={`grid ${
                        activeVideoClip.kind === 'image' ||
                        activeVideoClip.kind === 'freeze'
                          ? 'grid-cols-3'
                          : 'grid-cols-2 sm:grid-cols-4'
                      } gap-2`}
                    >
                      {activeVideoClip.kind === 'image' ||
                      activeVideoClip.kind === 'freeze' ? (
                        <div>
                          <div className="flex justify-between text-[10px] text-zinc-400">
                            <span>
                              {activeVideoClip.kind === 'image'
                                ? 'Photo Dur'
                                : 'Freeze Dur'}
                            </span>
                            <span className="font-mono text-sky-300">
                              {(
                                activeVideoClip.trimEnd -
                                activeVideoClip.trimStart
                              ).toFixed(1)}
                              s
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0.5}
                            max={30}
                            step={0.5}
                            value={Math.max(
                              0.5,
                              activeVideoClip.trimEnd - activeVideoClip.trimStart
                            )}
                            onChange={(e) =>
                              props.onTrimVideoClip(
                                activeVideoClip.id,
                                0,
                                Number(e.target.value)
                              )
                            }
                            className="w-full accent-sky-500"
                          />
                        </div>
                      ) : (
                        <>
                          <div>
                            <div className="flex justify-between text-[10px] text-zinc-400">
                              <span>In Point</span>
                              <span className="font-mono text-zinc-200">
                                {activeVideoClip.trimStart.toFixed(1)}s
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0}
                              max={Math.max(0, activeVideoClip.trimEnd - 0.3)}
                              step={0.1}
                              value={activeVideoClip.trimStart}
                              onChange={(e) =>
                                props.onTrimVideoClip(
                                  activeVideoClip.id,
                                  Number(e.target.value),
                                  activeVideoClip.trimEnd
                                )
                              }
                              className="w-full accent-blue-500"
                            />
                          </div>

                          <div>
                            <div className="flex justify-between text-[10px] text-zinc-400">
                              <span>Out Point</span>
                              <span className="font-mono text-zinc-200">
                                {activeVideoClip.trimEnd.toFixed(1)}s
                              </span>
                            </div>
                            <input
                              type="range"
                              min={activeVideoClip.trimStart + 0.3}
                              max={activeVideoClip.sourceDuration}
                              step={0.1}
                              value={activeVideoClip.trimEnd}
                              onChange={(e) =>
                                props.onTrimVideoClip(
                                  activeVideoClip.id,
                                  activeVideoClip.trimStart,
                                  Number(e.target.value)
                                )
                              }
                              className="w-full accent-blue-500"
                            />
                          </div>
                        </>
                      )}

                      <div>
                        <div className="flex justify-between text-[10px] text-zinc-400">
                          <span>Zoom</span>
                          <span className="font-mono text-zinc-200">
                            {Math.round(props.motionTransform.zoom)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={50}
                          max={300}
                          step={5}
                          value={props.motionTransform.zoom}
                          onChange={(e) =>
                            props.onUpdateMotionTransform({
                              zoom: Number(e.target.value),
                            })
                          }
                          className="w-full accent-blue-500"
                        />
                      </div>

                      <div>
                        <div className="flex justify-between text-[10px] text-zinc-400">
                          <span>Clip Rotate</span>
                          <span className="font-mono text-zinc-200">
                            {((Math.round(props.motionTransform.rotate) % 360) +
                              360) %
                              360}
                            °
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={359}
                          step={1}
                          value={
                            ((Math.round(props.motionTransform.rotate) % 360) +
                              360) %
                            360
                          }
                          onChange={(e) =>
                            props.onUpdateMotionTransform({
                              rotate: Number(e.target.value),
                            })
                          }
                          className="w-full accent-blue-500"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div className="space-y-2">
                {transitionableClips.length === 0 || !activeTransitionClip ? (
                  <p className="text-[11px] text-zinc-400 py-2">
                    Add 2 or more video clips on the timeline, then tap a{' '}
                    <span className="font-mono text-zinc-200">|</span> seam to
                    apply transitions.
                  </p>
                ) : (
                  <div className="space-y-2">
                    <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                      {transitionableClips.map((c, idx) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => props.onSelectVideoClip(c.id)}
                          className={`px-2 py-1 rounded text-[10px] font-medium border whitespace-nowrap ${
                            activeTransitionClip.id === c.id
                              ? 'border-blue-500 bg-blue-600/20 text-blue-200'
                              : 'border-zinc-800 bg-[#0D1015] text-zinc-300'
                          }`}
                        >
                          Seam #{idx + 1} · {c.name}
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                      {TRANSITION_OPTIONS.map((opt) => {
                        const active =
                          activeTransitionClip.transitionIn.type === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() =>
                              props.onUpdateClipTransition(
                                activeTransitionClip.id,
                                {
                                  ...activeTransitionClip.transitionIn,
                                  type: opt.id as TransitionType,
                                }
                              )
                            }
                            className={`px-2.5 py-1.5 rounded-md border text-[11px] font-medium whitespace-nowrap shrink-0 ${
                              active
                                ? 'border-blue-500 bg-blue-600/25 text-blue-100'
                                : 'border-zinc-800 bg-[#0D1015] text-zinc-300 hover:border-zinc-700'
                            }`}
                          >
                            <ArrowLeftRight
                              className="w-3 h-3 inline mr-1 opacity-75"
                              aria-hidden="true"
                            />
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>

                    {activeTransitionClip.transitionIn.type !== 'none' && (
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[10px] text-zinc-400 whitespace-nowrap">
                          Duration:{' '}
                          <strong className="font-mono text-zinc-200">
                            {activeTransitionClip.transitionIn.duration.toFixed(
                              1
                            )}
                            s
                          </strong>
                        </span>
                        <input
                          type="range"
                          min={0.3}
                          max={2.0}
                          step={0.1}
                          value={Math.min(
                            2.0,
                            Math.max(
                              0.3,
                              activeTransitionClip.transitionIn.duration
                            )
                          )}
                          onChange={(e) =>
                            props.onUpdateClipTransition(
                              activeTransitionClip.id,
                              {
                                ...activeTransitionClip.transitionIn,
                                duration: Number(e.target.value),
                              }
                            )
                          }
                          className="w-32 sm:w-40 accent-blue-500"
                        />
                        {transitionableClips.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              props.onApplyTransitionToAll(
                                activeTransitionClip.transitionIn
                              )
                            }
                            className="px-2 py-1 rounded border border-blue-500/45 bg-blue-600/20 hover:bg-blue-600/35 text-blue-200 text-[10px] font-semibold whitespace-nowrap"
                          >
                            Apply to All Clips
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            props.onUpdateClipTransition(
                              activeTransitionClip.id,
                              {
                                type: 'none',
                                duration:
                                  activeTransitionClip.transitionIn.duration,
                              }
                            )
                          }
                          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-rose-500/45 bg-rose-500/15 hover:bg-rose-600 text-rose-200 hover:text-white text-[10px] font-semibold whitespace-nowrap"
                        >
                          <Trash2 className="w-3 h-3" aria-hidden="true" />
                          <span>Remove Transition</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* ================= MUSIC ================= */}
        {activeTool === 'music' && (
          <div className="space-y-2">
            {musicSection === 'tracks' && (
              <div className="space-y-2">
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                  <button
                    type="button"
                    onClick={() => audioInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-emerald-500/40 bg-emerald-500/15 hover:bg-emerald-500/25 text-[11px] font-medium text-emerald-200 whitespace-nowrap shrink-0"
                  >
                    <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Upload MP3 / WAV</span>
                  </button>

                  <button
                    type="button"
                    disabled={
                      props.isExtractingAudio ||
                      !activeVideoClip ||
                      activeVideoClip.kind !== 'video'
                    }
                    onClick={() => {
                      void props.onExtractVideoAudio(activeVideoClip?.id);
                    }}
                    title="Extract audio waveform track from the selected video clip"
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                      props.isExtractingAudio ||
                      !activeVideoClip ||
                      activeVideoClip.kind !== 'video'
                        ? 'border-zinc-800 bg-zinc-900/50 text-zinc-600 cursor-not-allowed'
                        : 'border-cyan-500/45 bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-200'
                    }`}
                  >
                    <Music className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>
                      {props.isExtractingAudio
                        ? 'Extracting...'
                        : 'Extract Audio'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setMusicSection('voiceover')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-rose-500/45 bg-rose-500/15 hover:bg-rose-500/25 text-[11px] font-medium text-rose-200 whitespace-nowrap shrink-0"
                  >
                    <Mic className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Record Voiceover</span>
                  </button>

                  {props.audioAssets.map((asset) => (
                    <button
                      key={asset.id}
                      type="button"
                      onClick={() => props.onAddAudioToTimeline(asset)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-zinc-700 bg-[#0D1015] hover:border-emerald-400 text-[11px] text-zinc-200 whitespace-nowrap shrink-0"
                    >
                      <Plus className="w-3 h-3 text-emerald-400" />
                      <span className="max-w-[110px] truncate">{asset.name}</span>
                      <span className="text-[10px] font-mono text-zinc-400">
                        {formatTime(asset.duration)}
                      </span>
                    </button>
                  ))}
                </div>

                {props.audioToolError && (
                  <p className="text-[10px] text-rose-400">
                    {props.audioToolError}
                  </p>
                )}

                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                  <span className="text-[10px] font-semibold uppercase text-zinc-500 whitespace-nowrap shrink-0">
                    SFX:
                  </span>
                  {BUILT_IN_SFX_LIST.map((sfx) => {
                    const icon =
                      sfx.kind === 'whoosh'
                        ? '💨'
                        : sfx.kind === 'pop'
                          ? '🫧'
                          : sfx.kind === 'clap'
                            ? '👏'
                            : '😂';
                    return (
                      <div
                        key={sfx.kind}
                        className="inline-flex items-center rounded-md border border-zinc-800 bg-[#0D1015] overflow-hidden shrink-0"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setPreviewingSfx(sfx.kind);
                            void playSfxPreview(sfx.kind).finally(() =>
                              setPreviewingSfx((p) =>
                                p === sfx.kind ? null : p
                              )
                            );
                          }}
                          title={`Preview ${sfx.name}`}
                          className={`px-1.5 py-1 text-zinc-300 hover:bg-zinc-800 ${
                            previewingSfx === sfx.kind ? 'text-emerald-300' : ''
                          }`}
                        >
                          <Play className="w-3 h-3" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => props.onAddBuiltInSfx(sfx.kind)}
                          className="px-2 py-1 text-[11px] font-medium text-zinc-200 hover:bg-emerald-500/20 hover:text-emerald-200 border-l border-zinc-800 whitespace-nowrap"
                        >
                          {icon} {sfx.name}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {musicSection === 'voiceover' && (
              <div className="space-y-2">
                <div className="flex items-center gap-2 flex-wrap">
                  {!isRecordingVo ? (
                    <button
                      type="button"
                      onClick={() => {
                        void handleStartVoiceoverRecording();
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-rose-400/70 bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-semibold whitespace-nowrap shrink-0"
                    >
                      <Mic className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Start Mic Recording</span>
                    </button>
                  ) : (
                    <>
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-rose-500/60 bg-rose-950/70 text-rose-200 font-mono text-[11px] font-semibold">
                        <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse" />
                        <span>REC {voRecordElapsed.toFixed(1)}s</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => handleStopVoiceoverRecording(false)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold whitespace-nowrap shrink-0"
                      >
                        <Square className="w-3 h-3 fill-current" aria-hidden="true" />
                        <span>Stop &amp; Insert</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleStopVoiceoverRecording(true)}
                        className="px-2.5 py-1.5 rounded-md border border-zinc-700 bg-[#0D1015] text-zinc-300 hover:text-white text-[11px]"
                      >
                        Cancel
                      </button>
                    </>
                  )}

                  <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-zinc-800 bg-[#0D1015] text-[10px] text-zinc-200 whitespace-nowrap shrink-0">
                    <input
                      type="checkbox"
                      checked={voSyncPlayback}
                      disabled={isRecordingVo}
                      onChange={(e) => setVoSyncPlayback(e.target.checked)}
                      className="accent-rose-500"
                    />
                    <span>Play video while recording</span>
                  </label>

                  <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-zinc-800 bg-[#0D1015] text-[10px] text-zinc-200 whitespace-nowrap shrink-0">
                    <input
                      type="checkbox"
                      checked={props.audioSettings.autoDuckingEnabled}
                      onChange={(e) =>
                        props.onUpdateAudioSettings({
                          autoDuckingEnabled: e.target.checked,
                        })
                      }
                      className="accent-blue-500"
                    />
                    <span>Auto-Duck Music</span>
                  </label>

                  <button
                    type="button"
                    disabled={
                      props.isExtractingAudio ||
                      !activeVideoClip ||
                      activeVideoClip.kind !== 'video'
                    }
                    onClick={() => {
                      void props.onExtractVideoAudio(activeVideoClip?.id);
                    }}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border text-[11px] font-medium whitespace-nowrap shrink-0 ${
                      props.isExtractingAudio ||
                      !activeVideoClip ||
                      activeVideoClip.kind !== 'video'
                        ? 'border-zinc-800 bg-zinc-900/50 text-zinc-600 cursor-not-allowed'
                        : 'border-cyan-500/45 bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-200'
                    }`}
                  >
                    <Music className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>
                      {props.isExtractingAudio
                        ? 'Extracting...'
                        : 'Extract Clip Audio'}
                    </span>
                  </button>
                </div>

                {(voError || props.audioToolError) && (
                  <p className="text-[10px] text-rose-400">
                    {voError || props.audioToolError}
                  </p>
                )}

                <p className="text-[10px] text-zinc-400">
                  Voiceover clips record directly to Track 2 at{' '}
                  <span className="font-mono text-zinc-200">
                    {formatTime(props.currentTime)}
                  </span>{' '}
                  and automatically lower background music when Auto-Ducking is enabled.
                </p>
              </div>
            )}

            {musicSection === 'mix' && (
              <div className="space-y-2">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div className="rounded-md border border-zinc-800 bg-[#0D1015] p-2">
                    <div className="flex items-center justify-between text-[10px] mb-1">
                      <span className="text-zinc-300 font-medium">
                        Original Video Vol
                      </span>
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-zinc-200">
                          {Math.round(props.audioSettings.videoVolume * 100)}%
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            props.onUpdateAudioSettings({
                              videoMuted: !props.audioSettings.videoMuted,
                            })
                          }
                          aria-label="Toggle video mute"
                          className="text-zinc-300 hover:text-white"
                        >
                          {props.audioSettings.videoMuted ? (
                            <VolumeX className="w-3.5 h-3.5 text-rose-400" />
                          ) : (
                            <Volume2 className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.02}
                      value={props.audioSettings.videoVolume}
                      onChange={(e) =>
                        props.onUpdateAudioSettings({
                          videoVolume: Number(e.target.value),
                        })
                      }
                      className="w-full accent-blue-500"
                    />
                  </div>

                  <div className="rounded-md border border-zinc-800 bg-[#0D1015] p-2">
                    <div className="flex items-center justify-between text-[10px] mb-1">
                      <span className="text-zinc-300 font-medium">Music Vol</span>
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-zinc-200">
                          {Math.round(props.audioSettings.musicVolume * 100)}%
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            props.onUpdateAudioSettings({
                              musicMuted: !props.audioSettings.musicMuted,
                            })
                          }
                          aria-label="Toggle music mute"
                          className="text-zinc-300 hover:text-white"
                        >
                          {props.audioSettings.musicMuted ? (
                            <VolumeX className="w-3.5 h-3.5 text-rose-400" />
                          ) : (
                            <Volume2 className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.02}
                      value={props.audioSettings.musicVolume}
                      onChange={(e) =>
                        props.onUpdateAudioSettings({
                          musicVolume: Number(e.target.value),
                        })
                      }
                      className="w-full accent-emerald-500"
                    />
                  </div>

                  <div className="rounded-md border border-zinc-800 bg-[#0D1015] p-2">
                    <div className="flex items-center justify-between text-[10px] mb-1">
                      <span className="text-rose-200 font-medium">
                        Voiceover Vol
                      </span>
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-zinc-200">
                          {Math.round(
                            props.audioSettings.voiceoverVolume * 100
                          )}
                          %
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            props.onUpdateAudioSettings({
                              voiceoverMuted:
                                !props.audioSettings.voiceoverMuted,
                            })
                          }
                          aria-label="Toggle voiceover mute"
                          className="text-zinc-300 hover:text-white"
                        >
                          {props.audioSettings.voiceoverMuted ? (
                            <VolumeX className="w-3.5 h-3.5 text-rose-400" />
                          ) : (
                            <Volume2 className="w-3.5 h-3.5 text-rose-300" />
                          )}
                        </button>
                      </div>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1.5}
                      step={0.05}
                      value={props.audioSettings.voiceoverVolume}
                      onChange={(e) =>
                        props.onUpdateAudioSettings({
                          voiceoverVolume: Number(e.target.value),
                        })
                      }
                      className="w-full accent-rose-500"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 rounded-md border border-zinc-800 bg-[#0D1015] px-2.5 py-1.5">
                  <label className="inline-flex items-center gap-2 text-[11px] text-zinc-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={props.audioSettings.autoDuckingEnabled}
                      onChange={(e) =>
                        props.onUpdateAudioSettings({
                          autoDuckingEnabled: e.target.checked,
                        })
                      }
                      className="accent-blue-500"
                    />
                    <span className="font-medium">
                      Auto-Ducking (Lower music &amp; BG video while Voiceover plays)
                    </span>
                  </label>
                  <span
                    className={`text-[10px] font-mono ${
                      props.audioSettings.autoDuckingEnabled
                        ? 'text-blue-300'
                        : 'text-zinc-500'
                    }`}
                  >
                    {props.audioSettings.autoDuckingEnabled ? 'ON' : 'OFF'}
                  </span>
                </div>

                {props.selectedAudioClip ? (
                  <div className="rounded-md border border-emerald-500/40 bg-[#0D1015] p-2 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-medium text-emerald-200 truncate">
                        {props.selectedAudioClip.name}
                      </span>
                      <button
                        type="button"
                        onClick={props.onDeleteSelected}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-rose-500/45 bg-rose-500/15 hover:bg-rose-600 text-rose-200 hover:text-white text-[10px] font-semibold shrink-0"
                      >
                        <Trash2 className="w-3 h-3" aria-hidden="true" />
                        <span>Delete Track</span>
                      </button>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      <div>
                        <div className="flex justify-between text-[9px] text-zinc-400">
                          <span>Clip</span>
                          <span className="font-mono">
                            {Math.round(
                              (props.selectedAudioClip.volume ?? 1) * 100
                            )}
                            %
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={1.5}
                          step={0.05}
                          value={props.selectedAudioClip.volume ?? 1}
                          onChange={(e) =>
                            props.onUpdateAudioClip(
                              props.selectedAudioClip!.id,
                              {
                                volume: Number(e.target.value),
                              }
                            )
                          }
                          className="w-full accent-emerald-500"
                        />
                      </div>
                      <div>
                        <div className="flex justify-between text-[9px] text-zinc-400">
                          <span>Fade In</span>
                          <span className="font-mono">
                            {(props.selectedAudioClip.fadeIn ?? 0).toFixed(1)}s
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={Math.min(
                            5,
                            getAudioClipDuration(props.selectedAudioClip)
                          )}
                          step={0.1}
                          value={props.selectedAudioClip.fadeIn ?? 0}
                          onChange={(e) =>
                            props.onUpdateAudioClip(
                              props.selectedAudioClip!.id,
                              {
                                fadeIn: Number(e.target.value),
                              }
                            )
                          }
                          className="w-full accent-emerald-500"
                        />
                      </div>
                      <div>
                        <div className="flex justify-between text-[9px] text-zinc-400">
                          <span>Fade Out</span>
                          <span className="font-mono">
                            {(props.selectedAudioClip.fadeOut ?? 0).toFixed(1)}s
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={Math.min(
                            5,
                            getAudioClipDuration(props.selectedAudioClip)
                          )}
                          step={0.1}
                          value={props.selectedAudioClip.fadeOut ?? 0}
                          onChange={(e) =>
                            props.onUpdateAudioClip(
                              props.selectedAudioClip!.id,
                              {
                                fadeOut: Number(e.target.value),
                              }
                            )
                          }
                          className="w-full accent-emerald-500"
                        />
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-md border border-dashed border-zinc-800 bg-[#0D1015] p-2 flex items-center justify-center text-[10px] text-zinc-500">
                    Tap an audio block on the timeline for clip Fade In/Out
                  </div>
                )}
              </div>
            )}

            {musicSection === 'fx' && (
              <div className="space-y-2">
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                  <select
                    aria-label="Audio FX target"
                    value={props.audioSettings.effects.target}
                    onChange={(e) =>
                      updateAudioEffects({
                        target: e.target.value as 'both' | 'video' | 'music',
                      })
                    }
                    className="rounded border border-zinc-700 bg-[#0D1015] px-2 py-1 text-[10px] text-zinc-200 shrink-0"
                  >
                    <option value="both">All Audio</option>
                    <option value="video">Video Only</option>
                    <option value="music">Music Only</option>
                  </select>
                  {(
                    [
                      {id: 'normal', label: 'Normal'},
                      {id: 'deep', label: 'Deep'},
                      {id: 'chipmunk', label: 'Chipmunk'},
                      {id: 'robot', label: 'Robot'},
                      {id: 'radio', label: 'Radio'},
                    ] as Array<{id: VoiceChangerPreset; label: string}>
                  ).map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        const defaultPitch =
                          preset.id === 'deep'
                            ? -5
                            : preset.id === 'chipmunk'
                              ? 7
                              : preset.id === 'normal'
                                ? 0
                                : props.audioSettings.effects.pitchSemitones;
                        updateAudioEffects({
                          voicePreset: preset.id,
                          pitchSemitones: defaultPitch,
                        });
                      }}
                      className={`px-2 py-1 rounded border text-[10px] font-medium whitespace-nowrap shrink-0 ${
                        props.audioSettings.effects.voicePreset === preset.id
                          ? 'border-blue-500 bg-blue-600/25 text-blue-100'
                          : 'border-zinc-800 bg-[#0D1015] text-zinc-300'
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                  <label className="inline-flex items-center gap-1 px-2 py-1 rounded border border-zinc-800 bg-[#0D1015] text-[10px] text-zinc-200 whitespace-nowrap shrink-0">
                    <input
                      type="checkbox"
                      checked={props.audioSettings.effects.noiseReductionEnabled}
                      onChange={(e) =>
                        updateAudioEffects({
                          noiseReductionEnabled: e.target.checked,
                        })
                      }
                      className="accent-emerald-500"
                    />
                    <span>Denoise</span>
                  </label>
                  <label className="inline-flex items-center gap-1 px-2 py-1 rounded border border-zinc-800 bg-[#0D1015] text-[10px] text-zinc-200 whitespace-nowrap shrink-0">
                    <input
                      type="checkbox"
                      checked={props.audioSettings.effects.voiceEnhanceEnabled}
                      onChange={(e) =>
                        updateAudioEffects({
                          voiceEnhanceEnabled: e.target.checked,
                        })
                      }
                      className="accent-sky-500"
                    />
                    <span>Voice Clarity</span>
                  </label>
                  <label className="inline-flex items-center gap-1 px-2 py-1 rounded border border-zinc-800 bg-[#0D1015] text-[10px] text-zinc-200 whitespace-nowrap shrink-0">
                    <input
                      type="checkbox"
                      checked={props.audioSettings.effects.autoVolumeEnabled}
                      onChange={(e) =>
                        updateAudioEffects({autoVolumeEnabled: e.target.checked})
                      }
                      className="accent-blue-500"
                    />
                    <span>Normalize</span>
                  </label>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <div className="flex justify-between text-[10px] text-zinc-400">
                      <span>Pitch</span>
                      <span className="font-mono text-zinc-200">
                        {props.audioSettings.effects.pitchSemitones} st
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-12}
                      max={12}
                      step={1}
                      value={props.audioSettings.effects.pitchSemitones}
                      onChange={(e) =>
                        updateAudioEffects({
                          pitchSemitones: Number(e.target.value),
                        })
                      }
                      className="w-full accent-blue-500"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[10px] text-zinc-400">
                      <label className="inline-flex items-center gap-1">
                        <input
                          type="checkbox"
                          checked={props.audioSettings.effects.echoEnabled}
                          onChange={(e) =>
                            updateAudioEffects({echoEnabled: e.target.checked})
                          }
                          className="accent-blue-500"
                        />
                        <span>Echo</span>
                      </label>
                      <span className="font-mono">
                        {props.audioSettings.effects.echoAmount}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      disabled={!props.audioSettings.effects.echoEnabled}
                      value={props.audioSettings.effects.echoAmount}
                      onChange={(e) =>
                        updateAudioEffects({echoAmount: Number(e.target.value)})
                      }
                      className="w-full accent-blue-500 disabled:opacity-40"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[10px] text-zinc-400">
                      <label className="inline-flex items-center gap-1">
                        <input
                          type="checkbox"
                          checked={props.audioSettings.effects.reverbEnabled}
                          onChange={(e) =>
                            updateAudioEffects({reverbEnabled: e.target.checked})
                          }
                          className="accent-blue-500"
                        />
                        <span>Reverb</span>
                      </label>
                      <span className="font-mono">
                        {props.audioSettings.effects.reverbAmount}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      disabled={!props.audioSettings.effects.reverbEnabled}
                      value={props.audioSettings.effects.reverbAmount}
                      onChange={(e) =>
                        updateAudioEffects({
                          reverbAmount: Number(e.target.value),
                        })
                      }
                      className="w-full accent-blue-500 disabled:opacity-40"
                    />
                  </div>
                </div>
              </div>
            )}

            {musicSection === 'beats' && (
              <div className="flex items-center gap-2 flex-wrap">
                {props.audioClips.length === 0 ? (
                  <p className="text-[11px] text-zinc-400">
                    Upload or add an audio track first to detect BPM beats.
                  </p>
                ) : (
                  (() => {
                    const beatClip =
                      props.selectedAudioClip ?? props.audioClips[0];
                    return (
                      <>
                        <button
                          type="button"
                          disabled={props.beatAnalyzing}
                          onClick={() => props.onAnalyzeBeats(beatClip.id)}
                          className="px-3 py-1.5 rounded-md bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-[11px] font-semibold text-zinc-950"
                        >
                          {props.beatAnalyzing
                            ? 'Analyzing...'
                            : `Detect Beats (${beatClip.name})`}
                        </button>
                        {props.beatSync && (
                          <>
                            <span className="text-[11px] font-mono text-amber-200 px-2 py-1 rounded bg-amber-500/15 border border-amber-500/30">
                              {props.beatSync.bpm} BPM ·{' '}
                              {props.beatSync.beatTimes.length} beats
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                const nextBeat =
                                  props.beatSync!.beatTimes.find(
                                    (t) => t > props.currentTime + 0.05
                                  ) ?? props.beatSync!.beatTimes[0];
                                props.onSeek(nextBeat);
                              }}
                              className="px-2.5 py-1 rounded-md border border-zinc-700 bg-[#0D1015] text-[11px] text-zinc-200 hover:text-white"
                            >
                              Jump to Next Beat
                            </button>
                            <button
                              type="button"
                              onClick={props.onClearBeats}
                              className="px-2 py-1 text-[10px] text-zinc-400 hover:text-zinc-200"
                            >
                              Clear
                            </button>
                          </>
                        )}
                        {props.beatError && (
                          <span className="text-[10px] text-rose-400">
                            {props.beatError}
                          </span>
                        )}
                      </>
                    );
                  })()
                )}
              </div>
            )}
          </div>
        )}

        {/* ================= TEXT ================= */}
        {activeTool === 'text' && (
          <div className="space-y-2 overflow-y-auto max-h-[38vh] pb-20">
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              <button
                type="button"
                onClick={props.onAddTextOverlay}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-semibold shrink-0"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Add Text</span>
              </button>

              {props.textOverlays.map((txt) => (
                <button
                  key={txt.id}
                  type="button"
                  onClick={() => props.onSelectTextOverlay(txt.id)}
                  className={`px-2 py-1 rounded-md border text-[11px] max-w-[120px] truncate shrink-0 ${
                    selectedText?.id === txt.id
                      ? 'border-amber-400 bg-amber-500/20 text-amber-100'
                      : 'border-zinc-800 bg-[#0D1015] text-zinc-300'
                  }`}
                >
                  {txt.text || 'Text'}
                </button>
              ))}
            </div>

            {selectedText ? (
              <div className="space-y-2">
                {/* Text Input + Outline / Shadow / BG Box / Delete */}
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                  <input
                    type="text"
                    value={selectedText.text}
                    onChange={(e) =>
                      props.onUpdateTextOverlay(selectedText.id, {
                        text: e.target.value,
                      })
                    }
                    placeholder="Type English or বাংলা text..."
                    className="flex-1 min-w-[130px] rounded border border-zinc-700 bg-[#0B0D10] px-2 py-1 text-xs text-zinc-100 focus:outline-none focus:border-blue-500"
                  />

                  <button
                    type="button"
                    onClick={() =>
                      props.onUpdateTextOverlay(selectedText.id, {
                        hasOutline: !selectedText.hasOutline,
                      })
                    }
                    className={`shrink-0 px-2 py-1 rounded border text-[10px] font-medium whitespace-nowrap ${
                      selectedText.hasOutline
                        ? 'border-sky-500 bg-sky-500/20 text-sky-200'
                        : 'border-zinc-700 bg-[#0D1015] text-zinc-400'
                    }`}
                  >
                    Outline
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      props.onUpdateTextOverlay(selectedText.id, {
                        hasShadow: !(
                          selectedText.hasShadow ?? !selectedText.hasBackground
                        ),
                      })
                    }
                    className={`shrink-0 px-2 py-1 rounded border text-[10px] font-medium whitespace-nowrap ${
                      (selectedText.hasShadow ?? !selectedText.hasBackground)
                        ? 'border-sky-500 bg-sky-500/20 text-sky-200'
                        : 'border-zinc-700 bg-[#0D1015] text-zinc-400'
                    }`}
                  >
                    Shadow
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      props.onUpdateTextOverlay(selectedText.id, {
                        hasBackground: !selectedText.hasBackground,
                      })
                    }
                    className={`shrink-0 px-2 py-1 rounded border text-[10px] font-medium whitespace-nowrap ${
                      selectedText.hasBackground
                        ? 'border-blue-500 bg-blue-600/20 text-blue-200'
                        : 'border-zinc-700 bg-[#0D1015] text-zinc-400'
                    }`}
                  >
                    BG Box
                  </button>

                  <button
                    type="button"
                    onClick={() => props.onDeleteTextOverlay(selectedText.id)}
                    aria-label="Delete text layer"
                    className="shrink-0 p-1.5 rounded border border-zinc-700 text-zinc-400 hover:text-rose-300 hover:border-rose-500/40"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>

                {/* Live Multi-Style English & Bangla Font Picker with Visible Scrollbar & Arrow Buttons */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[10px] text-zinc-400">
                    <span>Font Style (English &amp; বাংলা)</span>
                    <span className="font-mono text-zinc-300">
                      {FONT_OPTIONS.find((f) => f.value === selectedText.fontFamily)
                        ?.label ?? selectedText.fontFamily}
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      aria-label="Scroll fonts left"
                      onClick={() =>
                        fontScrollRef.current?.scrollBy({
                          left: -180,
                          behavior: 'smooth',
                        })
                      }
                      className="shrink-0 w-7 h-10 rounded-md border border-zinc-700/80 bg-[#0D1015] hover:bg-zinc-800 hover:border-blue-500/60 text-zinc-200 flex items-center justify-center transition-colors"
                    >
                      <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                    </button>
                    <div
                      ref={fontScrollRef}
                      className="flex-1 min-w-0 flex items-center gap-1.5 overflow-x-auto font-scrollbar pb-1.5"
                    >
                      {FONT_OPTIONS.map((f) => {
                        const activeFont = selectedText.fontFamily === f.value;
                        const previewStack = resolveTextFontStack(f.value);
                        return (
                          <button
                            key={f.value}
                            type="button"
                            onClick={() =>
                              props.onUpdateTextOverlay(selectedText.id, {
                                fontFamily: f.value,
                              })
                            }
                            className={`shrink-0 px-2.5 py-1.5 rounded-md border text-center transition-colors ${
                              activeFont
                                ? 'border-blue-500 bg-blue-600/20 text-white'
                                : 'border-zinc-800 bg-[#0D1015] text-zinc-300 hover:border-zinc-600'
                            }`}
                          >
                            <div
                              style={{fontFamily: previewStack}}
                              className="text-xs font-bold leading-tight whitespace-nowrap"
                            >
                              {f.sample}
                            </div>
                            <div
                              style={{fontFamily: previewStack}}
                              className="text-[9px] text-zinc-300 whitespace-nowrap mt-0.5"
                            >
                              {f.label}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                    <button
                      type="button"
                      aria-label="Scroll fonts right"
                      onClick={() =>
                        fontScrollRef.current?.scrollBy({
                          left: 180,
                          behavior: 'smooth',
                        })
                      }
                      className="shrink-0 w-7 h-10 rounded-md border border-zinc-700/80 bg-[#0D1015] hover:bg-zinc-800 hover:border-blue-500/60 text-zinc-200 flex items-center justify-center transition-colors"
                    >
                      <ChevronRight className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                {/* Color Picker + Text Opacity (Deep / Light) + BG Box Opacity */}
                <div className="flex items-center gap-2.5 overflow-x-auto no-scrollbar pt-0.5">
                  <div className="shrink-0 flex items-center gap-1">
                    {TEXT_COLORS.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() =>
                          props.onUpdateTextOverlay(selectedText.id, {
                            color: hex,
                          })
                        }
                        aria-label={`Color ${hex}`}
                        style={{backgroundColor: hex}}
                        className={`w-5 h-5 rounded border ${
                          selectedText.color.toUpperCase() === hex
                            ? 'border-blue-400 ring-1 ring-blue-400'
                            : 'border-zinc-700'
                        }`}
                      />
                    ))}
                    <label
                      title="Custom text color"
                      className="w-5 h-5 rounded border border-zinc-600 bg-gradient-to-tr from-rose-500 via-amber-400 to-sky-500 cursor-pointer flex items-center justify-center overflow-hidden"
                    >
                      <input
                        type="color"
                        aria-label="Custom text color"
                        value={selectedText.color}
                        onChange={(e) =>
                          props.onUpdateTextOverlay(selectedText.id, {
                            color: e.target.value,
                          })
                        }
                        className="opacity-0 w-full h-full cursor-pointer"
                      />
                    </label>
                  </div>

                  <div className="shrink-0 w-[124px]">
                    <div className="flex justify-between text-[10px] text-zinc-400">
                      <span>Text Opacity</span>
                      <span className="font-mono text-zinc-200">
                        {Math.round((selectedText.opacity ?? 1) * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.1}
                      max={1}
                      step={0.05}
                      aria-label="Text Opacity Deep or Light"
                      value={selectedText.opacity ?? 1}
                      onChange={(e) =>
                        props.onUpdateTextOverlay(selectedText.id, {
                          opacity: Number(e.target.value),
                        })
                      }
                      className="w-full accent-sky-400"
                    />
                  </div>

                  {selectedText.hasBackground && (
                    <div className="shrink-0 w-[108px]">
                      <div className="flex justify-between text-[10px] text-zinc-400">
                        <span>BG Opacity</span>
                        <span className="font-mono text-zinc-200">
                          {Math.round(
                            (selectedText.backgroundOpacity ?? 1) * 100
                          )}
                          %
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        aria-label="Background Box Opacity"
                        value={selectedText.backgroundOpacity ?? 1}
                        onChange={(e) =>
                          props.onUpdateTextOverlay(selectedText.id, {
                            backgroundOpacity: Number(e.target.value),
                          })
                        }
                        className="w-full accent-blue-500"
                      />
                    </div>
                  )}
                </div>

                {/* Text Size (14px-140px with -/+) + Rotate + Animation */}
                <div className="flex items-center gap-2.5 overflow-x-auto no-scrollbar pt-0.5">
                  <div className="shrink-0 w-[158px]">
                    <div className="flex justify-between text-[10px] text-zinc-400">
                      <span>Text Size</span>
                      <span className="font-mono text-zinc-200">
                        {selectedText.fontSize}px
                      </span>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        aria-label="Decrease text size"
                        onClick={() =>
                          props.onUpdateTextOverlay(selectedText.id, {
                            fontSize: Math.max(14, selectedText.fontSize - 2),
                          })
                        }
                        className="w-5 h-5 rounded border border-zinc-700 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 flex items-center justify-center shrink-0"
                      >
                        <Minus className="w-2.5 h-2.5" aria-hidden="true" />
                      </button>
                      <input
                        type="range"
                        min={14}
                        max={140}
                        aria-label="Text Size"
                        value={selectedText.fontSize}
                        onChange={(e) =>
                          props.onUpdateTextOverlay(selectedText.id, {
                            fontSize: Number(e.target.value),
                          })
                        }
                        className="flex-1 min-w-0 accent-blue-500"
                      />
                      <button
                        type="button"
                        aria-label="Increase text size"
                        onClick={() =>
                          props.onUpdateTextOverlay(selectedText.id, {
                            fontSize: Math.min(140, selectedText.fontSize + 2),
                          })
                        }
                        className="w-5 h-5 rounded border border-zinc-700 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 flex items-center justify-center shrink-0"
                      >
                        <Plus className="w-2.5 h-2.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  <div className="shrink-0 w-[96px]">
                    <div className="flex justify-between text-[10px] text-zinc-400">
                      <span>Rotate</span>
                      <span className="font-mono text-zinc-200">
                        {Math.round(selectedText.rotation ?? 0)}°
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-180}
                      max={180}
                      aria-label="Text Rotation"
                      value={selectedText.rotation ?? 0}
                      onChange={(e) =>
                        props.onUpdateTextOverlay(selectedText.id, {
                          rotation: Number(e.target.value),
                        })
                      }
                      className="w-full accent-blue-500"
                    />
                  </div>

                  <div className="shrink-0 w-[104px]">
                    <div className="flex justify-between text-[10px] text-zinc-400">
                      <span>Anim Speed</span>
                      <span className="font-mono text-zinc-200">
                        {(selectedText.animationSpeed ?? 1).toFixed(1)}x
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.5}
                      max={2.5}
                      step={0.1}
                      aria-label="Text Animation Speed"
                      value={selectedText.animationSpeed ?? 1}
                      onChange={(e) =>
                        props.onUpdateTextOverlay(selectedText.id, {
                          animationSpeed: Number(e.target.value),
                        })
                      }
                      className="w-full accent-sky-400"
                    />
                  </div>
                </div>

                {/* Expanded 20+ Smooth Text Animations Pill Strip */}
                <div className="space-y-1 pt-0.5">
                  <div className="flex items-center justify-between text-[10px] text-zinc-400">
                    <span>Animation ({OVERLAY_ANIMATION_OPTIONS.length})</span>
                    <span className="font-mono text-zinc-300">
                      {OVERLAY_ANIMATION_OPTIONS.find(
                        (a) => a.id === (selectedText.animation ?? 'none')
                      )?.label ?? 'None'}
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      aria-label="Scroll animations left"
                      onClick={() =>
                        animScrollRef.current?.scrollBy({
                          left: -180,
                          behavior: 'smooth',
                        })
                      }
                      className="shrink-0 w-6 h-7 rounded border border-zinc-700/80 bg-[#0D1015] hover:bg-zinc-800 text-zinc-200 flex items-center justify-center"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    <div
                      ref={animScrollRef}
                      className="flex-1 min-w-0 flex items-center gap-1 overflow-x-auto font-scrollbar pb-1.5"
                    >
                      {OVERLAY_ANIMATION_OPTIONS.map((a) => {
                        const isActiveAnim =
                          (selectedText.animation ?? 'none') === a.id;
                        return (
                          <button
                            key={a.id}
                            type="button"
                            onClick={() =>
                              props.onUpdateTextOverlay(selectedText.id, {
                                animation: a.id,
                              })
                            }
                            className={`shrink-0 px-2.5 py-1 rounded-full text-[10px] font-semibold whitespace-nowrap border transition-colors ${
                              isActiveAnim
                                ? 'border-blue-400 bg-blue-600 text-white shadow-sm'
                                : 'border-zinc-800 bg-[#0D1015] text-zinc-300 hover:border-zinc-600'
                            }`}
                          >
                            {a.label}
                          </button>
                        );
                      })}
                    </div>
                    <button
                      type="button"
                      aria-label="Scroll animations right"
                      onClick={() =>
                        animScrollRef.current?.scrollBy({
                          left: 180,
                          behavior: 'smooth',
                        })
                      }
                      className="shrink-0 w-6 h-7 rounded border border-zinc-700/80 bg-[#0D1015] hover:bg-zinc-800 text-zinc-200 flex items-center justify-center"
                    >
                      <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-[11px] text-zinc-500">
                Tap &ldquo;+ Add Text&rdquo; or select any text layer to edit
                English/Bangla font style, opacity, size, or drag corner handles
                on the canvas.
              </p>
            )}
          </div>
        )}

        {/* ================= STICKER ================= */}
        {activeTool === 'sticker' && (() => {
          const activeSticker =
            props.selectedOverlay &&
            !props.selectedOverlay.isLogo &&
            props.selectedOverlay.assetId !== 'jit-watermark'
              ? props.selectedOverlay
              : null;
          const stickerDef = activeSticker?.stickerKind
            ? getStickerDefinition(activeSticker.stickerKind)
            : null;
          const baseW =
            activeSticker?.baseWidth ?? stickerDef?.defaultWidth ?? 0.26;
          const sizePct = activeSticker
            ? Math.max(
                30,
                Math.min(
                  250,
                  Math.round(
                    (activeSticker.scale ??
                      activeSticker.width / Math.max(0.05, baseW)) *
                      100
                  )
                )
              )
            : 100;

          return (
            <div className="space-y-1.5">
              {/* Category Pill Tabs + Custom Sticker Upload + JIT Watermark */}
              <div className="flex items-center justify-between gap-2 overflow-x-auto no-scrollbar">
                <div className="flex items-center gap-1 shrink-0">
                  {STICKER_CATEGORY_TABS.map((tab) => {
                    const isActiveTab = stickerCategory === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setStickerCategory(tab.id)}
                        className={`px-2.5 py-1 rounded-full text-[10px] font-semibold whitespace-nowrap transition-colors ${
                          isActiveTab
                            ? 'bg-blue-600 text-white shadow-sm'
                            : 'bg-zinc-800/90 text-zinc-300 hover:bg-zinc-700'
                        }`}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => stickerFileInputRef.current?.click()}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-sky-500/40 bg-sky-500/15 hover:bg-sky-500/25 text-sky-200 text-[10px] font-semibold whitespace-nowrap transition-colors"
                  >
                    <Upload className="w-3 h-3" aria-hidden="true" />
                    <span>+ Custom Sticker</span>
                  </button>
                </div>

                {/* Compact JIT Watermark TL / TR / BL / BR */}
                <div className="shrink-0 flex items-center gap-1 rounded-lg border border-zinc-800 bg-[#0D1015] px-1.5 py-0.5">
                  <img
                    src={JIT_LOGO_URL}
                    alt="JIT"
                    className="w-4 h-4 rounded bg-white p-0.5 object-contain"
                  />
                  <button
                    type="button"
                    onClick={() => props.onAddJitLogoWatermark(watermarkCorner)}
                    className="px-1.5 py-0.5 rounded bg-blue-600 hover:bg-blue-500 text-[9px] font-semibold text-white whitespace-nowrap"
                  >
                    + JIT Watermark
                  </button>
                  <div className="flex items-center gap-0.5">
                    {(
                      [
                        'top-left',
                        'top-right',
                        'bottom-left',
                        'bottom-right',
                      ] as WatermarkCorner[]
                    ).map((corner) => (
                      <button
                        key={corner}
                        type="button"
                        onClick={() => setWatermarkCorner(corner)}
                        className={`px-1 rounded text-[8px] uppercase ${
                          watermarkCorner === corner
                            ? 'bg-zinc-200 text-zinc-900 font-bold'
                            : 'bg-zinc-800 text-zinc-400'
                        }`}
                      >
                        {WATERMARK_CORNER_POSITIONS[corner].label
                          .split(' ')
                          .map((w) => w[0])
                          .join('')}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Category Sticker Cards */}
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                {getStickersByCategory(stickerCategory).map((st) => {
                  const isWide = st.aspectRatio >= 2.0;
                  return (
                    <button
                      key={st.kind}
                      type="button"
                      onClick={() => props.onAddStickerOverlay(st.kind)}
                      title={`Add ${st.label} sticker (3s)`}
                      className={`shrink-0 ${
                        isWide ? 'w-[92px]' : 'w-[70px]'
                      } py-1.5 px-1.5 rounded-lg border border-zinc-800 bg-[#0D1015] hover:border-blue-500/70 hover:bg-zinc-800/70 flex flex-col items-center gap-1 transition-colors`}
                    >
                      <div className="h-7 w-full flex items-center justify-center">
                        <img
                          src={st.dataUrl}
                          alt={st.label}
                          className="max-h-7 max-w-full object-contain pointer-events-none"
                        />
                      </div>
                      <span className="text-[9px] font-medium text-zinc-300 truncate w-full text-center">
                        {st.label}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Face Glow + Selected Sticker Size / Center / Anim / Opacity / Rotate / Delete */}
              <div className="flex items-center gap-2.5 pt-1 border-t border-zinc-800/70 overflow-x-auto no-scrollbar">
                {!activeSticker ? (
                  <div className="flex-1 min-w-[140px]">
                    <div className="flex justify-between text-[10px] text-zinc-400">
                      <span>Face Glow Beauty</span>
                      <span className="font-mono text-zinc-200">
                        {props.filters.faceGlow}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={props.filters.faceGlow}
                      onChange={(e) =>
                        props.onUpdateFilters({faceGlow: Number(e.target.value)})
                      }
                      className="w-full accent-pink-500"
                    />
                  </div>
                ) : (
                  <>
                    <div className="shrink-0 w-[96px]">
                      <div className="flex justify-between text-[10px] text-zinc-400">
                        <span>Sticker Size</span>
                        <span className="font-mono text-zinc-200">
                          {sizePct}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={30}
                        max={250}
                        step={5}
                        value={sizePct}
                        aria-label="Sticker Size"
                        onChange={(e) => {
                          const pct = Number(e.target.value);
                          const scaleVal = pct / 100;
                          const dims = ASPECT_RATIO_DIMENSIONS[props.aspectRatio];
                          const safeAspect =
                            activeSticker.aspectRatio > 0
                              ? activeSticker.aspectRatio
                              : 1;
                          const maxWidthByHeight =
                            0.92 * safeAspect * (dims.height / dims.width);
                          const nextWidth = Math.max(
                            0.06,
                            Math.min(0.92, maxWidthByHeight, baseW * scaleVal)
                          );
                          const drawW = nextWidth * dims.width;
                          const drawH = drawW / safeAspect;
                          const halfNormW = Math.min(
                            0.48,
                            drawW / 2 / dims.width + 0.005
                          );
                          const halfNormH = Math.min(
                            0.48,
                            drawH / 2 / dims.height + 0.005
                          );
                          const clampedX = Math.max(
                            halfNormW,
                            Math.min(1 - halfNormW, activeSticker.x)
                          );
                          const clampedY = Math.max(
                            halfNormH,
                            Math.min(1 - halfNormH, activeSticker.y)
                          );
                          props.onUpdateOverlay(activeSticker.id, {
                            width: Number(nextWidth.toFixed(4)),
                            baseWidth: baseW,
                            scale: Number(scaleVal.toFixed(2)),
                            x: clampedX,
                            y: clampedY,
                          });
                        }}
                        className="w-full accent-sky-400"
                      />
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        props.onUpdateOverlay(activeSticker.id, {x: 0.5, y: 0.5})
                      }
                      title="Center Sticker on Video Frame"
                      className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded border border-zinc-700 bg-zinc-800/80 hover:border-sky-400 text-[10px] font-medium text-zinc-200 whitespace-nowrap"
                    >
                      <Crosshair className="w-3 h-3 text-sky-400" aria-hidden="true" />
                      <span>Center Sticker</span>
                    </button>

                    <div className="shrink-0 flex items-center gap-1">
                      <span className="text-[9px] text-zinc-400 mr-0.5">
                        Anim
                      </span>
                      {(
                        [
                          {id: 'pop', label: 'Pop'},
                          {id: 'bounce', label: 'Bounce'},
                          {id: 'slide-up', label: 'Slide'},
                          {id: 'none', label: 'Static'},
                        ] as Array<{id: OverlayAnimationPreset; label: string}>
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            props.onUpdateOverlay(activeSticker.id, {
                              animation: opt.id,
                            })
                          }
                          className={`px-1.5 py-0.5 rounded text-[9px] font-semibold ${
                            (activeSticker.animation ?? 'none') === opt.id
                              ? 'bg-blue-600 text-white'
                              : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                    <div className="shrink-0 w-[86px]">
                      <div className="flex justify-between text-[10px] text-zinc-400">
                        <span>Opacity</span>
                        <span className="font-mono text-zinc-200">
                          {Math.round(activeSticker.opacity * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.1}
                        max={1}
                        step={0.05}
                        value={activeSticker.opacity}
                        aria-label="Sticker Opacity"
                        onChange={(e) =>
                          props.onUpdateOverlay(activeSticker.id, {
                            opacity: Number(e.target.value),
                          })
                        }
                        className="w-full accent-blue-500"
                      />
                    </div>
                    <div className="shrink-0 w-[86px]">
                      <div className="flex justify-between text-[10px] text-zinc-400">
                        <span>Rotate</span>
                        <span className="font-mono text-zinc-200">
                          {Math.round(activeSticker.rotation ?? 0)}°
                        </span>
                      </div>
                      <input
                        type="range"
                        min={-180}
                        max={180}
                        value={activeSticker.rotation ?? 0}
                        aria-label="Sticker Rotation"
                        onChange={(e) =>
                          props.onUpdateOverlay(activeSticker.id, {
                            rotation: Number(e.target.value),
                          })
                        }
                        className="w-full accent-blue-500"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => props.onDeleteOverlay(activeSticker.id)}
                      aria-label="Delete sticker"
                      className="shrink-0 p-1.5 rounded border border-zinc-700 text-zinc-400 hover:text-rose-300"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </>
                )}
              </div>
            </div>
          );
        })()}

        {/* ================= LOGO / CUSTOM WATERMARK ================= */}
        {activeTool === 'logo' && (() => {
          const logoLayers = props.overlayLayers.filter(
            (l) => l.isLogo || l.assetId === 'jit-watermark'
          );
          const activeLogo =
            logoLayers.find((l) => l.id === props.selectedOverlay?.id) ??
            logoLayers[0] ??
            null;
          const cornerOrder: WatermarkCorner[] = [
            'top-left',
            'top-right',
            'bottom-left',
            'bottom-right',
            'center',
          ];

          return (
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                <button
                  type="button"
                  onClick={() => logoFileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-semibold whitespace-nowrap shrink-0"
                >
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>+ Upload Custom Logo</span>
                </button>

                <button
                  type="button"
                  onClick={() => props.onAddJitLogoWatermark(logoCorner)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-zinc-700 bg-[#0D1015] hover:border-blue-400 text-zinc-200 text-[11px] font-medium whitespace-nowrap shrink-0"
                >
                  <img
                    src={JIT_LOGO_URL}
                    alt="JIT"
                    className="w-4 h-4 rounded bg-white p-0.5 object-contain"
                  />
                  <span>+ JIT Logo</span>
                </button>

                {logoLayers.map((logo) => (
                  <button
                    key={logo.id}
                    type="button"
                    onClick={() => props.onSelectOverlay(logo.id)}
                    className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-md border text-[10px] font-medium max-w-[130px] shrink-0 ${
                      activeLogo?.id === logo.id
                        ? 'border-blue-400 bg-blue-600/20 text-blue-100'
                        : 'border-zinc-800 bg-[#0D1015] text-zinc-300'
                    }`}
                  >
                    <img
                      src={logo.url}
                      alt={logo.name}
                      className="w-4 h-4 rounded object-contain bg-black/40 shrink-0"
                    />
                    <span className="truncate">{logo.name}</span>
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                <span className="text-[10px] font-medium text-zinc-400 shrink-0">
                  Place:
                </span>
                {cornerOrder.map((corner) => {
                  const pos = WATERMARK_CORNER_POSITIONS[corner];
                  const isAtCorner =
                    activeLogo &&
                    Math.abs(activeLogo.x - pos.x) < 0.03 &&
                    Math.abs(activeLogo.y - pos.y) < 0.03;
                  const active = isAtCorner || (!activeLogo && logoCorner === corner);
                  return (
                    <button
                      key={corner}
                      type="button"
                      onClick={() => {
                        setLogoCorner(corner);
                        if (activeLogo) {
                          props.onSelectOverlay(activeLogo.id);
                          props.onUpdateOverlay(activeLogo.id, {
                            x: pos.x,
                            y: pos.y,
                          });
                        }
                      }}
                      className={`px-2 py-1 rounded border text-[10px] font-medium whitespace-nowrap shrink-0 ${
                        active
                          ? 'border-blue-500 bg-blue-600/25 text-blue-100'
                          : 'border-zinc-800 bg-[#0D1015] text-zinc-300 hover:border-zinc-700'
                      }`}
                    >
                      {pos.label}
                    </button>
                  );
                })}
              </div>

              {activeLogo ? (
                <div className="flex items-center gap-3 pt-1 border-t border-zinc-800/70">
                  <div className="flex-1 min-w-[100px]">
                    <div className="flex justify-between text-[10px] text-zinc-400">
                      <span>Logo Size</span>
                      <span className="font-mono text-zinc-200">
                        {Math.round(activeLogo.width * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.1}
                      max={1}
                      step={0.02}
                      value={Math.max(0.1, Math.min(1, activeLogo.width))}
                      onChange={(e) =>
                        props.onUpdateOverlay(activeLogo.id, {
                          width: Number(e.target.value),
                        })
                      }
                      className="w-full accent-blue-500"
                    />
                  </div>

                  <div className="flex-1 min-w-[110px]">
                    <div className="flex justify-between text-[10px] text-zinc-400">
                      <span>Opacity (Light / Deep)</span>
                      <span className="font-mono text-zinc-200">
                        {Math.round(activeLogo.opacity * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.1}
                      max={1}
                      step={0.05}
                      value={Math.max(0.1, Math.min(1, activeLogo.opacity))}
                      onChange={(e) =>
                        props.onUpdateOverlay(activeLogo.id, {
                          opacity: Number(e.target.value),
                        })
                      }
                      className="w-full accent-blue-500"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => props.onDeleteOverlay(activeLogo.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-rose-500/45 bg-rose-500/15 hover:bg-rose-600 text-rose-200 hover:text-white text-[11px] font-semibold shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Delete Logo</span>
                  </button>
                </div>
              ) : (
                <p className="text-[11px] text-zinc-400">
                  Upload any transparent PNG/WebP/JPG logo, drag &amp; resize it
                  anywhere on the preview canvas, and adjust opacity.
                </p>
              )}
            </div>
          );
        })()}

        {/* ================= EFFECT ================= */}
        {activeTool === 'effect' && (
          <div className="space-y-2">
            {effectiveEffectTab === 'selected' && props.selectedEffect ? (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 items-center">
                <div>
                  <div className="flex justify-between text-[10px] text-zinc-400">
                    <span>Intensity</span>
                    <span className="font-mono text-emerald-300">
                      {Math.round(props.selectedEffect.intensity * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.1}
                    max={1}
                    step={0.05}
                    value={props.selectedEffect.intensity}
                    onChange={(e) =>
                      props.onUpdateEffectItem(props.selectedEffect!.id, {
                        intensity: Number(e.target.value),
                      })
                    }
                    className="w-full accent-emerald-500"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-[10px] text-zinc-400">
                    <span>Opacity</span>
                    <span className="font-mono text-zinc-200">
                      {Math.round(props.selectedEffect.opacity * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.1}
                    max={1}
                    step={0.05}
                    value={props.selectedEffect.opacity}
                    onChange={(e) =>
                      props.onUpdateEffectItem(props.selectedEffect!.id, {
                        opacity: Number(e.target.value),
                      })
                    }
                    className="w-full accent-blue-500"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-[10px] text-zinc-400">
                    <span>Duration</span>
                    <span className="font-mono text-zinc-200">
                      {(
                        props.selectedEffect.endTime -
                        props.selectedEffect.startTime
                      ).toFixed(1)}
                      s
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.5}
                    max={20}
                    step={0.5}
                    value={
                      props.selectedEffect.endTime -
                      props.selectedEffect.startTime
                    }
                    onChange={(e) =>
                      props.onUpdateEffectItem(props.selectedEffect!.id, {
                        endTime:
                          props.selectedEffect!.startTime +
                          Number(e.target.value),
                      })
                    }
                    className="w-full accent-blue-500"
                  />
                </div>

                {(props.selectedEffect.type === 'zoom-in' ||
                  props.selectedEffect.type === 'zoom-out') && (
                  <div>
                    <div className="flex justify-between text-[10px] text-zinc-400">
                      <span>Target Zoom</span>
                      <span className="font-mono text-cyan-300">
                        {props.selectedEffect.targetZoom ?? 165}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={110}
                      max={300}
                      step={5}
                      value={props.selectedEffect.targetZoom ?? 165}
                      onChange={(e) =>
                        props.onUpdateEffectItem(props.selectedEffect!.id, {
                          targetZoom: Number(e.target.value),
                        })
                      }
                      className="w-full accent-cyan-500"
                    />
                  </div>
                )}

                <div className="flex items-center justify-end">
                  <button
                    type="button"
                    onClick={() =>
                      props.onDeleteEffectItem(props.selectedEffect!.id)
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-rose-500/40 bg-rose-500/15 text-rose-200 text-[11px] font-medium"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Remove FX</span>
                  </button>
                </div>
              </div>
            ) : effectiveEffectTab === 'fx34' ? (
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                  <div className="relative w-32 shrink-0">
                    <Search
                      className="w-3 h-3 text-zinc-500 absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      type="text"
                      value={fxSearch}
                      onChange={(e) => setFxSearch(e.target.value)}
                      placeholder="Search FX..."
                      className="w-full rounded border border-zinc-700/80 bg-[#0B0D10] pl-6 pr-2 py-0.5 text-[10px] text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                  {FX34_SUBGROUP_LABELS.map((sg) => (
                    <button
                      key={sg.id}
                      type="button"
                      onClick={() => setFxSubgroup(sg.id)}
                      className={`px-2 py-0.5 rounded text-[10px] font-medium whitespace-nowrap shrink-0 ${
                        fxSubgroup === sg.id
                          ? 'bg-emerald-600/30 border border-emerald-500/50 text-emerald-200'
                          : 'bg-zinc-800/70 text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {sg.label}
                    </button>
                  ))}
                </div>

                {/* Horizontal Visual Effect Cards */}
                <div className="flex items-stretch gap-2 overflow-x-auto no-scrollbar pb-0.5">
                  {filteredFx34.map((fx) => (
                    <div key={fx.type} className="w-32 shrink-0">
                      <EffectPreviewCard
                        effect={fx}
                        isSelected={props.selectedEffect?.type === fx.type}
                        onAdd={props.onAddTimelineEffect}
                      />
                    </div>
                  ))}
                </div>
              </div>
            ) : effectiveEffectTab === 'weather' ? (
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
                {weatherEffects.map((w) => {
                  const Icon =
                    w.type === 'rain'
                      ? CloudRain
                      : w.type === 'snow'
                        ? CloudSnow
                        : Wind;
                  return (
                    <button
                      key={w.type}
                      type="button"
                      onClick={() => props.onAddTimelineEffect(w.type)}
                      className="shrink-0 w-36 rounded-lg border border-zinc-800 bg-[#0D1015] hover:border-violet-400 p-2.5 text-left flex items-center gap-2"
                    >
                      <Icon className="w-5 h-5 text-violet-400 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-zinc-100 truncate">
                          {w.name}
                        </p>
                        <p className="text-[10px] text-zinc-400 truncate">
                          {w.medHint}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
                {[...motionEffects, ...studioEffects].map((ef) => (
                  <button
                    key={ef.type}
                    type="button"
                    onClick={() => props.onAddTimelineEffect(ef.type)}
                    className="shrink-0 w-36 rounded-lg border border-zinc-800 bg-[#0D1015] hover:border-cyan-400 p-2 text-left"
                  >
                    <p className="text-xs font-semibold text-zinc-100 truncate">
                      {ef.icon} {ef.name}
                    </p>
                    <p className="text-[10px] text-zinc-400 truncate mt-0.5">
                      {ef.medHint}
                    </p>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ================= FILTER ================= */}
        {activeTool === 'filter' && (
          <div className="space-y-2">
            {/* Horizontal Visual Filter Cards */}
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              {FILTER_PRESETS.map((preset) => {
                const active = props.filters.preset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => props.onApplyFilterPreset(preset.id)}
                    className={`shrink-0 w-20 rounded-lg border overflow-hidden text-center transition-colors ${
                      active
                        ? 'border-blue-400 ring-1 ring-blue-400/70'
                        : 'border-zinc-800 hover:border-zinc-600'
                    }`}
                  >
                    <div
                      className={`h-8 w-full bg-gradient-to-br ${preset.swatch}`}
                    />
                    <span className="block px-1 py-1 text-[10px] font-medium text-zinc-200 bg-[#0D1015] truncate">
                      {preset.label}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Color & Light Adjust Sliders */}
            <div className="pt-1 border-t border-zinc-800/70 space-y-1">
              <div className="flex items-center justify-between text-[10px]">
                <span className="font-semibold uppercase tracking-wider text-zinc-400">
                  Color &amp; Light Adjust
                </span>
                <button
                  type="button"
                  onClick={props.onResetFilters}
                  className="px-2 py-0.5 rounded border border-zinc-700 bg-[#0D1015] text-[10px] font-medium text-zinc-300 hover:text-white"
                >
                  Reset
                </button>
              </div>
              <div className="flex items-center gap-3 overflow-x-auto no-scrollbar pb-0.5">
                {(
                  [
                    {key: 'brightness', label: 'Brightness', min: 50, max: 160},
                    {key: 'contrast', label: 'Contrast', min: 50, max: 180},
                    {key: 'saturation', label: 'Saturation', min: 0, max: 200},
                    {key: 'sharpen', label: 'Sharpen', min: 0, max: 100},
                    {key: 'vignette', label: 'Vignette', min: 0, max: 100},
                    {key: 'faceGlow', label: 'Face Glow', min: 0, max: 100},
                  ] as const
                ).map((slider) => (
                  <div key={slider.key} className="w-28 shrink-0">
                    <div className="flex justify-between text-[9px] text-zinc-400">
                      <span>{slider.label}</span>
                      <span className="font-mono text-zinc-200">
                        {props.filters[slider.key]}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={slider.min}
                      max={slider.max}
                      value={props.filters[slider.key]}
                      onChange={(e) =>
                        props.onUpdateFilters({
                          [slider.key]: Number(e.target.value),
                        })
                      }
                      className="w-full accent-blue-500"
                    />
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* ================= SPEED (0.25x - 4x + Reverse) ================= */}
        {activeTool === 'speed' && (
          <div className="space-y-2.5">
            <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
              <div className="flex-1 min-w-[180px]">
                <div className="flex justify-between text-[11px] mb-1">
                  <span className="text-zinc-300 font-medium">
                    Playback Speed
                  </span>
                  <span className="font-mono font-semibold text-blue-300">
                    {props.audioSettings.playbackSpeed.toFixed(2)}x
                  </span>
                </div>
                <input
                  type="range"
                  min={0.25}
                  max={4}
                  step={0.05}
                  value={props.audioSettings.playbackSpeed}
                  onChange={(e) =>
                    props.onUpdateAudioSettings({
                      playbackSpeed: Number(e.target.value),
                    })
                  }
                  aria-label="Playback speed 0.25x to 4x"
                  className="w-full accent-blue-500"
                />
              </div>

              <button
                type="button"
                disabled={!activeVideoClip || activeVideoClip.kind === 'freeze'}
                onClick={() => props.onToggleReverseClip(activeVideoClip?.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-md border text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  activeVideoClip?.reversed
                    ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                    : activeVideoClip && activeVideoClip.kind !== 'freeze'
                      ? 'border-zinc-700 bg-[#0D1015] hover:bg-zinc-800 text-zinc-200'
                      : 'border-zinc-800 bg-zinc-900/50 text-zinc-600 cursor-not-allowed'
                }`}
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {activeVideoClip?.reversed ? 'Reversed ON' : 'Reverse Clip'}
                </span>
              </button>
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {SPEED_PRESETS.map((spd) => {
                const active =
                  Math.abs(props.audioSettings.playbackSpeed - spd) < 0.03;
                return (
                  <button
                    key={spd}
                    type="button"
                    onClick={() =>
                      props.onUpdateAudioSettings({playbackSpeed: spd})
                    }
                    className={`px-2.5 py-1 rounded border font-mono text-[11px] font-medium shrink-0 ${
                      active
                        ? 'border-blue-500 bg-blue-600/25 text-blue-100'
                        : 'border-zinc-800 bg-[#0D1015] text-zinc-300 hover:border-zinc-700'
                    }`}
                  >
                    {spd}x
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => {
                  const existing = props.effectItems.find(
                    (e) => e.type === 'speed-ramp'
                  );
                  if (existing) {
                    props.onUpdateEffectItem(existing.id, {
                      speedRampMode: 'slow-mo' as SpeedRampMode,
                    });
                  } else {
                    props.onAddTimelineEffect('speed-ramp');
                  }
                }}
                className="px-2.5 py-1 rounded border border-cyan-500/40 bg-cyan-500/15 text-cyan-200 text-[11px] font-medium whitespace-nowrap shrink-0"
              >
                + Speed Ramp
              </button>
            </div>
          </div>
        )}

        {/* ================= PIP / MEDIA / BG CUT / AI ================= */}
        {activeTool === 'pip' && (
          <div className="space-y-2">
            {pipSection === 'media' && (
              <div className="space-y-2">
                <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
                  <button
                    type="button"
                    onClick={props.onTriggerPipUpload}
                    className="shrink-0 h-14 px-3 rounded-lg border border-dashed border-sky-500/60 bg-sky-500/10 hover:bg-sky-500/20 hover:border-sky-400 text-sky-100 flex items-center gap-1.5 text-[11px] font-semibold"
                  >
                    <Plus className="w-4 h-4 text-sky-400" />
                    <span>+ Add PIP Video</span>
                  </button>

                  <button
                    type="button"
                    onClick={props.onTriggerMediaUpload}
                    className="shrink-0 h-14 px-3 rounded-lg border border-dashed border-zinc-600 bg-[#0D1015] hover:border-blue-400 text-zinc-200 flex items-center gap-1.5 text-[11px] font-medium"
                  >
                    <Upload className="w-4 h-4 text-blue-400" />
                    <span>Import Media</span>
                  </button>

                  {props.mediaAssets.map((asset) => {
                    const isVideo = asset.kind === 'video';
                    return (
                      <div
                        key={asset.id}
                        className="shrink-0 rounded-lg border border-zinc-800 bg-[#0D1015] p-1.5 flex items-center gap-2"
                      >
                        <div className="w-11 h-11 rounded overflow-hidden bg-black flex items-center justify-center shrink-0">
                          {asset.thumbnailUrl ? (
                            <img
                              src={asset.thumbnailUrl}
                              alt={asset.name}
                              className="w-full h-full object-cover"
                            />
                          ) : isVideo ? (
                            <Film className="w-4 h-4 text-zinc-500" />
                          ) : (
                            <ImageIcon className="w-4 h-4 text-zinc-500" />
                          )}
                        </div>
                        <div className="min-w-0 max-w-[115px] space-y-1">
                          <p className="text-[10px] font-medium text-zinc-200 truncate">
                            {asset.name}
                          </p>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => props.onAddVideoToTimeline(asset)}
                              className="px-1.5 py-0.5 rounded bg-zinc-800 hover:bg-blue-600 text-[9px] font-medium text-zinc-200"
                            >
                              +Main
                            </button>
                            <button
                              type="button"
                              onClick={() => props.onAddOverlayToTimeline(asset)}
                              className="px-1.5 py-0.5 rounded bg-sky-600/30 hover:bg-sky-600 text-[9px] font-medium text-sky-100"
                            >
                              +PIP
                            </button>
                            <button
                              type="button"
                              onClick={() => props.onRemoveMediaAsset(asset.id)}
                              aria-label={`Remove ${asset.name}`}
                              className="p-0.5 text-zinc-500 hover:text-rose-400"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {props.selectedOverlay && (
                  <div className="space-y-1.5 pt-1 border-t border-zinc-800/70">
                    <div className="flex items-center gap-2.5 overflow-x-auto no-scrollbar">
                      <span className="text-[10px] text-sky-300 font-medium truncate max-w-[90px] shrink-0">
                        {props.selectedOverlay.name}
                      </span>
                      <div className="w-24 shrink-0">
                        <div className="flex justify-between text-[9px] text-zinc-400">
                          <span>Size</span>
                          <span className="font-mono">
                            {Math.round(props.selectedOverlay.width * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0.08}
                          max={1}
                          step={0.02}
                          value={props.selectedOverlay.width}
                          onChange={(e) =>
                            props.onUpdateOverlay(props.selectedOverlay!.id, {
                              width: Number(e.target.value),
                            })
                          }
                          className="w-full accent-sky-500"
                        />
                      </div>
                      <div className="w-24 shrink-0">
                        <div className="flex justify-between text-[9px] text-zinc-400">
                          <span>Opacity</span>
                          <span className="font-mono">
                            {Math.round(props.selectedOverlay.opacity * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0.1}
                          max={1}
                          step={0.05}
                          value={props.selectedOverlay.opacity}
                          onChange={(e) =>
                            props.onUpdateOverlay(props.selectedOverlay!.id, {
                              opacity: Number(e.target.value),
                            })
                          }
                          className="w-full accent-sky-500"
                        />
                      </div>
                      <div className="w-24 shrink-0">
                        <div className="flex justify-between text-[9px] text-zinc-400">
                          <span>Radius</span>
                          <span className="font-mono">
                            {Math.round(props.selectedOverlay.borderRadius ?? 0)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={50}
                          step={1}
                          value={props.selectedOverlay.borderRadius ?? 0}
                          onChange={(e) =>
                            props.onUpdateOverlay(props.selectedOverlay!.id, {
                              borderRadius: Number(e.target.value),
                            })
                          }
                          className="w-full accent-sky-400"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const ov = props.selectedOverlay!;
                          const nextMode =
                            ov.bgRemoval.mode === 'chroma-key'
                              ? 'none'
                              : 'chroma-key';
                          props.onUpdateOverlayBgRemoval(ov.id, {
                            mode: nextMode,
                            replacementType: 'transparent',
                          });
                        }}
                        title="1-Click Green/Blue Screen Chroma Key removal"
                        className={`px-2 py-1 rounded border text-[10px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                          props.selectedOverlay.bgRemoval.mode === 'chroma-key'
                            ? 'border-emerald-400 bg-emerald-500/25 text-emerald-200'
                            : 'border-zinc-700 bg-[#0D1015] text-zinc-200 hover:border-emerald-400'
                        }`}
                      >
                        Chroma Key
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          props.onChangeBgTargetKey(props.selectedOverlay!.id);
                          setPipSection('bg');
                        }}
                        className="px-2 py-1 rounded border border-zinc-700 text-[10px] text-zinc-200 hover:border-blue-400 whitespace-nowrap shrink-0"
                      >
                        <Eraser className="w-3 h-3 inline mr-1" />
                        BG Cut
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          props.onDeleteOverlay(props.selectedOverlay!.id)
                        }
                        className="inline-flex items-center gap-1 px-2 py-1 rounded border border-rose-500/45 bg-rose-500/15 hover:bg-rose-600 text-rose-200 hover:text-white text-[10px] font-semibold whitespace-nowrap shrink-0"
                      >
                        <Trash2 className="w-3 h-3" aria-hidden="true" />
                        <span>Delete PIP</span>
                      </button>
                    </div>

                    {props.selectedOverlay.bgRemoval.mode === 'chroma-key' && (
                      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
                        {CHROMA_SWATCHES.map((sw) => (
                          <button
                            key={sw.hex}
                            type="button"
                            onClick={() =>
                              props.onUpdateOverlayBgRemoval(
                                props.selectedOverlay!.id,
                                {keyColor: sw.hex}
                              )
                            }
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] shrink-0 ${
                              props.selectedOverlay!.bgRemoval.keyColor ===
                              sw.hex
                                ? 'border-emerald-400 bg-emerald-500/20 text-emerald-100'
                                : 'border-zinc-700 bg-[#0D1015] text-zinc-200'
                            }`}
                          >
                            <span
                              className="w-3 h-3 rounded-sm"
                              style={{backgroundColor: sw.hex}}
                            />
                            {sw.label}
                          </button>
                        ))}
                        <div className="w-28 shrink-0">
                          <span className="text-[9px] text-zinc-400">
                            Tolerance (
                            {Math.round(
                              props.selectedOverlay.bgRemoval.similarity * 100
                            )}
                            %)
                          </span>
                          <input
                            type="range"
                            min={0.05}
                            max={0.6}
                            step={0.01}
                            value={props.selectedOverlay.bgRemoval.similarity}
                            onChange={(e) =>
                              props.onUpdateOverlayBgRemoval(
                                props.selectedOverlay!.id,
                                {similarity: Number(e.target.value)}
                              )
                            }
                            className="w-full accent-emerald-500"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {pipSection === 'bg' && (
              <div className="space-y-2">
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                  <select
                    aria-label="BG Cut target"
                    value={props.bgTargetKey}
                    onChange={(e) => props.onChangeBgTargetKey(e.target.value)}
                    className="rounded border border-zinc-700 bg-[#0D1015] px-2 py-1 text-[10px] text-zinc-200 shrink-0"
                  >
                    <option value="main">Main Video</option>
                    {props.overlayLayers
                      .filter((l) => l.kind !== 'sticker')
                      .map((l) => (
                        <option key={l.id} value={l.id}>
                          PIP: {l.name}
                        </option>
                      ))}
                  </select>

                  {(
                    [
                      {id: 'none', label: 'Off'},
                      {id: 'ai-person', label: 'AI Person Cut'},
                      {id: 'chroma-key', label: 'Chroma Key'},
                    ] as Array<{id: BackgroundRemovalMode; label: string}>
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => updateTargetBgRemoval({mode: m.id})}
                      className={`px-2.5 py-1 rounded border text-[10px] font-medium whitespace-nowrap shrink-0 ${
                        activeBgConfig.mode === m.id
                          ? 'border-blue-500 bg-blue-600/25 text-blue-100'
                          : 'border-zinc-800 bg-[#0D1015] text-zinc-300'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}

                  {activeBgConfig.mode !== 'none' && (
                    <>
                      {(
                        [
                          {id: 'transparent', label: 'Transparent'},
                          {id: 'blur', label: 'Blur BG'},
                          {id: 'solid', label: 'Solid Color'},
                        ] as Array<{
                          id: BackgroundReplacementType;
                          label: string;
                        }>
                      ).map((rep) => (
                        <button
                          key={rep.id}
                          type="button"
                          onClick={() =>
                            updateTargetBgRemoval({replacementType: rep.id})
                          }
                          className={`px-2 py-1 rounded border text-[10px] whitespace-nowrap shrink-0 ${
                            activeBgConfig.replacementType === rep.id
                              ? 'border-emerald-500 bg-emerald-500/20 text-emerald-200'
                              : 'border-zinc-800 bg-[#0D1015] text-zinc-300'
                          }`}
                        >
                          {rep.label}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => bgFileInputRef.current?.click()}
                        className="px-2 py-1 rounded border border-zinc-700 bg-[#0D1015] text-[10px] text-zinc-200 whitespace-nowrap shrink-0"
                      >
                        Upload BG
                      </button>
                    </>
                  )}
                </div>

                {activeBgConfig.mode === 'chroma-key' && (
                  <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
                    {CHROMA_SWATCHES.map((sw) => (
                      <button
                        key={sw.hex}
                        type="button"
                        onClick={() =>
                          updateTargetBgRemoval({keyColor: sw.hex})
                        }
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-zinc-700 bg-[#0D1015] text-[10px] text-zinc-200 shrink-0"
                      >
                        <span
                          className="w-3 h-3 rounded-sm"
                          style={{backgroundColor: sw.hex}}
                        />
                        {sw.label}
                      </button>
                    ))}
                    <div className="w-28 shrink-0">
                      <span className="text-[9px] text-zinc-400">
                        Tolerance ({Math.round(activeBgConfig.similarity * 100)}
                        %)
                      </span>
                      <input
                        type="range"
                        min={0.05}
                        max={0.6}
                        step={0.01}
                        value={activeBgConfig.similarity}
                        onChange={(e) =>
                          updateTargetBgRemoval({
                            similarity: Number(e.target.value),
                          })
                        }
                        className="w-full accent-emerald-500"
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            {pipSection === 'ai' && (
              <div className="space-y-2">
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={aiTopic}
                    onChange={(e) => setAiTopic(e.target.value)}
                    placeholder="Video topic / context..."
                    className="flex-1 rounded border border-zinc-700 bg-[#0B0D10] px-2 py-1 text-xs text-zinc-100 focus:outline-none focus:border-blue-500"
                  />
                  <select
                    value={aiTone}
                    onChange={(e) => setAiTone(e.target.value)}
                    aria-label="AI tone"
                    className="rounded border border-zinc-700 bg-[#0B0D10] px-2 py-1 text-[11px] text-zinc-100"
                  >
                    <option value="Engaging">Engaging</option>
                    <option value="Educational">Educational</option>
                    <option value="Cinematic">Cinematic</option>
                    <option value="Fast-Paced">Shorts</option>
                  </select>
                  <button
                    type="button"
                    disabled={aiLoading}
                    onClick={() => {
                      void handleGenerateAI();
                    }}
                    className="px-3 py-1 rounded bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-[11px] font-semibold text-white inline-flex items-center gap-1 shrink-0"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{aiLoading ? 'Working...' : 'Generate'}</span>
                  </button>
                </div>

                {aiError && (
                  <p className="text-[10px] text-rose-400">{aiError}</p>
                )}

                {aiResult && (
                  <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
                    {aiResult.titles[0] && (
                      <button
                        type="button"
                        onClick={() =>
                          void handleCopy('title-0', aiResult.titles[0])
                        }
                        className="shrink-0 px-2 py-1 rounded border border-zinc-800 bg-[#0D1015] text-[10px] text-zinc-200 inline-flex items-center gap-1"
                      >
                        <Copy className="w-3 h-3" />
                        <span className="max-w-[160px] truncate">
                          {copiedKey === 'title-0'
                            ? 'Copied Title'
                            : aiResult.titles[0]}
                        </span>
                      </button>
                    )}

                    {aiResult.captions.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          props.onAddAllAICaptions(aiResult.captions);
                          setAddedCaptionKeys(
                            new Set(aiResult.captions.map((_, i) => i))
                          );
                        }}
                        className="shrink-0 px-2.5 py-1 rounded bg-emerald-600/25 border border-emerald-500/40 text-[10px] font-medium text-emerald-200"
                      >
                        {addedCaptionKeys.size === aiResult.captions.length
                          ? 'Captions Added'
                          : `+ Add ${aiResult.captions.length} Captions`}
                      </button>
                    )}

                    {aiResult.hashtags.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          void handleCopy('tags', aiResult.hashtags.join(' '))
                        }
                        className="shrink-0 px-2 py-1 rounded border border-zinc-800 bg-[#0D1015] text-[10px] text-blue-300"
                      >
                        {copiedKey === 'tags'
                          ? 'Copied Tags'
                          : 'Copy Hashtags'}
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
