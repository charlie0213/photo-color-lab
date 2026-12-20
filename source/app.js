'use strict'
const $=s=>document.getElementById(s),all=s=>[...document.querySelectorAll(s)],copy=x=>JSON.parse(JSON.stringify(x))
const paths={
 undo:'M9 5 3 11l6 6M3 11h11a6 6 0 0 1 6 6v2',reset:'M3 4v6h6M4 9a9 9 0 1 1 0 7',
 plus:'M5 12h14M12 5v14',minus:'M5 12h14',out:'M12 15V3m-5 5 5-5 5 5M4 14v6h16v-6',
 split:'M12 2v20M8 5H3v14h5M16 5h5v14h-5',eye:'M2 12Q12-3 22 12 12 27 2 12M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
 grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
 edit:'M3 6h4m4 0h10M3 18h10m4 0h4M3 12h10m4 0h4M7 4v4m10 2v4m-4 2v4',
 save:'M6 3h12v18l-6-4-6 4z',heart:'M12 21 4 13C-3 5 7-1 12 6 17-1 27 5 20 13Z',
 stack:'M12 3 3 8l9 5 9-5-9-5ZM3 13l9 5 9-5M3 18l9 5 9-5',
 gridline:'M3 9h18M3 15h18M9 3v18M15 3v18M3 3h18v18H3z',
 warn:'M12 3 2 20h20L12 3Zm0 6v5m0 3h.01',
 sun:'M12 3v2m0 14v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M3 12h2m14 0h2M4.9 19.1l1.4-1.4m11.4-11.4 1.4-1.4M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z',
 palette:'M12 3a9 9 0 0 0 0 18h1.5a2.5 2.5 0 0 0 0-5H12a2 2 0 0 1 0-4h6a3 3 0 0 0 3-3 6 6 0 0 0-9-6Z',
 spark:'M12 3 14.2 9.8 21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2L12 3Z',
 layers:'M12 3 3 8l9 5 9-5-9-5ZM3 13l9 5 9-5M3 18l9 5 9-5',
 crop:'M6 2v14a2 2 0 0 0 2 2h14M18 22V8a2 2 0 0 0-2-2H2',
 sidebar:'M3 4h18v16H3zM9 4v16'
}
const icon=k=>'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="'+paths[k]+'"/></svg>'
all('[data-i]').forEach(b=>b.innerHTML=icon(b.dataset.i))
function btn(label,fn,parent,cls=''){
 const b=document.createElement('button');b.textContent=label;b.onclick=fn;b.className=cls;parent.append(b);return b
}
function read(k){try{return JSON.parse(localStorage.getItem('ys1'+k))||[]}catch{return []}}
function write(k,v){try{localStorage.setItem('ys1'+k,JSON.stringify(v));return true}catch{toast('此瀏覽器無法永久儲存，僅本次有效。');return false}}
let mine=read('mine'),stars=read('stars'),cat='全部',state={p:blank(),name:'原色'},historyList=[],savedURL
let roll=[],rollIndex=-1,pendingRollItem=null,copiedRecipe=null,currentExif=null,batchAppendMode=false,rollIdSeq=1
let worker,ready=false,busy=false,seq=0,pending=false,drawing=false,ws='light',mobView='looks',localIndex=-1,maskIndex=-1,maskShow=-1,clipWarn=false,gridMode=0,histogram,colors=[],mask=false
let dims,baseName,zoom=1,dx=0,dy=0,split=false,pos=.5,press=false,toastTimer,demo,loadTimer,frameBox={left:0,top:0,w:1,h:1}
function normalizeP(raw){
 let b=blank(),r=copy(raw||{})
 let out=Object.assign(b,r)
 out.crop=Object.assign(b.crop,r.crop||{})
 out.masks=Array.isArray(r.masks)?r.masks:[]
 out.local=Array.isArray(r.local)?r.local:[]
 return out
}
// Pure-JS bounds-checked EXIF parser for JPEG (APP1) and PNG (eXIf), supporting Little- & Big-Endian TIFF.
function parseExifBuffer(buf){
 if(!buf||buf.byteLength<12)return null
 const a=new Uint8Array(buf),v=new DataView(buf)
 let tiff=-1
 if(a[0]===0xFF&&a[1]===0xD8){
  let j=2
  while(j+4<=a.length){
   if(a[j]!==0xFF)break
   while(j<a.length&&a[j]===0xFF)j++
   if(j>=a.length)break
   let marker=a[j++]
   if(marker===0xDA||marker===0xD9)break
   if(j+2>a.length)break
   let len=v.getUint16(j,false)
   if(len<2||j+len>a.length)break
   if(marker===0xE1&&len>=8&&a[j+2]===0x45&&a[j+3]===0x78&&a[j+4]===0x69&&a[j+5]===0x66&&a[j+6]===0&&a[j+7]===0){
    tiff=j+8;break
   }
   j+=len
  }
 }else if(a[0]===0x89&&a[1]===0x50&&a[2]===0x4E&&a[3]===0x47){
  let j=8
  while(j+8<=a.length){
   let len=v.getUint32(j,false),type=v.getUint32(j+4,false)
   if(j+12+len>a.length)break
   if(type===0x65584966){tiff=j+8;break}
   if(type===0x49454E44)break
   j+=len+12
  }
 }
 if(tiff<0||tiff+8>a.length)return null
 const order=v.getUint16(tiff,false)
 if(order!==0x4949&&order!==0x4D4D)return null
 const le=order===0x4949
 if(v.getUint16(tiff+2,le)!==42)return null
 const ifd0Off=v.getUint32(tiff+4,le)
 const readAscii=(off,cnt)=>{
  if(off<0||off+cnt>a.length)return ''
  let s=''
  for(let i=0;i<cnt;i++){
   let ch=a[off+i];if(!ch)break
   s+=String.fromCharCode(ch)
  }
  return s.trim()
 }
 const readRat=(off)=>{
  if(off<0||off+8>a.length)return 0
  let num=v.getUint32(off,le),den=v.getUint32(off+4,le)
  return den?num/den:0
 }
 const readIfd=(relOff)=>{
  const map={}
  const off=tiff+relOff
  if(relOff<=0||off+2>a.length)return map
  const cnt=v.getUint16(off,le)
  for(let i=0;i<cnt;i++){
   const e=off+2+i*12
   if(e+12>a.length)break
   const tag=v.getUint16(e,le),type=v.getUint16(e+2,le),num=v.getUint32(e+4,le)
   const valOff=e+8
   const byteLen=(type===1||type===2||type===7)?num:(type===3?num*2:(type===4||type===9?num*4:(type===5||type===10?num*8:0)))
   const dataPos=byteLen<=4?valOff:tiff+v.getUint32(valOff,le)
   if(type===2)map[tag]=readAscii(dataPos,num)
   else if(type===3)map[tag]=dataPos+2<=a.length?v.getUint16(dataPos,le):0
   else if(type===4)map[tag]=dataPos+4<=a.length?v.getUint32(dataPos,le):0
   else if(type===5){
    if(num===1)map[tag]=readRat(dataPos)
    else{
     const arr=[]
     for(let k=0;k<Math.min(num,4);k++)arr.push(readRat(dataPos+k*8))
     map[tag]=arr
    }
   }
  }
  return map
 }
 const ifd0=readIfd(ifd0Off)
 const exifPtr=ifd0[0x8769]||0
 const sub=exifPtr?readIfd(exifPtr):{}
 const make=typeof ifd0[0x010F]==='string'?ifd0[0x010F]:''
 const model=typeof ifd0[0x0110]==='string'?ifd0[0x0110]:''
 const camera=model?(make&&!model.toLowerCase().startsWith(make.toLowerCase())?make+' '+model:model):make
 const lMake=typeof sub[0xA433]==='string'?sub[0xA433]:''
 let lens=typeof sub[0xA434]==='string'?sub[0xA434]:''
 if(lens&&lMake&&!lens.toLowerCase().startsWith(lMake.toLowerCase()))lens=lMake+' '+lens
 if(!lens&&Array.isArray(sub[0xA432])&&sub[0xA432][0]){
  let [f1,f2,a1]=sub[0xA432]
  let rf1=Math.round(f1),rf2=Math.round(f2||f1)
  lens=(lMake?lMake+' ':'')+(rf1===rf2?rf1+'mm':rf1+'-'+rf2+'mm')+(a1?' f/'+(Math.round(a1*10)/10):'')
 }
 const focal=typeof sub[0x920A]==='number'&&sub[0x920A]>0?Math.round(sub[0x920A]*10)/10:0
 const focal35=typeof sub[0xA405]==='number'&&sub[0xA405]>0?Math.round(sub[0xA405]):0
 const aperture=typeof sub[0x829D]==='number'&&sub[0x829D]>0?Math.round(sub[0x829D]*10)/10:0
 const shutter=typeof sub[0x829A]==='number'&&sub[0x829A]>0?sub[0x829A]:0
 const iso=typeof sub[0x8827]==='number'&&sub[0x8827]>0?Math.round(sub[0x8827]):0
 const software=typeof ifd0[0x0131]==='string'?ifd0[0x0131]:''
 const desc=typeof ifd0[0x010E]==='string'?ifd0[0x010E]:''
 const date=typeof sub[0x9003]==='string'?sub[0x9003]:''
 if(!(camera||lens||focal||aperture||shutter||iso||software||desc||date))return null
 return {camera,make,model,lens,focal,focal35,aperture,shutter,iso,software,desc,date}
}
async function parseImageExif(file){
 try{return parseExifBuffer(await file.slice(0,262144).arrayBuffer())}catch{return null}
}
function fmtShutter(s){
 if(!s)return ''
 return s>=1?s.toFixed(1)+'s':'1/'+Math.round(1/s)+'s'
}
function formatExif(ex){
 if(!ex)return ''
 let parts=[]
 if(ex.camera)parts.push(ex.camera)
 if(ex.lens)parts.push(ex.lens)
 if(ex.focal)parts.push(ex.focal+'mm'+(ex.focal35&&ex.focal35!==Math.round(ex.focal)?' (等效'+ex.focal35+'mm)':''))
 if(ex.aperture)parts.push('f/'+ex.aperture)
 if(ex.shutter)parts.push(fmtShutter(ex.shutter))
 if(ex.iso)parts.push('ISO '+ex.iso)
 if(!ex.shutter&&!ex.iso){
  if(ex.desc)parts.push(ex.desc)
  else if(ex.software)parts.push(ex.software)
 }
 return parts.join(' · ')
}
function showExifModal(){
 if(!currentExif)return toast('此照片未包含 EXIF 拍攝資訊。')
 let ex=currentExif
 const rows=[
  ['拍攝／掃描設備',ex.camera||'—'],
  ['鏡頭型號',ex.lens||'—'],
  ['焦段',ex.focal?(ex.focal+' mm'+(ex.focal35&&ex.focal35!==Math.round(ex.focal)?'（等效 '+ex.focal35+' mm）':'')):'—'],
  ['光圈',ex.aperture?'f/'+ex.aperture:'—'],
  ['快門',ex.shutter?fmtShutter(ex.shutter):'—'],
  ['ISO',ex.iso?String(ex.iso):'—'],
  ['拍攝日期',ex.date||'—'],
  ['軟體／掃描',ex.software||'—'],
  ['描述／膠片註記',ex.desc||'—'],
  ['影像尺寸',dims?(dims.W+' × '+dims.H+' · '+dims.info):'—']
 ]
 let html='<h2>拍攝資訊（EXIF）</h2><div class="exif-grid">'
 for(let [k,v] of rows)html+='<div class="exif-k">'+k+'</div><div class="exif-v"></div>'
 html+='</div><button class="outline" id="exifOk">關閉</button>'
 dialog(html)
 let vals=[...document.querySelectorAll('#content .exif-v')]
 rows.forEach((r,i)=>{if(vals[i])vals[i].textContent=r[1]})
 $('exifOk').onclick=closeModal
}
$('exifBar').onclick=showExifModal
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
function apply(item,resetAll=false){
 if(!ready||busy)return
 remember()
 let prevCrop=copy(P().crop),prevMasks=copy(P().masks)
 let nextP=normalizeP(item.p)
 if(!resetAll){nextP.crop=prevCrop;nextP.masks=prevMasks}
 state={name:item.name,p:nextP};localIndex=-1;mask=false;maskShow=-1;sync()
}
function sync(){
 $('undo').disabled=!historyList.length;$('current').textContent=state.name;$('mix').value=P().mix;$('amount').textContent=P().mix+'%'
 all('.look').forEach(b=>b.classList.toggle('active',b.title===state.name))
 if(ready)panel()
 place()
 draw()
}
$('reset').onclick=()=>apply(library[0],true)
$('undo').onclick=()=>{
 if(!historyList.length||busy)return
 state=historyList.pop();localIndex=-1;mask=false;sync()
}
onkeydown=e=>{
 if(busy||$('modal').open||['INPUT','SELECT','TEXTAREA'].includes(e.target.tagName))return
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();$('undo').click();return}
 if(roll.length>1&&e.key==='ArrowLeft'&&rollIndex>0){e.preventDefault();selectRollItem(rollIndex-1)}
 else if(roll.length>1&&e.key==='ArrowRight'&&rollIndex<roll.length-1){e.preventDefault();selectRollItem(rollIndex+1)}
}
function track(el,fn){
 let touched=false
 el.oninput=()=>{if(!touched){remember();touched=true}fn(+el.value);draw()}
 el.onchange=el.onblur=()=>touched=false
}
track($('mix'),v=>{P().mix=v;$('amount').textContent=v+'%'})
function draw(){
 seq++;pending=true
 if(!drawing&&ready&&!busy){
  pending=false;drawing=true;worker.postMessage({p:P(),id:seq,mask,index:localIndex,clipWarn,maskShow})
 }
}
function paint(c,data,w,h){
 if(c.width!==w||c.height!==h){c.width=w;c.height=h}
 c.getContext('2d').putImageData(new ImageData(data,w,h),0,0)
}
function unlock(){all('aside').forEach(a=>a.inert=false);document.querySelector('main').inert=false;document.querySelector('header').inert=false}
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
  currentExif=d.exif||null
  let exText=formatExif(currentExif)
  $('exifBar').textContent=exText;$('exifBar').hidden=!exText
  zoom=1;dx=dy=0;split=false;place()
  if(pendingRollItem){
   state={name:pendingRollItem.state.name||'原色',p:normalizeP(pendingRollItem.state.p)}
   historyList=copy(pendingRollItem.history||[])
   if(!pendingRollItem.thumbURL)cacheCanvasThumb(pendingRollItem,$('original'))
   pendingRollItem=null
  }else{
   state={name:'原色',p:blank()};historyList=[]
  }
  localIndex=-1;maskIndex=-1;maskShow=-1;colors=[];thumbs.clear()
  toggle(false);sync();grid();renderFilmstrip();$('toast').hidden=true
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
// Multi-photo Filmstrip (independent per-photo editing state & history)
const blankJSON=JSON.stringify(blank())
function isStateEdited(st){
 return !!(st&&(st.name!=='原色'||JSON.stringify(st.p)!==blankJSON))
}
function saveCurrentToRoll(){
 if(rollIndex>=0&&roll[rollIndex]){
  roll[rollIndex].state={name:state.name,p:copy(P())}
  roll[rollIndex].history=copy(historyList)
  roll[rollIndex].edited=isStateEdited(roll[rollIndex].state)
 }
}
function cacheCanvasThumb(item,c){
 try{
  if(!c||c.width<2||c.height<2)return
  let tw=140,th=Math.max(1,Math.round(c.height*tw/c.width))
  let t=document.createElement('canvas');t.width=tw;t.height=th
  t.getContext('2d').drawImage(c,0,0,tw,th)
  t.toBlob(b=>{
   if(!b)return
   if(item.thumbURL)URL.revokeObjectURL(item.thumbURL)
   item.thumbURL=URL.createObjectURL(b)
   renderFilmstrip()
  },'image/jpeg',.75)
 }catch{}
}
async function makeRollThumb(item){
 if(item.thumbURL||RAW_EXT.test(item.file.name))return
 try{
  let bmp=await createImageBitmap(item.file,{imageOrientation:'from-image'})
  let tw=140,th=Math.max(1,Math.round(bmp.height*tw/bmp.width))
  let t=document.createElement('canvas');t.width=tw;t.height=th
  t.getContext('2d').drawImage(bmp,0,0,tw,th)
  bmp.close()
  t.toBlob(b=>{
   if(!b)return
   if(item.thumbURL)URL.revokeObjectURL(item.thumbURL)
   item.thumbURL=URL.createObjectURL(b)
   renderFilmstrip()
  },'image/jpeg',.72)
 }catch{}
}
function renderFilmstrip(){
 let fs=$('filmstrip'),list=$('fsList')
 if(!fs||!list)return
 fs.hidden=roll.length<2
 if($('fsCount'))$('fsCount').textContent=roll.length+' 張照片'
 if($('fsPaste'))$('fsPaste').disabled=!copiedRecipe
 if(fs.hidden)return
 list.replaceChildren()
 roll.forEach((it,idx)=>{
  let el=document.createElement('div')
  el.className='fs-item'+(idx===rollIndex?' active':'')
  el.title=it.name+(it.edited?' · 已調整':'')
  el.onclick=e=>{if(e.target.classList.contains('fs-rm'))return;selectRollItem(idx)}
  if(it.thumbURL){
   let img=document.createElement('img');img.src=it.thumbURL;img.alt=it.name;el.append(img)
  }else{
   let ph=document.createElement('div');ph.className='fs-ph'
   ph.textContent=RAW_EXT.test(it.file.name)?'RAW':'IMG'
   el.append(ph)
  }
  let nm=document.createElement('span');nm.className='fs-nm';nm.textContent=it.name;el.append(nm)
  if(it.edited||isStateEdited(it.state)){
   let dot=document.createElement('i');dot.className='fs-dot';el.append(dot)
  }
  let rm=btn('×',e=>{
   e.stopPropagation()
   if(busy)return
   if(it.thumbURL)URL.revokeObjectURL(it.thumbURL)
   roll.splice(idx,1)
   if(!roll.length){rollIndex=-1;load(demo);return}
   if(idx===rollIndex){
    rollIndex=Math.min(idx,roll.length-1)
    load(roll[rollIndex].file,roll[rollIndex])
   }else if(idx<rollIndex){rollIndex--}
   renderFilmstrip()
  },el,'fs-rm')
  rm.setAttribute('aria-label','移除 '+it.name)
  list.append(el)
  if(idx===rollIndex)requestAnimationFrame(()=>el.scrollIntoView({block:'nearest',inline:'nearest'}))
 })
}
function addFilesToRoll(files,append=false){
 let arr=[...files].filter(Boolean)
 if(!arr.length)return
 if(busy)return toast('請先等候目前作業完成。')
 saveCurrentToRoll()
 const onlyDemo=roll.length===1&&roll[0].file===demo
 if(!append||!roll.length||onlyDemo){
  roll.forEach(it=>{if(it.thumbURL)URL.revokeObjectURL(it.thumbURL)})
  roll=[];rollIndex=-1
 }
 const startIdx=roll.length
 arr.forEach(f=>{
  let it={id:rollIdSeq++,file:f,name:f.name,state:{name:'原色',p:blank()},history:[],thumbURL:null,edited:false}
  roll.push(it)
  makeRollThumb(it)
 })
 renderFilmstrip()
 if(!append||startIdx===0){
  rollIndex=0;load(roll[0].file,roll[0])
 }else{
  toast('已加入 '+arr.length+' 張照片，點擊下方膠片列即可逐張細調。')
 }
}
function selectRollItem(idx){
 if(busy||idx<0||idx>=roll.length||idx===rollIndex)return
 saveCurrentToRoll()
 rollIndex=idx
 load(roll[idx].file,roll[idx])
}
function copyColorRecipe(){
 let p=copy(P())
 delete p.crop;delete p.masks
 return {name:state.name,p}
}
$('fsAdd').onclick=()=>{batchAppendMode=true;$('batchFiles').click()}
$('fsCopy').onclick=()=>{
 if(!ready)return
 copiedRecipe=copyColorRecipe()
 if($('fsPaste'))$('fsPaste').disabled=false
 toast('已複製「'+copiedRecipe.name+'」色彩參數（不含裁切與遮罩）')
}
$('fsPaste').onclick=()=>{
 if(!ready||busy||!copiedRecipe)return
 remember()
 let prevCrop=copy(P().crop),prevMasks=copy(P().masks)
 let nextP=normalizeP(copiedRecipe.p);nextP.crop=prevCrop;nextP.masks=prevMasks
 state={name:copiedRecipe.name,p:nextP};localIndex=-1;mask=false;maskShow=-1;sync()
 saveCurrentToRoll();renderFilmstrip()
 toast('已貼上色彩參數到目前照片')
}
$('fsSyncAll').onclick=()=>{
 if(!ready||roll.length<2)return
 saveCurrentToRoll()
 let r=copyColorRecipe()
 roll.forEach(it=>{
  let np=normalizeP(r.p);np.crop=copy(it.state.p.crop||blank().crop);np.masks=copy(it.state.p.masks||[])
  it.state={name:r.name,p:np};it.edited=isStateEdited(it.state)
 })
 renderFilmstrip()
 toast('已將「'+r.name+'」色彩同步至全部 '+roll.length+' 張（保留各自裁切與遮罩）')
}
$('fsExportAll').onclick=()=>{saveCurrentToRoll();openBatch()}

async function load(file,rollItem=null){
 if(!file||busy)return
 closeModal();busy=true;pendingRollItem=rollItem;toast('讀取照片…',true)
 try{
  let raw=await validate(file)
  worker?.terminate();ready=false;all('aside').forEach(a=>a.inert=true);worker=new Worker(workerURL);worker.onmessage=onResult
  worker.onerror=e=>{ready=false;fail(e.message||'背景處理已停止，請重新選取照片或換用桌機。')}
  loadTimer=setTimeout(()=>{worker.terminate();fail('解碼逾時。')},90000)
  $('palette')?.replaceChildren();$('original').width=$('edited').width=1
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
 roll=[{id:rollIdSeq++,file:demo,name:'水巷日光.jpg',state:{name:'原色',p:blank()},history:[],thumbURL:null,edited:false}]
 rollIndex=0
 load(demo,roll[0])
}
for(let id of ['file','photo','rawfile'])$(id).onchange=e=>{
 let fs=[...e.target.files];e.target.value=''
 if(fs.length>1)addFilesToRoll(fs,false)
 else if(fs[0])addFilesToRoll(fs,false)
}
all('.open').forEach(b=>b.onclick=()=>{
 if(!matchMedia('(pointer:coarse)').matches)return $('file').click()
 dialog('<h2>選擇照片</h2><button class="primary" id="photos">照片圖庫 · JPG / PNG</button><button class="outline" id="files">瀏覽檔案 · 含各廠 RAW / DNG</button><p>支援 Nikon NEF、Canon CR2/CR3、Sony ARW、富士 RAF、Insta360 DNG 等。可一次多選進入膠片列逐張細調。</p><button id="any">全部檔案</button>')
 $('photos').onclick=()=>$('photo').click();$('files').onclick=()=>$('file').click();$('any').onclick=()=>{$('rawfile').removeAttribute('accept');$('rawfile').click()}
})
ondragover=e=>{e.preventDefault();$('drop').hidden=false};ondragleave=e=>{if(!e.relatedTarget)$('drop').hidden=true}
ondrop=e=>{e.preventDefault();$('drop').hidden=true;let fs=[...e.dataTransfer.files];if(fs.length>1)addFilesToRoll(fs,true);else if(fs[0])addFilesToRoll(fs,roll.length>1)}
const thumbs=new Map()
const observer=new IntersectionObserver(entries=>entries.forEach(({target:t,isIntersecting})=>{
 if(!isIntersecting||!ready)return
 const k=t.title
 if(!thumbs.has(k)){thumbs.set(k,null);worker.postMessage({thumb:k,p:t.p})}
 else if(thumbs.get(k))paint(t.firstChild,thumbs.get(k),dims.tWidth,dims.tHeight)
 observer.unobserve(t)
}),{root:$('grid'),rootMargin:'130px'})
function category(s){cat=s;$('search').value='';grid()}
for(let s of ['全部',...series]){let o=document.createElement('option');o.value=s;o.textContent=s==='全部'?'全部分類（120 款）':s;$('catSelect').append(o)}
$('catSelect').onchange=e=>category(e.target.value)
$('stars').onclick=()=>category(cat==='收藏'?'全部':'收藏')
$('mine').onclick=()=>category(cat==='我的'?'全部':'我的')
$('search').oninput=()=>{cat='全部';grid()}
function grid(){
 observer.disconnect()
 $('catSelect').value=(cat==='收藏'||cat==='我的')?'全部':cat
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
 dialog('<h2>預設管理與 LUT 匯出</h2>'+
  '<p>在瀏覽器儲存目前參數與色域，或匯出 .cube 3D LUT／備份 JSON 預設包。</p>'+
  '<input id="newName" maxlength="28" placeholder="預設名稱">'+
  '<button class="primary" id="saveLook">儲存到「我的預設」</button>'+
  '<p id="tip" style="margin:4px 0 8px"></p>'+
  '<div class="sec-title">匯出與備份</div>'+
  '<button class="outline" id="exportLut">匯出目前調色為 .cube 3D LUT（33³）</button>'+
  '<div class="batch-actions"><button class="outline" id="exportJson">匯出我的預設 JSON</button><button class="outline" id="importJsonBtn">匯入預設 JSON</button></div>'+
  '<input hidden type="file" id="importJsonFile" accept=".json,application/json">')
 $('newName').value=state.name.slice(0,22)+' · 私藏'
 $('saveLook').onclick=()=>{
  let name=$('newName').value.trim()
  if(!name||[...library,...mine].some(x=>x.name===name))return $('tip').textContent='請輸入未使用的名稱。'
  let pSave=copy(P());pSave.crop=blank().crop;pSave.masks=[]
  mine.unshift({name,p:pSave,cat:'我的'});let ok=write('mine',mine)
  state.name=name;toggle(false);category('我的');sync();closeModal();if(ok)toast('已存入「我的」')
 }
 $('exportLut').onclick=()=>exportCubeLut()
 $('exportJson').onclick=()=>{
  if(!mine.length)return toast('目前「我的預設」為空。')
  let blob=new Blob([JSON.stringify({app:'Photo Lab',version:2,presets:mine},null,2)],{type:'application/json'})
  let u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download='PhotoLab-Presets.json';a.click()
  setTimeout(()=>URL.revokeObjectURL(u),4000);toast('已匯出 '+mine.length+' 款預設')
 }
 $('importJsonBtn').onclick=()=>$('importJsonFile').click()
 $('importJsonFile').onchange=async e=>{
  let f=e.target.files[0];e.target.value='';if(!f)return
  try{
   let obj=JSON.parse(await f.text())
   let list=Array.isArray(obj)?obj:(Array.isArray(obj.presets)?obj.presets:[])
   let added=0
   for(let it of list){
    if(!it?.name||!it?.p)continue
    let nm=String(it.name).trim().slice(0,28),k=2
    while([...library,...mine].some(x=>x.name===nm)){nm=String(it.name).slice(0,22)+'('+k+')';k++}
    mine.unshift({name:nm,p:normalizeP(it.p),cat:'我的'});added++
   }
   if(!added)return toast('找不到有效的預設資料。')
   write('mine',mine);toggle(false);category('我的');closeModal();toast('已匯入 '+added+' 款預設')
  }catch{toast('JSON 格式無效，匯入失敗。')}
 }
}
function exportCubeLut(){
 const N=33,total=N*N*N,src=new Uint8ClampedArray(total*4)
 let idx=0
 for(let b=0;b<N;b++)for(let g=0;g<N;g++)for(let r=0;r<N;r++){
  src[idx++]=Math.round(r*255/(N-1));src[idx++]=Math.round(g*255/(N-1));src[idx++]=Math.round(b*255/(N-1));src[idx++]=255
 }
 let pLut=normalizeP(P());pLut.grain=0;pLut.vignette=0;pLut.clarity=0;pLut.sharpen=0;pLut.masks=[]
 let out=render(src,pLut,N*N,0,false,{row0:0,totalH:N})
 let lines=['TITLE "'+(state.name||'PhotoLab').replace(/"/g,'')+'"','LUT_3D_SIZE '+N,'DOMAIN_MIN 0.0 0.0 0.0','DOMAIN_MAX 1.0 1.0 1.0']
 for(let i=0;i<out.length;i+=4){
  lines.push((out[i]/255).toFixed(6)+' '+(out[i+1]/255).toFixed(6)+' '+(out[i+2]/255).toFixed(6))
 }
 let blob=new Blob([lines.join('\n')+'\n'],{type:'text/plain'})
 let u=URL.createObjectURL(blob),a=document.createElement('a')
 a.href=u;a.download=(state.name||'PhotoLab').replace(/[\\/:*?"<>|]/g,'_')+'.cube';a.click()
 setTimeout(()=>URL.revokeObjectURL(u),4000);toast('已匯出 33³ .cube LUT')
}
function place(){
 let area=$('viewport'),A=area.clientWidth,B=area.clientHeight
 if(!dims||!A||!B)return
 let c=P().crop||blank().crop
 let rot=((c.rot||0)%360+360)%360
 let rw=rot===90||rot===270?dims.h:dims.w,rh=rot===90||rot===270?dims.w:dims.h
 let k=Math.min(A/rw,B/rh)*zoom
 let w=dims.w*k,h=dims.h*k,dispW=rw*k,dispH=rh*k
 dx=Math.min(Math.max(0,(dispW-A)/2),Math.max(Math.min(0,(A-dispW)/2),dx))
 dy=Math.min(Math.max(0,(dispH-B)/2),Math.max(Math.min(0,(B-dispH)/2),dy))
 let left=(A-w)/2+dx,top=(B-h)/2+dy
 let rad=(c.angle||0)*Math.PI/180,ar=Math.abs(rad)
 let straighZoom=ar>1e-4?(Math.cos(ar)+Math.sin(ar)*Math.max(rw/rh,rh/rw)):1
 let tf=`scale(${(c.flipH?-1:1)*straighZoom},${(c.flipV?-1:1)*straighZoom}) rotate(${rot+(c.angle||0)}deg)`
 Object.assign($('frame').style,{width:w+'px',height:h+'px',left:left+'px',top:top+'px',transform:tf,transformOrigin:'center center'})
 frameBox={left:(A-dispW)/2+dx,top:(B-dispH)/2+dy,w:dispW,h:dispH}
 $('zoom').textContent=Math.round(zoom*100)+'%'
 let inCrop=ws==='crop'
 let cl=inCrop?0:(c.x||0)*100,ct=inCrop?0:(c.y||0)*100,cr=inCrop?0:(1-(c.x||0)-(c.w??1))*100,cb=inCrop?0:(1-(c.y||0)-(c.h??1))*100
 let splitPct=Math.min(100,Math.max(0,(pos*A-left)/w*100))
 $('edited').style.clipPath=split?'inset('+ct+'% '+cr+'% '+cb+'% '+Math.max(cl,splitPct)+'%)':(cl||ct||cr||cb?'inset('+ct+'% '+cr+'% '+cb+'% '+cl+'%)':'none')
 $('original').style.visibility=press||split?'visible':'hidden'
 $('original').style.clipPath=press?(cl||ct||cr||cb?'inset('+ct+'% '+cr+'% '+cb+'% '+cl+'%)':'none'):'inset('+ct+'% '+Math.max(cr,100-splitPct)+'% '+cb+'% '+cl+'%)'
 $('edited').style.visibility=press?'hidden':'visible';$('divider').hidden=!split||press;$('divider').style.left=pos*100+'%';$('tag').hidden=!press&&!split
 $('compare').classList.toggle('active',split)
 drawOverlay()
}
function drawOverlay(){
 let ov=$('overlay'),area=$('viewport'),A=area.clientWidth,B=area.clientHeight
 if(!ov||!A||!B)return
 let dpr=Math.min(2,devicePixelRatio||1)
 if(ov.width!==Math.round(A*dpr)||ov.height!==Math.round(B*dpr)){ov.width=Math.round(A*dpr);ov.height=Math.round(B*dpr)}
 let ctx=ov.getContext('2d');ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,A,B)
 if(!dims)return
 let {left:fx,top:fy,w:fw,h:fh}=frameBox,c=P().crop||blank().crop
 let inCrop=ws==='crop',inMask=ws==='mask'
 let gx=fx+(c.x||0)*fw,gy=fy+(c.y||0)*fh,gw=(c.w??1)*fw,gh=(c.h??1)*fh
 if(gridMode>0||inCrop){
  let gm=gridMode>0?gridMode:1
  ctx.save();ctx.strokeStyle='rgba(255,255,255,0.42)';ctx.lineWidth=1
  ctx.beginPath()
  if(gm===1){
   for(let i=1;i<=2;i++){ctx.moveTo(gx+gw*i/3,gy);ctx.lineTo(gx+gw*i/3,gy+gh);ctx.moveTo(gx,gy+gh*i/3);ctx.lineTo(gx+gw,gy+gh*i/3)}
  }else if(gm===2){
   let p1=.382,p2=.618
   ;[p1,p2].forEach(p=>{ctx.moveTo(gx+gw*p,gy);ctx.lineTo(gx+gw*p,gy+gh);ctx.moveTo(gx,gy+gh*p);ctx.lineTo(gx+gw,gy+gh*p)})
  }else if(gm===3){
   ctx.moveTo(gx+gw/2,gy);ctx.lineTo(gx+gw/2,gy+gh);ctx.moveTo(gx,gy+gh/2);ctx.lineTo(gx+gw,gy+gh/2)
  }else if(gm===4){
   ctx.moveTo(gx,gy);ctx.lineTo(gx+gw,gy+gh);ctx.moveTo(gx+gw,gy);ctx.lineTo(gx,gy+gh)
  }
  ctx.stroke();ctx.restore()
 }
 if(inCrop){
  ctx.save()
  ctx.fillStyle='rgba(0,0,0,0.58)'
  ctx.fillRect(fx,fy,fw,Math.max(0,gy-fy))
  ctx.fillRect(fx,gy+gh,fw,Math.max(0,fy+fh-(gy+gh)))
  ctx.fillRect(fx,gy,Math.max(0,gx-fx),gh)
  ctx.fillRect(gx+gw,gy,Math.max(0,fx+fw-(gx+gw)),gh)
  ctx.strokeStyle='#ffffff';ctx.lineWidth=1.5;ctx.strokeRect(gx,gy,gw,gh)
  ctx.fillStyle='#fff';ctx.strokeStyle='#141414';ctx.lineWidth=1.5
  for(let [px,py] of [[gx,gy],[gx+gw,gy],[gx,gy+gh],[gx+gw,gy+gh],[gx+gw/2,gy],[gx+gw/2,gy+gh],[gx,gy+gh/2],[gx+gw,gy+gh/2]]){
   ctx.beginPath();ctx.arc(px,py,5,0,7);ctx.fill();ctx.stroke()
  }
  ctx.restore()
 }
 if(inMask&&maskIndex>=0&&P().masks[maskIndex]){
  let m=P().masks[maskIndex]
  ctx.save();ctx.strokeStyle='#649cf0';ctx.lineWidth=1.8
  const dot=(x,y,lbl)=>{
   ctx.beginPath();ctx.fillStyle='#649cf0';ctx.arc(x,y,6,0,7);ctx.fill()
   ctx.strokeStyle='#141414';ctx.lineWidth=1.5;ctx.stroke()
   if(lbl){ctx.fillStyle='#fff';ctx.font='11px system-ui';ctx.fillText(lbl,x+9,y+4)}
  }
  if(m.type==='linear'){
   let x1=fx+m.x1*fw,y1=fy+m.y1*fh,x2=fx+m.x2*fw,y2=fy+m.y2*fh
   ctx.setLineDash([6,4]);ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.stroke();ctx.setLineDash([])
   dot(x1,y1,'套用');dot(x2,y2,'漸出')
  }else if(m.type==='radial'){
   let cx=fx+m.cx*fw,cy=fy+m.cy*fh,rx=m.rx*fw,ry=m.ry*fh
   ctx.setLineDash([6,4]);ctx.beginPath();ctx.ellipse(cx,cy,Math.max(4,rx),Math.max(4,ry),0,0,Math.PI*2);ctx.stroke();ctx.setLineDash([])
   dot(cx,cy,'中心');dot(cx+rx,cy,'寬');dot(cx,cy+ry,'高')
  }else if(m.type==='rect'){
   let cx=fx+m.cx*fw,cy=fy+m.cy*fh,rx=m.rx*fw,ry=m.ry*fh
   ctx.setLineDash([6,4]);ctx.strokeRect(cx-rx,cy-ry,rx*2,ry*2);ctx.setLineDash([])
   dot(cx,cy,'中心');dot(cx+rx,cy+ry,'縮放')
  }
  ctx.restore()
 }
}
const gridNames=['格線','三分法','黃金比例','十字','對角線']
$('gridBtn').onclick=()=>{
 gridMode=(gridMode+1)%5
 $('gridBtn').classList.toggle('active',gridMode>0)
 $('gridBtn').querySelector('span').textContent=gridNames[gridMode]
 drawOverlay()
}
{
 let off=false;try{off=localStorage.getItem('ys1glass')==='0'}catch{}
 document.body.classList.toggle('no-glass',off)
 $('glassBtn').classList.toggle('active',!off)
}
$('glassBtn').onclick=()=>{
 let off=!document.body.classList.contains('no-glass')
 document.body.classList.toggle('no-glass',off)
 $('glassBtn').classList.toggle('active',!off)
 try{localStorage.setItem('ys1glass',off?'0':'1')}catch{}
}
$('clipBtn').onclick=()=>{
 clipWarn=!clipWarn
 $('clipBtn').classList.toggle('active',clipWarn)
 draw()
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
let dragSplit=false,dragMode=null,dragStart=null
area.onwheel=e=>{e.preventDefault();scale(zoom*Math.exp(-e.deltaY*.002))}
function hitDist(x,y,tx,ty){return Math.hypot(x-tx,y-ty)<20}
area.onpointerdown=e=>{
 area.setPointerCapture(e.pointerId);ptr.set(e.pointerId,e)
 let r=area.getBoundingClientRect(),px=e.clientX-r.left,py=e.clientY-r.top
 let {left:fx,top:fy,w:fw,h:fh}=frameBox
 dragMode=null;dragStart=null
 if(ws==='crop'&&ptr.size===1){
  let c=P().crop,gx=fx+c.x*fw,gy=fy+c.y*fh,gw=c.w*fw,gh=c.h*fh
  let hits=[['tl',gx,gy],['tr',gx+gw,gy],['bl',gx,gy+gh],['br',gx+gw,gy+gh],['t',gx+gw/2,gy],['b',gx+gw/2,gy+gh],['l',gx,gy+gh/2],['r',gx+gw,gy+gh/2]]
  for(let [k,hx,hy] of hits)if(hitDist(px,py,hx,hy)){dragMode='crop:'+k;break}
  if(!dragMode&&px>gx&&px<gx+gw&&py>gy&&py<gy+gh)dragMode='crop:move'
  if(dragMode){remember();dragStart={px,py,c:copy(c)};return}
 }
 if(ws==='mask'&&maskIndex>=0&&P().masks[maskIndex]&&ptr.size===1){
  let m=P().masks[maskIndex]
  if(m.type==='linear'){
   if(hitDist(px,py,fx+m.x1*fw,fy+m.y1*fh))dragMode='mask:p1'
   else if(hitDist(px,py,fx+m.x2*fw,fy+m.y2*fh))dragMode='mask:p2'
  }else if(m.type==='radial'){
   let cx=fx+m.cx*fw,cy=fy+m.cy*fh
   if(hitDist(px,py,cx+m.rx*fw,cy))dragMode='mask:rx'
   else if(hitDist(px,py,cx,cy+m.ry*fh))dragMode='mask:ry'
   else if(hitDist(px,py,cx,cy))dragMode='mask:c'
  }else if(m.type==='rect'){
   let cx=fx+m.cx*fw,cy=fy+m.cy*fh
   if(hitDist(px,py,cx+m.rx*fw,cy+m.ry*fh))dragMode='mask:rxy'
   else if(hitDist(px,py,cx,cy))dragMode='mask:c'
  }
  if(dragMode){remember();dragStart={px,py,m:copy(m)};return}
 }
 dragSplit=split&&(zoom===1||Math.abs(px-pos*area.clientWidth)<30)
 if(dragSplit)area.onpointermove(e)
}
function span(){let [a,b]=ptr.values();return Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY)||1}
function applyCropRatio(c,ratioStr){
 if(!dims||ratioStr==='free')return
 let rot=((c.rot||0)%360+360)%360
 let imgRatio=(rot===90||rot===270)?(dims.h/dims.w):(dims.w/dims.h)
 let target=ratioStr==='orig'?imgRatio:evalRatio(ratioStr)
 if(!target)return
 let nw=c.w,nh=(nw*imgRatio)/target
 if(nh>1){nh=1;nw=target/imgRatio}
 if(nw>1){nw=1;nh=imgRatio/target}
 c.w=clamp(nw,.08,1);c.h=clamp(nh,.08,1)
 c.x=clamp(c.x,0,1-c.w);c.y=clamp(c.y,0,1-c.h)
}
function evalRatio(s){let m=String(s).split(':').map(Number);return m.length===2&&m[0]>0&&m[1]>0?m[0]/m[1]:0}
area.onpointermove=e=>{
 let last=ptr.get(e.pointerId);if(!last)return
 if(ptr.size===2){let s=span();ptr.set(e.pointerId,e);return scale(zoom*span()/s)}
 let r=area.getBoundingClientRect(),px=e.clientX-r.left,py=e.clientY-r.top
 let {left:fx,top:fy,w:fw,h:fh}=frameBox
 if(dragMode?.startsWith('crop:')){
  let c=P().crop,oc=dragStart.c,k=dragMode.slice(5)
  let dxN=(px-dragStart.px)/fw,dyN=(py-dragStart.py)/fh
  if(k==='move'){
   c.x=clamp(oc.x+dxN,0,1-oc.w);c.y=clamp(oc.y+dyN,0,1-oc.h)
  }else{
   let x1=oc.x,y1=oc.y,x2=oc.x+oc.w,y2=oc.y+oc.h
   if(k.includes('l'))x1=clamp(oc.x+dxN,0,x2-.08)
   if(k.includes('r'))x2=clamp(oc.x+oc.w+dxN,x1+.08,1)
   if(k.includes('t'))y1=clamp(oc.y+dyN,0,y2-.08)
   if(k.includes('b'))y2=clamp(oc.y+oc.h+dyN,y1+.08,1)
   c.x=x1;c.y=y1;c.w=x2-x1;c.h=y2-y1
   if(c.ratio&&c.ratio!=='free')applyCropRatio(c,c.ratio)
  }
  ptr.set(e.pointerId,e);place();return
 }
 if(dragMode?.startsWith('mask:')){
  let m=P().masks[maskIndex],nx=clamp((px-fx)/fw,0,1),ny=clamp((py-fy)/fh,0,1),k=dragMode.slice(5)
  if(k==='p1'){m.x1=nx;m.y1=ny}
  else if(k==='p2'){m.x2=nx;m.y2=ny}
  else if(k==='c'){m.cx=nx;m.cy=ny}
  else if(k==='rx'){m.rx=clamp(Math.abs(nx-m.cx),.04,.95)}
  else if(k==='ry'){m.ry=clamp(Math.abs(ny-m.cy),.04,.95)}
  else if(k==='rxy'){m.rx=clamp(Math.abs(nx-m.cx),.04,.95);m.ry=clamp(Math.abs(ny-m.cy),.04,.95)}
  ptr.set(e.pointerId,e);drawOverlay();draw();return
 }
 if(dragSplit)pos=Math.max(.01,Math.min(.99,px/area.clientWidth))
 else{dx+=e.clientX-last.clientX;dy+=e.clientY-last.clientY}
 ptr.set(e.pointerId,e);place()
}
area.onlostpointercapture=area.onpointercancel=area.onpointerup=e=>{ptr.delete(e.pointerId);dragMode=null;dragStart=null}
const hex=c=>'#'+c.map(x=>x.toString(16).padStart(2,'0')).join('').toUpperCase()
function swatches(){
 let el=$('palette');if(!el)return
 el.replaceChildren()
 colors.forEach(c=>{
  const b=btn(hex(c),()=>{
   localIndex=P().local.findIndex(l=>!l.h&&!l.l&&!l.s&&!l.power&&!l.fixed)
   let l=makeLayer(c)
   if(localIndex<0){
    if(P().local.length>=12)return toast('最多 12 個色域，請先移除一個。')
    localIndex=P().local.push(l)-1
   }else P().local[localIndex]=l
   accOpen['主色色卡']=true;setWorkspace('color')
  },el)
  b.style.background=hex(c);b.style.color=c[0]*.21+c[1]*.72+c[2]*.07>147?'#161718':'white'
  b.title='調整 '+hex(c)
 })
}
const accOpen={'直方圖':true,'基本光線':true,'色調曲線':false,'白平衡與彩度':true,'主色色卡':true,'HSL 八色混合':false,'色彩分級（三色輪）':false,'質感與銳利':true,'暗角（Vignette）':true,'底片顆粒（Film Grain）':true,'裁切比例與校正':true,'旋轉、翻轉與格線':true}
const isMobile=()=>matchMedia('(max-width:900px)').matches
function applyMobPane(){
 if(isMobile()){
  $('leftPanel').classList.toggle('mob-hide',mobView!=='looks')
  $('rightPanel').classList.toggle('mob-hide',mobView==='looks')
 }else{
  $('leftPanel').classList.remove('mob-hide')
  $('rightPanel').classList.remove('mob-hide')
 }
}
function setWorkspace(next){
 if(next==='looks'){
  mobView='looks'
  if(!isMobile())$('leftPanel').classList.remove('collapsed')
 }else{
  ws=next;mobView=next
  if(ws!=='mask')maskShow=-1
 }
 document.body.classList.toggle('ws-crop',ws==='crop')
 document.body.classList.toggle('ws-mask',ws==='mask')
 all('.tab-btn').forEach(b=>b.classList.toggle('active',b.dataset.ws===ws))
 all('.mob-btn').forEach(b=>b.classList.toggle('active',b.dataset.m===(isMobile()?mobView:ws)))
 applyMobPane()
 if(ready)panel()
 place()
 draw()
}
function toggle(v){
 if(v)setWorkspace('color')
 else if(isMobile())setWorkspace('looks')
 else{
  $('leftPanel').classList.remove('collapsed')
  applyMobPane()
  if(ready)panel()
 }
}
$('toggleLeft').onclick=()=>{$('leftPanel').classList.toggle('collapsed');place()}
all('.tab-btn').forEach(b=>b.onclick=()=>setWorkspace(b.dataset.ws))
all('.mob-btn').forEach(b=>b.onclick=()=>setWorkspace(b.dataset.m))
addEventListener('resize',applyMobPane)
applyMobPane()
let root=$('controls'),curBox=root,color=1,wheel=0
function accSection(title,defaultOpen=true){
 let open=title in accOpen?accOpen[title]:defaultOpen
 let d=document.createElement('details');d.className='acc';if(open)d.open=true
 d.ontoggle=()=>{accOpen[title]=d.open}
 let s=document.createElement('summary');s.textContent=title;d.append(s)
 let b=document.createElement('div');b.className='acc-body';d.append(b)
 root.append(d);curBox=b;return b
}
function slider(name,obj,key,min=-100,max=100,on=()=>{},step=1,defVal=0){
 let label=document.createElement('label');label.className='slider';curBox.append(label)
 label.innerHTML='<span title="雙擊重設">'+name+'</span><input aria-label="'+name+'" type="range" min="'+min+'" max="'+max+'" step="'+step+'"><output></output>'
 let input=label.children[1],out=label.lastChild
 let fmt=v=>{
  if(key==='ev')return (v/100).toFixed(2)
  if(key==='angle'){let n=Number(v);return (n>0?'+':'')+n.toFixed(1)+'°'}
  return v
 }
 input.value=obj[key];out.textContent=fmt(obj[key])
 track(input,v=>{obj[key]=v;out.textContent=fmt(v);on()})
 label.firstChild.ondblclick=()=>{remember();obj[key]=defVal;input.value=defVal;out.textContent=fmt(defVal);on();draw()}
 return ()=>{input.value=obj[key];out.textContent=fmt(obj[key])}
}
function row(){let div=document.createElement('div');div.className='row scroll';curBox.append(div);return div}
function hint(text){let p=document.createElement('p');p.className='hint-txt';p.textContent=text;curBox.append(p)}
function graph(id,w,h){
 let c=document.createElement('canvas');c.width=w;c.height=h;c.id=id;curBox.append(c);return c
}
function plotHist(){
 if(!$('hist')||!histogram)return
 let ctx=$('hist').getContext('2d'),max=Math.max(...histogram)||1
 ctx.clearRect(0,0,512,120);ctx.fillStyle='#8fa3bf'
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
  ctx.beginPath();ctx.strokeStyle=ctx.fillStyle='#d8dce3';ctx.lineWidth=4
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
 },curBox,'outline')
 b.style.width='100%';b.style.marginTop='6px'
}
function localUI(p){
 let pal=document.createElement('div');pal.id='palette';curBox.append(pal);swatches()
 if(!p.local.length){hint('點擊上方五色色卡任一色塊即可針對該色域微調，或一鍵鎖定五色。');addFive(p);return}
 if(localIndex<0||!p.local[localIndex])localIndex=p.local.length-1
 let l=p.local[localIndex],c=l.rgb
 if(p.local.length>1){let line=row();p.local.forEach((x,i)=>{let b=btn(String(i+1),()=>{localIndex=i;panel()},line,i===localIndex?'active':'');b.style.borderBottom='3px solid '+hex(x.rgb)})}
 let bar=row();bar.innerHTML='<input aria-label="鎖定來源" readonly id="hex" value="'+hex(c)+'" style="border-left:18px solid '+hex(c)+'">'
 $('hex').onclick=()=>$('hex').select()
 btn('複製',async()=>{try{await navigator.clipboard.writeText(hex(c));toast('已複製 '+hex(c))}catch{$('hex').focus();$('hex').select();toast('色碼已選取')}},bar,'outline')
 let maskBtn=btn('範圍',null,bar,'outline');maskBtn.id='mask'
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
 btn('移除此色',()=>{remember();p.local.splice(localIndex,1);localIndex=-1;sync()},mapping,'outline')
 addFive(p)
}
function cropUI(p){
 let c=p.crop||(p.crop=blank().crop)
 accSection('裁切比例與校正',true)
 let rRow=document.createElement('div');rRow.className='chip-row';curBox.append(rRow)
 ;[['free','自由'],['orig','原圖'],['1:1','1:1'],['4:5','4:5'],['3:2','3:2'],['16:9','16:9'],['9:16','9:16']].forEach(([val,lbl])=>{
  btn(lbl,()=>{remember();c.ratio=val;applyCropRatio(c,val);place();panel()},rRow,c.ratio===val?'active':'')
 })
 let refreshAngle=slider('水平校正',c,'angle',-45,45,()=>place(),0.1,0)
 let nRow=document.createElement('div');nRow.className='nudge-row';curBox.append(nRow)
 ;[[-0.5,'-0.5°'],[-0.1,'-0.1°'],[0,'0.0°'],[0.1,'+0.1°'],[0.5,'+0.5°']].forEach(([d,lbl])=>{
  btn(lbl,()=>{
   remember()
   c.angle=d===0?0:clamp(Math.round(((c.angle||0)+d)*10)/10,-45,45)
   refreshAngle();place();draw()
  },nRow)
 })
 hint('直接在畫布上拖動裁切框四角、邊緣或框內移動；雙擊任一參數名稱可重設數值。水平校正會自動微幅縮放避開黑邊。')
 accSection('旋轉、翻轉與格線',true)
 let gRow=document.createElement('div');gRow.className='chip-row';curBox.append(gRow)
 btn('↺ 左轉 90°',()=>{remember();c.rot=((c.rot||0)+270)%360;place()},gRow)
 btn('↻ 右轉 90°',()=>{remember();c.rot=((c.rot||0)+90)%360;place()},gRow)
 btn('⇄ 水平翻轉',()=>{remember();c.flipH=!c.flipH;place();panel()},gRow,c.flipH?'active':'')
 btn('⇅ 垂直翻轉',()=>{remember();c.flipV=!c.flipV;place();panel()},gRow,c.flipV?'active':'')
 btn('重設裁切',()=>{remember();p.crop=blank().crop;place();panel()},gRow)
 let t3=document.createElement('div');t3.className='sec-title';t3.textContent='構圖格線';curBox.append(t3)
 let grRow=document.createElement('div');grRow.className='chip-row';curBox.append(grRow)
 ;['無','三分法','黃金比例','十字','對角線'].forEach((lbl,i)=>{
  btn(lbl,()=>{gridMode=i;$('gridBtn').classList.toggle('active',i>0);$('gridBtn').querySelector('span').textContent=gridNames[i];drawOverlay();panel()},grRow,gridMode===i?'active':'')
 })
}
function makeShapeMask(type){
 if(type==='linear')return {type:'linear',x1:.5,y1:.12,x2:.5,y2:.62,feather:50,invert:false,ev:0,contrast:0,shadow:0,high:0,temp:0,tint:0,sat:0}
 if(type==='radial')return {type:'radial',cx:.5,cy:.5,rx:.28,ry:.28,feather:55,invert:false,ev:0,contrast:0,shadow:0,high:0,temp:0,tint:0,sat:0}
 return {type:'rect',cx:.5,cy:.5,rx:.26,ry:.24,feather:30,invert:false,ev:0,contrast:0,shadow:0,high:0,temp:0,tint:0,sat:0}
}
function maskUI(p){
 if(!Array.isArray(p.masks))p.masks=[]
 accSection('遮色片圖層',true)
 let addRow=document.createElement('div');addRow.className='chip-row';curBox.append(addRow)
 ;[['linear','＋ 線性漸層'],['radial','＋ 徑向橢圓'],['rect','＋ 矩形遮罩']].forEach(([tp,lbl])=>{
  btn(lbl,()=>{
   if(p.masks.length>=8)return toast('最多疊加 8 個遮色片。')
   remember();maskIndex=p.masks.push(makeShapeMask(tp))-1;place();panel();draw()
  },addRow)
 })
 if(!p.masks.length){hint('點上方按鈕新增遮色片，即可在畫布拖動控制點並對遮罩區域做獨立細調。');return}
 if(maskIndex<0||!p.masks[maskIndex])maskIndex=p.masks.length-1
 let m=p.masks[maskIndex]
 let listRow=document.createElement('div');listRow.className='chip-row';curBox.append(listRow)
 const typeName={linear:'線性',radial:'橢圓',rect:'矩形'}
 p.masks.forEach((it,i)=>btn((i+1)+'. '+typeName[it.type],()=>{maskIndex=i;place();panel()},listRow,i===maskIndex?'active':''))
 let actRow=document.createElement('div');actRow.className='chip-row';curBox.append(actRow)
 let showBtn=btn('按住顯示紅罩',null,actRow,'outline')
 held(showBtn,v=>{maskShow=v?maskIndex:-1;draw()})
 btn(m.invert?'已反轉':'反轉遮罩',()=>{remember();m.invert=!m.invert;draw();panel()},actRow,m.invert?'active':'')
 btn('移除',()=>{remember();p.masks.splice(maskIndex,1);maskIndex=p.masks.length-1;maskShow=-1;place();panel();draw()},actRow)
 if(m.type!=='linear')slider('羽化',m,'feather',0,100)
 accSection('遮罩區域獨立細調',true)
 slider('曝光 EV',m,'ev',-200,200)
 slider('對比',m,'contrast')
 slider('陰影',m,'shadow')
 slider('高光',m,'high')
 slider('色溫',m,'temp')
 slider('色偏',m,'tint')
 slider('飽和度',m,'sat')
 hint('在畫布上拖動藍色圓點調整範圍；按住「顯示紅罩」檢視實際影響區。')
}
function panel(){
 let prevScroll=root.scrollTop
 root.replaceChildren()
 let p=P()
 if(ws==='light'){
  accSection('直方圖',true);graph('hist',512,120);plotHist()
  accSection('基本光線',true)
  slider('曝光 EV',p,'ev',-200,200);slider('亮度',p,'light');slider('對比',p,'contrast')
  slider('陰影',p,'shadow');slider('高光',p,'high');slider('去朦朧',p,'dehaze')
  accSection('色調曲線',false);curveUI(p)
  accSection('拍攝資訊（EXIF）',!!currentExif)
  let eg=document.createElement('div');eg.className='exif-grid';curBox.append(eg)
  let exRows=currentExif?[
   ['設備',currentExif.camera||'—'],
   ['鏡頭',currentExif.lens||'—'],
   ['參數',[currentExif.focal?currentExif.focal+'mm':'',currentExif.aperture?'f/'+currentExif.aperture:'',currentExif.shutter?fmtShutter(currentExif.shutter):'',currentExif.iso?'ISO '+currentExif.iso:''].filter(Boolean).join(' · ')||'—'],
   ...(currentExif.date?[['日期',currentExif.date]]:[]),
   ...(currentExif.software?[['軟體',currentExif.software]]:[]),
   ...(currentExif.desc?[['註記',currentExif.desc]]:[]),
   ...(dims?[['尺寸',dims.W+' × '+dims.H]]:[])
  ]:[['狀態','未偵測到 EXIF 拍攝資訊（可顯示相機、鏡頭與膠片掃描資訊）']]
  exRows.forEach(([k,v])=>{
   let ke=document.createElement('div');ke.className='exif-k';ke.textContent=k
   let ve=document.createElement('div');ve.className='exif-v';ve.textContent=v
   eg.append(ke,ve)
  })
 }else if(ws==='color'){
  accSection('白平衡與彩度',true)
  slider('色溫',p,'temp');slider('色偏',p,'tint');slider('飽和度',p,'sat')
  accSection('主色色卡',true);localUI(p)
  accSection('HSL 八色混合',false)
  let bar=row()
  ;[...'紅橙黃綠青藍紫洋'].forEach((n,i)=>{
   let b=btn(n,()=>{color=i;panel()},bar,i===color?'active':'')
   b.innerHTML='<span style="background:hsl('+[0,30,60,120,182,220,270,322][i]+' 70% 52%)"></span>'+n
  })
  slider('色相',p.hsl,3*color,-60,60);slider('飽和度',p.hsl,3*color+1);slider('明度',p.hsl,3*color+2)
  accSection('色彩分級（三色輪）',false);wheelUI(p)
 }else if(ws==='detail'){
  accSection('質感與銳利',true)
  slider('清晰度',p,'clarity');slider('銳化',p,'sharpen',0,100)
  accSection('暗角（Vignette）',true)
  slider('暗角強度',p,'vignette');slider('暗角範圍',p,'vigMid',0,100,()=>{},1,50);slider('暗角羽化',p,'vigFeather',0,100,()=>{},1,60)
  accSection('底片顆粒（Film Grain）',true)
  slider('顆粒強度',p,'grain',0,60);slider('顆粒粗細',p,'grainSize',0,100,()=>{},1,35);slider('粗糙度',p,'grainRough',0,100,()=>{},1,50)
 }else if(ws==='mask'){
  maskUI(p)
 }else if(ws==='crop'){
  cropUI(p)
 }
 root.scrollTop=prevScroll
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
function rasterPreview(file,max,exif=null){
 bitmap=file
 const W=file.width,H=file.height,[w,h]=fitSize(W,H,max),[tw,th]=fitSize(w,h,166)
 let ctx=surface(w,h),t=surface(tw,th)
 ctx.imageSmoothingQuality='high';ctx.drawImage(file,0,0,w,h);t.drawImage(ctx.canvas,0,0,tw,th)
 const small=ctx.getImageData(0,0,w,h).data,thumb=t.getImageData(0,0,tw,th).data
 ctx.canvas.width=t.canvas.width=1
 worker.postMessage({compat:true,W,H,w,h,tw,th,small,thumb,exif},[small.buffer,thumb.buffer])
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
  let [pic,exif]=await Promise.all([createImageBitmap(file,{imageOrientation:'from-image'}),parseImageExif(file)])
  if(compat)rasterPreview(pic,max,exif)
  else worker.postMessage({raw,file:pic,max,exif},[pic])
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
  let nm=document.createElement('span');nm.className='batch-name';nm.textContent=it.file.name+(it.label?'  ['+it.label+']':'');nm.title=it.file.name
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
 if($('bToRoll'))$('bToRoll').disabled=!batchQueue.length||batchRunning
}
function openBatch(initialFiles=[]){
 if(!ready||busy)return toast(busy?'請先等候目前作業完成。':'請先載入照片。')
 saveCurrentToRoll()
 const hasRealRoll=roll.length>0&&!(roll.length===1&&roll[0].file===demo)
 if(initialFiles.length){
  batchQueue=[...batchQueue,...initialFiles.map(f=>({file:f,st:'wait',msg:'等待中',customP:null,label:''}))]
 }else if(hasRealRoll){
  batchQueue=roll.map(it=>({file:it.file,st:'wait',msg:'等待中',customP:copy(it.state.p),label:it.state.name}))
 }
 dialog('<h2>批量處理與匯出</h2>'+
  '<div class="batch-meta"><span>目前畫面：<strong id="bRecipe"></strong></span><span><span id="bCount"></span></span></div>'+
  '<div class="batch-actions" style="margin-top:0"><button id="bAdd" class="outline">加入多張照片</button><button id="bToRoll" class="outline">載入膠片列逐張細調</button><button id="bClear" class="outline" style="flex:0 0 60px">清空</button></div>'+
  '<div id="bList" class="batch-list"></div>'+
  '<label style="font-size:12px;color:var(--sub)">參數套用方式<select id="bParamMode"><option value="perPhoto">每張使用各自的獨立參數（含各自裁切與遮罩）</option><option value="currentAll">全部統一套用目前畫面配方（不含裁切與遮罩）</option></select></label>'+
  '<div class="batch-grid"><label>格式<select id="bFormat"><option value="jpeg">JPG · 品質 96%</option><option value="png">PNG · 無損</option></select></label>'+
  '<label>尺寸<select id="bRes"><option value="0">完整尺寸</option><option value="2560">長邊 ≤ 2560</option><option value="1440">長邊 ≤ 1440</option></select></label></div>'+
  '<label style="font-size:12px;color:var(--sub)">匯出方式<select id="bMode"><option value="zip">打包成單一 ZIP 一次下載（推薦）</option><option value="each">逐張自動下載</option></select></label>'+
  '<label><input type="checkbox" id="bBar">另在下方加上五色色卡</label>'+
  '<div id="bProgWrap" hidden><div class="bprog"><div id="bBarFill"></div></div><p id="bStatus" style="margin:4px 0 8px"></p></div>'+
  '<div id="bDone" hidden></div>'+
  '<div class="batch-actions"><button id="bStart" class="primary">開始批量處理</button><button id="bStop" class="outline" hidden>取消</button></div>')
 $('bRecipe').textContent=state.name
 $('bAdd').onclick=()=>{batchAppendMode=false;$('batchFiles').click()}
 $('bToRoll').onclick=()=>{let fs=batchQueue.map(x=>x.file);closeModal();addFilesToRoll(fs,false)}
 $('bClear').onclick=()=>{batchQueue=[];renderBatchList();updateBatchButtons()}
 $('bStart').onclick=()=>runBatch()
 $('bStop').onclick=()=>{batchCancel=true;batchWorker?.terminate();batchWorker=null;if($('bStatus'))$('bStatus').textContent='正在取消…'}
 renderBatchList();updateBatchButtons()
}
$('batchFiles').onchange=e=>{
 let fs=[...e.target.files];e.target.value=''
 if(!fs.length)return
 if(batchAppendMode){batchAppendMode=false;addFilesToRoll(fs,true);return}
 if(!$('modal').open||!$('bList'))openBatch(fs)
 else{batchQueue.push(...fs.map(f=>({file:f,st:'wait',msg:'等待中',customP:null,label:''})));renderBatchList();updateBatchButtons()}
}
all('.batchBtn').forEach(b=>b.onclick=()=>{saveCurrentToRoll();openBatch()})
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
 const opt={format:$('bFormat').value,max:+$('bRes').value,withBar:$('bBar').checked,mode:$('bMode').value,paramMode:$('bParamMode').value,p:copyColorRecipe().p}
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
   let itemP=(opt.paramMode==='perPhoto'&&it.customP)?it.customP:opt.p
   let blob=await processOneBatchFile(it.file,{...opt,p:itemP},s=>{if($('bStatus'))$('bStatus').textContent='('+(i+1)+'/'+batchQueue.length+') '+it.file.name+' · '+s})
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
