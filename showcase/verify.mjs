import { createServer } from 'node:http'
import { spawn } from 'node:child_process'
import { readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
const base = new URL('./', import.meta.url)
let browser, done = false, failure
const server = createServer(async (request, response) => {
  if (request.url === '/video.mp4') { response.setHeader('Content-Type', 'video/mp4'); response.end(await readFile(new URL('output/Mediator_Showcase_1080p.mp4', base))); return }
  if (request.method === 'POST') {
    const chunks = []; for await (const chunk of request) chunks.push(chunk)
    const body = Buffer.concat(chunks)
    if (/^\/frame-[0-9.]+\.png$/.test(request.url)) await writeFile(new URL(`work.local/previews/verified-${request.url.slice(7)}`, base), body)
    else { const report = JSON.parse(body); console.log(report); await writeFile(new URL('output/playback-verification.json', base), body); done = true; failure = report.error }
    response.end('OK'); return
  }
  response.setHeader('Content-Type', 'text/html')
  response.end(`<body><video muted></video><script type="module">
  try {
    const blob = await (await fetch('/video.mp4')).blob(); const video = document.querySelector('video'); video.preload='auto'; video.src=URL.createObjectURL(blob);
    await new Promise((resolve,reject)=>{video.onloadeddata=resolve;video.onerror=reject});
    const canvas=document.createElement('canvas');canvas.width=1920;canvas.height=1080;const context=canvas.getContext('2d');const frames=[];
    for(const time of [4,18,26.5,38,50.5,59.5,79.5]) {
      const metadata=await new Promise((resolve,reject)=>{
        const timeout=setTimeout(()=>reject(new Error('Video frame timeout at '+time)),10000);
        const observe=(now,frame)=>{if(Math.abs(frame.mediaTime-time)<.2){clearTimeout(timeout);resolve(frame)}else video.requestVideoFrameCallback(observe)};
        video.requestVideoFrameCallback(observe);video.currentTime=time;
      });
      context.drawImage(video,0,0);const image=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
      await fetch('/frame-'+time+'.png',{method:'POST',body:image});frames.push({requested:time,decoded:metadata.mediaTime});
    }
    await fetch('/result',{method:'POST',body:JSON.stringify({duration:video.duration,width:video.videoWidth,height:video.videoHeight,frames})});
  } catch(error) {await fetch('/result',{method:'POST',body:JSON.stringify({error:String(error)})})}
  </script></body>`)
})
await new Promise(resolve => server.listen(8765, '127.0.0.1', resolve))
browser = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', '--no-first-run', '--no-default-browser-check', '--disable-background-networking', '--disable-component-update', '--disable-sync', '--disable-extensions', '--autoplay-policy=no-user-gesture-required', `--user-data-dir=${fileURLToPath(new URL(`work.local/verify-profile-${Date.now()}`, base))}`, 'http://127.0.0.1:8765'], { windowsHide: true, stdio: 'ignore' })
const started = Date.now()
try {
  while (!done && Date.now() - started < 100000) await new Promise(resolve => setTimeout(resolve, 250))
  if (!done || failure) throw new Error(failure || 'Playback verification timed out.')
} finally { browser.kill(); await new Promise(resolve => server.close(resolve)) }
