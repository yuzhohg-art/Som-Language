import { useEffect, useState } from 'react';
import { BookOpen, Edit3, Eye, EyeOff, Plus, Trash2, Upload } from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import {
  Chapter,
  Course,
  DifficultyLevel,
  Lesson,
  MaterialLink,
  STANDARD_SUBJECTS,
  UploadedVideo,
  VideoType,
} from '../../types';
import {
  createChapter,
  createCourse,
  createLesson,
  deleteChapter,
  deleteCourse,
  deleteLesson,
  fetchChapters,
  fetchLessons,
  updateCourse,
  updateLesson,
} from '../../lib/db';
import { extractYouTubeVideoId } from '../../lib/youtube';

interface AdminCourseStudioProps {
  courses: Course[];
  videos: UploadedVideo[];
  onRefresh: () => Promise<void>;
}

export function AdminCourseStudio({ courses, videos, onRefresh }: AdminCourseStudioProps) {
  const { categories, getIdToken, siteSettings } = useApp();

  const subjectOptions =
    categories.length > 0 ? categories.map((c) => c.name) : [...STANDARD_SUBJECTS];

  // Course Editor State
  const [editingCourseId, setEditingCourseId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [thumbnailUrl, setThumbnailUrl] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<string>(subjectOptions[0] || 'Languages');
  const [language, setLanguage] = useState('Somali');
  const [difficulty, setDifficulty] = useState<DifficultyLevel>('beginner');
  const [instructorName, setInstructorName] = useState('');
  const [instructorBio, setInstructorBio] = useState('');
  const [duration, setDuration] = useState('');
  const [objectivesText, setObjectivesText] = useState('');
  const [published, setPublished] = useState(true);
  const [savingCourse, setSavingCourse] = useState(false);

  // Selected Course for Chapter & Lesson Management
  const [manageCourse, setManageCourse] = useState<Course | null>(null);
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [newChapterTitle, setNewChapterTitle] = useState('');

  // Lesson Form State
  const [editingLessonId, setEditingLessonId] = useState<string | null>(null);
  const [lessonChapterId, setLessonChapterId] = useState('');
  const [lessonTitle, setLessonTitle] = useState('');
  const [lessonThumbnailUrl, setLessonThumbnailUrl] = useState('');
  const [lessonDescription, setLessonDescription] = useState('');
  const [lessonVideoType, setLessonVideoType] = useState<VideoType>('youtube');
  const [lessonYoutubeUrl, setLessonYoutubeUrl] = useState('');
  const [lessonUploadedUrl, setLessonUploadedUrl] = useState('');
  const [lessonMarkdown, setLessonMarkdown] = useState('');
  const [pdfMaterials, setPdfMaterials] = useState<MaterialLink[]>([]);
  const [resources, setResources] = useState<MaterialLink[]>([]);
  const [pdfTitleInput, setPdfTitleInput] = useState('');
  const [pdfUrlInput, setPdfUrlInput] = useState('');
  const [resTitleInput, setResTitleInput] = useState('');
  const [resUrlInput, setResUrlInput] = useState('');
  const [savingLesson, setSavingLesson] = useState(false);

  const loadCurriculum = async (courseId: string) => {
    const [chaps, less] = await Promise.all([
      fetchChapters(courseId),
      fetchLessons(courseId),
    ]);
    setChapters(chaps);
    setLessons(less);
    if (chaps.length > 0 && !lessonChapterId) {
      setLessonChapterId(chaps[0].id);
    }
  };

  useEffect(() => {
    if (manageCourse) {
      loadCurriculum(manageCourse.id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [manageCourse?.id]);

  const uploadSingleAsset = async (file: File): Promise<string> => {
    const token = await getIdToken();
    if (!token) throw new Error('Authentication required.');
    const form = new FormData();
    form.append('file', file);
    const res = await fetch('/api/uploads/file', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: form,
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Upload failed.');
    return data.url as string;
  };

  const resetCourseForm = () => {
    setEditingCourseId(null);
    setTitle('');
    setThumbnailUrl('');
    setDescription('');
    setCategory(subjectOptions[0] || 'Languages');
    setLanguage('Somali');
    setDifficulty('beginner');
    setInstructorName('');
    setInstructorBio('');
    setDuration('');
    setObjectivesText('');
    setPublished(true);
  };

  const handleSaveCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !description.trim() || !instructorName.trim()) return;
    setSavingCourse(true);
    try {
      const objectives = objectivesText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);

      if (editingCourseId) {
        await updateCourse(editingCourseId, {
          title,
          thumbnailUrl,
          description,
          category,
          language,
          difficulty,
          instructorName,
          instructorBio,
          duration,
          objectives,
          published,
        });
      } else {
        await createCourse({
          title,
          thumbnailUrl,
          description,
          category,
          language,
          difficulty,
          instructorName,
          instructorBio,
          duration,
          objectives,
          published,
        });
      }
      resetCourseForm();
      await onRefresh();
    } finally {
      setSavingCourse(false);
    }
  };

  const handleAddChapter = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manageCourse || !newChapterTitle.trim()) return;
    const id = await createChapter(manageCourse.id, {
      title: newChapterTitle,
      order: chapters.length + 1,
    });
    setNewChapterTitle('');
    setLessonChapterId(id);
    await loadCurriculum(manageCourse.id);
  };

  const resetLessonForm = () => {
    setEditingLessonId(null);
    setLessonTitle('');
    setLessonThumbnailUrl('');
    setLessonDescription('');
    setLessonVideoType('youtube');
    setLessonYoutubeUrl('');
    setLessonUploadedUrl('');
    setLessonMarkdown('');
    setPdfMaterials([]);
    setResources([]);
  };

  const handleSaveLesson = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manageCourse || !lessonTitle.trim()) return;
    setSavingLesson(true);
    try {
      let targetChapterId = lessonChapterId;
      if (!targetChapterId) {
        targetChapterId = await createChapter(manageCourse.id, {
          title: 'Module 1',
          order: 1,
        });
      }

      const ytId =
        lessonVideoType === 'youtube' ? extractYouTubeVideoId(lessonYoutubeUrl) || '' : '';

      if (editingLessonId) {
        await updateLesson(manageCourse.id, editingLessonId, {
          chapterId: targetChapterId,
          title: lessonTitle,
          thumbnailUrl: lessonThumbnailUrl,
          description: lessonDescription,
          videoType: lessonVideoType,
          youtubeUrl: lessonVideoType === 'youtube' ? lessonYoutubeUrl : '',
          youtubeVideoId: ytId,
          uploadedVideoUrl: lessonVideoType === 'upload' ? lessonUploadedUrl : '',
          contentMarkdown: lessonMarkdown,
          pdfMaterials,
          resources,
        });
      } else {
        await createLesson(manageCourse.id, {
          chapterId: targetChapterId,
          title: lessonTitle,
          thumbnailUrl: lessonThumbnailUrl,
          description: lessonDescription,
          order: lessons.length + 1,
          videoType: lessonVideoType,
          youtubeUrl: lessonVideoType === 'youtube' ? lessonYoutubeUrl : '',
          youtubeVideoId: ytId,
          uploadedVideoUrl: lessonVideoType === 'upload' ? lessonUploadedUrl : '',
          contentMarkdown: lessonMarkdown,
          pdfMaterials,
          resources,
        });
      }

      resetLessonForm();
      await loadCurriculum(manageCourse.id);
      await onRefresh();
    } finally {
      setSavingLesson(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Create / Edit Course Form */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-5">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
            {editingCourseId ? 'Edit Course' : 'Create New Free Course'}
          </h2>
          {editingCourseId && (
            <button
              onClick={resetCourseForm}
              className="text-xs font-medium text-slate-500 hover:underline"
            >
              Cancel Edit
            </button>
          )}
        </div>

        <form onSubmit={handleSaveCourse} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Course Title *
              </label>
              <input
                required
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Somali Grammar & Academic Writing"
                className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Educational Subject *
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-sm"
              >
                {subjectOptions.map((subj) => (
                  <option key={subj} value={subj}>
                    {subj}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Teaching Language *
              </label>
              <input
                required
                type="text"
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                placeholder="Somali, English, Arabic..."
                className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Difficulty Level *
              </label>
              <select
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value as DifficultyLevel)}
                className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-sm"
              >
                <option value="beginner">Beginner</option>
                <option value="intermediate">Intermediate</option>
                <option value="advanced">Advanced</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Instructor Name *
              </label>
              <input
                required
                type="text"
                value={instructorName}
                onChange={(e) => setInstructorName(e.target.value)}
                placeholder="Instructor full name"
                className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Estimated Duration
              </label>
              <input
                type="text"
                value={duration}
                onChange={(e) => setDuration(e.target.value)}
                placeholder="e.g., 4 weeks · 6 hours"
                className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Thumbnail Image URL or Upload
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={thumbnailUrl}
                  onChange={(e) => setThumbnailUrl(e.target.value)}
                  placeholder="/api/media/... or https://..."
                  className="flex-1 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2 text-sm"
                />
                <label className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium cursor-pointer flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800">
                  <Upload className="w-3.5 h-3.5" />
                  <span>Upload</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        const url = await uploadSingleAsset(file);
                        setThumbnailUrl(url);
                      }
                    }}
                  />
                </label>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Instructor Bio
              </label>
              <input
                type="text"
                value={instructorBio}
                onChange={(e) => setInstructorBio(e.target.value)}
                placeholder="Brief instructor background"
                className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Course Description *
            </label>
            <textarea
              required
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe what students will learn in this free course..."
              className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Learning Objectives (one per line)
            </label>
            <textarea
              rows={3}
              value={objectivesText}
              onChange={(e) => setObjectivesText(e.target.value)}
              placeholder="Master foundational vocabulary&#10;Read and analyze short texts"
              className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-sm"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
            <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={published}
                onChange={(e) => setPublished(e.target.checked)}
              />
              <span>Publish immediately to public catalog</span>
            </label>

            <button
              type="submit"
              disabled={savingCourse}
              style={{ backgroundColor: siteSettings.accentColor || '#0284c7' }}
              className="px-6 py-2.5 rounded-xl text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
            >
              {savingCourse
                ? 'Saving...'
                : editingCourseId
                  ? 'Update Course'
                  : 'Create Free Course'}
            </button>
          </div>
        </form>
      </section>

      {/* Existing Courses List */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
        <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <BookOpen className="w-5 h-5 text-sky-600" />
          <span>All Courses ({courses.length})</span>
        </h2>

        {courses.length === 0 ? (
          <p className="text-sm text-slate-500">
            No courses created yet. Use the form above to publish your first course.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {courses.map((c) => (
              <div
                key={c.id}
                className="py-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    <span>{c.category}</span>
                    <span>·</span>
                    <span>{c.language}</span>
                    <span>·</span>
                    <span className={c.published ? 'text-emerald-600 font-semibold' : 'text-amber-600 font-semibold'}>
                      {c.published ? 'Published' : 'Draft'}
                    </span>
                    <span>·</span>
                    <span className="font-mono tabular-nums">{c.totalLessons} lessons</span>
                  </div>
                  <h3 className="font-semibold text-slate-900 dark:text-white truncate">
                    {c.title}
                  </h3>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    onClick={() => setManageCourse(manageCourse?.id === c.id ? null : c)}
                    className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold"
                  >
                    {manageCourse?.id === c.id ? 'Close Curriculum' : 'Chapters & Lessons'}
                  </button>
                  <button
                    onClick={async () => {
                      await updateCourse(c.id, { published: !c.published });
                      await onRefresh();
                    }}
                    className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                    title={c.published ? 'Unpublish' : 'Publish'}
                  >
                    {c.published ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                  <button
                    onClick={() => {
                      setEditingCourseId(c.id);
                      setTitle(c.title);
                      setThumbnailUrl(c.thumbnailUrl || '');
                      setDescription(c.description);
                      setCategory(c.category);
                      setLanguage(c.language);
                      setDifficulty(c.difficulty);
                      setInstructorName(c.instructorName);
                      setInstructorBio(c.instructorBio || '');
                      setDuration(c.duration || '');
                      setObjectivesText((c.objectives || []).join('\n'));
                      setPublished(c.published);
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                    title="Edit course"
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>
                  <button
                    onClick={async () => {
                      await deleteCourse(c.id);
                      if (manageCourse?.id === c.id) setManageCourse(null);
                      await onRefresh();
                    }}
                    className="p-2 rounded-lg border border-rose-200 dark:border-rose-900 text-rose-600"
                    title="Delete course"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Chapters & Lessons Builder */}
      {manageCourse && (
        <section className="bg-white dark:bg-slate-900 border border-sky-400 dark:border-sky-700 rounded-2xl p-6 space-y-6">
          <div className="pb-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div>
              <p className="text-xs text-sky-600 font-semibold">Curriculum Studio</p>
              <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                {manageCourse.title}
              </h2>
            </div>
            <button
              onClick={() => setManageCourse(null)}
              className="text-xs text-slate-500 hover:underline"
            >
              Close
            </button>
          </div>

          {/* Add Chapter */}
          <form onSubmit={handleAddChapter} className="flex gap-2">
            <input
              type="text"
              value={newChapterTitle}
              onChange={(e) => setNewChapterTitle(e.target.value)}
              placeholder="New Chapter Title (e.g., Chapter 1: Introduction)"
              className="flex-1 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2 text-sm"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>Add Chapter</span>
            </button>
          </form>

          {/* Chapters & Lessons List */}
          <div className="space-y-4">
            {chapters.map((ch) => {
              const chLessons = lessons.filter((l) => l.chapterId === ch.id);
              return (
                <div
                  key={ch.id}
                  className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      {ch.title}
                    </h3>
                    <button
                      onClick={async () => {
                        await deleteChapter(manageCourse.id, ch.id);
                        await loadCurriculum(manageCourse.id);
                      }}
                      className="text-xs text-rose-600 hover:underline"
                    >
                      Delete Chapter
                    </button>
                  </div>
                  {chLessons.length === 0 ? (
                    <p className="text-xs text-slate-500">No lessons in this chapter yet.</p>
                  ) : (
                    <div className="space-y-1.5">
                      {chLessons.map((les) => (
                        <div
                          key={les.id}
                          className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs"
                        >
                          <div>
                            <span className="font-semibold text-slate-900 dark:text-white">
                              {les.title}
                            </span>
                            <span className="text-slate-500 ms-2">
                              ({les.videoType === 'youtube' ? 'YouTube' : les.videoType === 'upload' ? 'Direct Video' : 'Text/PDF'})
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              onClick={() => {
                                setEditingLessonId(les.id);
                                setLessonChapterId(les.chapterId);
                                setLessonTitle(les.title);
                                setLessonThumbnailUrl(les.thumbnailUrl || '');
                                setLessonDescription(les.description || '');
                                setLessonVideoType(les.videoType);
                                setLessonYoutubeUrl(les.youtubeUrl || '');
                                setLessonUploadedUrl(les.uploadedVideoUrl || '');
                                setLessonMarkdown(les.contentMarkdown || '');
                                setPdfMaterials(les.pdfMaterials || []);
                                setResources(les.resources || []);
                              }}
                              className="text-sky-600 hover:underline"
                            >
                              Edit
                            </button>
                            <button
                              onClick={async () => {
                                await deleteLesson(manageCourse.id, les.id);
                                await loadCurriculum(manageCourse.id);
                                await onRefresh();
                              }}
                              className="text-rose-600 hover:underline"
                            >
                              Delete
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Add / Edit Lesson Form */}
          <form
            onSubmit={handleSaveLesson}
            className="pt-5 border-t border-slate-200 dark:border-slate-800 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {editingLessonId ? 'Edit Lesson' : 'Add Lesson'}
              </h3>
              {editingLessonId && (
                <button
                  type="button"
                  onClick={resetLessonForm}
                  className="text-xs text-slate-500 hover:underline"
                >
                  Cancel Edit
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Chapter
                </label>
                <select
                  value={lessonChapterId}
                  onChange={(e) => setLessonChapterId(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2 text-sm"
                >
                  <option value="">Auto-create Module 1</option>
                  {chapters.map((ch) => (
                    <option key={ch.id} value={ch.id}>
                      {ch.title}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Lesson Title *
                </label>
                <input
                  required
                  type="text"
                  value={lessonTitle}
                  onChange={(e) => setLessonTitle(e.target.value)}
                  placeholder="Lesson title"
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Video Source Method
              </label>
              <div className="flex flex-wrap gap-2 mb-3">
                {(['youtube', 'upload', 'none'] as VideoType[]).map((vt) => (
                  <button
                    key={vt}
                    type="button"
                    onClick={() => setLessonVideoType(vt)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium border ${
                      lessonVideoType === vt
                        ? 'bg-sky-600 border-sky-600 text-white'
                        : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    {vt === 'youtube'
                      ? 'YouTube Link'
                      : vt === 'upload'
                        ? 'Direct Video Upload (Recommended)'
                        : 'Text / PDF Only'}
                  </button>
                ))}
              </div>

              {lessonVideoType === 'youtube' && (
                <div className="space-y-1">
                  <input
                    type="url"
                    value={lessonYoutubeUrl}
                    onChange={(e) => setLessonYoutubeUrl(e.target.value)}
                    placeholder="Paste YouTube URL (e.g., https://www.youtube.com/watch?v=...)"
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2 text-sm"
                  />
                  {lessonYoutubeUrl && (
                    <p className="text-xs text-slate-500">
                      {extractYouTubeVideoId(lessonYoutubeUrl)
                        ? `Recognized Video ID: ${extractYouTubeVideoId(lessonYoutubeUrl)}`
                        : 'Enter a valid YouTube link'}
                    </p>
                  )}
                </div>
              )}

              {lessonVideoType === 'upload' && (
                <div className="space-y-2">
                  <select
                    value={lessonUploadedUrl}
                    onChange={(e) => setLessonUploadedUrl(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2 text-sm"
                  >
                    <option value="">Choose from Uploaded Video Library...</option>
                    {videos.map((v) => (
                      <option key={v.id} value={v.url}>
                        {v.title} ({(v.sizeBytes / (1024 * 1024)).toFixed(1)} MB)
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={lessonUploadedUrl}
                    onChange={(e) => setLessonUploadedUrl(e.target.value)}
                    placeholder="Or paste direct stream URL (/api/media/...)"
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2 text-sm"
                  />
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Lesson Overview
                </label>
                <input
                  type="text"
                  value={lessonDescription}
                  onChange={(e) => setLessonDescription(e.target.value)}
                  placeholder="Short summary of this lesson"
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Lesson Poster / Thumbnail URL (Optional)
                </label>
                <input
                  type="text"
                  value={lessonThumbnailUrl}
                  onChange={(e) => setLessonThumbnailUrl(e.target.value)}
                  placeholder="/api/media/... or manage via Poster Manager"
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Lesson Study Notes (used by AI Tutor to answer student questions)
              </label>
              <textarea
                rows={4}
                value={lessonMarkdown}
                onChange={(e) => setLessonMarkdown(e.target.value)}
                placeholder="Write complete lesson notes, definitions, formulas, and explanations..."
                className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2 text-sm"
              />
            </div>

            {/* PDF Materials & Additional Resources */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  PDF Materials ({pdfMaterials.length})
                </p>
                {pdfMaterials.map((p, i) => (
                  <div key={i} className="flex items-center justify-between text-xs">
                    <span className="truncate">{p.title}</span>
                    <button
                      type="button"
                      onClick={() => setPdfMaterials((prev) => prev.filter((_, idx) => idx !== i))}
                      className="text-rose-600"
                    >
                      Remove
                    </button>
                  </div>
                ))}
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={pdfTitleInput}
                    onChange={(e) => setPdfTitleInput(e.target.value)}
                    placeholder="PDF title"
                    className="w-1/2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg px-2 py-1 text-xs"
                  />
                  <input
                    type="text"
                    value={pdfUrlInput}
                    onChange={(e) => setPdfUrlInput(e.target.value)}
                    placeholder="URL"
                    className="w-1/2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg px-2 py-1 text-xs"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (pdfTitleInput.trim() && pdfUrlInput.trim()) {
                        setPdfMaterials((prev) => [
                          ...prev,
                          { title: pdfTitleInput.trim(), url: pdfUrlInput.trim() },
                        ]);
                        setPdfTitleInput('');
                        setPdfUrlInput('');
                      }
                    }}
                    className="px-2.5 py-1 rounded bg-slate-200 dark:bg-slate-800 text-xs font-medium"
                  >
                    Add PDF Link
                  </button>
                  <label className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 text-xs font-medium cursor-pointer">
                    Upload PDF
                    <input
                      type="file"
                      accept=".pdf"
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (file) {
                          const url = await uploadSingleAsset(file);
                          setPdfMaterials((prev) => [
                            ...prev,
                            { title: file.name, url },
                          ]);
                        }
                      }}
                    />
                  </label>
                </div>
              </div>

              <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Additional Resources ({resources.length})
                </p>
                {resources.map((r, i) => (
                  <div key={i} className="flex items-center justify-between text-xs">
                    <span className="truncate">{r.title}</span>
                    <button
                      type="button"
                      onClick={() => setResources((prev) => prev.filter((_, idx) => idx !== i))}
                      className="text-rose-600"
                    >
                      Remove
                    </button>
                  </div>
                ))}
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={resTitleInput}
                    onChange={(e) => setResTitleInput(e.target.value)}
                    placeholder="Resource title"
                    className="w-1/2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg px-2 py-1 text-xs"
                  />
                  <input
                    type="text"
                    value={resUrlInput}
                    onChange={(e) => setResUrlInput(e.target.value)}
                    placeholder="https://..."
                    className="w-1/2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg px-2 py-1 text-xs"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (resTitleInput.trim() && resUrlInput.trim()) {
                      setResources((prev) => [
                        ...prev,
                        { title: resTitleInput.trim(), url: resUrlInput.trim() },
                      ]);
                      setResTitleInput('');
                      setResUrlInput('');
                    }
                  }}
                  className="px-2.5 py-1 rounded bg-slate-200 dark:bg-slate-800 text-xs font-medium"
                >
                  Add Resource
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={savingLesson}
              style={{ backgroundColor: siteSettings.accentColor || '#0284c7' }}
              className="px-5 py-2.5 rounded-xl text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
            >
              {savingLesson
                ? 'Saving Lesson...'
                : editingLessonId
                  ? 'Update Lesson'
                  : 'Save Lesson'}
            </button>
          </form>
        </section>
      )}
    </div>
  );
}
