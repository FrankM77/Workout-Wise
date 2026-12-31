import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Dumbbell,
  ExternalLink,
  Layers,
  Leaf,
  Pause,
  Play,
  Timer,
  WifiOff,
} from 'lucide-react';
import { ExerciseThumbnail } from '@/components/ui/ExerciseThumbnail';
import { StatusIndicator } from '@/components/ui/StatusIndicator';
import {
  buildYouTubeNoCookieEmbedUrl,
  getCuratedVideoRef,
} from '@/data/exerciseVideos';
import { EQUIPMENT_LABELS, LOCATION_META, MUSCLE_META } from '@/data/metadata';
import { useRecovery } from '@/hooks/useRecovery';
import type { ExerciseDefinition } from '@/models/types';
import { useAuthStore } from '@/stores/authStore';
import { useWorkoutStore } from '@/stores/useWorkoutStore';
import { formatDurationCompact } from '@/utils/dateUtils';
import { triggerHaptic } from '@/utils/haptics';
import { acquireScrollLock } from '@/utils/scrollLock';

type HowToTab = 'instructions' | 'target' | 'equipment';

interface ExerciseHowToModalProps {
  definition: ExerciseDefinition;
  onClose: () => void;
}

export function ExerciseHowToModal({ definition, onClose }: ExerciseHowToModalProps) {
  const isOnline = useAuthStore((s) => s.isOnline);
  const restTimer = useWorkoutStore((s) => s.restTimer);
  const openRestTimer = useWorkoutStore((s) => s.openRestTimer);
  const activeLocation = useWorkoutStore((s) => s.plan.activeLocation);
  const locationEquipment = useWorkoutStore((s) => s.plan.locationEquipment);
  const recovery = useRecovery();

  const videoRef = definition.videoRef ?? getCuratedVideoRef(definition.id);

  const [activeTab, setActiveTab] = useState<HowToTab>('instructions');
  const [embedRequested, setEmbedRequested] = useState(false);
  const [embedFailed, setEmbedFailed] = useState(false);
  const [isPlayingPhases, setIsPlayingPhases] = useState(true);
  const [phaseIdx, setPhaseIdx] = useState(0);

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
    };
    const releaseScrollLock = acquireScrollLock();
    window.addEventListener('keydown', handleKey);
    return () => {
      releaseScrollLock();
      window.removeEventListener('keydown', handleKey);
    };
  }, []);

  useEffect(() => {
    if (!isPlayingPhases || embedRequested) return;
    const count = definition.formPhases.length || 1;
    const id = window.setInterval(() => {
      setPhaseIdx((prev) => (prev + 1) % count);
    }, 2400);
    return () => window.clearInterval(id);
  }, [isPlayingPhases, embedRequested, definition.formPhases.length]);

  const canAttemptEmbed = Boolean(videoRef && videoRef.embedAllowed && isOnline && !embedFailed);
  const availableAtLocation = locationEquipment[activeLocation] ?? [];
  const locationLabel = LOCATION_META[activeLocation].label;

  return (
    <div
      className="fixed inset-0 z-[55] flex min-h-[100dvh] flex-col bg-canvas text-white overflow-y-auto overscroll-contain"
      role="dialog"
      aria-modal="true"
      aria-label={`How-to: ${definition.name}`}
    >
      {/* Top Bar */}
      <header className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-white/[0.06] bg-canvas/95 backdrop-blur-md px-4 sm:px-6 pt-safe-or-4 pb-3.5">
        <button
          type="button"
          onClick={() => {
            triggerHaptic('light');
            onClose();
          }}
          className="inline-flex min-h-[42px] items-center gap-2 rounded-full border border-white/10 bg-surface px-3.5 text-sm font-medium text-white hover:border-white/25 active:scale-95 transition"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to Log Set</span>
        </button>

        <div className="flex items-center gap-2">
          {restTimer.isRunning && (
            <button
              type="button"
              onClick={() => openRestTimer()}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-coral/40 bg-coral-muted px-3 text-xs font-semibold text-white tabular-nums"
              aria-label={`Active rest timer ${formatDurationCompact(restTimer.remainingSeconds)}`}
            >
              <Timer className="h-3.5 w-3.5 text-coral" aria-hidden="true" />
              <span>{formatDurationCompact(restTimer.remainingSeconds)}</span>
            </button>
          )}
          {videoRef && (
            <a
              href={videoRef.externalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-white/10 bg-surface px-3 text-xs font-medium text-lavender-bright hover:text-white transition"
            >
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Watch on YouTube</span>
            </a>
          )}
        </div>
      </header>

      {/* Main Content */}
      <div className="mx-auto w-full max-w-2xl flex-1 px-4 sm:px-6 py-5 pb-safe-or-4 space-y-5">
        {/* Video / Form Preview Area (No Autoplay, Graceful Offline/Error Fallback) */}
        <section aria-label="Exercise demonstration video" className="space-y-2.5">
          {embedRequested && canAttemptEmbed && videoRef ? (
            <div className="space-y-2">
              <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-black aspect-video">
                <iframe
                  src={buildYouTubeNoCookieEmbedUrl(videoRef.videoId)}
                  title={`${definition.name} demonstration video`}
                  className="h-full w-full"
                  allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                  referrerPolicy="strict-origin-when-cross-origin"
                  onError={() => {
                    setEmbedFailed(true);
                    setEmbedRequested(false);
                  }}
                />
              </div>
              <div className="flex items-center justify-between text-xs text-lavender">
                <span>Curated form video · Autoplay disabled</span>
                <button
                  type="button"
                  onClick={() => {
                    setEmbedFailed(true);
                    setEmbedRequested(false);
                  }}
                  className="text-lavender-bright hover:text-white underline"
                >
                  Video not loading? Switch to form guide
                </button>
              </div>
            </div>
          ) : (
            <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-br from-[#2a2b38] via-[#21222e] to-[#171720] aspect-video flex flex-col justify-between p-4">
              <div className="flex items-center justify-between gap-2 z-10">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-black/55 px-2.5 py-1 text-[11px] font-medium text-sun">
                  Phase {phaseIdx + 1}/{definition.formPhases.length}:{' '}
                  {definition.formPhases[phaseIdx]?.label}
                </span>
                <span className="rounded-md bg-black/60 px-2 py-0.5 text-[11px] font-medium text-white tabular-nums">
                  {videoRef?.duration ?? definition.videoDuration}
                </span>
              </div>

              <div className="flex flex-col items-center justify-center gap-2.5 my-1">
                <div className="relative flex items-center justify-center">
                  <ExerciseThumbnail
                    visual={definition.visual}
                    size="lg"
                    className={`transition-transform duration-700 ${
                      isPlayingPhases && phaseIdx % 2 === 1 ? 'scale-105' : 'scale-100'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      setIsPlayingPhases((p) => !p);
                    }}
                    aria-label={isPlayingPhases ? 'Pause form cues' : 'Play form cues'}
                    className="absolute -bottom-2 -right-2 flex h-9 w-9 items-center justify-center rounded-full bg-surface-elevated border border-white/15 text-white hover:border-white/30 active:scale-95 transition"
                  >
                    {isPlayingPhases ? (
                      <Pause className="h-4 w-4" />
                    ) : (
                      <Play className="h-4 w-4 ml-0.5" />
                    )}
                  </button>
                </div>

                <p className="text-center text-xs font-medium text-white/95 max-w-[320px] leading-snug">
                  {definition.formPhases[phaseIdx]?.cue}
                </p>

                {/* Explicit Load Video / External Fallback controls (zero autoplay) */}
                {videoRef && (
                  <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                    {canAttemptEmbed ? (
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic('light');
                          setEmbedRequested(true);
                        }}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-coral px-4 py-1.5 text-xs font-semibold text-white shadow-coral hover:bg-coral-hover transition"
                      >
                        <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                        <span>Play Curated Video</span>
                      </button>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-black/45 px-3 py-1 text-[11px] text-lavender-bright">
                        <WifiOff className="h-3.5 w-3.5 text-sun" aria-hidden="true" />
                        <span>
                          {!isOnline
                            ? 'Offline — written guide available below'
                            : 'Embed unavailable — use external link or guide below'}
                        </span>
                      </span>
                    )}

                    <a
                      href={videoRef.externalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-white/15 bg-black/45 px-3.5 py-1.5 text-xs font-medium text-white hover:border-white/35 transition"
                    >
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Open on YouTube</span>
                    </a>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-4 gap-1.5 z-10">
                {definition.formPhases.map((phase, idx) => (
                  <button
                    key={phase.label}
                    type="button"
                    onClick={() => setPhaseIdx(idx)}
                    aria-label={`Jump to phase ${idx + 1}: ${phase.label}`}
                    className="h-1.5 rounded-full overflow-hidden bg-white/15"
                  >
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        idx <= phaseIdx ? 'w-full bg-coral' : 'w-0'
                      }`}
                    />
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* Exercise Title & Summary Cue */}
        <div>
          <h1 className="text-[24px] font-bold tracking-tight text-white">{definition.name}</h1>
          <p className="mt-1 text-sm text-lavender-bright leading-relaxed">
            {definition.summaryCue}
          </p>
        </div>

        {/* Segmented Tabs: Instructions | Target | Equipment */}
        <div
          role="tablist"
          aria-label="Exercise details"
          className="grid grid-cols-3 rounded-full bg-surface p-1 border border-white/[0.06]"
        >
          {(
            [
              { id: 'instructions', label: 'Instructions', icon: Dumbbell },
              { id: 'target', label: 'Target', icon: Leaf },
              { id: 'equipment', label: 'Equipment', icon: Layers },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  triggerHaptic('light');
                  setActiveTab(tab.id);
                }}
                className={`inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-full px-3 text-[13.5px] font-medium transition ${
                  active ? 'bg-coral text-white shadow-sm' : 'text-lavender hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Tab Panels */}
        <section className="rounded-[22px] bg-surface border border-white/[0.06] p-5">
          {activeTab === 'instructions' && (
            <div className="space-y-4">
              <h2 className="text-sm font-semibold text-white">Step-by-Step Instructions</h2>
              <ol className="space-y-3">
                {definition.instructions.map((step, i) => (
                  <li key={i} className="flex items-start gap-3">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-surface-elevated border border-white/10 text-xs font-bold text-sun tabular-nums">
                      {i + 1}
                    </span>
                    <p className="text-[14px] leading-relaxed text-lavender-bright">{step}</p>
                  </li>
                ))}
              </ol>

              <div className="pt-3 border-t border-white/[0.06] space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-lavender">
                  Key Form Checkpoints
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {definition.formPhases.map((phase, idx) => (
                    <div
                      key={phase.label}
                      className="rounded-xl bg-surface-subtle border border-white/[0.06] px-3 py-2.5"
                    >
                      <p className="text-xs font-semibold text-white">
                        {idx + 1}. {phase.label}
                      </p>
                      <p className="mt-0.5 text-xs text-lavender">{phase.cue}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'target' && (
            <div className="space-y-4">
              <div>
                <h2 className="text-sm font-semibold text-white mb-2.5">Primary Target Muscles</h2>
                <div className="space-y-2">
                  {definition.primaryMuscles.map((muscleId) => {
                    const item = recovery.muscles[muscleId];
                    return (
                      <div
                        key={muscleId}
                        className="flex items-center justify-between gap-3 rounded-xl bg-surface-subtle border border-white/[0.06] px-3.5 py-2.5"
                      >
                        <span className="text-sm font-medium text-white">
                          {MUSCLE_META[muscleId].label}
                        </span>
                        {item && (
                          <StatusIndicator
                            pct={item.readinessPct}
                            label={item.statusLabel}
                            tier={item.tier}
                            compact
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {definition.secondaryMuscles.length > 0 && (
                <div className="pt-3 border-t border-white/[0.06]">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-lavender mb-2">
                    Secondary & Stabilizers
                  </h3>
                  <div className="flex flex-wrap gap-2">
                    {definition.secondaryMuscles.map((m) => (
                      <span
                        key={m}
                        className="rounded-full bg-surface-subtle border border-white/[0.08] px-3 py-1 text-xs text-lavender-bright"
                      >
                        {MUSCLE_META[m].label}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {activeTab === 'equipment' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-white">Required Equipment</h2>
                <span className="text-xs text-lavender">Active: {locationLabel}</span>
              </div>

              {definition.requiredEquipment.length === 0 ||
              definition.requiredEquipment[0] === 'bodyweight' ? (
                <div className="flex items-center gap-3 rounded-xl bg-surface-warm/70 border border-sun/20 p-3.5">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-sun text-canvas">
                    <Check className="h-3.5 w-3.5 stroke-[3]" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-white">No equipment required</p>
                    <p className="text-xs text-lavender">
                      Bodyweight movement compatible with all locations.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  {definition.requiredEquipment.map((eqId) => {
                    const isAvailable =
                      activeLocation !== 'no_equipment' && availableAtLocation.includes(eqId);
                    return (
                      <div
                        key={eqId}
                        className="flex items-center justify-between gap-3 rounded-xl bg-surface-subtle border border-white/[0.06] px-3.5 py-3"
                      >
                        <span className="text-sm font-medium text-white">
                          {EQUIPMENT_LABELS[eqId]}
                        </span>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                            isAvailable
                              ? 'bg-sun-soft text-sun'
                              : 'bg-surface text-lavender'
                          }`}
                        >
                          {isAvailable ? `Available at ${locationLabel}` : `Not at ${locationLabel}`}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
