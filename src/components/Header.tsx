import {
  CheckCircle2,
  Download,
  Film,
  Loader2,
  Maximize,
  Minimize,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import type {ViewportLayoutMode} from '../hooks/useViewportMode';
import {JIT_LOGO_URL} from '../utils/effectCatalog';
import {PWAInstallButton} from './PWAInstallButton';

export type ProjectSaveStatus = 'idle' | 'saving' | 'saved' | 'error';

interface HeaderProps {
  canExport: boolean;
  isExporting: boolean;
  onExportClick: () => void;
  layoutMode: ViewportLayoutMode;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  landscapeDrawer?: 'none' | 'media' | 'tools';
  onToggleLandscapeDrawer?: (drawer: 'media' | 'tools') => void;
  saveStatus: ProjectSaveStatus;
  hasProjectData: boolean;
  onRequestDeleteProject: () => void;
}

export function Header({
  canExport,
  isExporting,
  onExportClick,
  layoutMode,
  isFullscreen,
  onToggleFullscreen,
  landscapeDrawer = 'none',
  onToggleLandscapeDrawer,
  saveStatus,
  hasProjectData,
  onRequestDeleteProject,
}: HeaderProps) {
  const disabled = !canExport || isExporting;
  const isPortrait = layoutMode === 'mobile-portrait';
  const isLandscape = layoutMode === 'mobile-landscape';

  const saveBadge =
    saveStatus === 'saving' ? (
      <span
        role="status"
        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/10 border border-amber-500/30 text-[10px] sm:text-[11px] font-medium text-amber-300 whitespace-nowrap shrink-0"
      >
        <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
        <span>Saving...</span>
      </span>
    ) : saveStatus === 'saved' ? (
      <span
        role="status"
        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-[10px] sm:text-[11px] font-medium text-emerald-300 whitespace-nowrap shrink-0"
      >
        <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
        <span>{isPortrait || isLandscape ? 'Saved' : 'Saved to Device'}</span>
      </span>
    ) : saveStatus === 'error' ? (
      <span
        role="status"
        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-500/10 border border-rose-500/30 text-[10px] sm:text-[11px] font-medium text-rose-300 whitespace-nowrap shrink-0"
      >
        <span>Save Error</span>
      </span>
    ) : null;

  return (
    <header
      className={`shrink-0 border-b border-zinc-800/80 bg-[#12151B] flex items-center justify-between gap-2 ${
        isPortrait
          ? 'h-[44px] px-2.5'
          : isLandscape
            ? 'h-10 px-3'
            : 'h-14 px-5 gap-4'
      }`}
    >
      {/* Left: Official JIT Logo + Title + Save Badge */}
      <div className="flex items-center gap-2 min-w-0 shrink">
        <div
          className={`rounded-lg bg-white p-0.5 border border-zinc-700/70 shadow-sm overflow-hidden flex items-center justify-center shrink-0 ${
            isPortrait || isLandscape ? 'w-7 h-7' : 'w-8 h-8'
          }`}
        >
          <img
            src={JIT_LOGO_URL}
            alt="JIT - Jharna Institute of Technology"
            className="w-full h-full object-contain"
          />
        </div>
        <h1
          className={`font-semibold tracking-tight text-zinc-100 truncate ${
            isPortrait
              ? 'text-xs sm:text-sm'
              : isLandscape
                ? 'text-xs'
                : 'text-base whitespace-nowrap'
          }`}
        >
          JIT Video Editor
        </h1>
        {saveBadge}
      </div>

      {/* Right: Landscape Drawers + Delete Project + PWA Install + Full Screen + Export */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        {isLandscape && onToggleLandscapeDrawer && (
          <>
            <button
              type="button"
              onClick={() => onToggleLandscapeDrawer('media')}
              aria-pressed={landscapeDrawer === 'media'}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-medium transition-colors whitespace-nowrap ${
                landscapeDrawer === 'media'
                  ? 'border-blue-500 bg-blue-600/20 text-blue-200'
                  : 'border-zinc-700/80 bg-[#0D1015] text-zinc-200 hover:bg-zinc-800'
              }`}
            >
              <Film className="w-3 h-3" aria-hidden="true" />
              <span>Media</span>
            </button>
            <button
              type="button"
              onClick={() => onToggleLandscapeDrawer('tools')}
              aria-pressed={landscapeDrawer === 'tools'}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-medium transition-colors whitespace-nowrap ${
                landscapeDrawer === 'tools'
                  ? 'border-blue-500 bg-blue-600/20 text-blue-200'
                  : 'border-zinc-700/80 bg-[#0D1015] text-zinc-200 hover:bg-zinc-800'
              }`}
            >
              <SlidersHorizontal className="w-3 h-3" aria-hidden="true" />
              <span>Tools</span>
            </button>
          </>
        )}

        {(hasProjectData || saveStatus === 'saved') && (
          <button
            type="button"
            disabled={isExporting}
            onClick={onRequestDeleteProject}
            title="Delete saved project and clear device storage"
            aria-label="Delete Project"
            className={`inline-flex items-center gap-1.5 rounded-lg border font-medium transition-colors whitespace-nowrap shrink-0 disabled:opacity-40 disabled:cursor-not-allowed ${
              isPortrait || isLandscape
                ? 'px-2 py-1 text-[11px]'
                : 'px-3 py-1.5 text-xs'
            } border-rose-500/35 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20 hover:text-rose-200`}
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span className={isPortrait || isLandscape ? 'hidden sm:inline' : ''}>
              Delete Project
            </span>
          </button>
        )}

        <PWAInstallButton />

        <button
          type="button"
          onClick={onToggleFullscreen}
          aria-pressed={isFullscreen}
          title={
            isFullscreen
              ? 'Exit Full Screen'
              : 'Enter Full Screen App Mode'
          }
          className={`inline-flex items-center gap-1.5 rounded-lg border font-medium transition-colors whitespace-nowrap shrink-0 ${
            isPortrait || isLandscape
              ? 'px-2 py-1 text-[11px]'
              : 'px-3 py-1.5 text-xs'
          } ${
            isFullscreen
              ? 'border-blue-500/60 bg-blue-600/20 text-blue-200'
              : 'border-zinc-700/80 bg-[#0D1015] text-zinc-200 hover:text-white hover:border-zinc-600 hover:bg-zinc-800/70'
          }`}
        >
          {isFullscreen ? (
            <>
              <Minimize className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{isPortrait ? 'Exit' : 'Exit Full'}</span>
            </>
          ) : (
            <>
              <Maximize className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{isPortrait ? 'Full' : 'Full Screen'}</span>
            </>
          )}
        </button>

        <button
          type="button"
          disabled={disabled}
          onClick={onExportClick}
          title={
            canExport
              ? 'Render and download edited 1080p HD video'
              : 'Add a video clip to the timeline to export'
          }
          className={`inline-flex items-center gap-1.5 font-medium rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
            isPortrait || isLandscape
              ? 'px-2.5 py-1 text-[11px]'
              : 'px-4 py-2 text-xs'
          } ${
            disabled
              ? 'bg-zinc-800/70 text-zinc-500 border border-zinc-700/50 cursor-not-allowed select-none'
              : 'bg-blue-600 hover:bg-blue-500 text-white border border-blue-500/60 cursor-pointer'
          }`}
        >
          <Download className="w-3.5 h-3.5" aria-hidden="true" />
          <span>
            {isExporting
              ? 'Rendering...'
              : isPortrait || isLandscape
                ? 'Export'
                : 'Export Video'}
          </span>
        </button>
      </div>
    </header>
  );
}
