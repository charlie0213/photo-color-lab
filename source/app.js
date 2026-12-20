'use strict'
const $=s=>document.getElementById(s),all=s=>[...document.querySelectorAll(s)],copy=x=>JSON.parse(JSON.stringify(x))
const paths={
 undo:'M9 5 3 11l6 6M3 11h11a6 6 0 0 1 6 6v2',reset:'M3 4v6h6M4 9a9 9 0 1 1 0 7',
 plus:'M5 12h14M12 5v14',minus:'M5 12h14',out:'M12 15V3m-5 5 5-5 5 5M4 14v6h16v-6',
 split:'M12 2v20M8 5H3v14h5M16 5h5v14h-5',eye:'M2 12Q12-3 22 12 12 27 2 12M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
 grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
 edit:'M3 6h4m4 0h10M3 18h10m4 0h4M3 12h10m4 0h4M7 4v4m10 2v4m-4 2v4',
 save:'M6 3h12v18l-6-4-6 4z',heart:'M12 21 4 13C-3 5 7-1 12 6 17-1 27 5 20 13Z',
 stack:'M12 3 3 8l9 5 9-5-9-5ZM3 13l9 5 9-5M3 18l9 5 9-5'
}
const icon=k=>'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="'+paths[k]+'"/></svg>'
all('[data-i]').forEach(b=>b.innerHTML=icon(b.dataset.i))
function btn(label,fn,parent,cls=''){
 const b=document.createElement('button');b.textContent=label;b.onclick=fn;b.className=cls;parent.append(b);return b
}
function read(k){try{return JSON.parse(localStorage.getItem('ys1'+k))||[]}catch{return []}}
function write(k,v){try{localStorage.setItem('ys1'+k,JSON.stringify(v));return true}catch{toast('此瀏覽器無法永久儲存，僅本次有效。');return false}}
let mine=read('mine'),stars=read('stars'),cat='全部',state={p:blank(),name:'原色'},historyList=[],savedURL
let worker,ready=false,busy=false,seq=0,pending=false,drawing=false,details=false,tab='光線',localIndex=-1,histogram,colors=[],mask=false
let dims,baseName,zoom=1,dx=0,dy=0,split=false,pos=.5,press=false,toastTimer,demo,loadTimer
const P=()=>state.p,workerURL=URL.createObjectURL(new Blob([$('worker').textContent],{type:'text/javascript'}))
function toast(s,keep=false){
 clearTimeout(toastTimer);$('toast').textContent=s;$('toast').hidden=false
 if(!keep)toastTimer=setTimeout(()=>$('toast').hidden=true,3100)
}
function dialog(html){$('content').innerHTML=html;if(!$('modal').open)$('modal').showModal()}
function closeModal(){$('modal').close()}
function remember(){
 if(JSON.stringify(historyList.at(-1))!==JSON.stringify(state))historyList.push(copy(state))
 if(historyList.length>45)historyList.shift()
 $('undo').disabled=false
}
function apply(item){
 if(!ready||busy)return
 remember();state={name:item.name,p:copy(item.p)};localIndex=-1;mask=false;sync()
}
function sync(){
 $('undo').disabled=!historyList.length;$('current').textContent=state.name;$('mix').value=P().mix;$('amount').textContent=P().mix+'%'
 all('.look').forEach(b=>b.classList.toggle('active',b.title===state.name))
 if(details)panel()
 draw()
}
$('reset').onclick=()=>apply(library[0])
$('undo').onclick=()=>{
 if(!historyList.length||busy)return
 state=historyList.pop();localIndex=-1;mask=false;sync()
}
onkeydown=e=>{if(!busy&&(e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'&&!$('modal').open&&e.target.type!=='search'){e.preventDefault();$('undo').click()}}
function track(el,fn){
 let touched=false
 el.oninput=()=>{if(!touched){remember();touched=true}fn(+el.value);draw()}
 el.onchange=el.onblur=()=>touched=false
}
track($('mix'),v=>{P().mix=v;$('amount').textContent=v+'%'})
function draw(){
 seq++;pending=true
 if(!drawing&&ready&&!busy){
  pending=false;drawing=true;worker.postMessage({p:P(),id:seq,mask,index:localIndex})
 }
}
function paint(c,data,w,h){
 if(c.width!==w||c.height!==h){c.width=w;c.height=h}
 c.getContext('2d').putImageData(new ImageData(data,w,h),0,0)
}
function unlock(){document.querySelector('aside').inert=false;document.querySelector('main').inert=false;document.querySelector('header').inert=false}
function fail(msg){
 unlock()
 busy=false;clearTimeout(loadTimer);drawing=false;decoder?.terminate();decoder=null;job=null
 dialog('<h2>未能完成</h2><p id="reason"></p><p>請確認格式與檔案完整性。若記憶體不足，可關閉其他分頁，或在匯出時選縮小尺寸。</p><button class="outline" id="retry">知道了</button>')
 $('reason').textContent=msg;$('retry').onclick=closeModal;$('toast').hidden=true
}
function onResult({data:d}){
 if(d.error){if(d.failedLoad)ready=false;return fail(d.error)}
 if(d.portion)return chunk(d)
 if(d.status)return toast(d.status,true)
 if(d.ready){
  unlock()
  clearTimeout(loadTimer);dims=d;ready=true;busy=false;drawing=pending=mask=false
  paint($('original'),d.original,d.w,d.h);paint($('edited'),d.original,d.w,d.h);delete d.original
  $('size').textContent=d.W+' × '+d.H+'  ·  '+d.info
  zoom=1;dx=dy=0;split=false;place()
  state={name:'原色',p:blank()};historyList=[];localIndex=-1;colors=[];thumbs.clear()
  toggle(false);sync();grid();$('toast').hidden=true
 }else if(d.thumb){
  if(thumbs.has(d.thumb)){
   thumbs.set(d.thumb,d.data)
   all('.look').forEach(el=>{if(el.title===d.thumb)paint(el.firstChild,d.data,dims.tWidth,dims.tHeight)})
  }
 }else if(d.blob){
  busy=false;finish(d);if(pending)draw()
 }else{
  drawing=false
  if(d.id===seq){
   paint($('edited'),d.data,dims.w,dims.h)
   if(d.colors){colors=d.colors;histogram=d.hist;swatches();plotHist()}
  }
  if(pending)draw()
 }
}
const RAW_EXT=/\.(nef|nrw|cr2|cr3|crw|arw|sr2|srf|raf|dng|orf|rw2|pef|srw|rwl|3fr|iiq|x3f|raw)$/i
async function validate(file){
 if(!file.size||file.size>200*1024**2)throw Error('檔案為空或超過 200 MiB。')
 let a=new Uint8Array(await file.slice(0,1024*1024).arrayBuffer()),v=new DataView(a.buffer),raw=RAW_EXT.test(file.name)
 if(raw){
  // Support TIFF-based RAW (NEF/ARW/CR2/DNG/PEF/SRW/NRW/RWL/3FR/IIQ), ISO-BMFF (CR3), Fujifilm (RAF), Panasonic (RW2), Olympus (ORF), Sigma (X3F), Canon (CRW)
  let h0=a.length>=4?v.getUint32(0):0,h4=a.length>=8?v.getUint32(4):0
  let ok=[0x49492a00,0x4d4d002a,0x49492b00,0x4d4d002b,0x49495500,0x4949524f,0x49495253,0x464f5662,0x49491a00].includes(h0)
   ||h4===0x66747970 // CR3 ISO-BMFF ftyp
   ||(a.length>=15&&String.fromCharCode(...a.slice(0,8))==='FUJIFILM') // RAF
  if(!ok)throw Error('RAW 檔頭不符或格式損毀，請選用相機原始檔（NEF / CR2 / CR3 / ARW / RAF / DNG / ORF / RW2 等）。')
  return true
 }
 let w,h
 if(a[0]===137&&v.getUint32(0)===0x89504e47){
  w=v.getUint32(16);h=v.getUint32(20)
  for(let j=8;j+8<a.length;j+=v.getUint32(j)+12){
   let t=v.getUint32(j+4);if(t===0x6163544c)throw Error('請選擇靜態 PNG。');if(t===0x49444154)break
  }
 }else if(a[0]===255&&a[1]===216){
  for(let j=2;j+9<a.length;){
   if(a[j++]!==255)break
   while(a[j]===255)j++
   let t=a[j++];if([192,193,194].includes(t)){h=v.getUint16(j+3);w=v.getUint16(j+5);break}
   let n=v.getUint16(j);if(n<2)break;j+=n
  }
 }else throw Error('僅接受 JPG、PNG 或相機 RAW（NEF / CR2 / CR3 / ARW / RAF / DNG / ORF / RW2 等）。')
 if(!w||!h||w*h>105000000||Math.max(w,h)>16000)throw Error('無法辨識尺寸，或超過 1.05 億像素、長邊 16000 限制。')
 return false
}
async function load(file){
 if(!file||busy)return
 closeModal();busy=true;toast('讀取照片…',true)
 try{
  let raw=await validate(file)
  worker?.terminate();ready=false;document.querySelector('aside').inert=true;worker=new Worker(workerURL);worker.onmessage=onResult
  worker.onerror=e=>{ready=false;fail(e.message||'背景處理已停止，請重新選取照片或換用桌機。')}
  loadTimer=setTimeout(()=>{worker.terminate();fail('解碼逾時。')},90000)
  $('palette').replaceChildren();$('original').width=$('edited').width=1
  baseName=file.name.replace(/\.[^.]*$/,'')
  $('filename').textContent=file===demo?'示範照片  /  水巷日光':file.name
  $('size').textContent='讀取中'
  worker.onmessage=({data:d})=>{
   compat=d.compat
   worker.onmessage=onResult
   launch(file,raw).catch(e=>fail(e.message))
  }
  worker.postMessage({probe:true})
 }catch(e){fail(e.message)}
}
function start(data){
 demo=new File([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],'水巷日光.jpg',{type:'image/jpeg'})
 load(demo)
}
for(let id of ['file','photo','rawfile'])$(id).onchange=e=>{load(e.target.files[0]);e.target.value=''}
all('.open').forEach(b=>b.onclick=()=>{
 if(!matchMedia('(pointer:coarse)').matches)return $('file').click()
 dialog('<h2>選擇照片</h2><button class="primary" id="photos">照片圖庫 · JPG / PNG</button><button class="outline" id="files">瀏覽檔案 · 含各廠 RAW / DNG</button><p>支援 Nikon NEF、Canon CR2/CR3、Sony ARW、富士 RAF、Insta360 DNG 等。若系統隱藏 RAW，請用下方全部檔案。</p><button id="any">全部檔案</button>')
 $('photos').onclick=()=>$('photo').click();$('files').onclick=()=>$('file').click();$('any').onclick=()=>{$('rawfile').removeAttribute('accept');$('rawfile').click()}
})
ondragover=e=>{e.preventDefault();$('drop').hidden=false};ondragleave=e=>{if(!e.relatedTarget)$('drop').hidden=true}
ondrop=e=>{e.preventDefault();$('drop').hidden=true;let fs=[...e.dataTransfer.files];if(fs.length>1)openBatch(fs);else if(fs[0])load(fs[0])}
const thumbs=new Map()
const observer=new IntersectionObserver(entries=>entries.forEach(({target:t,isIntersecting})=>{
 if(!isIntersecting||!ready)return
 const k=t.title
 if(!thumbs.has(k)){thumbs.set(k,null);worker.postMessage({thumb:k,p:t.p})}
 else if(thumbs.get(k))paint(t.firstChild,thumbs.get(k),dims.tWidth,dims.tHeight)
 observer.unobserve(t)
}),{root:$('grid'),rootMargin:'130px'})
function category(s){cat=s;$('search').value='';grid()}
for(let s of ['全部',...series])btn(s,()=>category(s),$('cats'))
$('stars').onclick=()=>category(cat==='收藏'?'全部':'收藏')
$('mine').onclick=()=>category(cat==='我的'?'全部':'我的')
$('search').oninput=()=>{cat='全部';grid()}
function grid(){
 observer.disconnect()
 all('#cats button').forEach(b=>b.classList.toggle('active',b.textContent===cat))
 $('stars').classList.toggle('active',cat==='收藏');$('mine').classList.toggle('active',cat==='我的')
 let g=$('grid');g.replaceChildren();g.scrollTop=g.scrollLeft=0
 let items=[...library,...mine],q=$('search').value.trim().toLowerCase()
 for(let entry of items){
  let {name,cat:c,p}=entry
  if(cat==='收藏'?!stars.includes(name):cat!=='全部'&&c!==cat)continue
  if(!(name+c).toLowerCase().includes(q))continue
  let card=document.createElement('div');card.className='card';g.append(card)
  let b=btn(name,()=>apply(entry),card,'look'+(state.name===name?' active':''))
  b.title=name;b.p=p;b.prepend(document.createElement('canvas'));observer.observe(b)
  let fav=btn('',()=>{stars=stars.includes(name)?stars.filter(x=>x!==name):[...stars,name];write('stars',stars);fav.classList.toggle('liked',stars.includes(name));if(cat==='收藏')grid()},card,'fav'+(stars.includes(name)?' liked':''))
  fav.innerHTML=icon('heart');fav.setAttribute('aria-label','收藏 '+name)
  if(c==='我的')btn('×',()=>{if(confirm('移除此預設？')){mine=mine.filter(x=>x!==entry);write('mine',mine);stars=stars.filter(x=>x!==name);write('stars',stars);thumbs.delete(name);grid()}},card,'del')
 }
 if(!g.childElementCount)g.innerHTML='<p style="grid-column:1/-1">'+(cat==='收藏'?'點縮圖上的愛心加入收藏。':cat==='我的'?'調好後按「存預設」。':'查無符合的濾鏡。')+'</p>'
}
$('store').onclick=()=>{
 dialog('<h2>儲存我的預設</h2><p>在這個瀏覽器儲存所有參數、強度及選取的色域，不含照片。</p><input id="newName" maxlength="28" placeholder="預設名稱"><button class="primary" id="saveLook">儲存</button><p id="tip"></p>')
 $('newName').value=state.name.slice(0,22)+' · 私藏'
 $('saveLook').onclick=()=>{
  let name=$('newName').value.trim()
  if(!name||[...library,...mine].some(x=>x.name===name))return $('tip').textContent='請輸入未使用的名稱。'
  mine.unshift({name,p:copy(P()),cat:'我的'});let ok=write('mine',mine)
  state.name=name;toggle(false);category('我的');sync();closeModal();if(ok)toast('已存入「我的」')
 }
}
function place(){
 let area=$('viewport'),A=area.clientWidth,B=area.clientHeight
 if(!dims||!A||!B)return
 let {w,h}=dims,k=Math.min(A/w,B/h)*zoom
 w*=k;h*=k
 dx=Math.min(Math.max(0,(w-A)/2),Math.max(Math.min(0,(A-w)/2),dx))
 dy=Math.min(Math.max(0,(h-B)/2),Math.max(Math.min(0,(B-h)/2),dy))
 let left=(A-w)/2+dx
 Object.assign($('frame').style,{width:w+'px',height:h+'px',left:left+'px',top:((B-h)/2+dy)+'px'})
 $('zoom').textContent=Math.round(zoom*100)+'%'
 $('edited').style.clipPath=split?'inset(0 0 0 '+Math.min(100,Math.max(0,(pos*A-left)/w*100))+'%)':'none'
 $('original').style.visibility=press||split?'visible':'hidden'
 $('original').style.clipPath=press?'none':'inset(0 '+Math.min(100,Math.max(0,(1-(pos*A-left)/w)*100))+'% 0 0)'
 $('edited').style.visibility=press?'hidden':'visible';$('divider').hidden=!split||press;$('divider').style.left=pos*100+'%';$('tag').hidden=!press&&!split
 $('compare').classList.toggle('active',split)
}
new ResizeObserver(place).observe($('viewport'))
function scale(z){zoom=Math.max(1,Math.min(6,z));place()}
$('plus').onclick=()=>scale(zoom*1.4);$('minus').onclick=()=>scale(zoom/1.4);$('zoom').onclick=()=>scale(1)
$('compare').onclick=()=>{split=!split;pos=.5;place()}
function held(b,fn){
 b.oncontextmenu=e=>e.preventDefault();b.onpointerdown=e=>{b.setPointerCapture(e.pointerId);fn(true)}
 b.onlostpointercapture=b.onpointerup=b.onpointercancel=()=>fn(false)
 b.onkeydown=e=>{if(e.key===' '||e.key==='Enter')fn(true)};b.onkeyup=b.onblur=()=>fn(false)
}
held($('hold'),v=>{press=v;place()})
const area=$('viewport'),ptr=new Map()
let dragSplit=false
area.onwheel=e=>{e.preventDefault();scale(zoom*Math.exp(-e.deltaY*.002))}
area.onpointerdown=e=>{
 area.setPointerCapture(e.pointerId);ptr.set(e.pointerId,e)
 dragSplit=split&&(zoom===1||Math.abs(e.clientX-area.getBoundingClientRect().left-pos*area.clientWidth)<30)
 if(dragSplit)area.onpointermove(e)
}
function span(){let [a,b]=ptr.values();return Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY)||1}
area.onpointermove=e=>{
 let last=ptr.get(e.pointerId);if(!last)return
 if(ptr.size===2){let s=span();ptr.set(e.pointerId,e);return scale(zoom*span()/s)}
 if(dragSplit)pos=Math.max(.01,Math.min(.99,(e.clientX-area.getBoundingClientRect().left)/area.clientWidth))
 else{dx+=e.clientX-last.clientX;dy+=e.clientY-last.clientY}
 ptr.set(e.pointerId,e);place()
}
area.onlostpointercapture=area.onpointercancel=area.onpointerup=e=>ptr.delete(e.pointerId)
const hex=c=>'#'+c.map(x=>x.toString(16).padStart(2,'0')).join('').toUpperCase()
function swatches(){
 let el=$('palette');el.replaceChildren()
 colors.forEach(c=>{
  const b=btn(hex(c),()=>{
   
   localIndex=P().local.findIndex(l=>!l.h&&!l.l&&!l.s&&!l.power&&!l.fixed)
   let l=makeLayer(c)
   if(localIndex<0){
    if(P().local.length>=12)return toast('最多 12 個色域，請先移除一個。')
    localIndex=P().local.push(l)-1
   }else P().local[localIndex]=l
   tab='色卡';toggle(true)
  },el)
  b.style.background=hex(c);b.style.color=c[0]*.21+c[1]*.72+c[2]*.07>147?'#161718':'white'
  b.title='調整 '+hex(c)
 })
}
function toggle(v){
 details=v;$('advanced').hidden=!v;$('browse').hidden=v;document.querySelector('aside').classList.toggle('detail',v)
 $('library').classList.toggle('active',!v);$('advance').classList.toggle('active',v)
 if(v)panel()
}
$('library').onclick=()=>toggle(false);$('advance').onclick=()=>toggle(!details)
let root=$('controls'),color=1,wheel=0
function slider(name,obj,key,min=-100,max=100,on=()=>{}){
 let label=document.createElement('label');label.className='slider';root.append(label)
 label.innerHTML='<span>'+name+'</span><input aria-label="'+name+'" type="range" min="'+min+'" max="'+max+'"><output></output>'
 let input=label.children[1],out=label.lastChild
 let fmt=v=>key==='ev'?(v/100).toFixed(2):v
 input.value=obj[key];out.textContent=fmt(obj[key])
 track(input,v=>{obj[key]=v;out.textContent=fmt(v);on()})
 return ()=>{input.value=obj[key];out.textContent=fmt(obj[key])}
}
function row(){let div=document.createElement('div');div.className='row scroll';root.append(div);return div}
function hint(text){let p=document.createElement('p');p.textContent=text;root.append(p)}
function graph(id,w,h){
 let c=document.createElement('canvas');c.width=w;c.height=h;c.id=id;root.append(c);return c
}
function plotHist(){
 if(!$('hist')||!histogram)return
 let ctx=$('hist').getContext('2d'),max=Math.max(...histogram)||1
 ctx.clearRect(0,0,512,120);ctx.fillStyle='#e89b48'
 histogram.forEach((v,i)=>ctx.fillRect(i*2,120,2,-116*Math.sqrt(v/max)))
}
function point(e,c){let r=c.getBoundingClientRect();return [(e.clientX-r.left)/r.width,(e.clientY-r.top)/r.height]}
function touch(c,fn){
 c.onpointerdown=e=>{remember();c.setPointerCapture(e.pointerId);fn(...point(e,c),true);draw()}
 c.onpointermove=e=>{if(c.hasPointerCapture(e.pointerId)){fn(...point(e,c));draw()}}
}
function curveUI(p){
 let c=graph('curve',600,300),ctx=c.getContext('2d'),node=0
 function plot(){
  ctx.clearRect(0,0,600,300);ctx.strokeStyle='rgba(255,255,255,0.12)';ctx.lineWidth=2
  for(let i=0;i<5;i++){ctx.beginPath();ctx.moveTo(i*150,0);ctx.lineTo(i*150,300);ctx.moveTo(0,75*i);ctx.lineTo(600,i*75);ctx.stroke()}
  ctx.beginPath();ctx.strokeStyle='rgba(255,255,255,0.22)';ctx.moveTo(0,300);ctx.lineTo(600,0);ctx.stroke()
  let ys=p.curve.map((d,i)=>i/4+d/255)
  ctx.beginPath();ctx.strokeStyle=ctx.fillStyle='#f4ad61';ctx.lineWidth=4
  for(let x=0;x<=600;x++)ctx.lineTo(x,(1-spline(ys,x/600))*300)
  ctx.stroke()
  ys.forEach((y,i)=>{ctx.beginPath();ctx.arc(i*150,300-y*300,10,0,7);ctx.fill()})
 }
 let updates=['黑點','暗調','中間調','亮調','白點'].map((n,i)=>slider(n,p.curve,i,i===0?0:-60,i===4?0:60,plot))
 touch(c,(x,y,start)=>{if(start)node=clamp(Math.round(x*4),0,4);p.curve[node]=clamp(Math.round((1-y-node*.25)*255),node===0?0:-60,node===4?0:60);updates[node]();plot()})
 plot()
}
function wheelUI(p){
 let line=row();['陰影','中間調','高光'].forEach((n,i)=>btn(n,()=>{wheel=i;panel()},line,i===wheel?'active':''))
 let c=graph('wheel',320,320),ctx=c.getContext('2d'),a=p.wheels[wheel]
 function plot(){
  for(let i=0;i<360;i++){ctx.beginPath();ctx.moveTo(160,160);ctx.arc(160,160,148,i*Math.PI/180,(i+1.4)*Math.PI/180);ctx.fillStyle='hsl('+i+' 72% 64%)';ctx.fill()}
  let g=ctx.createRadialGradient(160,160,0,160,160,148);g.addColorStop(0,'#fff');g.addColorStop(1,'#fff0');ctx.fillStyle=g;ctx.fillRect(0,0,320,320)
  ctx.beginPath();ctx.arc(160+Math.cos(a[0]*Math.PI/180)*1.48*a[1],160+Math.sin(a[0]*Math.PI/180)*1.48*a[1],10,0,7);ctx.strokeStyle='#222';ctx.lineWidth=5;ctx.stroke()
 }
 let h=slider('色相',a,0,0,359,plot),s=slider('濃度',a,1,0,100,plot)
 touch(c,(x,y)=>{x-=.5;y-=.5;a[0]=(Math.round(Math.atan2(y,x)*180/Math.PI)+360)%360;a[1]=Math.min(100,Math.round(Math.hypot(x,y)*216));h();s();plot()});plot()
}
function makeLayer(c){return {rgb:c,h:0,s:0,l:0,range:45,target:c,power:0}}
function addFive(p){
 const b=btn('鎖定目前五色・自訂色票',()=>{
  if(colors.length!==5)return toast('尚未取得五色。')
  if(p.local.length>7)return toast('請先移除部分選色，保留五個位置。')
  remember()
  localIndex=p.local.length
  p.local.push(...colors.map(c=>({...makeLayer(c),fixed:true})))
  panel()
 },root,'outline')
 b.style.width='100%'
}
function localUI(p){
 if(!p.local.length){hint('點照片下方任一色塊微調，也可一次鎖定五個來源色。');addFive(p);return}
 if(localIndex<0||!p.local[localIndex])localIndex=p.local.length-1
 let l=p.local[localIndex],c=l.rgb
 if(p.local.length>1){let line=row();p.local.forEach((x,i)=>{let b=btn(String(i+1),()=>{localIndex=i;panel()},line,i===localIndex?'active':'');b.style.borderBottom='4px solid '+hex(x.rgb);if(i===localIndex)line.scrollLeft=b.offsetLeft-line.offsetLeft-60})}
 let bar=row();bar.innerHTML='<input aria-label="鎖定來源" readonly id="hex" value="'+hex(c)+'" style="border-left:22px solid '+hex(c)+'">'
 $('hex').onclick=()=>$('hex').select()
 btn('複製',async()=>{try{await navigator.clipboard.writeText(hex(c));toast('已複製 '+hex(c))}catch{$('hex').focus();$('hex').select();toast('色碼已選取，請長按或按 Ctrl+C 複製')}},bar,'outline')
 let maskBtn=btn('按住範圍',null,bar,'outline');maskBtn.id='mask'
 held(maskBtn,v=>{if(mask!==v){mask=v;draw()}})
 slider('色相',l,'h',-180,180);slider('飽和度',l,'s');slider('亮度',l,'l');slider('影響範圍',l,'range',1,100)
 let mapping=row()
 mapping.innerHTML='<label class="row">目標色 <input id="targetColor" type="color" value="'+hex(l.target||c)+'"></label>'
 let refreshPower=slider('映射強度',l,'power',0,100)
 let started=false
 $('targetColor').oninput=e=>{
  if(!started){remember();started=true}
  l.target=e.target.value.slice(1).match(/../g).map(x=>parseInt(x,16))
  if(!l.power)l.power=35
  refreshPower();draw()
 }
 $('targetColor').onchange=()=>started=false
 btn('重設此色',()=>{remember();p.local[localIndex]={...makeLayer(c),fixed:l.fixed};sync()},mapping,'outline')
 let line=row()
 btn('移除此色',()=>{remember();p.local.splice(localIndex,1);localIndex=-1;sync()},line,'outline')
 btn('完成',()=>toggle(false),line,'primary')
 hint('鎖定來源色，按色域調整，不辨識物件。近灰色主要調亮度。自訂色票可依序點選編號，設定各自的目標色與強度。')
 addFive(p)
}
for(let n of ['光線','白平衡','曲線','HSL','色輪','色卡','直方圖'])btn(n,()=>{tab=n;panel()},$('sub'))
function panel(){
 root.replaceChildren();root.scrollTop=0
 all('#sub button').forEach(b=>{b.classList.toggle('active',b.textContent===tab);if(b.textContent===tab)$('sub').scrollLeft=b.offsetLeft-$('sub').offsetLeft-80})
 let p=P()
 switch(tab){
  case '光線':
   slider('曝光 EV',p,'ev',-200,200);slider('亮度',p,'light');slider('對比',p,'contrast');slider('陰影',p,'shadow');slider('高光',p,'high');slider('飽和度',p,'sat');slider('顆粒',p,'grain',0,60);break
  case '白平衡':
   slider('色溫',p,'temp');slider('色偏',p,'tint');hint('色溫由冷至暖，色偏由綠至洋紅。NEF 以相機白平衡解碼，再微調 RGB。');break
  case '曲線':curveUI(p);break
  case 'HSL':{
   let bar=row()
   ;[...'紅橙黃綠青藍紫洋'].forEach((n,i)=>{
    let b=btn(n,()=>{color=i;panel()},bar,i===color?'active':'')
    b.innerHTML='<span style="background:hsl('+[0,30,60,120,182,220,270,322][i]+' 70% 52%)"></span>'+n
    if(i===color)bar.scrollLeft=b.offsetLeft-bar.offsetLeft-80
   })
   slider('色相',p.hsl,3*color,-60,60);slider('飽和度',p.hsl,3*color+1);slider('明度',p.hsl,3*color+2);break
  }
  case '色輪':wheelUI(p);break
  case '色卡':localUI(p);break
  case '直方圖':graph('hist',512,120);plotHist();hint('sRGB 預覽亮度分布，左暗右亮。縱軸使用平方根刻度。');break
 }
 if(tab!=='色卡')hint('強度控制整體風格與進階參數，色卡與顆粒獨立套用。')
}
all('.export').forEach(b=>b.onclick=()=>{
 if(!ready||busy)return toast(busy?'請先等候照片讀取或輸出完成。':'請重新選取照片。')
 dialog('<h2>匯出照片</h2><label>格式<select id="format"><option value="jpeg">JPG · 品質 96%</option><option value="png">PNG · 無損</option></select></label><label>尺寸<select id="resolution"><option value="0">完整尺寸 · '+dims.W+' × '+dims.H+'</option><option value="2560">長邊最多 2560 像素</option><option value="1440">長邊最多 1440 像素</option></select></label><label><input type="checkbox" id="withBar">另在下方加上五色色卡</label><p>8 位元 sRGB。大圖若遇記憶體不足，請自行選擇較小尺寸。</p><button id="go" class="primary">產生照片</button>')
 $('go').onclick=()=>{
  busy=true;closeModal();document.querySelector('main').inert=true;document.querySelector('header').inert=true;toast('準備輸出…',true)
  exportImage({format:$('format').value,max:+$('resolution').value,withBar:$('withBar').checked,p:P()})
 }
})
function finish({blob,x,y}){
 unlock()
 $('toast').hidden=true
 if(savedURL)URL.revokeObjectURL(savedURL)
 savedURL=URL.createObjectURL(blob)
 let name=baseName+'-PhotoLab.'+(blob.type==='image/png'?'png':'jpg')
 dialog('<h2>照片已備妥</h2><p>'+x+' × '+y+'  ·  '+(blob.size/1048576).toFixed(2)+' MiB</p><a id="download" class="primary">下載照片</a><button id="share" class="outline" hidden>分享或儲存影像</button><p>可繼續編輯原圖。關閉此視窗不會自動儲存。</p>')
 $('download').href=savedURL;$('download').download=name
 let data={files:[new File([blob],name,{type:blob.type})]}
 if(navigator.canShare?.(data)){$('share').hidden=false;$('share').onclick=()=>navigator.share(data).catch(()=>{})}
}

// Compatibility path for WebKit builds without worker OffscreenCanvas.
let compat=false,bitmap=null,job=null,decoder=null
function surface(x,y){
 const c=document.createElement('canvas');c.width=x;c.height=y
 const ctx=c.getContext('2d',{willReadFrequently:true})
 if(!ctx)throw Error('無法建立畫布。請改用縮小尺寸。')
 return ctx
}
function fitSize(x,y,max){
 let f=max?Math.min(1,max/Math.max(x,y)):1
 return [Math.max(1,Math.round(x*f)),Math.max(1,Math.round(y*f))]
}
function rasterPreview(file,max){
 bitmap=file
 const W=file.width,H=file.height,[w,h]=fitSize(W,H,max),[tw,th]=fitSize(w,h,166)
 let ctx=surface(w,h),t=surface(tw,th)
 ctx.imageSmoothingQuality='high';ctx.drawImage(file,0,0,w,h);t.drawImage(ctx.canvas,0,0,tw,th)
 const small=ctx.getImageData(0,0,w,h).data,thumb=t.getImageData(0,0,tw,th).data
 ctx.canvas.width=t.canvas.width=1
 worker.postMessage({compat:true,W,H,w,h,tw,th,small,thumb},[small.buffer,thumb.buffer])
}
function exportImage(opt){
 if(!compat)return worker.postMessage(opt)
 try{
  const [x,y]=fitSize(dims.W,dims.H,opt.max)
  let bh=opt.withBar?Math.max(1,Math.round(Math.min(x,y)*.12)):0
  let ctx=surface(x,y+bh)
  if(bitmap)ctx.drawImage(bitmap,0,0,x,y)
  job={ctx,x,y,bh,i:0,format:opt.format}
  worker.postMessage({begin:true,x,y,p:opt.p,withBar:opt.withBar})
 }catch(e){fail(e.message)}
}
function chunk(d){
 try{
  let {ctx,x,y,bh,i,format}=job
  if(d.colors)job.colors=d.colors
  if(d.pixels){
   ctx.putImageData(new ImageData(d.pixels,x,d.rows),0,i)
   i=job.i+=d.rows
   toast('輸出中 '+Math.round(100*i/y)+'%',true)
  }
  if(i<y){
   let rows=Math.min(128,y-i),data=bitmap?ctx.getImageData(0,i,x,rows).data:null
   worker.postMessage({slice:true,i,rows,data},data?[data.buffer]:[])
  }else{
   if(bh)job.colors.forEach((c,j)=>{ctx.fillStyle=hex(c);ctx.fillRect(Math.floor(j*x/5),y,Math.ceil(x/5)+1,bh)})
   if(format==='jpeg'){ctx.globalCompositeOperation='destination-over';ctx.fillStyle='white';ctx.fillRect(0,0,x,y+bh)}
   ctx.canvas.toBlob(blob=>{
    ctx.canvas.width=1;job=null
    if(blob?.size&&blob.type==='image/'+format)onResult({data:{blob,x,y:y+bh}})
    else fail('編碼失敗，請改選縮小尺寸。')
   },'image/'+format,.96)
  }
 }catch(e){fail(e.message||'請改選縮小尺寸。')}
}
async function launch(file,raw){
 const max=matchMedia('(max-width:800px)').matches?900:1480
 bitmap?.close();bitmap=null
 if(raw){
  decoder=new Worker(workerURL)
  decoder.onerror=worker.onerror
  decoder.onmessage=({data:d})=>{
   if(d.status)return toast(d.status,true)
   decoder.terminate();decoder=null
   if(d.error)return fail(d.error)
   worker.postMessage({decoded:true,...d,max},[d.full.buffer])
  }
  let payload=await file.arrayBuffer();decoder.postMessage({raw,file:payload,max},[payload])
 }else{
  let pic=await createImageBitmap(file,{imageOrientation:'from-image'})
  if(compat)rasterPreview(pic,max)
  else worker.postMessage({raw,file:pic,max},[pic])
 }
}

// Pure-JS Stored ZIP builder (CRC32 + UTF-8 filenames, zero external dependencies).
const crcTable=(()=>{let t=new Uint32Array(256);for(let i=0;i<256;i++){let c=i;for(let k=0;k<8;k++)c=(c&1)?(0xedb88320^(c>>>1)):(c>>>1);t[i]=c>>>0}return t})()
function crc32(bytes){let c=0xffffffff;for(let i=0;i<bytes.length;i++)c=crcTable[(c^bytes[i])&255]^(c>>>8);return (c^0xffffffff)>>>0}
function makeZip(entries){
 const enc=new TextEncoder(),parts=[],central=[];let offset=0
 for(let {name,data} of entries){
  let nb=enc.encode(name),crc=crc32(data),len=data.length
  let lh=new Uint8Array(30+nb.length),lv=new DataView(lh.buffer)
  lv.setUint32(0,0x04034b50,true);lv.setUint16(4,20,true);lv.setUint16(6,0x0800,true)
  lv.setUint32(14,crc,true);lv.setUint32(18,len,true);lv.setUint32(22,len,true);lv.setUint16(26,nb.length,true)
  lh.set(nb,30);parts.push(lh,data)
  let cd=new Uint8Array(46+nb.length),cv=new DataView(cd.buffer)
  cv.setUint32(0,0x02014b50,true);cv.setUint16(4,20,true);cv.setUint16(6,20,true);cv.setUint16(8,0x0800,true)
  cv.setUint32(16,crc,true);cv.setUint32(20,len,true);cv.setUint32(24,len,true);cv.setUint16(28,nb.length,true);cv.setUint32(42,offset,true)
  cd.set(nb,46);central.push(cd);offset+=lh.length+len
 }
 let cdSize=central.reduce((s,a)=>s+a.length,0),eocd=new Uint8Array(22),ev=new DataView(eocd.buffer)
 ev.setUint32(0,0x06054b50,true);ev.setUint16(8,entries.length,true);ev.setUint16(10,entries.length,true)
 ev.setUint32(12,cdSize,true);ev.setUint32(16,offset,true)
 return new Blob([...parts,...central,eocd],{type:'application/zip'})
}

// Batch photo processing queue (uses dedicated temporary Worker so current canvas stays untouched).
let batchQueue=[],batchRunning=false,batchCancel=false,batchWorker=null,batchZipURL=null
function uniqueName(used,base,ext){
 let n=base+'-PhotoLab.'+ext,k=2
 while(used.has(n)){n=base+'-PhotoLab('+k+').'+ext;k++}
 used.add(n);return n
}
function renderBatchList(){
 let box=$('bList');if(!box)return
 box.replaceChildren()
 if(!batchQueue.length){box.innerHTML='<p style="padding:10px;margin:0;text-align:center">尚未加入照片，請點上方「加入照片」或直接拖入多張檔案。</p>';return}
 batchQueue.forEach((it,idx)=>{
  let row=document.createElement('div');row.className='batch-item'
  let nm=document.createElement('span');nm.className='batch-name';nm.textContent=it.file.name;nm.title=it.file.name
  let st=document.createElement('span');st.className='batch-st'+(it.st==='ok'?' ok':it.st==='err'?' err':it.st==='run'?' run':'')
  st.textContent=it.msg||'等待中'
  row.append(nm,st)
  if(!batchRunning){
   let rm=btn('×',()=>{batchQueue.splice(idx,1);renderBatchList();updateBatchButtons()},row,'batch-rm')
   rm.setAttribute('aria-label','移除 '+it.file.name)
  }
  box.append(row)
 })
}
function updateBatchButtons(){
 if($('bCount'))$('bCount').textContent=batchQueue.length+' 張'
 if($('bStart'))$('bStart').disabled=!batchQueue.length||batchRunning
 if($('bClear'))$('bClear').disabled=!batchQueue.length||batchRunning
 if($('bAdd'))$('bAdd').disabled=batchRunning
}
function openBatch(initialFiles=[]){
 if(!ready||busy)return toast(busy?'請先等候目前作業完成。':'請先載入照片。')
 if(initialFiles.length)batchQueue=[...batchQueue,...initialFiles.map(f=>({file:f,st:'wait',msg:'等待中'}))]
 dialog('<h2>批量處理照片</h2>'+
  '<div class="batch-meta"><span>套用配方：<strong id="bRecipe"></strong></span><span>強度 '+P().mix+'% · <span id="bCount"></span></span></div>'+
  '<div class="batch-actions" style="margin-top:0"><button id="bAdd" class="outline">加入多張照片</button><button id="bClear" class="outline" style="flex:0 0 76px">清空</button></div>'+
  '<div id="bList" class="batch-list"></div>'+
  '<div class="batch-grid"><label>格式<select id="bFormat"><option value="jpeg">JPG · 96%</option><option value="png">PNG · 無損</option></select></label>'+
  '<label>尺寸<select id="bRes"><option value="0">完整尺寸</option><option value="2560">長邊 ≤ 2560</option><option value="1440">長邊 ≤ 1440</option></select></label></div>'+
  '<label style="font-size:12px;color:var(--muted)">匯出方式<select id="bMode"><option value="zip">打包成單一 ZIP 一次下載（推薦）</option><option value="each">逐張自動下載</option></select></label>'+
  '<label><input type="checkbox" id="bBar">另在下方加上五色色卡</label>'+
  '<div id="bProgWrap" hidden><div class="bprog"><div id="bBarFill"></div></div><p id="bStatus" style="margin:4px 0 8px"></p></div>'+
  '<div id="bDone" hidden></div>'+
  '<div class="batch-actions"><button id="bStart" class="primary">開始批量處理</button><button id="bStop" class="outline" hidden>取消</button></div>')
 $('bRecipe').textContent=state.name
 $('bAdd').onclick=()=>$('batchFiles').click()
 $('bClear').onclick=()=>{batchQueue=[];renderBatchList();updateBatchButtons()}
 $('bStart').onclick=()=>runBatch()
 $('bStop').onclick=()=>{batchCancel=true;batchWorker?.terminate();batchWorker=null;if($('bStatus'))$('bStatus').textContent='正在取消…'}
 renderBatchList();updateBatchButtons()
}
$('batchFiles').onchange=e=>{
 let fs=[...e.target.files];e.target.value=''
 if(!fs.length)return
 if(!$('modal').open||!$('bList'))openBatch(fs)
 else{batchQueue.push(...fs.map(f=>({file:f,st:'wait',msg:'等待中'})));renderBatchList();updateBatchButtons()}
}
all('.batchBtn').forEach(b=>b.onclick=()=>openBatch())
$('modal').addEventListener('close',()=>{if(batchRunning){batchCancel=true;batchWorker?.terminate();batchWorker=null;batchRunning=false}})
function processOneBatchFile(file,opt,onProgress){
 return new Promise(async(resolve,reject)=>{
  let w=null,dec=null,bmp=null
  const cleanup=()=>{w?.terminate();dec?.terminate();bmp?.close();w=dec=bmp=null}
  try{
   let raw=await validate(file)
   if(batchCancel)return reject(Error('已取消'))
   w=new Worker(workerURL);batchWorker=w
   let isCompat=false,dimsB=null,compatJob=null
   w.onerror=e=>{cleanup();reject(Error(e.message||'背景處理異常'))}
   w.onmessage=async({data:d})=>{
    try{
     if(batchCancel){cleanup();return reject(Error('已取消'))}
     if(d.error){cleanup();return reject(Error(d.error))}
     if('compat' in d){
      isCompat=d.compat
      if(raw){
       onProgress('解碼 RAW 感光資料…')
       dec=new Worker(workerURL)
       dec.onerror=e=>{cleanup();reject(Error(e.message||'RAW 解碼失敗'))}
       dec.onmessage=({data:rd})=>{
        if(rd.status)return onProgress(rd.status)
        dec?.terminate();dec=null
        if(rd.error){cleanup();return reject(Error(rd.error))}
        w.postMessage({decoded:true,...rd,max:900},[rd.full.buffer])
       }
       let buf=await file.arrayBuffer();dec.postMessage({raw:true,file:buf,max:900},[buf])
      }else{
       bmp=await createImageBitmap(file,{imageOrientation:'from-image'})
       if(isCompat){
        const W=bmp.width,H=bmp.height,[sw,sh]=fitSize(W,H,900),[tw,th]=fitSize(sw,sh,166)
        let c1=surface(sw,sh),c2=surface(tw,th)
        c1.imageSmoothingQuality='high';c1.drawImage(bmp,0,0,sw,sh);c2.drawImage(c1.canvas,0,0,tw,th)
        let small=c1.getImageData(0,0,sw,sh).data,thumb=c2.getImageData(0,0,tw,th).data
        c1.canvas.width=c2.canvas.width=1
        w.postMessage({compat:true,W,H,w:sw,h:sh,tw,th,small,thumb},[small.buffer,thumb.buffer])
       }else{
        w.postMessage({raw:false,file:bmp,max:900},[bmp]);bmp=null
       }
      }
     }else if(d.ready){
      dimsB=d
      if(!isCompat){
       w.postMessage({p:opt.p,max:opt.max,format:opt.format,withBar:opt.withBar})
      }else{
       const [x,y]=fitSize(d.W,d.H,opt.max),bh=opt.withBar?Math.max(1,Math.round(Math.min(x,y)*.12)):0
       let ctx=surface(x,y+bh);if(bmp)ctx.drawImage(bmp,0,0,x,y)
       compatJob={ctx,x,y,bh,i:0,colors:[]}
       w.postMessage({begin:true,x,y,p:opt.p,withBar:opt.withBar})
      }
     }else if(d.portion&&compatJob){
      let j=compatJob
      if(d.colors)j.colors=d.colors
      if(d.pixels){j.ctx.putImageData(new ImageData(d.pixels,j.x,d.rows),0,j.i);j.i+=d.rows;onProgress('輸出 '+Math.round(100*j.i/j.y)+'%')}
      if(j.i<j.y){
       let rows=Math.min(128,j.y-j.i),data=bmp?j.ctx.getImageData(0,j.i,j.x,rows).data:null
       w.postMessage({slice:true,i:j.i,rows,data},data?[data.buffer]:[])
      }else{
       if(j.bh)j.colors.forEach((c,idx)=>{j.ctx.fillStyle=hex(c);j.ctx.fillRect(Math.floor(idx*j.x/5),j.y,Math.ceil(j.x/5)+1,j.bh)})
       if(opt.format==='jpeg'){j.ctx.globalCompositeOperation='destination-over';j.ctx.fillStyle='white';j.ctx.fillRect(0,0,j.x,j.y+j.bh)}
       j.ctx.canvas.toBlob(blob=>{
        j.ctx.canvas.width=1;cleanup()
        if(blob?.size)resolve(blob);else reject(Error('編碼失敗'))
       },'image/'+opt.format,.96)
      }
     }else if(d.status){
      onProgress(d.status)
     }else if(d.blob){
      cleanup();resolve(d.blob)
     }
    }catch(err){cleanup();reject(err)}
   }
   w.postMessage({probe:true})
  }catch(err){cleanup();reject(err)}
 })
}
async function runBatch(){
 if(!batchQueue.length||batchRunning)return
 batchRunning=true;batchCancel=false
 const opt={format:$('bFormat').value,max:+$('bRes').value,withBar:$('bBar').checked,mode:$('bMode').value,p:copy(P())}
 const ext=opt.format==='png'?'png':'jpg',used=new Set(),entries=[]
 let ok=0,err=0
 $('bProgWrap').hidden=false;$('bDone').hidden=true;$('bStop').hidden=false
 updateBatchButtons()
 batchQueue.forEach(it=>{it.st='wait';it.msg='等待中'});renderBatchList()
 for(let i=0;i<batchQueue.length;i++){
  if(batchCancel)break
  let it=batchQueue[i];it.st='run';it.msg='處理中…';renderBatchList()
  $('bStatus').textContent='正在處理 '+(i+1)+' / '+batchQueue.length+'：'+it.file.name
  $('bBarFill').style.width=Math.round((i/batchQueue.length)*100)+'%'
  try{
   let blob=await processOneBatchFile(it.file,opt,s=>{if($('bStatus'))$('bStatus').textContent='('+(i+1)+'/'+batchQueue.length+') '+it.file.name+' · '+s})
   let outName=uniqueName(used,it.file.name.replace(/\.[^.]*$/,''),ext)
   if(opt.mode==='zip'){
    entries.push({name:outName,data:new Uint8Array(await blob.arrayBuffer())})
   }else{
    let u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download=outName;a.click()
    setTimeout(()=>URL.revokeObjectURL(u),4000)
   }
   it.st='ok';it.msg='完成';ok++
  }catch(e){
   it.st='err';it.msg=batchCancel?'已取消':'失敗';err++
   if(batchCancel)break
  }
  renderBatchList()
 }
 batchRunning=false;batchWorker=null;$('bStop').hidden=true
 $('bBarFill').style.width=batchCancel?'0%':'100%'
 $('bStatus').textContent=(batchCancel?'已取消 · ':'批量完成 · ')+'成功 '+ok+' 張'+(err?'，失敗／略過 '+err+' 張':'')
 if(opt.mode==='zip'&&entries.length){
  if(batchZipURL)URL.revokeObjectURL(batchZipURL)
  let zipBlob=makeZip(entries);batchZipURL=URL.createObjectURL(zipBlob)
  let ts=new Date().toISOString().slice(0,16).replace(/[-:T]/g,'')
  let zipName='PhotoLab-Batch-'+ts+'.zip'
  $('bDone').hidden=false
  $('bDone').innerHTML='<div class="batch-actions"><a id="bDl" class="primary">下載 ZIP（'+entries.length+' 張 · '+(zipBlob.size/1048576).toFixed(2)+' MiB）</a><button id="bShare" class="outline" hidden>分享</button></div>'
  $('bDl').href=batchZipURL;$('bDl').download=zipName
  let shareData={files:[new File([zipBlob],zipName,{type:'application/zip'})]}
  if(navigator.canShare?.(shareData)){$('bShare').hidden=false;$('bShare').onclick=()=>navigator.share(shareData).catch(()=>{})}
 }
 updateBatchButtons()
}
