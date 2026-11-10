/**
 * Clipxton V2 — Client-Side Shared Timeline Engine
 * Mirrors src/App.Core/timeline_engine.py for preview scrubbing,
 * real-time karaoke caption synchronization, and on-screen text placement.
 * All computations use integer milliseconds (ms).
 */

function styleCensoredWord(word, style = 'f_star_k') {
  if (!word || typeof word !== 'string') return word;
  const clean = word.trim();
  if (!clean || style === 'original') return word;

  const m = clean.match(/^([^\w]*)([\w'-]+)([^\w]*)$/);
  let prefix = '', core = clean, suffix = '';
  if (m) {
    prefix = m[1];
    core = m[2];
    suffix = m[3];
  }

  const n = core.length;
  let redacted = core;
  if (style === 'bleep') {
    redacted = '[BLEEP]';
  } else if (style === 'stars') {
    redacted = '*'.repeat(Math.max(3, n));
  } else if (style === 'f_stars') {
    redacted = n <= 1 ? '*' : core[0] + '*'.repeat(n - 1);
  } else if (style === 'f_star_k') {
    redacted = n <= 2 ? core[0] + '*' : core[0] + '*'.repeat(n - 2) + core[core.length - 1];
  }
  return `${prefix}${redacted}${suffix}`;
}

function isWordCensored(word, censorList = []) {
  if (!word || !Array.isArray(censorList) || censorList.length === 0) return false;
  const normalized = String(word).toLowerCase().replace(/[^\w'-]/g, '');
  if (!normalized) return false;

  for (const target of censorList) {
    const tClean = String(target).trim().toLowerCase();
    if (!tClean) continue;
    if (tClean.includes(' ')) {
      if (String(word).toLowerCase().includes(tClean)) return true;
    } else {
      if (normalized === tClean) return true;
    }
  }
  return false;
}

function sliceIntervalsExcludingSilences(startMs, endMs, silences, minPauseMs = 500, retainedPauseMs = 250) {
  if (!Array.isArray(silences) || silences.length === 0 || endMs <= startMs) {
    return [[startMs, endMs]];
  }

  const validSilences = [];
  for (const sil of silences) {
    const sS = Math.max(startMs, sil.start_ms || 0);
    const sE = Math.min(endMs, sil.end_ms || 0);
    if (sE - sS >= minPauseMs) {
      validSilences.push([sS, sE]);
    }
  }
  validSilences.sort((a, b) => a[0] - b[0]);
  if (validSilences.length === 0) {
    return [[startMs, endMs]];
  }

  const retainedHalf = Math.floor(retainedPauseMs / 2);
  const cuts = [];
  for (const [sS, sE] of validSilences) {
    const cutStart = sS + retainedHalf;
    const cutEnd = sE - retainedHalf;
    if (cutEnd > cutStart) {
      cuts.push([cutStart, cutEnd]);
    }
  }

  if (cuts.length === 0) {
    const single = [startMs, endMs];
    single.start_ms = startMs;
    single.end_ms = endMs;
    return [single];
  }

  const retained = [];
  let curr = startMs;
  for (const [cS, cE] of cuts) {
    if (cS > curr) {
      const slice = [curr, cS];
      slice.start_ms = curr;
      slice.end_ms = cS;
      retained.push(slice);
    }
    curr = Math.max(curr, cE);
  }
  if (curr < endMs) {
    const slice = [curr, endMs];
    slice.start_ms = curr;
    slice.end_ms = endMs;
    retained.push(slice);
  }
  return retained.filter(item => item[1] > item[0]);
}

function buildClientEditPlan(arg1, arg2 = {}, arg3 = null, arg4 = null) {
  let clip, settings, detectedSilences, customReplayHook;
  if (arg1 && (arg1.clipStartMs !== undefined || arg1.clip_start_ms !== undefined)) {
    // Options object format
    clip = {
      id: arg1.clipId || arg1.id,
      start_ms: arg1.clipStartMs ?? arg1.clip_start_ms,
      end_ms: arg1.clipEndMs ?? arg1.clip_end_ms,
      hook_start_ms: arg1.hookStartMs ?? arg1.hook_start_ms,
      hook_end_ms: arg1.hookEndMs ?? arg1.hook_end_ms,
      detected_silences: arg1.silences ?? arg1.detected_silences ?? []
    };
    const hasSilencesPassed = Array.isArray(arg1.silences) && arg1.silences.length > 0;
    const silencesEnabled = arg1.removeSilences !== undefined ? !!arg1.removeSilences : (arg1.remove_silences_enabled !== undefined ? !!arg1.remove_silences_enabled : hasSilencesPassed);
    const hookEnabledPassed = arg1.hookToContextEnabled !== undefined ? !!arg1.hookToContextEnabled : (arg1.hook_to_context_enabled !== undefined ? !!arg1.hook_to_context_enabled : (arg1.hookStartMs !== undefined && arg1.hookStartMs !== null));

    settings = {
      remove_silences_enabled: silencesEnabled,
      silence_min_pause_ms: arg1.minPauseMs ?? arg1.silence_min_pause_ms ?? 500,
      silence_retained_pause_ms: arg1.retainedPauseMs ?? arg1.silence_retained_pause_ms ?? 250,
      hook_to_context_enabled: hookEnabledPassed,
      replay_hook_in_context: arg1.replayHookInContext ?? arg1.replay_hook_in_context ?? true,
      auto_censor_enabled: !!(arg1.autoCensor ?? arg1.auto_censor_enabled)
    };
    detectedSilences = clip.detected_silences;
    customReplayHook = arg1.replayHookInContext ?? null;
  } else {
    clip = arg1 || {};
    settings = arg2 || {};
    detectedSilences = arg3;
    customReplayHook = arg4;
  }

  const startMs = clip.start_ms || 0;
  const endMs = clip.end_ms || 0;
  const removeSilences = !!settings.remove_silences_enabled;
  const minPause = parseInt(settings.silence_min_pause_ms, 10) || 500;
  const retainedPause = parseInt(settings.silence_retained_pause_ms, 10) || 250;

  const hookEnabled = !!settings.hook_to_context_enabled;
  const autoCensor = !!settings.auto_censor_enabled;
  const replayHook = customReplayHook !== null ? !!customReplayHook : (settings.replay_hook_in_context !== false);

  const effSilences = detectedSilences || clip.detected_silences || null;

  const clipSegments = (arg1 && arg1.segments) || clip.segments || null;
  const rawSegments = [];
  let validHook = false;

  if (Array.isArray(clipSegments) && clipSegments.length > 0) {
    // MULTI-SEGMENT / MOMENT MIX-UP: Build cuts directly from custom segments
    for (let idx = 0; idx < clipSegments.length; idx++) {
      const s = clipSegments[idx];
      const sRole = s.role || 'context';
      if (sRole === 'hook') validHook = true;
      let sS = s.start_ms !== undefined ? s.start_ms : (s.sourceStartMs !== undefined ? s.sourceStartMs : (s.source_start_ms !== undefined ? s.source_start_ms : (s.start_sec !== undefined ? Math.round(s.start_sec * 1000) : 0)));
      let sE = s.end_ms !== undefined ? s.end_ms : (s.sourceEndMs !== undefined ? s.sourceEndMs : (s.source_end_ms !== undefined ? s.source_end_ms : (s.end_sec !== undefined ? Math.round(s.end_sec * 1000) : 0)));
      if (endMs > startMs) {
        sS = Math.max(sS, startMs);
        sE = Math.min(sE, endMs);
      }
      if (sE > sS) {
        if (removeSilences && effSilences) {
          const subSlices = sliceIntervalsExcludingSilences(sS, sE, effSilences, minPause, retainedPause);
          for (const [subS, subE] of subSlices) {
            if (subE > subS) rawSegments.push({ role: sRole, sourceStartMs: subS, sourceEndMs: subE });
          }
        } else {
          rawSegments.push({ role: sRole, sourceStartMs: sS, sourceEndMs: sE });
        }
      }
    }
  } else {
    let retainedSlices = [[startMs, endMs]];
    if (removeSilences && effSilences) {
      retainedSlices = sliceIntervalsExcludingSilences(startMs, endMs, effSilences, minPause, retainedPause);
    }

    let hS = 0, hE = 0;
    const hookStart = clip.hook_start_ms !== undefined ? clip.hook_start_ms : null;
    const hookEnd = clip.hook_end_ms !== undefined ? clip.hook_end_ms : null;
    if (hookEnabled && hookStart !== null && hookEnd !== null) {
      hS = Math.max(startMs, hookStart);
      hE = Math.min(endMs, hookEnd);
      if (hE - hS >= 1000) {
        validHook = true;
      }
    }

    if (validHook) {
      let hookSlices = [[hS, hE]];
      if (removeSilences && effSilences) {
        hookSlices = sliceIntervalsExcludingSilences(hS, hE, effSilences, minPause, retainedPause);
      }
      for (const [hs, he] of hookSlices) {
        if (he > hs) rawSegments.push({ role: 'hook', sourceStartMs: hs, sourceEndMs: he });
      }

      if (replayHook) {
        for (const [cs, ce] of retainedSlices) {
          if (ce > cs) rawSegments.push({ role: 'context', sourceStartMs: cs, sourceEndMs: ce });
        }
      } else {
        for (const [cs, ce] of retainedSlices) {
          if (cs < hS) {
            const segEnd = Math.min(ce, hS);
            if (segEnd > cs) rawSegments.push({ role: 'context_pre_hook', sourceStartMs: cs, sourceEndMs: segEnd });
          }
          if (ce > hE) {
            const segStart = Math.max(cs, hE);
            if (ce > segStart) rawSegments.push({ role: 'context_post_hook', sourceStartMs: segStart, sourceEndMs: ce });
          }
        }
      }
    } else {
      for (const [cs, ce] of retainedSlices) {
        if (ce > cs) rawSegments.push({ role: 'context', sourceStartMs: cs, sourceEndMs: ce });
      }
    }
  }

  const segments = [];
  let currentOut = 0;
  for (let idx = 0; idx < rawSegments.length; idx++) {
    const raw = rawSegments[idx];
    const dur = raw.sourceEndMs - raw.sourceStartMs;
    segments.push({
      segmentIndex: idx + 1,
      role: raw.role,
      sourceStartMs: raw.sourceStartMs,
      sourceEndMs: raw.sourceEndMs,
      outputStartMs: currentOut,
      outputEndMs: currentOut + dur,
      durationMs: dur
    });
    currentOut += dur;
  }

  const effStartMs = segments.length > 0 ? Math.min(...segments.map(s => s.sourceStartMs)) : startMs;
  const effEndMs = segments.length > 0 ? Math.max(...segments.map(s => s.sourceEndMs)) : endMs;

  return {
    schemaVersion: '2.0',
    clipId: clip.id,
    sourceStartMs: effStartMs,
    sourceEndMs: effEndMs,
    totalDurationMs: currentOut,
    outputDurationMs: currentOut,
    segments,
    hookEnabled: validHook,
    silenceRemovalEnabled: !!(removeSilences && effSilences),
    censorEnabled: autoCensor
  };
}

function getSegmentSourceBounds(segment) {
  if (!segment || typeof segment !== 'object') return null;
  const startMs = Number(segment.sourceStartMs ?? segment.source_start_ms ?? segment.start_ms ?? (segment.start_sec !== undefined ? segment.start_sec * 1000 : NaN));
  const endMs = Number(segment.sourceEndMs ?? segment.source_end_ms ?? segment.end_ms ?? (segment.end_sec !== undefined ? segment.end_sec * 1000 : NaN));
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) return null;
  return { startMs, endMs };
}

function resolveSourceSegmentIndex(segments, sourceTimeMs, preferredIndex = -1) {
  if (!Array.isArray(segments) || segments.length === 0 || !Number.isFinite(sourceTimeMs)) return -1;
  const bounds = segments.map(getSegmentSourceBounds);
  const contains = (range) => range && sourceTimeMs >= range.startMs - 80 && sourceTimeMs <= range.endMs + 250;

  if (Number.isInteger(preferredIndex) && preferredIndex >= 0 && preferredIndex < bounds.length && contains(bounds[preferredIndex])) {
    return preferredIndex;
  }

  for (let index = 0; index < bounds.length; index++) {
    if (contains(bounds[index])) return index;
  }

  let nearestIndex = -1;
  let nearestDistance = Infinity;
  for (let index = 0; index < bounds.length; index++) {
    const range = bounds[index];
    if (!range) continue;
    const distance = sourceTimeMs < range.startMs ? range.startMs - sourceTimeMs : sourceTimeMs - range.endMs;
    if (distance < nearestDistance) {
      nearestDistance = distance;
      nearestIndex = index;
    }
  }
  return nearestIndex;
}

function getEffectiveClipDurationMs(clip) {
  if (!clip || typeof clip !== 'object') return 0;
  const editPlan = clip.edit_plan || clip.editPlan || null;
  const plannedDuration = Number(editPlan?.output_duration_ms ?? editPlan?.outputDurationMs);
  if (Number.isFinite(plannedDuration) && plannedDuration > 0) return plannedDuration;

  const segments = Array.isArray(editPlan?.segments) && editPlan.segments.length > 0
    ? editPlan.segments
    : (Array.isArray(clip.segments) ? clip.segments : []);
  if (segments.length > 0) {
    return segments.reduce((total, segment) => {
      const explicitDuration = Number(segment.durationMs ?? segment.duration_ms);
      if (Number.isFinite(explicitDuration) && explicitDuration > 0) return total + explicitDuration;
      const bounds = getSegmentSourceBounds(segment);
      return total + (bounds ? bounds.endMs - bounds.startMs : 0);
    }, 0);
  }

  const startMs = Number(clip.start_ms ?? clip.startMs ?? 0);
  const endMs = Number(clip.end_ms ?? clip.endMs ?? 0);
  return Number.isFinite(startMs) && Number.isFinite(endMs) ? Math.max(0, endMs - startMs) : 0;
}

function mapSourceTimeToOutput(arg1, arg2, arg3) {
  let plan = arg1;
  let sourceMs = arg2;
  let preferredRole = arg3;
  if (typeof arg1 === 'number' && typeof arg2 === 'object') {
    sourceMs = arg1;
    plan = arg2;
    preferredRole = arg3;
  }
  if (!plan || !Array.isArray(plan.segments)) return sourceMs;
  const matches = [];
  for (const seg of plan.segments) {
    if (seg.sourceStartMs <= sourceMs && sourceMs < seg.sourceEndMs) {
      const offset = sourceMs - seg.sourceStartMs;
      matches.push({ role: seg.role, outMs: seg.outputStartMs + offset });
    }
  }
  if (matches.length === 0) return sourceMs;
  if (preferredRole) {
    const roleMatch = matches.find(m => m.role === preferredRole);
    if (roleMatch) return roleMatch.outMs;
  }
  return matches[0].outMs;
}

function mapOutputTimeToSource(arg1, arg2) {
  let plan = arg1;
  let outputMs = arg2;
  if (typeof arg1 === 'number' && typeof arg2 === 'object') {
    outputMs = arg1;
    plan = arg2;
  }
  if (!plan || !Array.isArray(plan.segments) || plan.segments.length === 0) return outputMs;
  for (let index = 0; index < plan.segments.length; index++) {
    const seg = plan.segments[index];
    const isFinalEndpoint = index === plan.segments.length - 1 && outputMs === seg.outputEndMs;
    if (seg.outputStartMs <= outputMs && (outputMs < seg.outputEndMs || isFinalEndpoint)) {
      const offset = outputMs - seg.outputStartMs;
      return seg.sourceStartMs + offset;
    }
  }
  const last = plan.segments[plan.segments.length - 1];
  return last ? last.sourceEndMs : outputMs;
}

function remapTranscriptWords(arg1, arg2, arg3, arg4) {
  let plan, words, censorStyle, censorWords;
  if (Array.isArray(arg1)) {
    // words was passed first: remapTranscriptWords(words, plan, censorWords, censorStyle)
    words = arg1;
    plan = arg2;
    censorWords = Array.isArray(arg3) ? arg3 : (Array.isArray(arg4) ? arg4 : []);
    censorStyle = typeof arg3 === 'string' ? arg3 : (typeof arg4 === 'string' ? arg4 : 'f_star_k');
  } else {
    // plan was passed first: remapTranscriptWords(plan, words, censorStyle, censorWords)
    plan = arg1;
    words = Array.isArray(arg2) ? arg2 : [];
    censorStyle = typeof arg3 === 'string' ? arg3 : (typeof arg4 === 'string' ? arg4 : 'f_star_k');
    censorWords = Array.isArray(arg4) ? arg4 : (Array.isArray(arg3) ? arg3 : []);
  }

  if (!plan || !Array.isArray(plan.segments) || plan.segments.length === 0) {
    return words.map(w => {
      const isProfane = isWordCensored(w.word, censorWords);
      return {
        ...w,
        word: isProfane ? styleCensoredWord(w.word, censorStyle) : w.word,
        raw_word: w.word,
        is_censored: isProfane
      };
    });
  }

  const remapped = [];
  for (const w of words) {
    const isProfane = isWordCensored(w.word, censorWords);
    const displayText = isProfane ? styleCensoredWord(w.word, censorStyle) : w.word;

    for (const seg of plan.segments) {
      const interS = Math.max(w.start_ms, seg.sourceStartMs);
      const interE = Math.min(w.end_ms, seg.sourceEndMs);
      if (interE > interS) {
        const outS = seg.outputStartMs + (interS - seg.sourceStartMs);
        const outE = seg.outputStartMs + (interE - seg.sourceStartMs);
        remapped.push({
          word: displayText,
          raw_word: w.word,
          start_ms: outS,
          end_ms: outE,
          source_start_ms: w.start_ms,
          source_end_ms: w.end_ms,
          is_censored: isProfane,
          role: seg.role,
          segment_index: seg.segmentIndex
        });
      }
    }
  }

  remapped.sort((a, b) => a.start_ms - b.start_ms);
  return remapped;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    styleCensoredWord,
    isWordCensored,
    sliceIntervalsExcludingSilences,
    buildClientEditPlan,
    getSegmentSourceBounds,
    resolveSourceSegmentIndex,
    getEffectiveClipDurationMs,
    mapSourceTimeToOutput,
    mapOutputTimeToSource,
    remapTranscriptWords
  };
}
