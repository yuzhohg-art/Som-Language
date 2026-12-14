import { useEffect, useState } from 'react';
import {
  Check,
  Edit3,
  Film,
  Link as LinkIcon,
  Play,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import { Chapter, Course, Lesson } from '../../types';
import {
  createChapter,
  createLesson,
  fetchChapters,
  updateLesson,
} from '../../lib/db';
import { extractYouTubeVideoId } from '../../lib/youtube';
import { VideoLearningPlayer } from '../VideoLearningPlayer';

interface AdminYouTubeManagerProps {
  courses: Course[];
  lessons: Lesson[];
  onRefresh: () => Promise<void>;
}

export function AdminYouTubeManager({
  courses,
  lessons,
  onRefresh,
}: AdminYouTubeManagerProps) {
  const { siteSettings } = useApp();

  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [videoTitle, setVideoTitle] = useState('');
  const [videoDescription, setVideoDescription] = useState('');
  const [selectedCourseId, setSelectedCourseId] = useState('');
  const [assignmentMode, setAssignmentMode] = useState<'existing' | 'new'>('existing');
  const [selectedLessonId, setSelectedLessonId] = useState('');
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [selectedChapterId, setSelectedChapterId] = useState('');

  const [editingLesson, setEditingLesson] = useState<Lesson | null>(null);
  const [previewLesson, setPreviewLesson] = useState<Lesson | null>(null);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [courseFilter, setCourseFilter] = useState('ALL');

  const extractedId = extractYouTubeVideoId(youtubeUrl);
  const courseMap = new Map(courses.map((c) => [c.id, c]));
  const courseLessons = lessons.filter((l) => l.courseId === selectedCourseId);
  const youtubeLessons = lessons.filter(
    (l) => l.videoType === 'youtube' && Boolean(l.youtubeVideoId)
  );

  useEffect(() => {
    if (!selectedCourseId) {
      setChapters([]);
      setSelectedChapterId('');
      return;
    }
    fetchChapters(selectedCourseId)
      .then((chaps) => {
        setChapters(chaps);
        if (chaps.length > 0) setSelectedChapterId(chaps[0].id);
        else setSelectedChapterId('');
      })
      .catch(() => setChapters([]));
  }, [selectedCourseId]);

  const resetForm = () => {
    setEditingLesson(null);
    setYoutubeUrl('');
    setVideoTitle('');
    setVideoDescription('');
    setSelectedCourseId('');
    setSelectedLessonId('');
    setAssignmentMode('existing');
  };

  const handleAssignSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);

    if (!extractedId) {
      setErrorMsg('Please enter a valid YouTube URL (youtube.com/watch?v=..., youtu.be/..., Shorts, or Embed).');
      return;
    }
    if (!selectedCourseId) {
      setErrorMsg('Please select a course.');
      return;
    }

    setSaving(true);
    try {
      const normalizedUrl = `https://www.youtube.com/watch?v=${extractedId}`;

      if (editingLesson) {
        await updateLesson(editingLesson.courseId, editingLesson.id, {
          title: videoTitle.trim() || editingLesson.title,
          description: videoDescription.trim(),
          videoType: 'youtube',
          youtubeUrl: normalizedUrl,
          youtubeVideoId: extractedId,
          uploadedVideoUrl: '',
        });
        setStatusMsg('YouTube video link updated and synced to the lesson.');
      } else if (assignmentMode === 'existing') {
        if (!selectedLessonId) {
          setErrorMsg('Please choose a target lesson or switch to "Create New Lesson".');
          setSaving(false);
          return;
        }
        const existingLes = courseLessons.find((l) => l.id === selectedLessonId);
        await updateLesson(selectedCourseId, selectedLessonId, {
          title: videoTitle.trim() || existingLes?.title || 'Video Lesson',
          description: videoDescription.trim() || existingLes?.description || '',
          videoType: 'youtube',
          youtubeUrl: normalizedUrl,
          youtubeVideoId: extractedId,
          uploadedVideoUrl: '',
        });
        setStatusMsg('YouTube video assigned to existing lesson successfully.');
      } else {
        if (!videoTitle.trim()) {
          setErrorMsg('Please provide a lesson/video title.');
          setSaving(false);
          return;
        }
        let targetChap = selectedChapterId;
        if (!targetChap) {
          targetChap = await createChapter(selectedCourseId, {
            title: 'Module 1',
            order: chapters.length + 1,
          });
        }
        await createLesson(selectedCourseId, {
          chapterId: targetChap,
          title: videoTitle.trim(),
          description: videoDescription.trim(),
          order: courseLessons.length + 1,
          videoType: 'youtube',
          youtubeUrl: normalizedUrl,
          youtubeVideoId: extractedId,
          uploadedVideoUrl: '',
          contentMarkdown: '',
          pdfMaterials: [],
          resources: [],
        });
        setStatusMsg('New YouTube video lesson created and published.');
      }

      resetForm();
      await onRefresh();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save YouTube video.');
    } finally {
      setSaving(false);
    }
  };

  const handleRemoveYouTubeFromLesson = async (les: Lesson) => {
    await updateLesson(les.courseId, les.id, {
      videoType: les.uploadedVideoUrl ? 'upload' : 'none',
      youtubeUrl: '',
      youtubeVideoId: '',
    });
    if (previewLesson?.id === les.id) setPreviewLesson(null);
    if (editingLesson?.id === les.id) resetForm();
    await onRefresh();
  };

  const startEdit = (les: Lesson) => {
    setEditingLesson(les);
    setSelectedCourseId(les.courseId);
    setAssignmentMode('existing');
    setSelectedLessonId(les.id);
    setYoutubeUrl(les.youtubeUrl || `https://www.youtube.com/watch?v=${les.youtubeVideoId}`);
    setVideoTitle(les.title);
    setVideoDescription(les.description || '');
    setStatusMsg(null);
    setErrorMsg(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const filteredYouTubeLessons = youtubeLessons.filter((l) => {
    if (courseFilter !== 'ALL' && l.courseId !== courseFilter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    const cName = courseMap.get(l.courseId)?.title || '';
    return (
      l.title.toLowerCase().includes(q) ||
      (l.description || '').toLowerCase().includes(q) ||
      (l.youtubeVideoId || '').toLowerCase().includes(q) ||
      cName.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-8">
      {/* Add / Edit YouTube Video Link */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <LinkIcon className="w-5 h-5 text-sky-600" />
              <span>{editingLesson ? 'Edit / Replace YouTube Video' : 'YouTube Video Link Manager'}</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Paste any YouTube URL, validate and preview it in the custom SOM LANGUAGE learning player, and assign it directly to any course and lesson.
            </p>
          </div>
          {editingLesson && (
            <button
              type="button"
              onClick={resetForm}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium flex items-center gap-1.5"
            >
              <X className="w-3.5 h-3.5" />
              <span>Cancel Edit</span>
            </button>
          )}
        </div>

        <form onSubmit={handleAssignSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-6 space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                YouTube Video URL *
              </label>
              <input
                required
                type="url"
                value={youtubeUrl}
                onChange={(e) => setYoutubeUrl(e.target.value)}
                placeholder="https://www.youtube.com/watch?v=... or https://youtu.be/..."
                className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-sm"
              />
              {youtubeUrl.trim() && (
                <p
                  className={`text-xs mt-1.5 font-medium ${
                    extractedId
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {extractedId
                    ? `Valid YouTube link detected · Video ID: ${extractedId}`
                    : 'Unrecognized YouTube URL format. Paste a standard watch, youtu.be, Shorts, or embed link.'}
                </p>
              )}
            </div>

            {!editingLesson && (
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Target Course *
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

            {!editingLesson && selectedCourseId && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setAssignmentMode('existing')}
                    className={`py-2 px-3 rounded-xl text-xs font-semibold border transition-colors ${
                      assignmentMode === 'existing'
                        ? 'bg-sky-600 border-sky-600 text-white'
                        : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    Assign to Existing Lesson
                  </button>
                  <button
                    type="button"
                    onClick={() => setAssignmentMode('new')}
                    className={`py-2 px-3 rounded-xl text-xs font-semibold border flex items-center justify-center gap-1 transition-colors ${
                      assignmentMode === 'new'
                        ? 'bg-sky-600 border-sky-600 text-white'
                        : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Create New Lesson</span>
                  </button>
                </div>

                {assignmentMode === 'existing' ? (
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                      Select Lesson *
                    </label>
                    <select
                      value={selectedLessonId}
                      onChange={(e) => {
                        const lid = e.target.value;
                        setSelectedLessonId(lid);
                        const found = courseLessons.find((l) => l.id === lid);
                        if (found) {
                          if (!videoTitle.trim()) setVideoTitle(found.title);
                          if (!videoDescription.trim() && found.description)
                            setVideoDescription(found.description);
                        }
                      }}
                      className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-sm"
                    >
                      <option value="">Choose a lesson...</option>
                      {courseLessons.map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.title} ({l.videoType})
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                      Chapter
                    </label>
                    <select
                      value={selectedChapterId}
                      onChange={(e) => setSelectedChapterId(e.target.value)}
                      className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-sm"
                    >
                      <option value="">Auto-create Module 1</option>
                      {chapters.map((ch) => (
                        <option key={ch.id} value={ch.id}>
                          {ch.title}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Video / Lesson Title {assignmentMode === 'new' || editingLesson ? '*' : '(optional override)'}
              </label>
              <input
                type="text"
                required={assignmentMode === 'new' || Boolean(editingLesson)}
                value={videoTitle}
                onChange={(e) => setVideoTitle(e.target.value)}
                placeholder="e.g., Lesson 1: Alphabet & Pronunciation"
                className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Video Description
              </label>
              <textarea
                rows={3}
                value={videoDescription}
                onChange={(e) => setVideoDescription(e.target.value)}
                placeholder="Summarize what students will learn in this video..."
                className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2 text-sm"
              />
            </div>

            {errorMsg && <p className="text-xs text-rose-600 dark:text-rose-400">{errorMsg}</p>}
            {statusMsg && <p className="text-xs text-emerald-600 dark:text-emerald-400 font-medium">{statusMsg}</p>}

            <button
              type="submit"
              disabled={saving || !extractedId}
              style={{ backgroundColor: siteSettings.accentColor || '#0284c7' }}
              className="px-6 py-2.5 rounded-xl text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50 flex items-center gap-2"
            >
              <Check className="w-4 h-4" />
              <span>
                {saving
                  ? 'Saving...'
                  : editingLesson
                    ? 'Update YouTube Video'
                    : 'Publish & Assign YouTube Video'}
              </span>
            </button>
          </div>

          {/* Right: Live Custom SOM LANGUAGE Video Preview */}
          <div className="lg:col-span-6 space-y-3">
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Custom SOM LANGUAGE Player Preview
            </p>
            {extractedId ? (
              <VideoLearningPlayer
                videoType="youtube"
                youtubeVideoId={extractedId}
                title={videoTitle.trim() || `YouTube Preview (${extractedId})`}
              />
            ) : (
              <div className="aspect-video rounded-xl bg-slate-50 dark:bg-slate-950 border border-dashed border-slate-300 dark:border-slate-700 flex flex-col items-center justify-center text-center px-6 space-y-2">
                <Film className="w-8 h-8 text-slate-400" />
                <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                  Paste a YouTube link to preview
                </p>
                <p className="text-xs text-slate-500">
                  Students watch directly inside SOM LANGUAGE without external navigation or unrelated recommendations.
                </p>
              </div>
            )}
          </div>
        </form>
      </section>

      {/* Assigned YouTube Videos Directory */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
            Published YouTube Videos ({youtubeLessons.length})
          </h2>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search YouTube videos..."
                className="ps-8 pe-3 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-xs"
              />
            </div>

            <select
              value={courseFilter}
              onChange={(e) => setCourseFilter(e.target.value)}
              className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-1.5 text-xs"
            >
              <option value="ALL">All Courses</option>
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </select>
          </div>
        </div>

        {filteredYouTubeLessons.length === 0 ? (
          <div className="py-12 text-center border border-dashed border-slate-200 dark:border-slate-800 rounded-xl space-y-2">
            <Film className="w-8 h-8 text-slate-400 mx-auto" />
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
              {youtubeLessons.length === 0
                ? 'No YouTube videos assigned to lessons yet'
                : 'No matching YouTube videos found'}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {filteredYouTubeLessons.map((les) => {
              const parentCourse = courseMap.get(les.courseId);
              return (
                <div
                  key={les.id}
                  className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <img
                      src={
                        les.thumbnailUrl ||
                        `https://i.ytimg.com/vi/${les.youtubeVideoId}/hqdefault.jpg`
                      }
                      alt={les.title}
                      referrerPolicy="no-referrer"
                      className="w-24 h-14 rounded-lg object-cover bg-slate-200 dark:bg-slate-800 shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {parentCourse?.title || les.courseId} · ID:{' '}
                        <span className="font-mono">{les.youtubeVideoId}</span>
                      </p>
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {les.title}
                      </h3>
                      {les.description && (
                        <p className="text-xs text-slate-600 dark:text-slate-400 truncate">
                          {les.description}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        setPreviewLesson(previewLesson?.id === les.id ? null : les)
                      }
                      className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium flex items-center gap-1"
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>{previewLesson?.id === les.id ? 'Hide' : 'Preview'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => startEdit(les)}
                      className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                      title="Edit or replace link"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveYouTubeFromLesson(les)}
                      className="p-1.5 rounded-lg border border-rose-200 dark:border-rose-900 text-rose-600"
                      title="Remove YouTube video from lesson"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {previewLesson && previewLesson.youtubeVideoId && (
          <div className="pt-4 max-w-2xl">
            <VideoLearningPlayer
              videoType="youtube"
              youtubeVideoId={previewLesson.youtubeVideoId}
              posterUrl={previewLesson.thumbnailUrl}
              title={previewLesson.title}
            />
          </div>
        )}
      </section>
    </div>
  );
}
