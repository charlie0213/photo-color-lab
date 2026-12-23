// Offline copy of the app itself. Photos never pass through here: they are read straight from the device.
const VERSION='photo-lab-f2e1bd456a1b',FILES=['./','manifest.webmanifest','icon-192.png','icon-512.png','icon-maskable.png','apple-touch-icon.png']
self.addEventListener('install',e=>e.waitUntil(caches.open(VERSION).then(c=>c.addAll(FILES.map(f=>new Request(f,{cache:'reload'})))).then(()=>self.skipWaiting())))
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(n=>n.startsWith('photo-lab-')&&n!==VERSION).map(n=>caches.delete(n)))).then(()=>self.clients.claim())))
self.addEventListener('fetch',e=>{
 const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==location.origin)return
 const key=e.request.mode==='navigate'?'./':e.request
 e.respondWith(caches.open(VERSION).then(c=>c.match(key)).then(r=>r||fetch(e.request)))
})
