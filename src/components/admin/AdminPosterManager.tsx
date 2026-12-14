import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Crop,
  Edit3,
  FlipHorizontal,
  Image as ImageIcon,
  RotateCcw,
  RotateCw,
  Search,
  SlidersHorizontal,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import { Course, Lesson, PosterAsset } from '../../types';
import {
  createPosterRecord,
  deletePosterRecord,
  updateCourse,
  updateLesson,
  updatePosterRecord,
} from '../../lib/db';

interface AdminPosterManagerProps {
  courses: Course[];
  lessons: Lesson[];
  posters: PosterAsset[];
  onRefresh: () => Promise<void>;
}

type AspectPreset = '16:9' | '4:3' | '1:1' | 'free';

const ALLOWED_IMAGE_EXTS = ['.jpg', '.jpeg', '.png', '.webp'];
const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);

function isSupportedImageFile(file: File): boolean {
  const lower = file.name.toLowerCase();
  const hasExt = ALLOWED_IMAGE_EXTS.some((ext) => lower.endsWith(ext));
  return hasExt || ALLOWED_IMAGE_MIMES.has(file.type.toLowerCase());
}

export function AdminPosterManager({
  courses,
  lessons,
  posters,
  onRefresh,
}: AdminPosterManagerProps) {
  const { getIdToken, siteSettings } = useApp();

  // Form / Upload State
  const [editingPoster, setEditingPoster] = useState<PosterAsset | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [targetType, setTargetType] = useState<'course' | 'lesson' | 'general'>('course');
  const [selectedCourseId, setSelectedCourseId] = useState('');
  const [selectedLessonId, setSelectedLessonId] = useState('');

  // Image Source & Crop/Adjust State
  const [sourceImageUrl, setSourceImageUrl] = useState<string | null>(null);
  const [sourceFileName, setSourceFileName] = useState<string>('poster.jpg');
  const [outputFormat, setOutputFormat] = useState<'image/jpeg' | 'image/png' | 'image/webp'>('image/jpeg');
  const [aspectPreset, setAspectPreset] = useState<AspectPreset>('16:9');
  const [zoom, setZoom] = useState(1);
  const [panX, setPanX] = useState(0);
  const [panY, setPanY] = useState(0);
  const [rotationDeg, setRotationDeg] = useState(0);
  const [flipH, setFlipH] = useState(false);
  const [brightness, setBrightness] = useState(100);
  const [contrast, setContrast] = useState(100);
  const [saturation, setSaturation] = useState(100);

  const [loadedImg, setLoadedImg] = useState<HTMLImageElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const dragStartRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [uploading, setUploading] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Library Filter State
  const [search, setSearch] = useState('');
  const [filterTarget, setFilterTarget] = useState<'all' | 'course' | 'lesson' | 'general'>('all');

  const courseLessons = lessons.filter((l) => l.courseId === selectedCourseId);
  const courseMap = new Map(courses.map((c) => [c.id, c]));
  const lessonMap = new Map(lessons.map((l) => [l.id, l]));

  // Load image into HTMLImageElement whenever sourceImageUrl changes
  useEffect(() => {
    if (!sourceImageUrl) {
      setLoadedImg(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => setLoadedImg(img);
    img.onerror = () => setErrorMsg('Could not load image preview.');
    img.src = sourceImageUrl;
  }, [sourceImageUrl]);

  // Draw live cropped & adjusted preview onto canvas
  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas || !loadedImg) return;

    const aspectRatio =
      aspectPreset === '16:9'
        ? 16 / 9
        : aspectPreset === '4:3'
          ? 4 / 3
          : aspectPreset === '1:1'
            ? 1
            : loadedImg.width / Math.max(1, loadedImg.height);

    const outW = 720;
    const outH = Math.round(outW / aspectRatio);
    canvas.width = outW;
    canvas.height = outH;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, outW, outH);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, outW, outH);

    ctx.save();
    ctx.filter = `brightness(${brightness}%) contrast(${contrast}%) saturate(${saturation}%)`;

    // Cover-fit calculation considering rotation
    const isRotated90 = Math.abs(rotationDeg % 180) === 90;
    const effW = isRotated90 ? loadedImg.height : loadedImg.width;
    const effH = isRotated90 ? loadedImg.width : loadedImg.height;
    const baseScale = Math.max(outW / effW, outH / effH);
    const scale = baseScale * zoom;

    ctx.translate(outW / 2 + panX * (outW / 360), outH / 2 + panY * (outH / 240));
    ctx.rotate((rotationDeg * Math.PI) / 180);
    ctx.scale(flipH ? -scale : scale, scale);
    ctx.drawImage(loadedImg, -loadedImg.width / 2, -loadedImg.height / 2);
    ctx.restore();
  }, [loadedImg, aspectPreset, zoom, panX, panY, rotationDeg, flipH, brightness, contrast, saturation]);

  const resetAdjustments = () => {
    setZoom(1);
    setPanX(0);
    setPanY(0);
    setRotationDeg(0);
    setFlipH(false);
    setBrightness(100);
    setContrast(100);
    setSaturation(100);
  };

  const resetForm = () => {
    setEditingPoster(null);
    setTitle('');
    setDescription('');
    setTargetType('course');
    setSelectedCourseId('');
    setSelectedLessonId('');
    if (sourceImageUrl && sourceImageUrl.startsWith('blob:')) {
      URL.revokeObjectURL(sourceImageUrl);
    }
    setSourceImageUrl(null);
    setSourceFileName('poster.jpg');
    resetAdjustments();
  };

  const handleFileSelect = (file: File | null) => {
    setErrorMsg(null);
    setStatusMsg(null);
    if (!file) return;
    if (!isSupportedImageFile(file)) {
      setErrorMsg('Unsupported image format. Please choose a JPG, JPEG, PNG, or WEBP image.');
      return;
    }

    if (sourceImageUrl && sourceImageUrl.startsWith('blob:')) {
      URL.revokeObjectURL(sourceImageUrl);
    }
    const objUrl = URL.createObjectURL(file);
    setSourceImageUrl(objUrl);
    setSourceFileName(file.name);

    const lower = file.name.toLowerCase();
    if (lower.endsWith('.png')) setOutputFormat('image/png');
    else if (lower.endsWith('.webp')) setOutputFormat('image/webp');
    else setOutputFormat('image/jpeg');

    if (!title.trim()) {
      setTitle(file.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' '));
    }
    resetAdjustments();
  };

  const renderCroppedBlob = async (): Promise<Blob> => {
    if (!loadedImg) throw new Error('No image loaded.');

    const aspectRatio =
      aspectPreset === '16:9'
        ? 16 / 9
        : aspectPreset === '4:3'
          ? 4 / 3
          : aspectPreset === '1:1'
            ? 1
            : loadedImg.width / Math.max(1, loadedImg.height);

    const outW = 1280;
    const outH = Math.round(outW / aspectRatio);
    const exportCanvas = document.createElement('canvas');
    exportCanvas.width = outW;
    exportCanvas.height = outH;

    const ctx = exportCanvas.getContext('2d');
    if (!ctx) throw new Error('Canvas context unavailable.');

    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, outW, outH);
    ctx.save();
    ctx.filter = `brightness(${brightness}%) contrast(${contrast}%) saturate(${saturation}%)`;

    const isRotated90 = Math.abs(rotationDeg % 180) === 90;
    const effW = isRotated90 ? loadedImg.height : loadedImg.width;
    const effH = isRotated90 ? loadedImg.width : loadedImg.height;
    const baseScale = Math.max(outW / effW, outH / effH);
    const scale = baseScale * zoom;

    ctx.translate(outW / 2 + panX * (outW / 360), outH / 2 + panY * (outH / 240));
    ctx.rotate((rotationDeg * Math.PI) / 180);
    ctx.scale(flipH ? -scale : scale, scale);
    ctx.drawImage(loadedImg, -loadedImg.width / 2, -loadedImg.height / 2);
    ctx.restore();

    return new Promise((resolve, reject) => {
      exportCanvas.toBlob(
        (blob) => {
          if (!blob) reject(new Error('Failed to export cropped image.'));
          else resolve(blob);
        },
        outputFormat,
        0.92
      );
    });
  };

  const applyPosterAssignment = async (
    url: string,
    tType: 'course' | 'lesson' | 'general',
    cId: string,
    lId: string
  ) => {
    if (tType === 'course' && cId) {
      await updateCourse(cId, { thumbnailUrl: url });
    } else if (tType === 'lesson' && cId && lId) {
      await updateLesson(cId, lId, { thumbnailUrl: url });
    }
  };

  const handlePublishPoster = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);

    if (!title.trim()) {
      setErrorMsg('Please enter a poster title.');
      return;
    }
    if (targetType === 'course' && !selectedCourseId) {
      setErrorMsg('Please select the course this poster belongs to.');
      return;
    }
    if (targetType === 'lesson' && (!selectedCourseId || !selectedLessonId)) {
      setErrorMsg('Please select both the course and lesson for this poster.');
      return;
    }
    if (!editingPoster && !loadedImg) {
      setErrorMsg('Please select a JPG, JPEG, PNG, or WEBP image file.');
      return;
    }

    setUploading(true);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Super Admin authentication required.');

      let finalUrl = editingPoster?.url || '';
      let finalFileName = editingPoster?.fileName || '';
      let finalMime = editingPoster?.mimeType || outputFormat;
      let finalSize = editingPoster?.sizeBytes || 0;

      // Upload new or re-cropped image if loadedImg is present
      if (loadedImg) {
        const blob = await renderCroppedBlob();
        const ext =
          outputFormat === 'image/png' ? '.png' : outputFormat === 'image/webp' ? '.webp' : '.jpg';
        const baseName = sourceFileName.replace(/\.[^/.]+$/, '') || 'poster';
        const uploadFile = new File([blob], `${baseName}${ext}`, { type: outputFormat });

        const form = new FormData();
        form.append('file', uploadFile);
        const res = await fetch('/api/uploads/file', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
          body: form,
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Poster upload failed.');

        // Delete old file if replacing an existing poster's image
        if (editingPoster?.fileName && editingPoster.fileName !== data.fileName) {
          await fetch(`/api/media/${encodeURIComponent(editingPoster.fileName)}`, {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${token}` },
          }).catch(() => {});
        }

        finalUrl = data.url;
        finalFileName = data.fileName;
        finalMime = data.mimeType || outputFormat;
        finalSize = data.sizeBytes || blob.size;
      }

      if (editingPoster) {
        await updatePosterRecord(editingPoster.id, {
          title: title.trim(),
          description: description.trim(),
          targetType,
          courseId: selectedCourseId,
          lessonId: selectedLessonId,
          fileName: finalFileName,
          url: finalUrl,
          mimeType: finalMime,
          sizeBytes: finalSize,
        });
        await applyPosterAssignment(finalUrl, targetType, selectedCourseId, selectedLessonId);
        setStatusMsg('Poster updated and synced across the website.');
      } else {
        await createPosterRecord({
          title: title.trim(),
          description: description.trim(),
          targetType,
          courseId: selectedCourseId,
          lessonId: selectedLessonId,
          fileName: finalFileName,
          url: finalUrl,
          mimeType: finalMime,
          sizeBytes: finalSize,
        });
        await applyPosterAssignment(finalUrl, targetType, selectedCourseId, selectedLessonId);
        setStatusMsg('Poster uploaded, cropped, and published live.');
      }

      resetForm();
      await onRefresh();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save poster.');
    } finally {
      setUploading(false);
    }
  };

  const handleDeletePoster = async (poster: PosterAsset) => {
    setErrorMsg(null);
    const token = await getIdToken();
    if (token && poster.fileName) {
      await fetch(`/api/media/${encodeURIComponent(poster.fileName)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => {});
    }

    // Clear linked course/lesson thumbnail if it matches this poster URL
    if (poster.targetType === 'course' && poster.courseId) {
      const c = courseMap.get(poster.courseId);
      if (c && c.thumbnailUrl === poster.url) {
        await updateCourse(c.id, { thumbnailUrl: '' }).catch(() => {});
      }
    } else if (poster.targetType === 'lesson' && poster.courseId && poster.lessonId) {
      const l = lessonMap.get(poster.lessonId);
      if (l && l.thumbnailUrl === poster.url) {
        await updateLesson(poster.courseId, l.id, { thumbnailUrl: '' }).catch(() => {});
      }
    }

    await deletePosterRecord(poster.id);
    if (editingPoster?.id === poster.id) resetForm();
    await onRefresh();
  };

  const startEditPoster = (poster: PosterAsset) => {
    setEditingPoster(poster);
    setTitle(poster.title);
    setDescription(poster.description || '');
    setTargetType(poster.targetType);
    setSelectedCourseId(poster.courseId || '');
    setSelectedLessonId(poster.lessonId || '');
    setSourceImageUrl(poster.url);
    setSourceFileName(poster.fileName);
    resetAdjustments();
    setStatusMsg(null);
    setErrorMsg(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const filteredPosters = posters.filter((p) => {
    if (filterTarget !== 'all' && p.targetType !== filterTarget) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    const cTitle = p.courseId ? courseMap.get(p.courseId)?.title || '' : '';
    const lTitle = p.lessonId ? lessonMap.get(p.lessonId)?.title || '' : '';
    return (
      p.title.toLowerCase().includes(q) ||
      (p.description || '').toLowerCase().includes(q) ||
      cTitle.toLowerCase().includes(q) ||
      lTitle.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-8">
      {/* Poster Upload + Interactive Crop & Adjustment Studio */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <ImageIcon className="w-5 h-5 text-sky-600" />
              <span>{editingPoster ? 'Edit & Replace Poster' : 'Poster Upload & Crop Studio'}</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Upload course or lesson posters (JPG, JPEG, PNG, WEBP) from your phone or computer, crop and fine-tune framing, and publish directly to the live website.
            </p>
          </div>
          {editingPoster && (
            <button
              type="button"
              onClick={resetForm}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <X className="w-3.5 h-3.5" />
              <span>Cancel Edit</span>
            </button>
          )}
        </div>

        <form onSubmit={handlePublishPoster} className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left: Metadata & Target Assignment */}
            <div className="lg:col-span-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Poster Image File (JPG, JPEG, PNG, WEBP) *
                </label>
                <label className="flex flex-col items-center justify-center gap-2 p-5 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 hover:border-sky-500 cursor-pointer transition-colors text-center">
                  <Upload className="w-6 h-6 text-sky-600" />
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    {sourceImageUrl ? `Selected: ${sourceFileName}` : 'Choose image from device'}
                  </span>
                  <span className="text-[11px] text-slate-500">
                    Supports JPG, JPEG, PNG, WEBP
                  </span>
                  <input
                    type="file"
                    accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={(e) => handleFileSelect(e.target.files?.[0] || null)}
                  />
                </label>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Poster Title *
                </label>
                <input
                  required
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., Somali Grammar Cover Poster"
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Poster Description
                </label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Optional caption or visual context for this poster..."
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                  Display Target
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(['course', 'lesson', 'general'] as const).map((tOpt) => (
                    <button
                      key={tOpt}
                      type="button"
                      onClick={() => {
                        setTargetType(tOpt);
                        if (tOpt !== 'lesson') setSelectedLessonId('');
                      }}
                      className={`py-2 px-2.5 rounded-xl text-xs font-semibold border capitalize transition-colors ${
                        targetType === tOpt
                          ? 'bg-sky-600 border-sky-600 text-white'
                          : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      {tOpt === 'course' ? 'Course' : tOpt === 'lesson' ? 'Lesson' : 'Library Only'}
                    </button>
                  ))}
                </div>
              </div>

              {(targetType === 'course' || targetType === 'lesson') && (
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Assign to Course *
                  </label>
                  <select
                    required
                    value={selectedCourseId}
                    onChange={(e) => {
                      setSelectedCourseId(e.target.value);
                      setSelectedLessonId('');
                    }}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-sm"
                  >
                    <option value="">Select course...</option>
                    {courses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.title}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {targetType === 'lesson' && selectedCourseId && (
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Assign to Lesson *
                  </label>
                  <select
                    required
                    value={selectedLessonId}
                    onChange={(e) => setSelectedLessonId(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-sm"
                  >
                    <option value="">Select lesson...</option>
                    {courseLessons.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.title}
                      </option>
                    ))}
                  </select>
                  {courseLessons.length === 0 && (
                    <p className="text-[11px] text-amber-600 mt-1">
                      This course has no lessons yet. Create a lesson in Course Management or YouTube Manager first.
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* Right: Interactive Preview, Crop & Adjustment Stage */}
            <div className="lg:col-span-7 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                  <Crop className="w-4 h-4 text-sky-600" />
                  <span>Live Crop & Image Adjustment Preview</span>
                </span>

                <div className="flex items-center gap-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-1">
                  {(['16:9', '4:3', '1:1', 'free'] as AspectPreset[]).map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setAspectPreset(preset)}
                      className={`px-2.5 py-1 rounded text-[11px] font-semibold transition-colors ${
                        aspectPreset === preset
                          ? 'bg-sky-600 text-white'
                          : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      {preset === 'free' ? 'Original' : preset}
                    </button>
                  ))}
                </div>
              </div>

              {loadedImg ? (
                <>
                  <div
                    className={`relative rounded-xl overflow-hidden bg-slate-900 border border-slate-300 dark:border-slate-700 flex items-center justify-center select-none ${
                      dragging ? 'cursor-grabbing' : 'cursor-grab'
                    }`}
                    onPointerDown={(e) => {
                      e.currentTarget.setPointerCapture(e.pointerId);
                      setDragging(true);
                      dragStartRef.current = {
                        x: e.clientX,
                        y: e.clientY,
                        panX,
                        panY,
                      };
                    }}
                    onPointerMove={(e) => {
                      if (!dragging || !dragStartRef.current) return;
                      const dx = e.clientX - dragStartRef.current.x;
                      const dy = e.clientY - dragStartRef.current.y;
                      setPanX(Math.max(-300, Math.min(300, dragStartRef.current.panX + dx)));
                      setPanY(Math.max(-300, Math.min(300, dragStartRef.current.panY + dy)));
                    }}
                    onPointerUp={() => {
                      setDragging(false);
                      dragStartRef.current = null;
                    }}
                  >
                    <canvas
                      ref={previewCanvasRef}
                      className="max-h-72 w-auto max-w-full object-contain block"
                    />
                    <div className="pointer-events-none absolute bottom-2 end-2 bg-slate-950/75 text-white text-[11px] px-2.5 py-1 rounded">
                      Drag image to reposition crop
                    </div>
                  </div>

                  {/* Adjustment Sliders & Transform Toolbar */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <label className="space-y-1">
                      <div className="flex justify-between text-slate-600 dark:text-slate-300">
                        <span>Zoom</span>
                        <span className="font-mono tabular-nums">{zoom.toFixed(2)}x</span>
                      </div>
                      <input
                        type="range"
                        min={1}
                        max={3}
                        step={0.05}
                        value={zoom}
                        onChange={(e) => setZoom(Number(e.target.value))}
                        className="w-full accent-sky-600"
                      />
                    </label>

                    <label className="space-y-1">
                      <div className="flex justify-between text-slate-600 dark:text-slate-300">
                        <span>Brightness</span>
                        <span className="font-mono tabular-nums">{brightness}%</span>
                      </div>
                      <input
                        type="range"
                        min={60}
                        max={140}
                        value={brightness}
                        onChange={(e) => setBrightness(Number(e.target.value))}
                        className="w-full accent-sky-600"
                      />
                    </label>

                    <label className="space-y-1">
                      <div className="flex justify-between text-slate-600 dark:text-slate-300">
                        <span>Contrast</span>
                        <span className="font-mono tabular-nums">{contrast}%</span>
                      </div>
                      <input
                        type="range"
                        min={60}
                        max={140}
                        value={contrast}
                        onChange={(e) => setContrast(Number(e.target.value))}
                        className="w-full accent-sky-600"
                      />
                    </label>

                    <label className="space-y-1">
                      <div className="flex justify-between text-slate-600 dark:text-slate-300">
                        <span>Saturation</span>
                        <span className="font-mono tabular-nums">{saturation}%</span>
                      </div>
                      <input
                        type="range"
                        min={50}
                        max={150}
                        value={saturation}
                        onChange={(e) => setSaturation(Number(e.target.value))}
                        className="w-full accent-sky-600"
                      />
                    </label>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setRotationDeg((r) => r - 90)}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium flex items-center gap-1"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>-90°</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setRotationDeg((r) => r + 90)}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium flex items-center gap-1"
                      >
                        <RotateCw className="w-3.5 h-3.5" />
                        <span>+90°</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setFlipH((f) => !f)}
                        className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1 ${
                          flipH
                            ? 'bg-sky-600 border-sky-600 text-white'
                            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900'
                        }`}
                      >
                        <FlipHorizontal className="w-3.5 h-3.5" />
                        <span>Flip</span>
                      </button>
                      <button
                        type="button"
                        onClick={resetAdjustments}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium flex items-center gap-1"
                      >
                        <SlidersHorizontal className="w-3.5 h-3.5" />
                        <span>Reset</span>
                      </button>
                    </div>

                    <select
                      value={outputFormat}
                      onChange={(e) =>
                        setOutputFormat(e.target.value as 'image/jpeg' | 'image/png' | 'image/webp')
                      }
                      aria-label="Output image format"
                      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-mono"
                    >
                      <option value="image/jpeg">Export JPG</option>
                      <option value="image/png">Export PNG</option>
                      <option value="image/webp">Export WEBP</option>
                    </select>
                  </div>
                </>
              ) : (
                <div className="h-64 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 flex flex-col items-center justify-center text-center px-6 space-y-2">
                  <ImageIcon className="w-8 h-8 text-slate-400" />
                  <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                    No poster selected for preview
                  </p>
                  <p className="text-xs text-slate-500">
                    Select a JPG, JPEG, PNG, or WEBP image on the left to crop, adjust brightness/contrast, and preview before publishing.
                  </p>
                </div>
              )}
            </div>
          </div>

          {errorMsg && <p className="text-xs text-rose-600 dark:text-rose-400">{errorMsg}</p>}
          {statusMsg && <p className="text-xs text-emerald-600 dark:text-emerald-400 font-medium">{statusMsg}</p>}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={uploading}
              style={{ backgroundColor: siteSettings.accentColor || '#0284c7' }}
              className="px-6 py-2.5 rounded-xl text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50 flex items-center gap-2"
            >
              <Check className="w-4 h-4" />
              <span>
                {uploading
                  ? 'Uploading & Publishing...'
                  : editingPoster
                    ? 'Save & Apply Poster'
                    : 'Upload & Publish Poster'}
              </span>
            </button>
          </div>
        </form>
      </section>

      {/* Published Posters Gallery & Management */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
            Uploaded Posters ({posters.length})
          </h2>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search posters..."
                className="ps-8 pe-3 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-xs"
              />
            </div>

            <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-lg">
              {(['all', 'course', 'lesson', 'general'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setFilterTarget(f)}
                  className={`px-2.5 py-1 rounded text-xs font-medium capitalize ${
                    filterTarget === f
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>
        </div>

        {filteredPosters.length === 0 ? (
          <div className="py-12 text-center space-y-2 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
            <ImageIcon className="w-8 h-8 text-slate-400 mx-auto" />
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
              {posters.length === 0 ? 'No posters uploaded yet' : 'No posters match your filter'}
            </p>
            <p className="text-xs text-slate-500">
              Upload a poster above to automatically display visuals on courses and lessons.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {filteredPosters.map((poster) => {
              const linkedCourse = poster.courseId ? courseMap.get(poster.courseId) : undefined;
              const linkedLesson = poster.lessonId ? lessonMap.get(poster.lessonId) : undefined;
              return (
                <article
                  key={poster.id}
                  className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden bg-slate-50 dark:bg-slate-950 flex flex-col"
                >
                  <div className="aspect-[16/9] bg-slate-200 dark:bg-slate-900 overflow-hidden">
                    <img
                      src={poster.url}
                      alt={poster.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
                    <div className="space-y-1">
                      <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        {poster.targetType === 'course'
                          ? `Course · ${linkedCourse?.title || 'Unlinked'}`
                          : poster.targetType === 'lesson'
                            ? `Lesson · ${linkedLesson?.title || 'Unlinked'}`
                            : 'Media Library Asset'}
                      </p>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                        {poster.title}
                      </h3>
                      {poster.description && (
                        <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2">
                          {poster.description}
                        </p>
                      )}
                      <p className="text-[11px] font-mono tabular-nums text-slate-500">
                        {(poster.sizeBytes / 1024).toFixed(0)} KB · {poster.mimeType}
                      </p>
                    </div>

                    <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => startEditPoster(poster)}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 flex items-center gap-1.5 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Edit / Crop / Replace</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeletePoster(poster)}
                        className="p-1.5 rounded-lg border border-rose-200 dark:border-rose-900 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                        aria-label="Delete poster"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
