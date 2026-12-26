import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Camera, Check, ImagePlus, Loader2, Trash2, Upload } from 'lucide-react';
import { BottomSheet } from '@/components/ui/BottomSheet';
import {
  CAPABILITY_OPTIONS,
  EQUIPMENT_CATEGORIES,
} from '@/data/equipmentCatalog';
import { LOCATION_META } from '@/data/metadata';
import type {
  CustomEquipmentItem,
  EquipmentCategoryId,
  EquipmentId,
  LocationId,
  LocationInventoryAssignment,
} from '@/models/types';
import {
  uploadCustomEquipmentPhoto,
  validateEquipmentPhotoFile,
} from '@/services/workoutSyncService';
import { useAuthStore } from '@/stores/authStore';
import { useWorkoutStore } from '@/stores/useWorkoutStore';
import { triggerHaptic } from '@/utils/haptics';

type MutableLocationId = Exclude<LocationId, 'no_equipment'>;
const ASSIGNABLE_LOCATIONS: MutableLocationId[] = ['gym', 'hotel', 'home'];

interface CustomEquipmentModalProps {
  isOpen: boolean;
  editingItem?: CustomEquipmentItem | null;
  defaultLocation: LocationId;
  onClose: () => void;
}

function createEquipmentId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `eq-${crypto.randomUUID()}`;
  }
  return `eq-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

async function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('Could not read the selected image.'));
    reader.readAsDataURL(file);
  });
}

async function compressImageFileToDataUrl(file: File, maxDim = 800, quality = 0.78): Promise<string> {
  const rawDataUrl = await fileToDataUrl(file);
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return rawDataUrl;
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(rawDataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const compressed = canvas.toDataURL('image/jpeg', quality);
        resolve(compressed && compressed.length < rawDataUrl.length ? compressed : rawDataUrl);
      } catch {
        resolve(rawDataUrl);
      }
    };
    img.onerror = () => resolve(rawDataUrl);
    img.src = rawDataUrl;
  });
}

export function CustomEquipmentModal({
  isOpen,
  editingItem,
  defaultLocation,
  onClose,
}: CustomEquipmentModalProps) {
  const user = useAuthStore((s) => s.user);
  const isOnline = useAuthStore((s) => s.isOnline);
  const locationInventory = useWorkoutStore((s) => s.locationInventory);
  const upsertCustomEquipment = useWorkoutStore((s) => s.upsertCustomEquipment);
  const deleteCustomEquipmentItem = useWorkoutStore((s) => s.deleteCustomEquipmentItem);

  const [itemId, setItemId] = useState<string>(() => editingItem?.id ?? createEquipmentId());
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<EquipmentCategoryId>('small_weights');
  const [capabilityTag, setCapabilityTag] = useState<EquipmentId | 'unmapped'>('dumbbells');
  const [specs, setSpecs] = useState('');
  const [photoPath, setPhotoPath] = useState<string | undefined>(undefined);
  const [photoUrl, setPhotoUrl] = useState<string | undefined>(undefined);
  const [pendingPhotoDataUrl, setPendingPhotoDataUrl] = useState<string | undefined>(undefined);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [localPreviewUrl, setLocalPreviewUrl] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const [selectedLocs, setSelectedLocs] = useState<Record<MutableLocationId, boolean>>({
    gym: false,
    hotel: false,
    home: false,
  });
  const [locConfigs, setLocConfigs] = useState<Record<MutableLocationId, string>>({
    gym: '',
    hotel: '',
    home: '',
  });

  const isSubmittingRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setPhotoError(null);
    setFormError(null);
    setPendingFile(null);
    setLocalPreviewUrl(null);

    if (editingItem) {
      setItemId(editingItem.id);
      setTitle(editingItem.title);
      setDescription(editingItem.description);
      setCategory(editingItem.category);
      setCapabilityTag(editingItem.capabilityTag);
      setSpecs(editingItem.specs ?? '');
      setPhotoPath(editingItem.photoPath);
      setPhotoUrl(editingItem.photoUrl);
      setPendingPhotoDataUrl(editingItem.pendingPhotoDataUrl);

      const existingAssignments = locationInventory.filter(
        (a: LocationInventoryAssignment) =>
          a.equipmentType === 'custom' && a.equipmentId === editingItem.id,
      );
      const locMap: Record<MutableLocationId, boolean> = {
        gym: false,
        hotel: false,
        home: false,
      };
      const cfgMap: Record<MutableLocationId, string> = {
        gym: '',
        hotel: '',
        home: '',
      };
      for (const a of existingAssignments) {
        locMap[a.locationId] = true;
        cfgMap[a.locationId] = a.configNote ?? '';
      }
      setSelectedLocs(locMap);
      setLocConfigs(cfgMap);
    } else {
      setItemId(createEquipmentId());
      setTitle('');
      setDescription('');
      setCategory('small_weights');
      setCapabilityTag('dumbbells');
      setSpecs('');
      setPhotoPath(undefined);
      setPhotoUrl(undefined);
      setPendingPhotoDataUrl(undefined);
      setSelectedLocs({
        gym: defaultLocation === 'gym',
        hotel: defaultLocation === 'hotel',
        home: defaultLocation === 'home',
      });
      setLocConfigs({ gym: '', hotel: '', home: '' });
    }
  }, [isOpen, editingItem, defaultLocation, locationInventory]);

  const handleCategoryChange = (nextCategory: EquipmentCategoryId) => {
    setCategory(nextCategory);
    const meta = EQUIPMENT_CATEGORIES.find((c) => c.id === nextCategory);
    if (meta) {
      setCapabilityTag(meta.defaultCapability);
    }
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const validation = validateEquipmentPhotoFile(file);
    if (validation) {
      setPhotoError(validation);
      return;
    }

    setPhotoError(null);
    setPendingFile(file);
    try {
      const preview = await compressImageFileToDataUrl(file);
      setLocalPreviewUrl(preview);
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : 'Unable to preview image.');
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (isSubmittingRef.current) return;

    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setFormError('Please enter an equipment title.');
      return;
    }

    setFormError(null);
    setPhotoError(null);
    isSubmittingRef.current = true;
    setIsSaving(true);

    try {
      let nextPhotoPath = photoPath;
      let nextPhotoUrl = photoUrl;
      let nextPendingPhotoDataUrl = pendingPhotoDataUrl;

      if (pendingFile) {
        if (user && isOnline) {
          try {
            const uploaded = await uploadCustomEquipmentPhoto(user.uid, itemId, pendingFile);
            nextPhotoPath = uploaded.photoPath;
            nextPhotoUrl = uploaded.photoUrl;
            nextPendingPhotoDataUrl = undefined;
          } catch (uploadErr) {
            // Preserve all entered form fields so the user can retry or remove the photo
            const msg =
              uploadErr instanceof Error
                ? uploadErr.message
                : 'Photo upload failed. Your details are preserved—retry or remove the photo to save.';
            setPhotoError(msg);
            isSubmittingRef.current = false;
            setIsSaving(false);
            return;
          }
        } else if (localPreviewUrl) {
          // Offline / signed-out mode: store compressed photo locally and queue for Storage upload once online
          nextPendingPhotoDataUrl = localPreviewUrl;
          nextPhotoPath = undefined;
          nextPhotoUrl = undefined;
        }
      }

      const nowISO = new Date().toISOString();
      const item: CustomEquipmentItem = {
        id: itemId,
        ownerUid: user?.uid ?? editingItem?.ownerUid ?? 'local',
        title: trimmedTitle,
        description: description.trim(),
        category,
        capabilityTag,
        specs: specs.trim() || undefined,
        photoPath: nextPhotoPath,
        photoUrl: nextPhotoUrl,
        pendingPhotoDataUrl: nextPendingPhotoDataUrl,
        createdAt: editingItem?.createdAt ?? nowISO,
        updatedAt: nowISO,
      };

      const assignedLocations = ASSIGNABLE_LOCATIONS.filter((loc) => selectedLocs[loc]).map(
        (loc) => ({
          locationId: loc,
          configNote: locConfigs[loc].trim() || undefined,
        }),
      );

      triggerHaptic('success');
      upsertCustomEquipment(item, assignedLocations);
      onClose();
    } finally {
      isSubmittingRef.current = false;
      setIsSaving(false);
    }
  };

  const handleDelete = () => {
    if (!editingItem) return;
    triggerHaptic('medium');
    deleteCustomEquipmentItem(editingItem.id);
    onClose();
  };

  const displayPreview = localPreviewUrl ?? photoUrl ?? pendingPhotoDataUrl;

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={onClose}
      title={editingItem ? 'Edit Custom Equipment' : 'Add Custom Equipment'}
      subtitle="Private to your account and explicitly assigned per location"
      maxWidthClass="sm:max-w-[500px]"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Photo Capture / Upload */}
        <div className="space-y-2">
          <span className="block text-xs font-medium text-lavender">
            Photo (optional · JPEG/PNG/WebP, max 5 MB)
          </span>

          <div className="flex items-center gap-3">
            {displayPreview ? (
              <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-2xl border border-white/15 bg-surface-subtle">
                <img
                  src={displayPreview}
                  alt={title || 'Equipment preview'}
                  className="h-full w-full object-cover"
                />
              </div>
            ) : (
              <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl border border-dashed border-white/15 bg-surface-subtle text-lavender">
                <ImagePlus className="h-6 w-6" aria-hidden="true" />
              </div>
            )}

            <div className="flex flex-1 flex-wrap gap-2">
              <button
                type="button"
                onClick={() => cameraInputRef.current?.click()}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-white/10 bg-surface-subtle px-3 py-2 text-xs font-medium text-white hover:border-white/25 transition"
              >
                <Camera className="h-4 w-4 text-sun" aria-hidden="true" />
                <span>Take Photo</span>
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-white/10 bg-surface-subtle px-3 py-2 text-xs font-medium text-white hover:border-white/25 transition"
              >
                <Upload className="h-4 w-4 text-lavender-bright" aria-hidden="true" />
                <span>Choose Image</span>
              </button>
              {displayPreview && (
                <button
                  type="button"
                  onClick={() => {
                    setPendingFile(null);
                    setLocalPreviewUrl(null);
                    setPhotoUrl(undefined);
                    setPhotoPath(undefined);
                    setPendingPhotoDataUrl(undefined);
                    setPhotoError(null);
                  }}
                  className="min-h-[42px] rounded-xl px-2.5 text-xs text-lavender hover:text-coral transition"
                >
                  Remove
                </button>
              )}
            </div>

            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleFileChange}
              className="hidden"
            />
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
              onChange={handleFileChange}
              className="hidden"
            />
          </div>

          {photoError && (
            <p role="alert" className="text-xs text-coral">
              {photoError}
            </p>
          )}
          {!photoError && (pendingFile || pendingPhotoDataUrl) && (!isOnline || !user) && (
            <p className="text-[11.5px] text-lavender">
              {user
                ? 'Offline — photo will be saved locally and uploaded automatically when you reconnect.'
                : 'Photo will be saved locally and can upload to your cloud account if you sign in later.'}
            </p>
          )}
        </div>

        {/* Title & Description */}
        <div className="space-y-3">
          <div>
            <label htmlFor="custom-eq-title" className="block text-xs font-medium text-lavender mb-1">
              Title *
            </label>
            <input
              id="custom-eq-title"
              type="text"
              maxLength={80}
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Hex Trap Bar, Adjustable Dumbbells, Gymnastic Rings"
              className="w-full min-h-[44px] rounded-xl border border-white/10 bg-surface-subtle px-3.5 text-sm text-white placeholder:text-lavender-dim focus:border-coral focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="custom-eq-desc" className="block text-xs font-medium text-lavender mb-1">
              Short Description
            </label>
            <input
              id="custom-eq-desc"
              type="text"
              maxLength={140}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g. High & low handles, fits Olympic plates"
              className="w-full min-h-[44px] rounded-xl border border-white/10 bg-surface-subtle px-3.5 text-sm text-white placeholder:text-lavender-dim focus:border-coral focus:outline-none"
            />
          </div>
        </div>

        {/* Category & Capability Tag */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="custom-eq-category" className="block text-xs font-medium text-lavender mb-1">
              Category
            </label>
            <select
              id="custom-eq-category"
              value={category}
              onChange={(e) => handleCategoryChange(e.target.value as EquipmentCategoryId)}
              className="w-full min-h-[44px] rounded-xl border border-white/10 bg-surface-subtle px-3 text-sm text-white focus:border-coral focus:outline-none"
            >
              {EQUIPMENT_CATEGORIES.map((cat) => (
                <option key={cat.id} value={cat.id} className="bg-surface text-white">
                  {cat.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="custom-eq-cap" className="block text-xs font-medium text-lavender mb-1">
              Workout Generator Role
            </label>
            <select
              id="custom-eq-cap"
              value={capabilityTag}
              onChange={(e) => setCapabilityTag(e.target.value as EquipmentId | 'unmapped')}
              className="w-full min-h-[44px] rounded-xl border border-white/10 bg-surface-subtle px-3 text-sm text-white focus:border-coral focus:outline-none"
            >
              {CAPABILITY_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id} className="bg-surface text-white">
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {capabilityTag === 'unmapped' && (
          <p className="rounded-xl border border-white/[0.08] bg-surface-subtle px-3 py-2 text-[11.5px] text-lavender">
            Unmapped items are tracked in your inventory without silently qualifying for exercises
            that require specific gear.
          </p>
        )}

        {/* Default Specs */}
        <div>
          <label htmlFor="custom-eq-specs" className="block text-xs font-medium text-lavender mb-1">
            Specs (optional — weights, band tension, notes)
          </label>
          <input
            id="custom-eq-specs"
            type="text"
            maxLength={100}
            value={specs}
            onChange={(e) => setSpecs(e.target.value)}
            placeholder="e.g. 5–52.5 lb adjustable, or 15–65 lb bands"
            className="w-full min-h-[44px] rounded-xl border border-white/10 bg-surface-subtle px-3.5 text-sm text-white placeholder:text-lavender-dim focus:border-coral focus:outline-none"
          />
        </div>

        {/* Explicit Per-Location Assignments & Independent Config */}
        <div className="space-y-2 pt-1">
          <span className="block text-xs font-medium text-lavender">
            Assign to Locations (explicit — independent config per location)
          </span>
          <div className="space-y-2">
            {ASSIGNABLE_LOCATIONS.map((locId) => {
              const checked = selectedLocs[locId];
              return (
                <div
                  key={locId}
                  className={`rounded-2xl border p-3 transition ${
                    checked
                      ? 'border-sun/30 bg-surface-elevated'
                      : 'border-white/[0.06] bg-surface-subtle'
                  }`}
                >
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={checked}
                    onClick={() => {
                      triggerHaptic('light');
                      setSelectedLocs((prev) => ({ ...prev, [locId]: !prev[locId] }));
                    }}
                    className="flex w-full items-center justify-between gap-2 text-left"
                  >
                    <span className="text-sm font-medium text-white">
                      {LOCATION_META[locId].label}
                    </span>
                    <span
                      className={`flex h-5 w-5 items-center justify-center rounded-full ${
                        checked ? 'bg-sun text-canvas' : 'border border-white/25'
                      }`}
                    >
                      {checked && <Check className="h-3 w-3 stroke-[3]" />}
                    </span>
                  </button>

                  {checked && (
                    <input
                      type="text"
                      value={locConfigs[locId]}
                      onChange={(e) =>
                        setLocConfigs((prev) => ({ ...prev, [locId]: e.target.value }))
                      }
                      placeholder={`Optional ${LOCATION_META[locId].label}-specific config (e.g. max weight)`}
                      aria-label={`${LOCATION_META[locId].label} specific configuration`}
                      className="mt-2.5 w-full min-h-[38px] rounded-xl border border-white/10 bg-surface-subtle px-3 text-xs text-white placeholder:text-lavender-dim focus:border-coral focus:outline-none"
                    />
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {formError && (
          <p role="alert" className="text-xs text-coral">
            {formError}
          </p>
        )}

        {/* Actions */}
        <div className="flex items-center gap-2.5 pt-2">
          {editingItem && (
            <button
              type="button"
              onClick={handleDelete}
              aria-label={`Delete ${editingItem.title}`}
              className="flex h-[50px] w-[50px] shrink-0 items-center justify-center rounded-full border border-coral/35 bg-coral-muted text-coral hover:bg-coral/25 transition"
            >
              <Trash2 className="h-4.5 w-4.5" />
            </button>
          )}
          <button
            type="submit"
            disabled={isSaving}
            className="flex flex-1 min-h-[50px] items-center justify-center gap-2 rounded-full bg-coral px-5 py-3 text-[15px] font-semibold text-white shadow-coral hover:bg-coral-hover disabled:opacity-60 transition"
          >
            {isSaving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            <span>{editingItem ? 'Save Changes' : 'Save Equipment'}</span>
          </button>
        </div>
      </form>
    </BottomSheet>
  );
}
