import { useState } from 'react';
import { Check, Edit3, Film, Link2, Trash2, Upload } from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import { Course, Lesson, UploadedVideo } from '../../types';
import {
  createUploadedVideoRecord,
  deleteUploadedVideoRecord,
  updateLesson,
  updateUploadedVideoTitle,
} from '../../lib/db';
import { VideoLearningPlayer } from '../VideoLearningPlayer';

interface AdminVideoLibraryProps {
  courses?: Course[];
  lessons?: Lesson[];
  videos: UploadedVideo[];
  onRefresh: () => Promise<void>;
}

const CHUNK_SIZE_BYTES = 2 * 1024 * 1024;

export function AdminVideoLibrary({
  courses = [],
  lessons = [],
  videos,
  onRefresh,
}: AdminVideoLibraryProps) {
  const { getIdToken, siteSettings } = useApp();

  const [videoTitle, setVideoTitle] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [progressPct, setProgressPct] = useState(0);
  const [uploadStatus, setUploadStatus] = useState('');
  const [error, setError] = useState<string | null>(null);

  // Optional direct assignment to course + lesson
  const [assignCourseId, setAssignCourseId] = useState('');
  const [assignLessonId, setAssignLessonId] = useState('');

  const [previewVideo, setPreviewVideo] = useState<UploadedVideo | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [assigningVideoId, setAssigningVideoId] = useState<string | null>(null);
  const [rowCourseId, setRowCourseId] = useState('');
  const [rowLessonId, setRowLessonId] = useState('');

  const courseLessons = lessons.filter((l) => l.courseId === assignCourseId);
  const rowLessons = lessons.filter((l) => l.courseId === rowCourseId);

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) return;
    setError(null);
    setUploading(true);
    setProgressPct(0);
    setUploadStatus('Initializing resumable upload...');

    try {
      const token = await getIdToken();
      if (!token) throw new Error('Super Admin authentication required.');

      const totalChunks = Math.max(1, Math.ceil(selectedFile.size / CHUNK_SIZE_BYTES));
      const signature = `${selectedFile.name}_${selectedFile.size}_${selectedFile.lastModified}`;
      let hashNum = 0;
      for (let idx = 0; idx < signature.length; idx++) {
        hashNum = (hashNum * 31 + signature.charCodeAt(idx)) | 0;
      }
      const fileHash = `vid_${Math.abs(hashNum).toString(36).padEnd(8, '0')}`;

      const initRes = await fetch('/api/uploads/init', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          fileName: selectedFile.name,
          mimeType: selectedFile.type || 'video/mp4',
          totalSize: selectedFile.size,
          totalChunks,
          fileHash,
        }),
      });
      const initData = await initRes.json();
      if (!initRes.ok) throw new Error(initData.error || 'Failed to start upload.');

      const uploadedSet = new Set<number>(initData.uploadedChunks || []);
      const uploadId = initData.uploadId;

      for (let i = 0; i < totalChunks; i++) {
        if (uploadedSet.has(i)) {
          setProgressPct(Math.round(((i + 1) / totalChunks) * 95));
          continue;
        }
        setUploadStatus(`Uploading part ${i + 1} of ${totalChunks}...`);
        const start = i * CHUNK_SIZE_BYTES;
        const end = Math.min(selectedFile.size, start + CHUNK_SIZE_BYTES);
        const sliceBuf = await selectedFile.slice(start, end).arrayBuffer();

        const chunkRes = await fetch(`/api/uploads/chunk/${uploadId}/${i}`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/octet-stream',
            Authorization: `Bearer ${token}`,
          },
          body: sliceBuf,
        });
        if (!chunkRes.ok) {
          const errData = await chunkRes.json().catch(() => ({}));
          throw new Error(errData.error || `Part ${i + 1} upload failed.`);
        }
        setProgressPct(Math.round(((i + 1) / totalChunks) * 95));
      }

      setUploadStatus('Finalizing video stream...');
      const completeRes = await fetch(`/api/uploads/complete/${uploadId}`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      const completeData = await completeRes.json();
      if (!completeRes.ok) throw new Error(completeData.error || 'Failed to finalize upload.');

      await createUploadedVideoRecord({
        title: videoTitle.trim() || selectedFile.name.replace(/\.[^/.]+$/, ''),
        fileName: completeData.fileName,
        url: completeData.url,
        mimeType: completeData.mimeType,
        sizeBytes: completeData.sizeBytes,
        status: 'ready',
      });

      if (assignCourseId && assignLessonId) {
        await updateLesson(assignCourseId, assignLessonId, {
          videoType: 'upload',
          uploadedVideoUrl: completeData.url,
          youtubeUrl: '',
          youtubeVideoId: '',
        });
      }

      setProgressPct(100);
      setUploadStatus(
        assignCourseId && assignLessonId
          ? 'Upload complete and assigned to lesson.'
          : 'Upload complete and ready for streaming.'
      );
      setVideoTitle('');
      setSelectedFile(null);
      setAssignLessonId('');
      await onRefresh();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleSaveTitle = async (vidId: string) => {
    if (!editingTitle.trim()) return;
    await updateUploadedVideoTitle(vidId, editingTitle);
    setEditingId(null);
    await onRefresh();
  };

  const handleAssignExistingVideo = async (vid: UploadedVideo) => {
    if (!rowCourseId || !rowLessonId) return;
    await updateLesson(rowCourseId, rowLessonId, {
      videoType: 'upload',
      uploadedVideoUrl: vid.url,
      youtubeUrl: '',
      youtubeVideoId: '',
    });
    setAssigningVideoId(null);
    setRowCourseId('');
    setRowLessonId('');
    setUploadStatus(`Assigned "${vid.title}" to the selected lesson.`);
    await onRefresh();
  };

  const handleDeleteVideo = async (vid: UploadedVideo) => {
    const token = await getIdToken();
    if (token && vid.fileName) {
      await fetch(`/api/media/${encodeURIComponent(vid.fileName)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => {});
    }
    // Clear references from any lesson currently using this stream URL
    const matchingLessons = lessons.filter(
      (l) => l.videoType === 'upload' && l.uploadedVideoUrl === vid.url
    );
    for (const les of matchingLessons) {
      await updateLesson(les.courseId, les.id, {
        videoType: 'none',
        uploadedVideoUrl: '',
      });
    }

    await deleteUploadedVideoRecord(vid.id);
    if (previewVideo?.id === vid.id) setPreviewVideo(null);
    await onRefresh();
  };

  return (
    <div className="space-y-8">
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-5">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Upload className="w-5 h-5 text-sky-600" />
            <span>Direct Video Upload (Resumable Chunked Streaming)</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Upload MP4, WebM, MOV, MKV, M4V, or OGG video files from phone or computer. Large files upload in resumable chunks and support instant byte-range seeking.
          </p>
        </div>

        <form onSubmit={handleUploadSubmit} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
            <div className="md:col-span-5">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Video Title
              </label>
              <input
                type="text"
                value={videoTitle}
                onChange={(e) => setVideoTitle(e.target.value)}
                placeholder="Lecture 1: Foundations"
                className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-sm"
              />
            </div>

            <div className="md:col-span-5">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Select Video File
              </label>
              <input
                type="file"
                accept="video/*,.mp4,.webm,.mov,.mkv,.m4v,.ogg"
                onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                className="w-full text-xs text-slate-600 dark:text-slate-300 file:me-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:bg-slate-200 dark:file:bg-slate-800 file:text-xs file:font-semibold"
              />
            </div>

            <div className="md:col-span-2">
              <button
                type="submit"
                disabled={uploading || !selectedFile}
                style={{ backgroundColor: siteSettings.accentColor || '#0284c7' }}
                className="w-full py-2.5 px-4 rounded-xl text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
              >
                {uploading ? `${progressPct}%` : 'Upload'}
              </button>
            </div>
          </div>

          {courses.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Assign to Course (Optional)
                </label>
                <select
                  value={assignCourseId}
                  onChange={(e) => {
                    setAssignCourseId(e.target.value);
                    setAssignLessonId('');
                  }}
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2 text-sm"
                >
                  <option value="">Library only (assign later)</option>
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title}
                    </option>
                  ))}
                </select>
              </div>

              {assignCourseId && (
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Target Lesson
                  </label>
                  <select
                    value={assignLessonId}
                    onChange={(e) => setAssignLessonId(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2 text-sm"
                  >
                    <option value="">Choose lesson...</option>
                    {courseLessons.map((les) => (
                      <option key={les.id} value={les.id}>
                        {les.title}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          )}
        </form>

        {(uploading || uploadStatus) && (
          <div className="space-y-1.5">
            <div className="flex justify-between text-xs text-slate-600 dark:text-slate-300">
              <span>{uploadStatus}</span>
              <span className="font-mono tabular-nums">{progressPct}%</span>
            </div>
            <div className="w-full h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-sky-600 transition-all"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        )}

        {error && <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}
      </section>

      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
        <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <Film className="w-5 h-5 text-sky-600" />
          <span>Uploaded Video Library ({videos.length})</span>
        </h2>

        {videos.length === 0 ? (
          <p className="text-sm text-slate-500">No direct videos uploaded yet.</p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {videos.map((v) => {
              const linkedCount = lessons.filter(
                (l) => l.videoType === 'upload' && l.uploadedVideoUrl === v.url
              ).length;
              return (
                <div key={v.id} className="py-3.5 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      {editingId === v.id ? (
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={editingTitle}
                            onChange={(e) => setEditingTitle(e.target.value)}
                            className="bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1 text-sm"
                          />
                          <button
                            onClick={() => handleSaveTitle(v.id)}
                            className="p-1.5 rounded bg-emerald-600 text-white"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                          {v.title}
                        </p>
                      )}
                      <p className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                        {(v.sizeBytes / (1024 * 1024)).toFixed(2)} MB · {v.mimeType} · {linkedCount} lesson(s)
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        onClick={() => setPreviewVideo(previewVideo?.id === v.id ? null : v)}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium"
                      >
                        {previewVideo?.id === v.id ? 'Close Preview' : 'Preview'}
                      </button>
                      {courses.length > 0 && (
                        <button
                          onClick={() => {
                            setAssigningVideoId(assigningVideoId === v.id ? null : v.id);
                            setRowCourseId('');
                            setRowLessonId('');
                          }}
                          className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium flex items-center gap-1"
                        >
                          <Link2 className="w-3.5 h-3.5" />
                          <span>Assign Lesson</span>
                        </button>
                      )}
                      <button
                        onClick={() => {
                          setEditingId(v.id);
                          setEditingTitle(v.title);
                        }}
                        className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                        aria-label="Edit video title"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => handleDeleteVideo(v)}
                        className="p-1.5 rounded-lg border border-rose-200 dark:border-rose-900 text-rose-600"
                        aria-label="Delete video"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {assigningVideoId === v.id && (
                    <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-2 items-center">
                      <select
                        value={rowCourseId}
                        onChange={(e) => {
                          setRowCourseId(e.target.value);
                          setRowLessonId('');
                        }}
                        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs"
                      >
                        <option value="">Select course...</option>
                        {courses.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.title}
                          </option>
                        ))}
                      </select>
                      <select
                        value={rowLessonId}
                        onChange={(e) => setRowLessonId(e.target.value)}
                        disabled={!rowCourseId}
                        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs disabled:opacity-50"
                      >
                        <option value="">Select lesson...</option>
                        {rowLessons.map((les) => (
                          <option key={les.id} value={les.id}>
                            {les.title}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={!rowCourseId || !rowLessonId}
                        onClick={() => handleAssignExistingVideo(v)}
                        style={{ backgroundColor: siteSettings.accentColor || '#0284c7' }}
                        className="py-1.5 px-3 rounded-lg text-xs font-semibold text-white disabled:opacity-50"
                      >
                        Link Video to Lesson
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {previewVideo && (
          <div className="pt-4 max-w-2xl">
            <VideoLearningPlayer
              videoType="upload"
              uploadedVideoUrl={previewVideo.url}
              title={previewVideo.title}
            />
          </div>
        )}
      </section>
    </div>
  );
}
