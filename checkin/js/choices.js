/* Page-styled choices: no native picker, no third-party dependency. */
(function(root){
 'use strict';
 let opened=null,serial=0;
 const signature=select=>JSON.stringify({id:select.id,options:[...select.options].map(o=>({value:o.value,label:o.textContent,disabled:o.disabled})),value:select.value,disabled:select.disabled,label:select.getAttribute('aria-label')});
 function close(focus=false){if(!opened)return;const {trigger,menu}=opened;trigger.setAttribute('aria-expanded','false');trigger.removeAttribute('aria-activedescendant');menu.remove();opened=null;if(focus&&trigger.isConnected)trigger.focus({preventScroll:true})}
 function position(){if(!opened)return;const {trigger,menu}=opened,r=trigger.getBoundingClientRect(),margin=12,width=Math.min(Math.max(r.width,190),innerWidth-margin*2),below=innerHeight-r.bottom-margin,above=r.top-margin,useAbove=below<180&&above>below,height=Math.max(60,Math.min(280,useAbove?above:below));menu.style.width=width+'px';menu.style.maxHeight=height+'px';menu.style.left=Math.max(margin,Math.min(r.left,innerWidth-width-margin))+'px';menu.style.top=(useAbove?Math.max(margin,r.top-Math.min(menu.scrollHeight,height)-6):r.bottom+6)+'px'}
 function enhance(container){
  for(const input of container.querySelectorAll('.choice-control input[id]')){const label=[...container.querySelectorAll('label')].find(l=>l.htmlFor===input.id);if(label)label.htmlFor=input.id+'-trigger'}
  container.querySelectorAll('select').forEach(select=>{
   const id=select.id||'page-choice-'+(++serial),options=[...select.options].map(o=>({value:o.value,label:o.textContent,disabled:o.disabled})),handler=select.onchange;
   const label=select.id?[...container.querySelectorAll('label')].find(x=>x.htmlFor===select.id):null;
   const wrapper=document.createElement('div');wrapper.className='choice-control';wrapper.dataset.choiceSignature=signature(select);
   const hidden=document.createElement('input');hidden.type='hidden';hidden.id=id;hidden.name=select.name;hidden.value=select.value;
   const trigger=document.createElement('button');trigger.type='button';trigger.id=id+'-trigger';trigger.className='choice-trigger';trigger.setAttribute('role','combobox');trigger.setAttribute('aria-haspopup','listbox');trigger.setAttribute('aria-expanded','false');trigger.setAttribute('aria-controls',id+'-options');trigger.setAttribute('aria-label',select.getAttribute('aria-label')||label?.textContent||'选择选项');trigger.disabled=select.disabled||!options.length;
   if(label)label.htmlFor=trigger.id;
   function refresh(){const option=options.find(x=>x.value===hidden.value);trigger.replaceChildren();const text=document.createElement('span');text.className='choice-value';text.textContent=option?.label||'暂无选项';const arrow=document.createElement('span');arrow.className='choice-arrow';arrow.setAttribute('aria-hidden','true');arrow.textContent='⌄';trigger.append(text,arrow)}
   function choose(index){const option=options[index];if(!option||option.disabled)return;const changed=hidden.value!==option.value;hidden.value=option.value;select.value=option.value;wrapper.dataset.choiceSignature=signature(select);refresh();close(true);if(changed&&handler){handler.call(select,new Event('change',{bubbles:true}));if(!trigger.isConnected)document.getElementById(trigger.id)?.focus({preventScroll:true})}}
   function highlight(index){if(!opened||opened.trigger!==trigger)return;opened.active=index;const elements=[...opened.menu.children];elements.forEach((el,i)=>el.classList.toggle('is-active',i===index));trigger.setAttribute('aria-activedescendant',elements[index]?.id||'');elements[index]?.scrollIntoView({block:'nearest'})}
   function show(){if(opened?.trigger===trigger){close();return}close();const menu=document.createElement('div');menu.id=id+'-options';menu.className='choice-menu';menu.setAttribute('role','listbox');menu.setAttribute('aria-label',trigger.getAttribute('aria-label'));const selected=Math.max(0,options.findIndex(o=>o.value===hidden.value));options.forEach((option,i)=>{const row=document.createElement('button');row.type='button';row.id=id+'-option-'+i;row.className='choice-option';row.dataset.value=option.value;row.tabIndex=-1;row.disabled=option.disabled;row.setAttribute('role','option');row.setAttribute('aria-selected',String(option.value===hidden.value));row.textContent=option.label;row.addEventListener('pointerdown',e=>e.preventDefault());row.addEventListener('click',()=>choose(i));menu.append(row)});(trigger.closest('dialog')||document.body).append(menu);opened={trigger,menu,active:selected};position();highlight(selected);trigger.setAttribute('aria-expanded','true')}
   trigger.addEventListener('click',show);
   let search='',searchAt=0;
   trigger.addEventListener('keydown',event=>{
    const key=event.key,isOpen=opened?.trigger===trigger;
    if(['ArrowDown','ArrowUp','Home','End','Enter',' '].includes(key)){
     event.preventDefault();if(!isOpen){show();return}
     if(key==='Enter'||key===' '){choose(opened.active);return}
     const enabled=options.map((o,i)=>o.disabled?-1:i).filter(i=>i>=0);let at=enabled.indexOf(opened.active);if(key==='Home')at=0;else if(key==='End')at=enabled.length-1;else at=(at+(key==='ArrowDown'?1:-1)+enabled.length)%enabled.length;highlight(enabled[at]);
    }else if(key==='Tab')close();
    else if(key.length===1&&!event.ctrlKey&&!event.metaKey){const now=Date.now();search=now-searchAt>700?key:search+key;searchAt=now;if(!isOpen)show();const match=options.findIndex(o=>!o.disabled&&o.label.toLocaleLowerCase().startsWith(search.toLocaleLowerCase()));if(match>=0)highlight(match)}
   });
   refresh();wrapper.append(hidden,trigger);select.replaceWith(wrapper);
  });
 }
 document.addEventListener('pointerdown',e=>{if(opened&&!opened.menu.contains(e.target)&&!opened.trigger.contains(e.target))close()});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&opened){e.preventDefault();e.stopPropagation();close(true)}},true);
 document.addEventListener('scroll',e=>{if(opened&&!opened.menu.contains(e.target))position()},true);
 window.addEventListener('resize',()=>close());
 root.PageChoices={enhance,close,signature,releaseWithin:element=>{if(opened&&element.contains(opened.trigger))close()}};
})(window);
