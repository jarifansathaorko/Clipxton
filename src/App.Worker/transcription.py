"""
Transcription and Diarization Module for AI Clipper.
Uses faster-whisper with CTranslate2 for GPU/CPU acceleration.
Extracts segments and word-level timestamps with speaker diarization heuristics.
"""

import os
import sys
import time
from typing import Optional, Callable, Dict, Any, List, Tuple

core_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "App.Core"))
if core_dir not in sys.path:
    sys.path.insert(0, core_dir)
from models import TranscriptData, TranscriptSegment, WordItem

# Cache loaded Faster-Whisper models to eliminate reload overhead (O(1) model retrieval)
_MODEL_CACHE: Dict[Tuple[str, str, str, Optional[str]], Any] = {}

def get_whisper_model(
    model_size: str,
    device: str,
    compute_type: str,
    cpu_threads: int = 0,
    download_root: Optional[str] = None
):
    """
    Load (or retrieve from cache) a faster-whisper model.
    cpu_threads=0 tells CTranslate2 to use all available CPU cores,
    which maximizes utilization instead of defaulting to a single thread.
    download_root specifies the custom storage directory (if configured).
    """
    if download_root is None:
        try:
            from tool_manager import get_active_whisper_models_dir
            download_root = get_active_whisper_models_dir()
        except Exception:
            download_root = None

    cache_key = (model_size, device, compute_type, download_root)
    if cache_key not in _MODEL_CACHE:
        from faster_whisper import WhisperModel
        _MODEL_CACHE[cache_key] = WhisperModel(
            model_size,
            device=device,
            compute_type=compute_type,
            cpu_threads=cpu_threads,
            num_workers=1,
            download_root=download_root
        )
    return _MODEL_CACHE[cache_key]

def transcribe_audio_file(
    audio_path: str,
    model_size: str = "base.en",
    device: str = "auto",
    compute_type: str = "auto",
    progress_callback: Optional[Callable[[float, str], None]] = None,
    download_root: Optional[str] = None
) -> TranscriptData:
    """
    Transcribes the audio file using faster-whisper.
    Returns TranscriptData with word-level timestamps and speaker labels.
    """
    if not os.path.exists(audio_path):
        raise FileNotFoundError(f"Audio file not found: {audio_path}")

    if progress_callback:
        progress_callback(5.0, f"Initializing transcription model ({model_size})...")

    # Detect device
    selected_device = "cpu"
    selected_compute = "int8"

    if device == "auto" or device == "cuda":
        try:
            import ctranslate2
            cuda_avail = ctranslate2.get_cuda_device_count() > 0
            if cuda_avail:
                selected_device = "cuda"
                selected_compute = "float16" if compute_type in ["auto", "float16"] else compute_type
            else:
                selected_device = "cpu"
                selected_compute = "int8" if compute_type in ["auto", "int8"] else compute_type
        except Exception:
            selected_device = "cpu"
            selected_compute = "int8"
    else:
        selected_device = device
        selected_compute = compute_type if compute_type != "auto" else "int8"

    if progress_callback:
        progress_callback(15.0, f"Loading Whisper model ({model_size}) on {selected_device.upper()}...")

    try:
        model = get_whisper_model(
            model_size=model_size,
            device=selected_device,
            compute_type=selected_compute,
            download_root=download_root
        )

        if progress_callback:
            progress_callback(30.0, "Transcribing speech and aligning word timestamps...")

        # Transcribe with word timestamps enabled (auto-detect language for multilingual models)
        target_lang = "en" if model_size.endswith(".en") else None
        segments_gen, info = model.transcribe(
            audio_path,
            beam_size=5,
            word_timestamps=True,
            language=target_lang
        )

        segments_list = []
        seg_id = 1
        current_speaker = "speaker_0"
        last_end_sec = 0.0
        total_audio_sec = max(1.0, info.duration if hasattr(info, "duration") and info.duration else 1.0)

        for seg in segments_gen:
            start_ms = int(seg.start * 1000)
            end_ms = int(seg.end * 1000)

            # Speaker turnover heuristic based on silence gap (>1.2s) after initial segment
            gap = seg.start - last_end_sec
            if seg_id > 1 and gap > 1.2:
                current_speaker = "speaker_1" if current_speaker == "speaker_0" else "speaker_0"
            last_end_sec = seg.end

            words: List[WordItem] = []
            if hasattr(seg, "words") and seg.words:
                for w in seg.words:
                    w_start = int(w.start * 1000)
                    w_end = int(w.end * 1000)
                    prob = getattr(w, "probability", None)
                    words.append(WordItem(
                        word=w.word.strip(),
                        start_ms=w_start,
                        end_ms=max(w_start, w_end),
                        probability=round(prob, 3) if prob is not None else None
                    ))
            else:
                word_tokens = seg.text.strip().split()
                if word_tokens:
                    step = (end_ms - start_ms) / len(word_tokens)
                    for idx, wt in enumerate(word_tokens):
                        w_s = int(start_ms + idx * step)
                        w_e = int(start_ms + (idx + 1) * step)
                        words.append(WordItem(
                            word=wt,
                            start_ms=w_s,
                            end_ms=w_e
                        ))

            segments_list.append(TranscriptSegment(
                id=seg_id,
                start_ms=start_ms,
                end_ms=end_ms,
                speaker=current_speaker,
                text=seg.text.strip(),
                words=words
            ))
            seg_id += 1

            if progress_callback:
                pct = min(92.0, 30.0 + (seg.end / total_audio_sec) * 60.0)
                progress_callback(pct, f"Transcribed {len(segments_list)} segments ({int(seg.end)}s / {int(total_audio_sec)}s)...")

        duration_ms = int(info.duration * 1000) if hasattr(info, "duration") and info.duration else (segments_list[-1].end_ms if segments_list else 0)

        result = TranscriptData(
            version="1.0.0",
            language=info.language if hasattr(info, "language") else "en",
            duration_ms=duration_ms,
            model_used=f"faster-whisper-{model_size}",
            segments=segments_list
        )

        if progress_callback:
            progress_callback(100.0, "Transcription completed successfully.")

        return result

    except Exception as e:
        raise RuntimeError(f"ERR_TRANS_FAILURE: Faster-whisper transcription failed: {str(e)}")
