import type {
  AspectRatioPreset,
  AudioAsset,
  AudioSettings,
  BackgroundRemovalConfig,
  BeatSyncAnalysis,
  BuiltInSfxKind,
  MediaAsset,
  MotionTransform,
  OverlayLayerItem,
  TextOverlayItem,
  TimelineAudioClip,
  TimelineEffectItem,
  TimelineVideoClip,
  VideoFilters,
  VideoFitMode,
} from '../types/editor';
import {generateBuiltInSfxAsset} from './soundEffects';

export const DB_NAME = 'jit_video_editor_db';
export const DB_VERSION = 1;
const PROJECT_STORE = 'project';
const BLOB_STORE = 'blobs';
const ACTIVE_PROJECT_KEY = 'active';

export interface PersistedProjectState {
  videoClips: TimelineVideoClip[];
  effectItems: TimelineEffectItem[];
  overlayLayers: OverlayLayerItem[];
  audioClips: TimelineAudioClip[];
  textOverlays: TextOverlayItem[];
  mediaAssets: MediaAsset[];
  audioAssets: AudioAsset[];
  aspectRatio: AspectRatioPreset;
  fitMode: VideoFitMode;
  filters: VideoFilters;
  motionTransform: MotionTransform;
  mainBgRemoval: BackgroundRemovalConfig;
  audioSettings: AudioSettings;
  beatSync: BeatSyncAnalysis | null;
  currentTime: number;
  updatedAt: number;
}

interface StoredBlobRecord {
  key: string;
  blob: Blob;
  updatedAt: number;
}

function isBlobUrl(url: string | null | undefined): url is string {
  return typeof url === 'string' && url.startsWith('blob:');
}

function openProjectDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable in this browser.'));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(PROJECT_STORE)) {
        db.createObjectStore(PROJECT_STORE);
      }
      if (!db.objectStoreNames.contains(BLOB_STORE)) {
        db.createObjectStore(BLOB_STORE, {keyPath: 'key'});
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error('Failed to open IndexedDB.'));
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () =>
      reject(tx.error ?? new Error('IndexedDB transaction failed.'));
    tx.onabort = () =>
      reject(tx.error ?? new Error('IndexedDB transaction aborted.'));
  });
}

function reqPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () =>
      reject(req.error ?? new Error('IndexedDB request failed.'));
  });
}

async function resolveBlobFromUrl(url: string): Promise<Blob | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    return await res.blob();
  } catch {
    return null;
  }
}

export function hasPersistableProjectContent(
  state: Pick<
    PersistedProjectState,
    | 'videoClips'
    | 'effectItems'
    | 'overlayLayers'
    | 'audioClips'
    | 'textOverlays'
    | 'mediaAssets'
    | 'audioAssets'
  >
): boolean {
  return (
    state.videoClips.length > 0 ||
    state.effectItems.length > 0 ||
    state.overlayLayers.length > 0 ||
    state.audioClips.length > 0 ||
    state.textOverlays.length > 0 ||
    state.mediaAssets.length > 0 ||
    state.audioAssets.length > 0
  );
}

export async function saveProjectToIndexedDB(
  state: PersistedProjectState,
  blobCache: Map<string, Blob>
): Promise<void> {
  const referencedSources = new Map<string, string>();

  for (const asset of state.mediaAssets) {
    if (isBlobUrl(asset.url)) {
      referencedSources.set(`media:${asset.id}`, asset.url);
    }
  }

  for (const asset of state.audioAssets) {
    if (isBlobUrl(asset.url)) {
      referencedSources.set(`audio:${asset.id}`, asset.url);
    }
  }

  for (const clip of state.videoClips) {
    if ((clip.kind === 'video' || clip.kind === 'image') && isBlobUrl(clip.url)) {
      const mediaKey = `media:${clip.assetId}`;
      if (!referencedSources.has(mediaKey)) {
        referencedSources.set(mediaKey, clip.url);
      }
    }
  }

  for (const layer of state.overlayLayers) {
    if (layer.kind !== 'sticker' && isBlobUrl(layer.url)) {
      const mediaKey = `media:${layer.assetId}`;
      if (!referencedSources.has(mediaKey)) {
        referencedSources.set(mediaKey, layer.url);
      }
    }
  }

  for (const ac of state.audioClips) {
    if (isBlobUrl(ac.url)) {
      if (ac.assetId.startsWith('sfx-')) {
        const sfxKey = `sfx:${ac.assetId}`;
        if (!referencedSources.has(sfxKey)) {
          referencedSources.set(sfxKey, ac.url);
        }
      } else {
        const audioKey = `audio:${ac.assetId}`;
        if (!referencedSources.has(audioKey)) {
          referencedSources.set(audioKey, ac.url);
        }
      }
    }
  }

  if (
    state.mainBgRemoval.replacementAssetId &&
    isBlobUrl(state.mainBgRemoval.replacementAssetUrl)
  ) {
    referencedSources.set(
      `bg:${state.mainBgRemoval.replacementAssetId}`,
      state.mainBgRemoval.replacementAssetUrl
    );
  }

  // Resolve any uncached blobs before opening the IDB transaction
  const blobsToWrite: StoredBlobRecord[] = [];
  const now = Date.now();

  await Promise.all(
    Array.from(referencedSources.entries()).map(async ([key, url]) => {
      let blob = blobCache.get(key);
      if (!blob) {
        const fetched = await resolveBlobFromUrl(url);
        if (!fetched) return;
        blob = fetched;
        blobCache.set(key, blob);
        blobsToWrite.push({key, blob, updatedAt: now});
      } else {
        blobsToWrite.push({key, blob, updatedAt: now});
      }
    })
  );

  // Prune in-memory cache entries no longer referenced
  for (const existingKey of Array.from(blobCache.keys())) {
    if (!referencedSources.has(existingKey)) {
      blobCache.delete(existingKey);
    }
  }

  const db = await openProjectDb();
  try {
    const tx = db.transaction([PROJECT_STORE, BLOB_STORE], 'readwrite');
    const projectStore = tx.objectStore(PROJECT_STORE);
    const blobStore = tx.objectStore(BLOB_STORE);

    const existingKeys = (await reqPromise(blobStore.getAllKeys())) as string[];

    for (const oldKey of existingKeys) {
      if (!referencedSources.has(String(oldKey))) {
        blobStore.delete(oldKey);
      }
    }

    const existingKeySet = new Set(existingKeys.map(String));
    for (const rec of blobsToWrite) {
      if (!existingKeySet.has(rec.key)) {
        blobStore.put(rec);
      }
    }

    projectStore.put(
      {
        ...state,
        updatedAt: now,
      } satisfies PersistedProjectState,
      ACTIVE_PROJECT_KEY
    );

    await txDone(tx);
  } finally {
    db.close();
  }
}

export async function loadProjectFromIndexedDB(
  blobCache: Map<string, Blob>,
  registerUrl: (url: string) => void
): Promise<PersistedProjectState | null> {
  let db: IDBDatabase | null = null;
  try {
    db = await openProjectDb();
    const tx = db.transaction([PROJECT_STORE, BLOB_STORE], 'readonly');
    const projectStore = tx.objectStore(PROJECT_STORE);
    const blobStore = tx.objectStore(BLOB_STORE);

    const [savedProject, blobRecords] = await Promise.all([
      reqPromise(
        projectStore.get(ACTIVE_PROJECT_KEY)
      ) as Promise<PersistedProjectState | undefined>,
      reqPromise(blobStore.getAll()) as Promise<StoredBlobRecord[]>,
    ]);

    if (!savedProject) {
      return null;
    }

    const restoredUrls = new Map<string, string>();
    for (const rec of blobRecords) {
      if (rec?.key && rec?.blob) {
        blobCache.set(rec.key, rec.blob);
        const freshUrl = URL.createObjectURL(rec.blob);
        registerUrl(freshUrl);
        restoredUrls.set(rec.key, freshUrl);
      }
    }

    const mediaAssets: MediaAsset[] = (savedProject.mediaAssets ?? []).map(
      (asset) => {
        const freshUrl = restoredUrls.get(`media:${asset.id}`);
        return freshUrl ? {...asset, url: freshUrl} : asset;
      }
    );

    const audioAssets: AudioAsset[] = (savedProject.audioAssets ?? []).map(
      (asset) => {
        const freshUrl = restoredUrls.get(`audio:${asset.id}`);
        return freshUrl ? {...asset, url: freshUrl} : asset;
      }
    );

    const videoClips: TimelineVideoClip[] = (savedProject.videoClips ?? []).map(
      (clip) => {
        if (clip.kind === 'freeze') return clip;
        const freshUrl = restoredUrls.get(`media:${clip.assetId}`);
        return freshUrl ? {...clip, url: freshUrl} : clip;
      }
    );

    const overlayLayers: OverlayLayerItem[] = (
      savedProject.overlayLayers ?? []
    ).map((layer) => {
      if (layer.kind === 'sticker' || layer.assetId === 'jit-watermark') {
        return layer;
      }
      const freshUrl = restoredUrls.get(`media:${layer.assetId}`);
      return freshUrl ? {...layer, url: freshUrl} : layer;
    });

    const audioClips: TimelineAudioClip[] = await Promise.all(
      (savedProject.audioClips ?? []).map(async (clip) => {
        if (clip.assetId.startsWith('sfx-')) {
          const restoredSfx = restoredUrls.get(`sfx:${clip.assetId}`);
          if (restoredSfx) {
            return {...clip, url: restoredSfx};
          }
          const kind = clip.assetId.replace('sfx-', '') as BuiltInSfxKind;
          try {
            const generated = await generateBuiltInSfxAsset(kind);
            return {...clip, url: generated.url};
          } catch {
            return clip;
          }
        }
        const freshUrl = restoredUrls.get(`audio:${clip.assetId}`);
        return freshUrl ? {...clip, url: freshUrl} : clip;
      })
    );

    const bgId = savedProject.mainBgRemoval?.replacementAssetId;
    const restoredBgUrl = bgId ? restoredUrls.get(`bg:${bgId}`) : undefined;
    const mainBgRemoval: BackgroundRemovalConfig = {
      ...savedProject.mainBgRemoval,
      replacementAssetUrl:
        restoredBgUrl ?? savedProject.mainBgRemoval?.replacementAssetUrl ?? null,
    };

    return {
      ...savedProject,
      mediaAssets,
      audioAssets,
      videoClips,
      overlayLayers,
      audioClips,
      mainBgRemoval,
    };
  } catch {
    return null;
  } finally {
    db?.close();
  }
}

export async function clearProjectFromIndexedDB(
  blobCache: Map<string, Blob>
): Promise<void> {
  blobCache.clear();
  let db: IDBDatabase | null = null;
  try {
    db = await openProjectDb();
    const tx = db.transaction([PROJECT_STORE, BLOB_STORE], 'readwrite');
    tx.objectStore(PROJECT_STORE).clear();
    tx.objectStore(BLOB_STORE).clear();
    await txDone(tx);
  } finally {
    db?.close();
  }
}
