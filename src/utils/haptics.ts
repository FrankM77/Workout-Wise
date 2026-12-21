/**
 * Lightweight haptic feedback utility.
 * Uses the iOS 18+ hidden `<input type="checkbox" switch>` trick when present,
 * falling back to Vibration API on Android / compatible browsers.
 */
export function triggerHaptic(pattern: 'light' | 'medium' | 'success' = 'light'): void {
  try {
    const iosTrigger = document.getElementById('ios-haptic-trigger');
    const isIOS =
      typeof navigator !== 'undefined' &&
      (/iPad|iPhone|iPod/.test(navigator.userAgent) ||
        (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));

    if (isIOS && iosTrigger) {
      iosTrigger.click();
      return;
    }

    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      const durations: Record<typeof pattern, number | number[]> = {
        light: 12,
        medium: 25,
        success: [18, 45, 28],
      };
      navigator.vibrate(durations[pattern]);
    }
  } catch {
    // Ignore haptic failures on unsupported devices
  }
}

/**
 * Subtle calm coach tone via Web Audio API when rest timer completes.
 */
export function playRestCompleteTone(): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const notes = [523.25, 659.25]; // Calm C5 -> E5 soft chime
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.14);

      gain.gain.setValueAtTime(0.001, now + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.12, now + idx * 0.14 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.14 + 0.35);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 0.38);
    });
  } catch {
    // Ignore audio context errors when autoplay is restricted
  }
}
