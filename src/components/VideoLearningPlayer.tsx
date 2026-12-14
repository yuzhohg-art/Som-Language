import { useEffect, useRef, useState } from 'react';
import { Maximize, Minimize, Pause, Play, Volume2, VolumeX } from 'lucide-react';
import { VideoType } from '../types';
import { formatDuration } from '../lib/youtube';

interface VideoLearningPlayerProps {
  videoType: VideoType;
  youtubeVideoId?: string;
  uploadedVideoUrl?: string;
  posterUrl?: string;
  title: string;
  initialPositionSec?: number;
  onProgressSave?: (positionSec: number) => void;
  onVideoEnded?: () => void;
}

declare global {
  interface Window {
    YT?: {
      Player: new (
        element: HTMLElement | string,
        options: {
          host?: string;
          videoId: string;
          playerVars?: Record<string, number | string>;
          events?: {
            onReady?: (event: { target: YTPlayer }) => void;
            onStateChange?: (event: { data: number; target: YTPlayer }) => void;
          };
        }
      ) => YTPlayer;
      PlayerState?: {
        ENDED: number;
        PLAYING: number;
        PAUSED: number;
      };
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

interface YTPlayer {
  playVideo: () => void;
  pauseVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
  setVolume: (vol: number) => void;
  mute: () => void;
  unMute: () => void;
  isMuted: () => boolean;
  getCurrentTime: () => number;
  getDuration: () => number;
  setPlaybackRate: (rate: number) => void;
  destroy: () => void;
}

let ytApiPromise: Promise<void> | null = null;
function loadYouTubeApi(): Promise<void> {
  if (window.YT?.Player) return Promise.resolve();
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise((resolve) => {
    const prevCallback = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (prevCallback) prevCallback();
      resolve();
    };
    const script = document.createElement('script');
    script.src = 'https://www.youtube.com/iframe_api';
    script.async = true;
    document.head.appendChild(script);
  });
  return ytApiPromise;
}

export function VideoLearningPlayer({
  videoType,
  youtubeVideoId,
  uploadedVideoUrl,
  posterUrl,
  title,
  initialPositionSec = 0,
  onProgressSave,
  onVideoEnded,
}: VideoLearningPlayerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const ytHostRef = useRef<HTMLDivElement>(null);
  const ytPlayerRef = useRef<YTPlayer | null>(null);
  const lastSavedSecRef = useRef<number>(initialPositionSec);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(85);
  const [currentTime, setCurrentTime] = useState(initialPositionSec);
  const [duration, setDuration] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [ytReady, setYtReady] = useState(false);

  // Reset transient playback state when source changes
  useEffect(() => {
    setIsPlaying(false);
    setCurrentTime(initialPositionSec);
    setDuration(0);
    lastSavedSecRef.current = initialPositionSec;
  }, [videoType, youtubeVideoId, uploadedVideoUrl, initialPositionSec]);

  // Sync fullscreen state
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Periodic position persistence
  useEffect(() => {
    const interval = setInterval(() => {
      if (isPlaying && onProgressSave && Math.abs(currentTime - lastSavedSecRef.current) >= 5) {
        lastSavedSecRef.current = currentTime;
        onProgressSave(Math.floor(currentTime));
      }
    }, 5000);
    return () => clearInterval(interval);
  }, [isPlaying, currentTime, onProgressSave]);

  // Method A: Privacy-Enhanced YouTube Player (Policy-compliant minimal overlays)
  useEffect(() => {
    if (videoType !== 'youtube' || !youtubeVideoId) return;
    let active = true;
    let pollTimer: number | undefined;

    loadYouTubeApi().then(() => {
      if (!active || !ytHostRef.current || !window.YT?.Player) return;

      if (ytPlayerRef.current) {
        try {
          ytPlayerRef.current.destroy();
        } catch {
          // ignore
        }
        ytPlayerRef.current = null;
      }

      const mountEl = document.createElement('div');
      ytHostRef.current.innerHTML = '';
      ytHostRef.current.appendChild(mountEl);

      const player = new window.YT.Player(mountEl, {
        host: 'https://www.youtube-nocookie.com',
        videoId: youtubeVideoId,
        playerVars: {
          autoplay: 0,
          controls: 0,
          rel: 0,
          modestbranding: 1,
          iv_load_policy: 3,
          cc_load_policy: 0,
          fs: 0,
          disablekb: 1,
          playsinline: 1,
          enablejsapi: 1,
          origin: window.location.origin,
        },
        events: {
          onReady: (ev) => {
            if (!active) return;
            ytPlayerRef.current = ev.target;
            setYtReady(true);
            setDuration(ev.target.getDuration() || 0);
            ev.target.setVolume(volume);
            if (initialPositionSec > 2) {
              ev.target.seekTo(initialPositionSec, true);
              setCurrentTime(initialPositionSec);
            }
            pollTimer = window.setInterval(() => {
              if (!ytPlayerRef.current) return;
              const ct = ytPlayerRef.current.getCurrentTime() || 0;
              const dur = ytPlayerRef.current.getDuration() || 0;
              setCurrentTime(ct);
              if (dur > 0) setDuration(dur);
            }, 500);
          },
          onStateChange: (ev) => {
            if (!active) return;
            const state = ev.data;
            if (state === 1) {
              setIsPlaying(true);
            } else if (state === 2) {
              setIsPlaying(false);
              if (onProgressSave) {
                const ct = ev.target.getCurrentTime() || 0;
                lastSavedSecRef.current = ct;
                onProgressSave(Math.floor(ct));
              }
            } else if (state === 0) {
              setIsPlaying(false);
              if (onVideoEnded) onVideoEnded();
            }
          },
        },
      });
      ytPlayerRef.current = player;
    });

    return () => {
      active = false;
      if (pollTimer) clearInterval(pollTimer);
      if (ytPlayerRef.current) {
        try {
          ytPlayerRef.current.destroy();
        } catch {
          // ignore
        }
        ytPlayerRef.current = null;
      }
      setYtReady(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videoType, youtubeVideoId]);

  // Method B: Direct HTML5 Video setup (100% distraction-free native stream)
  useEffect(() => {
    if (videoType !== 'upload' || !videoRef.current) return;
    const vid = videoRef.current;
    vid.volume = volume / 100;
    vid.playbackRate = playbackRate;
  }, [videoType, uploadedVideoUrl, volume, playbackRate]);

  if (videoType === 'none' || (!youtubeVideoId && !uploadedVideoUrl)) {
    return null;
  }

  const togglePlay = () => {
    if (videoType === 'youtube' && ytPlayerRef.current) {
      if (isPlaying) ytPlayerRef.current.pauseVideo();
      else ytPlayerRef.current.playVideo();
    } else if (videoType === 'upload' && videoRef.current) {
      if (videoRef.current.paused) {
        videoRef.current.play().catch(() => {});
        setIsPlaying(true);
      } else {
        videoRef.current.pause();
        setIsPlaying(false);
      }
    }
  };

  const handleSeek = (nextSec: number) => {
    setCurrentTime(nextSec);
    if (videoType === 'youtube' && ytPlayerRef.current) {
      ytPlayerRef.current.seekTo(nextSec, true);
    } else if (videoType === 'upload' && videoRef.current) {
      videoRef.current.currentTime = nextSec;
    }
  };

  const handleVolumeChange = (nextVol: number) => {
    setVolume(nextVol);
    const muted = nextVol === 0;
    setIsMuted(muted);
    if (videoType === 'youtube' && ytPlayerRef.current) {
      if (muted) ytPlayerRef.current.mute();
      else {
        ytPlayerRef.current.unMute();
        ytPlayerRef.current.setVolume(nextVol);
      }
    } else if (videoType === 'upload' && videoRef.current) {
      videoRef.current.muted = muted;
      videoRef.current.volume = nextVol / 100;
    }
  };

  const toggleMute = () => {
    if (isMuted) {
      handleVolumeChange(volume > 0 ? volume : 80);
    } else {
      setIsMuted(true);
      if (videoType === 'youtube' && ytPlayerRef.current) ytPlayerRef.current.mute();
      if (videoType === 'upload' && videoRef.current) videoRef.current.muted = true;
    }
  };

  const cycleSpeed = () => {
    const speeds = [1, 1.25, 1.5, 2, 0.75];
    const next = speeds[(speeds.indexOf(playbackRate) + 1) % speeds.length];
    setPlaybackRate(next);
    if (videoType === 'youtube' && ytPlayerRef.current) {
      ytPlayerRef.current.setPlaybackRate(next);
    } else if (videoType === 'upload' && videoRef.current) {
      videoRef.current.playbackRate = next;
    }
  };

  const toggleFullscreen = () => {
    if (!containerRef.current) return;
    if (!document.fullscreenElement) {
      containerRef.current.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  };

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <div
      ref={containerRef}
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.target instanceof HTMLInputElement) return;
        if (e.code === 'Space') {
          e.preventDefault();
          togglePlay();
        } else if (e.code === 'ArrowRight') {
          e.preventDefault();
          handleSeek(Math.min(duration, currentTime + 5));
        } else if (e.code === 'ArrowLeft') {
          e.preventDefault();
          handleSeek(Math.max(0, currentTime - 5));
        } else if (e.key === 'm' || e.key === 'M') {
          toggleMute();
        } else if (e.key === 'f' || e.key === 'F') {
          toggleFullscreen();
        }
      }}
      className="bg-slate-950 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col focus:outline-none"
    >
      {/* Clean Learning Header */}
      <div className="px-4 py-2.5 bg-slate-900 border-b border-slate-800 flex items-center justify-between gap-4">
        <span className="text-xs font-medium text-slate-100 truncate">{title}</span>
        <span className="text-xs text-slate-400 whitespace-nowrap shrink-0">
          {videoType === 'upload' ? 'Direct HD Player' : 'Embedded Video'}
        </span>
      </div>

      {/* Video Stage */}
      <div className="relative aspect-video bg-black w-full overflow-hidden group">
        {videoType === 'youtube' && youtubeVideoId ? (
          <div className="w-full h-full relative">
            <div
              ref={ytHostRef}
              className="w-full h-full [&>iframe]:w-full [&>iframe]:h-full [&>div]:w-full [&>div]:h-full"
            />
            {!ytReady && (
              <iframe
                src={`https://www.youtube-nocookie.com/embed/${youtubeVideoId}?rel=0&modestbranding=1&iv_load_policy=3&cc_load_policy=0&controls=0&fs=0&playsinline=1`}
                title={title}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                className="absolute inset-0 w-full h-full border-0"
              />
            )}
          </div>
        ) : (
          <>
            <video
              ref={videoRef}
              src={uploadedVideoUrl}
              poster={posterUrl || undefined}
              playsInline
              preload="metadata"
              controlsList="nodownload"
              onClick={togglePlay}
              onLoadedMetadata={(e) => {
                const vid = e.currentTarget;
                setDuration(vid.duration || 0);
                if (initialPositionSec > 2 && initialPositionSec < (vid.duration || 0)) {
                  vid.currentTime = initialPositionSec;
                  setCurrentTime(initialPositionSec);
                }
              }}
              onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
              onPlay={() => setIsPlaying(true)}
              onPause={(e) => {
                setIsPlaying(false);
                if (onProgressSave) {
                  const ct = e.currentTarget.currentTime;
                  lastSavedSecRef.current = ct;
                  onProgressSave(Math.floor(ct));
                }
              }}
              onEnded={() => {
                setIsPlaying(false);
                if (onVideoEnded) onVideoEnded();
              }}
              className="w-full h-full object-contain cursor-pointer"
            />
            {!isPlaying && (
              <button
                type="button"
                onClick={togglePlay}
                aria-label="Play video"
                className="absolute inset-0 flex items-center justify-center bg-black/25 transition-opacity hover:bg-black/35"
              >
                <span className="w-14 h-14 rounded-full bg-sky-600/95 hover:bg-sky-500 text-white flex items-center justify-center shadow-lg transition-transform hover:scale-105">
                  <Play className="w-6 h-6 ms-0.5" />
                </span>
              </button>
            )}
          </>
        )}
      </div>

      {/* Simple, Professional Custom SOM LANGUAGE Controls */}
      <div className="bg-slate-900 px-3.5 sm:px-4 py-3 space-y-2.5 border-t border-slate-800">
        <div className="flex items-center gap-3">
          <span className="text-xs font-mono tabular-nums text-slate-300 w-12 text-right">
            {formatDuration(currentTime)}
          </span>
          <input
            type="range"
            min={0}
            max={Math.max(1, duration)}
            step={0.5}
            value={Math.min(currentTime, Math.max(1, duration))}
            onChange={(e) => handleSeek(Number(e.target.value))}
            aria-label="Video progress"
            style={{
              background: `linear-gradient(to right, var(--brand-accent, #0284c7) ${progressPct}%, #334155 ${progressPct}%)`,
            }}
            className="flex-1 h-1.5 rounded-lg appearance-none cursor-pointer accent-sky-500"
          />
          <span className="text-xs font-mono tabular-nums text-slate-400 w-12">
            {formatDuration(duration)}
          </span>
        </div>

        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={togglePlay}
              className="p-2.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white transition-colors min-w-[40px] min-h-[40px] flex items-center justify-center"
              aria-label={isPlaying ? 'Pause video' : 'Play video'}
            >
              {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={toggleMute}
              className="p-2.5 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition-colors min-w-[40px] min-h-[40px] flex items-center justify-center"
              aria-label={isMuted ? 'Unmute' : 'Mute'}
            >
              {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>

            <input
              type="range"
              min={0}
              max={100}
              value={isMuted ? 0 : volume}
              onChange={(e) => handleVolumeChange(Number(e.target.value))}
              aria-label="Volume"
              className="w-20 h-1 rounded-lg accent-sky-500 cursor-pointer hidden sm:block"
            />
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={cycleSpeed}
              className="px-3 py-1.5 rounded-lg text-xs font-mono tabular-nums font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 transition-colors min-h-[36px]"
            >
              {playbackRate}x
            </button>
            <button
              type="button"
              onClick={toggleFullscreen}
              className="p-2.5 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition-colors min-w-[40px] min-h-[40px] flex items-center justify-center"
              aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
            >
              {isFullscreen ? <Minimize className="w-4 h-4" /> : <Maximize className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
