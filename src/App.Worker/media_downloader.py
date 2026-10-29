"""
Media Downloader Module for Clipxton.
Provides high-performance media downloading from links (YouTube, TikTok, Twitter/X,
Instagram, Vimeo, Facebook, direct video URLs, etc.) powered by yt-dlp and bundled FFmpeg.
"""

import os
import sys
import threading
import time
import re
from typing import Dict, Any, Optional, List

worker_dir = os.path.dirname(__file__)
if worker_dir not in sys.path:
    sys.path.insert(0, worker_dir)

try:
    import yt_dlp
    from yt_dlp.utils import DownloadCancelled
except ImportError:
    yt_dlp = None
    DownloadCancelled = Exception

from tool_manager import check_ffmpeg_status


def get_default_downloads_dir() -> str:
    """Returns directory path where downloaded videos will be saved."""
    user_data = os.environ.get("CLIPXTON_USER_DATA")
    if user_data and user_data.strip():
        downloads_dir = os.path.join(os.path.abspath(user_data), "downloads")
    else:
        downloads_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "projects", "downloads"))
    os.makedirs(downloads_dir, exist_ok=True)
    return downloads_dir


def format_bytes(bytes_num: Optional[int or float]) -> str:
    """Format bytes to human readable string (KB, MB, GB)."""
    if not bytes_num or bytes_num <= 0:
        return "0 B"
    for unit in ["B", "KB", "MB", "GB", "TB"]:
        if bytes_num < 1024.0:
            return f"{bytes_num:.1f} {unit}"
        bytes_num /= 1024.0
    return f"{bytes_num:.1f} PB"


def format_duration(seconds: Optional[int or float]) -> str:
    """Format seconds into MM:SS or HH:MM:SS."""
    if not seconds or seconds <= 0:
        return "00:00"
    seconds = int(seconds)
    hours = seconds // 3600
    minutes = (seconds % 3600) // 60
    secs = seconds % 60
    if hours > 0:
        return f"{hours:02d}:{minutes:02d}:{secs:02d}"
    return f"{minutes:02d}:{secs:02d}"


class MediaDownloaderManager:
    """
    Singleton manager for querying metadata and downloading media from links.
    Thread-safe and supports live progress reporting and cancellation.
    """
    _instance = None
    _lock = threading.Lock()

    def __new__(cls):
        with cls._lock:
            if cls._instance is None:
                cls._instance = super(MediaDownloaderManager, cls).__new__(cls)
                cls._instance._init_state()
            return cls._instance

    def _init_state(self):
        self._state_lock = threading.Lock()
        self._active_thread: Optional[threading.Thread] = None
        self._cancel_requested = False
        self._current_job: Dict[str, Any] = {
            "job_id": None,
            "status": "idle",  # idle, fetching_info, downloading, processing, completed, error, cancelled
            "url": "",
            "title": "",
            "thumbnail": "",
            "duration": 0,
            "duration_formatted": "00:00",
            "progress": 0.0,
            "percent_str": "0%",
            "downloaded_bytes": 0,
            "total_bytes": 0,
            "speed": 0,
            "speed_str": "0 MB/s",
            "eta": 0,
            "eta_str": "--:--",
            "downloaded_str": "0 MB",
            "file_path": "",
            "error": "",
            "start_time": 0
        }

    def _get_ffmpeg_options(self) -> Dict[str, Any]:
        """Query tool_manager to locate the bundled or configured FFmpeg."""
        opts = {}
        try:
            status = check_ffmpeg_status()
            if status.get("installed") and status.get("ffmpeg_path"):
                opts["ffmpeg_location"] = os.path.dirname(status["ffmpeg_path"])
        except Exception as e:
            print(f"[MediaDownloader] Warning determining FFmpeg path: {e}")
        return opts

    def fetch_info(self, url: str) -> Dict[str, Any]:
        """
        Extract video metadata (title, duration, thumbnail, formats) without downloading.
        """
        if not yt_dlp:
            raise RuntimeError("yt-dlp is not installed in the Python environment.")

        url = (url or "").strip()
        if not url:
            raise ValueError("URL cannot be empty.")

        ydl_opts = {
            "quiet": True,
            "no_warnings": True,
            "skip_download": True,
            "extract_flat": False,
            "noplaylist": True,
            **self._get_ffmpeg_options()
        }

        with yt_dlp.YoutubeDL(ydl_opts) as ydl:
            info = ydl.extract_info(url, download=False)
            if not info:
                raise ValueError("Could not retrieve media details from this URL.")

            # If playlist returned, take first entry
            if "entries" in info and info["entries"]:
                info = info["entries"][0]

            duration = info.get("duration") or 0
            title = info.get("title") or "Video Download"
            thumbnail = info.get("thumbnail") or ""
            uploader = info.get("uploader") or info.get("channel") or ""
            extractor = info.get("extractor_key") or info.get("extractor") or "Generic"

            # Parse available video resolutions
            formats = info.get("formats") or []
            available_resolutions = set()
            for f in formats:
                h = f.get("height")
                vcodec = f.get("vcodec")
                if h and vcodec and vcodec != "none":
                    available_resolutions.add(h)

            sorted_res = sorted(list(available_resolutions), reverse=True)
            res_labels = [f"{h}p" for h in sorted_res if h >= 360]
            if not res_labels:
                res_labels = ["1080p", "720p", "480p", "best"]

            return {
                "success": True,
                "url": url,
                "title": title,
                "duration": duration,
                "duration_formatted": format_duration(duration),
                "thumbnail": thumbnail,
                "uploader": uploader,
                "extractor": extractor,
                "resolutions": res_labels,
                "webpage_url": info.get("webpage_url") or url
            }

    def start_download(self, url: str, resolution: str = "best", custom_dir: Optional[str] = None) -> Dict[str, Any]:
        """
        Initiate a media download job in the background.
        """
        if not yt_dlp:
            raise RuntimeError("yt-dlp is not installed in the Python environment.")

        url = (url or "").strip()
        if not url:
            raise ValueError("URL cannot be empty.")

        with self._state_lock:
            if self._current_job["status"] in ("downloading", "fetching_info", "processing"):
                return {
                    "success": False,
                    "error": "A download job is already in progress.",
                    "status": self._current_job["status"]
                }

            job_id = f"dl_{int(time.time() * 1000)}"
            self._cancel_requested = False
            self._current_job = {
                "job_id": job_id,
                "status": "fetching_info",
                "url": url,
                "title": "",
                "thumbnail": "",
                "duration": 0,
                "duration_formatted": "00:00",
                "progress": 0.0,
                "percent_str": "0%",
                "downloaded_bytes": 0,
                "total_bytes": 0,
                "speed": 0,
                "speed_str": "0 MB/s",
                "eta": 0,
                "eta_str": "--:--",
                "downloaded_str": "0 MB",
                "file_path": "",
                "error": "",
                "start_time": time.time()
            }

        out_dir = custom_dir if (custom_dir and os.path.isdir(custom_dir)) else get_default_downloads_dir()

        self._active_thread = threading.Thread(
            target=self._run_download,
            args=(job_id, url, resolution, out_dir),
            daemon=True
        )
        self._active_thread.start()

        return {
            "success": True,
            "job_id": job_id,
            "status": "started",
            "output_dir": out_dir
        }

    def _progress_hook(self, d: Dict[str, Any]):
        """Live progress callback invoked by yt-dlp."""
        if self._cancel_requested:
            raise DownloadCancelled("Download was cancelled by user.")

        status = d.get("status")
        with self._state_lock:
            if status == "downloading":
                self._current_job["status"] = "downloading"
                downloaded = d.get("downloaded_bytes") or 0
                total = d.get("total_bytes") or d.get("total_bytes_estimate") or 0
                speed = d.get("speed") or 0
                eta = d.get("eta") or 0

                pct = 0.0
                if total > 0:
                    pct = round((downloaded / total) * 100.0, 1)
                elif d.get("_percent_str"):
                    try:
                        clean_pct = re.sub(r"[^\d.]", "", d["_percent_str"])
                        pct = float(clean_pct)
                    except Exception:
                        pct = 0.0

                self._current_job["progress"] = min(pct, 99.0)
                self._current_job["percent_str"] = f"{self._current_job['progress']:.1f}%"
                self._current_job["downloaded_bytes"] = downloaded
                self._current_job["total_bytes"] = total
                self._current_job["speed"] = speed
                self._current_job["speed_str"] = f"{format_bytes(speed)}/s" if speed else "0 B/s"
                self._current_job["eta"] = eta
                self._current_job["eta_str"] = format_duration(eta) if eta else "--:--"

                if total > 0:
                    self._current_job["downloaded_str"] = f"{format_bytes(downloaded)} / {format_bytes(total)}"
                else:
                    self._current_job["downloaded_str"] = format_bytes(downloaded)

            elif status == "finished":
                self._current_job["status"] = "processing"
                self._current_job["progress"] = 99.0
                self._current_job["percent_str"] = "99.0%"
                self._current_job["eta_str"] = "Finalizing..."

    def _postprocessor_hook(self, d: Dict[str, Any]):
        """Post-processor hook invoked during remuxing/converting."""
        if self._cancel_requested:
            raise DownloadCancelled("Download was cancelled by user.")
        status = d.get("status")
        with self._state_lock:
            if status in ("started", "processing"):
                self._current_job["status"] = "processing"
                self._current_job["eta_str"] = "Remuxing to MP4..."

    def _run_download(self, job_id: str, url: str, resolution: str, out_dir: str):
        """Worker thread function executing the yt-dlp download pipeline."""
        final_file_path = ""
        try:
            # Format selection string
            # Always ensure merged video+audio or single stream converts into clean MP4
            if resolution and resolution != "best":
                clean_res = re.sub(r"[^\d]", "", str(resolution))
                if clean_res:
                    format_spec = (
                        f"bestvideo[height<={clean_res}][ext=mp4]+bestaudio[ext=m4a]/"
                        f"bestvideo[height<={clean_res}]+bestaudio/"
                        f"best[height<={clean_res}]/best"
                    )
                else:
                    format_spec = "bestvideo[ext=mp4]+bestaudio[ext=m4a]/bestvideo+bestaudio/best"
            else:
                format_spec = "bestvideo[ext=mp4]+bestaudio[ext=m4a]/bestvideo+bestaudio/best"

            # Output filename template: safe filename, mp4 extension
            out_template = os.path.join(out_dir, "%(title).80B [%(id)s].%(ext)s")

            ydl_opts = {
                "format": format_spec,
                "outtmpl": out_template,
                "merge_output_format": "mp4",
                "noplaylist": True,
                "windowsfilenames": True,
                "retries": 5,
                "fragment_retries": 5,
                "progress_hooks": [self._progress_hook],
                "postprocessor_hooks": [self._postprocessor_hook],
                "postprocessors": [{
                    "key": "FFmpegVideoConvertor",
                    "preferedformat": "mp4"
                }],
                **self._get_ffmpeg_options()
            }

            with yt_dlp.YoutubeDL(ydl_opts) as ydl:
                # Extract basic info first
                info = ydl.extract_info(url, download=False)
                if not info:
                    raise ValueError("Failed to retrieve media information from URL.")

                if "entries" in info and info["entries"]:
                    info = info["entries"][0]

                title = info.get("title") or "Video Download"
                thumbnail = info.get("thumbnail") or ""
                duration = info.get("duration") or 0

                with self._state_lock:
                    self._current_job["title"] = title
                    self._current_job["thumbnail"] = thumbnail
                    self._current_job["duration"] = duration
                    self._current_job["duration_formatted"] = format_duration(duration)

                if self._cancel_requested:
                    raise DownloadCancelled("Download was cancelled.")

                # Proceed to download
                download_res = ydl.extract_info(url, download=True)
                if "entries" in download_res and download_res["entries"]:
                    download_res = download_res["entries"][0]

                # Determine the final output path
                # ydl prepares the filename
                filename = ydl.prepare_filename(download_res)
                # If converted to mp4, filename will end with .mp4
                base, _ = os.path.splitext(filename)
                expected_mp4 = base + ".mp4"
                if os.path.exists(expected_mp4):
                    final_file_path = expected_mp4
                elif os.path.exists(filename):
                    final_file_path = filename
                else:
                    # Search out_dir for the newest file matching the video id
                    vid_id = download_res.get("id")
                    if vid_id:
                        for fname in os.listdir(out_dir):
                            if vid_id in fname:
                                candidate = os.path.join(out_dir, fname)
                                if os.path.isfile(candidate):
                                    final_file_path = candidate
                                    break

            if not final_file_path or not os.path.exists(final_file_path):
                raise RuntimeError("Download completed but downloaded media file could not be located on disk.")

            with self._state_lock:
                self._current_job["status"] = "completed"
                self._current_job["progress"] = 100.0
                self._current_job["percent_str"] = "100%"
                self._current_job["file_path"] = final_file_path
                self._current_job["eta_str"] = "Ready"

        except DownloadCancelled:
            with self._state_lock:
                self._current_job["status"] = "cancelled"
                self._current_job["error"] = "Download cancelled by user."
            # Clean up partial files if any
            if final_file_path and os.path.exists(final_file_path):
                try:
                    os.remove(final_file_path)
                except Exception:
                    pass

        except Exception as e:
            with self._state_lock:
                self._current_job["status"] = "error"
                self._current_job["error"] = str(e)
            print(f"[MediaDownloader] Error downloading media: {e}")

    def get_status(self) -> Dict[str, Any]:
        """Returns the current downloader status snapshot."""
        with self._state_lock:
            return dict(self._current_job)

    def cancel_download(self) -> Dict[str, Any]:
        """Requests cancellation of any active download job."""
        with self._state_lock:
            if self._current_job["status"] in ("downloading", "fetching_info", "processing"):
                self._cancel_requested = True
                self._current_job["status"] = "cancelling"
                return {"success": True, "message": "Cancellation requested."}
            return {"success": False, "message": "No active download to cancel."}


# Global downloader singleton instance
downloader_manager = MediaDownloaderManager()
