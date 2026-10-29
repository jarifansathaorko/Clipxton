"""
Unit tests for Media Downloader module and REST endpoints.
"""

import os
import sys
import pytest
from unittest.mock import patch, MagicMock

core_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "src", "App.Core"))
worker_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "src", "App.Worker"))
if core_dir not in sys.path:
    sys.path.insert(0, core_dir)
if worker_dir not in sys.path:
    sys.path.insert(0, worker_dir)

from media_downloader import (
    MediaDownloaderManager,
    downloader_manager,
    format_bytes,
    format_duration,
    get_default_downloads_dir
)


def test_format_helpers():
    assert format_bytes(0) == "0 B"
    assert format_bytes(1024) == "1.0 KB"
    assert format_bytes(1024 * 1024 * 5.5) == "5.5 MB"
    assert format_duration(0) == "00:00"
    assert format_duration(65) == "01:05"
    assert format_duration(3665) == "01:01:05"


def test_default_downloads_dir():
    d = get_default_downloads_dir()
    assert os.path.isabs(d)
    assert os.path.isdir(d)


def test_downloader_initial_status():
    status = downloader_manager.get_status()
    assert isinstance(status, dict)
    assert "status" in status
    assert "progress" in status
    assert "url" in status


def test_downloader_invalid_url():
    with pytest.raises(ValueError, match="URL cannot be empty"):
        downloader_manager.fetch_info("")

    with pytest.raises(ValueError, match="URL cannot be empty"):
        downloader_manager.start_download("")


@patch("media_downloader.yt_dlp.YoutubeDL")
def test_fetch_info_mock(mock_ydl_cls):
    mock_ydl_instance = MagicMock()
    mock_ydl_cls.return_value.__enter__.return_value = mock_ydl_instance

    mock_ydl_instance.extract_info.return_value = {
        "title": "Test Video Title",
        "duration": 125,
        "thumbnail": "https://example.com/thumb.jpg",
        "uploader": "Channel Name",
        "extractor_key": "Youtube",
        "formats": [
            {"height": 1080, "vcodec": "avc1"},
            {"height": 720, "vcodec": "avc1"},
            {"height": 480, "vcodec": "avc1"},
        ]
    }

    info = downloader_manager.fetch_info("https://www.youtube.com/watch?v=dQw4w9WgXcQ")
    assert info["success"] is True
    assert info["title"] == "Test Video Title"
    assert info["duration"] == 125
    assert info["duration_formatted"] == "02:05"
    assert "1080p" in info["resolutions"]
    assert "720p" in info["resolutions"]


def test_downloader_cancel_when_idle():
    res = downloader_manager.cancel_download()
    assert res["success"] is False
