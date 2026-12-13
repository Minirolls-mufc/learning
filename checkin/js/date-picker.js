/* Page-styled calendar for completion dates; native browser date UI is not used. */
(function(root){
 'use strict';
 let current=null;
 const pad=n=>String(n).padStart(2,'0');
 function shift(month,delta){const d=new Date(month+'-01T12:00:00Z');d.setUTCMonth(d.getUTCMonth()+delta);return String(d.getUTCFullYear()).padStart(4,'0')+'-'+pad(d.getUTCMonth()+1)}
 function close(focus=false){if(!current)return;const {input,trigger,panel}=current;trigger.setAttribute('aria-expanded','false');panel.remove();current=null;if(focus&&input.isConnected)input.focus({preventScroll:true})}
 function position(){if(!current)return;const {trigger,panel}=current,r=trigger.parentElement.getBoundingClientRect(),view=root.visualViewport,topEdge=view?.offsetTop||0,leftEdge=view?.offsetLeft||0,heightSpace=view?.height||innerHeight,widthSpace=view?.width||innerWidth;const width=Math.min(310,widthSpace-24);panel.style.width=width+'px';panel.style.maxHeight=(heightSpace-24)+'px';const height=Math.min(panel.scrollHeight,heightSpace-24);let top=r.bottom+6;if(top+height>topEdge+heightSpace-12)top=r.top-height-6;panel.style.top=Math.max(topEdge+12,Math.min(top,topEdge+heightSpace-height-12))+'px';panel.style.left=Math.max(leftEdge+12,Math.min(r.left,leftEdge+widthSpace-width-12))+'px'}
 function draw(){
  if(!current)return;const {panel,input,max,month}=current;
  const first=new Date(month+'-01T12:00:00Z'),offset=(first.getUTCDay()+6)%7,last=new Date(first);last.setUTCMonth(last.getUTCMonth()+1);last.setUTCDate(0);
  panel.innerHTML=`<div class="date-menu-head"><button type="button" data-month="-1" aria-label="日期选择器上个月" ${month<='0001-01'?'disabled':''}>‹</button><strong>${Number(month.slice(0,4))} 年 ${Number(month.slice(5))} 月</strong><button type="button" data-month="1" aria-label="日期选择器下个月" ${shift(month,1)>max.slice(0,7)?'disabled':''}>›</button><button type="button" data-close aria-label="关闭日期选择器">×</button></div><div class="date-week">${[...'一二三四五六日'].map(d=>`<span>${d}</span>`).join('')}</div><div class="date-days">${'<span></span>'.repeat(offset)}${Array.from({length:last.getUTCDate()},(_,i)=>{const value=month+'-'+pad(i+1);return `<button type="button" data-day="${value}" aria-label="${Number(month.slice(0,4))}年${Number(month.slice(5))}月${i+1}日" aria-pressed="${value===input.value}" ${value>max?'disabled':''}>${i+1}</button>`}).join('')}</div><div class="date-menu-foot"><button type="button" data-day="${max}">今天</button><span>选择今天或之前的日期</span></div>`;
  position();
 }
 function enhance(container){
  for(const input of container.querySelectorAll('input[data-date-picker]')){
   const trigger=container.querySelector('[data-date-trigger="'+input.id+'"]');if(!trigger||trigger.dataset.ready)continue;trigger.dataset.ready='true';
   input.addEventListener('input',()=>{input.setCustomValidity('');if(/^\d{8}$/.test(input.value))input.value=input.value.slice(0,4)+'-'+input.value.slice(4,6)+'-'+input.value.slice(6)})
   trigger.addEventListener('click',()=>{
    if(current?.input===input){close(true);return}close();root.PageChoices?.close();
    const max=input.dataset.maxDate,panel=document.createElement('div');panel.className='date-menu';panel.setAttribute('role','dialog');panel.setAttribute('aria-label','选择完成日期');
    current={input,trigger,panel,max,month:(root.CheckinStore.validDate(input.value)&&input.value<=max?input.value:max).slice(0,7)};
    (input.closest('dialog')||document.body).append(panel);trigger.setAttribute('aria-expanded','true');
    panel.addEventListener('click',event=>{
     const button=event.target.closest('button');if(!button||button.disabled)return;
     if(button.hasAttribute('data-close')){close(true);return}
     if(button.dataset.month){current.month=shift(current.month,Number(button.dataset.month));draw();return}
     if(button.dataset.day){input.value=button.dataset.day;input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));close(true)}
    });draw();
   });
  }
 }
 document.addEventListener('pointerdown',e=>{if(current&&!current.panel.contains(e.target)&&!current.trigger.parentElement.contains(e.target))close()});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&current){e.preventDefault();e.stopPropagation();close(true)}},true);
 document.addEventListener('scroll',e=>{if(current&&!current.panel.contains(e.target))position()},true);
 window.addEventListener('resize',position);root.visualViewport?.addEventListener('resize',position);root.visualViewport?.addEventListener('scroll',position);
 root.PageDates={enhance,close};
})(window);
