"""
Shared Data Models, Schemas, and Validation Contracts for AI Clipper.
Canonical timestamps are stored in integer milliseconds (ms).
"""

from typing import List, Optional, Dict, Any, Union, Literal
from pydantic import BaseModel, Field, field_validator
import time

CanvasMode = Literal["crop", "fit", "fit_blur", "fit_solid"]


def _validate_canvas_color(value: Optional[str]) -> Optional[str]:
    if value is None:
        return value
    if len(value) != 7 or value[0] != "#":
        raise ValueError("Canvas color must use #RRGGBB format")
    try:
        int(value[1:], 16)
    except ValueError as exc:
        raise ValueError("Canvas color must use #RRGGBB format") from exc
    return value.upper()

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
    version: str = "2.0.0"
    language: str = "en"
    duration_ms: int = Field(ge=0)
    model_used: str = "faster-whisper-base.en"
    created_at: str = Field(default_factory=lambda: time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()))
    segments: List[TranscriptSegment] = Field(default_factory=list)

class HookSuggestion(BaseModel):
    enabled: bool = True
    start_sec: float = Field(ge=0.0)
    end_sec: float = Field(ge=0.0)
    reason: Optional[str] = None

class EditPlanSuggestion(BaseModel):
    hook: Optional[HookSuggestion] = None
    segments: Optional[List[Dict[str, Any]]] = None

class RawClipSuggestion(BaseModel):
    id: Union[int, str]
    start_sec: Optional[float] = Field(default=None, ge=0.0)
    end_sec: Optional[float] = Field(default=None, ge=0.0)
    segments: Optional[List[Dict[str, Any]]] = None
    title: str = Field(min_length=1, max_length=150)
    rationale: str = Field(min_length=1)
    tags: List[str] = Field(default_factory=list)
    score: Optional[float] = Field(default=0.85, ge=0.0, le=1.0)
    edit_plan: Optional[EditPlanSuggestion] = None

class AIClipResponse(BaseModel):
    schema_version: Optional[str] = "1.0"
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
    crop_mode: Optional[CanvasMode] = None # None inherits ProjectSettings
    canvas_bg_color: Optional[str] = None # None inherits ProjectSettings
    blur_strength: Optional[int] = Field(default=None, ge=0, le=50)
    custom_subtitle_text: Optional[str] = None
    subtitle_pos_x_percent: Optional[float] = None # 0.0 to 1.0 (horizontal center)
    subtitle_pos_y_percent: Optional[float] = None # 0.0 to 1.0 (vertical center)
    subtitle_font_size: Optional[int] = None # Font size in preview px
    subtitle_font_family: Optional[str] = None # e.g. "Montserrat", "Arial", "Poppins"
    subtitle_bold: Optional[bool] = True
    subtitle_italic: Optional[bool] = False
    subtitle_text_case: Optional[str] = None # "uppercase", "bold" (title case), "normal"
    subtitle_primary_color: Optional[str] = None # Primary text color hex
    subtitle_highlight_color: Optional[str] = None # Active karaoke highlight color hex
    subtitle_stroke_color: Optional[str] = None # Outline stroke color hex
    subtitle_stroke_width: Optional[int] = None # Outline stroke width in px
    subtitle_width_percent: Optional[float] = None # Subtitle box width as fraction of canvas width (0.30 to 0.98)
    subtitle_background_box: Optional[Union[str, bool]] = None # "none", "boxed", "highlight"
    subtitle_shadow: Optional[bool] = None # Whether drop shadow is rendered
    subtitle_burn_in: Optional[bool] = None # Whether subtitles are burned into exported video
    subtitle_preset: Optional[str] = None # Preset key (e.g. "tiktok_pop")
    on_screen_text: Optional[str] = None # User editable on-screen text (defaults to clip.title if None/empty)
    on_screen_text_wrapped: Optional[str] = None # Exact visual line-wrapped string matching preview
    on_screen_text_enabled: Optional[bool] = True # Whether to display and burn in on-screen text
    on_screen_text_pos_x_percent: Optional[float] = 0.5 # 0.0 to 1.0 (horizontal center)
    on_screen_text_pos_y_percent: Optional[float] = 0.18 # 0.0 to 1.0 (vertical center, top of frame)
    on_screen_text_font_size: Optional[int] = 24 # Font size in preview px
    on_screen_text_font_family: Optional[str] = None
    on_screen_text_bold: Optional[bool] = True
    on_screen_text_italic: Optional[bool] = False
    on_screen_text_color: Optional[str] = None
    on_screen_text_background_box: Optional[str] = None
    on_screen_text_shadow: Optional[bool] = None
    on_screen_text_case: Optional[str] = None
    on_screen_text_stroke_color: Optional[str] = '#000000'
    on_screen_text_stroke_width: Optional[int] = 2
    on_screen_text_width_percent: Optional[float] = 0.82 # Box width as percentage of canvas width (0.2 to 0.94)
    logo_path: Optional[str] = None # Absolute path to logo / watermark image
    logo_enabled: Optional[bool] = False # Whether logo is displayed and burned in
    logo_pos_x_percent: Optional[float] = 0.85 # Horizontal position (0.0 to 1.0)
    logo_pos_y_percent: Optional[float] = 0.12 # Vertical position (0.0 to 1.0)
    logo_width_percent: Optional[float] = 0.18 # Width as fraction of video width (0.05 to 0.60)
    logo_opacity: Optional[float] = 1.0 # 0.1 to 1.0

    # Clipxton V2 Editing Engine Attributes
    hook_start_ms: Optional[int] = None
    hook_end_ms: Optional[int] = None
    hook_reason: Optional[str] = None
    replay_hook_in_context: Optional[bool] = None
    segments: Optional[List[Dict[str, Any]]] = None
    detected_silences: Optional[List[Dict[str, int]]] = None
    censored_intervals: Optional[List[Dict[str, Any]]] = None
    preview_video_path: Optional[str] = None
    edit_plan: Optional[Dict[str, Any]] = None

    @field_validator("canvas_bg_color")
    @classmethod
    def validate_canvas_bg_color(cls, value):
        return _validate_canvas_color(value)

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
    text_case: Optional[str] = None
    background_box: Optional[Union[str, bool]] = None
    shadow: Optional[bool] = True
    width_percent: Optional[float] = 0.90
    pos_x_percent: Optional[float] = None # 0.0 to 1.0 (horizontal center)
    pos_y_percent: Optional[float] = None # 0.0 to 1.0 (vertical center)
    title_font_family: Optional[str] = "Arial"
    title_font_size: Optional[int] = 24
    title_color: Optional[str] = "#FFFFFF"
    title_stroke_color: Optional[str] = "#000000"
    title_stroke_width: Optional[int] = 2
    title_case: Optional[str] = "uppercase"
    title_width_percent: Optional[float] = 0.82
    title_background_box: Optional[str] = "none"
    title_shadow: Optional[bool] = True
    title_pos_x_percent: Optional[float] = 0.5
    title_pos_y_percent: Optional[float] = 0.18

    @field_validator("stroke_width", mode="before")
    @classmethod
    def default_stroke_width(cls, v):
        if v is None:
            return 4
        return v

class ProjectSettings(BaseModel):
    aspect_ratio: str = "9:16"  # "9:16", "16:9", "1:1"
    resolution: str = "1080p"   # "1080p", "720p", "source"
    crop_x_percent: float = 0.5 # center crop by default
    crop_mode: CanvasMode = "crop" # "fit" remains supported for older project manifests
    canvas_bg_color: str = "#000000"
    blur_strength: int = Field(default=20, ge=0, le=50)
    genre: str = "general"
    content_type: str = "podcast"
    clip_count: int = 10
    min_duration_sec: int = 15
    max_duration_sec: int = 60
    subtitle_style: SubtitleConfig = Field(default_factory=SubtitleConfig)
    # Transient CSS-pixel reference from the live preview, supplied only while exporting.
    # It keeps ASS typography proportional when the preview canvas is resized.
    preview_canvas_height: Optional[float] = Field(default=None, gt=1.0, le=20000.0)
    burn_in_title: Optional[bool] = True # Global toggle for burning in on-screen title text
    gpu_acceleration: str = "auto" # "auto", "nvenc", "qsv", "amf", "cpu"
    output_directory: Optional[str] = None
    apply_to_all_clips: Optional[bool] = False
    logo_path: Optional[str] = None
    logo_enabled: Optional[bool] = False
    logo_pos_x_percent: Optional[float] = 0.85
    logo_pos_y_percent: Optional[float] = 0.12
    logo_width_percent: Optional[float] = 0.18
    logo_opacity: Optional[float] = 1.0

    # Clipxton V2 Editing Options
    remove_silences_enabled: bool = False
    silence_sensitivity: str = "balanced" # "light", "balanced", "aggressive", "custom"
    silence_min_pause_ms: int = 500
    silence_retained_pause_ms: int = 250
    silence_padding_ms: int = 150
    silence_protect_non_speech: bool = True

    hook_to_context_enabled: bool = False
    hook_duration_sec: float = 3.0
    replay_hook_in_context: bool = True
    auto_hook_selection: bool = True

    auto_censor_enabled: bool = False
    censor_words: List[str] = Field(default_factory=lambda: ["fuck", "shit", "bitch", "asshole", "damn", "crap"])
    censor_caption_style: str = "f_star_k" # "f_star_k", "f_stars", "bleep", "stars", "original"
    censor_sound_effect: str = "beep" # "beep", "mute"
    censor_beep_frequency: int = 1000
    censor_boundary_pad_ms: int = 40
    loudness_normalization_enabled: bool = False

    @field_validator("canvas_bg_color")
    @classmethod
    def validate_canvas_bg_color(cls, value):
        return _validate_canvas_color(value)

class ProjectManifest(BaseModel):
    version: str = "2.4.0"
    project_id: str
    name: str
    created_at: str = Field(default_factory=lambda: time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()))
    last_modified: str = Field(default_factory=lambda: time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()))
    source_media: MediaMetadata
    settings: ProjectSettings = Field(default_factory=ProjectSettings)
    clips: List[NormalizedClip] = Field(default_factory=list)
