const CACHE = 'romeo-checkin-20261212-v5';
const FILES = ['./','index.html','styles.css?v=20261212-v5','js/store.js?v=20261212-v5','js/sync.js?v=20261212-v5','js/app.js?v=20261212-v5','js/task-icons.js?v=20261212-v5','js/choices.js?v=20261212-v5','manifest.webmanifest','assets/soft-3d-icons.png','assets/soft-3d-companion.png','assets/category-icons-3d.png','assets/task-icons-3d-v2.png','assets/icons/apple-touch-icon.png','assets/icons/icon-192.png','assets/icons/icon-512.png','assets/icons/favicon-32.png'];
self.addEventListener('install', event => {event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(FILES)).then(()=>self.skipWaiting()))});
self.addEventListener('activate', event => {event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith('romeo-checkin-')&&key!==CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch', event => {
  const url=new URL(event.request.url);
  if(event.request.method!=='GET'||url.origin!==self.location.origin||!url.pathname.startsWith(new URL('./',self.location.href).pathname))return;
  if(event.request.mode==='navigate'){
    event.respondWith(fetch(event.request).then(response=>{if(response.ok){const copy=response.clone();caches.open(CACHE).then(cache=>cache.put('index.html',copy))}return response}).catch(()=>caches.match('index.html')));
  }else event.respondWith(caches.match(event.request).then(cached=>cached||fetch(event.request)));
});
