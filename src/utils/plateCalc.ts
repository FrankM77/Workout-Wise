export interface PlateSpec {
  weight: number;
  label: string;
  color: string;
  heightPct: number;
}

export const STANDARD_LB_PLATES: PlateSpec[] = [
  { weight: 45, label: '45', color: '#e74770', heightPct: 100 },
  { weight: 35, label: '35', color: '#e8db7d', heightPct: 88 },
  { weight: 25, label: '25', color: '#5cc976', heightPct: 76 },
  { weight: 10, label: '10', color: '#7999e8', heightPct: 62 },
  { weight: 5, label: '5', color: '#9a99aa', heightPct: 50 },
  { weight: 2.5, label: '2.5', color: '#5e5d70', heightPct: 40 },
];

export const BAR_WEIGHT_OPTIONS = [
  { weight: 45, label: '45 lb Olympic' },
  { weight: 35, label: '35 lb Women’s' },
  { weight: 25, label: '25 lb Training' },
  { weight: 15, label: '15 lb EZ Bar' },
] as const;

export interface PlateBreakdown {
  targetWeight: number;
  barWeight: number;
  achievableWeight: number;
  perSideWeight: number;
  perSidePlates: PlateSpec[];
  plateCounts: Array<{ plate: PlateSpec; countPerSide: number }>;
  remainderLb: number;
}

export function calculatePlates(targetWeight: number, barWeight: number = 45): PlateBreakdown {
  const safeTarget = Math.max(0, targetWeight);
  const safeBar = Math.max(0, barWeight);

  if (safeTarget <= safeBar) {
    return {
      targetWeight: safeTarget,
      barWeight: safeBar,
      achievableWeight: safeBar,
      perSideWeight: 0,
      perSidePlates: [],
      plateCounts: [],
      remainderLb: 0,
    };
  }

  let remainingPerSide = (safeTarget - safeBar) / 2;
  const perSidePlates: PlateSpec[] = [];
  const plateCounts: Array<{ plate: PlateSpec; countPerSide: number }> = [];

  for (const plate of STANDARD_LB_PLATES) {
    const count = Math.floor((remainingPerSide + 0.0001) / plate.weight);
    if (count > 0) {
      plateCounts.push({ plate, countPerSide: count });
      for (let i = 0; i < count; i += 1) {
        perSidePlates.push(plate);
      }
      remainingPerSide -= count * plate.weight;
    }
  }

  const loadedPerSide = perSidePlates.reduce((sum, p) => sum + p.weight, 0);
  const achievableWeight = safeBar + loadedPerSide * 2;
  const remainderLb = Math.max(0, Math.round((safeTarget - achievableWeight) * 10) / 10);

  return {
    targetWeight: safeTarget,
    barWeight: safeBar,
    achievableWeight,
    perSideWeight: loadedPerSide,
    perSidePlates,
    plateCounts,
    remainderLb,
  };
}
