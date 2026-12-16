import { makePainter, captions, scenes } from './story.js'

const status = document.getElementById('status')
const report = async payload => { status.textContent = payload.message || payload.state; await fetch('/progress', { method: 'POST', body: JSON.stringify(payload) }) }
const loadImage = url => new Promise((resolve, reject) => { const image = new Image(); image.onload = () => resolve(image); image.onerror = reject; image.src = url })
const uploadImage = async (canvas, name) => { const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png')); await fetch(`/preview/${name}`, { method: 'POST', body: blob }) }
try {
  const names = ['overview', 'create', 'funded', 'seller', 'delivered', 'completed', 'silent', 'release', 'released', 'dispute-buyer', 'arbiter', 'refunded', 'final-overview']
  const entries = await Promise.all(names.map(async name => [name, await loadImage(`/shots/${name}.png`)]))
  const assets = Object.fromEntries(entries)
  assets.logo = await loadImage('/logo.jpeg')
  const snapshots = await (await fetch('/snapshots.json')).json()
  const canvas = document.getElementById('film')
  const draw = makePainter(canvas, assets, snapshots)
  const context = new AudioContext({ sampleRate: 48000 })
  const audio = await context.decodeAudioData(await (await fetch('/voiceover.mp3')).arrayBuffer())
  const fps = 30, duration = audio.duration + 2
  const mimeType = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4;codecs=avc1.42001E,mp4a.40.2', 'video/webm;codecs=vp9,opus'].find(value => MediaRecorder.isTypeSupported(value))
  if (!mimeType) throw new Error('No compatible browser video encoder.')
  // Export representative full-resolution frames before recording for visual review.
  for (const [name, time] of [['title', 4], ['create', 18], ['funded', 26.5], ['completed', 38], ['release', 50.5], ['arbiter', 59.5], ['closing', 79.5]]) { draw(time); await uploadImage(canvas, `${name}.png`) }
  const formatTime = seconds => { const millis = Math.round(seconds * 1000); return `${String(Math.floor(millis / 3600000)).padStart(2, '0')}:${String(Math.floor(millis / 60000) % 60).padStart(2, '0')}:${String(Math.floor(millis / 1000) % 60).padStart(2, '0')},${String(millis % 1000).padStart(3, '0')}` }
  const srt = captions.map(([start, end, text], index) => `${index + 1}\n${formatTime(start)} --> ${formatTime(end)}\n${text}\n`).join('\n')
  await fetch('/subtitles', { method: 'POST', body: srt })
  if (new URLSearchParams(location.search).has('preview')) {
    draw(4); await report({ state: 'preview', duration, audioDuration: audio.duration, width: 1920, height: 1080, fps, mimeType, scenes, message: 'Preview frames ready.' })
  } else {
    const destination = context.createMediaStreamDestination()
    const source = context.createBufferSource(); source.buffer = audio; source.connect(destination)
    const videoStream = canvas.captureStream(fps)
    const stream = new MediaStream([...videoStream.getVideoTracks(), ...destination.stream.getAudioTracks()])
    const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 10000000, audioBitsPerSecond: 192000, videoKeyFrameIntervalDuration: 2000 })
    const chunks = []
    recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data) }
    recorder.onerror = event => { void report({ state: 'error', message: String(event.error) }) }
    const stopped = new Promise(resolve => { recorder.onstop = resolve })
    await context.resume()
    draw(0)
    const start = context.currentTime + .15
    recorder.start(1000); source.start(start)
    let lastFrame = -1, lastReport = -1, frameCount = 0
    await new Promise(resolve => {
      function tick() {
        const time = Math.max(0, context.currentTime - start)
        const frame = Math.floor(time * fps)
        if (frame !== lastFrame) { draw(Math.min(time, duration - .02)); lastFrame = frame; frameCount++ }
        const bucket = Math.floor(time / 10)
        if (bucket !== lastReport) { lastReport = bucket; void report({ state: 'rendering', elapsed: +time.toFixed(2), duration, frameCount, message: `Rendering ${Math.round(time)} / ${duration.toFixed(2)} seconds` }) }
        if (time >= duration) { resolve(); return }
        requestAnimationFrame(tick)
      }
      requestAnimationFrame(tick)
    })
    recorder.stop(); await stopped
    stream.getTracks().forEach(track => track.stop())
    await context.close()
    const blob = new Blob(chunks, { type: mimeType })
    await report({ state: 'saving', bytes: blob.size, message: 'Saving finished video...' })
    const response = await fetch('/output', { method: 'POST', headers: { 'Content-Type': mimeType }, body: blob })
    if (!response.ok) throw new Error('Video export failed.')
    const { filename } = await response.json()
    // Decode the exported media to verify dimensions, duration, audio presence, and seeking.
    const video = document.createElement('video'); video.muted = true; video.preload = 'auto'; video.src = URL.createObjectURL(blob)
    await new Promise((resolve, reject) => { video.onloadedmetadata = resolve; video.onerror = () => reject(new Error('Exported video cannot be decoded.')) })
    const metadata = { filename, width: video.videoWidth, height: video.videoHeight, duration: video.duration, audioDuration: audio.duration, mimeType, bytes: blob.size, frameCount, fps, captions: captions.length, scenes: scenes.length, audioTracks: stream.getAudioTracks().length }
    if (metadata.width !== 1920 || metadata.height !== 1080 || Math.abs(metadata.duration - duration) > 2) throw new Error(`Export metadata failed: ${JSON.stringify(metadata)}`)
    // Compare decoded audio energy envelopes to prove that the original voiceover survived export.
    const audioCheck = new AudioContext({ sampleRate: 48000 })
    const decoded = await audioCheck.decodeAudioData(await blob.arrayBuffer())
    function envelope(buffer) {
      const samples = buffer.getChannelData(0), step = Math.round(buffer.sampleRate * .02), result = []
      for (let i = 0; i + step < samples.length; i += step) {
        let sum = 0
        for (let j = i; j < i + step; j++) sum += samples[j] * samples[j]
        result.push(Math.sqrt(sum / step))
      }
      return result
    }
    const originalEnergy = envelope(audio), encodedEnergy = envelope(decoded)
    let bestCorrelation = -1, bestLag = 0
    for (let lag = -10; lag <= 40; lag++) {
      let n = 0, sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0
      for (let i = 0; i < originalEnergy.length; i++) {
        const j = i + lag
        if (j < 0 || j >= encodedEnergy.length) continue
        const x = originalEnergy[i], y = encodedEnergy[j]
        n++; sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y
      }
      const correlation = (n * sxy - sx * sy) / Math.sqrt((n * sxx - sx * sx) * (n * syy - sy * sy))
      if (correlation > bestCorrelation) { bestCorrelation = correlation; bestLag = lag }
    }
    metadata.audioVerification = { decodedDuration: decoded.duration, energyCorrelation: +bestCorrelation.toFixed(5), voiceoverOffsetSeconds: bestLag * .02, audible: encodedEnergy.some(value => value > .02) }
    await audioCheck.close()
    if (bestCorrelation < .9 || !metadata.audioVerification.audible) throw new Error('Encoded narration did not match the supplied voiceover.')
    // Verify representative encoded frames can be decoded throughout the file.
    const checkCanvas = document.createElement('canvas'); checkCanvas.width = 1920; checkCanvas.height = 1080
    for (const time of [4, 26.5, 38, 59.5, 79.5]) {
      await new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error(`Frame decode timeout at ${time}s`)), 10000)
        const observe = (_now, frame) => {
          if (Math.abs(frame.mediaTime - time) < .2) { clearTimeout(timeout); resolve(frame) }
          else video.requestVideoFrameCallback(observe)
        }
        video.requestVideoFrameCallback(observe)
        video.currentTime = time
      })
      checkCanvas.getContext('2d').drawImage(video, 0, 0)
      await uploadImage(checkCanvas, `encoded-${time}.png`)
    }
    URL.revokeObjectURL(video.src)
    await report({ state: 'done', metadata, message: 'Video exported and decoded successfully.' })
  }
} catch (error) { await report({ state: 'error', message: error instanceof Error ? error.stack : String(error) }) }
