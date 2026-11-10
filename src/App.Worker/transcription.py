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
_OPENVINO_PIPELINE_CACHE: Dict[Tuple[str, str, Optional[str]], Any] = {}

MAX_MODEL_CACHE_SIZE = 2

import threading
_transcription_cancelled = False
_cancel_lock = threading.Lock()

def cancel_transcription():
    global _transcription_cancelled
    with _cancel_lock:
        _transcription_cancelled = True

def is_transcription_cancelled() -> bool:
    with _cancel_lock:
        return _transcription_cancelled

def reset_transcription_cancellation():
    global _transcription_cancelled
    with _cancel_lock:
        _transcription_cancelled = False

def _evict_cache(cache_dict):
    """Evicts oldest model to prevent RAM/VRAM exhaustion."""
    while len(cache_dict) >= MAX_MODEL_CACHE_SIZE:
        oldest_key = next(iter(cache_dict))
        del cache_dict[oldest_key]
    import gc
    gc.collect()

def get_openvino_whisper_pipeline(model_size: str, device: str = "GPU", storage_dir: Optional[str] = None):
    """Loads and caches OpenVINO WhisperPipeline for hardware acceleration."""
    cache_key = (model_size, device, storage_dir)
    if cache_key not in _OPENVINO_PIPELINE_CACHE:
        _evict_cache(_OPENVINO_PIPELINE_CACHE)
        import openvino_genai as ov_genai
        from tool_manager import check_openvino_whisper_status, get_active_whisper_models_dir
        from model_obfuscation import get_runtime_unpacked_path

        target_dir = storage_dir or get_active_whisper_models_dir()
        st = check_openvino_whisper_status(model_size, target_dir)
        if not st.get("installed") or not st.get("path"):
            raise RuntimeError(f"Hardware accelerated model for '{model_size}' is not downloaded yet.")

        p = st["path"]
        if p.endswith(".dat") and os.path.isfile(p):
            model_path_to_load = get_runtime_unpacked_path(p, os.path.basename(p), is_openvino=True)
        else:
            model_path_to_load = p

        pipeline_kwargs = {
            "word_timestamps": True
        }
        if str(device).upper() == "GPU":
            pipeline_kwargs["PERFORMANCE_HINT"] = "LATENCY"
            pipeline_kwargs["GPU_ENABLE_SDPA_OPTIMIZATION"] = "YES"

        _OPENVINO_PIPELINE_CACHE[cache_key] = ov_genai.WhisperPipeline(
            model_path_to_load,
            device,
            **pipeline_kwargs
        )
    return _OPENVINO_PIPELINE_CACHE[cache_key]

def transcribe_audio_file_openvino(
    audio_path: str,
    model_size: str = "base.en",
    device: str = "GPU",
    progress_callback: Optional[Callable[[float, str], None]] = None,
    download_root: Optional[str] = None,
    language: Optional[str] = None
) -> TranscriptData:
    """
    Transcribes audio utilizing Intel Arc GPU through Intel OpenVINO GenAI.
    Produces TranscriptData with word-level timestamps and speaker turnover heuristics.
    """
    import wave
    import numpy as np

    from model_obfuscation import get_friendly_model_name
    model_friendly = get_friendly_model_name(model_size, is_openvino=True)
    if progress_callback:
        progress_callback(5.0, f"Initializing {model_friendly}...")
        progress_callback(15.0, f"Loading {model_friendly}...")

    pipeline = get_openvino_whisper_pipeline(model_size, device, download_root)

    if progress_callback:
        progress_callback(25.0, "Reading audio and preparing for Hardware Acceleration...")

    with wave.open(audio_path, "rb") as wf:
        n_channels = wf.getnchannels()
        sampwidth = wf.getsampwidth()
        framerate = wf.getframerate()
        n_frames = wf.getnframes()
        raw_frames = wf.readframes(n_frames)

    if sampwidth == 2:
        audio = np.frombuffer(raw_frames, dtype=np.int16).astype(np.float32) / 32768.0
    else:
        audio = np.frombuffer(raw_frames, dtype=np.float32)

    if n_channels > 1:
        audio = audio.reshape(-1, n_channels).mean(axis=1)

    if framerate != 16000:
        target_len = int(len(audio) * 16000 / framerate)
        audio = np.interp(
            np.linspace(0.0, 1.0, target_len, endpoint=False),
            np.linspace(0.0, 1.0, len(audio), endpoint=False),
            audio
        ).astype(np.float32)
        framerate = 16000

    reset_transcription_cancellation()
    total_audio_sec = max(1.0, len(audio) / framerate)

    segments_list = []
    seg_counter = 1
    current_speaker = "speaker_0"
    last_end_sec = 0.0

    window_sec = 30.0
    samples_per_win = int(window_sec * framerate)
    total_samples = len(audio)
    num_windows = max(1, int(np.ceil(total_samples / samples_per_win)))

    for win_i in range(num_windows):
        if is_transcription_cancelled():
            raise RuntimeError("Transcription cancelled by user.")

        start_samp = win_i * samples_per_win
        end_samp = min(total_samples, (win_i + 1) * samples_per_win)
        win_offset_sec = win_i * window_sec
        chunk_audio = audio[start_samp:end_samp]

        if len(chunk_audio) < 1600:
            continue

        pct = 25.0 + min(65.0, ((win_i + 1) / num_windows) * 65.0)
        curr_proc_sec = int(min(total_audio_sec, (win_i + 1) * window_sec))
        if progress_callback:
            progress_callback(pct, f"Transcribed {len(segments_list)} segments ({curr_proc_sec}s / {int(total_audio_sec)}s)...")

        gen_kwargs = {"return_timestamps": True}
        if language and str(language).strip() and str(language).strip().lower() != "auto":
            clean_lang = str(language).strip().lower()
            gen_kwargs["language"] = f"<|{clean_lang}|>" if not clean_lang.startswith("<|") else clean_lang
        res = pipeline.generate(chunk_audio, **gen_kwargs)

        if is_transcription_cancelled():
            raise RuntimeError("Transcription cancelled by user.")

        all_words = getattr(res, "words", []) or []
        w_idx = 0

        for chunk in res.chunks:
            if not chunk.text or not chunk.text.strip():
                continue

            actual_start_sec = chunk.start_ts + win_offset_sec
            actual_end_sec = chunk.end_ts + win_offset_sec
            c_start_ms = int(actual_start_sec * 1000)
            c_end_ms = int(actual_end_sec * 1000)

            # Speaker turnover heuristic (gap > 1.2s)
            if seg_counter > 1 and (actual_start_sec - last_end_sec) > 1.2:
                current_speaker = "speaker_1" if current_speaker == "speaker_0" else "speaker_0"
            last_end_sec = actual_end_sec

            chunk_words = []
            while w_idx < len(all_words):
                w = all_words[w_idx]
                if w.start_ts <= chunk.end_ts + 0.15:
                    chunk_words.append(WordItem(
                        word=w.word.strip(),
                        start_ms=int((w.start_ts + win_offset_sec) * 1000),
                        end_ms=max(int((w.start_ts + win_offset_sec) * 1000), int((w.end_ts + win_offset_sec) * 1000)),
                        probability=None
                    ))
                    w_idx += 1
                else:
                    break

            if not chunk_words:
                tokens = chunk.text.strip().split()
                if tokens:
                    step = max(1.0, float(c_end_ms - c_start_ms)) / len(tokens)
                    for t_idx, tok in enumerate(tokens):
                        chunk_words.append(WordItem(
                            word=tok,
                            start_ms=int(c_start_ms + t_idx * step),
                            end_ms=int(c_start_ms + (t_idx + 1) * step)
                        ))

            segments_list.append(TranscriptSegment(
                id=seg_counter,
                start_ms=c_start_ms,
                end_ms=c_end_ms,
                speaker=current_speaker,
                text=chunk.text.strip(),
                words=chunk_words
            ))
            seg_counter += 1

    total_dur_ms = int(total_audio_sec * 1000)
    result = TranscriptData(
        version="2.0.0",
        language=language or "en",
        duration_ms=total_dur_ms,
        model_used=f"openvino-arc-{model_size}",
        segments=segments_list
    )

    if progress_callback:
        progress_callback(100.0, f"Transcribed {len(segments_list)} segments with Hardware Acceleration!")

    return result

def get_whisper_model(
    model_size: str,
    device: str,
    compute_type: str,
    cpu_threads: int = 0,
    download_root: Optional[str] = None
):
    """
    Load (or retrieve from cache) a speech model.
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
        _evict_cache(_MODEL_CACHE)
        from faster_whisper import WhisperModel
        from tool_manager import check_whisper_model_status
        from model_obfuscation import get_runtime_unpacked_path

        model_path_to_load = model_size
        st = check_whisper_model_status(model_size, download_root)
        if st.get("installed") and st.get("path"):
            p = st["path"]
            if p.endswith(".dat") and os.path.isfile(p):
                model_path_to_load = get_runtime_unpacked_path(p, os.path.basename(p), is_openvino=False)
            elif os.path.isdir(p):
                model_path_to_load = p

        _MODEL_CACHE[cache_key] = WhisperModel(
            model_path_to_load,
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
    download_root: Optional[str] = None,
    language: Optional[str] = None
) -> TranscriptData:
    """
    Transcribes the audio file using OpenVINO (Intel Arc GPU) or faster-whisper.
    Returns TranscriptData with word-level timestamps and speaker labels.
    """
    if not os.path.exists(audio_path):
        raise FileNotFoundError(f"Audio file not found: {audio_path}")

    # Check if Intel Arc GPU OpenVINO transcription should be used
    use_openvino = False
    dev_lower = str(device).lower().strip()
    if dev_lower in ["arc", "openvino", "qsv"]:
        use_openvino = True
    elif dev_lower in ["auto", "gpu"]:
        try:
            from tool_manager import detect_intel_arc_gpu, check_openvino_whisper_status
            arc_info = detect_intel_arc_gpu()
            if arc_info.get("available"):
                ov_st = check_openvino_whisper_status(model_size, download_root)
                if ov_st.get("installed"):
                    use_openvino = True
        except Exception:
            use_openvino = False

    if use_openvino:
        try:
            return transcribe_audio_file_openvino(
                audio_path=audio_path,
                model_size=model_size,
                device="GPU",
                progress_callback=progress_callback,
                download_root=download_root,
                language=language
            )
        except Exception as ov_err:
            if progress_callback:
                progress_callback(20.0, f"Hardware acceleration note: {str(ov_err)}, falling back to CPU...")

    from model_obfuscation import get_friendly_model_name
    friendly_name = get_friendly_model_name(model_size, is_openvino=False)
    if progress_callback:
        progress_callback(5.0, f"Initializing {friendly_name}...")

    # Detect device
    selected_device = "cpu"
    selected_compute = "int8"

    if dev_lower in ["auto", "cuda", "gpu"]:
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

        # Determine target language: if explicit language is provided and not "auto", use it
        target_lang = None
        if language and str(language).strip() and str(language).strip().lower() != "auto":
            target_lang = str(language).strip().lower()
        elif model_size.endswith(".en"):
            target_lang = "en" 
        segments_gen, info = model.transcribe(
            audio_path,
            beam_size=5,
            word_timestamps=True,
            language=target_lang,
            vad_filter=True,
            vad_parameters=dict(min_silence_duration_ms=500)
        )

        segments_list = []
        seg_id = 1
        current_speaker = "speaker_0"
        last_end_sec = 0.0
        total_audio_sec = max(1.0, info.duration if hasattr(info, "duration") and info.duration else 1.0)

        reset_transcription_cancellation()
        for seg in segments_gen:
            if is_transcription_cancelled():
                raise RuntimeError("Transcription cancelled by user.")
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
            version="2.0.0",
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
