import React, { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, RotateCcw, Sparkles, Volume2, VolumeX } from 'lucide-react';
import { DEFAULT_CONFIG, DigMode, GameConfig, HudTelemetry } from '../game/types';

interface HudOverlayProps {
  mode: DigMode;
  onModeChange: (mode: DigMode) => void;
  config: GameConfig;
  onConfigChange: (next: GameConfig) => void;
  telemetry: HudTelemetry;
  muted: boolean;
  onToggleMute: () => void;
  onResetTerrain: () => void;
  onGenerateNewWorld: () => void;
}

const MODE_OPTIONS: { id: DigMode; label: string; shortDesc: string }[] = [
  {
    id: 'A',
    label: 'A 블록 굴착',
    shortDesc: '정사각형 블록 균열 · 파괴 후 전진',
  },
  {
    id: 'B',
    label: 'B 자유 굴착',
    shortDesc: '원형 복셀 절삭 · 부드러운 곡선 터널',
  },
  {
    id: 'C',
    label: 'C 물리 굴착',
    shortDesc: '가속 · 관성 · 경도 저항 및 관통 가속',
  },
];

interface SliderDef {
  key: keyof GameConfig;
  label: string;
  min: number;
  max: number;
  step: number;
  format: (v: number) => string;
}

const SLIDERS: SliderDef[] = [
  { key: 'moveSpeed', label: '이동 속도', min: 3, max: 18, step: 0.5, format: (v) => v.toFixed(1) },
  { key: 'turnSpeed', label: '회전 속도', min: 3, max: 22, step: 0.5, format: (v) => v.toFixed(1) },
  { key: 'digSpeed', label: '굴착 속도', min: 0.4, max: 3.5, step: 0.05, format: (v) => `${v.toFixed(2)}x` },
  { key: 'digRadius', label: '굴착 범위', min: 0.6, max: 2.4, step: 0.05, format: (v) => v.toFixed(2) },
  { key: 'terrainHardness', label: '지형 경도', min: 0.3, max: 2.5, step: 0.05, format: (v) => `${v.toFixed(2)}x` },
  { key: 'inertia', label: '이동 관성', min: 0.1, max: 0.95, step: 0.05, format: (v) => v.toFixed(2) },
  { key: 'debrisAmount', label: '파편 생성량', min: 0.2, max: 2.5, step: 0.1, format: (v) => `${v.toFixed(1)}x` },
  { key: 'cameraShake', label: '카메라 진동 강도', min: 0, max: 2.2, step: 0.1, format: (v) => `${v.toFixed(1)}x` },
  { key: 'pixelResolution', label: '픽셀 해상도', min: 1, max: 6, step: 0.5, format: (v) => `${v.toFixed(1)}px` },
  { key: 'lightRange', label: '조명 범위', min: 6, max: 26, step: 0.5, format: (v) => `${v.toFixed(1)}m` },
];

export const HudOverlay: React.FC<HudOverlayProps> = ({
  mode,
  onModeChange,
  config,
  onConfigChange,
  telemetry,
  muted,
  onToggleMute,
  onResetTerrain,
  onGenerateNewWorld,
}) => {
  const [panelOpen, setPanelOpen] = useState(true);
  const [visibleDiscovery, setVisibleDiscovery] = useState<{
    name: string;
    color: string;
    id: number;
  } | null>(null);

  useEffect(() => {
    if (!telemetry.lastDiscovery) return;
    setVisibleDiscovery(telemetry.lastDiscovery);
    const timer = window.setTimeout(() => {
      setVisibleDiscovery((cur) =>
        cur && cur.id === telemetry.lastDiscovery?.id ? null : cur
      );
    }, 2200);
    return () => window.clearTimeout(timer);
  }, [telemetry.lastDiscovery]);

  const stopCanvasPointer = (e: React.PointerEvent | React.MouseEvent) => {
    e.stopPropagation();
  };

  const activeModeMeta = MODE_OPTIONS.find((m) => m.id === mode) ?? MODE_OPTIONS[0];
  const depthText =
    telemetry.depthMeters <= 0 ? '지표 0m' : `깊이 ${telemetry.depthMeters}m`;

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-3 sm:p-4">
      {/* Top Bar: Minimal Title & Depth | A/B/C Mode Switcher | Audio */}
      <header
        onPointerDown={stopCanvasPointer}
        className="pointer-events-auto flex flex-wrap items-center justify-between gap-3 rounded-md border border-[#282c38] bg-[#101219]/92 px-4 py-2.5 text-[#eceae4]"
      >
        {/* Left: Wordmark + Clean Unboxed Depth/Stratum Metadata */}
        <div className="flex items-center gap-4 min-w-0">
          <h1 className="font-display text-base sm:text-lg font-bold tracking-tight text-[#facc15] whitespace-nowrap shrink-0">
            DEEP DRILL
          </h1>
          <div className="hidden md:flex items-center gap-2 text-xs text-[#9ca3b4] whitespace-nowrap">
            <span className="font-mono-num text-[#e2e4ea]">{depthText}</span>
            <span aria-hidden="true">·</span>
            <span className="text-[#c5cad6]">{telemetry.stratumName}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-num text-[#facc15]">광물 {telemetry.mineralsFound}</span>
          </div>
        </div>

        {/* Center: A / B / C Digging Mode Switcher */}
        <div
          role="tablist"
          aria-label="굴착 모드 선택"
          className="flex items-center gap-1 rounded bg-[#181b24] p-1 border border-[#262b38]"
        >
          {MODE_OPTIONS.map((opt) => {
            const active = mode === opt.id;
            return (
              <button
                key={opt.id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => onModeChange(opt.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#eab308] text-[#111318]'
                    : 'text-[#a3aab9] hover:text-[#f3f4f6] hover:bg-[#222634]'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        {/* Right: Mouse Hint + Audio Toggle */}
        <div className="flex items-center gap-3 shrink-0">
          <span className="hidden xl:inline text-xs text-[#8f96a8] whitespace-nowrap">
            좌클릭 유지로 이동 · 굴착
          </span>
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? '효과음 켜기' : '효과음 끄기'}
            title={muted ? '효과음 켜기' : '효과음 끄기'}
            className="flex h-8 w-8 items-center justify-center rounded border border-[#2a2f3d] bg-[#171a23] text-[#c8cdd9] hover:text-[#facc15] hover:border-[#3c4356] transition-colors cursor-pointer"
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
        </div>
      </header>

      {/* Bottom Zone: Discovery Notice + Collapsible Real-Time Test Panel */}
      <div className="flex flex-col items-center gap-2">
        {/* Subtle Mineral Discovery Notification */}
        {visibleDiscovery && (
          <div
            key={visibleDiscovery.id}
            className="pointer-events-none flex items-center gap-2 rounded border border-[#323747] bg-[#11141c]/95 px-3.5 py-1.5 text-xs text-[#f3f1eb]"
          >
            <span
              className="inline-block h-2.5 w-2.5 rounded-xs shrink-0"
              style={{ backgroundColor: visibleDiscovery.color }}
            />
            <span className="font-medium">{visibleDiscovery.name} 발견</span>
          </div>
        )}

        {/* Collapsible Bottom Control Dock */}
        <section
          onPointerDown={stopCanvasPointer}
          aria-label="실시간 테스트 패널"
          className="pointer-events-auto w-full max-w-[980px] flex flex-col items-center"
        >
          {/* Compact Collapse / Expand Handle */}
          <button
            type="button"
            onClick={() => setPanelOpen((prev) => !prev)}
            className="flex items-center gap-1.5 rounded-t border border-b-0 border-[#282c38] bg-[#101219]/94 px-3.5 py-1 text-[11px] font-medium text-[#b5bccb] hover:text-[#facc15] transition-colors cursor-pointer whitespace-nowrap"
          >
            {panelOpen ? (
              <>
                <ChevronDown className="h-3.5 w-3.5" />
                <span>테스트 패널 접기</span>
              </>
            ) : (
              <>
                <ChevronUp className="h-3.5 w-3.5" />
                <span>테스트 패널 열기</span>
              </>
            )}
          </button>

          {panelOpen && (
            <div className="w-full rounded-md border border-[#282c38] bg-[#101219]/94 px-4 py-3 text-[#e7e5e0]">
              {/* Panel Header Row: Active Mode Info + Terrain Action Buttons */}
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[#222633] pb-2.5">
                <div className="flex items-center gap-2.5 text-xs text-[#9ca3b4] min-w-0">
                  <span className="font-semibold text-[#facc15] whitespace-nowrap">
                    {activeModeMeta.label}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="truncate">{activeModeMeta.shortDesc}</span>
                  <span className="hidden sm:inline" aria-hidden="true">·</span>
                  <span className="hidden sm:inline font-mono-num text-[#7e8599]">
                    시드 {telemetry.seed}
                  </span>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onConfigChange({ ...DEFAULT_CONFIG })}
                    className="px-2.5 py-1.5 text-xs font-medium text-[#a3aab9] hover:text-[#f3f4f6] border border-[#282d3b] bg-[#171a23] rounded transition-colors cursor-pointer whitespace-nowrap"
                  >
                    수치 기본값
                  </button>
                  <button
                    type="button"
                    onClick={onResetTerrain}
                    className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#e7e5e0] border border-[#343a4d] bg-[#1c202c] hover:bg-[#252a3a] rounded transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>지형 초기화</span>
                  </button>
                  <button
                    type="button"
                    onClick={onGenerateNewWorld}
                    className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#111318] bg-[#eab308] hover:bg-[#facc15] rounded transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>새로운 지형 생성</span>
                  </button>
                </div>
              </div>

              {/* 10 Real-Time Tunable Sliders (2 rows x 5 cols on desktop) */}
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-x-4 gap-y-2.5">
                {SLIDERS.map((s) => {
                  const value = config[s.key];
                  return (
                    <label key={s.key} className="flex flex-col gap-1">
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="text-[#b8becd] truncate">{s.label}</span>
                        <span className="font-mono-num text-[#facc15] shrink-0">
                          {s.format(value)}
                        </span>
                      </div>
                      <input
                        type="range"
                        className="drill-slider"
                        min={s.min}
                        max={s.max}
                        step={s.step}
                        value={value}
                        onChange={(e) => {
                          onConfigChange({
                            ...config,
                            [s.key]: parseFloat(e.target.value),
                          });
                        }}
                      />
                    </label>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
