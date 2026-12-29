import type {
  BandResistanceLevel,
  CustomEquipmentItem,
  EquipmentCategoryId,
  EquipmentId,
  LocationId,
  LocationInventoryAssignment,
  LocationResistanceConfig,
  StandardEquipmentItem,
} from '@/models/types';

export const EQUIPMENT_CATALOG_VERSION = 2;

export interface EquipmentCategoryMeta {
  id: EquipmentCategoryId;
  label: string;
  defaultCapability: EquipmentId | 'unmapped';
}

export const EQUIPMENT_CATEGORIES: EquipmentCategoryMeta[] = [
  { id: 'small_weights', label: 'Small weights', defaultCapability: 'dumbbells' },
  { id: 'bars_plates', label: 'Bars & plates', defaultCapability: 'barbell' },
  { id: 'benches_racks', label: 'Benches & racks', defaultCapability: 'bench' },
  { id: 'cable_machines', label: 'Cable machines', defaultCapability: 'cable' },
  { id: 'resistance_bands', label: 'Resistance bands', defaultCapability: 'bands' },
  { id: 'balls_accessories', label: 'Exercise balls & more', defaultCapability: 'unmapped' },
  { id: 'plated_machines', label: 'Plated machines', defaultCapability: 'machines' },
  { id: 'weight_machines', label: 'Weight machines', defaultCapability: 'machines' },
  { id: 'rope_suspension', label: 'Rope & suspension', defaultCapability: 'pullup_bar' },
  { id: 'other', label: 'Other (Unmapped)', defaultCapability: 'unmapped' },
];

export const BAND_LEVEL_OPTIONS: Array<{ id: BandResistanceLevel; label: string }> = [
  { id: 'extra_light', label: 'Extra Light' },
  { id: 'light', label: 'Light' },
  { id: 'medium', label: 'Medium' },
  { id: 'heavy', label: 'Heavy' },
  { id: 'extra_heavy', label: 'Extra Heavy' },
];

export const WEIGHT_OPTIONS_LB: Record<string, number[]> = {
  dumbbells: [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 75, 80, 90, 100, 110, 120],
  kettlebells: [10, 15, 20, 25, 30, 35, 40, 45, 53, 62, 70, 80],
  medicine_ball: [4, 6, 8, 10, 12, 14, 16, 20, 25, 30],
  plates: [2.5, 5, 10, 25, 35, 45, 55],
  default: [5, 10, 15, 20, 25, 35, 45, 50, 75, 100],
};

export const STANDARD_EQUIPMENT_CATALOG: StandardEquipmentItem[] = [
  // ===================== SMALL WEIGHTS =====================
  {
    id: 'dumbbells',
    label: 'Dumbbells',
    category: 'small_weights',
    capability: 'dumbbells',
    resistanceKind: 'weights_lb',
    defaultSpec: '5–100 lb',
  },
  {
    id: 'kettlebells',
    label: 'Kettlebells',
    category: 'small_weights',
    capability: 'kettlebells',
    resistanceKind: 'weights_lb',
    defaultSpec: '15–53 lb',
  },
  {
    id: 'medicine_ball',
    label: 'Medicine Ball',
    category: 'small_weights',
    capability: 'unmapped',
    resistanceKind: 'weights_lb',
    defaultSpec: '8–20 lb',
  },

  // ===================== BARS & PLATES =====================
  {
    id: 'barbell',
    label: 'Barbells',
    category: 'bars_plates',
    capability: 'barbell',
    defaultSpec: '45 lb Olympic bar',
  },
  {
    id: 'plates',
    label: 'Plates',
    category: 'bars_plates',
    capability: 'barbell',
    resistanceKind: 'plates_lb',
    defaultSpec: '2.5–45 lb plates',
  },
  {
    id: 'ez_bar',
    label: 'EZ Bar',
    category: 'bars_plates',
    capability: 'barbell',
    defaultSpec: '15–25 lb',
  },
  {
    id: 'landmine',
    label: 'Landmine',
    category: 'bars_plates',
    capability: 'barbell',
  },
  {
    id: 'pvc_pipe',
    label: 'PVC Pipe',
    category: 'bars_plates',
    capability: 'unmapped',
  },
  {
    id: 'farmers_walk_handles',
    label: 'Farmer’s Walk Handles',
    category: 'bars_plates',
    capability: 'dumbbells',
    resistanceKind: 'weights_lb',
  },
  {
    id: 'trap_bar',
    label: 'Trap Bar',
    category: 'bars_plates',
    capability: 'barbell',
    defaultSpec: '45–60 lb hex bar',
  },
  {
    id: 'yoke',
    label: 'Yoke',
    category: 'bars_plates',
    capability: 'squat_rack',
  },

  // ===================== BENCHES & RACKS =====================
  {
    id: 'pullup_bar',
    label: 'Pull Up Bar',
    category: 'benches_racks',
    capability: 'pullup_bar',
  },
  {
    id: 'squat_rack',
    label: 'Squat Rack',
    category: 'benches_racks',
    capability: 'squat_rack',
  },
  {
    id: 'bench',
    label: 'Flat Bench',
    category: 'benches_racks',
    capability: 'bench',
  },
  {
    id: 'incline_bench',
    label: 'Incline Bench',
    category: 'benches_racks',
    capability: 'bench',
  },
  {
    id: 'decline_bench',
    label: 'Decline Bench',
    category: 'benches_racks',
    capability: 'bench',
  },
  {
    id: 'vertical_bench',
    label: 'Vertical Bench (Vertical Knee Raise)',
    category: 'benches_racks',
    capability: 'pullup_bar',
  },
  {
    id: 'reverse_hyper_bench',
    label: 'Reverse Hyper Bench',
    category: 'benches_racks',
    capability: 'unmapped',
  },
  {
    id: 'preacher_curl_bench',
    label: 'Preacher Curl Bench',
    category: 'benches_racks',
    capability: 'bench',
  },
  {
    id: 'back_extension_bench',
    label: 'Back Extension Bench',
    category: 'benches_racks',
    capability: 'unmapped',
  },
  {
    id: 'glute_ham_raise_bench',
    label: 'Glute Ham Raise Bench',
    category: 'benches_racks',
    capability: 'unmapped',
  },
  {
    id: 'dip_bar',
    label: 'Dip (Parallel) Bar',
    category: 'benches_racks',
    capability: 'pullup_bar',
  },

  // ===================== CABLE MACHINES =====================
  {
    id: 'cable',
    label: 'Crossover Cable',
    category: 'cable_machines',
    capability: 'cable',
  },
  {
    id: 'lat_pulldown_cable',
    label: 'Lat Pulldown Cable',
    category: 'cable_machines',
    capability: 'cable',
  },
  {
    id: 'hilo_pulley_cable',
    label: 'Hi-Lo Pulley Cable',
    category: 'cable_machines',
    capability: 'cable',
  },
  {
    id: 'row_cable',
    label: 'Row Cable',
    category: 'cable_machines',
    capability: 'cable',
  },
  {
    id: 'rope_cable',
    label: 'Rope Cable',
    category: 'cable_machines',
    capability: 'cable',
  },

  // ===================== RESISTANCE BANDS =====================
  {
    id: 'bands',
    label: 'Handle Bands',
    category: 'resistance_bands',
    capability: 'bands',
    resistanceKind: 'band_levels',
    defaultSpec: 'Light, Medium, Heavy',
  },
  {
    id: 'mini_loop_bands',
    label: 'Mini Loop Bands',
    category: 'resistance_bands',
    capability: 'bands',
    resistanceKind: 'band_levels',
    defaultSpec: 'Light, Medium, Heavy',
  },
  {
    id: 'loop_bands',
    label: 'Loop Bands',
    category: 'resistance_bands',
    capability: 'bands',
    resistanceKind: 'band_levels',
    defaultSpec: 'Light, Medium, Heavy',
  },

  // ===================== EXERCISE BALLS & MORE =====================
  {
    id: 'bosu_trainer',
    label: 'BOSU® Balance Trainer',
    category: 'balls_accessories',
    capability: 'unmapped',
  },
  {
    id: 'stability_ball',
    label: 'Stability (Swiss) Ball',
    category: 'balls_accessories',
    capability: 'unmapped',
  },
  {
    id: 'foam_roller',
    label: 'Foam Roller',
    category: 'balls_accessories',
    capability: 'unmapped',
  },
  {
    id: 'parallette_bars',
    label: 'Parallette Bars',
    category: 'balls_accessories',
    capability: 'unmapped',
  },
  {
    id: 'ab_wheel',
    label: 'Ab Wheel',
    category: 'balls_accessories',
    capability: 'unmapped',
  },
  {
    id: 'tire',
    label: 'Tire',
    category: 'balls_accessories',
    capability: 'unmapped',
  },
  {
    id: 'box',
    label: 'Box',
    category: 'balls_accessories',
    capability: 'unmapped',
  },
  {
    id: 'sled',
    label: 'Sled',
    category: 'balls_accessories',
    capability: 'unmapped',
    resistanceKind: 'weights_lb',
  },
  {
    id: 'cone',
    label: 'Cone',
    category: 'balls_accessories',
    capability: 'unmapped',
  },
  {
    id: 'platforms',
    label: 'Platforms',
    category: 'balls_accessories',
    capability: 'unmapped',
  },

  // ===================== PLATED MACHINES =====================
  {
    id: 'machines',
    label: 'Leg Press',
    category: 'plated_machines',
    capability: 'machines',
  },
  {
    id: 'smith_machine',
    label: 'Smith Machine',
    category: 'plated_machines',
    capability: 'machines',
  },
  {
    id: 'hammer_strength_machine',
    label: 'Hammer Strength (Leverage) Machine (all forms)',
    category: 'plated_machines',
    capability: 'machines',
  },
  {
    id: 't_bar',
    label: 'T Bar',
    category: 'plated_machines',
    capability: 'machines',
  },

  // ===================== WEIGHT MACHINES =====================
  {
    id: 'ab_crunch_machine',
    label: 'Ab Crunch Machine',
    category: 'weight_machines',
    capability: 'machines',
  },
  {
    id: 'preacher_curl_machine',
    label: 'Preacher Curl Machine',
    category: 'weight_machines',
    capability: 'machines',
  },
  {
    id: 'bicep_curl_machine',
    label: 'Bicep Curl Machine',
    category: 'weight_machines',
    capability: 'machines',
  },
  {
    id: 'bench_press_machine',
    label: 'Bench Press Machine',
    category: 'weight_machines',
    capability: 'machines',
  },
  {
    id: 'leg_press_machine',
    label: 'Leg Press Machine',
    category: 'weight_machines',
    capability: 'machines',
  },
  {
    id: 'fly_machine',
    label: 'Fly Machine',
    category: 'weight_machines',
    capability: 'machines',
  },
  {
    id: 'thigh_adductor_machine',
    label: 'Thigh Adductor Machine',
    category: 'weight_machines',
    capability: 'machines',
  },
  {
    id: 'leg_extension_machine',
    label: 'Leg Extension Machine',
    category: 'weight_machines',
    capability: 'machines',
  },
  {
    id: 'hack_squat_machine',
    label: 'Hack Squat Machine',
    category: 'weight_machines',
    capability: 'machines',
  },
  {
    id: 'pendulum_squat_machine',
    label: 'Pendulum Squat Machine',
    category: 'weight_machines',
    capability: 'machines',
  },
  {
    id: 'hip_thrust_machine',
    label: 'Hip Thrust Machine',
    category: 'weight_machines',
    capability: 'machines',
  },
  {
    id: 'torso_rotation_machine',
    label: 'Torso Rotation Machine',
    category: 'weight_machines',
    capability: 'machines',
  },
  {
    id: 'belt_squat_machine',
    label: 'Belt Squat Machine',
    category: 'weight_machines',
    capability: 'machines',
  },
  {
    id: 'tricep_dip_machine',
    label: 'Tricep Dip Machine',
    category: 'weight_machines',
    capability: 'machines',
  },
  {
    id: 'thigh_abductor_machine',
    label: 'Thigh Abductor Machine',
    category: 'weight_machines',
    capability: 'machines',
  },
  {
    id: 'assisted_weight_machine',
    label: 'Assisted Weight Machine',
    category: 'weight_machines',
    capability: 'machines',
  },
  {
    id: 'calf_raise_machine',
    label: 'Calf Raise Machine',
    category: 'weight_machines',
    capability: 'machines',
  },
  {
    id: 'squat_machine',
    label: 'Squat Machine',
    category: 'weight_machines',
    capability: 'machines',
  },
  {
    id: 'glute_kickback_machine',
    label: 'Glute Kickback Machine',
    category: 'weight_machines',
    capability: 'machines',
  },
  {
    id: 'freemotion_machine',
    label: 'Freemotion Machine (all forms)',
    category: 'weight_machines',
    capability: 'cable',
  },
  {
    id: 'row_machine',
    label: 'Row Machine',
    category: 'weight_machines',
    capability: 'machines',
  },
  {
    id: 'triceps_extension_machine',
    label: 'Triceps Extension Machine',
    category: 'weight_machines',
    capability: 'machines',
  },
  {
    id: 'shoulder_press_machine',
    label: 'Shoulder Press Machine',
    category: 'weight_machines',
    capability: 'machines',
  },
  {
    id: 'leg_curl_machine',
    label: 'Leg Curl Machine',
    category: 'weight_machines',
    capability: 'machines',
  },
  {
    id: 'shoulder_shrug_machine',
    label: 'Shoulder Shrug Machine',
    category: 'weight_machines',
    capability: 'machines',
  },
  {
    id: 'back_extension_machine',
    label: 'Back Extension Machine',
    category: 'weight_machines',
    capability: 'machines',
  },

  // ===================== ROPE & SUSPENSION =====================
  {
    id: 'trx',
    label: 'TRX',
    category: 'rope_suspension',
    capability: 'pullup_bar',
  },
  {
    id: 'battle_ropes',
    label: 'Battle Ropes',
    category: 'rope_suspension',
    capability: 'unmapped',
  },
  {
    id: 'rings',
    label: 'Rings',
    category: 'rope_suspension',
    capability: 'pullup_bar',
  },
  {
    id: 'jump_rope',
    label: 'Rope',
    category: 'rope_suspension',
    capability: 'jump_rope',
  },
];

export const STANDARD_CATALOG_MAP: Record<string, StandardEquipmentItem> = Object.fromEntries(
  STANDARD_EQUIPMENT_CATALOG.map((item) => [item.id, item]),
);

export const CAPABILITY_OPTIONS: Array<{ id: EquipmentId | 'unmapped'; label: string }> = [
  { id: 'barbell', label: 'Barbell / Specialty Bar' },
  { id: 'dumbbells', label: 'Dumbbells / Free Weights' },
  { id: 'kettlebells', label: 'Kettlebells' },
  { id: 'bench', label: 'Bench / Pressing Surface' },
  { id: 'squat_rack', label: 'Squat Rack / Stand' },
  { id: 'pullup_bar', label: 'Pull-up / Hanging Bar' },
  { id: 'cable', label: 'Cable / Pulley System' },
  { id: 'bands', label: 'Resistance Bands' },
  { id: 'machines', label: 'Strength Machine' },
  { id: 'jump_rope', label: 'Rope / Conditioning' },
  { id: 'unmapped', label: 'Other / Tracking Only (Does not auto-qualify exercises)' },
];

export function formatResistanceConfig(config?: LocationResistanceConfig): string | undefined {
  if (!config) return undefined;

  if (config.kind === 'band_levels') {
    const levels = config.bandLevels ?? [];
    if (levels.length === 0) return undefined;
    return levels
      .map((l) => BAND_LEVEL_OPTIONS.find((opt) => opt.id === l)?.label ?? l)
      .join(', ');
  }

  if (config.kind === 'plates_lb') {
    const weights = [...(config.weightsLb ?? [])].sort((a, b) => a - b);
    if (weights.length === 0) return undefined;
    return `${weights.join(', ')} lb plates`;
  }

  // weights_lb
  if (
    typeof config.minWeightLb === 'number' &&
    typeof config.maxWeightLb === 'number' &&
    config.maxWeightLb >= config.minWeightLb
  ) {
    const step = config.incrementLb ? ` (${config.incrementLb} lb steps)` : '';
    return `${config.minWeightLb}–${config.maxWeightLb} lb${step}`;
  }

  const weights = [...(config.weightsLb ?? [])].sort((a, b) => a - b);
  if (weights.length === 0) return undefined;
  if (weights.length <= 5) return `${weights.join(', ')} lb`;
  return `${weights[0]}–${weights[weights.length - 1]} lb (${weights.length} sizes)`;
}

export function getDefaultResistanceConfig(
  locationId: Exclude<LocationId, 'no_equipment'>,
  equipmentId: string,
): LocationResistanceConfig | undefined {
  const item = STANDARD_CATALOG_MAP[equipmentId];
  if (!item?.resistanceKind) return undefined;

  if (item.resistanceKind === 'band_levels') {
    return {
      kind: 'band_levels',
      bandLevels: ['light', 'medium', 'heavy'],
    };
  }

  if (item.resistanceKind === 'plates_lb') {
    return {
      kind: 'plates_lb',
      weightsLb: locationId === 'gym' ? [2.5, 5, 10, 25, 35, 45] : [2.5, 5, 10, 25, 45],
    };
  }

  if (equipmentId === 'dumbbells') {
    if (locationId === 'gym') {
      return {
        kind: 'weights_lb',
        minWeightLb: 5,
        maxWeightLb: 120,
        incrementLb: 5,
        weightsLb: [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 75, 80, 90, 100, 110, 120],
      };
    }
    return {
      kind: 'weights_lb',
      minWeightLb: 5,
      maxWeightLb: 50,
      incrementLb: 5,
      weightsLb: [5, 10, 15, 20, 25, 30, 35, 40, 45, 50],
    };
  }

  if (equipmentId === 'kettlebells') {
    return {
      kind: 'weights_lb',
      minWeightLb: 20,
      maxWeightLb: locationId === 'gym' ? 70 : 45,
      weightsLb: locationId === 'gym' ? [20, 25, 35, 45, 53, 62, 70] : [20, 35, 45],
    };
  }

  if (equipmentId === 'medicine_ball') {
    return {
      kind: 'weights_lb',
      minWeightLb: 8,
      maxWeightLb: 20,
      weightsLb: [8, 12, 16, 20],
    };
  }

  return { kind: 'weights_lb', weightsLb: [25, 45] };
}

export function makeAssignmentId(
  locationId: Exclude<LocationId, 'no_equipment'>,
  equipmentType: 'standard' | 'custom',
  equipmentId: string,
): string {
  return `${locationId}__${equipmentType}__${equipmentId}`;
}

export function createDefaultInventoryAssignments(
  locationEquipment: Record<LocationId, EquipmentId[]>,
  nowISO: string = new Date().toISOString(),
): LocationInventoryAssignment[] {
  const assignments: LocationInventoryAssignment[] = [];
  const locations: Array<Exclude<LocationId, 'no_equipment'>> = ['gym', 'hotel', 'home'];

  // Extra standard items sensibly included by default at Gym
  const gymExtras = ['plates', 'incline_bench', 'lat_pulldown_cable', 'row_cable'];

  for (const loc of locations) {
    const baseIds = new Set<string>(locationEquipment[loc] ?? []);
    if (loc === 'gym' && baseIds.has('barbell')) {
      for (const extra of gymExtras) baseIds.add(extra);
    }

    for (const eqId of baseIds) {
      if (eqId === 'bodyweight') continue;
      const resistanceConfig = getDefaultResistanceConfig(loc, eqId);
      const spec =
        formatResistanceConfig(resistanceConfig) ?? STANDARD_CATALOG_MAP[eqId]?.defaultSpec;

      assignments.push({
        id: makeAssignmentId(loc, 'standard', eqId),
        locationId: loc,
        equipmentType: 'standard',
        equipmentId: eqId,
        configNote: spec,
        ...(resistanceConfig ? { resistanceConfig } : {}),
        assignedAt: nowISO,
        updatedAt: nowISO,
      });
    }
  }
  return assignments;
}

/**
 * Resolves the effective EquipmentId capability set for a given location from
 * explicit LocationInventoryAssignments + CustomEquipmentItems.
 *
 * - 'no_equipment' is treated strictly as a workout constraint (returns ['bodyweight']).
 * - Unmapped items ('unmapped') NEVER silently qualify for exercises requiring specific gear.
 */
export function resolveEffectiveEquipmentForLocation(
  locationId: LocationId,
  assignments: LocationInventoryAssignment[],
  customEquipment: CustomEquipmentItem[],
  fallbackLocationEquipment?: Record<LocationId, EquipmentId[]>,
): EquipmentId[] {
  if (locationId === 'no_equipment') {
    return ['bodyweight'];
  }

  const locationAssignments = assignments.filter((a) => a.locationId === locationId);
  if (locationAssignments.length === 0 && fallbackLocationEquipment) {
    return fallbackLocationEquipment[locationId] ?? [];
  }

  const customMap = new Map(customEquipment.map((item) => [item.id, item]));
  const capabilities = new Set<EquipmentId>();

  for (const assignment of locationAssignments) {
    if (assignment.equipmentType === 'standard') {
      const std = STANDARD_CATALOG_MAP[assignment.equipmentId];
      if (std && std.capability !== 'unmapped') {
        capabilities.add(std.capability);
      }
    } else {
      const custom = customMap.get(assignment.equipmentId);
      if (custom && custom.capabilityTag !== 'unmapped') {
        capabilities.add(custom.capabilityTag);
      }
    }
  }

  return Array.from(capabilities);
}

/**
 * Returns the maximum configured weight (lb) available at a location for a variable-resistance
 * capability (e.g. dumbbells capped at 50 lb at Hotel vs 120 lb at Gym), if configured.
 */
export function getLocationMaxWeightForCapability(
  locationId: LocationId,
  capability: EquipmentId,
  assignments: LocationInventoryAssignment[],
): number | null {
  if (locationId === 'no_equipment') return null;

  let maxAvailable: number | null = null;
  for (const a of assignments) {
    if (a.locationId !== locationId || a.equipmentType !== 'standard') continue;
    const item = STANDARD_CATALOG_MAP[a.equipmentId];
    if (!item || item.capability !== capability || !a.resistanceConfig) continue;

    const cfg = a.resistanceConfig;
    // Only 'weights_lb' configs represent a max usable unit/stack load; 'plates_lb' lists
    // individual plate denominations (e.g. 45 lb) and 'band_levels' has no lb ceiling.
    if (cfg.kind !== 'weights_lb') continue;

    const candidateMax =
      typeof cfg.maxWeightLb === 'number'
        ? cfg.maxWeightLb
        : cfg.weightsLb && cfg.weightsLb.length > 0
          ? Math.max(...cfg.weightsLb)
          : null;

    if (candidateMax !== null) {
      maxAvailable = maxAvailable === null ? candidateMax : Math.max(maxAvailable, candidateMax);
    }
  }
  return maxAvailable;
}

export function getCategoryLabel(categoryId: EquipmentCategoryId): string {
  return EQUIPMENT_CATEGORIES.find((c) => c.id === categoryId)?.label ?? 'Other';
}
