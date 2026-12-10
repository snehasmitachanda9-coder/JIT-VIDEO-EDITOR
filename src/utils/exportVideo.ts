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
import {AudioEffectsGraph} from './audioEffects';
import {clearMaskCache, segmentFrameForExport} from './backgroundRemover';
import {
  ASPECT_RATIO_DIMENSIONS,
  clearRendererScratchPools,
  renderEditorFrame,
  type MediaSourceElement,
} from './canvasRenderer';
import {clearFx34ScratchPools} from './fx34Renderer';
import {preloadStickerImage} from './stickerRenderer';
import {
  computeTotalTimelineDuration,
  computeVideoTimelineSegments,
  getAudioClipDuration,
  getSpeedRampMultiplierAtTime,
  resolveSegmentSourceTime,
  resolveVideoStateAtTime,
} from './timelineMath';

export interface ExportVideoOptions {
  videoClips: TimelineVideoClip[];
  effectItems: TimelineEffectItem[];
  overlayLayers: OverlayLayerItem[];
  audioClips: TimelineAudioClip[];
  textOverlays: TextOverlayItem[];
  aspectRatio: AspectRatioPreset;
  fitMode: VideoFitMode;
  filters: VideoFilters;
  motionTransform: MotionTransform;
  mainBgRemoval: BackgroundRemovalConfig;
  audioSettings: AudioSettings;
  beatTimes?: number[];
  onProgress: (percent: number, phase: string) => void;
  signal: AbortSignal;
}

export interface ExportVideoResult {
  blob: Blob;
  mimeType: string;
  extension: string;
}

function chooseSupportedMimeType(): {mimeType: string; extension: string} {
  const candidates = [
    {mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', extension: 'mp4'},
    {mimeType: 'video/mp4;codecs=avc1,mp4a.40.2', extension: 'mp4'},
    {mimeType: 'video/mp4;codecs=avc1.42E01E', extension: 'mp4'},
    {mimeType: 'video/mp4', extension: 'mp4'},
    {mimeType: 'video/webm;codecs=vp9,opus', extension: 'webm'},
    {mimeType: 'video/webm;codecs=vp8,opus', extension: 'webm'},
    {mimeType: 'video/webm', extension: 'webm'},
  ];

  for (const candidate of candidates) {
    if (
      typeof MediaRecorder !== 'undefined' &&
      MediaRecorder.isTypeSupported(candidate.mimeType)
    ) {
      return candidate;
    }
  }
  return {mimeType: 'video/webm', extension: 'webm'};
}

function createHighBitrateRecorder(
  stream: MediaStream,
  mimeType: string,
  videoBitsPerSecond: number
): MediaRecorder {
  const audioBitsPerSecond = 192_000;
  try {
    return new MediaRecorder(stream, {
      mimeType,
      videoBitsPerSecond,
      audioBitsPerSecond,
    });
  } catch {
    try {
      return new MediaRecorder(stream, {
        mimeType,
        videoBitsPerSecond,
      });
    } catch {
      return new MediaRecorder(stream, {mimeType});
    }
  }
}

function createExportAudioContext(): AudioContext {
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as {webkitAudioContext: typeof AudioContext})
      .webkitAudioContext;
  try {
    return new AudioCtx({sampleRate: 48000});
  } catch {
    return new AudioCtx();
  }
}

async function decodeMediaAudioBuffer(
  audioCtx: AudioContext,
  url: string
): Promise<AudioBuffer | null> {
  try {
    const response = await fetch(url);
    if (!response.ok) return null;
    const arrayBuffer = await response.arrayBuffer();
    if (arrayBuffer.byteLength === 0) return null;
    return await audioCtx.decodeAudioData(arrayBuffer.slice(0));
  } catch {
    return null;
  }
}

function waitForImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load image for export.'));
    img.src = url;
  });
}

function waitForMediaReady(media: HTMLMediaElement): Promise<void> {
  return new Promise((resolve) => {
    if (media.readyState >= 2 || media.error) {
      resolve();
      return;
    }
    const finish = () => {
      media.removeEventListener('canplay', finish);
      media.removeEventListener('loadeddata', finish);
      media.removeEventListener('error', finish);
      window.clearTimeout(timer);
      resolve();
    };
    const timer = window.setTimeout(finish, 4000);
    media.addEventListener('canplay', finish, {once: true});
    media.addEventListener('loadeddata', finish, {once: true});
    media.addEventListener('error', finish, {once: true});
  });
}

function seekMedia(media: HTMLMediaElement, targetTime: number): Promise<void> {
  return new Promise((resolve) => {
    if (media.error) {
      resolve();
      return;
    }
    const maxDur =
      Number.isFinite(media.duration) && media.duration > 0
        ? Math.max(0, media.duration - 0.005)
        : Number.MAX_SAFE_INTEGER;
    const safeTarget = Math.max(0, Math.min(maxDur, targetTime));
    if (
      Math.abs(media.currentTime - safeTarget) < 0.005 &&
      media.readyState >= 2
    ) {
      resolve();
      return;
    }

    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      media.removeEventListener('seeked', finish);
      media.removeEventListener('error', finish);
      window.clearTimeout(timer);
      resolve();
    };

    const timer = window.setTimeout(finish, 1200);
    media.addEventListener('seeked', finish, {once: true});
    media.addEventListener('error', finish, {once: true});
    try {
      media.currentTime = safeTarget;
    } catch {
      finish();
    }
  });
}

interface ActiveBufferTrack {
  source: AudioBufferSourceNode;
  gain: GainNode;
  clipId: string;
  startCtxTime: number;
  startOffsetSec: number;
  lastRate: number;
}

export async function exportEditedVideo(
  options: ExportVideoOptions
): Promise<ExportVideoResult> {
  const {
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
    beatTimes = [],
    onProgress,
    signal,
  } = options;

  const totalDuration = computeTotalTimelineDuration(
    videoClips,
    overlayLayers,
    audioClips,
    textOverlays,
    audioSettings.playbackSpeed,
    effectItems
  );

  if (
    totalDuration <= 0 ||
    (videoClips.length === 0 && overlayLayers.length === 0)
  ) {
    throw new Error(
      'Add at least one video clip or overlay layer before exporting.'
    );
  }

  const segments = computeVideoTimelineSegments(
    videoClips,
    audioSettings.playbackSpeed,
    effectItems
  );
  const dims = ASPECT_RATIO_DIMENSIONS[aspectRatio];
  const maxDim = Math.max(dims.width, dims.height);
  const videoBitsPerSecond = maxDim >= 1080 ? 8_000_000 : 5_000_000;
  const qualityLabel = maxDim >= 1080 ? '1080p Full HD' : '720p HD';

  const canvas = document.createElement('canvas');
  canvas.width = dims.width;
  canvas.height = dims.height;
  const ctx = canvas.getContext('2d', {alpha: false});
  if (!ctx) {
    throw new Error('Canvas 2D context is unavailable.');
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  onProgress(
    2,
    `Loading media assets for ${dims.width}×${dims.height} 30fps HD render...`
  );
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready.catch(() => undefined);
  }

  const audioCtx = createExportAudioContext();
  const destination = audioCtx.createMediaStreamDestination();
  const audioFx = new AudioEffectsGraph(audioCtx, destination);
  audioFx.updateVolumes({
    videoVolume: audioSettings.videoVolume,
    videoMuted: audioSettings.videoMuted,
    musicVolume: audioSettings.musicVolume,
    musicMuted: audioSettings.musicMuted,
    voiceoverVolume: audioSettings.voiceoverVolume,
    voiceoverMuted: audioSettings.voiceoverMuted,
  });
  audioFx.updateEffects(audioSettings.effects);

  // Keep video elements muted so frame-accurate seeking never produces audio crackles
  // or speaker double-routing; clip audio is decoded & mixed cleanly via 48kHz PCM buffers.
  const mainVideoEl = document.createElement('video');
  mainVideoEl.crossOrigin = 'anonymous';
  mainVideoEl.playsInline = true;
  mainVideoEl.preload = 'auto';
  mainVideoEl.muted = true;

  const outgoingVideoEl = document.createElement('video');
  outgoingVideoEl.crossOrigin = 'anonymous';
  outgoingVideoEl.playsInline = true;
  outgoingVideoEl.preload = 'auto';
  outgoingVideoEl.muted = true;

  // Pre-decode unique audio buffers for video clips and audio clips at 48kHz
  const uniqueAudioUrls = new Set<string>();
  for (const clip of videoClips) {
    if (clip.kind === 'video' && !clip.reversed) {
      uniqueAudioUrls.add(clip.url);
    }
  }
  for (const ac of audioClips) {
    uniqueAudioUrls.add(ac.url);
  }

  const decodedBufferMap = new Map<string, AudioBuffer | null>();
  await Promise.all(
    Array.from(uniqueAudioUrls).map(async (url) => {
      const buf = await decodeMediaAudioBuffer(audioCtx, url);
      decodedBufferMap.set(url, buf);
    })
  );

  // Preload freeze frame & photo images on main video track
  const freezeImageMap = new Map<string, HTMLImageElement>();
  for (const clip of videoClips) {
    if (clip.kind === 'freeze' || clip.kind === 'image') {
      try {
        const img = await waitForImage(clip.url);
        freezeImageMap.set(clip.id, img);
      } catch {
        // skip
      }
    }
  }

  // Fallback <audio> elements only for audioClips that failed decodeAudioData
  const fallbackAudioElements = new Map<
    string,
    {el: HTMLAudioElement; gainNode: GainNode}
  >();
  for (const ac of audioClips) {
    if (decodedBufferMap.get(ac.url)) continue;
    const el = document.createElement('audio');
    el.crossOrigin = 'anonymous';
    el.preload = 'auto';
    el.muted = false;
    el.volume = 1;
    el.src = ac.url;
    await waitForMediaReady(el);
    const srcNode = audioCtx.createMediaElementSource(el);
    const clipGain = audioCtx.createGain();
    clipGain.gain.value = Math.max(0, Math.min(1.5, ac.volume ?? 1));
    srcNode.connect(clipGain);
    clipGain.connect(
      ac.isVoiceover ? audioFx.voiceoverInputGain : audioFx.musicInputGain
    );
    fallbackAudioElements.set(ac.id, {el, gainNode: clipGain});
  }

  // Optional custom BG replacement asset element
  let bgReplacementEl: MediaSourceElement | null = null;
  if (
    mainBgRemoval.mode !== 'none' &&
    mainBgRemoval.replacementAssetUrl &&
    (mainBgRemoval.replacementType === 'image' ||
      mainBgRemoval.replacementType === 'video')
  ) {
    if (mainBgRemoval.replacementType === 'image') {
      bgReplacementEl = await waitForImage(
        mainBgRemoval.replacementAssetUrl
      ).catch(() => null);
    } else {
      const bgVid = document.createElement('video');
      bgVid.crossOrigin = 'anonymous';
      bgVid.playsInline = true;
      bgVid.loop = true;
      bgVid.muted = true;
      bgVid.src = mainBgRemoval.replacementAssetUrl;
      await waitForMediaReady(bgVid);
      bgReplacementEl = bgVid;
    }
  }

  // Preload overlay image, sticker & video elements
  const overlayElementsMap = new Map<string, MediaSourceElement>();
  const overlayVideoElements: HTMLVideoElement[] = [];

  for (const layer of overlayLayers) {
    if (layer.kind === 'sticker' && layer.stickerKind) {
      const img = await preloadStickerImage(layer.stickerKind);
      overlayElementsMap.set(layer.id, img);
    } else if (layer.kind === 'image') {
      try {
        const img = await waitForImage(layer.url);
        overlayElementsMap.set(layer.id, img);
      } catch {
        // skip
      }
    } else {
      const vid = document.createElement('video');
      vid.crossOrigin = 'anonymous';
      vid.playsInline = true;
      vid.muted = true;
      vid.preload = 'auto';
      vid.src = layer.url;
      await waitForMediaReady(vid);
      overlayElementsMap.set(layer.id, vid);
      overlayVideoElements.push(vid);
    }
  }

  const canvasStream = canvas.captureStream(30);
  const combinedStream = new MediaStream([
    ...canvasStream.getVideoTracks(),
    ...destination.stream.getAudioTracks(),
  ]);

  const {mimeType, extension} = chooseSupportedMimeType();
  const recorder = createHighBitrateRecorder(
    combinedStream,
    mimeType,
    videoBitsPerSecond
  );

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (event) => {
    if (event.data && event.data.size > 0) {
      chunks.push(event.data);
    }
  };

  let activeVideoTrack: ActiveBufferTrack | null = null;
  const activeAudioTracks = new Map<string, ActiveBufferTrack>();

  const stopBufferTrack = (track: ActiveBufferTrack | null) => {
    if (!track) return;
    try {
      const now = audioCtx.currentTime;
      track.gain.gain.cancelScheduledValues(now);
      track.gain.gain.setTargetAtTime(0, now, 0.002);
      track.source.stop(now + 0.015);
    } catch {
      try {
        track.source.stop();
      } catch {
        // ignore
      }
    }
  };

  const cleanup = () => {
    stopBufferTrack(activeVideoTrack);
    activeVideoTrack = null;
    activeAudioTracks.forEach((t) => stopBufferTrack(t));
    activeAudioTracks.clear();

    [mainVideoEl, outgoingVideoEl, ...overlayVideoElements].forEach((v) => {
      try {
        v.pause();
        v.removeAttribute('src');
        v.load();
      } catch {
        // ignore
      }
    });
    fallbackAudioElements.forEach(({el: a}) => {
      try {
        a.pause();
        a.removeAttribute('src');
        a.load();
      } catch {
        // ignore
      }
    });
    if (bgReplacementEl instanceof HTMLVideoElement) {
      try {
        bgReplacementEl.pause();
        bgReplacementEl.removeAttribute('src');
        bgReplacementEl.load();
      } catch {
        // ignore
      }
    }
    combinedStream.getTracks().forEach((t) => t.stop());
    void audioCtx.close().catch(() => {});
    clearRendererScratchPools();
    clearFx34ScratchPools();
    clearMaskCache();
    canvas.width = 0;
    canvas.height = 0;
  };

  try {
    if (audioCtx.state === 'suspended') {
      await audioCtx.resume();
    }

    const recorderStopped = new Promise<Blob>((resolve, reject) => {
      recorder.onstop = () => resolve(new Blob(chunks, {type: mimeType}));
      recorder.onerror = () =>
        reject(new Error('MediaRecorder failed during export.'));
    });

    recorder.start(200);
    onProgress(5, `Rendering ${qualityLabel} Video... (5%)`);

    const fps = 30;
    const frameIntervalMs = 1000 / fps;
    let currentTimelineTime = 0;
    let frameIndex = 0;
    let activeMainClipUrl: string | null = null;
    let activeOutgoingUrl: string | null = null;
    const renderLoopStartMs = performance.now();

    if (bgReplacementEl instanceof HTMLVideoElement) {
      void bgReplacementEl.play().catch(() => {});
    }

    while (currentTimelineTime <= totalDuration) {
      if (signal.aborted) {
        throw new Error('Export cancelled.');
      }

      const videoState = resolveVideoStateAtTime(segments, currentTimelineTime);
      const seg = videoState.primary;
      const outSeg = videoState.outgoing;

      const effectiveRate = Math.max(
        0.25,
        Math.min(
          4,
          audioSettings.playbackSpeed *
            getSpeedRampMultiplierAtTime(effectItems, currentTimelineTime)
        )
      );

      let primarySource: MediaSourceElement | null = null;
      let expectedMainSrcTime = 0;
      if (seg) {
        if (seg.clip.kind === 'freeze' || seg.clip.kind === 'image') {
          primarySource = freezeImageMap.get(seg.clip.id) ?? null;
          if (!mainVideoEl.paused) mainVideoEl.pause();
        } else {
          expectedMainSrcTime = resolveSegmentSourceTime(
            seg,
            currentTimelineTime,
            audioSettings.playbackSpeed,
            effectItems
          );

          if (
            activeMainClipUrl !== seg.clip.url ||
            mainVideoEl.error !== null ||
            mainVideoEl.networkState === HTMLMediaElement.NETWORK_NO_SOURCE
          ) {
            activeMainClipUrl = seg.clip.url;
            mainVideoEl.src = seg.clip.url;
            mainVideoEl.load();
            await waitForMediaReady(mainVideoEl);
          }
          if (!mainVideoEl.paused) mainVideoEl.pause();
          await seekMedia(mainVideoEl, expectedMainSrcTime);
          primarySource = mainVideoEl;
        }
      } else if (!mainVideoEl.paused) {
        mainVideoEl.pause();
      }

      // Sync primary video segment PCM audio buffer smoothly without seek pops
      const shouldPlayVideoAudio =
        seg &&
        seg.clip.kind === 'video' &&
        !seg.clip.reversed &&
        !audioSettings.videoMuted &&
        decodedBufferMap.get(seg.clip.url);

      if (shouldPlayVideoAudio && seg) {
        const audioBuf = decodedBufferMap.get(seg.clip.url)!;
        const needStart =
          !activeVideoTrack || activeVideoTrack.clipId !== seg.clip.id;
        const estimatedBufPos = activeVideoTrack
          ? activeVideoTrack.startOffsetSec +
            (audioCtx.currentTime - activeVideoTrack.startCtxTime) *
              activeVideoTrack.lastRate
          : 0;
        const audioDrift = activeVideoTrack
          ? Math.abs(estimatedBufPos - expectedMainSrcTime)
          : 0;

        if (needStart || audioDrift > 0.3) {
          stopBufferTrack(activeVideoTrack);
          activeVideoTrack = null;
          const offset = Math.max(
            0,
            Math.min(audioBuf.duration - 0.02, expectedMainSrcTime)
          );
          if (offset < audioBuf.duration - 0.02) {
            const src = audioCtx.createBufferSource();
            src.buffer = audioBuf;
            src.playbackRate.value = effectiveRate;
            const gain = audioCtx.createGain();
            const now = audioCtx.currentTime;
            gain.gain.setValueAtTime(0, now);
            gain.gain.linearRampToValueAtTime(1, now + 0.008);
            src.connect(gain);
            gain.connect(audioFx.videoInputGain);
            src.start(now, offset);
            activeVideoTrack = {
              source: src,
              gain,
              clipId: seg.clip.id,
              startCtxTime: now,
              startOffsetSec: offset,
              lastRate: effectiveRate,
            };
          }
        } else if (
          activeVideoTrack &&
          Math.abs(activeVideoTrack.lastRate - effectiveRate) > 0.015
        ) {
          activeVideoTrack.source.playbackRate.setTargetAtTime(
            effectiveRate,
            audioCtx.currentTime,
            0.015
          );
          activeVideoTrack.lastRate = effectiveRate;
        }
      } else if (activeVideoTrack) {
        stopBufferTrack(activeVideoTrack);
        activeVideoTrack = null;
      }

      let outgoingSource: MediaSourceElement | null = null;
      if (outSeg) {
        if (outSeg.clip.kind === 'freeze' || outSeg.clip.kind === 'image') {
          outgoingSource = freezeImageMap.get(outSeg.clip.id) ?? null;
          if (!outgoingVideoEl.paused) outgoingVideoEl.pause();
        } else {
          const expectedOutTime = resolveSegmentSourceTime(
            outSeg,
            currentTimelineTime,
            audioSettings.playbackSpeed,
            effectItems
          );

          if (activeOutgoingUrl !== outSeg.clip.url) {
            activeOutgoingUrl = outSeg.clip.url;
            outgoingVideoEl.src = outSeg.clip.url;
            outgoingVideoEl.load();
            await waitForMediaReady(outgoingVideoEl);
          }
          if (!outgoingVideoEl.paused) outgoingVideoEl.pause();
          await seekMedia(outgoingVideoEl, expectedOutTime);
          outgoingSource = outgoingVideoEl;
        }
      } else if (!outgoingVideoEl.paused) {
        outgoingVideoEl.pause();
      }

      // Sync overlay videos deterministically
      for (const layer of overlayLayers) {
        if (layer.kind !== 'video') continue;
        const vid = overlayElementsMap.get(layer.id);
        if (!(vid instanceof HTMLVideoElement)) continue;

        const isActive =
          currentTimelineTime >= layer.startTime &&
          currentTimelineTime <= layer.endTime;
        if (isActive) {
          const targetOverlayTime =
            layer.sourceTrimStart + (currentTimelineTime - layer.startTime);
          const safeTime =
            layer.sourceDuration > 0
              ? targetOverlayTime % layer.sourceDuration
              : targetOverlayTime;
          if (!vid.paused) vid.pause();
          await seekMedia(vid, safeTime);
        } else if (!vid.paused) {
          vid.pause();
        }
      }

      // Sync all active audio, SFX & voiceover clips with Fade In/Out + Auto-Ducking
      let voiceoverActiveNow = false;
      for (const ac of audioClips) {
        const dur = getAudioClipDuration(ac);
        const active =
          currentTimelineTime >= ac.startTime &&
          currentTimelineTime < ac.startTime + dur;
        const decodedBuf = decodedBufferMap.get(ac.url);
        const fallbackEntry = fallbackAudioElements.get(ac.id);

        if (active) {
          if (ac.isVoiceover && !audioSettings.voiceoverMuted) {
            voiceoverActiveNow = true;
          }
          const elapsed = Math.max(0, currentTimelineTime - ac.startTime);
          const remaining = Math.max(0, dur - elapsed);
          const fadeIn = Math.max(0, Math.min(5, ac.fadeIn ?? 0));
          const fadeOut = Math.max(0, Math.min(5, ac.fadeOut ?? 0));
          let env = 1;
          if (fadeIn > 0 && elapsed < fadeIn) env *= elapsed / fadeIn;
          if (fadeOut > 0 && remaining < fadeOut) env *= remaining / fadeOut;
          const baseVol = Math.max(0, Math.min(1.5, ac.volume ?? 1));
          const targetClipGain = baseVol * Math.max(0, Math.min(1, env));
          const targetAudioTime = ac.trimStart + elapsed;

          if (decodedBuf) {
            let track = activeAudioTracks.get(ac.id) ?? null;
            const estPos = track
              ? track.startOffsetSec +
                (audioCtx.currentTime - track.startCtxTime)
              : 0;
            const drift = track ? Math.abs(estPos - targetAudioTime) : 0;

            if (!track || drift > 0.3) {
              if (track) stopBufferTrack(track);
              const offset = Math.max(
                0,
                Math.min(decodedBuf.duration - 0.02, targetAudioTime)
              );
              if (offset < decodedBuf.duration - 0.02) {
                const src = audioCtx.createBufferSource();
                src.buffer = decodedBuf;
                const gain = audioCtx.createGain();
                const now = audioCtx.currentTime;
                gain.gain.setValueAtTime(0, now);
                gain.gain.linearRampToValueAtTime(targetClipGain, now + 0.008);
                src.connect(gain);
                gain.connect(
                  ac.isVoiceover
                    ? audioFx.voiceoverInputGain
                    : audioFx.musicInputGain
                );
                src.start(now, offset);
                track = {
                  source: src,
                  gain,
                  clipId: ac.id,
                  startCtxTime: now,
                  startOffsetSec: offset,
                  lastRate: 1,
                };
                activeAudioTracks.set(ac.id, track);
              }
            } else {
              track.gain.gain.setTargetAtTime(
                targetClipGain,
                audioCtx.currentTime,
                0.012
              );
            }
          } else if (fallbackEntry) {
            const {el, gainNode} = fallbackEntry;
            gainNode.gain.setTargetAtTime(
              targetClipGain,
              audioCtx.currentTime,
              0.015
            );
            if (Math.abs(el.currentTime - targetAudioTime) > 0.22) {
              try {
                el.currentTime = targetAudioTime;
              } catch {
                // ignore
              }
            }
            if (el.paused && !el.ended) {
              void el.play().catch(() => {});
            }
          }
        } else {
          const track = activeAudioTracks.get(ac.id);
          if (track) {
            stopBufferTrack(track);
            activeAudioTracks.delete(ac.id);
          }
          if (fallbackEntry && !fallbackEntry.el.paused) {
            fallbackEntry.el.pause();
          }
        }
      }

      const duckMusicMult =
        audioSettings.autoDuckingEnabled && voiceoverActiveNow ? 0.25 : 1;
      const duckVideoMult =
        audioSettings.autoDuckingEnabled && voiceoverActiveNow ? 0.45 : 1;
      audioFx.updateVolumes({
        videoVolume: audioSettings.videoVolume * duckVideoMult,
        videoMuted: audioSettings.videoMuted,
        musicVolume: audioSettings.musicVolume * duckMusicMult,
        musicMuted: audioSettings.musicMuted,
        voiceoverVolume: audioSettings.voiceoverVolume,
        voiceoverMuted: audioSettings.voiceoverMuted,
      });

      let mainMask: HTMLCanvasElement | null | undefined = undefined;
      if (primarySource && mainBgRemoval.mode === 'ai-person') {
        mainMask = await segmentFrameForExport('main', primarySource);
      }

      const overlayMasks = new Map<string, HTMLCanvasElement | null>();
      for (const layer of overlayLayers) {
        if (
          layer.bgRemoval.mode === 'ai-person' &&
          currentTimelineTime >= layer.startTime &&
          currentTimelineTime <= layer.endTime
        ) {
          const el = overlayElementsMap.get(layer.id);
          if (el) {
            const m = await segmentFrameForExport(`overlay-${layer.id}`, el);
            overlayMasks.set(layer.id, m);
          }
        }
      }

      const primaryClipProgress =
        seg && seg.effectiveDuration > 0
          ? (currentTimelineTime - seg.timelineStart) / seg.effectiveDuration
          : 0;
      const outgoingClipProgress =
        outSeg && outSeg.effectiveDuration > 0
          ? (currentTimelineTime - outSeg.timelineStart) /
            outSeg.effectiveDuration
          : 1;

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';

      const primaryClipFilters = seg?.clip.filters ?? filters;
      const outgoingClipFilters = outSeg?.clip.filters ?? filters;
      const primaryClipMotion: MotionTransform = seg
        ? {
            ...motionTransform,
            rotate: seg.clip.rotate ?? motionTransform.rotate,
            flipH: seg.clip.flipH ?? motionTransform.flipH,
            flipV: seg.clip.flipV ?? motionTransform.flipV,
          }
        : motionTransform;
      const outgoingClipMotion: MotionTransform = outSeg
        ? {
            ...motionTransform,
            rotate: outSeg.clip.rotate ?? motionTransform.rotate,
            flipH: outSeg.clip.flipH ?? motionTransform.flipH,
            flipV: outSeg.clip.flipV ?? motionTransform.flipV,
          }
        : motionTransform;

      try {
        renderEditorFrame({
          ctx,
          canvasWidth: dims.width,
          canvasHeight: dims.height,
          primarySource,
          primaryClipProgress,
          outgoingSource,
          outgoingClipProgress,
          transition: videoState.transition,
          transitionProgress: videoState.transitionProgress,
          fitMode,
          filters,
          primaryClipFilters,
          outgoingClipFilters,
          motionTransform,
          primaryClipMotion,
          outgoingClipMotion,
          mainBgRemoval,
          mainBgReplacementEl: bgReplacementEl,
          precomputedMainMask: mainMask,
          effectItems,
          beatTimes,
          overlayLayers,
          overlayElementsMap,
          precomputedOverlayMasks: overlayMasks,
          textOverlays,
          currentTime: currentTimelineTime,
          showSelectionBox: false,
          isExport: true,
        });
      } catch {
        // Maintain last frame if a single effect frame errors cleanly
      }

      const pct = Math.min(
        98,
        Math.max(5, Math.round((currentTimelineTime / totalDuration) * 93) + 5)
      );
      onProgress(pct, `Rendering ${qualityLabel} Video... (${pct}%)`);

      if (currentTimelineTime >= totalDuration) {
        await new Promise((r) => setTimeout(r, 50));
        break;
      }

      frameIndex += 1;
      const targetNextWallMs = renderLoopStartMs + frameIndex * frameIntervalMs;
      const waitMs = targetNextWallMs - performance.now();
      if (waitMs > 1) {
        await new Promise((r) => setTimeout(r, waitMs));
      } else {
        await new Promise((r) => setTimeout(r, 0));
      }

      const nextTime = frameIndex / fps;
      currentTimelineTime =
        currentTimelineTime < totalDuration && nextTime > totalDuration
          ? totalDuration
          : nextTime;
    }

    if (signal.aborted) {
      if (recorder.state !== 'inactive') recorder.stop();
      throw new Error('Export cancelled.');
    }

    onProgress(99, `Finalizing ${qualityLabel} video file...`);
    stopBufferTrack(activeVideoTrack);
    activeVideoTrack = null;
    activeAudioTracks.forEach((t) => stopBufferTrack(t));
    activeAudioTracks.clear();
    mainVideoEl.pause();
    outgoingVideoEl.pause();
    fallbackAudioElements.forEach(({el: a}) => {
      if (!a.paused) a.pause();
    });
    if (recorder.state !== 'inactive') recorder.stop();

    const blob = await recorderStopped;
    onProgress(100, `${qualityLabel} Export complete!`);
    return {blob, mimeType, extension};
  } finally {
    cleanup();
  }
}
