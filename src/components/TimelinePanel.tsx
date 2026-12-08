import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
} from 'react';
import {
  ArrowLeftRight,
  CloudRain,
  Image as ImageIcon,
  Layers,
  Mic,
  Music,
  Plus,
  RotateCcw,
  Snowflake,
  Type as TypeIcon,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  OverlayLayerItem,
  SelectedTimelineItem,
  TextOverlayItem,
  TimelineAudioClip,
  TimelineEffectItem,
  TimelineVideoClip,
} from '../types/editor';
import {formatTime} from '../utils/formatTime';
import {
  computeVideoTimelineSegments,
  getAudioClipDuration,
} from '../utils/timelineMath';

interface TimelinePanelProps {
  videoClips: TimelineVideoClip[];
  effectItems: TimelineEffectItem[];
  overlayLayers: OverlayLayerItem[];
  audioClips: TimelineAudioClip[];
  textOverlays: TextOverlayItem[];
  selectedItem: SelectedTimelineItem;
  currentTime: number;
  totalDuration: number;
  playbackSpeed: number;
  beatTimes?: number[];
  onSelectItem: (item: SelectedTimelineItem) => void;
  onDeleteItem: (item: NonNullable<SelectedTimelineItem>) => void;
  onSeek: (time: number) => void;
  onOpenTransitionForClip: (clipId: string) => void;
  onInsertAtIndex: (insertIndex: number) => void;
  onOpenUpload: () => void;
  onTrimVideoClip: (id: string, trimStart: number, trimEnd: number) => void;
  onUpdateEffectItem: (id: string, patch: Partial<TimelineEffectItem>) => void;
  onUpdateOverlay: (id: string, patch: Partial<OverlayLayerItem>) => void;
  onUpdateAudioClip: (id: string, patch: Partial<TimelineAudioClip>) => void;
  onUpdateTextOverlay: (id: string, patch: Partial<TextOverlayItem>) => void;
}

type DragOperation =
  | {
      kind: 'scrub';
      initialX: number;
      initialScrollLeft: number;
    }
  | {
      kind: 'video-trim-left';
      id: string;
      initialX: number;
      origTrimStart: number;
      origTrimEnd: number;
      clipKind: 'video' | 'freeze' | 'image';
    }
  | {
      kind: 'video-trim-right';
      id: string;
      initialX: number;
      origTrimStart: number;
      origTrimEnd: number;
      sourceDuration: number;
      clipKind: 'video' | 'freeze' | 'image';
    }
  | {
      kind: 'effect-move';
      id: string;
      initialX: number;
      origStartTime: number;
      origEndTime: number;
    }
  | {
      kind: 'effect-trim-left';
      id: string;
      initialX: number;
      origStartTime: number;
      origEndTime: number;
    }
  | {
      kind: 'effect-trim-right';
      id: string;
      initialX: number;
      origStartTime: number;
      origEndTime: number;
    }
  | {
      kind: 'overlay-move';
      id: string;
      initialX: number;
      origStartTime: number;
      origEndTime: number;
    }
  | {
      kind: 'overlay-trim-left';
      id: string;
      initialX: number;
      origStartTime: number;
      origEndTime: number;
      origSourceTrimStart: number;
      layerKind: 'image' | 'video' | 'sticker';
    }
  | {
      kind: 'overlay-trim-right';
      id: string;
      initialX: number;
      origStartTime: number;
      origEndTime: number;
    }
  | {
      kind: 'audio-move';
      id: string;
      initialX: number;
      origStartTime: number;
    }
  | {
      kind: 'audio-trim-left';
      id: string;
      initialX: number;
      origStartTime: number;
      origTrimStart: number;
      origTrimEnd: number;
    }
  | {
      kind: 'audio-trim-right';
      id: string;
      initialX: number;
      origStartTime: number;
      origTrimStart: number;
      origTrimEnd: number;
      sourceDuration: number;
    }
  | {
      kind: 'text-move';
      id: string;
      initialX: number;
      origStartTime: number;
      origEndTime: number;
    }
  | {
      kind: 'text-trim-left';
      id: string;
      initialX: number;
      origStartTime: number;
      origEndTime: number;
    }
  | {
      kind: 'text-trim-right';
      id: string;
      initialX: number;
      origStartTime: number;
      origEndTime: number;
    };

const waveformCache = new Map<string, number[]>();

function buildDeterministicWaveform(seedStr: string, count: number): number[] {
  const key = `${seedStr}:${count}`;
  const cached = waveformCache.get(key);
  if (cached) return cached;

  let h = 2166136261;
  for (let i = 0; i < seedStr.length; i++) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const bars: number[] = [];
  for (let i = 0; i < count; i++) {
    h = (Math.imul(h ^ i, 1664525) + 1013904223) >>> 0;
    const norm = (h % 1000) / 1000;
    const wave = 0.3 + 0.65 * Math.abs(Math.sin(i * 0.45 + norm * 3.1));
    bars.push(Math.round(wave * 100));
  }
  if (waveformCache.size >= 64) {
    const firstKey = waveformCache.keys().next().value;
    if (firstKey !== undefined) waveformCache.delete(firstKey);
  }
  waveformCache.set(key, bars);
  return bars;
}

export function TimelinePanel({
  videoClips,
  effectItems,
  overlayLayers,
  audioClips,
  textOverlays,
  selectedItem,
  currentTime,
  totalDuration,
  playbackSpeed,
  beatTimes = [],
  onSelectItem,
  onDeleteItem,
  onSeek,
  onOpenTransitionForClip,
  onInsertAtIndex,
  onOpenUpload,
  onTrimVideoClip,
  onUpdateEffectItem,
  onUpdateOverlay,
  onUpdateAudioClip,
  onUpdateTextOverlay,
}: TimelinePanelProps) {
  const [pxPerSecond, setPxPerSecond] = useState(48);
  const [viewportWidth, setViewportWidth] = useState(360);
  const [trimDragBadge, setTrimDragBadge] = useState<{
    edge: 'left' | 'right';
    timeSec: number;
    clipDuration: number;
  } | null>(null);

  const scrollViewportRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<DragOperation | null>(null);
  const isProgrammaticScrollRef = useRef(false);
  const rafResetRef = useRef<number | null>(null);

  const videoSegments = useMemo(
    () => computeVideoTimelineSegments(videoClips, playbackSpeed, effectItems),
    [videoClips, playbackSpeed, effectItems]
  );

  const displaySeconds = Math.max(18, Math.ceil(totalDuration + 6));
  const safePxPerSecond = useMemo(
    () => Math.max(4, Math.min(pxPerSecond, 28000 / displaySeconds)),
    [pxPerSecond, displaySeconds]
  );
  const trackWidthPx = Math.max(360, displaySeconds * safePxPerSecond);
  const centerPad = Math.max(80, Math.floor(viewportWidth / 2));

  useEffect(() => {
    const vp = scrollViewportRef.current;
    if (!vp) return;
    const updateWidth = () => {
      setViewportWidth(vp.clientWidth || 360);
    };
    updateWidth();
    const ro = new ResizeObserver(updateWidth);
    ro.observe(vp);
    return () => ro.disconnect();
  }, []);

  // Keep scrollLeft synchronized with currentTime when time changes via playback or controls
  useLayoutEffect(() => {
    const vp = scrollViewportRef.current;
    if (!vp) return;
    if (dragRef.current?.kind === 'scrub') return;
    const targetScroll = Math.max(0, currentTime * safePxPerSecond);
    if (Math.abs(vp.scrollLeft - targetScroll) < 0.75) return;

    isProgrammaticScrollRef.current = true;
    vp.scrollLeft = targetScroll;
    if (rafResetRef.current !== null) {
      cancelAnimationFrame(rafResetRef.current);
    }
    rafResetRef.current = requestAnimationFrame(() => {
      isProgrammaticScrollRef.current = false;
      rafResetRef.current = null;
    });
  }, [currentTime, safePxPerSecond, viewportWidth]);

  useEffect(() => {
    return () => {
      if (rafResetRef.current !== null) {
        cancelAnimationFrame(rafResetRef.current);
      }
    };
  }, []);

  const handleViewportScroll = () => {
    if (isProgrammaticScrollRef.current) return;
    const vp = scrollViewportRef.current;
    if (!vp) return;
    const rawTime = vp.scrollLeft / safePxPerSecond;
    const maxTime = totalDuration > 0 ? totalDuration : displaySeconds;
    const clamped = Math.max(0, Math.min(maxTime, rawTime));
    onSeek(clamped);
  };

  const handleWheelZoom = (e: ReactWheelEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      setPxPerSecond((prev) =>
        Math.max(20, Math.min(120, prev + (e.deltaY < 0 ? 8 : -8)))
      );
    }
  };

  const beginScrubDrag = (e: ReactPointerEvent<HTMLElement>) => {
    const vp = scrollViewportRef.current;
    if (!vp) return;
    dragRef.current = {
      kind: 'scrub',
      initialX: e.clientX,
      initialScrollLeft: vp.scrollLeft,
    };
    try {
      vp.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const captureForItemDrag = (
    e: ReactPointerEvent<HTMLElement>,
    op: DragOperation
  ) => {
    e.stopPropagation();
    dragRef.current = op;
    try {
      scrollViewportRef.current?.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const handleGlobalPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const op = dragRef.current;
    if (!op) return;

    if (op.kind === 'scrub') {
      const vp = scrollViewportRef.current;
      if (!vp) return;
      const dx = e.clientX - op.initialX;
      vp.scrollLeft = Math.max(0, op.initialScrollLeft - dx);
      return;
    }

    const deltaSec = (e.clientX - op.initialX) / safePxPerSecond;

    if (op.kind === 'video-trim-left') {
      const isStill = op.clipKind === 'freeze' || op.clipKind === 'image';
      const mult = isStill ? 1 : playbackSpeed;
      const sourceDelta = deltaSec * mult;
      const nextStart = Math.max(
        0,
        Math.min(op.origTrimEnd - 0.25, op.origTrimStart + sourceDelta)
      );
      onTrimVideoClip(op.id, nextStart, op.origTrimEnd);
      setTrimDragBadge({
        edge: 'left',
        timeSec: nextStart,
        clipDuration: Math.max(0.25, (op.origTrimEnd - nextStart) / mult),
      });
    } else if (op.kind === 'video-trim-right') {
      const isStill = op.clipKind === 'freeze' || op.clipKind === 'image';
      const mult = isStill ? 1 : playbackSpeed;
      const sourceDelta = deltaSec * mult;
      const maxEnd = isStill ? 60 : op.sourceDuration;
      const nextEnd = Math.min(
        maxEnd,
        Math.max(op.origTrimStart + 0.25, op.origTrimEnd + sourceDelta)
      );
      onTrimVideoClip(op.id, op.origTrimStart, nextEnd);
      setTrimDragBadge({
        edge: 'right',
        timeSec: nextEnd,
        clipDuration: Math.max(0.25, (nextEnd - op.origTrimStart) / mult),
      });
    } else if (op.kind === 'effect-move') {
      const dur = op.origEndTime - op.origStartTime;
      const nextStart = Math.max(0, op.origStartTime + deltaSec);
      onUpdateEffectItem(op.id, {
        startTime: nextStart,
        endTime: nextStart + dur,
      });
    } else if (op.kind === 'effect-trim-left') {
      const nextStart = Math.max(
        0,
        Math.min(op.origEndTime - 0.5, op.origStartTime + deltaSec)
      );
      onUpdateEffectItem(op.id, {startTime: nextStart});
    } else if (op.kind === 'effect-trim-right') {
      const nextEnd = Math.max(
        op.origStartTime + 0.5,
        op.origEndTime + deltaSec
      );
      onUpdateEffectItem(op.id, {endTime: nextEnd});
    } else if (op.kind === 'overlay-move') {
      const dur = op.origEndTime - op.origStartTime;
      const nextStart = Math.max(0, op.origStartTime + deltaSec);
      onUpdateOverlay(op.id, {
        startTime: nextStart,
        endTime: nextStart + dur,
      });
    } else if (op.kind === 'overlay-trim-left') {
      const maxShift = op.origEndTime - op.origStartTime - 0.25;
      const clampedDelta = Math.max(
        -op.origStartTime,
        Math.min(maxShift, deltaSec)
      );
      const nextStart = Math.max(0, op.origStartTime + clampedDelta);
      const actualDelta = nextStart - op.origStartTime;
      onUpdateOverlay(op.id, {
        startTime: nextStart,
        sourceTrimStart:
          op.layerKind === 'video'
            ? Math.max(0, op.origSourceTrimStart + actualDelta)
            : op.origSourceTrimStart,
      });
    } else if (op.kind === 'overlay-trim-right') {
      const nextEnd = Math.max(
        op.origStartTime + 0.25,
        op.origEndTime + deltaSec
      );
      onUpdateOverlay(op.id, {endTime: nextEnd});
    } else if (op.kind === 'audio-move') {
      const nextStartTime = Math.max(0, op.origStartTime + deltaSec);
      onUpdateAudioClip(op.id, {startTime: nextStartTime});
    } else if (op.kind === 'audio-trim-left') {
      const maxTrimShift = op.origTrimEnd - op.origTrimStart - 0.25;
      const clampedDelta = Math.max(
        -op.origTrimStart,
        Math.min(maxTrimShift, deltaSec)
      );
      const nextStartTime = Math.max(0, op.origStartTime + clampedDelta);
      const actualShift = nextStartTime - op.origStartTime;
      onUpdateAudioClip(op.id, {
        startTime: nextStartTime,
        trimStart: op.origTrimStart + actualShift,
      });
    } else if (op.kind === 'audio-trim-right') {
      const nextEnd = Math.min(
        op.sourceDuration,
        Math.max(op.origTrimStart + 0.25, op.origTrimEnd + deltaSec)
      );
      onUpdateAudioClip(op.id, {trimEnd: nextEnd});
    } else if (op.kind === 'text-move') {
      const duration = op.origEndTime - op.origStartTime;
      const nextStart = Math.max(0, op.origStartTime + deltaSec);
      onUpdateTextOverlay(op.id, {
        startTime: nextStart,
        endTime: nextStart + duration,
      });
    } else if (op.kind === 'text-trim-left') {
      const nextStart = Math.max(
        0,
        Math.min(op.origEndTime - 0.25, op.origStartTime + deltaSec)
      );
      onUpdateTextOverlay(op.id, {startTime: nextStart});
    } else if (op.kind === 'text-trim-right') {
      const nextEnd = Math.max(
        op.origStartTime + 0.25,
        op.origEndTime + deltaSec
      );
      onUpdateTextOverlay(op.id, {endTime: nextEnd});
    }
  };

  const handleGlobalPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    setTrimDragBadge(null);
    if (!dragRef.current) return;
    dragRef.current = null;
    try {
      scrollViewportRef.current?.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const ticks = useMemo(() => {
    const candidates = [1, 2, 5, 10, 15, 30, 60];
    let step = safePxPerSecond >= 64 ? 1 : safePxPerSecond >= 34 ? 2 : 5;
    for (const c of candidates) {
      if (c >= step && displaySeconds / c <= 75) {
        step = c;
        break;
      }
      step = c;
    }
    const list: number[] = [];
    for (let s = 0; s <= displaySeconds; s += step) {
      list.push(s);
    }
    return list;
  }, [displaySeconds, safePxPerSecond]);

  const videoTrackEndPx =
    videoSegments.length > 0
      ? videoSegments[videoSegments.length - 1].timelineEnd * safePxPerSecond
      : 0;

  return (
    <section
      aria-label="Center-Playhead Multi-Track Timeline"
      className="flex-1 min-h-0 bg-[#0B0D10] flex flex-col select-none relative overflow-hidden"
    >
      {/* Fixed Center Red Playhead Line */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-0 bottom-0 left-1/2 -translate-x-1/2 z-30 flex flex-col items-center"
      >
        <div className="w-2.5 h-2.5 bg-red-500 rounded-b-sm shadow-[0_0_8px_rgba(239,68,68,0.8)]" />
        <div className="w-[2px] flex-1 bg-red-500 shadow-[0_0_10px_rgba(239,68,68,0.55)]" />
      </div>

      {/* Live Trim Timestamp Preview Badge while dragging yellow trim handles */}
      {trimDragBadge && (
        <div
          role="status"
          className="pointer-events-none absolute top-1 left-1/2 -translate-x-1/2 z-40 rounded-md border border-amber-300 bg-amber-400 px-2 py-0.5 text-[10px] font-mono font-bold text-zinc-950 shadow-lg whitespace-nowrap"
        >
          {trimDragBadge.edge === 'left' ? 'In' : 'Out'}{' '}
          {formatTime(trimDragBadge.timeSec)} ·{' '}
          {trimDragBadge.clipDuration.toFixed(1)}s
        </div>
      )}

      {/* Discreet Timeline Zoom Controls on top-right corner */}
      <div className="absolute top-0.5 right-1.5 z-20 flex items-center gap-0.5 rounded bg-[#12151B]/90 border border-zinc-800/80 px-1 py-0.5">
        <button
          type="button"
          onClick={() => setPxPerSecond((z) => Math.max(20, z - 10))}
          aria-label="Zoom out timeline"
          title="Zoom out timeline"
          className="p-0.5 text-zinc-400 hover:text-zinc-100"
        >
          <ZoomOut className="w-3 h-3" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => setPxPerSecond((z) => Math.min(120, z + 10))}
          aria-label="Zoom in timeline"
          title="Zoom in timeline"
          className="p-0.5 text-zinc-400 hover:text-zinc-100"
        >
          <ZoomIn className="w-3 h-3" aria-hidden="true" />
        </button>
      </div>

      {/* Horizontal Scrolling Viewport */}
      <div
        ref={scrollViewportRef}
        onScroll={handleViewportScroll}
        onWheel={handleWheelZoom}
        onPointerMove={handleGlobalPointerMove}
        onPointerUp={handleGlobalPointerUp}
        onPointerCancel={handleGlobalPointerUp}
        className="flex-1 min-h-0 overflow-x-auto overflow-y-hidden no-scrollbar relative touch-pan-x"
      >
        <div
          className="h-full flex flex-col relative"
          style={{
            width: centerPad * 2 + trackWidthPx,
            paddingLeft: centerPad,
            paddingRight: centerPad,
          }}
        >
          <div
            className="h-full flex flex-col relative"
            style={{width: trackWidthPx}}
          >
            {/* Time Ruler + Beat Sync Diamonds */}
            <div
              onPointerDown={(e) => {
                onSelectItem(null);
                beginScrubDrag(e);
              }}
              className="h-5 shrink-0 border-b border-zinc-800/80 bg-[#101319] relative cursor-ew-resize"
            >
              {ticks.map((sec) => (
                <div
                  key={sec}
                  className="absolute top-0 bottom-0 border-l border-zinc-700/60 pl-1 flex items-center pointer-events-none"
                  style={{left: sec * safePxPerSecond}}
                >
                  <span className="text-[9px] font-mono tabular-nums text-zinc-400">
                    {formatTime(sec)}
                  </span>
                </div>
              ))}
              {beatTimes.map((bt, idx) => (
                <button
                  key={`beat-tick-${idx}`}
                  type="button"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onSeek(bt);
                  }}
                  title={`Beat #${idx + 1} (${formatTime(bt)})`}
                  style={{left: bt * safePxPerSecond}}
                  className="absolute bottom-0 -translate-x-1/2 w-2.5 h-2.5 flex items-end justify-center z-10"
                >
                  <span className="w-1.5 h-1.5 rotate-45 bg-cyan-400 shadow-[0_0_5px_rgba(34,211,238,0.8)]" />
                </button>
              ))}
            </div>

            {/* 4 Compact Tracks underneath fixed center playhead */}
            <div
              onPointerDown={(e) => {
                if (e.target === e.currentTarget) {
                  onSelectItem(null);
                  beginScrubDrag(e);
                }
              }}
              className="flex-1 min-h-0 flex flex-col relative"
            >
              {beatTimes.map((bt, idx) => (
                <div
                  key={`beat-line-${idx}`}
                  style={{left: bt * safePxPerSecond}}
                  className="absolute top-0 bottom-0 w-px border-l border-dashed border-cyan-400/20 pointer-events-none z-0"
                />
              ))}

              {/* Track 1: Video Filmstrip + Transition Icons + Trailing (+) Button */}
              <div
                onPointerDown={(e) => {
                  if (e.target === e.currentTarget) {
                    onSelectItem(null);
                    beginScrubDrag(e);
                  }
                }}
                className="flex-[1.6] min-h-[38px] border-b border-zinc-800/60 relative flex items-center"
              >
                {videoSegments.map((seg, idx) => {
                  const leftPx = seg.timelineStart * safePxPerSecond;
                  const widthPx = Math.max(
                    30,
                    seg.effectiveDuration * safePxPerSecond
                  );
                  const isSelected =
                    selectedItem?.track === 'video' &&
                    selectedItem.id === seg.clip.id;
                  const isFreeze = seg.clip.kind === 'freeze';
                  const isImage = seg.clip.kind === 'image';
                  const hasTransition =
                    idx > 0 && seg.clip.transitionIn.type !== 'none';
                  const hasClipCustomStyle =
                    Boolean(seg.clip.rotate) ||
                    Boolean(seg.clip.flipH) ||
                    Boolean(seg.clip.flipV) ||
                    (seg.clip.filters && seg.clip.filters.preset !== 'none');

                  return (
                    <div key={seg.clip.id} className="contents">
                      <div
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          onSelectItem({track: 'video', id: seg.clip.id});
                        }}
                        style={{
                          left: leftPx,
                          width: widthPx,
                          backgroundImage: seg.clip.thumbnailUrl
                            ? `url(${seg.clip.thumbnailUrl})`
                            : undefined,
                          backgroundRepeat: 'repeat-x',
                          backgroundSize: 'auto 100%',
                          backgroundPosition: 'left center',
                        }}
                        className={`absolute top-1 bottom-1 rounded-md overflow-hidden flex items-center cursor-pointer border transition-colors ${
                          isSelected
                            ? 'border-white ring-2 ring-blue-500/80 z-10'
                            : isFreeze
                              ? 'border-indigo-400/70'
                              : isImage
                                ? 'border-sky-400/70'
                                : 'border-zinc-600/80 hover:border-zinc-400'
                        }`}
                      >
                        {/* Dark scrim for crisp readability over filmstrip */}
                        <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/15 to-black/35 pointer-events-none" />

                        {/* Left Yellow Trim Handle */}
                        <div
                          onPointerDown={(e) => {
                            onSelectItem({track: 'video', id: seg.clip.id});
                            captureForItemDrag(e, {
                              kind: 'video-trim-left',
                              id: seg.clip.id,
                              initialX: e.clientX,
                              origTrimStart: seg.clip.trimStart,
                              origTrimEnd: seg.clip.trimEnd,
                              clipKind: seg.clip.kind,
                            });
                          }}
                          title="Drag to trim clip start"
                          className={`relative z-10 h-full shrink-0 cursor-ew-resize flex items-center justify-center transition-colors ${
                            isSelected
                              ? 'w-3 sm:w-3.5 bg-amber-400 hover:bg-amber-300'
                              : 'w-2.5 bg-amber-500/45 hover:bg-amber-400'
                          }`}
                        >
                          <div
                            className={`w-0.5 h-3.5 rounded-full ${
                              isSelected ? 'bg-zinc-950' : 'bg-white/90'
                            }`}
                          />
                        </div>

                        <div className="relative z-10 flex-1 min-w-0 px-1.5 flex items-end justify-between gap-1 h-full pb-0.5 pointer-events-none">
                          <span className="inline-flex items-center gap-1 min-w-0">
                            {isFreeze && (
                              <Snowflake
                                className="w-2.5 h-2.5 text-indigo-300 shrink-0"
                                aria-hidden="true"
                              />
                            )}
                            {isImage && (
                              <ImageIcon
                                className="w-2.5 h-2.5 text-sky-300 shrink-0"
                                aria-hidden="true"
                              />
                            )}
                            {seg.clip.reversed && (
                              <RotateCcw
                                className="w-2.5 h-2.5 text-amber-300 shrink-0"
                                aria-hidden="true"
                              />
                            )}
                            <span className="text-[9px] font-medium text-white truncate drop-shadow">
                              {seg.clip.name}
                            </span>
                            {hasClipCustomStyle && (
                              <span
                                className="w-1.5 h-1.5 rounded-full bg-cyan-400 shrink-0"
                                title="Custom rotation or filter"
                              />
                            )}
                          </span>
                          <span className="text-[9px] font-mono tabular-nums text-zinc-100 bg-black/55 px-1 rounded shrink-0">
                            {seg.effectiveDuration.toFixed(1)}s
                          </span>
                        </div>

                        {/* Right Yellow Trim Handle */}
                        <div
                          onPointerDown={(e) => {
                            onSelectItem({track: 'video', id: seg.clip.id});
                            captureForItemDrag(e, {
                              kind: 'video-trim-right',
                              id: seg.clip.id,
                              initialX: e.clientX,
                              origTrimStart: seg.clip.trimStart,
                              origTrimEnd: seg.clip.trimEnd,
                              sourceDuration: seg.clip.sourceDuration,
                              clipKind: seg.clip.kind,
                            });
                          }}
                          title="Drag to trim clip end"
                          className={`relative z-10 h-full shrink-0 cursor-ew-resize flex items-center justify-center transition-colors ${
                            isSelected
                              ? 'w-3 sm:w-3.5 bg-amber-400 hover:bg-amber-300'
                              : 'w-2.5 bg-amber-500/45 hover:bg-amber-400'
                          }`}
                        >
                          <div
                            className={`w-0.5 h-3.5 rounded-full ${
                              isSelected ? 'bg-zinc-950' : 'bg-white/90'
                            }`}
                          />
                        </div>

                        {isSelected && (
                          <button
                            type="button"
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={(e) => {
                              e.stopPropagation();
                              onDeleteItem({track: 'video', id: seg.clip.id});
                            }}
                            title="Delete selected clip"
                            aria-label="Delete selected video clip"
                            className="absolute top-0.5 right-3 z-20 w-4 h-4 rounded-full bg-rose-600 hover:bg-rose-500 text-white flex items-center justify-center shadow"
                          >
                            <X className="w-2.5 h-2.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>

                      {/* Visible Joint Between Split / Adjacent Clips: Transition (⇄) & Insert (+) */}
                      {idx > 0 && (
                        <div
                          style={{
                            left:
                              (seg.timelineStart +
                                seg.effectiveTransitionIn / 2) *
                              safePxPerSecond,
                          }}
                          onPointerDown={(e) => e.stopPropagation()}
                          className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 z-20 inline-flex items-center rounded-md border border-zinc-500/90 bg-[#151922] shadow-md overflow-hidden"
                        >
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenTransitionForClip(seg.clip.id);
                            }}
                            title={
                              hasTransition
                                ? `Transition: ${seg.clip.transitionIn.type} (${seg.clip.transitionIn.duration.toFixed(1)}s)`
                                : 'Add slide or transition effect'
                            }
                            aria-label="Edit clip transition"
                            className={`w-5 h-5 flex items-center justify-center text-[10px] font-bold transition-colors ${
                              hasTransition
                                ? 'bg-blue-600 text-white'
                                : 'text-zinc-200 hover:bg-zinc-700 hover:text-white'
                            }`}
                          >
                            <ArrowLeftRight
                              className="w-2.5 h-2.5"
                              aria-hidden="true"
                            />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onInsertAtIndex(idx);
                            }}
                            title="Insert video or photo at this joint"
                            aria-label="Insert media at split joint"
                            className="w-4 h-5 border-l border-zinc-600/80 flex items-center justify-center text-emerald-300 hover:bg-emerald-600 hover:text-white transition-colors"
                          >
                            <Plus className="w-2.5 h-2.5" aria-hidden="true" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}

                {/* Trailing (+ Add Video) Append Clip Button */}
                <button
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={onOpenUpload}
                  title="Append another video or photo to merge clips"
                  aria-label="Add video or photo to timeline"
                  style={{left: videoTrackEndPx + 10}}
                  className="absolute top-1.5 bottom-1.5 px-2.5 gap-1 rounded-md border border-dashed border-blue-500/55 bg-[#151921] hover:bg-blue-600/25 hover:border-blue-400 text-blue-200 hover:text-white flex items-center justify-center text-[10px] font-semibold whitespace-nowrap transition-colors z-10"
                >
                  <Plus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Add Video</span>
                </button>
              </div>

              {/* Track 2: Audio & Music Waveform */}
              <div
                onPointerDown={(e) => {
                  if (e.target === e.currentTarget) {
                    onSelectItem(null);
                    beginScrubDrag(e);
                  }
                }}
                className="flex-1 min-h-[26px] border-b border-zinc-800/60 relative flex items-center"
              >
                {audioClips.length === 0 ? (
                  <span className="px-2 text-[9px] text-zinc-600 inline-flex items-center gap-1 pointer-events-none">
                    <Music className="w-2.5 h-2.5" aria-hidden="true" />
                    <span>Music / Audio</span>
                  </span>
                ) : (
                  audioClips.map((ac) => {
                    const dur = getAudioClipDuration(ac);
                    const leftPx = ac.startTime * safePxPerSecond;
                    const widthPx = Math.max(26, dur * safePxPerSecond);
                    const isSelected =
                      selectedItem?.track === 'audio' &&
                      selectedItem.id === ac.id;
                    const barCount = Math.max(
                      8,
                      Math.min(72, Math.floor(widthPx / 5))
                    );
                    const bars = buildDeterministicWaveform(ac.id, barCount);

                    return (
                      <div
                        key={ac.id}
                        style={{left: leftPx, width: widthPx}}
                        onPointerDown={(e) => {
                          onSelectItem({track: 'audio', id: ac.id});
                          captureForItemDrag(e, {
                            kind: 'audio-move',
                            id: ac.id,
                            initialX: e.clientX,
                            origStartTime: ac.startTime,
                          });
                        }}
                        className={`absolute top-0.5 bottom-0.5 rounded border overflow-hidden flex items-center cursor-grab active:cursor-grabbing ${
                          ac.isVoiceover
                            ? isSelected
                              ? 'border-rose-300 bg-rose-600/35 ring-1 ring-rose-400/70'
                              : 'border-rose-500/55 bg-rose-950/60 hover:border-rose-400'
                            : isSelected
                              ? 'border-emerald-300 bg-emerald-600/35 ring-1 ring-emerald-400/70'
                              : 'border-emerald-500/45 bg-emerald-950/55 hover:border-emerald-400'
                        }`}
                      >
                        <div
                          onPointerDown={(e) => {
                            onSelectItem({track: 'audio', id: ac.id});
                            captureForItemDrag(e, {
                              kind: 'audio-trim-left',
                              id: ac.id,
                              initialX: e.clientX,
                              origStartTime: ac.startTime,
                              origTrimStart: ac.trimStart,
                              origTrimEnd: ac.trimEnd,
                            });
                          }}
                          className={`w-2 h-full shrink-0 cursor-ew-resize z-10 ${
                            ac.isVoiceover
                              ? 'bg-rose-500/50 hover:bg-rose-400'
                              : 'bg-emerald-500/45 hover:bg-emerald-400'
                          }`}
                        />

                        <div className="relative flex-1 min-w-0 h-full flex items-center px-1.5 overflow-hidden">
                          {/* Deterministic Audio Waveform Bars */}
                          <div
                            aria-hidden="true"
                            className="absolute inset-0 flex items-center justify-between gap-[1px] px-1 opacity-45 pointer-events-none"
                          >
                            {bars.map((pct, i) => (
                              <span
                                key={i}
                                className={`flex-1 rounded-full ${
                                  ac.isVoiceover
                                    ? 'bg-rose-300'
                                    : 'bg-emerald-300'
                                }`}
                                style={{height: `${Math.max(18, pct)}%`}}
                              />
                            ))}
                          </div>
                          <span className="relative z-10 inline-flex items-center gap-1 min-w-0 text-[9px] font-medium text-emerald-50 truncate drop-shadow">
                            {ac.isVoiceover && (
                              <Mic
                                className="w-2.5 h-2.5 text-rose-200 shrink-0"
                                aria-hidden="true"
                              />
                            )}
                            <span className="truncate">{ac.name}</span>
                          </span>
                        </div>

                        <div
                          onPointerDown={(e) => {
                            onSelectItem({track: 'audio', id: ac.id});
                            captureForItemDrag(e, {
                              kind: 'audio-trim-right',
                              id: ac.id,
                              initialX: e.clientX,
                              origStartTime: ac.startTime,
                              origTrimStart: ac.trimStart,
                              origTrimEnd: ac.trimEnd,
                              sourceDuration: ac.sourceDuration,
                            });
                          }}
                          className="w-2 h-full shrink-0 bg-emerald-500/45 hover:bg-emerald-400 cursor-ew-resize z-10"
                        />

                        {isSelected && (
                          <button
                            type="button"
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={(e) => {
                              e.stopPropagation();
                              onDeleteItem({track: 'audio', id: ac.id});
                            }}
                            title="Delete selected audio clip"
                            aria-label="Delete selected audio clip"
                            className="absolute top-0.5 right-2.5 z-20 w-4 h-4 rounded-full bg-rose-600 hover:bg-rose-500 text-white flex items-center justify-center shadow"
                          >
                            <X className="w-2.5 h-2.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    );
                  })
                )}
              </div>

              {/* Track 3: Text, Stickers & PIP Overlays */}
              <div
                onPointerDown={(e) => {
                  if (e.target === e.currentTarget) {
                    onSelectItem(null);
                    beginScrubDrag(e);
                  }
                }}
                className="flex-1 min-h-[24px] border-b border-zinc-800/60 relative flex items-center"
              >
                {overlayLayers.length === 0 && textOverlays.length === 0 ? (
                  <span className="px-2 text-[9px] text-zinc-600 inline-flex items-center gap-1 pointer-events-none">
                    <Layers className="w-2.5 h-2.5" aria-hidden="true" />
                    <span>Text / Stickers / PIP</span>
                  </span>
                ) : (
                  <>
                    {overlayLayers.map((ov) => {
                      const dur = Math.max(0.25, ov.endTime - ov.startTime);
                      const leftPx = ov.startTime * safePxPerSecond;
                      const widthPx = Math.max(24, dur * safePxPerSecond);
                      const isSelected =
                        selectedItem?.track === 'overlay' &&
                        selectedItem.id === ov.id;

                      return (
                        <div
                          key={ov.id}
                          style={{left: leftPx, width: widthPx}}
                          onPointerDown={(e) => {
                            onSelectItem({track: 'overlay', id: ov.id});
                            captureForItemDrag(e, {
                              kind: 'overlay-move',
                              id: ov.id,
                              initialX: e.clientX,
                              origStartTime: ov.startTime,
                              origEndTime: ov.endTime,
                            });
                          }}
                          className={`absolute top-0.5 bottom-0.5 rounded border overflow-hidden flex items-center cursor-grab active:cursor-grabbing ${
                            isSelected
                              ? 'border-sky-300 bg-sky-500/35 ring-1 ring-sky-400/70 z-10'
                              : 'border-sky-500/45 bg-sky-950/60 hover:border-sky-400'
                          }`}
                        >
                          <div
                            onPointerDown={(e) => {
                              onSelectItem({track: 'overlay', id: ov.id});
                              captureForItemDrag(e, {
                                kind: 'overlay-trim-left',
                                id: ov.id,
                                initialX: e.clientX,
                                origStartTime: ov.startTime,
                                origEndTime: ov.endTime,
                                origSourceTrimStart: ov.sourceTrimStart,
                                layerKind: ov.kind,
                              });
                            }}
                            className="w-2 h-full shrink-0 bg-sky-500/50 hover:bg-sky-300 cursor-ew-resize"
                          />
                          <span className="flex-1 min-w-0 px-1 text-[9px] font-medium text-sky-100 truncate">
                            {ov.name}
                          </span>
                          <div
                            onPointerDown={(e) => {
                              onSelectItem({track: 'overlay', id: ov.id});
                              captureForItemDrag(e, {
                                kind: 'overlay-trim-right',
                                id: ov.id,
                                initialX: e.clientX,
                                origStartTime: ov.startTime,
                                origEndTime: ov.endTime,
                              });
                            }}
                            className="w-2 h-full shrink-0 bg-sky-500/50 hover:bg-sky-300 cursor-ew-resize"
                          />

                          {isSelected && (
                            <button
                              type="button"
                              onPointerDown={(e) => e.stopPropagation()}
                              onClick={(e) => {
                                e.stopPropagation();
                                onDeleteItem({track: 'overlay', id: ov.id});
                              }}
                              title="Delete selected overlay"
                              aria-label="Delete selected overlay layer"
                              className="absolute top-0.5 right-2.5 z-20 w-4 h-4 rounded-full bg-rose-600 hover:bg-rose-500 text-white flex items-center justify-center shadow"
                            >
                              <X className="w-2.5 h-2.5" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      );
                    })}

                    {textOverlays.map((txt) => {
                      const dur = Math.max(0.25, txt.endTime - txt.startTime);
                      const leftPx = txt.startTime * safePxPerSecond;
                      const widthPx = Math.max(24, dur * safePxPerSecond);
                      const isSelected =
                        selectedItem?.track === 'text' &&
                        selectedItem.id === txt.id;

                      return (
                        <div
                          key={txt.id}
                          style={{left: leftPx, width: widthPx}}
                          onPointerDown={(e) => {
                            onSelectItem({track: 'text', id: txt.id});
                            captureForItemDrag(e, {
                              kind: 'text-move',
                              id: txt.id,
                              initialX: e.clientX,
                              origStartTime: txt.startTime,
                              origEndTime: txt.endTime,
                            });
                          }}
                          className={`absolute top-0.5 bottom-0.5 rounded border overflow-hidden flex items-center cursor-grab active:cursor-grabbing ${
                            isSelected
                              ? 'border-amber-300 bg-amber-500/35 ring-1 ring-amber-400/70 z-10'
                              : 'border-amber-500/45 bg-amber-950/60 hover:border-amber-400'
                          }`}
                        >
                          <div
                            onPointerDown={(e) => {
                              onSelectItem({track: 'text', id: txt.id});
                              captureForItemDrag(e, {
                                kind: 'text-trim-left',
                                id: txt.id,
                                initialX: e.clientX,
                                origStartTime: txt.startTime,
                                origEndTime: txt.endTime,
                              });
                            }}
                            className="w-2 h-full shrink-0 bg-amber-500/50 hover:bg-amber-300 cursor-ew-resize"
                          />
                          <span className="flex-1 min-w-0 px-1 text-[9px] font-medium text-amber-100 truncate inline-flex items-center gap-0.5">
                            <TypeIcon className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                            <span className="truncate">{txt.text || 'Text'}</span>
                          </span>
                          <div
                            onPointerDown={(e) => {
                              onSelectItem({track: 'text', id: txt.id});
                              captureForItemDrag(e, {
                                kind: 'text-trim-right',
                                id: txt.id,
                                initialX: e.clientX,
                                origStartTime: txt.startTime,
                                origEndTime: txt.endTime,
                              });
                            }}
                            className="w-2 h-full shrink-0 bg-amber-500/50 hover:bg-amber-300 cursor-ew-resize"
                          />

                          {isSelected && (
                            <button
                              type="button"
                              onPointerDown={(e) => e.stopPropagation()}
                              onClick={(e) => {
                                e.stopPropagation();
                                onDeleteItem({track: 'text', id: txt.id});
                              }}
                              title="Delete selected text"
                              aria-label="Delete selected text overlay"
                              className="absolute top-0.5 right-2.5 z-20 w-4 h-4 rounded-full bg-rose-600 hover:bg-rose-500 text-white flex items-center justify-center shadow"
                            >
                              <X className="w-2.5 h-2.5" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </>
                )}
              </div>

              {/* Track 4: Effects */}
              <div
                onPointerDown={(e) => {
                  if (e.target === e.currentTarget) {
                    onSelectItem(null);
                    beginScrubDrag(e);
                  }
                }}
                className="flex-[0.9] min-h-[22px] relative flex items-center"
              >
                {effectItems.length === 0 ? (
                  <span className="px-2 text-[9px] text-zinc-600 inline-flex items-center gap-1 pointer-events-none">
                    <CloudRain className="w-2.5 h-2.5" aria-hidden="true" />
                    <span>Effects / Filters</span>
                  </span>
                ) : (
                  effectItems.map((ef) => {
                    const dur = Math.max(0.25, ef.endTime - ef.startTime);
                    const leftPx = ef.startTime * safePxPerSecond;
                    const widthPx = Math.max(28, dur * safePxPerSecond);
                    const isSelected =
                      selectedItem?.track === 'effect' &&
                      selectedItem.id === ef.id;
                    const pct = Math.round(ef.intensity * 100);

                    return (
                      <div
                        key={ef.id}
                        title={`${ef.name} (${pct}%)`}
                        style={{left: leftPx, width: widthPx}}
                        onPointerDown={(e) => {
                          onSelectItem({track: 'effect', id: ef.id});
                          captureForItemDrag(e, {
                            kind: 'effect-move',
                            id: ef.id,
                            initialX: e.clientX,
                            origStartTime: ef.startTime,
                            origEndTime: ef.endTime,
                          });
                        }}
                        className={`absolute top-0.5 bottom-0.5 rounded border overflow-hidden flex items-center cursor-grab active:cursor-grabbing ${
                          isSelected
                            ? 'border-violet-300 bg-violet-500/40 ring-1 ring-violet-400/80 z-10'
                            : 'border-violet-500/50 bg-violet-950/60 hover:border-violet-400'
                        }`}
                      >
                        <div
                          onPointerDown={(e) => {
                            onSelectItem({track: 'effect', id: ef.id});
                            captureForItemDrag(e, {
                              kind: 'effect-trim-left',
                              id: ef.id,
                              initialX: e.clientX,
                              origStartTime: ef.startTime,
                              origEndTime: ef.endTime,
                            });
                          }}
                          className="w-2 h-full shrink-0 bg-violet-500/50 hover:bg-violet-300 cursor-ew-resize"
                        />
                        <span className="flex-1 min-w-0 px-1 text-[9px] font-medium text-violet-100 truncate">
                          {ef.icon} {ef.name} · {pct}%
                        </span>
                        <div
                          onPointerDown={(e) => {
                            onSelectItem({track: 'effect', id: ef.id});
                            captureForItemDrag(e, {
                              kind: 'effect-trim-right',
                              id: ef.id,
                              initialX: e.clientX,
                              origStartTime: ef.startTime,
                              origEndTime: ef.endTime,
                            });
                          }}
                          className="w-2 h-full shrink-0 bg-violet-500/50 hover:bg-violet-300 cursor-ew-resize"
                        />

                        {isSelected && (
                          <button
                            type="button"
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={(e) => {
                              e.stopPropagation();
                              onDeleteItem({track: 'effect', id: ef.id});
                            }}
                            title="Delete selected effect"
                            aria-label="Delete selected effect"
                            className="absolute top-0.5 right-2.5 z-20 w-4 h-4 rounded-full bg-rose-600 hover:bg-rose-500 text-white flex items-center justify-center shadow"
                          >
                            <X className="w-2.5 h-2.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
