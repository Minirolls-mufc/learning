/* App code changes by release; immutable artwork is reused across releases. */
const APP_CACHE = 'romeo-checkin-app-20261213-v11';
const IMAGE_CACHE = 'romeo-checkin-images-v1';
const CORE = ['index.html','styles.css?v=20261213-v11','js/store.js?v=20261213-v11','js/sync.js?v=20261213-v11','js/app.js?v=20261213-v11','js/task-icons.js?v=20261213-v11','js/choices.js?v=20261213-v11','js/page-renderer.js?v=20261213-v11','js/scroll-state.js?v=20261213-v11','js/date-picker.js?v=20261213-v11','manifest.webmanifest'];
const IMAGES = ["assets/optimized/soft-3d-icons.c29b1f7d0339.webp", "assets/optimized/soft-3d-companion.92973641ab13.webp", "assets/optimized/category-icons-3d.c320f0bcd600.webp", "assets/optimized/task-icons-3d-v2.94b60a591a17.webp", "assets/icons/apple-touch-icon.png", "assets/icons/icon-192.png", "assets/icons/icon-512.png", "assets/icons/favicon-32.png", "assets/optimized/tablet-3d.391eb512a885.webp", "assets/optimized/math-textbook-3d.de23d30fa9b9.webp"];
const imageUrls = new Set(IMAGES.map(path=>new URL(path,self.location.href).href));
const pendingImages = new Map();
let warming;
function cacheImage(url,request) {
  if(pendingImages.has(url))return pendingImages.get(url);
  const operation=(async()=>{
    const cache=await caches.open(IMAGE_CACHE);
    if(await cache.match(url))return;
    // Image filenames contain content hashes; reuse the HTTP cache on first install too.
    let response=await fetch(request||url,{cache:'force-cache',...(request?{}:{priority:'low'})});
    // A temporary 5xx response may remain in the HTTP cache; retry it from the network.
    if(!response.ok)response=await fetch(request||url,{cache:'reload',...(request?{}:{priority:'low'})});
    if(!response.ok)throw new Error('Artwork unavailable');
    await cache.put(url,response);
  })().finally(()=>pendingImages.delete(url));
  pendingImages.set(url,operation);return operation;
}
function warmImages() {
  if(!warming)warming=Promise.allSettled(IMAGES.map(path=>cacheImage(new URL(path,self.location.href).href))).finally(()=>{warming=null});
  return warming;
}
self.addEventListener('install',event=>{
  // A slow decorative image must not prevent the app shell from becoming available offline.
  event.waitUntil(caches.open(APP_CACHE).then(cache=>cache.addAll(CORE)).then(()=>self.skipWaiting()));
});
self.addEventListener('activate',event=>{
  event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith('romeo-checkin-')&&key!==APP_CACHE&&key!==IMAGE_CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim()));
});
self.addEventListener('message',event=>{
  if(event.data?.type==='WARM_IMAGES')event.waitUntil(warmImages().then(results=>event.ports[0]?.postMessage({ok:results.every(result=>result.status==='fulfilled')})));
});
self.addEventListener('fetch',event=>{
  const url=new URL(event.request.url);
  if(event.request.method!=='GET'||url.origin!==self.location.origin||!url.pathname.startsWith(new URL('./',self.location.href).pathname))return;
  if(event.request.mode==='navigate'){
    event.respondWith(fetch(event.request).then(response=>{
      if(response.ok){const copy=response.clone();event.waitUntil(caches.open(APP_CACHE).then(cache=>cache.put('index.html',copy)))}
      return response;
    }).catch(()=>caches.open(APP_CACHE).then(cache=>cache.match('index.html'))));
  }else if(imageUrls.has(url.href)){
    event.respondWith(cacheImage(url.href,event.request).then(()=>caches.open(IMAGE_CACHE)).then(cache=>cache.match(url.href)));
  }else event.respondWith(caches.open(APP_CACHE).then(cache=>cache.match(event.request)).then(cached=>cached||fetch(event.request)));
});
