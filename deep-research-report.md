# AI-Powered Video Clipper: Transcription, Analysis, and Editing

## Transcription & Timestamping Tools  
To automatically extract speech text with precise timings, modern ASR (Automatic Speech Recognition) models like **OpenAI Whisper** and its variants are ideal. Whisper is open-source (PyTorch) and can transcribe audio/video on GPU or CPU; for example in Python one can do `model = whisper.load_model("turbo"); result = model.transcribe("audio.mp3")` to get the transcript.  SYSTRAN’s **Faster-Whisper** reimplements Whisper using the CTranslate2 engine, yielding up to 4× faster inference than vanilla Whisper at similar accuracy.  For richer output, **WhisperX** extends Whisper by aligning the transcript to the audio with word-level timestamps and even diarizes speakers.  WhisperX can output a synchronized subtitle file (e.g. `.srt`), especially when run with `--highlight_words True`.  

Key open-source STT options:  
- **OpenAI Whisper** – multi-language speech-to-text; GPU-accelerated and scriptable via its Python API.  
- **Faster-Whisper** – drops Whisper into a fast CTranslate2 backend (pip-installable) for high-speed GPU/CPU decoding.  
- **whisper.cpp** – lightweight C/C++ port of Whisper for offline CPU inference (runs on Windows without PyTorch).  
- **WhisperX** – wraps Whisper + wav2vec2 for accurate word timestamps and optional speaker diarization.  
- **Vosk (Kaldi)** – offline ASR toolkit (Python/C++); outputs JSON with word timings (less accurate than Whisper but fully local).  
- **Hugging Face Wav2Vec2** – transformer-based ASR models accessible via HF Transformers (if custom models needed).  

Each tool outputs transcripts with time segments. WhisperX, for example, produces `.srt` subtitle files with word-precise timings. These transcripts will feed into the clipping logic. 

## GPU-Accelerated Video Processing  
For cutting and encoding video clips, **FFmpeg** is the standard toolkit. FFmpeg’s libraries handle a vast array of media formats and can leverage hardware codecs. It **supports NVIDIA’s NVDEC** (decode) and **NVENC** (encode) for GPU-accelerated processing.  For instance, one can invoke FFmpeg to use NVIDIA acceleration: 
```
ffmpeg -hwaccel cuvid -c:v h264_cuvid -i input.mp4 -vcodec h264_nvenc -preset slow output.mp4
``` 
This uses CUVID for decoding and NVENC for H.264 encoding. The ARStech guide shows full hardware transcoding examples with FFmpeg’s `-hwaccel cuvid` and `-vcodec h264_nvenc` flags.  In practice, you’d cut segments with commands like `ffmpeg -ss START -to END -i input.mp4 -c copy clip.mp4`, optionally adding `-c:v h264_nvenc` to re-encode with GPU if needed.  

Other libraries/platforms for local editing:  
- **PyAV** – Python bindings to FFmpeg’s libraries (libavcodec, libavformat, etc.), allowing video frame manipulation via Python.  
- **OpenCV (cv2)** – Can read/write video; has CUDA-enabled modules (e.g. `cv2.cuda.GpuMat`) for some GPU ops, though full video encoding still uses FFmpeg or CUDA APIs.  
- **MoviePy** – Python video editing library (cuts, composites) that internally calls FFmpeg; can set FFMPEG params for hardware encoding.  
- **NVIDIA Video Codec SDK** – For custom C++ pipelines, provides direct access to NVENC/NVDEC APIs (e.g. via PyNvCodec wrappers) for ultra-fast encoding/decoding.  
- **GStreamer** – Modular media framework with nvvidconv/nvv4l2 plugins for NV acceleration (more common on Linux).  

In summary, on Windows one typically uses a CUDA-enabled FFmpeg build to exploit GPU acceleration for both decoding and encoding. FFmpeg’s ability to use NVDEC/NVENC means clipping and reformatting can run much faster than CPU-only decoding.  

## LLM Integration & Prompt Engineering  
The selection of clips (“which 10 segments are most engaging/viral”) will be driven by a Large Language Model (LLM) using the transcribed text. You can use any of the major LLM APIs. For example:  
- **OpenAI GPT-4** – accessed via the ChatCompletion API. Use a structured prompt (or function-calling schema) to force a JSON/markdown list of clips. GPT-4 can be instructed: *“Output exactly 10 clip objects in JSON with fields `start_time`, `end_time`, and a brief reason (hook, humor, etc.)”*.  
- **Google Gemini (Vertex AI)** – Google’s Generative Language API lets you call Gemini models (e.g. `gemini-4-argon`) with a REST or Python client. The dev guide shows using a curl or client lib:  
  ```bash
  curl -X POST "https://generativelanguage.googleapis.com/v1beta/interactions" \
    -H "x-goog-api-key: $GEMINI_API_KEY" \
    -H 'Content-Type: application/json' \
    -d '{
      "model": "gemini-4-argon",
      "input": "Explain how AI works in a few words"
    }'
  ``` 
  
  You would replace the input with your crafted prompt about the transcript and clip criteria.  
- **Anthropic Claude** – Access via Claude’s HTTP API. A `POST https://api.anthropic.com/v1/messages` call with your API key and a JSON body containing `{"messages":[{"role":"user","content":"..."}],"model":"claude-5.5"}` works. (The example shows sending `"content": "Hello, world"` and `"model": "claude-opus-5-5"`.)  

In your prompt, explicitly define the output format. For example: “Given the transcript below and the style **Comedy**, **output a JSON array of 10 clip objects**. Each object should have `start_time` (in mm:ss), `end_time`, and a short `comment` why this segment is interesting (e.g. hook, joke).” Using the function-calling feature (OpenAI) or by showing an example JSON structure can help ensure the model returns well-formatted output.  

## Integration Workflow (Architecture)  
The end-to-end pipeline can be organized as follows:  
1. **Audio extraction:** Use FFmpeg or PyAV to extract audio from the input video (`ffmpeg -i longvideo.mp4 -q:a 0 -map a audio.wav`).  
2. **Transcription:** Pass the audio to Whisper/WhisperX to get a transcript with timestamps. Save the transcripts and generate an SRT subtitle file (WhisperX can auto-generate it).  
3. **Prompt creation:** Combine the transcript (or summary of it) with the user’s style/category selection (comedy, serious, etc.) into a single prompt string.  
4. **LLM call:** Send the prompt to the chosen LLM API. Parse the LLM’s JSON (or text) response to extract 10 segments (each with start/end times).  
5. **Clip extraction:** For each segment, invoke FFmpeg to cut the video: e.g.  
   ```
   ffmpeg -ss START -to END -i longvideo.mp4 -c:v copy -c:a copy clipN.mp4
   ```  
   (Using `-c copy` if no re-encoding is needed, or `-c:v h264_nvenc` etc. with re-encode.)  
6. **Add subtitles:** For each short clip, overlay subtitles. If you have an SRT file of the full transcript, you can burn subtitles onto each clip via FFmpeg:  
   ```
   ffmpeg -i clipN.mp4 -vf subtitles=transcript.srt:force_style='Fontsize=24' clipN_subtitled.mp4
   ```  
   This hard-burns the subtitles. Alternatively, keep the SRT file for separate use (e.g. TikTok auto-captions). WhisperX’s word-level SRT ensures accurate timing.  
7. **Aspect ratio formatting:** Based on user selection (16:9, 9:16, 1:1, etc.), apply cropping or padding. For example, to make a vertical (9:16) video from 16:9 source:  
   ```
   ffmpeg -i clipN.mp4 -vf "crop=ih:ih,(ow-ow)/2:0,scale=720:1280" -c:v h264_nvenc clipN_vertical.mp4
   ```  
   (This centers a square crop and then scales to 720×1280.) For square (1:1), center-crop width to height, etc. FFmpeg’s `scale`, `crop`, and `pad` filters handle this. Use GPU-accelerated `scale_cuda` if available.  
8. **Output encoding:** Save each final clip in a common format (e.g. MP4 with H.264 video and AAC audio). FFmpeg supports virtually all formats, but MP4/H.264 ensures broad compatibility. For high efficiency you could use H.265 or VP9 if needed.  

The software can orchestrate these steps (likely in a Python or C# program) by invoking the appropriate commands or library calls in sequence.

## File Formats, Subtitles, and Aspect Ratios  
- **Video containers/codecs:** Use common formats for compatibility. MP4 (H.264/AAC) is universal. FFmpeg’s built-in codecs cover nearly all major formats, so you can also support MKV, WebM, etc. For hardware speed, prefer codecs like H.264 or HEVC with NVENC.  
- **Subtitles:** SRT (SubRip) is standard and easy to generate. WhisperX can output a synced `.srt` transcript. Burned subtitles can be added via FFmpeg’s `subtitles` filter. For more styling, WebVTT or ASS/SSA can be used, but SRT is simplest for embedding text.  
- **Output aspect ratios:** Common social formats include **16:9** (landscape, e.g. YouTube), **9:16** (vertical, e.g. TikTok/Reels), and **1:1** (square, e.g. Instagram). Allow the user to choose; then apply FFmpeg filters to crop/pad accordingly. For example, to create a vertical crop: `-vf "crop=ih:ih,(ow-ih)/2:0"` then scale. Ensure subtitle text remains legible (font size vs. video resolution).  
- **Audio:** Keep the original audio track in each clip (or downmix stereo to mono if size is a concern).  

By combining these components – GPU-accelerated transcription, LLM-based analysis, and hardware-accelerated video editing – you can build a Windows tool that automatically breaks a long video into ten short, attention-grabbing clips with subtitles.  

**Sources:** Industry documentation and open-source projects for transcription (Whisper/WhisperX), for video processing (FFmpeg with NVENC), and for LLM usage (Google Gemini API, Anthropic Claude API, etc.) guided this research. These references highlight current best practices and tools for each part of the pipeline.