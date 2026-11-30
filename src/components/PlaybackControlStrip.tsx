import {
  Maximize,
  Minimize,
  Pause,
  Play,
  Redo2,
  SkipBack,
  Undo2,
} from 'lucide-react';
import {formatTime} from '../utils/formatTime';

interface PlaybackControlStripProps {
  currentTime: number;
  totalDuration: number;
  isPlaying: boolean;
  canUndo: boolean;
  canRedo: boolean;
  isFullscreen: boolean;
  onResetToStart: () => void;
  onTogglePlay: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onToggleFullscreen: () => void;
}

export function PlaybackControlStrip({
  currentTime,
  totalDuration,
  isPlaying,
  canUndo,
  canRedo,
  isFullscreen,
  onResetToStart,
  onTogglePlay,
  onUndo,
  onRedo,
  onToggleFullscreen,
}: PlaybackControlStripProps) {
  const hasContent = totalDuration > 0;

  return (
    <div
      role="toolbar"
      aria-label="Playback Controls"
      className="h-10 shrink-0 border-y border-zinc-800/80 bg-[#12151B] px-2.5 sm:px-4 flex items-center justify-between gap-2 select-none"
    >
      {/* Left: Reset to 0:00.0 + Play / Pause */}
      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          disabled={!hasContent}
          onClick={onResetToStart}
          title="Jump to start (0:00.0)"
          aria-label="Reset playhead to start"
          className={`w-8 h-8 rounded-md flex items-center justify-center transition-colors ${
            hasContent
              ? 'text-zinc-300 hover:text-white hover:bg-zinc-800'
              : 'text-zinc-600 cursor-not-allowed'
          }`}
        >
          <SkipBack className="w-4 h-4" aria-hidden="true" />
        </button>

        <button
          type="button"
          disabled={!hasContent}
          onClick={onTogglePlay}
          title={isPlaying ? 'Pause' : 'Play'}
          aria-label={isPlaying ? 'Pause video' : 'Play video'}
          className={`w-8 h-8 rounded-md flex items-center justify-center transition-colors ${
            hasContent
              ? 'bg-blue-600 hover:bg-blue-500 text-white'
              : 'bg-zinc-800/70 text-zinc-600 cursor-not-allowed'
          }`}
        >
          {isPlaying ? (
            <Pause className="w-4 h-4 fill-current" aria-hidden="true" />
          ) : (
            <Play className="w-4 h-4 fill-current ml-0.5" aria-hidden="true" />
          )}
        </button>
      </div>

      {/* Center: Crisp Tabular Timecode */}
      <div className="flex items-center justify-center min-w-0">
        <span className="text-[11px] sm:text-xs font-mono tabular-nums text-zinc-200 whitespace-nowrap">
          {formatTime(currentTime)}
          <span className="text-zinc-500"> / {formatTime(totalDuration)}</span>
        </span>
      </div>

      {/* Right: Undo, Redo, Fullscreen */}
      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          disabled={!canUndo}
          onClick={onUndo}
          title={canUndo ? 'Undo (Ctrl+Z)' : 'Nothing to undo'}
          aria-label="Undo"
          className={`w-8 h-8 rounded-md flex items-center justify-center transition-colors ${
            canUndo
              ? 'text-zinc-200 hover:text-white hover:bg-zinc-800'
              : 'text-zinc-600 cursor-not-allowed'
          }`}
        >
          <Undo2 className="w-4 h-4" aria-hidden="true" />
        </button>

        <button
          type="button"
          disabled={!canRedo}
          onClick={onRedo}
          title={canRedo ? 'Redo (Ctrl+Y)' : 'Nothing to redo'}
          aria-label="Redo"
          className={`w-8 h-8 rounded-md flex items-center justify-center transition-colors ${
            canRedo
              ? 'text-zinc-200 hover:text-white hover:bg-zinc-800'
              : 'text-zinc-600 cursor-not-allowed'
          }`}
        >
          <Redo2 className="w-4 h-4" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={onToggleFullscreen}
          title={isFullscreen ? 'Exit Full Screen' : 'Full Screen'}
          aria-label={isFullscreen ? 'Exit Full Screen' : 'Enter Full Screen'}
          aria-pressed={isFullscreen}
          className={`w-8 h-8 rounded-md flex items-center justify-center transition-colors ${
            isFullscreen
              ? 'text-blue-300 bg-blue-600/20'
              : 'text-zinc-300 hover:text-white hover:bg-zinc-800'
          }`}
        >
          {isFullscreen ? (
            <Minimize className="w-4 h-4" aria-hidden="true" />
          ) : (
            <Maximize className="w-4 h-4" aria-hidden="true" />
          )}
        </button>
      </div>
    </div>
  );
}
