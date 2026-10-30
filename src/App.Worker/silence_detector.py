"""
VAD-Based Silence Analysis and Pause Optimization for Clipxton V2.
Uses Silero VAD (ONNX Runtime) via faster_whisper.vad and secondary
Audio Energy (RMS) analysis to protect meaningful non-speech audio (music, laughter, sound effects).
"""

import os
import sys
import wave
import numpy as np
from typing import List, Dict, Any, Optional, Tuple

worker_dir = os.path.dirname(__file__)
if worker_dir not in sys.path:
    sys.path.insert(0, worker_dir)
from audio_extractor import extract_audio

# Sensitivity Presets
SENSITIVITY_PRESETS = {
    "light": {
        "min_pause_ms": 1000,
        "retained_pause_ms": 350,
        "vad_threshold": 0.55,
        "speech_pad_ms": 150
    },
    "balanced": {
        "min_pause_ms": 500,
        "retained_pause_ms": 250,
        "vad_threshold": 0.50,
        "speech_pad_ms": 120
    },
    "aggressive": {
        "min_pause_ms": 350,
        "retained_pause_ms": 150,
        "vad_threshold": 0.40,
        "speech_pad_ms": 80
    }
}

_VAD_MODEL_INSTANCE = None

def get_shared_vad_model():
    """Lazily loads and caches the Silero VAD ONNX model."""
    global _VAD_MODEL_INSTANCE
    if _VAD_MODEL_INSTANCE is None:
        try:
            from faster_whisper.vad import get_vad_model
            _VAD_MODEL_INSTANCE = get_vad_model()
        except Exception as e:
            raise RuntimeError(f"Failed to load Silero VAD model: {str(e)}")
    return _VAD_MODEL_INSTANCE

def load_audio_segment_16k(wav_path: str, start_ms: int, end_ms: int) -> Tuple[np.ndarray, int]:
    """
    Reads 16kHz mono audio from WAV file between start_ms and end_ms.
    Returns (float32 numpy array normalized to [-1.0, 1.0], sample_rate).
    """
    if not os.path.exists(wav_path):
        raise FileNotFoundError(f"Audio track not found: {wav_path}")

    with wave.open(wav_path, "rb") as wf:
        n_channels = wf.getnchannels()
        sample_width = wf.getsampwidth()
        sample_rate = wf.getframerate()
        total_frames = wf.getnframes()

        start_frame = max(0, int((start_ms / 1000.0) * sample_rate))
        end_frame = min(total_frames, int((end_ms / 1000.0) * sample_rate))
        num_frames = max(0, end_frame - start_frame)

        if num_frames <= 0 or start_frame >= total_frames:
            return np.zeros(0, dtype=np.float32), sample_rate

        wf.setpos(start_frame)
        raw_bytes = wf.readframes(num_frames)

    # Convert to float32
    if sample_width == 2:
        samples = np.frombuffer(raw_bytes, dtype=np.int16).astype(np.float32) / 32768.0
    elif sample_width == 4:
        samples = np.frombuffer(raw_bytes, dtype=np.int32).astype(np.float32) / 2147483648.0
    elif sample_width == 1:
        samples = (np.frombuffer(raw_bytes, dtype=np.uint8).astype(np.float32) - 128.0) / 128.0
    else:
        samples = np.frombuffer(raw_bytes, dtype=np.float32)

    # Downmix if stereo
    if n_channels > 1:
        samples = samples.reshape(-1, n_channels).mean(axis=1)

    return samples, sample_rate

def compute_rms(audio_samples: np.ndarray) -> float:
    """Computes Root Mean Square (RMS) energy."""
    if len(audio_samples) == 0:
        return 0.0
    return float(np.sqrt(np.mean(np.square(audio_samples))))

def detect_silence_regions(
    video_or_wav_path: str,
    clip_start_ms: int,
    clip_end_ms: int,
    sensitivity: str = "balanced",
    min_pause_ms: Optional[int] = None,
    retained_pause_ms: Optional[int] = None,
    protect_non_speech: bool = True,
    transcript_words: Optional[List[Any]] = None
) -> Dict[str, Any]:
    """
    Detects unnecessary pauses in speech for a specific clip interval using Silero VAD
    and audio energy protection.

    Returns:
    {
        "clip_start_ms": int,
        "clip_end_ms": int,
        "original_duration_ms": int,
        "estimated_removed_ms": int,
        "estimated_final_duration_ms": int,
        "detected_silences": [
            {
                "id": str,
                "start_ms": int,
                "end_ms": int,
                "duration_ms": int,
                "removable": bool,
                "has_audio_energy": bool,
                "reason": str
            }
        ]
    }
    """
    # 1. Resolve WAV audio file
    if video_or_wav_path.lower().endswith(".wav"):
        wav_path = video_or_wav_path
    else:
        wav_path = extract_audio(video_or_wav_path)

    # 2. Resolve settings
    preset = SENSITIVITY_PRESETS.get(sensitivity, SENSITIVITY_PRESETS["balanced"])
    eff_min_pause = min_pause_ms if min_pause_ms is not None else preset["min_pause_ms"]
    eff_retained_pause = retained_pause_ms if retained_pause_ms is not None else preset["retained_pause_ms"]
    vad_threshold = preset["vad_threshold"]
    speech_pad_ms = preset["speech_pad_ms"]

    clip_dur_ms = max(0, clip_end_ms - clip_start_ms)
    if clip_dur_ms < 1000:
        return {
            "clip_start_ms": clip_start_ms,
            "clip_end_ms": clip_end_ms,
            "original_duration_ms": clip_dur_ms,
            "estimated_removed_ms": 0,
            "estimated_final_duration_ms": clip_dur_ms,
            "detected_silences": []
        }

    # 3. Read 16kHz audio slice
    samples, sample_rate = load_audio_segment_16k(wav_path, clip_start_ms, clip_end_ms)
    if len(samples) == 0:
        return {
            "clip_start_ms": clip_start_ms,
            "clip_end_ms": clip_end_ms,
            "original_duration_ms": clip_dur_ms,
            "estimated_removed_ms": 0,
            "estimated_final_duration_ms": clip_dur_ms,
            "detected_silences": []
        }

    # Resample to 16000 if needed
    if sample_rate != 16000:
        target_len = int(len(samples) * 16000 / sample_rate)
        indices = np.linspace(0, len(samples) - 1, target_len)
        samples = np.interp(indices, np.arange(len(samples)), samples).astype(np.float32)
        sample_rate = 16000

    # 4. Run Silero VAD
    vad_model = get_shared_vad_model()
    from faster_whisper.vad import get_speech_timestamps, VadOptions

    vad_opts = VadOptions(
        threshold=vad_threshold,
        min_speech_duration_ms=100,
        max_speech_duration_s=float("inf"),
        min_silence_duration_ms=eff_min_pause,
        speech_pad_ms=speech_pad_ms
    )

    try:
        speech_timestamps = get_speech_timestamps(samples, vad_pipeline=vad_model, options=vad_opts)
    except Exception as vad_err:
        speech_timestamps = []

    # Merge with Whisper word-level timestamps to guarantee known words are never clipped
    if transcript_words:
        pad_samples = int((speech_pad_ms / 1000.0) * sample_rate)
        for w in transcript_words:
            w_start = getattr(w, "start_ms", None) if hasattr(w, "start_ms") else (w.get("start_ms") if isinstance(w, dict) else None)
            w_end = getattr(w, "end_ms", None) if hasattr(w, "end_ms") else (w.get("end_ms") if isinstance(w, dict) else None)
            if w_start is not None and w_end is not None:
                if w_end > clip_start_ms and w_start < clip_end_ms:
                    rel_s = max(0, int(((w_start - clip_start_ms) / 1000.0) * sample_rate) - pad_samples)
                    rel_e = min(len(samples), int(((w_end - clip_start_ms) / 1000.0) * sample_rate) + pad_samples)
                    if rel_e > rel_s:
                        speech_timestamps.append({"start": rel_s, "end": rel_e})

    # Sort and merge overlapping speech intervals
    if speech_timestamps:
        speech_timestamps.sort(key=lambda x: x["start"])
        merged_speech = [speech_timestamps[0]]
        for curr_sp in speech_timestamps[1:]:
            prev_sp = merged_speech[-1]
            if curr_sp["start"] <= prev_sp["end"]:
                prev_sp["end"] = max(prev_sp["end"], curr_sp["end"])
            else:
                merged_speech.append(curr_sp)
        speech_timestamps = merged_speech

    # 5. Compute ambient audio baseline for non-speech protection
    # Divide audio into 50ms frames to get energy distribution
    frame_size = int(0.050 * sample_rate)
    num_frames = len(samples) // frame_size
    frame_energies = []
    if num_frames > 0:
        for f_idx in range(num_frames):
            frame = samples[f_idx * frame_size:(f_idx + 1) * frame_size]
            frame_energies.append(compute_rms(frame))
    baseline_ambient = float(np.percentile(frame_energies, 15)) if frame_energies else 0.005
    energy_threshold = max(0.025, baseline_ambient * 3.5)

    # 6. Determine candidate silence intervals (non-speech gaps)
    candidate_gaps: List[Tuple[int, int]] = []
    if not speech_timestamps:
        # No speech detected in entire clip
        candidate_gaps.append((0, len(samples)))
    else:
        # Check gap before first speech
        first_speech_start = speech_timestamps[0]["start"]
        if first_speech_start > 0:
            candidate_gaps.append((0, first_speech_start))

        # Gaps between speech intervals
        for i in range(len(speech_timestamps) - 1):
            gap_start = speech_timestamps[i]["end"]
            gap_end = speech_timestamps[i + 1]["start"]
            if gap_end > gap_start:
                candidate_gaps.append((gap_start, gap_end))

        # Check gap after last speech
        last_speech_end = speech_timestamps[-1]["end"]
        if last_speech_end < len(samples):
            candidate_gaps.append((last_speech_end, len(samples)))

    detected_silences = []
    total_removed_ms = 0

    for idx, (gap_sample_start, gap_sample_end) in enumerate(candidate_gaps):
        gap_dur_samples = gap_sample_end - gap_sample_start
        gap_dur_ms = int((gap_dur_samples / sample_rate) * 1000)

        if gap_dur_ms < eff_min_pause:
            continue

        # Evaluate audio energy in gap
        gap_audio = samples[gap_sample_start:gap_sample_end]
        gap_rms = compute_rms(gap_audio)
        has_energy = bool(gap_rms > energy_threshold)

        abs_start_ms = clip_start_ms + int((gap_sample_start / sample_rate) * 1000)
        abs_end_ms = clip_start_ms + int((gap_sample_end / sample_rate) * 1000)

        # Non-speech protection logic
        removable = True
        reason = "Unnecessary speech pause"
        if protect_non_speech and has_energy:
            removable = False
            reason = "Preserved: Meaningful non-speech audio (music, laughter, or FX)"

        if removable:
            # Calculated duration shortened
            cut_dur = max(0, gap_dur_ms - eff_retained_pause)
            total_removed_ms += cut_dur

        detected_silences.append({
            "id": f"sil_{idx + 1}_{abs_start_ms}",
            "start_ms": abs_start_ms,
            "end_ms": abs_end_ms,
            "duration_ms": gap_dur_ms,
            "removable": removable,
            "has_audio_energy": has_energy,
            "reason": reason
        })

    final_dur_ms = max(0, clip_dur_ms - total_removed_ms)

    return {
        "clip_start_ms": clip_start_ms,
        "clip_end_ms": clip_end_ms,
        "original_duration_ms": clip_dur_ms,
        "estimated_removed_ms": total_removed_ms,
        "estimated_final_duration_ms": final_dur_ms,
        "detected_silences": detected_silences
    }
