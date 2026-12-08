import {useEffect, useRef, useState} from 'react';
import {
  ArrowUp,
  Check,
  CheckCircle2,
  Loader2,
  Ratio,
  Save,
  Trash2,
} from 'lucide-react';
import type {AspectRatioPreset, VideoFitMode} from '../types/editor';
import {ASPECT_RATIO_DIMENSIONS} from '../utils/canvasRenderer';
import {JIT_LOGO_URL} from '../utils/effectCatalog';
import {PWAInstallButton} from './PWAInstallButton';

export type ProjectSaveStatus = 'idle' | 'saving' | 'saved' | 'error';

interface HeaderProps {
  canExport: boolean;
  isExporting: boolean;
  onExportClick: () => void;
  saveStatus: ProjectSaveStatus;
  hasProjectData: boolean;
  onSaveProjectNow: () => void;
  onRequestDeleteProject: () => void;
  aspectRatio: AspectRatioPreset;
  onAspectRatioChange: (ratio: AspectRatioPreset) => void;
  fitMode: VideoFitMode;
  onFitModeChange: (mode: VideoFitMode) => void;
}

const ASPECT_OPTIONS: Array<{
  value: AspectRatioPreset;
  label: string;
  tag: string;
}> = [
  {value: '16:9', label: '16:9', tag: 'YouTube'},
  {value: '9:16', label: '9:16', tag: 'Reels / TikTok'},
  {value: '1:1', label: '1:1', tag: 'Square'},
  {value: '4:5', label: '4:5', tag: 'IG Portrait'},
];

export function Header({
  canExport,
  isExporting,
  onExportClick,
  saveStatus,
  hasProjectData,
  onSaveProjectNow,
  onRequestDeleteProject,
  aspectRatio,
  onAspectRatioChange,
  fitMode,
  onFitModeChange,
}: HeaderProps) {
  const [aspectMenuOpen, setAspectMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const disabled = !canExport || isExporting;
  const dims = ASPECT_RATIO_DIMENSIONS[aspectRatio];

  useEffect(() => {
    if (!aspectMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setAspectMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAspectMenuOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [aspectMenuOpen]);

  return (
    <header className="h-11 sm:h-12 shrink-0 border-b border-zinc-800/80 bg-[#12151B] px-2.5 sm:px-4 flex items-center justify-between gap-2 relative z-30">
      {/* Left: Clear/Reset + Official JIT Logo + Title */}
      <div className="flex items-center gap-2 min-w-0 shrink">
        {(hasProjectData || saveStatus === 'saved') && (
          <button
            type="button"
            disabled={isExporting}
            onClick={onRequestDeleteProject}
            title="Clear / Delete saved project"
            aria-label="Delete Project"
            className="w-7 h-7 rounded-md border border-zinc-700/70 bg-[#0D1015] text-zinc-400 hover:text-rose-300 hover:border-rose-500/40 hover:bg-rose-500/10 flex items-center justify-center shrink-0 transition-colors disabled:opacity-40"
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        )}

        <div className="w-7 h-7 rounded-md bg-white p-0.5 border border-zinc-700/70 overflow-hidden flex items-center justify-center shrink-0">
          <img
            src={JIT_LOGO_URL}
            alt="JIT"
            className="w-full h-full object-contain"
          />
        </div>

        <h1 className="text-xs sm:text-sm font-semibold tracking-tight text-zinc-100 truncate whitespace-nowrap">
          JIT Video Editor
        </h1>

        {saveStatus === 'error' && (
          <span
            role="status"
            className="text-[10px] font-medium text-rose-300 whitespace-nowrap shrink-0"
          >
            Save Error
          </span>
        )}
      </div>

      {/* Right: Save Project, Aspect Ratio Popover, Export HD ↑ */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        <PWAInstallButton />

        <button
          type="button"
          onClick={onSaveProjectNow}
          title="Save project to device IndexedDB now"
          aria-label="Save Project"
          className={`inline-flex items-center gap-1 px-2 sm:px-2.5 py-1.5 rounded-md border text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
            saveStatus === 'saved'
              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20'
              : saveStatus === 'saving'
                ? 'border-amber-500/40 bg-amber-500/10 text-amber-200'
                : 'border-zinc-700/80 bg-[#0D1015] text-zinc-200 hover:bg-zinc-800'
          }`}
        >
          {saveStatus === 'saving' ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
          ) : saveStatus === 'saved' ? (
            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
          ) : (
            <Save className="w-3.5 h-3.5" aria-hidden="true" />
          )}
          <span className="hidden xs:inline sm:inline">
            {saveStatus === 'saving'
              ? 'Saving'
              : saveStatus === 'saved'
                ? 'Saved'
                : 'Save'}
          </span>
        </button>

        {/* Quick 1-click Blur BG Fill Toggle */}
        <button
          type="button"
          onClick={() =>
            onFitModeChange(fitMode === 'blur-bg' ? 'contain' : 'blur-bg')
          }
          aria-pressed={fitMode === 'blur-bg'}
          title="Fill portrait/square bars with blurred video background"
          className={`inline-flex items-center gap-1 px-1.5 sm:px-2 py-1.5 rounded-md border text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
            fitMode === 'blur-bg'
              ? 'border-blue-500 bg-blue-600/20 text-blue-200'
              : 'border-zinc-700/80 bg-[#0D1015] text-zinc-300 hover:bg-zinc-800'
          }`}
        >
          <span className="sm:hidden">Blur</span>
          <span className="hidden sm:inline">Blur BG</span>
        </button>

        {/* Aspect Ratio Selector Dropdown (anchored outside canvas) */}
        <div ref={menuRef} className="relative shrink-0">
          <button
            type="button"
            onClick={() => setAspectMenuOpen((o) => !o)}
            aria-expanded={aspectMenuOpen}
            aria-haspopup="menu"
            title={`Canvas Aspect Ratio (${aspectRatio} · ${dims.width}×${dims.height})`}
            className={`inline-flex items-center gap-1 px-2 sm:px-2.5 py-1.5 rounded-md border text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
              aspectMenuOpen
                ? 'border-blue-500 bg-blue-600/20 text-blue-200'
                : 'border-zinc-700/80 bg-[#0D1015] text-zinc-200 hover:bg-zinc-800'
            }`}
          >
            <Ratio className="w-3.5 h-3.5 text-blue-400" aria-hidden="true" />
            <span className="font-mono tabular-nums">{aspectRatio}</span>
          </button>

          {aspectMenuOpen && (
            <div
              role="menu"
              aria-label="Aspect Ratio and Fit Mode"
              className="absolute right-0 top-full mt-1.5 w-52 rounded-lg border border-zinc-700/90 bg-[#141820] shadow-2xl p-2 space-y-2 z-50"
            >
              <div className="space-y-1">
                <span className="block px-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                  Canvas Ratio
                </span>
                {ASPECT_OPTIONS.map((opt) => {
                  const active = aspectRatio === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      role="menuitemradio"
                      aria-checked={active}
                      onClick={() => {
                        onAspectRatioChange(opt.value);
                        setAspectMenuOpen(false);
                      }}
                      className={`w-full px-2 py-1.5 rounded-md flex items-center justify-between text-xs transition-colors ${
                        active
                          ? 'bg-blue-600/20 text-blue-200 border border-blue-500/40'
                          : 'text-zinc-200 hover:bg-zinc-800/80 border border-transparent'
                      }`}
                    >
                      <span className="font-mono font-semibold">{opt.label}</span>
                      <span className="text-[10px] text-zinc-400 flex items-center gap-1">
                        {opt.tag}
                        {active && (
                          <Check className="w-3 h-3 text-blue-400" aria-hidden="true" />
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="pt-1.5 border-t border-zinc-800 space-y-1">
                <span className="block px-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                  Frame Scaling
                </span>
                <div className="grid grid-cols-3 gap-1">
                  <button
                    type="button"
                    onClick={() => onFitModeChange('contain')}
                    aria-pressed={fitMode === 'contain'}
                    className={`py-1 rounded-md text-[11px] font-medium border transition-colors ${
                      fitMode === 'contain'
                        ? 'border-blue-500 bg-blue-600/20 text-blue-200'
                        : 'border-zinc-800 bg-[#0D1015] text-zinc-300 hover:bg-zinc-800'
                    }`}
                  >
                    Fit
                  </button>
                  <button
                    type="button"
                    onClick={() => onFitModeChange('cover')}
                    aria-pressed={fitMode === 'cover'}
                    className={`py-1 rounded-md text-[11px] font-medium border transition-colors ${
                      fitMode === 'cover'
                        ? 'border-blue-500 bg-blue-600/20 text-blue-200'
                        : 'border-zinc-800 bg-[#0D1015] text-zinc-300 hover:bg-zinc-800'
                    }`}
                  >
                    Fill
                  </button>
                  <button
                    type="button"
                    onClick={() => onFitModeChange('blur-bg')}
                    aria-pressed={fitMode === 'blur-bg'}
                    className={`py-1 rounded-md text-[11px] font-medium border transition-colors ${
                      fitMode === 'blur-bg'
                        ? 'border-blue-500 bg-blue-600/20 text-blue-200'
                        : 'border-zinc-800 bg-[#0D1015] text-zinc-300 hover:bg-zinc-800'
                    }`}
                  >
                    Blur BG
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Export HD ↑ Primary CTA */}
        <button
          type="button"
          disabled={disabled}
          onClick={onExportClick}
          title={
            canExport
              ? 'Export 1080p Full HD video'
              : 'Import a video or photo first'
          }
          className={`inline-flex items-center gap-1 px-2.5 sm:px-3 py-1.5 rounded-md font-semibold text-[11px] sm:text-xs transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
            disabled
              ? 'bg-zinc-800/70 text-zinc-500 border border-zinc-700/50 cursor-not-allowed'
              : 'bg-blue-600 hover:bg-blue-500 text-white border border-blue-500/70 cursor-pointer'
          }`}
        >
          <span>{isExporting ? 'Rendering...' : 'Export HD'}</span>
          <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>
    </header>
  );
}
