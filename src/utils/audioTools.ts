export function encodeAudioBufferToWavBlob(
  audioBuffer: AudioBuffer,
  startSec = 0,
  endSec = audioBuffer.duration
): Blob {
  const sampleRate = audioBuffer.sampleRate;
  const numChannels = Math.min(2, Math.max(1, audioBuffer.numberOfChannels));
  const safeStart = Math.max(0, Math.min(audioBuffer.duration, startSec));
  const safeEnd = Math.max(safeStart + 0.05, Math.min(audioBuffer.duration, endSec));
  const startSample = Math.floor(safeStart * sampleRate);
  const endSample = Math.min(audioBuffer.length, Math.ceil(safeEnd * sampleRate));
  const frameCount = Math.max(1, endSample - startSample);

  const bytesPerSample = 2; // 16-bit PCM
  const dataByteLength = frameCount * numChannels * bytesPerSample;
  const buffer = new ArrayBuffer(44 + dataByteLength);
  const view = new DataView(buffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + dataByteLength, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * bytesPerSample, true);
  view.setUint16(32, numChannels * bytesPerSample, true);
  view.setUint16(34, 16, true);
  writeString(36, 'data');
  view.setUint32(40, dataByteLength, true);

  const channels: Float32Array[] = [];
  for (let ch = 0; ch < numChannels; ch++) {
    channels.push(audioBuffer.getChannelData(ch));
  }

  let offset = 44;
  for (let i = 0; i < frameCount; i++) {
    const idx = startSample + i;
    for (let ch = 0; ch < numChannels; ch++) {
      const sample = Math.max(-1, Math.min(1, channels[ch][idx] ?? 0));
      view.setInt16(
        offset,
        sample < 0 ? sample * 0x8000 : sample * 0x7fff,
        true
      );
      offset += 2;
    }
  }

  return new Blob([buffer], {type: 'audio/wav'});
}

export async function extractAudioWavFromVideoUrl(
  videoUrl: string,
  trimStart: number,
  trimEnd: number
): Promise<{blob: Blob; duration: number}> {
  const response = await fetch(videoUrl);
  const arrayBuffer = await response.arrayBuffer();

  const AudioCtxCtor =
    window.AudioContext ||
    (window as unknown as {webkitAudioContext: typeof AudioContext})
      .webkitAudioContext;
  const ctx = new AudioCtxCtor();
  try {
    const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
    if (!decoded || decoded.numberOfChannels === 0 || decoded.duration <= 0) {
      throw new Error('No audio track found inside this video clip.');
    }
    const safeStart = Math.max(0, Math.min(decoded.duration - 0.05, trimStart));
    const safeEnd = Math.max(
      safeStart + 0.05,
      Math.min(decoded.duration, trimEnd)
    );
    const wavBlob = encodeAudioBufferToWavBlob(decoded, safeStart, safeEnd);
    return {
      blob: wavBlob,
      duration: Math.max(0.1, safeEnd - safeStart),
    };
  } finally {
    await ctx.close().catch(() => {});
  }
}
