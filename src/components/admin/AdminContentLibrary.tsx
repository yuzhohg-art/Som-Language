import { useState } from 'react';
import {
  BookOpen,
  Edit3,
  FileText,
  Film,
  Image as ImageIcon,
  Link as LinkIcon,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import { Course, Lesson, MaterialLink, PosterAsset, UploadedVideo } from '../../types';
import {
  deletePosterRecord,
  deleteUploadedVideoRecord,
  updateCourse,
  updateLesson,
  updateUploadedVideoTitle,
} from '../../lib/db';
import { extractYouTubeVideoId } from '../../lib/youtube';

interface AdminContentLibraryProps {
  courses: Course[];
  lessons: Lesson[];
  posters: PosterAsset[];
  videos: UploadedVideo[];
  onRefresh: () => Promise<void>;
  onJumpToPosterEdit: () => void;
}

type ContentFilterType =
  | 'all'
  | 'course_posters'
  | 'lesson_thumbnails'
  | 'youtube_videos'
  | 'direct_videos'
  | 'descriptions'
  | 'materials';

export function AdminContentLibrary({
  courses,
  lessons,
  posters,
  videos,
  onRefresh,
  onJumpToPosterEdit,
}: AdminContentLibraryProps) {
  const { getIdToken, siteSettings } = useApp();

  const [filterType, setFilterType] = useState<ContentFilterType>('all');
  const [courseFilter, setCourseFilter] = useState('ALL');
  const [search, setSearch] = useState('');

  // Quick Edit Modal State
  const [editingCourse, setEditingCourse] = useState<Course | null>(null);
  const [courseDescDraft, setCourseDescDraft] = useState('');
  const [courseThumbDraft, setCourseThumbDraft] = useState('');

  const [editingLesson, setEditingLesson] = useState<Lesson | null>(null);
  const [lessonTitleDraft, setLessonTitleDraft] = useState('');
  const [lessonDescDraft, setLessonDescDraft] = useState('');
  const [lessonThumbDraft, setLessonThumbDraft] = useState('');
  const [lessonYtDraft, setLessonYtDraft] = useState('');
  const [lessonUploadDraft, setLessonUploadDraft] = useState('');
  const [lessonMarkdownDraft, setLessonMarkdownDraft] = useState('');
  const [lessonPdfsDraft, setLessonPdfsDraft] = useState<MaterialLink[]>([]);
  const [lessonResourcesDraft, setLessonResourcesDraft] = useState<MaterialLink[]>([]);

  const [editingVideo, setEditingVideo] = useState<UploadedVideo | null>(null);
  const [videoTitleDraft, setVideoTitleDraft] = useState('');
  const [saving, setSaving] = useState(false);

  const courseMap = new Map(courses.map((c) => [c.id, c]));
  const q = search.trim().toLowerCase();

  const matchesCourseFilter = (cId?: string) =>
    courseFilter === 'ALL' || cId === courseFilter;

  const matchesQuery = (...fields: (string | undefined)[]) => {
    if (!q) return true;
    return fields.some((f) => (f || '').toLowerCase().includes(q));
  };

  // Filtered lists per content group
  const filteredCoursePosters = courses.filter(
    (c) =>
      matchesCourseFilter(c.id) &&
      (c.thumbnailUrl || posters.some((p) => p.targetType === 'course' && p.courseId === c.id)) &&
      matchesQuery(c.title, c.category, c.thumbnailUrl)
  );

  const filteredPosterAssets = posters.filter(
    (p) =>
      matchesCourseFilter(p.courseId) &&
      matchesQuery(p.title, p.description, p.url, p.courseId ? courseMap.get(p.courseId)?.title : '')
  );

  const filteredLessonThumbnails = lessons.filter(
    (l) =>
      Boolean(l.thumbnailUrl) &&
      matchesCourseFilter(l.courseId) &&
      matchesQuery(l.title, l.thumbnailUrl, courseMap.get(l.courseId)?.title)
  );

  const filteredYouTubeLessons = lessons.filter(
    (l) =>
      l.videoType === 'youtube' &&
      Boolean(l.youtubeVideoId) &&
      matchesCourseFilter(l.courseId) &&
      matchesQuery(l.title, l.description, l.youtubeUrl, l.youtubeVideoId, courseMap.get(l.courseId)?.title)
  );

  const filteredDirectVideos = videos.filter((v) =>
    matchesQuery(v.title, v.fileName, v.url)
  );

  const filteredDescriptions = courses.filter(
    (c) =>
      matchesCourseFilter(c.id) &&
      matchesQuery(c.title, c.description, c.category, c.instructorName)
  );

  const filteredMaterialsLessons = lessons.filter(
    (l) =>
      matchesCourseFilter(l.courseId) &&
      ((l.pdfMaterials && l.pdfMaterials.length > 0) ||
        (l.resources && l.resources.length > 0) ||
        Boolean(l.contentMarkdown)) &&
      matchesQuery(
        l.title,
        l.contentMarkdown,
        ...(l.pdfMaterials || []).map((m) => m.title),
        ...(l.resources || []).map((r) => r.title),
        courseMap.get(l.courseId)?.title
      )
  );

  const showSection = (type: ContentFilterType) =>
    filterType === 'all' || filterType === type;

  const handleSaveCourseEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCourse) return;
    setSaving(true);
    try {
      await updateCourse(editingCourse.id, {
        description: courseDescDraft,
        thumbnailUrl: courseThumbDraft.trim(),
      });
      setEditingCourse(null);
      await onRefresh();
    } finally {
      setSaving(false);
    }
  };

  const handleSaveLessonEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingLesson) return;
    setSaving(true);
    try {
      const ytId = lessonYtDraft.trim() ? extractYouTubeVideoId(lessonYtDraft.trim()) || '' : '';
      const nextVideoType = ytId
        ? 'youtube'
        : lessonUploadDraft.trim()
          ? 'upload'
          : 'none';

      await updateLesson(editingLesson.courseId, editingLesson.id, {
        title: lessonTitleDraft.trim() || editingLesson.title,
        description: lessonDescDraft.trim(),
        thumbnailUrl: lessonThumbDraft.trim(),
        videoType: nextVideoType,
        youtubeUrl: ytId ? `https://www.youtube.com/watch?v=${ytId}` : '',
        youtubeVideoId: ytId,
        uploadedVideoUrl: nextVideoType === 'upload' ? lessonUploadDraft.trim() : '',
        contentMarkdown: lessonMarkdownDraft,
        pdfMaterials: lessonPdfsDraft,
        resources: lessonResourcesDraft,
      });
      setEditingLesson(null);
      await onRefresh();
    } finally {
      setSaving(false);
    }
  };

  const handleSaveVideoEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingVideo || !videoTitleDraft.trim()) return;
    setSaving(true);
    try {
      await updateUploadedVideoTitle(editingVideo.id, videoTitleDraft.trim());
      setEditingVideo(null);
      await onRefresh();
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteMediaFile = async (fileName: string) => {
    const token = await getIdToken();
    if (token && fileName) {
      await fetch(`/api/media/${encodeURIComponent(fileName)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => {});
    }
  };

  const filterTabs: { id: ContentFilterType; label: string }[] = [
    { id: 'all', label: 'All Content' },
    { id: 'course_posters', label: 'Course Posters' },
    { id: 'lesson_thumbnails', label: 'Lesson Thumbnails' },
    { id: 'youtube_videos', label: 'YouTube Videos' },
    { id: 'direct_videos', label: 'Direct Videos' },
    { id: 'descriptions', label: 'Course Descriptions' },
    { id: 'materials', label: 'Learning Materials' },
  ];

  return (
    <div className="space-y-6">
      {/* Header & Search / Filter Bar */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Centralized Content Library
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Search, filter, edit, or delete course posters, lesson thumbnails, YouTube links, direct videos, course descriptions, and learning materials.
            </p>
          </div>
          <div className="text-xs font-mono tabular-nums text-slate-500">
            {posters.length} posters · {lessons.length} lessons · {videos.length} uploads
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-8 relative">
            <Search className="w-4 h-4 text-slate-400 absolute start-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search posters, videos, descriptions, PDFs, or courses..."
              className="w-full ps-10 pe-4 py-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-sm"
            />
          </div>
          <div className="md:col-span-4">
            <select
              value={courseFilter}
              onChange={(e) => setCourseFilter(e.target.value)}
              className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-sm"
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

        <div className="flex flex-wrap items-center gap-1.5 bg-slate-100 dark:bg-slate-950 p-1.5 rounded-xl border border-slate-200 dark:border-slate-800">
          {filterTabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setFilterType(t.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                filterType === t.id
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </section>

      {/* 1. Course Posters */}
      {showSection('course_posters') && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <ImageIcon className="w-4 h-4 text-sky-600" />
              <span>Course Posters ({filteredCoursePosters.length + filteredPosterAssets.length})</span>
            </h3>
            <button
              type="button"
              onClick={onJumpToPosterEdit}
              className="text-xs font-semibold text-sky-600 hover:underline"
            >
              Open Poster Studio
            </button>
          </div>

          {filteredCoursePosters.length === 0 && filteredPosterAssets.length === 0 ? (
            <p className="text-xs text-slate-500">No course posters found.</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredCoursePosters.map((c) => (
                <div
                  key={`cp_${c.id}`}
                  className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden bg-slate-50 dark:bg-slate-950 flex flex-col"
                >
                  <div className="aspect-[16/9] bg-slate-200 dark:bg-slate-900">
                    {c.thumbnailUrl && (
                      <img
                        src={c.thumbnailUrl}
                        alt={c.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    )}
                  </div>
                  <div className="p-3.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[11px] text-slate-500">Course Poster</p>
                      <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                        {c.title}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingCourse(c);
                          setCourseDescDraft(c.description);
                          setCourseThumbDraft(c.thumbnailUrl || '');
                        }}
                        className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                        title="Edit poster URL"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await updateCourse(c.id, { thumbnailUrl: '' });
                          await onRefresh();
                        }}
                        className="p-1.5 rounded-lg border border-rose-200 dark:border-rose-900 text-rose-600"
                        title="Remove poster from course"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}

              {filteredPosterAssets.map((p) => (
                <div
                  key={`pa_${p.id}`}
                  className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden bg-slate-50 dark:bg-slate-950 flex flex-col"
                >
                  <div className="aspect-[16/9] bg-slate-200 dark:bg-slate-900">
                    <img
                      src={p.url}
                      alt={p.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="p-3.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[11px] text-slate-500 capitalize">
                        Uploaded Poster · {p.targetType}
                      </p>
                      <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                        {p.title}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await handleDeleteMediaFile(p.fileName);
                        await deletePosterRecord(p.id);
                        await onRefresh();
                      }}
                      className="p-1.5 rounded-lg border border-rose-200 dark:border-rose-900 text-rose-600 shrink-0"
                      title="Delete uploaded poster"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* 2. Lesson Thumbnails */}
      {showSection('lesson_thumbnails') && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
          <h3 className="font-display text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <ImageIcon className="w-4 h-4 text-sky-600" />
            <span>Lesson Thumbnails ({filteredLessonThumbnails.length})</span>
          </h3>
          {filteredLessonThumbnails.length === 0 ? (
            <p className="text-xs text-slate-500">No lesson thumbnails assigned yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredLessonThumbnails.map((l) => (
                <div key={l.id} className="py-3 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src={l.thumbnailUrl}
                      alt={l.title}
                      referrerPolicy="no-referrer"
                      className="w-20 h-12 rounded-lg object-cover bg-slate-200 dark:bg-slate-800 shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="text-xs text-slate-500 truncate">
                        {courseMap.get(l.courseId)?.title || l.courseId}
                      </p>
                      <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {l.title}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingLesson(l);
                        setLessonTitleDraft(l.title);
                        setLessonDescDraft(l.description || '');
                        setLessonThumbDraft(l.thumbnailUrl || '');
                        setLessonYtDraft(l.youtubeUrl || '');
                        setLessonUploadDraft(l.uploadedVideoUrl || '');
                        setLessonMarkdownDraft(l.contentMarkdown || '');
                        setLessonPdfsDraft(l.pdfMaterials || []);
                        setLessonResourcesDraft(l.resources || []);
                      }}
                      className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await updateLesson(l.courseId, l.id, { thumbnailUrl: '' });
                        await onRefresh();
                      }}
                      className="p-1.5 rounded-lg border border-rose-200 dark:border-rose-900 text-rose-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* 3. YouTube Videos */}
      {showSection('youtube_videos') && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
          <h3 className="font-display text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <LinkIcon className="w-4 h-4 text-sky-600" />
            <span>YouTube Lesson Videos ({filteredYouTubeLessons.length})</span>
          </h3>
          {filteredYouTubeLessons.length === 0 ? (
            <p className="text-xs text-slate-500">No YouTube videos found.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredYouTubeLessons.map((l) => (
                <div key={l.id} className="py-3 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-xs text-slate-500 truncate">
                      {courseMap.get(l.courseId)?.title || l.courseId} · ID:{' '}
                      <span className="font-mono">{l.youtubeVideoId}</span>
                    </p>
                    <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {l.title}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingLesson(l);
                        setLessonTitleDraft(l.title);
                        setLessonDescDraft(l.description || '');
                        setLessonThumbDraft(l.thumbnailUrl || '');
                        setLessonYtDraft(l.youtubeUrl || '');
                        setLessonUploadDraft(l.uploadedVideoUrl || '');
                        setLessonMarkdownDraft(l.contentMarkdown || '');
                        setLessonPdfsDraft(l.pdfMaterials || []);
                        setLessonResourcesDraft(l.resources || []);
                      }}
                      className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await updateLesson(l.courseId, l.id, {
                          videoType: 'none',
                          youtubeUrl: '',
                          youtubeVideoId: '',
                        });
                        await onRefresh();
                      }}
                      className="p-1.5 rounded-lg border border-rose-200 dark:border-rose-900 text-rose-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* 4. Directly Uploaded Videos */}
      {showSection('direct_videos') && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
          <h3 className="font-display text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Film className="w-4 h-4 text-sky-600" />
            <span>Directly Uploaded Videos ({filteredDirectVideos.length})</span>
          </h3>
          {filteredDirectVideos.length === 0 ? (
            <p className="text-xs text-slate-500">No direct video uploads found.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredDirectVideos.map((v) => (
                <div key={v.id} className="py-3 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {v.title}
                    </p>
                    <p className="text-xs font-mono text-slate-500 truncate">
                      {(v.sizeBytes / (1024 * 1024)).toFixed(2)} MB · {v.url}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingVideo(v);
                        setVideoTitleDraft(v.title);
                      }}
                      className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await handleDeleteMediaFile(v.fileName);
                        await deleteUploadedVideoRecord(v.id);
                        await onRefresh();
                      }}
                      className="p-1.5 rounded-lg border border-rose-200 dark:border-rose-900 text-rose-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* 5. Course Descriptions */}
      {showSection('descriptions') && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
          <h3 className="font-display text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-sky-600" />
            <span>Course Descriptions ({filteredDescriptions.length})</span>
          </h3>
          {filteredDescriptions.length === 0 ? (
            <p className="text-xs text-slate-500">No courses created yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredDescriptions.map((c) => (
                <div key={c.id} className="py-3 flex items-start justify-between gap-4">
                  <div className="min-w-0 space-y-1">
                    <p className="text-sm font-semibold text-slate-900 dark:text-white">
                      {c.title}
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2">
                      {c.description}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingCourse(c);
                      setCourseDescDraft(c.description);
                      setCourseThumbDraft(c.thumbnailUrl || '');
                    }}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium shrink-0"
                  >
                    Edit Description
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* 6. Learning Materials (PDFs, Resources & Notes) */}
      {showSection('materials') && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
          <h3 className="font-display text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <FileText className="w-4 h-4 text-sky-600" />
            <span>Lesson Notes, PDFs & Learning Materials ({filteredMaterialsLessons.length})</span>
          </h3>
          {filteredMaterialsLessons.length === 0 ? (
            <p className="text-xs text-slate-500">No learning materials attached to lessons yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredMaterialsLessons.map((l) => (
                <div key={l.id} className="py-3 flex items-center justify-between gap-4">
                  <div className="min-w-0 space-y-1">
                    <p className="text-xs text-slate-500">
                      {courseMap.get(l.courseId)?.title || l.courseId}
                    </p>
                    <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {l.title}
                    </p>
                    <p className="text-xs text-slate-500 font-mono tabular-nums">
                      {l.pdfMaterials?.length || 0} PDFs · {l.resources?.length || 0} links ·{' '}
                      {l.contentMarkdown ? `${l.contentMarkdown.length} chars notes` : 'No text notes'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingLesson(l);
                      setLessonTitleDraft(l.title);
                      setLessonDescDraft(l.description || '');
                      setLessonThumbDraft(l.thumbnailUrl || '');
                      setLessonYtDraft(l.youtubeUrl || '');
                      setLessonUploadDraft(l.uploadedVideoUrl || '');
                      setLessonMarkdownDraft(l.contentMarkdown || '');
                      setLessonPdfsDraft(l.pdfMaterials || []);
                      setLessonResourcesDraft(l.resources || []);
                    }}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium shrink-0"
                  >
                    Edit Materials
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Course Edit Modal */}
      {editingCourse && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveCourseEdit}
            className="max-w-lg w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold">Edit Course Content</h3>
              <button type="button" onClick={() => setEditingCourse(null)}>
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>
            <p className="text-xs font-semibold text-sky-600">{editingCourse.title}</p>
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">
                Course Poster URL
              </label>
              <input
                type="text"
                value={courseThumbDraft}
                onChange={(e) => setCourseThumbDraft(e.target.value)}
                className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">
                Course Description
              </label>
              <textarea
                required
                rows={4}
                value={courseDescDraft}
                onChange={(e) => setCourseDescDraft(e.target.value)}
                className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingCourse(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                style={{ backgroundColor: siteSettings.accentColor || '#0284c7' }}
                className="px-5 py-2 rounded-xl text-xs font-semibold text-white"
              >
                {saving ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Lesson Edit Modal */}
      {editingLesson && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveLessonEdit}
            className="max-w-2xl w-full max-h-[90vh] overflow-y-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold">Edit Lesson Media & Materials</h3>
              <button type="button" onClick={() => setEditingLesson(null)}>
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Title</label>
                <input
                  required
                  type="text"
                  value={lessonTitleDraft}
                  onChange={(e) => setLessonTitleDraft(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">
                  Thumbnail / Poster URL
                </label>
                <input
                  type="text"
                  value={lessonThumbDraft}
                  onChange={(e) => setLessonThumbDraft(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">
                  YouTube Link (leave empty if none)
                </label>
                <input
                  type="text"
                  value={lessonYtDraft}
                  onChange={(e) => setLessonYtDraft(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">
                  Uploaded Video URL
                </label>
                <input
                  type="text"
                  value={lessonUploadDraft}
                  onChange={(e) => setLessonUploadDraft(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">
                Lesson Description
              </label>
              <textarea
                rows={2}
                value={lessonDescDraft}
                onChange={(e) => setLessonDescDraft(e.target.value)}
                className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">
                Lesson Study Notes (Markdown)
              </label>
              <textarea
                rows={4}
                value={lessonMarkdownDraft}
                onChange={(e) => setLessonMarkdownDraft(e.target.value)}
                className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-sm"
              />
            </div>

            {lessonPdfsDraft.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Attached PDFs
                </p>
                {lessonPdfsDraft.map((pdf, idx) => (
                  <div key={idx} className="flex items-center justify-between text-xs bg-slate-50 dark:bg-slate-950 px-3 py-2 rounded-lg">
                    <span className="truncate">{pdf.title}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setLessonPdfsDraft((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="text-rose-600"
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            )}

            {lessonResourcesDraft.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Additional Resources
                </p>
                {lessonResourcesDraft.map((res, idx) => (
                  <div key={idx} className="flex items-center justify-between text-xs bg-slate-50 dark:bg-slate-950 px-3 py-2 rounded-lg">
                    <span className="truncate">{res.title}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setLessonResourcesDraft((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="text-rose-600"
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingLesson(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                style={{ backgroundColor: siteSettings.accentColor || '#0284c7' }}
                className="px-5 py-2 rounded-xl text-xs font-semibold text-white"
              >
                {saving ? 'Saving...' : 'Save Lesson Updates'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Direct Video Title Edit Modal */}
      {editingVideo && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveVideoEdit}
            className="max-w-md w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold">Edit Direct Video Title</h3>
              <button type="button" onClick={() => setEditingVideo(null)}>
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>
            <input
              required
              type="text"
              value={videoTitleDraft}
              onChange={(e) => setVideoTitleDraft(e.target.value)}
              className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-sm"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingVideo(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                style={{ backgroundColor: siteSettings.accentColor || '#0284c7' }}
                className="px-5 py-2 rounded-xl text-xs font-semibold text-white"
              >
                {saving ? 'Saving...' : 'Save Title'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
