/* Preserve list context across DOM replacement, without changing task data. */
(function(root){
 'use strict';
 const selector='.home-main,.home-aside,.manage-scroll,.records-body,.day-detail,.chart-scroll';
 const memory=new Map();
 function capture(container){
  const page=container.querySelector('[data-view-key]');if(!page)return null;
  const snapshot={key:page.dataset.viewKey,regions:[]};
  for(const region of page.querySelectorAll(selector)){
   const box=region.getBoundingClientRect(),anchors=[];
   for(const el of region.querySelectorAll('[data-scroll-key]')){
    if(el.closest(selector)!==region)continue;
    const r=el.getBoundingClientRect();if(r.bottom>box.top&&r.top<box.bottom){anchors.push({key:el.dataset.scrollKey,offset:r.top-box.top});if(anchors.length===8)break}
   }
   snapshot.regions.push({kind:[...region.classList].find(cls=>selector.split(',').includes('.'+cls)),top:region.scrollTop,left:region.scrollLeft,anchors});
  }
  memory.set(snapshot.key,snapshot);return snapshot;
 }
 function restore(container,snapshot){
  const page=container.querySelector('[data-view-key]');if(!page)return;
  snapshot=snapshot||memory.get(page.dataset.viewKey);if(!snapshot||snapshot.key!==page.dataset.viewKey)return;
  for(const saved of snapshot.regions){
   const region=page.querySelector('.'+saved.kind);if(!region)continue;
   region.scrollTop=saved.top;region.scrollLeft=saved.left;
   const candidates=[...region.querySelectorAll('[data-scroll-key]')];
   for(const anchor of saved.anchors){
    const el=candidates.find(node=>node.dataset.scrollKey===anchor.key);if(!el)continue;
    region.scrollTop+=el.getBoundingClientRect().top-region.getBoundingClientRect().top-anchor.offset;break;
   }
  }
 }
 root.PageScroll={capture,restore};
})(window);
