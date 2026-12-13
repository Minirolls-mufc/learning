/* Keyed DOM updates keep unchanged rows, focus and scroll containers alive. */
(function(root){
 'use strict';
 const previous=new WeakMap();
 const parts=new Set(['mobile-brand','page-content','page-heading','home-layout','home-main','home-aside','manage-scroll','filters','template-group','group-head','records-body','records-layout','calendar','day-detail','tabs','stats-filter','metric-grid','chart-card','recent-list','summary-card','week-card','little-note','soft-divider','celebrate','empty-state']);
 function key(node){
  if(node.nodeType!==1)return null;
  for(const name of ['id','data-task-id','data-template-id','data-category-id','data-record-id','data-view-part','data-date'])if(node.hasAttribute(name))return name+':'+node.getAttribute(name);
  const part=[...node.classList].find(name=>parts.has(name));return part?'part:'+part:null;
 }
 function sameType(a,b){return a.nodeType===b.nodeType&&(a.nodeType!==1||(a.localName===b.localName&&a.namespaceURI===b.namespaceURI))}
 function release(node){if(node.nodeType===1)root.PageChoices.releaseWithin(node)}
 function patch(old,fresh){
  if(old.nodeType===1&&old.classList.contains('choice-control')&&fresh.nodeType===1&&fresh.localName==='select'){
   if(old.dataset.choiceSignature===root.PageChoices.signature(fresh))return old;
   release(old);const copy=fresh.cloneNode(true);old.replaceWith(copy);return copy;
  }
  if(!sameType(old,fresh)){release(old);const copy=fresh.cloneNode(true);old.replaceWith(copy);return copy}
  if(old.nodeType!==1){if(old.nodeValue!==fresh.nodeValue)old.nodeValue=fresh.nodeValue;return old}
  for(const attr of [...old.attributes])if(!fresh.hasAttribute(attr.name))old.removeAttribute(attr.name);
  for(const attr of [...fresh.attributes])if(old.getAttribute(attr.name)!==attr.value)old.setAttribute(attr.name,attr.value);
  children(old,fresh);return old;
 }
 function children(parent,fresh){
  const old=[...parent.childNodes],used=new Set(),keyed=new Map(old.map(n=>[key(n),n]).filter(([k])=>k));let cursor=parent.firstChild;
  for(const next of [...fresh.childNodes]){
   let candidate;
   if(next.nodeType===1&&next.localName==='select'&&next.id)candidate=old.find(n=>n.nodeType===1&&n.classList.contains('choice-control')&&n.querySelector('input')?.id===next.id);
   else if(key(next))candidate=keyed.get(key(next));
   else candidate=old.find(n=>!used.has(n)&&!key(n)&&sameType(n,next));
   if(candidate&&used.has(candidate))candidate=null;
   let result;
   if(candidate){const atCursor=candidate===cursor;used.add(candidate);result=patch(candidate,next);if(atCursor)cursor=result}else result=next.cloneNode(true);
   if(result!==cursor)parent.insertBefore(result,cursor);cursor=result.nextSibling;
  }
  for(const node of old)if(!used.has(node)&&node.parentNode===parent){release(node);node.remove()}
 }
 function update(container,html){
  if(previous.get(container)===html)return false;
  const template=document.createElement('template');template.innerHTML=html;
  const old=container.querySelector('[data-view-key]'),fresh=template.content.querySelector('[data-view-key]');
  if(old&&fresh&&old.dataset.viewKey===fresh.dataset.viewKey)children(container,template.content);
  else{root.PageChoices.releaseWithin(container);container.replaceChildren(template.content.cloneNode(true))}
  previous.set(container,html);root.PageChoices.enhance(container);return true;
 }
 root.PageRenderer={update};
})(window);
