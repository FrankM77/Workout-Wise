/**
 * Ref-counted, idempotent document scroll lock for overlapping modals/sheets.
 *
 * Prevents a stacked or chained modal (e.g. DailyReadinessSheet -> ExerciseLogModal,
 * or ExerciseLogModal -> RestTimerModal / PlateCalcModal / ExerciseHowToModal) from
 * capturing `'hidden'` as its previous overflow and stranding iOS PWA scrolling locked.
 */

let activeLockCount = 0;
let savedBodyOverflow: string | null = null;
let savedHtmlOverflow: string | null = null;

function restoreOverflow(el: HTMLElement, saved: string | null) {
  if (saved && saved !== 'hidden') {
    el.style.overflow = saved;
  } else {
    el.style.removeProperty('overflow');
  }
}

export function acquireScrollLock(): () => void {
  if (typeof document === 'undefined') {
    return () => {};
  }

  if (activeLockCount === 0) {
    const htmlOverflow = document.documentElement.style.overflow;
    const bodyOverflow = document.body.style.overflow;
    savedHtmlOverflow = htmlOverflow && htmlOverflow !== 'hidden' ? htmlOverflow : null;
    savedBodyOverflow = bodyOverflow && bodyOverflow !== 'hidden' ? bodyOverflow : null;

    document.documentElement.style.overflow = 'hidden';
    document.body.style.overflow = 'hidden';
  }

  activeLockCount += 1;
  let released = false;

  return () => {
    if (released) return;
    released = true;

    activeLockCount = Math.max(0, activeLockCount - 1);
    if (activeLockCount === 0 && typeof document !== 'undefined') {
      restoreOverflow(document.documentElement, savedHtmlOverflow);
      restoreOverflow(document.body, savedBodyOverflow);
      savedHtmlOverflow = null;
      savedBodyOverflow = null;
    }
  };
}

export function getActiveScrollLockCount(): number {
  return activeLockCount;
}

export function resetScrollLock(): void {
  activeLockCount = 0;
  if (typeof document !== 'undefined') {
    restoreOverflow(document.documentElement, savedHtmlOverflow);
    restoreOverflow(document.body, savedBodyOverflow);
  }
  savedHtmlOverflow = null;
  savedBodyOverflow = null;
}
