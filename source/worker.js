// Holds the untouched source and answers preview, 1:1 detail and export requests.
// `full` = decoded samples (RAW, PNG). `source` = browser-decoded JPEG. Both keep the file's own colour numbers.
const MAX_PIXELS=1<<28
let full=null,source=null,ch=4,bits=8,W,H,small,sch=4,w,h,thumb,tWidth,tHeight,hasAlpha=false
let file=null,format='',icc=null,exifBlock=null,exif=null,toScreen=null,canvasSpace='srgb',noise={}
function check(x,y){
 if(!x||!y)throw Error('無法辨認照片尺寸。')
 if(x*y>MAX_PIXELS||Math.max(x,y)>65500)throw Error('照片超過瀏覽器能處理的 2.68 億像素。')
}
function size(x,y,max){let s=max?Math.min(1,max/Math.max(x,y)):1;return [Math.max(1,Math.round(x*s)),Math.max(1,Math.round(y*s))]}
function canvas(w,h){
 let c=new OffscreenCanvas(w,h),ctx=c.getContext('2d',{willReadFrequently:true,colorSpace:canvasSpace})
 if(!ctx||c.width!==w||c.height!==h)throw Error('畫布空間不足。')
 return ctx
}
// Area average with fractional edges, so downscaling neither skips nor doubles pixels.
function sampler(a,W,H,ch,w,h){
 const b=new a.constructor(w*h*ch),int=!(a instanceof Float32Array)
 const spans=(N,n)=>{
  const at=new Int32Array(n+1),pos=[],k=[]
  for(let i=0;i<n;i++){const s=i*N/n,e=(i+1)*N/n;for(let j=Math.floor(s);j<Math.min(N,Math.ceil(e-1e-9));j++){pos.push(j);k.push(Math.min(e,j+1)-Math.max(s,j))}at[i+1]=pos.length}
  return {at,pos:Int32Array.from(pos),k:Float64Array.from(k)}
 }
 const X=spans(W,w),Y=spans(H,h),line=new Float32Array(w*ch),area=(W/w)*(H/h),{at,pos,k}=X
 return {b,run(from,to){for(let y=from;y<to;y++){
  line.fill(0)
  for(let j=Y.at[y];j<Y.at[y+1];j++){
   const base=Y.pos[j]*W*ch,fy=Y.k[j]
   for(let x=0,o=0;x<w;x++,o+=ch)for(let i=at[x];i<at[x+1];i++){
    const n=base+pos[i]*ch,q=k[i]*fy;line[o]+=a[n]*q;line[o+1]+=a[n+1]*q;line[o+2]+=a[n+2]*q;if(ch===4)line[o+3]+=a[n+3]*q
   }
  }
  for(let i=0,o=y*w*ch;i<line.length;i++)b[o+i]=int?Math.round(line[i]/area):line[i]/area
 }}}
}
function resample(...q){const s=sampler(...q);s.run(0,q[5]);return s.b}
function region(x,y,rw,rh){
 if(source){let c=canvas(rw,rh);c.drawImage(source,-x,-y);return c.getImageData(0,0,rw,rh).data}
 if(x===0&&rw===W)return full.subarray(y*W*ch,(y+rh)*W*ch)
 const o=new full.constructor(rw*rh*ch);for(let j=0;j<rh;j++)o.set(full.subarray(((y+j)*W+x)*ch,((y+j)*W+x+rw)*ch),j*rw*ch)
 return o
}
function scaled(x,y,rw,rh,dw,dh){
 if(dw===rw&&dh===rh)return region(x,y,rw,rh)
 if(source){let c=canvas(dw,dh);c.imageSmoothingQuality='high';c.drawImage(source,x,y,rw,rh,0,0,dw,dh);return c.getImageData(0,0,dw,dh).data}
 return resample(region(x,y,rw,rh),rw,rh,ch,dw,dh)
}
const cut=(a,W,c)=>(x,y,w,h)=>{let o=new a.constructor(w*h*c);for(let j=0;j<h;j++)o.set(a.subarray(((y+j)*W+x)*c,((y+j)*W+x+w)*c),j*w*c);return o}
function smallNoise(){return noise.small||=measureNoise(cut(small,w,sch),w,h,sch)}
function hasGeom(c){return !!(c&&(c.x>1e-4||c.y>1e-4||c.w<.9999||c.h<.9999||c.angle||c.rot||c.flipH||c.flipV))}
// True when the settings cannot change a single pixel (crop is judged separately).
function neutral(p){
 return !['ev','light','contrast','temp','tint','shadow','high','sat','dehaze','clarity','sharpen','vignette','grain','nrL','nrC','ai'].some(k=>p[k])
  &&!p.curve.some(Boolean)&&!p.hsl.some(Boolean)&&!p.wheels.some(x=>x[1])&&!(p.local||[]).some(l=>l.h||l.s||l.l||l.power)
  &&!(p.masks||[]).some(m=>!m.hidden&&(m.ev||m.contrast||m.shadow||m.high||m.temp||m.tint||m.sat))
}
// Can this browser hand over JPEG numbers without converting them? Checked once with a one-pixel P3 image.
let rawNumbers
async function canReadNumbers(){
 if(rawNumbers===undefined)try{
  let e=pngEncoder(1,1,3,8,makeICC('p3'));await e.push(Uint8Array.of(200,40,90),1)
  let b=await createImageBitmap(await e.finish(),{colorSpaceConversion:'none'}),c=new OffscreenCanvas(1,1).getContext('2d');c.drawImage(b,0,0)
  let d=c.getImageData(0,0,1,1).data;rawNumbers=Math.abs(d[0]-200)<2&&Math.abs(d[1]-40)<2&&Math.abs(d[2]-90)<2
 }catch{rawNumbers=false}
 return rawNumbers
}
function setSpace(p3Screen,kindHint){
 let prof=icc&&parseICC(icc),kind=kindHint||(prof?classify(prof):'srgb')
 if(!icc)icc=makeICC(kind==='p3'?'p3':'srgb')
 const target=kind!=='srgb'&&p3Screen?'p3':'srgb'
 toScreen=kind==='srgb'||kind===target?null:displayTransform(prof||parseICC(icc),target)
 return {screen:target==='p3'?'display-p3':'srgb',space:{srgb:'sRGB',p3:'Display P3',matrix:'廣色域'}[kind]}
}
async function decodeRaw(q){
 postMessage({status:'正在解碼 RAW…'})
 const wasmBinary=Uint8Array.from(atob(BINARY),c=>c.charCodeAt(0)),lib=await Ba({wasmBinary}),r=new lib.LibRaw()
 // Display P3 output, camera white balance, no automatic brightening.
 const bytes=new Uint8Array(await q.file.arrayBuffer())
 r.open(bytes,{outputColor:7,outputBps:16,useCameraWb:true,highlight:2,noAutoBright:true,gamm:[1/2.4,12.92,0,0,0,0]})
 let meta=r.metadata(true);check(meta.raw_width||meta.width,meta.raw_height||meta.height)
 let im
 if(meta.filters===9)try{im=await xtransDecode(meta,r.rawImageData(),bytes)}catch{}
 im||=r.imageData()
 if(im.colors===1&&im.bits===16&&im.data.length===im.width*im.height){const g=im.data,o=new Uint16Array(g.length*3);for(let i=0,k=0;i<g.length;i++){o[k++]=g[i];o[k++]=g[i];o[k++]=g[i]}im.data=o}
 if(im.bits!==16||!(im.data instanceof Uint16Array)||im.data.length!==im.width*im.height*3)throw Error('沒有取得完整的 16 位元影像，可能是不支援的壓縮格式。')
 let s=x=>(x||'').trim(),make=s(meta.camera_make),model=s(meta.camera_model),L=meta.lens||{},M=L.makernotes||{},r1=x=>x?Math.round(x*10)/10:0
 let camera=model?(make&&!model.toLowerCase().startsWith(make.toLowerCase())?make+' '+model:model):make||'RAW',lens=s(L.Lens||M.Lens),lm=s(L.LensMake)
 if(lens&&lm&&!lens.toLowerCase().startsWith(lm.toLowerCase()))lens=lm+' '+lens
 if(!lens&&(L.MinFocal||M.MinFocal)){let a=Math.round(L.MinFocal||M.MinFocal),b=Math.round(L.MaxFocal||M.MaxFocal||a),f=r1(L.MaxAp4MinFocal||M.MaxAp);lens=[lm,(a===b?a:a+'-'+b)+'mm',f?'f/'+f:''].filter(Boolean).join(' ')}
 let d=meta.timestamp>0?new Date(meta.timestamp*1000):null,z=n=>String(n).padStart(2,'0')
 let info={camera,make,model,lens,focal:r1(meta.focal_len),focal35:Math.round(L.FocalLengthIn35mmFormat||M.FocalLengthIn35mmFormat||0),aperture:r1(meta.aperture),shutter:meta.shutter||0,iso:Math.round(meta.iso_speed||0),software:s(meta.software),desc:s(meta.desc),
  date:d?[d.getFullYear(),z(d.getMonth()+1),z(d.getDate())].join(':')+' '+[d.getHours(),d.getMinutes(),d.getSeconds()].map(z).join(':'):''}
 r.delete()
 postMessage({decoded:{full:im.data,W:im.width,H:im.height,exif:info}},[im.data.buffer])
}
async function load(q){
 file=q.file;let hint
 if(q.decoded){
  ;({full,W,H,exif}=q.decoded);ch=3;bits=16;format='raw';hint='p3';exifBlock=buildExif(exif)
 }else{
  const head=new Uint8Array(await file.slice(0,8).arrayBuffer())
  if(head[0]===137){
   format='png';let d=await decodePNG(new Uint8Array(await file.arrayBuffer()));exifBlock=d.exif||null
   if(d.interlaced)source=await createImageBitmap(file,{premultiplyAlpha:'none'})
   else({W,H,full,ch,bits,hasAlpha,icc}=d)
  }else{
   format='jpeg';let m=readJpegMeta(new Uint8Array(await file.slice(0,1<<24).arrayBuffer()));check(m.w,m.h);exifBlock=m.exif
   let prof=m.icc&&m.comps===3&&parseICC(m.icc)
   if(prof&&await canReadNumbers()){icc=m.icc;source=await createImageBitmap(file,{imageOrientation:'from-image',colorSpaceConversion:'none'})}
   else{
    // No usable profile numbers: let the browser convert, into P3 when the photo carries any profile.
    if(m.icc&&q.p3Screen){canvasSpace='display-p3';hint='p3'}
    source=await createImageBitmap(file,{imageOrientation:'from-image'})
   }
  }
  if(source){W=source.width;H=source.height;if(format==='png')hasAlpha=true}
  exif=parseExif(exifBlock)
 }
 check(W,H)
 const info=setSpace(q.p3Screen,hint)
 ;[w,h]=size(W,H,q.max);[tWidth,tHeight]=size(w,h,200)
 small=scaled(0,0,W,H,w,h);sch=ch;thumb=resample(small,w,h,sch,tWidth,tHeight)
 postMessage({ready:true,...info,bits,W,H,w,h,tWidth,tHeight,exif,format,original:show(small,blank(),w,h,sch)})
}
// 8-bit pixels for the screen.
function show(a,p,w,h,c,extra={}){
 const data=render(a,p,w,0,!!extra.mask,{row0:0,totalH:h,...extra,ch:c})
 if(toScreen&&!extra.mask)toScreen(data)
 return data
}
let cached={},smallStore={},turnNo=0,newest=0
// Runs beside the preview, in short steps, and gives up as soon as the person moves something again.
async function detail(q,no){
 const stale=()=>no!==turnNo||q.id!==newest
 const {x,y,w:rw,h:rh,dw,dh}=q.detail,native=dw===rw&&dh===rh,nr=wantsNoise(q.p)&&!q.orig,key=[x,y,rw,rh,dw,dh].join()
 const pad=native&&!q.orig?(nr?NR_PAD:2):0,x0=Math.max(0,x-pad),y0=Math.max(0,y-pad),X=Math.min(W,x+rw+pad),Y=Math.min(H,y+rh+pad),bw=native?X-x0:dw,bh=native?Y-y0:dh
 const id=key+pad
 if(cached.id!==id){
  let a
  if(native||source)a=native?region(x0,y0,bw,bh):scaled(x,y,rw,rh,dw,dh)
  else{const s=sampler(region(x,y,rw,rh),rw,rh,ch,dw,dh);for(let j=0;j<dh;j+=16){s.run(j,Math.min(dh,j+16));await breathe();if(stale())return}a=s.b}
  cached={id,a}
 }
 let a=cached.a,k=dw/rw
 if(nr)a=await clean(a,bw,bh,ch,q.p,native?noise.full||=measureNoise(region,W,H,ch):cached.noise||=measureNoise(cut(a,bw,ch),bw,bh,ch),cached.store||={},true)
 if(stale())return
 const ex=native?{row0:y0,col0:x0,totalW:W,totalH:H}:{row0:Math.round(y*k),col0:Math.round(x*k),totalW:Math.round(W*k),totalH:Math.round(H*k)}
 let data=await renderRows(a,q.orig?blank():q.p,bw,bh,ch,!q.orig&&!!q.mask,q.orig?ex:{...ex,clipWarn:q.clipWarn,maskShow:q.maskShow??-1},toScreen&&(q.orig||!q.mask)?toScreen:null,Math.max(8,Math.ceil(9e4/bw)),stale)
 if(!data)return
 if(pad)data=cut(data,bw,4)(x-x0,y-y0,rw,rh)
 postMessage({detail:q.detail,orig:!!q.orig,id:q.id,data},[data.buffer])
}
// Quarter turns and flips copy pixels exactly. Free angles use Catmull-Rom interpolation at full depth.
function turn(a,sw,sh,c,g,cx,cy,cw,chh,rw,rh){
 const o=new a.constructor(cw*chh*c),rad=(g.angle||0)*Math.PI/180,ar=Math.abs(rad),rot=((g.rot||0)%360+360)%360
 const zoom=ar>1e-4?Math.cos(ar)+Math.sin(ar)*Math.max(rw/rh,rh/rw):1,t=rot*Math.PI/180+rad,co=Math.cos(t),si=Math.sin(t),fx=(g.flipH?-1:1)/zoom,fy=(g.flipV?-1:1)/zoom
 const top=a instanceof Uint16Array?65535:255,cub=t=>[((2-t)*t-1)*t/2,((3*t-5)*t*t+2)/2,((4-3*t)*t+1)*t/2,(t-1)*t*t/2]
 for(let y=0,k=0;y<chh;y++)for(let x=0;x<cw;x++){
  let u=(x+cx+.5-rw/2)*fx,v=(y+cy+.5-rh/2)*fy,X=u*co+v*si+sw/2-.5,Y=-u*si+v*co+sh/2-.5
  if(ar<=1e-4){let i=(Math.round(Y)*sw+Math.round(X))*c;for(let j=0;j<c;j++)o[k++]=a[i+j];continue}
  let ix=Math.floor(X),iy=Math.floor(Y),A=cub(X-ix),B=cub(Y-iy)
  for(let j=0;j<c;j++){
   let s=0;for(let n=0;n<4;n++){let r=clamp(iy-1+n,0,sh-1)*sw,l=0;for(let m=0;m<4;m++)l+=A[m]*a[(r+clamp(ix-1+m,0,sw-1))*c+j];s+=B[n]*l}
   o[k++]=clamp(Math.round(s),0,top)
  }
 }
 return o
}
function jpegEncoder(W,H,c,icc,exif){
 const cv=new OffscreenCanvas(W,H),ctx=cv.getContext('2d',{alpha:false});let y=0
 if(ctx){ctx.fillStyle='#fff';ctx.fillRect(W-1,H-1,1,1)}
 if(!ctx||ctx.getImageData(W-1,H-1,1,1).data[0]!==255)throw Error('這台裝置無法建立這麼大的 JPG。請改選 PNG 或 TIFF，仍可保留完整尺寸。')
 return {
  async push(a,rows){
   let d=a instanceof Uint8ClampedArray?a:new Uint8ClampedArray(W*rows*4)
   if(d!==a)for(let i=0,k=0;i<d.length;i+=4,k+=c){let A=c===4?a[k+3]/255:1;for(let j=0;j<3;j++)d[i+j]=255+(a[k+j]-255)*A;d[i+3]=255}
   ctx.putImageData(new ImageData(d,W,rows),0,y);y+=rows
  },
  async finish(){
   let b=await cv.convertToBlob({type:'image/jpeg',quality:1});cv.width=1
   if(b.type!=='image/jpeg'||!b.size)throw Error('JPG 編碼失敗，請改選 PNG 或 TIFF。')
   return jpegWithMeta(b,exif,icc)
  }
 }
}
async function save({p,max,format:want,withBar}){
 const [x,y]=size(W,H,max),same=x===W&&y===H,kind=want==='auto'?(bits===16&&format==='raw'?'tiff':format):want
 // Nothing was changed: hand back the original file, byte for byte.
 if(neutral(p)&&!hasGeom(p.crop)&&same&&!withBar&&kind===format)return postMessage({blob:file,x:W,y:H,untouched:true})
 let piece=null
 const wide=kind==='tiff'||kind==='png'&&bits===16,c=hasAlpha?4:3
 const base=same?null:scaled(0,0,W,H,x,y),fetch=(r,n)=>{
  if(base)return base.subarray(r*x*ch,(r+n)*x*ch)
  if(!source)return region(0,r,x,n)
  // Taking a piece out of a browser-decoded photo is slow on some phones, so take a few large ones.
  if(!piece||r<piece.r||r+n>piece.r+piece.n){const k=Math.min(y-r,Math.max(n,Math.ceil(4e6/x)));piece={r,n:k,a:region(0,r,x,k)}}
  return piece.a.subarray((r-piece.r)*x*4,(r-piece.r+n)*x*4)
 }
 const plain=neutral(p),nr=wantsNoise(p),sigma=nr&&(same?noise.full||=measureNoise(region,W,H,ch):measureNoise(cut(base,x,ch),x,y,ch))
 const g=p.crop||blank().crop,rot=((g.rot||0)%360+360)%360,side=rot===90||rot===270,rw=side?y:x,rh=side?x:y,turned=!!(rot||g.angle||g.flipH||g.flipV)
 const cx=clamp(Math.round((g.x||0)*rw),0,rw-1),cy=clamp(Math.round((g.y||0)*rh),0,rh-1),cw=clamp(Math.round((g.w??1)*rw),1,rw-cx),chh=clamp(Math.round((g.h??1)*rh),1,rh-cy)
 const bar=withBar?Math.max(1,Math.round(Math.min(cw,chh)*.12)):0,outH=chh+bar
 const ex=exifBlock?(kind==='tiff'?exif:patchExif(exifBlock,cw,outH)):null
 const enc=kind==='jpeg'?jpegEncoder(cw,outH,c,icc,ex):kind==='png'?pngEncoder(cw,outH,c,wide?16:8,icc,ex):tiffEncoder(cw,outH,c,icc,ex)
 const STEP=p.ai?512:nr?Math.max(256,Math.min(384,Math.ceil(1.5e6/x))):turned?256:Math.max(48,Math.min(256,Math.ceil(4e5/x))),pad=nr?NR_PAD:p.clarity||p.sharpen?2:0,from=turned?0:cy,to=turned?y:cy+chh,all=turned?new (wide?Uint16Array:Uint8Array)(x*y*c):null
 const busy=[],finish=async()=>{
  const {i,n,work}=busy.shift(),out=await work
  if(turned)all.set(out,i*x*c);else await enc.push(out,n)
  postMessage({status:'輸出中 '+Math.round((i+n-from)*(turned?80:100)/(to-from))+'%'})
 }
 const ahead=p.ai||plain?1:crew().length+1
 for(let i=from;i<to;i+=STEP){
  const n=Math.min(STEP,to-i),a0=Math.max(0,i-pad),rows=Math.min(y,i+n+pad)-a0
  const q={p,W:x,H:y,ch,a0,rows,skip:i-a0,n,wide,c,cx:turned?0:cx,cw:turned?x:cw,nr:!!nr&&!p.ai,plain,sigma,screen:kind==='jpeg'&&c===3&&!turned}
  const here=async()=>{let a=fetch(a0,rows);if(p.ai)a=await clean(a,x,rows,ch,p,sigma);return makeStrip(a,q)}
  let work
  if(ahead===1)work=here()
  else{const a=fetch(a0,rows).slice();work=delegate({strip:q,a},[a.buffer]).catch(here)}
  busy.push({i,n,work});if(busy.length>=ahead)await finish()
 }
 while(busy.length)await finish()
 if(turned)for(let i=0;i<chh;i+=STEP){let n=Math.min(STEP,chh-i);await enc.push(turn(all,x,y,c,g,cx,cy+i,cw,n,rw,rh),n)}
 if(bar){
  const {colors}=palette(render(small,p,w,0,false,{row0:0,totalH:h,ch:sch})),m=wide?257:1
  const one=new (wide?Uint16Array:Uint8Array)(cw*c);for(let i=0;i<cw;i++){let k=colors[Math.min(4,Math.floor(i*5/cw))]||[255,255,255,255];for(let j=0;j<c;j++)one[i*c+j]=(k[j]??255)*m}
  for(let i=0;i<bar;i+=STEP){let n=Math.min(STEP,bar-i),o=new one.constructor(cw*c*n);for(let r=0;r<n;r++)o.set(one,r*cw*c);await enc.push(o,n)}
 }
 postMessage({status:'寫入檔案…'})
 postMessage({blob:await enc.finish(),x:cw,y:outH})
}
// Slow phones get a smaller picture while a finger is moving. The full preview follows on release.
let late=0,level=0
const LITE=[1,.72,.5],lite=[]
function liteSource(){
 if(!lite[level]){const [lw,lh]=size(w*LITE[level],h*LITE[level]);lite[level]={a:resample(small,w,h,sch,lw,lh),w:lw,h:lh,store:{}}}
 return lite[level]
}
async function preview(q){
 if(q.mask)q.p.local=q.p.local.slice(0,q.index+1)
 const t=performance.now(),fast=q.live&&level&&!q.p.ai,s=fast?liteSource():{a:small,w,h,store:smallStore};let a=s.a
 if(wantsNoise(q.p))a=await clean(a,s.w,s.h,sch,q.p,fast?s.noise||=measureNoise(cut(s.a,s.w,sch),s.w,s.h,sch):smallNoise(),s.store)
 let stats={};const convert=toScreen&&!q.mask,wantStats=!q.mask&&!q.noStats
 const data=await renderRows(a,q.p,s.w,s.h,sch,!!q.mask,{row0:0,totalH:s.h,clipWarn:!!q.clipWarn,maskShow:q.maskShow??-1},convert&&!wantStats?toScreen:null)
 if(wantStats){stats=palette(data);if(convert)toScreen(data)}
 if(q.live&&!q.p.ai){const ms=performance.now()-t;late=ms>40?late+1:0;if(late>3&&level<2){level++;late=0}}
 postMessage({data,id:q.id,w:s.w,h:s.h,...stats},[data.buffer])
}
// Previews and exports run in order. Close-ups and look thumbnails wait in the slow lane, so they never hold up a slider.
let queue=Promise.resolve(),slow=Promise.resolve()
onmessage=({data:q})=>{
 if(q.detail||q.thumb){if(q.detail)newest=q.id;const no=turnNo;slow=slow.then(()=>queue).then(()=>handle(q,no))}
 else{turnNo++;queue=queue.then(()=>handle(q))}
}
async function handle(q,no){
 try{
  if(q.raw)await decodeRaw(q)
  else if(q.file)await load(q)
  else if(q.save)await save(q.save)
  else if(q.detail)await detail(q,no)
  else if(q.thumb){let data=show(thumb,q.p,tWidth,tHeight,sch);postMessage({thumb:q.thumb,data},[data.buffer])}
  else await preview(q)
 }catch(e){
  let m=e.message||String(e)
  if(/memory|allocation|array length|Array buffer/i.test(m))m='記憶體不足。請關閉其他分頁後再試'+(q.raw?'；RAW 解碼器最多只能使用 2 GB 記憶體。':'。')
  else if(q.raw&&!/^照片|^無法/.test(m))m='解碼器還不支援這個檔案，可能是太新的相機或特殊壓縮格式。可以先用 Adobe DNG Converter 或相機廠商的軟體轉成 DNG 再開。'+(m.includes('[object')?'':'（'+m+'）')
  postMessage({error:(q.raw?'RAW 解碼失敗。':'')+m,failedLoad:!!q.file})
 }
}
