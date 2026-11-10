"""
Clipxton V2 Shared Edit Decision and Timeline Engine.
Provides deterministic bidirectional source-to-output timestamp mapping,
segment composition (Silence Removal + Hook to Context),
audio effects mapping (Auto-Censor), and subtitle/caption remapping.
All calculations use integer milliseconds (ms).
"""

from typing import List, Dict, Any, Optional, Tuple, Union
from pydantic import BaseModel, Field, ConfigDict
from pydantic.alias_generators import to_camel
import re

class OutputSegment(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)
    segment_index: int
    role: str  # "hook", "context"
    source_start_ms: int
    source_end_ms: int
    output_start_ms: int
    output_end_ms: int

    @property
    def duration_ms(self) -> int:
        return self.output_end_ms - self.output_start_ms

class AudioEffect(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)
    type: str  # "beep", "mute"
    output_start_ms: int
    output_end_ms: int
    source_start_ms: int = 0
    source_end_ms: int = 0
    word: str = ""

    @property
    def duration_ms(self) -> int:
        return self.output_end_ms - self.output_start_ms

class EditPlan(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)
    schema_version: str = "2.0"
    clip_id: str = ""
    source_start_ms: int
    source_end_ms: int
    output_duration_ms: int
    segments: List[OutputSegment] = Field(default_factory=list)
    audio_effects: List[AudioEffect] = Field(default_factory=list)
    hook_enabled: bool = False
    silence_removal_enabled: bool = False
    censor_enabled: bool = False

    def map_source_time(self, source_ms: int) -> List[int]:
        """
        Maps a source-media timestamp in milliseconds to all corresponding
        output timeline timestamps.
        Returns a list of integer milliseconds:
        - 0 items if the moment was trimmed out by silence removal.
        - 1 item in standard linear playback.
        - 2 items if the moment is part of a repeated hook.
        """
        results: List[int] = []
        for seg in self.segments:
            if seg.source_start_ms <= source_ms < seg.source_end_ms:
                offset = source_ms - seg.source_start_ms
                results.append(seg.output_start_ms + offset)
        return results

    def map_output_time(self, output_ms: int) -> Optional[Tuple[int, OutputSegment]]:
        """
        Maps an output timeline position back to its original source timestamp
        and corresponding segment.
        Returns (source_ms, segment) or None if out of bounds.
        """
        for index, seg in enumerate(self.segments):
            in_segment = seg.output_start_ms <= output_ms < seg.output_end_ms
            is_final_endpoint = index == len(self.segments) - 1 and output_ms == seg.output_end_ms
            if in_segment or is_final_endpoint:
                offset = output_ms - seg.output_start_ms
                return (seg.source_start_ms + offset, seg)
        if self.segments and output_ms > self.segments[-1].output_end_ms:
            last = self.segments[-1]
            return (last.source_end_ms, last)
        return None

def style_censored_word(word: str, style: str = "f_star_k") -> str:
    """
    Applies the chosen visual redaction style to a profane word.
    Styles:
    - 'f_star_k': Keep first and last letter, replace inner letters with '*' (e.g. F**k, S**t)
    - 'f_stars': Keep first letter, replace remaining with '*' (e.g. F***)
    - 'bleep': Literal '[BLEEP]'
    - 'stars': Full asterisk mask '****'
    - 'original': Retain raw word
    """
    if not word:
        return word
    clean = word.strip()
    if not clean or style == "original":
        return word

    # Extract leading/trailing punctuation
    prefix = ""
    suffix = ""
    m = re.match(r"^([^\w]*)([\w\'-]+)([^\w]*)$", clean)
    if m:
        prefix, core, suffix = m.groups()
    else:
        core = clean

    n = len(core)
    if style == "bleep":
        redacted = "[BLEEP]"
    elif style == "stars":
        redacted = "*" * max(3, n)
    elif style == "f_stars":
        if n <= 1:
            redacted = "*"
        else:
            redacted = core[0] + ("*" * (n - 1))
    elif style == "f_star_k":
        if n <= 2:
            redacted = core[0] + "*"
        else:
            redacted = core[0] + ("*" * (n - 2)) + core[-1]
    else:
        redacted = core

    return f"{prefix}{redacted}{suffix}"

def is_word_censored(word: str, censor_list: List[str]) -> bool:
    """
    Case-insensitive, punctuation-stripped whole-word check against censor dictionary.
    Avoids accidental substring matching (e.g., 'assessment' won't match 'ass').
    """
    if not word or not censor_list:
        return False
    # Strip non-alphanumeric except hyphen/apostrophe
    normalized = re.sub(r"[^\w\'-]", "", word.lower())
    if not normalized:
        return False

    for target in censor_list:
        t_clean = target.strip().lower()
        if not t_clean:
            continue
        if " " in t_clean:
            # Multi-word phrase check
            if t_clean in word.lower():
                return True
        else:
            if normalized == t_clean:
                return True
    return False

def slice_intervals_excluding_silences(
    start_ms: int,
    end_ms: int,
    silences: List[Dict[str, int]],
    min_pause_ms: int = 500,
    retained_pause_ms: int = 250
) -> List[Tuple[int, int]]:
    """
    Takes an interval [start_ms, end_ms] and detected silence gaps,
    shortening pauses greater than min_pause_ms by retaining only retained_pause_ms.
    Returns surviving non-silent source intervals [(s0, e0), (s1, e1), ...].
    """
    if not silences or end_ms <= start_ms:
        return [(start_ms, end_ms)]

    # Filter and clamp silences inside [start_ms, end_ms]
    valid_silences: List[Tuple[int, int]] = []
    for sil in silences:
        s_s = max(start_ms, sil.get("start_ms", 0))
        s_e = min(end_ms, sil.get("end_ms", 0))
        if s_e - s_s >= min_pause_ms:
            valid_silences.append((s_s, s_e))

    valid_silences.sort(key=lambda x: x[0])
    if not valid_silences:
        return [(start_ms, end_ms)]

    # Compute cut intervals: for each silence, cut the middle portion, leaving retained_pause_ms / 2 on both sides
    retained_half = retained_pause_ms // 2
    cuts: List[Tuple[int, int]] = []
    for s_s, s_e in valid_silences:
        cut_start = s_s + retained_half
        cut_end = s_e - retained_half
        if cut_end > cut_start:
            cuts.append((cut_start, cut_end))

    if not cuts:
        return [(start_ms, end_ms)]

    # Subtract cuts from [start_ms, end_ms]
    retained: List[Tuple[int, int]] = []
    curr = start_ms
    for c_s, c_e in cuts:
        if c_s > curr:
            retained.append((curr, c_s))
        curr = max(curr, c_e)
    if curr < end_ms:
        retained.append((curr, end_ms))

    return [(s, e) for s, e in retained if e > s]

def build_edit_plan(
    clip_id: str,
    start_ms: int,
    end_ms: int,
    settings: Any,
    hook_start_ms: Optional[int] = None,
    hook_end_ms: Optional[int] = None,
    detected_silences: Optional[List[Dict[str, int]]] = None,
    censored_words_matches: Optional[List[Tuple[int, int, str]]] = None,
    custom_replay_hook: Optional[bool] = None,
    segments: Optional[List[Dict[str, Any]]] = None
) -> EditPlan:
    """
    Constructs a unified, deterministic EditPlan for a clip incorporating
    Silence Removal, Hook to Context, and Auto-Censor settings.
    """
    remove_silences = getattr(settings, "remove_silences_enabled", False)
    min_pause = getattr(settings, "silence_min_pause_ms", 500)
    retained_pause = getattr(settings, "silence_retained_pause_ms", 250)

    hook_enabled = getattr(settings, "hook_to_context_enabled", False)
    auto_censor = getattr(settings, "auto_censor_enabled", False)
    sound_effect = getattr(settings, "censor_sound_effect", "beep")
    pad_ms = getattr(settings, "censor_boundary_pad_ms", 40)

    replay_hook = custom_replay_hook if custom_replay_hook is not None else getattr(settings, "replay_hook_in_context", True)

    valid_hook = False
    raw_segments: List[Tuple[str, int, int]] = []  # (role, source_start_ms, source_end_ms)

    if segments and len(segments) > 0:
        # MULTI-SEGMENT / MOMENT MIX-UP: Build cuts directly from custom segments
        for seg_item in segments:
            s_role = str(seg_item.get("role", "context")).strip() or "context"
            if s_role == "hook":
                valid_hook = True
            s_s = seg_item.get("start_ms")
            if s_s is None and "start_sec" in seg_item:
                s_s = int(float(seg_item["start_sec"]) * 1000)
            elif s_s is None and "start" in seg_item:
                s_s = int(float(seg_item["start"]) * 1000)

            s_e = seg_item.get("end_ms")
            if s_e is None and "end_sec" in seg_item:
                s_e = int(float(seg_item["end_sec"]) * 1000)
            elif s_e is None and "end" in seg_item:
                s_e = int(float(seg_item["end"]) * 1000)

            if s_s is not None and s_e is not None and s_e > s_s:
                if remove_silences and detected_silences:
                    sub_slices = slice_intervals_excluding_silences(
                        start_ms=s_s,
                        end_ms=s_e,
                        silences=detected_silences,
                        min_pause_ms=min_pause,
                        retained_pause_ms=retained_pause
                    )
                    for ss, se in sub_slices:
                        if se > ss:
                            raw_segments.append((s_role, ss, se))
                else:
                    raw_segments.append((s_role, s_s, s_e))
    else:
        # 1. Base retained intervals after silence removal
        if remove_silences and detected_silences:
            retained_slices = slice_intervals_excluding_silences(
                start_ms=start_ms,
                end_ms=end_ms,
                silences=detected_silences,
                min_pause_ms=min_pause,
                retained_pause_ms=retained_pause
            )
        else:
            retained_slices = [(start_ms, end_ms)]

        # Validate hook timestamps
        h_s, h_e = 0, 0
        if hook_enabled and hook_start_ms is not None and hook_end_ms is not None:
            h_s = max(start_ms, hook_start_ms)
            h_e = min(end_ms, hook_end_ms)
            if h_e - h_s >= 1000:  # At least 1.0 second hook
                valid_hook = True

        if valid_hook:
            # Hook slice(s)
            if remove_silences and detected_silences:
                hook_slices = slice_intervals_excluding_silences(
                    start_ms=h_s,
                    end_ms=h_e,
                    silences=detected_silences,
                    min_pause_ms=min_pause,
                    retained_pause_ms=retained_pause
                )
            else:
                hook_slices = [(h_s, h_e)]

            for hs, he in hook_slices:
                if he > hs:
                    raw_segments.append(("hook", hs, he))

            # Context slice(s)
            if replay_hook:
                for cs, ce in retained_slices:
                    if ce > cs:
                        raw_segments.append(("context", cs, ce))
            else:
                for cs, ce in retained_slices:
                    if cs < h_s:
                        seg_end = min(ce, h_s)
                        if seg_end > cs:
                            raw_segments.append(("context", cs, seg_end))
                    if ce > h_e:
                        seg_start = max(cs, h_e)
                        if ce > seg_start:
                            raw_segments.append(("context", seg_start, ce))
        else:
            for cs, ce in retained_slices:
                if ce > cs:
                    raw_segments.append(("context", cs, ce))

    # 3. Assemble OutputSegments with strict millisecond timeline
    segments: List[OutputSegment] = []
    current_out = 0
    for idx, (role, ss, se) in enumerate(raw_segments):
        dur = se - ss
        seg = OutputSegment(
            segment_index=idx + 1,
            role=role,
            source_start_ms=ss,
            source_end_ms=se,
            output_start_ms=current_out,
            output_end_ms=current_out + dur
        )
        segments.append(seg)
        current_out += dur

    eff_start_ms = min(s.source_start_ms for s in segments) if segments else start_ms
    eff_end_ms = max(s.source_end_ms for s in segments) if segments else end_ms

    plan = EditPlan(
        schema_version="2.0",
        clip_id=clip_id,
        source_start_ms=eff_start_ms,
        source_end_ms=eff_end_ms,
        output_duration_ms=current_out,
        segments=segments,
        audio_effects=[],
        hook_enabled=valid_hook,
        silence_removal_enabled=bool(remove_silences and detected_silences),
        censor_enabled=auto_censor
    )

    # 4. Map Audio Effects (Auto-Censor)
    if auto_censor and censored_words_matches:
        audio_effects: List[AudioEffect] = []
        for w_s, w_e, word_text in censored_words_matches:
            # Add padding
            eff_s = max(0, w_s - pad_ms)
            eff_e = w_e + pad_ms

            # Map through each output segment
            for seg in plan.segments:
                inter_s = max(eff_s, seg.source_start_ms)
                inter_e = min(eff_e, seg.source_end_ms)
                if inter_e > inter_s:
                    out_s = seg.output_start_ms + (inter_s - seg.source_start_ms)
                    out_e = seg.output_start_ms + (inter_e - seg.source_start_ms)
                    audio_effects.append(AudioEffect(
                        type=sound_effect,
                        output_start_ms=out_s,
                        output_end_ms=out_e,
                        source_start_ms=inter_s,
                        source_end_ms=inter_e,
                        word=word_text
                    ))
        plan.audio_effects = audio_effects

    return plan

def remap_transcript_words(
    plan: EditPlan,
    words: List[Any],
    censor_style: str = "f_star_k",
    censor_words: Optional[List[str]] = None
) -> List[Dict[str, Any]]:
    """
    Remaps source transcript words through the EditPlan segments and applies
    visual text censorship styling if auto-censor is active.
    Returns list of dicts with output timestamps and formatted word strings.
    """
    if not plan or not plan.segments:
        results = []
        for w in words:
            w_text = getattr(w, "word", "") or (w.get("word", "") if isinstance(w, dict) else "")
            w_start = getattr(w, "start_ms", 0) or (w.get("start_ms", 0) if isinstance(w, dict) else 0)
            w_end = getattr(w, "end_ms", 0) or (w.get("end_ms", 0) if isinstance(w, dict) else 0)
            prob = getattr(w, "probability", None) if hasattr(w, "probability") else (w.get("probability") if isinstance(w, dict) else None)
            is_profane = is_word_censored(w_text, censor_words or [])
            display_text = style_censored_word(w_text, censor_style) if is_profane else w_text
            results.append({
                "word": display_text,
                "raw_word": w_text,
                "start_ms": w_start,
                "end_ms": w_end,
                "probability": prob,
                "is_censored": is_profane
            })
        return results

    remapped = []
    for w in words:
        w_text = getattr(w, "word", "") or (w.get("word", "") if isinstance(w, dict) else "")
        w_start = getattr(w, "start_ms", 0) or (w.get("start_ms", 0) if isinstance(w, dict) else 0)
        w_end = getattr(w, "end_ms", 0) or (w.get("end_ms", 0) if isinstance(w, dict) else 0)
        prob = getattr(w, "probability", None) if hasattr(w, "probability") else (w.get("probability") if isinstance(w, dict) else None)

        is_profane = is_word_censored(w_text, censor_words or [])
        display_text = style_censored_word(w_text, censor_style) if is_profane else w_text

        for seg in plan.segments:
            inter_s = max(w_start, seg.source_start_ms)
            inter_e = min(w_end, seg.source_end_ms)
            if inter_e > inter_s:
                out_s = seg.output_start_ms + (inter_s - seg.source_start_ms)
                out_e = seg.output_start_ms + (inter_e - seg.source_start_ms)
                remapped.append({
                    "word": display_text,
                    "raw_word": w_text,
                    "start_ms": out_s,
                    "end_ms": out_e,
                    "source_start_ms": w_start,
                    "source_end_ms": w_end,
                    "probability": prob,
                    "is_censored": is_profane,
                    "role": seg.role,
                    "segment_index": seg.segment_index
                })

    remapped.sort(key=lambda x: x["start_ms"])
    return remapped
