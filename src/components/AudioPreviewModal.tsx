import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {Check, Music, Pause, Play, Scissors, Volume2, X} from 'lucide-react';
import type {AudioAsset} from '../types/editor';
import {formatTime} from '../utils/formatTime';

export interface AudioPreviewConfirmPayload {
  asset: AudioAsset;
  trimStart: number;
  trimEnd: number;
  volume: number;
  fadeIn: number;
  fadeOut: number;
}

interface AudioPreviewModalProps {
  asset: AudioAsset | null;
  onConfirm: (payload: AudioPreviewConfirmPayload) => void;
  onCancel: () => void;
}

const WAVEFORM_BARS = 72;

function buildFallbackPeaks(seedName: string): number[] {
  let hash = 2166136261;
  for (let i = 0; i < seedName.length; i++) {
    hash ^= seedName.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const bars: number[] = [];
  for (let i = 0; i < WAVEFORM_BARS; i++) {
    hash ^= (i + 1) * 2654435761;
    hash = Math.imul(hash, 1597334677);
    const val = ((hash >>> 0) % 1000) / 1000;
    const envelope = Math.sin(((i + 1) / (WAVEFORM_BARS + 1)) * Math.PI);
    bars.push(Math.max(0.18, Math.min(1, 0.25 + val * 0.55 + envelope * 0.25)));
  }
  return bars;
}

function extractWaveformPeaks(buffer: AudioBuffer): number[] {
  const channel = buffer.getChannelData(0);
  if (!channel || channel.length === 0) {
    return new Array(WAVEFORM_BARS).fill(0.35);
  }
  const step = Math.max(1, Math.floor(channel.length / WAVEFORM_BARS));
  const peaks: number[] = [];
  let maxPeak = 0.001;

  for (let i = 0; i < WAVEFORM_BARS; i++) {
    const start = i * step;
    const end = Math.min(channel.length, start + step);
    let peak = 0;
    const stride = Math.max(1, Math.floor((end - start) / 64));
    for (let j = start; j < end; j += stride) {
      const abs = Math.abs(channel[j]);
      if (abs > peak) peak = abs;
    }
    peaks.push(peak);
    if (peak > maxPeak) maxPeak = peak;
  }

  return peaks.map((p) => Math.max(0.12, Math.min(1, p / maxPeak)));
}

export function AudioPreviewModal({
  asset,
  onConfirm,
  onCancel,
}: AudioPreviewModalProps) {
  const duration = Math.max(0.5, asset?.duration ?? 1);

  const [trimStart, setTrimStart] = useState(0);
  const [trimEnd, setTrimEnd] = useState(duration);
  const [volume, setVolume] = useState(1);
  const [fadeEnabled, setFadeEnabled] = useState(false);
  const [playhead, setPlayhead] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [peaks, setPeaks] = useState<number[]>(() =>
    buildFallbackPeaks(asset?.name ?? 'audio')
  );
  const [decodedDuration, setDecodedDuration] = useState<number>(duration);

  const waveformRef = useRef<HTMLDivElement | null>(null);
  const decodedBufferRef = useRef<AudioBuffer | null>(null);
  const previewCtxRef = useRef<AudioContext | null>(null);
  const previewGainRef = useRef<GainNode | null>(null);
  const previewBufferSrcRef = useRef<AudioBufferSourceNode | null>(null);
  const fallbackAudioElRef = useRef<HTMLAudioElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const playOriginRef = useRef<{
    wallStartMs: number;
    audioStartSec: number;
    endSec: number;
  } | null>(null);
  const isScrubbingRef = useRef(false);

  const stopPlayback = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    playOriginRef.current = null;

    if (previewBufferSrcRef.current) {
      try {
        previewBufferSrcRef.current.onended = null;
        previewBufferSrcRef.current.stop();
        previewBufferSrcRef.current.disconnect();
      } catch {
        // ignore
      }
      previewBufferSrcRef.current = null;
    }
    if (fallbackAudioElRef.current) {
      try {
        fallbackAudioElRef.current.pause();
        fallbackAudioElRef.current.removeAttribute('src');
        fallbackAudioElRef.current.load();
      } catch {
        // ignore
      }
      fallbackAudioElRef.current = null;
    }
    setIsPlaying(false);
  }, []);

  // Reset state and decode waveform peaks whenever asset opens/changes
  useEffect(() => {
    stopPlayback();
    if (!asset) return;

    const initialDur = Math.max(0.5, asset.duration || 1);
    setTrimStart(0);
    setTrimEnd(initialDur);
    setVolume(1);
    setFadeEnabled(false);
    setPlayhead(0);
    setDecodedDuration(initialDur);
    setPeaks(buildFallbackPeaks(asset.name));
    decodedBufferRef.current = null;

    let cancelled = false;
    const controller = new AbortController();

    const loadWaveform = async () => {
      try {
        const res = await fetch(asset.url, {signal: controller.signal});
        if (!res.ok) return;
        const arr = await res.arrayBuffer();
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as {webkitAudioContext: typeof AudioContext})
            .webkitAudioContext;
        const tempCtx = new AudioCtx();
        try {
          const decoded = await tempCtx.decodeAudioData(arr.slice(0));
          if (cancelled) return;
          decodedBufferRef.current = decoded;
          const actualDur = Math.max(0.5, decoded.duration || initialDur);
          setDecodedDuration(actualDur);
          setTrimEnd(actualDur);
          setPeaks(extractWaveformPeaks(decoded));
        } finally {
          await tempCtx.close().catch(() => {});
        }
      } catch {
        // Keep deterministic fallback peaks if fetch/decode fails
      }
    };

    void loadWaveform();

    return () => {
      cancelled = true;
      controller.abort();
      stopPlayback();
    };
  }, [asset, stopPlayback]);

  // Dispose preview AudioContext on unmount
  useEffect(() => {
    return () => {
      stopPlayback();
      if (previewCtxRef.current) {
        void previewCtxRef.current.close().catch(() => {});
        previewCtxRef.current = null;
      }
    };
  }, [stopPlayback]);

  const effectiveDuration = Math.max(0.5, decodedDuration);
  const selectionDuration = Math.max(0.2, trimEnd - trimStart);
  const computedFadeSec = useMemo(() => {
    if (!fadeEnabled) return 0;
    return Number(
      Math.min(1.5, Math.max(0.2, selectionDuration * 0.18)).toFixed(1)
    );
  }, [fadeEnabled, selectionDuration]);

  // Keep live volume updated while playing
  useEffect(() => {
    if (previewGainRef.current && previewCtxRef.current) {
      previewGainRef.current.gain.setTargetAtTime(
        volume,
        previewCtxRef.current.currentTime,
        0.02
      );
    }
    if (fallbackAudioElRef.current) {
      fallbackAudioElRef.current.volume = Math.max(0, Math.min(1, volume));
    }
  }, [volume]);

  const startPlaybackFrom = useCallback(
    async (startSec: number) => {
      if (!asset) return;
      stopPlayback();

      const safeStart = Math.max(
        trimStart,
        Math.min(trimEnd - 0.05, startSec)
      );
      const remaining = Math.max(0.05, trimEnd - safeStart);

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as {webkitAudioContext: typeof AudioContext})
          .webkitAudioContext;
      if (!previewCtxRef.current || previewCtxRef.current.state === 'closed') {
        previewCtxRef.current = new AudioCtx();
      }
      const ctx = previewCtxRef.current;
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }

      const gain = ctx.createGain();
      const now = ctx.currentTime;
      const fadeGain = ctx.createGain();
      gain.gain.setValueAtTime(volume, now);

      // Apply live fade in/out envelope across [trimStart, trimEnd]
      const fadeInDur = computedFadeSec;
      const fadeOutDur = computedFadeSec;
      const elapsedIntoTrim = safeStart - trimStart;
      if (fadeInDur > 0 && elapsedIntoTrim < fadeInDur) {
        const startEnv = Math.max(0, elapsedIntoTrim / fadeInDur);
        fadeGain.gain.setValueAtTime(startEnv, now);
        fadeGain.gain.linearRampToValueAtTime(
          1,
          now + (fadeInDur - elapsedIntoTrim)
        );
      } else {
        fadeGain.gain.setValueAtTime(1, now);
      }
      if (fadeOutDur > 0 && remaining > 0.04) {
        const fadeOutStartOffset = Math.max(0, remaining - fadeOutDur);
        fadeGain.gain.setValueAtTime(1, now + fadeOutStartOffset);
        fadeGain.gain.linearRampToValueAtTime(0, now + remaining);
      }

      fadeGain.connect(gain);
      gain.connect(ctx.destination);
      previewGainRef.current = gain;

      if (decodedBufferRef.current) {
        const src = ctx.createBufferSource();
        src.buffer = decodedBufferRef.current;
        src.connect(fadeGain);
        src.start(now, safeStart, remaining);
        previewBufferSrcRef.current = src;
      } else {
        const el = new Audio(asset.url);
        el.crossOrigin = 'anonymous';
        el.volume = Math.max(0, Math.min(1, volume));
        el.currentTime = safeStart;
        fallbackAudioElRef.current = el;
        void el.play().catch(() => {});
      }

      playOriginRef.current = {
        wallStartMs: performance.now(),
        audioStartSec: safeStart,
        endSec: trimEnd,
      };
      setPlayhead(safeStart);
      setIsPlaying(true);

      const tick = () => {
        const origin = playOriginRef.current;
        if (!origin) return;
        const nextPos =
          origin.audioStartSec + (performance.now() - origin.wallStartMs) / 1000;
        if (nextPos >= origin.endSec) {
          stopPlayback();
          setPlayhead(trimStart);
          return;
        }
        setPlayhead(nextPos);
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    },
    [asset, computedFadeSec, stopPlayback, trimEnd, trimStart, volume]
  );

  const handleTogglePlay = () => {
    if (isPlaying) {
      stopPlayback();
      return;
    }
    const startAt =
      playhead >= trimStart && playhead < trimEnd - 0.08 ? playhead : trimStart;
    void startPlaybackFrom(startAt);
  };

  const seekFromPointer = (clientX: number) => {
    const el = waveformRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const targetSec = Math.max(
      trimStart,
      Math.min(trimEnd - 0.05, ratio * effectiveDuration)
    );
    setPlayhead(targetSec);
    if (isPlaying) {
      void startPlaybackFrom(targetSec);
    }
  };

  const handleWaveformPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    isScrubbingRef.current = true;
    seekFromPointer(e.clientX);
  };

  const handleWaveformPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!isScrubbingRef.current) return;
    seekFromPointer(e.clientX);
  };

  const handleWaveformPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!isScrubbingRef.current) return;
    isScrubbingRef.current = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  if (!asset) return null;

  const trimStartPct = (trimStart / effectiveDuration) * 100;
  const trimEndPct = (trimEnd / effectiveDuration) * 100;
  const playheadPct = Math.max(
    0,
    Math.min(100, (playhead / effectiveDuration) * 100)
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="audio-preview-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-4"
    >
      <div className="w-full max-w-md rounded-xl border border-zinc-800 bg-[#12161E] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-zinc-800 bg-[#0D1016]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-center shrink-0">
              <Music className="w-4 h-4 text-emerald-300" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2
                id="audio-preview-modal-title"
                className="text-sm font-semibold text-zinc-100 leading-tight"
              >
                Preview &amp; Trim Audio
              </h2>
              <p className="text-[11px] text-zinc-400 truncate">
                {asset.name} · Total {formatTime(effectiveDuration)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              stopPlayback();
              onCancel();
            }}
            aria-label="Close audio preview"
            className="p-1.5 rounded-md text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 space-y-4">
          {/* Interactive Waveform + Scrubber */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-zinc-400 flex items-center gap-1">
                <Scissors className="w-3 h-3 text-emerald-400" aria-hidden="true" />
                <span>
                  Selected:{' '}
                  <strong className="font-mono text-emerald-300">
                    {formatTime(selectionDuration)}
                  </strong>
                </span>
              </span>
              <span className="font-mono text-zinc-300">
                {formatTime(playhead)} / {formatTime(trimEnd)}
              </span>
            </div>

            <div
              ref={waveformRef}
              role="slider"
              aria-label="Audio preview waveform scrubber"
              aria-valuemin={0}
              aria-valuemax={Number(effectiveDuration.toFixed(2))}
              aria-valuenow={Number(playhead.toFixed(2))}
              onPointerDown={handleWaveformPointerDown}
              onPointerMove={handleWaveformPointerMove}
              onPointerUp={handleWaveformPointerUp}
              onPointerCancel={handleWaveformPointerUp}
              className="relative h-16 rounded-lg border border-zinc-800 bg-[#0A0D12] px-1.5 flex items-center gap-[2px] cursor-pointer touch-none select-none overflow-hidden"
            >
              {/* Active selection highlight */}
              <div
                className="absolute inset-y-0 bg-emerald-500/12 border-x border-emerald-400/60 pointer-events-none"
                style={{
                  left: `${trimStartPct}%`,
                  width: `${Math.max(0.5, trimEndPct - trimStartPct)}%`,
                }}
              />

              {/* Waveform Bars */}
              {peaks.map((amp, idx) => {
                const barPct = ((idx + 0.5) / peaks.length) * 100;
                const inSelection =
                  barPct >= trimStartPct && barPct <= trimEndPct;
                const isPlayed = inSelection && barPct <= playheadPct;
                return (
                  <div
                    key={idx}
                    className={`flex-1 rounded-full transition-colors pointer-events-none ${
                      isPlayed
                        ? 'bg-emerald-300'
                        : inSelection
                          ? 'bg-emerald-500/70'
                          : 'bg-zinc-700/45'
                    }`}
                    style={{
                      height: `${Math.round(amp * 80)}%`,
                    }}
                  />
                );
              })}

              {/* Playhead Cursor */}
              <div
                className="absolute inset-y-0 w-0.5 bg-white shadow-[0_0_8px_rgba(255,255,255,0.9)] pointer-events-none"
                style={{left: `${playheadPct}%`}}
              />
            </div>

            {/* Play / Pause Preview Control */}
            <div className="flex items-center justify-between pt-1">
              <button
                type="button"
                onClick={handleTogglePlay}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-xs font-semibold transition-colors shadow"
              >
                {isPlaying ? (
                  <>
                    <Pause className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                    <span>Pause Preview</span>
                  </>
                ) : (
                  <>
                    <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                    <span>Play Preview</span>
                  </>
                )}
              </button>

              <span className="text-[10px] font-mono text-zinc-400">
                {formatTime(trimStart)} – {formatTime(trimEnd)}
              </span>
            </div>
          </div>

          {/* Start & End Trim Sliders */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-lg border border-zinc-800/80 bg-[#0D1016] p-3">
            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-zinc-300 font-medium">Start Trim</span>
                <span className="font-mono text-emerald-300">
                  {formatTime(trimStart)}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={Math.max(0, Number((trimEnd - 0.2).toFixed(2)))}
                step={0.05}
                value={trimStart}
                onChange={(e) => {
                  const next = Math.min(trimEnd - 0.2, Number(e.target.value));
                  setTrimStart(next);
                  if (playhead < next) {
                    setPlayhead(next);
                    if (isPlaying) void startPlaybackFrom(next);
                  }
                }}
                aria-label="Start trim time"
                className="w-full accent-emerald-500"
              />
            </div>

            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-zinc-300 font-medium">End Trim</span>
                <span className="font-mono text-emerald-300">
                  {formatTime(trimEnd)}
                </span>
              </div>
              <input
                type="range"
                min={Math.min(
                  effectiveDuration,
                  Number((trimStart + 0.2).toFixed(2))
                )}
                max={Number(effectiveDuration.toFixed(2))}
                step={0.05}
                value={trimEnd}
                onChange={(e) => {
                  const next = Math.max(trimStart + 0.2, Number(e.target.value));
                  setTrimEnd(next);
                  if (playhead > next) {
                    setPlayhead(next);
                    if (isPlaying) stopPlayback();
                  }
                }}
                aria-label="End trim time"
                className="w-full accent-emerald-500"
              />
            </div>
          </div>

          {/* Volume (0-150%) & Fade In / Fade Out Toggle */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-lg border border-zinc-800/80 bg-[#0D1016] p-3 items-center">
            <div>
              <div className="flex items-center justify-between text-[11px] mb-1">
                <span className="text-zinc-300 font-medium inline-flex items-center gap-1">
                  <Volume2 className="w-3.5 h-3.5 text-cyan-400" aria-hidden="true" />
                  <span>Volume</span>
                </span>
                <span className="font-mono text-zinc-200">
                  {Math.round(volume * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1.5}
                step={0.05}
                value={volume}
                onChange={(e) => setVolume(Number(e.target.value))}
                aria-label="Audio preview volume"
                className="w-full accent-cyan-400"
              />
            </div>

            <button
              type="button"
              onClick={() => setFadeEnabled((prev) => !prev)}
              aria-pressed={fadeEnabled}
              className={`h-10 px-3 rounded-lg border flex items-center justify-between text-xs font-medium transition-colors ${
                fadeEnabled
                  ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-200'
                  : 'border-zinc-700 bg-[#12161E] text-zinc-300 hover:border-zinc-600'
              }`}
            >
              <span>Fade In / Fade Out</span>
              <span
                className={`font-mono text-[10px] px-1.5 py-0.5 rounded ${
                  fadeEnabled
                    ? 'bg-emerald-500/25 text-emerald-200'
                    : 'bg-zinc-800 text-zinc-400'
                }`}
              >
                {fadeEnabled ? `${computedFadeSec.toFixed(1)}s ON` : 'OFF'}
              </span>
            </button>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-4 py-3 border-t border-zinc-800 bg-[#0D1016] flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => {
              stopPlayback();
              onCancel();
            }}
            className="px-3.5 py-2 rounded-lg border border-zinc-700 bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-zinc-200 transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              stopPlayback();
              onConfirm({
                asset,
                trimStart,
                trimEnd,
                volume,
                fadeIn: computedFadeSec,
                fadeOut: computedFadeSec,
              });
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-xs font-semibold transition-colors shadow"
          >
            <Check className="w-3.5 h-3.5 stroke-[2.5]" aria-hidden="true" />
            <span>Add to Timeline</span>
          </button>
        </div>
      </div>
    </div>
  );
}
