import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {Plus, Trash2} from 'lucide-react';
import type {
  AspectRatioPreset,
  AudioSettings,
  BackgroundRemovalConfig,
  MotionTransform,
  OverlayLayerItem,
  TextOverlayItem,
  TimelineAudioClip,
  TimelineEffectItem,
  TimelineVideoClip,
  VideoFilters,
  VideoFitMode,
} from '../types/editor';
import {AudioEffectsGraph} from '../utils/audioEffects';
import {
  ASPECT_RATIO_DIMENSIONS,
  buildCanvasTextFont,
  isMediaReady,
  renderEditorFrame,
  type MediaSourceElement,
  type OverlayLayerBounds,
  type TextOverlayBounds,
} from '../utils/canvasRenderer';
import {preloadStickerImage} from '../utils/stickerRenderer';
import {
  computeVideoTimelineSegments,
  getAudioClipDuration,
  getSpeedRampMultiplierAtTime,
  resolveSegmentSourceTime,
  resolveVideoStateAtTime,
  type ComputedVideoSegment,
} from '../utils/timelineMath';

interface PreviewCanvasPlayerProps {
  videoClips: TimelineVideoClip[];
  effectItems: TimelineEffectItem[];
  overlayLayers: OverlayLayerItem[];
  audioClips: TimelineAudioClip[];
  textOverlays: TextOverlayItem[];
  selectedOverlayId: string | null;
  selectedTextId: string | null;
  aspectRatio: AspectRatioPreset;
  fitMode: VideoFitMode;
  filters: VideoFilters;
  motionTransform: MotionTransform;
  mainBgRemoval: BackgroundRemovalConfig;
  audioSettings: AudioSettings;
  beatTimes?: number[];
  currentTime: number;
  totalDuration: number;
  isPlaying: boolean;
  isFullPreview: boolean;
  isExporting?: boolean;
  onTimeChange: (time: number) => void;
  onPlayStateChange: (playing: boolean) => void;
  onSelectOverlay: (id: string) => void;
  onUpdateOverlay: (id: string, patch: Partial<OverlayLayerItem>) => void;
  onDeleteSelectedOverlay?: (id: string) => void;
  onSelectTextOverlay: (id: string) => void;
  onUpdateTextOverlay: (id: string, patch: Partial<TextOverlayItem>) => void;
  onDeleteSelectedText?: (id: string) => void;
  onClearSelection?: () => void;
  onOpenUpload: () => void;
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  captureRawFrameRef: React.MutableRefObject<(() => string | null) | null>;
  ensureAudioReadyRef?: React.MutableRefObject<(() => void) | null>;
}

type CanvasDragState =
  | {
      kind: 'text';
      id: string;
      offsetX: number;
      offsetY: number;
    }
  | {
      kind: 'text-resize';
      id: string;
      centerX: number;
      centerY: number;
      baseHalfDiag: number;
      startFontSize: number;
      rotationDeg: number;
    }
  | {
      kind: 'overlay-move';
      id: string;
      offsetX: number;
      offsetY: number;
    }
  | {
      kind: 'overlay-resize';
      id: string;
      centerX: number;
      centerY: number;
      aspectRatio: number;
      rotationDeg: number;
    };

type PinchState =
  | {
      kind: 'overlay';
      id: string;
      startDist: number;
      startAngle: number;
      startWidth: number;
      startRotation: number;
    }
  | {
      kind: 'text';
      id: string;
      startDist: number;
      startAngle: number;
      startFontSize: number;
      startRotation: number;
    };

function normalizeAngleDelta(deg: number): number {
  let d = deg;
  while (d > 180) d -= 360;
  while (d < -180) d += 360;
  return d;
}

function clampOverlayToStage(
  x: number,
  y: number,
  widthNorm: number,
  aspectRatio: number,
  stageW: number,
  stageH: number
): {x: number; y: number} {
  const safeStageW = Math.max(1, stageW);
  const safeStageH = Math.max(1, stageH);
  const safeAspect = aspectRatio > 0 ? aspectRatio : 1;
  let drawW = Math.max(24, widthNorm * safeStageW);
  let drawH = Math.max(24, drawW / safeAspect);
  const maxFitW = safeStageW * 0.92;
  const maxFitH = safeStageH * 0.92;
  if (drawW > maxFitW) {
    drawW = maxFitW;
    drawH = drawW / safeAspect;
  }
  if (drawH > maxFitH) {
    drawH = maxFitH;
    drawW = drawH * safeAspect;
  }
  const halfNormW = Math.min(0.48, drawW / 2 / safeStageW + 0.005);
  const halfNormH = Math.min(0.48, drawH / 2 / safeStageH + 0.005);
  return {
    x: Math.max(halfNormW, Math.min(1 - halfNormW, x)),
    y: Math.max(halfNormH, Math.min(1 - halfNormH, y)),
  };
}

function pointInRotatedBox(
  px: number,
  py: number,
  left: number,
  top: number,
  width: number,
  height: number,
  rotationDeg: number
): boolean {
  const cx = left + width / 2;
  const cy = top + height / 2;
  const rad = (-rotationDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const dx = px - cx;
  const dy = py - cy;
  const lx = dx * cos - dy * sin;
  const ly = dx * sin + dy * cos;
  return Math.abs(lx) <= width / 2 + 4 && Math.abs(ly) <= height / 2 + 4;
}

export function PreviewCanvasPlayer({
  videoClips,
  effectItems,
  overlayLayers,
  audioClips,
  textOverlays,
  selectedOverlayId,
  selectedTextId,
  aspectRatio,
  fitMode,
  filters,
  motionTransform,
  mainBgRemoval,
  audioSettings,
  beatTimes = [],
  currentTime,
  totalDuration,
  isPlaying,
  isFullPreview,
  isExporting = false,
  onTimeChange,
  onPlayStateChange,
  onSelectOverlay,
  onUpdateOverlay,
  onDeleteSelectedOverlay,
  onSelectTextOverlay,
  onUpdateTextOverlay,
  onDeleteSelectedText,
  onClearSelection,
  onOpenUpload,
  canvasRef,
  captureRawFrameRef,
  ensureAudioReadyRef,
}: PreviewCanvasPlayerProps) {
  const videoRefA = useRef<HTMLVideoElement | null>(null);
  const videoRefB = useRef<HTMLVideoElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);

  const audioGraphRef = useRef<AudioEffectsGraph | null>(null);
  const videoAudioConnectedRef = useRef(false);
  const audioPoolRef = useRef<
    Map<
      string,
      {
        el: HTMLAudioElement;
        url: string;
        connected: boolean;
        gainNode: GainNode | null;
        clipVolume: number;
        isVoiceover: boolean;
      }
    >
  >(new Map());

  const freezeImagesRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const overlayElementsRef = useRef<Map<string, MediaSourceElement>>(new Map());
  const bgReplacementElRef = useRef<MediaSourceElement | null>(null);
  const lastValidPrimaryCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const lastValidOutgoingCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const frameProbeCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const lastPrimaryFrameRef = useRef<{
    url: string;
    canvas: HTMLCanvasElement;
    stamp: number;
    capturedTime: number;
    hadLuma: boolean;
    darkStreak: number;
  } | null>(null);
  const lastOutgoingFrameRef = useRef<{
    url: string;
    canvas: HTMLCanvasElement;
    stamp: number;
    capturedTime: number;
    hadLuma: boolean;
    darkStreak: number;
  } | null>(null);
  const slotWatchdogRef = useRef<{
    A: {
      clipUrl: string;
      attachedAt: number;
      lastProgressAt: number;
      lastVideoTime: number;
      stallSince: number | null;
      lastRequestedSeekTime: number | null;
    };
    B: {
      clipUrl: string;
      attachedAt: number;
      lastProgressAt: number;
      lastVideoTime: number;
      stallSince: number | null;
      lastRequestedSeekTime: number | null;
    };
  }>({
    A: {
      clipUrl: '',
      attachedAt: 0,
      lastProgressAt: 0,
      lastVideoTime: -1,
      stallSince: null,
      lastRequestedSeekTime: null,
    },
    B: {
      clipUrl: '',
      attachedAt: 0,
      lastProgressAt: 0,
      lastVideoTime: -1,
      stallSince: null,
      lastRequestedSeekTime: null,
    },
  });
  const recoveryStateRef = useRef<
    Map<string, {count: number; windowStart: number; timer: number | null}>
  >(new Map());
  const textBoundsRef = useRef<TextOverlayBounds[]>([]);
  const overlayBoundsRef = useRef<OverlayLayerBounds[]>([]);
  const dragStateRef = useRef<CanvasDragState | null>(null);
  const activePointersRef = useRef<Map<number, {x: number; y: number}>>(
    new Map()
  );
  const pinchStateRef = useRef<PinchState | null>(null);

  const [renderTick, setRenderTick] = useState(0);
  const [floatingDeleteBadge, setFloatingDeleteBadge] = useState<{
    id: string;
    kind: 'overlay' | 'text';
    x: number;
    y: number;
  } | null>(null);
  const lastFloatingBadgeRef = useRef<{
    id: string;
    kind: 'overlay' | 'text';
    x: number;
    y: number;
  } | null>(null);
  const [dpr, setDpr] = useState<number>(() =>
    typeof window !== 'undefined'
      ? Math.min(window.devicePixelRatio || 1, 2)
      : 1
  );
  const [stageSize, setStageSize] = useState<{width: number; height: number}>({
    width: 640,
    height: 360,
  });

  const targetDims = ASPECT_RATIO_DIMENSIONS[aspectRatio];
  const backingWidth = Math.max(2, Math.round(stageSize.width * dpr));
  const backingHeight = Math.max(2, Math.round(stageSize.height * dpr));

  const videoSegments = useMemo(
    () =>
      computeVideoTimelineSegments(
        videoClips,
        audioSettings.playbackSpeed,
        effectItems
      ),
    [videoClips, audioSettings.playbackSpeed, effectItems]
  );

  const hasSpeedRamps = useMemo(
    () => effectItems.some((e) => e.type === 'speed-ramp'),
    [effectItems]
  );

  const activeState = useMemo(
    () => resolveVideoStateAtTime(videoSegments, currentTime),
    [videoSegments, currentTime]
  );

  // Measure available pure stage container dynamically
  useLayoutEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      const pad = 8;
      const availW = Math.max(120, rect.width - pad);
      const availH = Math.max(72, rect.height - pad);
      const ratio = targetDims.width / targetDims.height;

      let w = availW;
      let h = w / ratio;
      if (h > availH) {
        h = availH;
        w = h * ratio;
      }
      const nextW = Math.round(w);
      const nextH = Math.round(h);
      const nextDpr = Math.min(window.devicePixelRatio || 1, 2);
      setDpr((prev) => (prev === nextDpr ? prev : nextDpr));
      setStageSize((prev) =>
        prev.width === nextW && prev.height === nextH
          ? prev
          : {width: nextW, height: nextH}
      );
    };

    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(el);
    window.addEventListener('resize', updateSize);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', updateSize);
    };
  }, [targetDims.width, targetDims.height, isFullPreview]);

  // Preload freeze-frame & photo HTMLImageElements on main track
  useEffect(() => {
    const map = freezeImagesRef.current;
    const activeIds = new Set(
      videoClips
        .filter((c) => c.kind === 'freeze' || c.kind === 'image')
        .map((c) => c.id)
    );
    for (const id of map.keys()) {
      if (!activeIds.has(id)) map.delete(id);
    }
    for (const clip of videoClips) {
      if ((clip.kind !== 'freeze' && clip.kind !== 'image') || map.has(clip.id)) {
        continue;
      }
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => setRenderTick((t) => t + 1);
      img.src = clip.url;
      map.set(clip.id, img);
    }
  }, [videoClips]);

  // Redraw canvas automatically when English/Bangla Google Fonts finish loading
  useEffect(() => {
    if (typeof document === 'undefined' || !document.fonts) return;
    let active = true;
    const triggerRedraw = () => {
      if (active) setRenderTick((t) => t + 1);
    };
    void document.fonts.ready.then(triggerRedraw).catch(() => {});
    for (const txt of textOverlays) {
      if (txt.fontFamily) {
        void document.fonts
          .load(buildCanvasTextFont(txt.fontFamily, 48))
          .then(triggerRedraw)
          .catch(() => {});
      }
    }
    const fontSet = document.fonts;
    fontSet.addEventListener?.('loadingdone', triggerRedraw);
    return () => {
      active = false;
      fontSet.removeEventListener?.('loadingdone', triggerRedraw);
    };
  }, [textOverlays]);

  // Manage DOM media elements for Overlay / PIP layers
  useEffect(() => {
    const map = overlayElementsRef.current;
    const activeIds = new Set(overlayLayers.map((l) => l.id));

    for (const [id, el] of map.entries()) {
      if (!activeIds.has(id)) {
        if (el instanceof HTMLVideoElement) {
          el.pause();
          el.removeAttribute('src');
          el.load();
        }
        map.delete(id);
      }
    }

    for (const layer of overlayLayers) {
      if (map.has(layer.id)) continue;
      if (layer.kind === 'sticker' && layer.stickerKind) {
        void preloadStickerImage(layer.stickerKind).then((img) => {
          map.set(layer.id, img);
          setRenderTick((t) => t + 1);
        });
      } else if (layer.kind === 'image') {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => setRenderTick((t) => t + 1);
        img.src = layer.url;
        map.set(layer.id, img);
      } else {
        const vid = document.createElement('video');
        vid.crossOrigin = 'anonymous';
        vid.playsInline = true;
        vid.muted = true;
        vid.preload = 'auto';
        vid.onloadeddata = () => setRenderTick((t) => t + 1);
        vid.onseeked = () => setRenderTick((t) => t + 1);
        const recoverOverlayVid = () => {
          const prevT = vid.currentTime || 0;
          vid.src = layer.url;
          vid.load();
          vid.addEventListener(
            'loadedmetadata',
            () => {
              try {
                vid.currentTime = prevT;
              } catch {
                // ignore
              }
              setRenderTick((t) => t + 1);
            },
            {once: true}
          );
        };
        vid.onerror = recoverOverlayVid;
        vid.onemptied = () => {
          if (vid.getAttribute('src')) recoverOverlayVid();
        };
        vid.src = layer.url;
        map.set(layer.id, vid);
      }
    }
  }, [overlayLayers]);

  // Manage custom BG replacement asset
  useEffect(() => {
    const prev = bgReplacementElRef.current;
    if (prev instanceof HTMLVideoElement) {
      prev.pause();
      prev.removeAttribute('src');
      prev.load();
    }
    bgReplacementElRef.current = null;

    if (
      mainBgRemoval.mode === 'none' ||
      !mainBgRemoval.replacementAssetUrl ||
      (mainBgRemoval.replacementType !== 'image' &&
        mainBgRemoval.replacementType !== 'video')
    ) {
      return;
    }

    if (mainBgRemoval.replacementType === 'image') {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => setRenderTick((t) => t + 1);
      img.src = mainBgRemoval.replacementAssetUrl;
      bgReplacementElRef.current = img;
    } else {
      const vid = document.createElement('video');
      vid.crossOrigin = 'anonymous';
      vid.playsInline = true;
      vid.loop = true;
      vid.muted = true;
      vid.onloadeddata = () => setRenderTick((t) => t + 1);
      vid.onerror = () => {
        if (mainBgRemoval.replacementAssetUrl) {
          vid.src = mainBgRemoval.replacementAssetUrl;
          vid.load();
        }
      };
      vid.src = mainBgRemoval.replacementAssetUrl;
      bgReplacementElRef.current = vid;
    }
  }, [
    mainBgRemoval.mode,
    mainBgRemoval.replacementType,
    mainBgRemoval.replacementAssetUrl,
  ]);

  const ensureAudioGraph = useCallback(() => {
    if (!audioGraphRef.current) {
      const ctx = new AudioContext();
      audioGraphRef.current = new AudioEffectsGraph(ctx, ctx.destination);
    }
    const graph = audioGraphRef.current;
    if (graph.ctx.state === 'suspended') {
      void graph.ctx.resume().catch(() => {});
    }

    const videoA = videoRefA.current;
    if (videoA && !videoAudioConnectedRef.current) {
      try {
        const src = graph.ctx.createMediaElementSource(videoA);
        src.connect(graph.videoInputGain);
        videoAudioConnectedRef.current = true;
        videoA.muted = false;
        videoA.volume = 1;
      } catch {
        // already connected or unavailable
      }
    }

    audioPoolRef.current.forEach((entry) => {
      if (!entry.connected) {
        try {
          const src = graph.ctx.createMediaElementSource(entry.el);
          const gainNode = graph.ctx.createGain();
          gainNode.gain.value = entry.clipVolume;
          src.connect(gainNode);
          gainNode.connect(
            entry.isVoiceover ? graph.voiceoverInputGain : graph.musicInputGain
          );
          entry.connected = true;
          entry.gainNode = gainNode;
          entry.el.muted = false;
          entry.el.volume = 1;
        } catch {
          // ignore
        }
      }
    });

    graph.updateVolumes({
      videoVolume: audioSettings.videoVolume,
      videoMuted: audioSettings.videoMuted,
      musicVolume: audioSettings.musicVolume,
      musicMuted: audioSettings.musicMuted,
      voiceoverVolume: audioSettings.voiceoverVolume,
      voiceoverMuted: audioSettings.voiceoverMuted,
    });
    graph.updateEffects(audioSettings.effects);
    return graph;
  }, [
    audioSettings.videoVolume,
    audioSettings.videoMuted,
    audioSettings.musicVolume,
    audioSettings.musicMuted,
    audioSettings.voiceoverVolume,
    audioSettings.voiceoverMuted,
    audioSettings.effects,
  ]);

  useEffect(() => {
    if (ensureAudioReadyRef) {
      ensureAudioReadyRef.current = () => {
        ensureAudioGraph();
      };
    }
    return () => {
      if (ensureAudioReadyRef) {
        ensureAudioReadyRef.current = null;
      }
    };
  }, [ensureAudioGraph, ensureAudioReadyRef]);

  // Manage audio element pool for simultaneous Music + SFX clips
  useEffect(() => {
    const pool = audioPoolRef.current;
    const activeIds = new Set(audioClips.map((c) => c.id));

    for (const [id, entry] of pool.entries()) {
      if (!activeIds.has(id)) {
        entry.el.pause();
        entry.el.removeAttribute('src');
        entry.el.load();
        pool.delete(id);
      }
    }

    for (const clip of audioClips) {
      const clipVol = Math.max(0, Math.min(1.5, clip.volume ?? 1));
      const isVo = Boolean(clip.isVoiceover);
      const existing = pool.get(clip.id);
      if (!existing) {
        const el = document.createElement('audio');
        el.crossOrigin = 'anonymous';
        el.preload = 'auto';
        el.src = clip.url;
        pool.set(clip.id, {
          el,
          url: clip.url,
          connected: false,
          gainNode: null,
          clipVolume: clipVol,
          isVoiceover: isVo,
        });
      } else {
        existing.clipVolume = clipVol;
        existing.isVoiceover = isVo;
        if (existing.url !== clip.url) {
          existing.url = clip.url;
          existing.el.src = clip.url;
        }
      }
    }

    if (audioGraphRef.current) {
      ensureAudioGraph();
    }

    for (const clip of audioClips) {
      const entry = pool.get(clip.id);
      if (!entry) continue;
      const clipVol = entry.clipVolume;
      if (entry.gainNode && audioGraphRef.current) {
        entry.gainNode.gain.setTargetAtTime(
          clipVol,
          audioGraphRef.current.ctx.currentTime,
          0.015
        );
      } else if (entry.isVoiceover) {
        entry.el.muted = audioSettings.voiceoverMuted;
        entry.el.volume = audioSettings.voiceoverMuted
          ? 0
          : Math.min(1, audioSettings.voiceoverVolume * clipVol);
      } else {
        entry.el.muted = audioSettings.musicMuted;
        entry.el.volume = audioSettings.musicMuted
          ? 0
          : Math.min(1, audioSettings.musicVolume * clipVol);
      }
    }
  }, [
    audioClips,
    audioSettings.musicMuted,
    audioSettings.musicVolume,
    audioSettings.voiceoverMuted,
    audioSettings.voiceoverVolume,
    ensureAudioGraph,
  ]);

  // Cleanup AudioContext, cached fallback canvases, recovery timers & audio pool on unmount
  useEffect(() => {
    const pool = audioPoolRef.current;
    const recMap = recoveryStateRef.current;
    return () => {
      for (const entry of recMap.values()) {
        if (entry.timer !== null) {
          window.clearTimeout(entry.timer);
        }
      }
      recMap.clear();
      if (lastValidPrimaryCanvasRef.current) {
        lastValidPrimaryCanvasRef.current.width = 0;
        lastValidPrimaryCanvasRef.current.height = 0;
        lastValidPrimaryCanvasRef.current = null;
      }
      if (lastValidOutgoingCanvasRef.current) {
        lastValidOutgoingCanvasRef.current.width = 0;
        lastValidOutgoingCanvasRef.current.height = 0;
        lastValidOutgoingCanvasRef.current = null;
      }
      if (frameProbeCanvasRef.current) {
        frameProbeCanvasRef.current.width = 0;
        frameProbeCanvasRef.current.height = 0;
        frameProbeCanvasRef.current = null;
      }
      lastPrimaryFrameRef.current = null;
      lastOutgoingFrameRef.current = null;
      pool.forEach((entry) => {
        entry.el.pause();
        entry.el.removeAttribute('src');
        entry.el.load();
      });
      pool.clear();
      if (audioGraphRef.current) {
        void audioGraphRef.current.ctx.close().catch(() => {});
        audioGraphRef.current = null;
      }
    };
  }, []);

  // Listen for WebGL and Canvas 2D context loss/restoration to auto-recover without black screens
  useEffect(() => {
    const canvas = canvasRef.current;
    const onWebglLost = (e: Event) => {
      e.preventDefault();
    };
    const onWebglRestored = () => {
      setRenderTick((t) => t + 1);
    };
    const onCanvasLost = (e: Event) => {
      e.preventDefault();
    };
    const onCanvasRestored = () => {
      if (canvas) {
        canvas.width = Math.max(2, Math.round(stageSize.width * dpr));
        canvas.height = Math.max(2, Math.round(stageSize.height * dpr));
      }
      setRenderTick((t) => t + 1);
    };
    window.addEventListener('webglcontextlost', onWebglLost);
    window.addEventListener('webglcontextrestored', onWebglRestored);
    canvas?.addEventListener('contextlost', onCanvasLost);
    canvas?.addEventListener('contextrestored', onCanvasRestored);
    return () => {
      window.removeEventListener('webglcontextlost', onWebglLost);
      window.removeEventListener('webglcontextrestored', onWebglRestored);
      canvas?.removeEventListener('contextlost', onCanvasLost);
      canvas?.removeEventListener('contextrestored', onCanvasRestored);
    };
  }, [stageSize.width, stageSize.height, dpr]);

  const playTimeRef = useRef(currentTime);
  playTimeRef.current = currentTime;

  // Volume, Audio Effects (Echo / Reverb) & playback rate (0.25x..4x)
  useEffect(() => {
    const videoA = videoRefA.current;
    const videoB = videoRefB.current;
    const rampMult = getSpeedRampMultiplierAtTime(
      effectItems,
      playTimeRef.current
    );
    const effectiveRate = Math.max(
      0.25,
      Math.min(4, audioSettings.playbackSpeed * rampMult)
    );
    const activeReversed = Boolean(activeState.primary?.clip.reversed);

    const tNow = playTimeRef.current;
    const isVoiceoverActiveNow =
      !audioSettings.voiceoverMuted &&
      audioClips.some(
        (c) =>
          c.isVoiceover &&
          tNow >= c.startTime &&
          tNow < c.startTime + getAudioClipDuration(c)
      );
    const duckMusic =
      audioSettings.autoDuckingEnabled && isVoiceoverActiveNow ? 0.25 : 1;
    const duckVideo =
      audioSettings.autoDuckingEnabled && isVoiceoverActiveNow ? 0.45 : 1;

    if (videoA) {
      if (Math.abs(videoA.playbackRate - effectiveRate) > 0.02) {
        videoA.playbackRate = effectiveRate;
      }
      if (!videoAudioConnectedRef.current) {
        videoA.muted = audioSettings.videoMuted || activeReversed;
        videoA.volume =
          audioSettings.videoMuted || activeReversed
            ? 0
            : audioSettings.videoVolume * duckVideo;
      }
    }
    if (videoB) {
      videoB.muted = true;
      if (Math.abs(videoB.playbackRate - effectiveRate) > 0.02) {
        videoB.playbackRate = effectiveRate;
      }
    }
    if (audioGraphRef.current) {
      audioGraphRef.current.updateVolumes({
        videoVolume: activeReversed ? 0 : audioSettings.videoVolume * duckVideo,
        videoMuted: audioSettings.videoMuted || activeReversed,
        musicVolume: audioSettings.musicVolume * duckMusic,
        musicMuted: audioSettings.musicMuted,
        voiceoverVolume: audioSettings.voiceoverVolume,
        voiceoverMuted: audioSettings.voiceoverMuted,
      });
      audioGraphRef.current.updateEffects(audioSettings.effects);
    }
  }, [
    audioSettings.videoMuted,
    audioSettings.videoVolume,
    audioSettings.musicMuted,
    audioSettings.musicVolume,
    audioSettings.voiceoverMuted,
    audioSettings.voiceoverVolume,
    audioSettings.autoDuckingEnabled,
    audioSettings.playbackSpeed,
    audioSettings.effects,
    audioClips,
    effectItems,
    activeState.primary?.clip.reversed,
  ]);

  const probeVideoFramePixels = useCallback(
    (videoEl: HTMLVideoElement): {hasOpaque: boolean; hasLuma: boolean} => {
      let probe = frameProbeCanvasRef.current;
      if (!probe) {
        probe = document.createElement('canvas');
        probe.width = 16;
        probe.height = 16;
        frameProbeCanvasRef.current = probe;
      }
      const pctx = probe.getContext('2d', {willReadFrequently: true});
      if (!pctx) return {hasOpaque: true, hasLuma: true};
      pctx.clearRect(0, 0, 16, 16);
      try {
        pctx.drawImage(videoEl, 0, 0, 16, 16);
        const data = pctx.getImageData(0, 0, 16, 16).data;
        let hasOpaque = false;
        let hasLuma = false;
        for (let i = 0; i < data.length; i += 4) {
          if (data[i + 3] > 8) {
            hasOpaque = true;
            if (data[i] > 5 || data[i + 1] > 5 || data[i + 2] > 5) {
              hasLuma = true;
              break;
            }
          }
        }
        return {hasOpaque, hasLuma};
      } catch {
        // Fallback safely if canvas readback is restricted
        return {hasOpaque: true, hasLuma: true};
      }
    },
    []
  );

  const captureValidVideoFrame = useCallback(
    (
      videoEl: HTMLVideoElement | null,
      cacheRef: React.MutableRefObject<{
        url: string;
        canvas: HTMLCanvasElement;
        stamp: number;
        capturedTime: number;
        hadLuma: boolean;
        darkStreak: number;
      } | null>,
      offscreenCanvasRef: React.MutableRefObject<HTMLCanvasElement | null>,
      clipUrl: string,
      force = false
    ): HTMLCanvasElement | null => {
      const cached = cacheRef.current?.canvas;
      const validCached =
        cached && cached.width > 0 && cached.height > 0 ? cached : null;

      if (
        !videoEl ||
        videoEl.error ||
        videoEl.networkState === HTMLMediaElement.NETWORK_NO_SOURCE ||
        videoEl.readyState < 2 ||
        videoEl.videoWidth <= 0 ||
        videoEl.videoHeight <= 0 ||
        videoEl.seeking
      ) {
        return validCached;
      }

      const now = performance.now();
      const vidTime = Number.isFinite(videoEl.currentTime)
        ? videoEl.currentTime
        : 0;
      let entry = cacheRef.current;

      // Fast path when video is paused at exact same timestamp with an existing valid frame
      if (
        !force &&
        entry &&
        entry.url === clipUrl &&
        entry.canvas.width > 0 &&
        entry.canvas.height > 0 &&
        Math.abs(entry.capturedTime - vidTime) < 0.002 &&
        now - entry.stamp < 1200
      ) {
        return entry.canvas;
      }

      // Probe decoded pixels to prevent empty GPU textures or stale black drops from overwriting lastValidFrameCanvas
      const {hasOpaque, hasLuma} = probeVideoFramePixels(videoEl);
      if (!hasOpaque) {
        return validCached;
      }
      if (
        !hasLuma &&
        entry &&
        entry.url === clipUrl &&
        entry.hadLuma &&
        entry.canvas.width > 0 &&
        entry.canvas.height > 0
      ) {
        if (Math.abs(entry.capturedTime - vidTime) < 0.05 || entry.darkStreak < 2) {
          entry.darkStreak += 1;
          return entry.canvas;
        }
      }

      if (!offscreenCanvasRef.current) {
        offscreenCanvasRef.current = document.createElement('canvas');
      }
      const offscreenCanvas = offscreenCanvasRef.current;

      if (!entry) {
        entry = {
          url: clipUrl,
          canvas: offscreenCanvas,
          stamp: now,
          capturedTime: vidTime,
          hadLuma: hasLuma,
          darkStreak: hasLuma ? 0 : 1,
        };
        cacheRef.current = entry;
      }

      const maxDim = 1920;
      const scale = Math.min(
        1,
        maxDim / Math.max(videoEl.videoWidth, videoEl.videoHeight)
      );
      const targetW = Math.max(2, Math.round(videoEl.videoWidth * scale));
      const targetH = Math.max(2, Math.round(videoEl.videoHeight * scale));
      if (offscreenCanvas.width !== targetW || offscreenCanvas.height !== targetH) {
        offscreenCanvas.width = targetW;
        offscreenCanvas.height = targetH;
      }
      const cctx = offscreenCanvas.getContext('2d');
      if (cctx) {
        try {
          cctx.save();
          cctx.globalAlpha = 1;
          cctx.globalCompositeOperation = 'source-over';
          cctx.filter = 'none';
          cctx.drawImage(videoEl, 0, 0, targetW, targetH);
          cctx.restore();
          entry.url = clipUrl;
          entry.canvas = offscreenCanvas;
          entry.stamp = now;
          entry.capturedTime = vidTime;
          entry.hadLuma = hasLuma;
          entry.darkStreak = hasLuma ? 0 : entry.darkStreak + 1;
        } catch {
          return validCached;
        }
      }
      return entry.canvas.width > 0 && entry.canvas.height > 0
        ? entry.canvas
        : validCached;
    },
    [probeVideoFramePixels]
  );

  const playVideoSafely = useCallback(
    (videoEl: HTMLVideoElement | null, isReversedClip: boolean) => {
      if (!videoEl || isReversedClip) return;
      videoEl.muted = audioSettings.videoMuted || isReversedClip;
      void videoEl.play().catch(() => {
        // Autoplay policy fallback if unmuted play is blocked prior to user gesture
        if (!videoEl.muted) {
          videoEl.muted = true;
          void videoEl.play().catch(() => {});
        }
      });
    },
    [audioSettings.videoMuted]
  );

  const recoverVideoElement = useCallback(
    (
      slotKey: 'A' | 'B',
      videoEl: HTMLVideoElement | null,
      clipUrl: string,
      targetSourceTime: number,
      shouldPlay: boolean
    ) => {
      if (!videoEl || !clipUrl) return;
      const now = performance.now();
      const key = `${slotKey}:${clipUrl}`;
      const prev = recoveryStateRef.current.get(key) ?? {
        count: 0,
        windowStart: now,
        timer: null,
      };
      if (now - prev.windowStart > 3000) {
        prev.count = 0;
        prev.windowStart = now;
      }
      if (prev.count >= 4 || prev.timer !== null) {
        return;
      }
      prev.count += 1;
      const wSlot = slotWatchdogRef.current[slotKey];
      wSlot.stallSince = null;
      wSlot.attachedAt = now;
      prev.timer = window.setTimeout(() => {
        prev.timer = null;
        if (!videoEl) return;
        const currentSeg =
          slotKey === 'A'
            ? resolveVideoStateAtTime(videoSegments, playTimeRef.current).primary
            : resolveVideoStateAtTime(videoSegments, playTimeRef.current).outgoing;
        const activeUrl = currentSeg?.clip.url ?? clipUrl;
        if (!activeUrl) return;
        wSlot.clipUrl = activeUrl;
        wSlot.attachedAt = performance.now();
        wSlot.lastProgressAt = performance.now();
        wSlot.stallSince = null;
        videoEl.setAttribute('data-clip-url', activeUrl);
        videoEl.src = activeUrl;
        videoEl.load();
        const safeT = Number.isFinite(targetSourceTime)
          ? Math.max(0, targetSourceTime)
          : 0;
        const onMeta = () => {
          wSlot.lastRequestedSeekTime = safeT;
          try {
            videoEl.currentTime = safeT;
          } catch {
            // ignore
          }
          if (shouldPlay) {
            playVideoSafely(videoEl, Boolean(currentSeg?.clip.reversed));
          }
          setRenderTick((t) => t + 1);
        };
        videoEl.addEventListener('loadedmetadata', onMeta, {once: true});
      }, 45);
      recoveryStateRef.current.set(key, prev);
    },
    [playVideoSafely, videoSegments]
  );

  // Expose raw active video/freeze frame capture for Freeze Frame button
  useEffect(() => {
    captureRawFrameRef.current = () => {
      const seg = activeState.primary;
      if (!seg) return null;
      let src: MediaSourceElement | null =
        seg.clip.kind === 'freeze' || seg.clip.kind === 'image'
          ? freezeImagesRef.current.get(seg.clip.id) ?? null
          : captureValidVideoFrame(
              videoRefA.current,
              lastPrimaryFrameRef,
              lastValidPrimaryCanvasRef,
              seg.clip.url,
              true
            );
      if (!src || !isMediaReady(src)) return null;

      const w =
        src instanceof HTMLVideoElement
          ? src.videoWidth
          : src instanceof HTMLCanvasElement
            ? src.width
            : src.naturalWidth;
      const h =
        src instanceof HTMLVideoElement
          ? src.videoHeight
          : src instanceof HTMLCanvasElement
            ? src.height
            : src.naturalHeight;
      if (w <= 0 || h <= 0) return null;

      const maxDim = 1920;
      const scale = Math.min(1, maxDim / Math.max(w, h));
      const outW = Math.max(2, Math.round(w * scale));
      const outH = Math.max(2, Math.round(h * scale));
      const off = document.createElement('canvas');
      off.width = outW;
      off.height = outH;
      const octx = off.getContext('2d');
      if (!octx) return null;
      octx.drawImage(src, 0, 0, outW, outH);
      return off.toDataURL('image/jpeg', 0.92);
    };
    return () => {
      captureRawFrameRef.current = null;
    };
  }, [activeState.primary, captureRawFrameRef, captureValidVideoFrame]);

  const resolveSegmentSource = useCallback(
    (
      seg: ComputedVideoSegment | null,
      videoEl: HTMLVideoElement | null,
      cacheRef: React.MutableRefObject<{
        url: string;
        canvas: HTMLCanvasElement;
        stamp: number;
        capturedTime: number;
        hadLuma: boolean;
        darkStreak: number;
      } | null>,
      offscreenCanvasRef: React.MutableRefObject<HTMLCanvasElement | null>
    ): MediaSourceElement | null => {
      if (!seg) {
        return null;
      }
      if (seg.clip.kind === 'freeze' || seg.clip.kind === 'image') {
        return freezeImagesRef.current.get(seg.clip.id) ?? null;
      }
      // Always capture validated non-empty pixels into lastValidFrameCanvas and render from it
      // so raw unready/seeking/blanked <video> elements NEVER flash black on the main canvas.
      const validCanvas = captureValidVideoFrame(
        videoEl && videoEl.getAttribute('data-clip-url') === seg.clip.url
          ? videoEl
          : null,
        cacheRef,
        offscreenCanvasRef,
        seg.clip.url,
        false
      );
      if (validCanvas && validCanvas.width > 0 && validCanvas.height > 0) {
        return validCanvas;
      }
      return null;
    },
    [captureValidVideoFrame]
  );

  const drawCurrentFrame = useCallback(
    (timeToDraw: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d', {alpha: false});
      if (!ctx) return;

      const expectedW = Math.max(2, Math.round(stageSize.width * dpr));
      const expectedH = Math.max(2, Math.round(stageSize.height * dpr));
      if (canvas.width !== expectedW || canvas.height !== expectedH) {
        canvas.width = expectedW;
        canvas.height = expectedH;
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';

      const state = resolveVideoStateAtTime(videoSegments, timeToDraw);
      const primarySource = resolveSegmentSource(
        state.primary,
        videoRefA.current,
        lastPrimaryFrameRef,
        lastValidPrimaryCanvasRef
      );
      const outgoingSource = resolveSegmentSource(
        state.outgoing,
        videoRefB.current,
        lastOutgoingFrameRef,
        lastValidOutgoingCanvasRef
      );

      const primaryClipProgress =
        state.primary && state.primary.effectiveDuration > 0
          ? (timeToDraw - state.primary.timelineStart) /
            state.primary.effectiveDuration
          : 0;
      const outgoingClipProgress =
        state.outgoing && state.outgoing.effectiveDuration > 0
          ? (timeToDraw - state.outgoing.timelineStart) /
            state.outgoing.effectiveDuration
          : 1;

      const primaryClipFilters = state.primary?.clip.filters ?? filters;
      const outgoingClipFilters = state.outgoing?.clip.filters ?? filters;
      const primaryClipMotion: MotionTransform = state.primary
        ? {
            ...motionTransform,
            rotate: state.primary.clip.rotate ?? motionTransform.rotate,
            flipH: state.primary.clip.flipH ?? motionTransform.flipH,
            flipV: state.primary.clip.flipV ?? motionTransform.flipV,
          }
        : motionTransform;
      const outgoingClipMotion: MotionTransform = state.outgoing
        ? {
            ...motionTransform,
            rotate: state.outgoing.clip.rotate ?? motionTransform.rotate,
            flipH: state.outgoing.clip.flipH ?? motionTransform.flipH,
            flipV: state.outgoing.clip.flipV ?? motionTransform.flipV,
          }
        : motionTransform;

      let result: {
        textBounds: TextOverlayBounds[];
        overlayBounds: OverlayLayerBounds[];
      } = {textBounds: [], overlayBounds: []};
      try {
        result = renderEditorFrame({
          ctx,
          canvasWidth: stageSize.width,
          canvasHeight: stageSize.height,
          primarySource,
          primaryClipProgress,
          outgoingSource,
          outgoingClipProgress,
          transition: state.transition,
          transitionProgress: state.transitionProgress,
          fitMode,
          filters,
          primaryClipFilters,
          outgoingClipFilters,
          motionTransform,
          primaryClipMotion,
          outgoingClipMotion,
          mainBgRemoval,
          mainBgReplacementEl: bgReplacementElRef.current,
          effectItems,
          beatTimes,
          overlayLayers,
          overlayElementsMap: overlayElementsRef.current,
          textOverlays,
          currentTime: timeToDraw,
          selectedOverlayId,
          selectedTextId,
          showSelectionBox: !isPlaying && !isExporting,
          onMaskUpdated: () => setRenderTick((t) => t + 1),
        });
      } catch {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        if (lastPrimaryFrameRef.current?.canvas) {
          try {
            ctx.drawImage(
              lastPrimaryFrameRef.current.canvas,
              0,
              0,
              stageSize.width,
              stageSize.height
            );
          } catch {
            // ignore
          }
        }
      }
      textBoundsRef.current = result.textBounds;
      overlayBoundsRef.current = result.overlayBounds;

      let nextBadge: {
        id: string;
        kind: 'overlay' | 'text';
        x: number;
        y: number;
      } | null = null;
      if (!isPlaying && !isExporting && !isFullPreview) {
        if (selectedOverlayId) {
          const ob = result.overlayBounds.find((b) => b.id === selectedOverlayId);
          if (ob) {
            const rawX = ob.left + ob.width / 2;
            const clampedX = Math.round(
              Math.max(44, Math.min(stageSize.width - 44, rawX))
            );
            const preferTop = ob.top >= 34;
            const clampedY = Math.round(
              preferTop
                ? Math.max(18, ob.top - 16)
                : Math.min(stageSize.height - 18, ob.top + ob.height + 16)
            );
            nextBadge = {
              id: ob.id,
              kind: 'overlay',
              x: clampedX,
              y: clampedY,
            };
          }
        } else if (selectedTextId) {
          const tb = result.textBounds.find((b) => b.id === selectedTextId);
          if (tb) {
            const rawX = tb.left + tb.width / 2;
            const clampedX = Math.round(
              Math.max(44, Math.min(stageSize.width - 44, rawX))
            );
            const preferTop = tb.top >= 34;
            const clampedY = Math.round(
              preferTop
                ? Math.max(18, tb.top - 16)
                : Math.min(stageSize.height - 18, tb.top + tb.height + 16)
            );
            nextBadge = {
              id: tb.id,
              kind: 'text',
              x: clampedX,
              y: clampedY,
            };
          }
        }
      }

      const prevBadge = lastFloatingBadgeRef.current;
      const changed =
        prevBadge?.id !== nextBadge?.id ||
        prevBadge?.kind !== nextBadge?.kind ||
        prevBadge?.x !== nextBadge?.x ||
        prevBadge?.y !== nextBadge?.y;
      if (changed) {
        lastFloatingBadgeRef.current = nextBadge;
        setFloatingDeleteBadge(nextBadge);
      }
    },
    [
      canvasRef,
      stageSize.width,
      stageSize.height,
      dpr,
      videoSegments,
      resolveSegmentSource,
      fitMode,
      filters,
      motionTransform,
      mainBgRemoval,
      effectItems,
      beatTimes,
      overlayLayers,
      textOverlays,
      selectedOverlayId,
      selectedTextId,
      isPlaying,
      isExporting,
      isFullPreview,
    ]
  );

  const syncOverlayVideos = useCallback(
    (timelineTime: number, playing: boolean) => {
      for (const layer of overlayLayers) {
        if (layer.kind !== 'video') continue;
        const vid = overlayElementsRef.current.get(layer.id);
        if (!(vid instanceof HTMLVideoElement)) continue;

        const active =
          timelineTime >= layer.startTime && timelineTime <= layer.endTime;
        if (!active) {
          if (!vid.paused) vid.pause();
          continue;
        }

        const targetOffset =
          layer.sourceTrimStart + (timelineTime - layer.startTime);
        const safeTime =
          layer.sourceDuration > 0
            ? targetOffset % layer.sourceDuration
            : targetOffset;

        if (!playing) {
          if (!vid.paused) vid.pause();
          if (Math.abs(vid.currentTime - safeTime) > 0.08) {
            try {
              vid.currentTime = safeTime;
            } catch {
              // ignore
            }
          }
        } else {
          if (Math.abs(vid.currentTime - safeTime) > 0.25) {
            try {
              vid.currentTime = safeTime;
            } catch {
              // ignore
            }
          }
          if (vid.paused) {
            void vid.play().catch(() => {});
          }
        }
      }

      const bgEl = bgReplacementElRef.current;
      if (bgEl instanceof HTMLVideoElement) {
        if (playing && bgEl.paused) {
          void bgEl.play().catch(() => {});
        } else if (!playing && !bgEl.paused) {
          bgEl.pause();
        }
      }
    },
    [overlayLayers]
  );

  const syncVideoElementToSegment = useCallback(
    (
      videoEl: HTMLVideoElement | null,
      seg: ComputedVideoSegment | null,
      timelineTime: number,
      playing: boolean,
      cacheRef: React.MutableRefObject<{
        url: string;
        canvas: HTMLCanvasElement;
        stamp: number;
        capturedTime: number;
        hadLuma: boolean;
        darkStreak: number;
      } | null>,
      offscreenCanvasRef: React.MutableRefObject<HTMLCanvasElement | null>,
      slotKey: 'A' | 'B' = 'A'
    ) => {
      if (!videoEl) return;
      const wSlot = slotWatchdogRef.current[slotKey];
      const hasAnyVideoClip = videoClips.some((c) => c.kind === 'video');

      if (!seg || seg.clip.kind === 'freeze' || seg.clip.kind === 'image') {
        if (!videoEl.paused) videoEl.pause();
        wSlot.stallSince = null;
        // Never wipe videoRefA src or lastValidFrameCanvas while video clips still exist on the timeline
        if (!hasAnyVideoClip) {
          cacheRef.current = null;
          if (videoEl.getAttribute('src')) {
            videoEl.removeAttribute('src');
            videoEl.removeAttribute('data-clip-url');
            videoEl.load();
          }
          wSlot.clipUrl = '';
        }
        return;
      }

      const isReversed = Boolean(seg.clip.reversed);
      const expectedSourceTime = resolveSegmentSourceTime(
        seg,
        timelineTime,
        audioSettings.playbackSpeed,
        effectItems
      );
      const effectiveRate = Math.max(
        0.25,
        Math.min(
          4,
          audioSettings.playbackSpeed *
            getSpeedRampMultiplierAtTime(effectItems, timelineTime)
        )
      );
      const currentSrcAttr = videoEl.getAttribute('data-clip-url');

      if (
        currentSrcAttr === seg.clip.url &&
        (videoEl.error !== null ||
          videoEl.networkState === HTMLMediaElement.NETWORK_NO_SOURCE)
      ) {
        recoverVideoElement(
          slotKey,
          videoEl,
          seg.clip.url,
          expectedSourceTime,
          playing && !isReversed
        );
        return;
      }

      if (currentSrcAttr !== seg.clip.url) {
        const now = performance.now();
        wSlot.clipUrl = seg.clip.url;
        wSlot.attachedAt = now;
        wSlot.lastProgressAt = now;
        wSlot.stallSince = null;
        wSlot.lastRequestedSeekTime = null;
        videoEl.setAttribute('data-clip-url', seg.clip.url);
        videoEl.src = seg.clip.url;
        videoEl.playbackRate = effectiveRate;
        const initialTarget = Math.min(
          seg.clip.trimEnd,
          Math.max(
            seg.clip.trimStart,
            expectedSourceTime > 0.01
              ? expectedSourceTime
              : Math.min(seg.clip.trimEnd, seg.clip.trimStart + 0.05)
          )
        );
        const onReadyMeta = () => {
          wSlot.lastRequestedSeekTime = initialTarget;
          try {
            videoEl.currentTime = initialTarget;
          } catch {
            // ignore
          }
          if (playing && !isReversed) {
            playVideoSafely(videoEl, isReversed);
          }
        };
        const onFrameDecoded = () => {
          wSlot.lastProgressAt = performance.now();
          wSlot.stallSince = null;
          captureValidVideoFrame(
            videoEl,
            cacheRef,
            offscreenCanvasRef,
            seg.clip.url,
            true
          );
          setRenderTick((t) => t + 1);
        };
        videoEl.addEventListener('loadedmetadata', onReadyMeta, {once: true});
        videoEl.addEventListener('loadeddata', onFrameDecoded, {once: true});
        videoEl.addEventListener('canplay', onFrameDecoded, {once: true});
        videoEl.addEventListener('seeked', onFrameDecoded, {once: true});
      } else {
        if (Math.abs(videoEl.playbackRate - effectiveRate) > 0.02) {
          videoEl.playbackRate = effectiveRate;
        }
        const clampedTarget = Math.min(
          seg.clip.trimEnd,
          Math.max(seg.clip.trimStart, expectedSourceTime)
        );

        if (!playing || isReversed) {
          if (!videoEl.paused) videoEl.pause();
          const threshold = isReversed ? 0.02 : 0.05;
          const alreadySeekingNearTarget =
            videoEl.seeking &&
            wSlot.lastRequestedSeekTime !== null &&
            Math.abs(wSlot.lastRequestedSeekTime - clampedTarget) < 0.04;

          if (
            !alreadySeekingNearTarget &&
            Math.abs(videoEl.currentTime - clampedTarget) > threshold
          ) {
            captureValidVideoFrame(
              videoEl,
              cacheRef,
              offscreenCanvasRef,
              seg.clip.url,
              true
            );
            wSlot.lastRequestedSeekTime = clampedTarget;
            try {
              videoEl.currentTime = clampedTarget;
            } catch {
              // ignore
            }
          }
        } else {
          if (
            Math.abs(videoEl.currentTime - clampedTarget) > 0.25 &&
            !videoEl.seeking
          ) {
            captureValidVideoFrame(
              videoEl,
              cacheRef,
              offscreenCanvasRef,
              seg.clip.url,
              true
            );
            wSlot.lastRequestedSeekTime = clampedTarget;
            try {
              videoEl.currentTime = clampedTarget;
            } catch {
              // ignore
            }
          }
          if (videoEl.paused && clampedTarget < seg.clip.trimEnd - 0.05) {
            playVideoSafely(videoEl, isReversed);
          }
        }
      }
    },
    [
      audioSettings.playbackSpeed,
      captureValidVideoFrame,
      effectItems,
      playVideoSafely,
      recoverVideoElement,
      videoClips,
    ]
  );

  // Sync primary and outgoing video elements when paused or seeking
  useEffect(() => {
    syncVideoElementToSegment(
      videoRefA.current,
      activeState.primary,
      currentTime,
      isPlaying,
      lastPrimaryFrameRef,
      lastValidPrimaryCanvasRef,
      'A'
    );
    syncVideoElementToSegment(
      videoRefB.current,
      activeState.outgoing,
      currentTime,
      isPlaying,
      lastOutgoingFrameRef,
      lastValidOutgoingCanvasRef,
      'B'
    );
    if (!isPlaying) {
      syncOverlayVideos(currentTime, false);
      drawCurrentFrame(currentTime);
    }
  }, [
    activeState.primary,
    activeState.outgoing,
    currentTime,
    isPlaying,
    syncVideoElementToSegment,
    syncOverlayVideos,
    drawCurrentFrame,
  ]);

  // 250ms Watchdog Timer: silently reload, re-seek, and resume if playback or seeking stalls
  useEffect(() => {
    const hasVideoClips = videoClips.some((c) => c.kind === 'video');
    if (!hasVideoClips) return;

    const timer = window.setInterval(() => {
      const now = performance.now();
      const stateNow = resolveVideoStateAtTime(
        videoSegments,
        playTimeRef.current
      );

      const inspectSlot = (
        slotKey: 'A' | 'B',
        videoEl: HTMLVideoElement | null,
        seg: ComputedVideoSegment | null,
        shouldPlaySlot: boolean
      ) => {
        const wSlot = slotWatchdogRef.current[slotKey];
        if (!videoEl || !seg || seg.clip.kind !== 'video') {
          wSlot.stallSince = null;
          return;
        }
        if (videoEl.getAttribute('data-clip-url') !== seg.clip.url) {
          return;
        }
        const expectedSrc = resolveSegmentSourceTime(
          seg,
          playTimeRef.current,
          audioSettings.playbackSpeed,
          effectItems
        );
        const isReversed = Boolean(seg.clip.reversed);
        const pastColdLoadGrace = now - wSlot.attachedAt > 450;

        const vidTimeMoved = Math.abs(videoEl.currentTime - wSlot.lastVideoTime) > 0.001;
        if (vidTimeMoved && videoEl.readyState >= 2 && !videoEl.seeking) {
          wSlot.lastVideoTime = videoEl.currentTime;
          wSlot.lastProgressAt = now;
          wSlot.stallSince = null;
          return;
        }

        const playbackStalled =
          shouldPlaySlot &&
          !isReversed &&
          (videoEl.error !== null ||
            videoEl.readyState < 2 ||
            videoEl.seeking ||
            (!videoEl.paused &&
              !videoEl.ended &&
              !vidTimeMoved &&
              expectedSrc < seg.clip.trimEnd - 0.12));

        const seekStalled =
          !shouldPlaySlot &&
          pastColdLoadGrace &&
          (videoEl.error !== null ||
            videoEl.seeking ||
            videoEl.readyState < 2);

        if (playbackStalled || seekStalled) {
          if (wSlot.stallSince === null) {
            wSlot.stallSince = now;
          } else if (now - wSlot.stallSince > 250) {
            recoverVideoElement(
              slotKey,
              videoEl,
              seg.clip.url,
              expectedSrc,
              shouldPlaySlot && !isReversed
            );
          }
        } else {
          wSlot.stallSince = null;
        }
      };

      inspectSlot('A', videoRefA.current, stateNow.primary, isPlaying);
      inspectSlot('B', videoRefB.current, stateNow.outgoing, false);
    }, 100);

    return () => window.clearInterval(timer);
  }, [
    audioSettings.playbackSpeed,
    effectItems,
    isPlaying,
    recoverVideoElement,
    videoClips,
    videoSegments,
  ]);

  useLayoutEffect(() => {
    drawCurrentFrame(isPlaying ? playTimeRef.current : currentTime);
  }, [isPlaying, currentTime, renderTick, drawCurrentFrame]);

  const syncAudioAtTime = useCallback(
    (timelineTime: number, playing: boolean) => {
      const pool = audioPoolRef.current;

      const isVoiceoverActiveNow =
        playing &&
        !audioSettings.voiceoverMuted &&
        audioClips.some(
          (c) =>
            c.isVoiceover &&
            timelineTime >= c.startTime &&
            timelineTime < c.startTime + getAudioClipDuration(c)
        );
      const duckMusic =
        audioSettings.autoDuckingEnabled && isVoiceoverActiveNow ? 0.25 : 1;
      const duckVideo =
        audioSettings.autoDuckingEnabled && isVoiceoverActiveNow ? 0.45 : 1;

      const activeReversed = Boolean(activeState.primary?.clip.reversed);
      if (audioGraphRef.current) {
        audioGraphRef.current.updateVolumes({
          videoVolume: activeReversed
            ? 0
            : audioSettings.videoVolume * duckVideo,
          videoMuted: audioSettings.videoMuted || activeReversed,
          musicVolume: audioSettings.musicVolume * duckMusic,
          musicMuted: audioSettings.musicMuted,
          voiceoverVolume: audioSettings.voiceoverVolume,
          voiceoverMuted: audioSettings.voiceoverMuted,
        });
      } else if (videoRefA.current && !videoAudioConnectedRef.current) {
        videoRefA.current.volume =
          audioSettings.videoMuted || activeReversed
            ? 0
            : audioSettings.videoVolume * duckVideo;
      }

      for (const ac of audioClips) {
        const entry = pool.get(ac.id);
        if (!entry) continue;
        const audio = entry.el;
        const dur = getAudioClipDuration(ac);
        const active =
          playing &&
          timelineTime >= ac.startTime &&
          timelineTime < ac.startTime + dur;

        if (!active) {
          if (!audio.paused) audio.pause();
          continue;
        }

        const elapsed = Math.max(0, timelineTime - ac.startTime);
        const remaining = Math.max(0, dur - elapsed);
        const fadeIn = Math.max(0, Math.min(5, ac.fadeIn ?? 0));
        const fadeOut = Math.max(0, Math.min(5, ac.fadeOut ?? 0));
        let env = 1;
        if (fadeIn > 0 && elapsed < fadeIn) env *= elapsed / fadeIn;
        if (fadeOut > 0 && remaining < fadeOut) env *= remaining / fadeOut;
        const effectiveVol =
          entry.clipVolume * Math.max(0, Math.min(1, env));

        if (entry.gainNode && audioGraphRef.current) {
          entry.gainNode.gain.setTargetAtTime(
            effectiveVol,
            audioGraphRef.current.ctx.currentTime,
            0.015
          );
        } else if (entry.isVoiceover) {
          audio.muted = audioSettings.voiceoverMuted;
          audio.volume = audioSettings.voiceoverMuted
            ? 0
            : Math.min(1, audioSettings.voiceoverVolume * effectiveVol);
        } else {
          audio.muted = audioSettings.musicMuted;
          audio.volume = audioSettings.musicMuted
            ? 0
            : Math.min(1, audioSettings.musicVolume * duckMusic * effectiveVol);
        }

        const targetTime = ac.trimStart + elapsed;
        if (audio.readyState < 1) {
          audio.addEventListener(
            'loadedmetadata',
            () => {
              try {
                audio.currentTime = targetTime;
              } catch {
                // ignore
              }
              void audio.play().catch(() => {});
            },
            {once: true}
          );
        } else {
          if (Math.abs(audio.currentTime - targetTime) > 0.25) {
            try {
              audio.currentTime = targetTime;
            } catch {
              // ignore
            }
          }
          if (audio.paused) {
            void audio.play().catch(() => {});
          }
        }
      }
    },
    [
      audioClips,
      activeState.primary?.clip.reversed,
      audioSettings.autoDuckingEnabled,
      audioSettings.musicMuted,
      audioSettings.musicVolume,
      audioSettings.videoMuted,
      audioSettings.videoVolume,
      audioSettings.voiceoverMuted,
      audioSettings.voiceoverVolume,
    ]
  );

  useEffect(() => {
    if (!isPlaying) {
      if (videoRefA.current && !videoRefA.current.paused) {
        videoRefA.current.pause();
      }
      if (videoRefB.current && !videoRefB.current.paused) {
        videoRefB.current.pause();
      }
      audioPoolRef.current.forEach((entry) => {
        if (!entry.el.paused) entry.el.pause();
      });
      syncOverlayVideos(currentTime, false);
    }
  }, [isPlaying, currentTime, syncOverlayVideos]);

  useEffect(() => {
    if (!isPlaying) return;
    if (totalDuration <= 0) {
      onPlayStateChange(false);
      return;
    }

    let rafId = 0;
    let lastStamp = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.1, Math.max(0, (now - lastStamp) / 1000));
      lastStamp = now;

      const videoA = videoRefA.current;
      const state = resolveVideoStateAtTime(
        videoSegments,
        playTimeRef.current
      );
      const currentSeg = state.primary;
      const isReversed = Boolean(currentSeg?.clip.reversed);

      let nextTime = playTimeRef.current + dt;

      if (
        currentSeg &&
        currentSeg.clip.kind === 'video' &&
        videoA &&
        videoA.getAttribute('data-clip-url') === currentSeg.clip.url &&
        videoA.readyState >= 2
      ) {
        if (isReversed) {
          if (!videoA.paused) videoA.pause();
          const candidateTime = playTimeRef.current + dt;
          if (candidateTime >= currentSeg.timelineEnd - 0.015) {
            nextTime = currentSeg.timelineEnd + 0.005;
          } else {
            nextTime = candidateTime;
            const targetSrc = resolveSegmentSourceTime(
              currentSeg,
              nextTime,
              audioSettings.playbackSpeed,
              effectItems
            );
            if (Math.abs(videoA.currentTime - targetSrc) > 0.02 && !videoA.seeking) {
              try {
                videoA.currentTime = Math.min(
                  currentSeg.clip.trimEnd,
                  Math.max(currentSeg.clip.trimStart, targetSrc)
                );
              } catch {
                // ignore
              }
            }
          }
        } else {
          const effectiveRate = Math.max(
            0.25,
            Math.min(
              4,
              audioSettings.playbackSpeed *
                getSpeedRampMultiplierAtTime(effectItems, playTimeRef.current)
            )
          );
          if (Math.abs(videoA.playbackRate - effectiveRate) > 0.02) {
            videoA.playbackRate = effectiveRate;
          }

          const expectedSource = resolveSegmentSourceTime(
            currentSeg,
            playTimeRef.current,
            audioSettings.playbackSpeed,
            effectItems
          );

          if (videoA.paused) {
            if (Math.abs(videoA.currentTime - expectedSource) > 0.12) {
              try {
                videoA.currentTime = Math.min(
                  currentSeg.clip.trimEnd,
                  Math.max(currentSeg.clip.trimStart, expectedSource)
                );
              } catch {
                // ignore
              }
            }
            if (expectedSource < currentSeg.clip.trimEnd - 0.05) {
              playVideoSafely(videoA, false);
            }
          } else if (
            !videoA.seeking &&
            Math.abs(videoA.currentTime - expectedSource) > 0.28
          ) {
            try {
              videoA.currentTime = Math.min(
                currentSeg.clip.trimEnd,
                Math.max(currentSeg.clip.trimStart, expectedSource)
              );
            } catch {
              // ignore
            }
          }

          if (hasSpeedRamps) {
            const candidateTime = playTimeRef.current + dt;
            const expectedNextSource = resolveSegmentSourceTime(
              currentSeg,
              candidateTime,
              audioSettings.playbackSpeed,
              effectItems
            );
            if (
              candidateTime >= currentSeg.timelineEnd - 0.02 ||
              expectedNextSource >= currentSeg.clip.trimEnd - 0.02 ||
              videoA.ended
            ) {
              nextTime = currentSeg.timelineEnd + 0.005;
            } else {
              nextTime = candidateTime;
              if (Math.abs(videoA.currentTime - expectedNextSource) > 0.18) {
                try {
                  videoA.currentTime = Math.min(
                    currentSeg.clip.trimEnd,
                    Math.max(currentSeg.clip.trimStart, expectedNextSource)
                  );
                } catch {
                  // ignore
                }
              }
            }
          } else {
            const elapsedInClip =
              Math.max(0, videoA.currentTime - currentSeg.clip.trimStart) /
              audioSettings.playbackSpeed;
            const videoDerivedTime = currentSeg.timelineStart + elapsedInClip;

            if (
              videoA.currentTime >= currentSeg.clip.trimEnd - 0.03 ||
              videoA.ended
            ) {
              nextTime = currentSeg.timelineEnd + 0.005;
            } else {
              nextTime = Math.max(playTimeRef.current, videoDerivedTime);
            }
          }
        }
      } else if (
        currentSeg &&
        currentSeg.clip.kind === 'video' &&
        videoA &&
        (videoA.error !== null ||
          videoA.networkState === HTMLMediaElement.NETWORK_NO_SOURCE)
      ) {
        const expectedSrc = resolveSegmentSourceTime(
          currentSeg,
          playTimeRef.current,
          audioSettings.playbackSpeed,
          effectItems
        );
        recoverVideoElement(
          'A',
          videoA,
          currentSeg.clip.url,
          expectedSrc,
          !isReversed
        );
      } else if (
        videoA &&
        !videoA.paused &&
        (!currentSeg || currentSeg.clip.kind !== 'video')
      ) {
        videoA.pause();
      }

      if (nextTime >= totalDuration) {
        playTimeRef.current = totalDuration;
        onTimeChange(totalDuration);
        syncOverlayVideos(totalDuration, false);
        drawCurrentFrame(totalDuration);
        syncAudioAtTime(totalDuration, false);
        if (videoA && !videoA.paused) videoA.pause();
        if (videoRefB.current && !videoRefB.current.paused) {
          videoRefB.current.pause();
        }
        onPlayStateChange(false);
        return;
      }

      playTimeRef.current = nextTime;
      onTimeChange(nextTime);
      syncOverlayVideos(nextTime, true);
      drawCurrentFrame(nextTime);
      syncAudioAtTime(nextTime, true);

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [
    isPlaying,
    totalDuration,
    videoSegments,
    effectItems,
    hasSpeedRamps,
    audioSettings.playbackSpeed,
    drawCurrentFrame,
    onTimeChange,
    onPlayStateChange,
    playVideoSafely,
    recoverVideoElement,
    syncAudioAtTime,
    syncOverlayVideos,
  ]);

  const getCanvasPoint = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return {
      x: ((e.clientX - rect.left) / rect.width) * stageSize.width,
      y: ((e.clientY - rect.top) / rect.height) * stageSize.height,
    };
  };

  const handleCanvasPointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const pt = getCanvasPoint(e);
    if (!pt) return;

    activePointersRef.current.set(e.pointerId, pt);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }

    // Two-finger pinch-to-resize & twist-to-rotate
    if (activePointersRef.current.size === 2) {
      dragStateRef.current = null;
      const pts = Array.from(activePointersRef.current.values());
      const [p1, p2] = pts;
      const startDist = Math.max(8, Math.hypot(p2.x - p1.x, p2.y - p1.y));
      const startAngle = (Math.atan2(p2.y - p1.y, p2.x - p1.x) * 180) / Math.PI;
      const midX = (p1.x + p2.x) / 2;
      const midY = (p1.y + p2.y) / 2;

      let targetText = selectedTextId
        ? textOverlays.find((t) => t.id === selectedTextId) ?? null
        : null;
      let targetOverlay = selectedOverlayId
        ? overlayLayers.find((o) => o.id === selectedOverlayId) ?? null
        : null;

      if (!targetText && !targetOverlay) {
        for (let i = textBoundsRef.current.length - 1; i >= 0; i--) {
          const b = textBoundsRef.current[i];
          const txt = textOverlays.find((o) => o.id === b.id);
          if (
            txt &&
            pointInRotatedBox(
              midX,
              midY,
              b.left,
              b.top,
              b.width,
              b.height,
              txt.rotation ?? 0
            )
          ) {
            targetText = txt;
            onSelectTextOverlay(txt.id);
            break;
          }
        }
      }

      if (!targetText && !targetOverlay) {
        for (let i = overlayBoundsRef.current.length - 1; i >= 0; i--) {
          const b = overlayBoundsRef.current[i];
          const ov = overlayLayers.find((o) => o.id === b.id);
          if (
            ov &&
            pointInRotatedBox(
              midX,
              midY,
              b.left,
              b.top,
              b.width,
              b.height,
              ov.rotation ?? 0
            )
          ) {
            targetOverlay = ov;
            onSelectOverlay(ov.id);
            break;
          }
        }
      }

      if (targetText) {
        pinchStateRef.current = {
          kind: 'text',
          id: targetText.id,
          startDist,
          startAngle,
          startFontSize: targetText.fontSize,
          startRotation: targetText.rotation ?? 0,
        };
      } else if (targetOverlay) {
        pinchStateRef.current = {
          kind: 'overlay',
          id: targetOverlay.id,
          startDist,
          startAngle,
          startWidth: targetOverlay.width,
          startRotation: targetOverlay.rotation ?? 0,
        };
      }
      return;
    }

    if (activePointersRef.current.size > 2) return;

    // 1-finger corner resize handle on selected text
    if (selectedTextId) {
      const selTextBounds = textBoundsRef.current.find(
        (b) => b.id === selectedTextId
      );
      if (selTextBounds) {
        const dx = pt.x - selTextBounds.handleX;
        const dy = pt.y - selTextBounds.handleY;
        if (Math.hypot(dx, dy) <= selTextBounds.handleSize) {
          const txt = textOverlays.find((t) => t.id === selectedTextId);
          if (txt) {
            dragStateRef.current = {
              kind: 'text-resize',
              id: txt.id,
              centerX: txt.x * stageSize.width,
              centerY: txt.y * stageSize.height,
              baseHalfDiag: Math.max(
                14,
                Math.hypot(selTextBounds.width / 2 + 4, selTextBounds.height / 2 + 4)
              ),
              startFontSize: txt.fontSize,
              rotationDeg: txt.rotation ?? 0,
            };
            return;
          }
        }
      }
    }

    // 1-finger corner resize handle on selected overlay
    if (selectedOverlayId) {
      const selBounds = overlayBoundsRef.current.find(
        (b) => b.id === selectedOverlayId
      );
      if (selBounds) {
        const dx = pt.x - selBounds.handleX;
        const dy = pt.y - selBounds.handleY;
        if (Math.hypot(dx, dy) <= selBounds.handleSize) {
          const layer = overlayLayers.find((l) => l.id === selectedOverlayId);
          if (layer) {
            dragStateRef.current = {
              kind: 'overlay-resize',
              id: layer.id,
              centerX: layer.x * stageSize.width,
              centerY: layer.y * stageSize.height,
              aspectRatio: layer.aspectRatio > 0 ? layer.aspectRatio : 1,
              rotationDeg: layer.rotation ?? 0,
            };
            return;
          }
        }
      }
    }

    // 1-finger hit test text (rotation-aware)
    for (let i = textBoundsRef.current.length - 1; i >= 0; i--) {
      const b = textBoundsRef.current[i];
      const txt = textOverlays.find((o) => o.id === b.id);
      if (!txt) continue;
      if (
        pointInRotatedBox(
          pt.x,
          pt.y,
          b.left,
          b.top,
          b.width,
          b.height,
          txt.rotation ?? 0
        )
      ) {
        onSelectTextOverlay(txt.id);
        dragStateRef.current = {
          kind: 'text',
          id: txt.id,
          offsetX: pt.x / stageSize.width - txt.x,
          offsetY: pt.y / stageSize.height - txt.y,
        };
        return;
      }
    }

    // 1-finger hit test overlay / sticker / PIP (rotation-aware)
    for (let i = overlayBoundsRef.current.length - 1; i >= 0; i--) {
      const b = overlayBoundsRef.current[i];
      const layer = overlayLayers.find((l) => l.id === b.id);
      if (!layer) continue;
      if (
        pointInRotatedBox(
          pt.x,
          pt.y,
          b.left,
          b.top,
          b.width,
          b.height,
          layer.rotation ?? 0
        )
      ) {
        onSelectOverlay(layer.id);
        dragStateRef.current = {
          kind: 'overlay-move',
          id: layer.id,
          offsetX: pt.x / stageSize.width - layer.x,
          offsetY: pt.y / stageSize.height - layer.y,
        };
        return;
      }
    }

    onClearSelection?.();
  };

  const handleCanvasPointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const pt = getCanvasPoint(e);
    if (!pt) return;

    if (activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.set(e.pointerId, pt);
    }

    // 2-finger pinch + twist rotation
    if (activePointersRef.current.size === 2 && pinchStateRef.current) {
      const pts = Array.from(activePointersRef.current.values());
      const [p1, p2] = pts;
      const dist = Math.max(8, Math.hypot(p2.x - p1.x, p2.y - p1.y));
      const angle = (Math.atan2(p2.y - p1.y, p2.x - p1.x) * 180) / Math.PI;
      const pinch = pinchStateRef.current;
      const scale = dist / pinch.startDist;
      const deltaRot = normalizeAngleDelta(angle - pinch.startAngle);
      const nextRotation = Number((pinch.startRotation + deltaRot).toFixed(1));

      if (pinch.kind === 'overlay') {
        const layer = overlayLayers.find((l) => l.id === pinch.id);
        const isStickerLike =
          layer?.kind === 'sticker' || Boolean(layer?.isCustomSticker);
        const safeAspect =
          layer && layer.aspectRatio > 0 ? layer.aspectRatio : 1;
        const maxWidthByHeight = isStickerLike
          ? 0.92 * safeAspect * (stageSize.height / Math.max(1, stageSize.width))
          : 1;
        const nextWidth = Math.min(
          isStickerLike ? 0.92 : 1,
          maxWidthByHeight,
          Math.max(0.06, pinch.startWidth * scale)
        );
        const posPatch =
          layer && isStickerLike
            ? clampOverlayToStage(
                layer.x,
                layer.y,
                nextWidth,
                safeAspect,
                stageSize.width,
                stageSize.height
              )
            : {};
        const scalePatch =
          layer?.baseWidth && layer.baseWidth > 0
            ? {scale: Number((nextWidth / layer.baseWidth).toFixed(2))}
            : {};
        onUpdateOverlay(pinch.id, {
          width: nextWidth,
          rotation: nextRotation,
          ...posPatch,
          ...scalePatch,
        });
      } else {
        const nextFontSize = Math.round(
          Math.min(140, Math.max(14, pinch.startFontSize * scale))
        );
        onUpdateTextOverlay(pinch.id, {
          fontSize: nextFontSize,
          rotation: nextRotation,
        });
      }
      return;
    }

    const drag = dragStateRef.current;
    if (!drag) return;

    if (drag.kind === 'text') {
      const nextX = Math.min(
        0.96,
        Math.max(0.04, pt.x / stageSize.width - drag.offsetX)
      );
      const nextY = Math.min(
        0.96,
        Math.max(0.04, pt.y / stageSize.height - drag.offsetY)
      );
      onUpdateTextOverlay(drag.id, {x: nextX, y: nextY});
    } else if (drag.kind === 'text-resize') {
      const dist = Math.max(12, Math.hypot(pt.x - drag.centerX, pt.y - drag.centerY));
      const scale = dist / drag.baseHalfDiag;
      const nextFontSize = Math.round(
        Math.min(140, Math.max(14, drag.startFontSize * scale))
      );
      onUpdateTextOverlay(drag.id, {fontSize: nextFontSize});
    } else if (drag.kind === 'overlay-move') {
      const rawX = pt.x / stageSize.width - drag.offsetX;
      const rawY = pt.y / stageSize.height - drag.offsetY;
      const layer = overlayLayers.find((l) => l.id === drag.id);
      if (layer && (layer.kind === 'sticker' || layer.isCustomSticker)) {
        const clamped = clampOverlayToStage(
          rawX,
          rawY,
          layer.width,
          layer.aspectRatio,
          stageSize.width,
          stageSize.height
        );
        onUpdateOverlay(drag.id, clamped);
      } else {
        const nextX = Math.min(0.96, Math.max(0.04, rawX));
        const nextY = Math.min(0.96, Math.max(0.04, rawY));
        onUpdateOverlay(drag.id, {x: nextX, y: nextY});
      }
    } else if (drag.kind === 'overlay-resize') {
      const rad = (-drag.rotationDeg * Math.PI) / 180;
      const dx = pt.x - drag.centerX;
      const dy = pt.y - drag.centerY;
      const lx = dx * Math.cos(rad) - dy * Math.sin(rad);
      const ly = dx * Math.sin(rad) + dy * Math.cos(rad);
      const halfWFromX = Math.abs(lx);
      const halfWFromY = Math.abs(ly) * drag.aspectRatio;
      const halfW = Math.max(24, halfWFromX, halfWFromY);
      const layer = overlayLayers.find((l) => l.id === drag.id);
      const isStickerLike =
        layer?.kind === 'sticker' || Boolean(layer?.isCustomSticker);
      const safeAspect = drag.aspectRatio > 0 ? drag.aspectRatio : 1;
      const maxWidthByHeight = isStickerLike
        ? 0.92 * safeAspect * (stageSize.height / Math.max(1, stageSize.width))
        : 1;
      const nextWidthNorm = Math.min(
        isStickerLike ? 0.92 : 1,
        maxWidthByHeight,
        Math.max(0.06, (halfW * 2) / stageSize.width)
      );
      const posPatch =
        layer && isStickerLike
          ? clampOverlayToStage(
              layer.x,
              layer.y,
              nextWidthNorm,
              safeAspect,
              stageSize.width,
              stageSize.height
            )
          : {};
      const scalePatch =
        layer?.baseWidth && layer.baseWidth > 0
          ? {scale: Number((nextWidthNorm / layer.baseWidth).toFixed(2))}
          : {};
      onUpdateOverlay(drag.id, {
        width: nextWidthNorm,
        ...posPatch,
        ...scalePatch,
      });
    }
  };

  const handleCanvasPointerUp = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    activePointersRef.current.delete(e.pointerId);
    if (activePointersRef.current.size < 2) {
      pinchStateRef.current = null;
    }
    if (dragStateRef.current) {
      dragStateRef.current = null;
    }
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const isEmpty =
    videoClips.length === 0 &&
    overlayLayers.length === 0 &&
    textOverlays.length === 0 &&
    effectItems.length === 0;

  return (
    <section
      aria-label="Video Preview Canvas"
      className="flex-1 min-w-0 min-h-0 flex flex-col bg-[#090B0E]"
    >
      {/* Persistent mounted video decoder pool (never off-viewport or opacity-0 so hardware decoders stay active) */}
      <video
        ref={videoRefA}
        crossOrigin="anonymous"
        playsInline
        preload="auto"
        onLoadedData={() => {
          slotWatchdogRef.current.A.lastProgressAt = performance.now();
          slotWatchdogRef.current.A.stallSince = null;
          const url = videoRefA.current?.getAttribute('data-clip-url') ?? '';
          if (url) {
            captureValidVideoFrame(
              videoRefA.current,
              lastPrimaryFrameRef,
              lastValidPrimaryCanvasRef,
              url,
              true
            );
          }
          setRenderTick((t) => t + 1);
        }}
        onCanPlay={() => {
          slotWatchdogRef.current.A.lastProgressAt = performance.now();
          slotWatchdogRef.current.A.stallSince = null;
          const url = videoRefA.current?.getAttribute('data-clip-url') ?? '';
          if (url) {
            captureValidVideoFrame(
              videoRefA.current,
              lastPrimaryFrameRef,
              lastValidPrimaryCanvasRef,
              url,
              true
            );
          }
          setRenderTick((t) => t + 1);
        }}
        onSeeked={() => {
          slotWatchdogRef.current.A.lastProgressAt = performance.now();
          slotWatchdogRef.current.A.stallSince = null;
          if (videoRefA.current) {
            slotWatchdogRef.current.A.lastVideoTime = videoRefA.current.currentTime;
          }
          const url = videoRefA.current?.getAttribute('data-clip-url') ?? '';
          if (url) {
            captureValidVideoFrame(
              videoRefA.current,
              lastPrimaryFrameRef,
              lastValidPrimaryCanvasRef,
              url,
              true
            );
          }
          setRenderTick((t) => t + 1);
        }}
        onTimeUpdate={() => {
          slotWatchdogRef.current.A.lastProgressAt = performance.now();
          slotWatchdogRef.current.A.stallSince = null;
          if (videoRefA.current) {
            slotWatchdogRef.current.A.lastVideoTime = videoRefA.current.currentTime;
          }
        }}
        onPlaying={() => {
          slotWatchdogRef.current.A.lastProgressAt = performance.now();
          slotWatchdogRef.current.A.stallSince = null;
        }}
        onWaiting={() => {
          if (slotWatchdogRef.current.A.stallSince === null) {
            slotWatchdogRef.current.A.stallSince = performance.now();
          }
        }}
        onError={() => {
          const seg = resolveVideoStateAtTime(
            videoSegments,
            playTimeRef.current
          ).primary;
          const url =
            seg?.clip.url ||
            videoRefA.current?.getAttribute('data-clip-url') ||
            '';
          if (url && seg) {
            const targetT = resolveSegmentSourceTime(
              seg,
              playTimeRef.current,
              audioSettings.playbackSpeed,
              effectItems
            );
            recoverVideoElement(
              'A',
              videoRefA.current,
              url,
              targetT,
              isPlaying && !seg.clip.reversed
            );
          }
        }}
        onStalled={() => {
          if (slotWatchdogRef.current.A.stallSince === null) {
            slotWatchdogRef.current.A.stallSince = performance.now();
          }
          const seg = resolveVideoStateAtTime(
            videoSegments,
            playTimeRef.current
          ).primary;
          const v = videoRefA.current;
          if (
            seg &&
            v &&
            (v.error !== null || v.readyState < 2 || v.seeking) &&
            seg.clip.kind === 'video'
          ) {
            const targetT = resolveSegmentSourceTime(
              seg,
              playTimeRef.current,
              audioSettings.playbackSpeed,
              effectItems
            );
            recoverVideoElement(
              'A',
              v,
              seg.clip.url,
              targetT,
              isPlaying && !seg.clip.reversed
            );
          }
        }}
        onEmptied={() => {
          const seg = resolveVideoStateAtTime(
            videoSegments,
            playTimeRef.current
          ).primary;
          if (
            seg &&
            seg.clip.kind === 'video' &&
            videoRefA.current?.getAttribute('data-clip-url')
          ) {
            const targetT = resolveSegmentSourceTime(
              seg,
              playTimeRef.current,
              audioSettings.playbackSpeed,
              effectItems
            );
            recoverVideoElement(
              'A',
              videoRefA.current,
              seg.clip.url,
              targetT,
              isPlaying && !seg.clip.reversed
            );
          }
        }}
        className="fixed left-0 top-0 w-8 h-8 opacity-[0.001] pointer-events-none -z-50"
        aria-hidden="true"
      />
      <video
        ref={videoRefB}
        crossOrigin="anonymous"
        playsInline
        muted
        preload="auto"
        onLoadedData={() => {
          slotWatchdogRef.current.B.lastProgressAt = performance.now();
          slotWatchdogRef.current.B.stallSince = null;
          const url = videoRefB.current?.getAttribute('data-clip-url') ?? '';
          if (url) {
            captureValidVideoFrame(
              videoRefB.current,
              lastOutgoingFrameRef,
              lastValidOutgoingCanvasRef,
              url,
              true
            );
          }
          setRenderTick((t) => t + 1);
        }}
        onCanPlay={() => {
          slotWatchdogRef.current.B.lastProgressAt = performance.now();
          slotWatchdogRef.current.B.stallSince = null;
          const url = videoRefB.current?.getAttribute('data-clip-url') ?? '';
          if (url) {
            captureValidVideoFrame(
              videoRefB.current,
              lastOutgoingFrameRef,
              lastValidOutgoingCanvasRef,
              url,
              true
            );
          }
          setRenderTick((t) => t + 1);
        }}
        onSeeked={() => {
          slotWatchdogRef.current.B.lastProgressAt = performance.now();
          slotWatchdogRef.current.B.stallSince = null;
          if (videoRefB.current) {
            slotWatchdogRef.current.B.lastVideoTime = videoRefB.current.currentTime;
          }
          const url = videoRefB.current?.getAttribute('data-clip-url') ?? '';
          if (url) {
            captureValidVideoFrame(
              videoRefB.current,
              lastOutgoingFrameRef,
              lastValidOutgoingCanvasRef,
              url,
              true
            );
          }
          setRenderTick((t) => t + 1);
        }}
        onWaiting={() => {
          if (slotWatchdogRef.current.B.stallSince === null) {
            slotWatchdogRef.current.B.stallSince = performance.now();
          }
        }}
        onError={() => {
          const seg = resolveVideoStateAtTime(
            videoSegments,
            playTimeRef.current
          ).outgoing;
          const url =
            seg?.clip.url ||
            videoRefB.current?.getAttribute('data-clip-url') ||
            '';
          if (url && seg) {
            const targetT = resolveSegmentSourceTime(
              seg,
              playTimeRef.current,
              audioSettings.playbackSpeed,
              effectItems
            );
            recoverVideoElement('B', videoRefB.current, url, targetT, false);
          }
        }}
        onStalled={() => {
          if (slotWatchdogRef.current.B.stallSince === null) {
            slotWatchdogRef.current.B.stallSince = performance.now();
          }
          const seg = resolveVideoStateAtTime(
            videoSegments,
            playTimeRef.current
          ).outgoing;
          const v = videoRefB.current;
          if (
            seg &&
            v &&
            (v.error !== null || v.readyState < 2 || v.seeking) &&
            seg.clip.kind === 'video'
          ) {
            const targetT = resolveSegmentSourceTime(
              seg,
              playTimeRef.current,
              audioSettings.playbackSpeed,
              effectItems
            );
            recoverVideoElement('B', v, seg.clip.url, targetT, false);
          }
        }}
        onEmptied={() => {
          const seg = resolveVideoStateAtTime(
            videoSegments,
            playTimeRef.current
          ).outgoing;
          if (
            seg &&
            seg.clip.kind === 'video' &&
            videoRefB.current?.getAttribute('data-clip-url')
          ) {
            const targetT = resolveSegmentSourceTime(
              seg,
              playTimeRef.current,
              audioSettings.playbackSpeed,
              effectItems
            );
            recoverVideoElement(
              'B',
              videoRefB.current,
              seg.clip.url,
              targetT,
              false
            );
          }
        }}
        className="fixed left-0 top-0 w-8 h-8 opacity-[0.001] pointer-events-none -z-50"
        aria-hidden="true"
      />

      {/* 100% Pure Unobstructed Canvas Stage */}
      <div
        ref={stageRef}
        className="flex-1 min-h-0 relative flex items-center justify-center p-1 bg-[#090B0E] overflow-hidden"
      >
        <div
          className="relative flex items-center justify-center shadow-[0_12px_40px_rgba(0,0,0,0.65)] ring-1 ring-zinc-800/80 bg-black"
          style={{
            width: stageSize.width,
            height: stageSize.height,
          }}
        >
          <canvas
            ref={canvasRef}
            width={backingWidth}
            height={backingHeight}
            onPointerDown={handleCanvasPointerDown}
            onPointerMove={handleCanvasPointerMove}
            onPointerUp={handleCanvasPointerUp}
            onPointerCancel={handleCanvasPointerUp}
            style={{
              width: stageSize.width,
              height: stageSize.height,
            }}
            className="block touch-none cursor-grab active:cursor-grabbing"
          />

          {!isPlaying &&
            !isExporting &&
            !isFullPreview &&
            floatingDeleteBadge && (
              <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  if (floatingDeleteBadge.kind === 'overlay') {
                    onDeleteSelectedOverlay?.(floatingDeleteBadge.id);
                  } else {
                    onDeleteSelectedText?.(floatingDeleteBadge.id);
                  }
                }}
                style={{
                  left: floatingDeleteBadge.x,
                  top: floatingDeleteBadge.y,
                }}
                aria-label="Delete selected overlay"
                className="absolute -translate-x-1/2 -translate-y-1/2 z-20 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-600 hover:bg-rose-500 text-white text-[10px] font-semibold shadow-lg ring-1 ring-white/25 transition-colors"
              >
                <Trash2 className="w-3 h-3" aria-hidden="true" />
                <span>Delete</span>
              </button>
            )}

          {isEmpty && (
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <button
                type="button"
                onClick={onOpenUpload}
                className="pointer-events-auto inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-zinc-700/80 bg-[#12151B]/90 hover:bg-zinc-800 text-xs font-semibold text-zinc-100 transition-colors"
              >
                <Plus className="w-4 h-4 text-blue-400" aria-hidden="true" />
                <span>Import Video or Photo</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
