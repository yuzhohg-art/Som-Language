import { useEffect, useState } from 'react';
import { Eye, EyeOff, MessageSquare, Pin, Plus, Search, Trash2 } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { CommunityPost, CommunityReply, Course } from '../types';
import {
  awardStudentProgress,
  createCommunityPost,
  createPostReply,
  deleteCommunityPost,
  fetchCommunityPosts,
  fetchPostReplies,
  fetchPublishedCourses,
  moderateCommunityPost,
} from '../lib/db';
import { formatFriendlyError } from '../lib/errors';

export function CommunityPage() {
  const { profile, setProfileState, isAdmin, siteSettings, setView, t } = useApp();

  const [posts, setPosts] = useState<CommunityPost[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedPost, setSelectedPost] = useState<CommunityPost | null>(null);
  const [replies, setReplies] = useState<CommunityReply[]>([]);
  const [loadingReplies, setLoadingReplies] = useState(false);

  // Composer state
  const [showNewModal, setShowNewModal] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newContent, setNewContent] = useState('');
  const [newCourseId, setNewCourseId] = useState('');
  const [replyText, setReplyText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [communityError, setCommunityError] = useState<string | null>(null);

  const loadPosts = async () => {
    setLoading(true);
    try {
      const [postList, courseList] = await Promise.all([
        fetchCommunityPosts(isAdmin),
        fetchPublishedCourses().catch(() => []),
      ]);
      // Sort pinned first
      postList.sort((a, b) => Number(b.pinned) - Number(a.pinned));
      setPosts(postList);
      setCourses(courseList);
    } catch {
      setPosts([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPosts();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin]);

  const openThread = async (post: CommunityPost) => {
    setSelectedPost(post);
    setLoadingReplies(true);
    try {
      const r = await fetchPostReplies(post.id, isAdmin);
      setReplies(r);
    } catch {
      setReplies([]);
    } finally {
      setLoadingReplies(false);
    }
  };

  const handleCreatePost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) {
      setView('auth');
      return;
    }
    if (!newTitle.trim() || !newContent.trim()) return;
    setSubmitting(true);
    setCommunityError(null);
    try {
      const linkedCourse = courses.find((c) => c.id === newCourseId);
      await createCommunityPost({
        authorId: profile.uid,
        authorName: profile.displayName,
        authorPhoto: profile.photoURL,
        courseId: linkedCourse?.id,
        courseTitle: linkedCourse?.title,
        title: newTitle,
        content: newContent,
      });
      const updated = await awardStudentProgress(profile, 15, 'community_helper');
      setProfileState(updated);
      setNewTitle('');
      setNewContent('');
      setNewCourseId('');
      setShowNewModal(false);
      await loadPosts();
    } catch (err) {
      setCommunityError(formatFriendlyError(err, 'Could not publish discussion. Please try again.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) {
      setView('auth');
      return;
    }
    if (!selectedPost || !replyText.trim()) return;
    setSubmitting(true);
    setCommunityError(null);
    try {
      await createPostReply({
        postId: selectedPost.id,
        authorId: profile.uid,
        authorName: profile.displayName,
        authorPhoto: profile.photoURL,
        content: replyText,
      });
      const updated = await awardStudentProgress(profile, 10, 'community_helper');
      setProfileState(updated);
      setReplyText('');
      await openThread({ ...selectedPost, replyCount: selectedPost.replyCount + 1 });
      await loadPosts();
    } catch (err) {
      setCommunityError(formatFriendlyError(err, 'Could not send reply. Please try again.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleModerate = async (post: CommunityPost, action: 'pin' | 'hide' | 'delete') => {
    if (!isAdmin) return;
    setCommunityError(null);
    try {
      if (action === 'delete') {
        await deleteCommunityPost(post.id);
        if (selectedPost?.id === post.id) setSelectedPost(null);
      } else if (action === 'pin') {
        await moderateCommunityPost(post.id, { pinned: !post.pinned });
      } else if (action === 'hide') {
        await moderateCommunityPost(post.id, { hidden: !post.hidden });
      }
      await loadPosts();
    } catch (err) {
      setCommunityError(formatFriendlyError(err, 'Could not moderate post. Please try again.'));
    }
  };

  const filteredPosts = posts.filter((p) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      p.title.toLowerCase().includes(q) ||
      p.content.toLowerCase().includes(q) ||
      p.authorName.toLowerCase().includes(q) ||
      (p.courseTitle || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-6">
        <div>
          <h1 className="font-display text-3xl font-bold text-slate-900 dark:text-white">
            {t('community.title')}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            {t('community.subtitle')}
          </p>
        </div>

        <button
          onClick={() => (profile ? setShowNewModal(true) : setView('auth'))}
          style={{ backgroundColor: siteSettings.accentColor || '#0284c7' }}
          className="px-4 py-2.5 rounded-xl text-sm font-semibold text-white hover:opacity-90 flex items-center gap-2 self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>{t('community.newPost')}</span>
        </button>
      </div>

      {communityError && (
        <div className="px-4 py-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-xs text-rose-700 dark:text-rose-200 flex items-center justify-between gap-3">
          <span>{communityError}</span>
          <button
            type="button"
            onClick={() => setCommunityError(null)}
            className="font-semibold hover:underline shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Search */}
      <div className="relative max-w-md">
        <Search className="w-4 h-4 text-slate-400 absolute start-3.5 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search discussions or course topics..."
          className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl ps-10 pe-4 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
        />
      </div>

      {/* Main Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Thread List */}
        <div className="lg:col-span-6 space-y-3">
          {loading ? (
            <div className="h-40 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl animate-pulse" />
          ) : filteredPosts.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 text-center space-y-3">
              <MessageSquare className="w-8 h-8 text-slate-400 mx-auto" />
              <p className="text-sm text-slate-600 dark:text-slate-400">{t('community.empty')}</p>
            </div>
          ) : (
            filteredPosts.map((post) => (
              <article
                key={post.id}
                onClick={() => openThread(post)}
                className={`cursor-pointer p-5 rounded-xl border transition-colors ${
                  selectedPost?.id === post.id
                    ? 'bg-sky-50/70 dark:bg-sky-950/30 border-sky-500'
                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span>{post.authorName}</span>
                      {post.courseTitle && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="truncate">{post.courseTitle}</span>
                        </>
                      )}
                      {post.pinned && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-sky-600 dark:text-sky-400 font-medium">Pinned</span>
                        </>
                      )}
                      {post.hidden && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-amber-600 font-medium">Hidden</span>
                        </>
                      )}
                    </div>
                    <h2 className="font-semibold text-slate-900 dark:text-white text-base">
                      {post.title}
                    </h2>
                    <p className="text-sm text-slate-600 dark:text-slate-300 line-clamp-2">
                      {post.content}
                    </p>
                  </div>
                  <span className="text-xs font-mono tabular-nums text-slate-500 shrink-0">
                    {post.replyCount} replies
                  </span>
                </div>

                {isAdmin && (
                  <div
                    className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center gap-3 text-xs"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      onClick={() => handleModerate(post, 'pin')}
                      className="text-slate-600 dark:text-slate-300 hover:text-sky-600 flex items-center gap-1"
                    >
                      <Pin className="w-3.5 h-3.5" />
                      <span>{post.pinned ? 'Unpin' : 'Pin'}</span>
                    </button>
                    <button
                      onClick={() => handleModerate(post, 'hide')}
                      className="text-slate-600 dark:text-slate-300 hover:text-amber-600 flex items-center gap-1"
                    >
                      {post.hidden ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                      <span>{post.hidden ? 'Unhide' : 'Hide'}</span>
                    </button>
                    <button
                      onClick={() => handleModerate(post, 'delete')}
                      className="text-rose-600 hover:underline flex items-center gap-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete</span>
                    </button>
                  </div>
                )}
              </article>
            ))
          )}
        </div>

        {/* Thread Detail */}
        <div className="lg:col-span-6">
          {selectedPost ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-6 sticky top-24">
              <div className="space-y-2 pb-4 border-b border-slate-200 dark:border-slate-800">
                <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span>{selectedPost.authorName}</span>
                  {selectedPost.courseTitle && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{selectedPost.courseTitle}</span>
                    </>
                  )}
                </div>
                <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                  {selectedPost.title}
                </h2>
                <p className="text-sm text-slate-700 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                  {selectedPost.content}
                </p>
              </div>

              <div className="space-y-3 max-h-80 overflow-y-auto">
                <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Replies ({replies.length})
                </h3>
                {loadingReplies ? (
                  <p className="text-xs text-slate-500">Loading replies...</p>
                ) : replies.length === 0 ? (
                  <p className="text-xs text-slate-500">No replies yet. Help answer this learner.</p>
                ) : (
                  replies.map((r) => (
                    <div
                      key={r.id}
                      className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1"
                    >
                      <p className="text-xs font-semibold text-slate-900 dark:text-white">
                        {r.authorName}
                      </p>
                      <p className="text-sm text-slate-700 dark:text-slate-300 whitespace-pre-wrap">
                        {r.content}
                      </p>
                    </div>
                  ))
                )}
              </div>

              <form onSubmit={handleSendReply} className="space-y-3 pt-3 border-t border-slate-200 dark:border-slate-800">
                <textarea
                  rows={3}
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder={profile ? 'Write a helpful reply...' : 'Sign in with Google to reply...'}
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={submitting || !replyText.trim()}
                    style={{ backgroundColor: siteSettings.accentColor || '#0284c7' }}
                    className="px-4 py-2 rounded-lg text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
                  >
                    {profile ? 'Post Reply' : 'Sign In to Reply'}
                  </button>
                </div>
              </form>
            </div>
          ) : (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center text-sm text-slate-500 dark:text-slate-400">
              Select a discussion thread to read replies and join the conversation.
            </div>
          )}
        </div>
      </div>

      {/* Create Thread Modal */}
      {showNewModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-lg w-full p-6 space-y-4">
            <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
              {t('community.newPost')}
            </h2>
            <form onSubmit={handleCreatePost} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Topic Title
                </label>
                <input
                  required
                  type="text"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="What is your question or topic?"
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Related Course (Optional)
                </label>
                <select
                  value={newCourseId}
                  onChange={(e) => setNewCourseId(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-sm"
                >
                  <option value="">General Learning Discussion</option>
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Details
                </label>
                <textarea
                  required
                  rows={4}
                  value={newContent}
                  onChange={(e) => setNewContent(e.target.value)}
                  placeholder="Share your question, context, or study insight..."
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-sm"
                />
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowNewModal(false)}
                  className="px-4 py-2 rounded-lg text-sm font-medium border border-slate-200 dark:border-slate-700"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  style={{ backgroundColor: siteSettings.accentColor || '#0284c7' }}
                  className="px-5 py-2 rounded-lg text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
                >
                  {submitting ? t('common.loading') : 'Publish Discussion'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
