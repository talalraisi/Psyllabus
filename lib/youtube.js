/**
 * A YouTube video as a notebook source. Server only.
 *
 * Gemini watches the video itself (Google's API takes a YouTube link
 * directly), so it works whether or not the video has captions: it hears
 * what is said and sees what is shown. To keep each one cheap it looks at a
 * frame every five seconds, which is plenty for a lesson that is mostly
 * talking and slides, and reads at most the first 40 minutes. A ten-minute
 * video comes to about 23,000 tokens.
 *
 * The title comes from YouTube's public oEmbed endpoint, which also tells us
 * the video exists and is public before any credit is spent.
 */

export const VIDEO_MODEL = process.env.NOTEBOOK_VIDEO_MODEL || 'gemini-3.8-flash'
const MAX_SECONDS = 40 * 60
const TIMEOUT_MS = 100000

export class VideoError extends Error {}

/** The video id in a YouTube link, or null. */
export function youtubeId(raw) {
  let url
  try {
    url = new URL(String(raw).trim())
  } catch {
    return null
  }
  const host = url.hostname.replace(/^(www\.|m\.|music\.)/, '')
  let id = null
  if (host === 'youtu.be') id = url.pathname.slice(1).split('/')[0]
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    if (url.pathname === '/watch') id = url.searchParams.get('v')
    else {
      const m = url.pathname.match(/^\/(?:shorts|embed|live|v)\/([^/?#]+)/)
      id = m?.[1] || null
    }
  }
  return id && /^[\w-]{11}$/.test(id) ? id : null
}

/** Title and channel, or a VideoError if the video is private, removed or not embeddable. */
export async function videoInfo(id) {
  const res = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}`, {
    signal: AbortSignal.timeout(8000),
  }).catch(() => null)
  if (!res) throw new VideoError('YouTube did not answer. Try again in a minute.')
  if (!res.ok) throw new VideoError('That video is private, removed, or can’t be shared outside YouTube.')
  const j = await res.json().catch(() => ({}))
  return { title: String(j.title || 'YouTube video').slice(0, 140), channel: String(j.author_name || '').slice(0, 80) }
}

const PROMPT = `Turn this video into study notes a student can revise from later. Write out what the video teaches, faithfully and in order: every explanation, definition, example, formula and figure that is said or shown on screen. Do not summarise away detail and do not add anything the video does not say. Start each new part with its timestamp in square brackets, like [03:12], then a short heading. Maths in LaTeX between single dollar signs. Plain text only, no preamble.`

/** Notes from the video, and what it cost in tokens. */
export async function videoNotes(id, signal) {
  if (!process.env.GEMINI_API_KEY) throw new VideoError('Videos are not switched on yet.')
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${VIDEO_MODEL}:generateContent`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]) : AbortSignal.timeout(TIMEOUT_MS),
    body: JSON.stringify({
      contents: [
        {
          parts: [
            { file_data: { file_uri: `https://www.youtube.com/watch?v=${id}` }, video_metadata: { fps: 0.2, end_offset: `${MAX_SECONDS}s` } },
            { text: PROMPT },
          ],
        },
      ],
      generationConfig: { mediaResolution: 'MEDIA_RESOLUTION_LOW', maxOutputTokens: 12000, thinkingConfig: { thinkingLevel: 'low' } },
    }),
  }).catch((e) => {
    throw new VideoError(e?.name === 'TimeoutError' ? 'That video took too long to read. Try a shorter one.' : 'The video could not be read just now. Try again in a minute.')
  })
  const j = await res.json().catch(() => ({}))
  const u = j.usageMetadata || {}
  const usage = { input_tokens: u.promptTokenCount || 0, output_tokens: (u.candidatesTokenCount || 0) + (u.thoughtsTokenCount || 0) }
  if (!res.ok) {
    console.error('notebook video:', res.status, j?.error?.message)
    throw Object.assign(new VideoError(res.status === 400 ? 'That video can’t be read. It may be private, age-restricted or a live stream.' : 'The video could not be read just now. Try again in a minute.'), { usage })
  }
  const text = (j.candidates?.[0]?.content?.parts || []).filter((p) => !p.thought).map((p) => p.text || '').join('').trim()
  if (text.length < 40) throw Object.assign(new VideoError('Nothing could be taken from that video.'), { usage })
  return { text, usage, clipped: true }
}
