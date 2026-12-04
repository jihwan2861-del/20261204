/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { HudOverlay } from './components/HudOverlay';
import { DeepDrillEngine } from './game/engine';
import { DEFAULT_CONFIG, DigMode, GameConfig, HudTelemetry } from './game/types';

const INITIAL_TELEMETRY: HudTelemetry = {
  depthMeters: 0,
  stratumName: '지표면',
  mineralsFound: 0,
  lastDiscovery: null,
  voxelsDestroyed: 0,
  isDrilling: false,
  speedRatio: 0,
  seed: 0,
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<DeepDrillEngine | null>(null);

  const [mode, setMode] = useState<DigMode>('B');
  const [config, setConfig] = useState<GameConfig>(() => ({ ...DEFAULT_CONFIG }));
  const [muted, setMuted] = useState(false);
  const [telemetry, setTelemetry] = useState<HudTelemetry>(INITIAL_TELEMETRY);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const engine = new DeepDrillEngine(container, mode, config, (snapshot) => {
      setTelemetry(snapshot);
    });
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
    // Mount WebGL canvas once for stable lifecycle
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleModeChange = useCallback((nextMode: DigMode) => {
    setMode(nextMode);
    engineRef.current?.setMode(nextMode);
  }, []);

  const handleConfigChange = useCallback((nextConfig: GameConfig) => {
    setConfig(nextConfig);
    engineRef.current?.updateConfig(nextConfig);
  }, []);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      engineRef.current?.setMuted(next);
      return next;
    });
  }, []);

  const handleResetTerrain = useCallback(() => {
    engineRef.current?.resetTerrain();
  }, []);

  const handleGenerateNewWorld = useCallback(() => {
    engineRef.current?.generateNewWorld();
  }, []);

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#0b0d12]">
      {/* Dedicated isolated WebGL canvas container */}
      <div ref={mountRef} className="absolute inset-0 h-full w-full" />

      {/* Minimal HUD & Real-Time Test Panel */}
      <HudOverlay
        mode={mode}
        onModeChange={handleModeChange}
        config={config}
        onConfigChange={handleConfigChange}
        telemetry={telemetry}
        muted={muted}
        onToggleMute={handleToggleMute}
        onResetTerrain={handleResetTerrain}
        onGenerateNewWorld={handleGenerateNewWorld}
      />
    </main>
  );
}
