"""
Shared Data Models, Schemas, and Validation Contracts for AI Clipper.
Canonical timestamps are stored in integer milliseconds (ms).
"""

from typing import List, Optional, Dict, Any, Union
from pydantic import BaseModel, Field, field_validator
import time

class WordItem(BaseModel):
    word: str
    start_ms: int = Field(ge=0, description="Start time in milliseconds")
    end_ms: int = Field(ge=0, description="End time in milliseconds")
    probability: Optional[float] = Field(default=None, ge=0.0, le=1.0)

    @field_validator("end_ms")
    @classmethod
    def end_must_be_gte_start(cls, v, info):
        if "start_ms" in info.data and v < info.data["start_ms"]:
            return info.data["start_ms"]
        return v

class TranscriptSegment(BaseModel):
    id: int
    start_ms: int = Field(ge=0)
    end_ms: int = Field(ge=0)
    speaker: str = "speaker_0"
    text: str
    words: List[WordItem] = Field(default_factory=list)

class TranscriptData(BaseModel):
    version: str = "1.3.0"
    language: str = "en"
    duration_ms: int = Field(ge=0)
    model_used: str = "faster-whisper-base.en"
    created_at: str = Field(default_factory=lambda: time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()))
    segments: List[TranscriptSegment] = Field(default_factory=list)

class RawClipSuggestion(BaseModel):
    id: Union[int, str]
    start_sec: float = Field(ge=0.0)
    end_sec: float = Field(ge=0.0)
    title: str = Field(min_length=1, max_length=150)
    rationale: str = Field(min_length=1)
    tags: List[str] = Field(default_factory=list)
    score: Optional[float] = Field(default=0.85, ge=0.0, le=1.0)

class AIClipResponse(BaseModel):
    clips: List[RawClipSuggestion]

class NormalizedClip(BaseModel):
    id: str
    original_start_ms: int
    original_end_ms: int
    start_ms: int
    end_ms: int
    title: str
    rationale: str
    tags: List[str] = Field(default_factory=list)
    score: float = 0.85
    status: str = "suggested"  # "suggested", "accepted", "rejected", "edited"
    export_status: str = "idle" # "idle", "queued", "exporting", "completed", "failed"
    exported_file_path: Optional[str] = None
    crop_x_percent: Optional[float] = 0.5 # 0.0=left, 0.5=center, 1.0=right
    crop_mode: Optional[str] = None # "crop" (fill/pan) or "fit" (letterbox). None inherits ProjectSettings
    custom_subtitle_text: Optional[str] = None
    subtitle_pos_x_percent: Optional[float] = None # 0.0 to 1.0 (horizontal center)
    subtitle_pos_y_percent: Optional[float] = None # 0.0 to 1.0 (vertical center)
    on_screen_text: Optional[str] = None # User editable on-screen text (defaults to clip.title if None/empty)
    on_screen_text_enabled: Optional[bool] = True # Whether to display and burn in on-screen text
    on_screen_text_pos_x_percent: Optional[float] = 0.5 # 0.0 to 1.0 (horizontal center)
    on_screen_text_pos_y_percent: Optional[float] = 0.18 # 0.0 to 1.0 (vertical center, top of frame)
    on_screen_text_font_size: Optional[int] = 24 # Font size in preview px
    on_screen_text_font_family: Optional[str] = None
    on_screen_text_color: Optional[str] = None
    on_screen_text_width_percent: Optional[float] = 0.82 # Box width as percentage of canvas width (0.2 to 0.94)

class MediaMetadata(BaseModel):
    file_path: str
    file_name: str
    file_size_bytes: int
    duration_ms: int
    width: int
    height: int
    fps: float
    video_codec: str
    audio_codec: str
    audio_channels: int
    has_audio: bool = True
    has_video: bool = True

class SubtitleConfig(BaseModel):
    preset: str = "tiktok_pop"
    burn_in: bool = True
    export_srt: bool = True
    font_family: str = "Arial"
    font_size: int = 28
    primary_color: str = "#FFFFFF"
    highlight_color: str = "#FFE600"
    stroke_color: str = "#000000"
    stroke_width: int = 4
    position: str = "bottom"
    margin_bottom: int = 80
    karaoke_effect: bool = True
    pos_x_percent: Optional[float] = None # 0.0 to 1.0 (horizontal center)
    pos_y_percent: Optional[float] = None # 0.0 to 1.0 (vertical center)
    title_font_family: Optional[str] = "Arial"
    title_font_size: Optional[int] = 24
    title_color: Optional[str] = "#FFFFFF"
    title_pos_x_percent: Optional[float] = 0.5
    title_pos_y_percent: Optional[float] = 0.18

class ProjectSettings(BaseModel):
    aspect_ratio: str = "9:16"  # "9:16", "16:9", "1:1"
    resolution: str = "1080p"   # "1080p", "720p", "source"
    crop_x_percent: float = 0.5 # center crop by default
    crop_mode: str = "crop"     # "crop" (fill/pan) or "fit" (letterbox fit to screen)
    genre: str = "general"
    clip_count: int = 10
    min_duration_sec: int = 15
    max_duration_sec: int = 60
    subtitle_style: SubtitleConfig = Field(default_factory=SubtitleConfig)
    burn_in_title: Optional[bool] = True # Global toggle for burning in on-screen title text
    gpu_acceleration: str = "auto" # "auto", "nvenc", "qsv", "amf", "cpu"
    output_directory: Optional[str] = None

class ProjectManifest(BaseModel):
    version: str = "1.3.0"
    project_id: str
    name: str
    created_at: str = Field(default_factory=lambda: time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()))
    last_modified: str = Field(default_factory=lambda: time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()))
    source_media: MediaMetadata
    settings: ProjectSettings = Field(default_factory=ProjectSettings)
    clips: List[NormalizedClip] = Field(default_factory=list)
