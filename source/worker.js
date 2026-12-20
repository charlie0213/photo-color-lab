let full,small,thumb,source,W,H,w,h,tWidth,tHeight,exifData=null
function check(x,y){
 if(!x||!y||x*y>105000000||Math.max(x,y)>16000)throw Error('尺寸超限或無法辨認。上限 1.05 億像素、長邊 16000。')
}
function size(x,y,max){
 let s=Math.min(1,max/Math.max(x,y));return [Math.max(1,Math.round(x*s)),Math.max(1,Math.round(y*s))]
}
function canvas(w,h){
 let c=new OffscreenCanvas(w,h),ctx=c.getContext('2d',{willReadFrequently:true})
 if(!ctx||c.width!==w||c.height!==h)throw Error('畫布空間不足，請選擇縮小輸出。')
 return ctx
}
function reduce(a,W,H,w,h){
 let b=new Uint16Array(w*h*3)
 for(let y=0,z=0;y<h;y++)for(let x=0;x<w;x++){
  let r=0,g=0,B=0,k=0
  for(let j=Math.floor(y*H/h);j<Math.floor((y+1)*H/h);j++)for(let i=Math.floor(x*W/w);i<Math.floor((x+1)*W/w);i++){
   let n=(j*W+i)*3;r+=a[n];g+=a[n+1];B+=a[n+2];k++
  }
  b[z++]=Math.round(r/k);b[z++]=Math.round(g/k);b[z++]=Math.round(B/k)
 }
 return b
}
function hasGeom(c){
 return !!(c&&(c.x>1e-4||c.y>1e-4||c.w<.9999||c.h<.9999||c.angle||c.rot||c.flipH||c.flipV))
}
function applyGeomOffscreen(srcCanvas,c){
 let sw=srcCanvas.width,sh=srcCanvas.height
 let rot=((c.rot||0)%360+360)%360
 let rw=rot===90||rot===270?sh:sw,rh=rot===90||rot===270?sw:sh
 // Step 1: Rotate + Flip + Straighten (with inscribed scale to avoid black corners)
 let tCtx=canvas(rw,rh)
 let rad=(c.angle||0)*Math.PI/180,ar=Math.abs(rad)
 let zoom=ar>1e-4?(Math.cos(ar)+Math.sin(ar)*Math.max(rw/rh,rh/rw)):1
 tCtx.save()
 tCtx.translate(rw/2,rh/2)
 tCtx.scale((c.flipH?-1:1)*zoom,(c.flipV?-1:1)*zoom)
 tCtx.rotate(rot*Math.PI/180+rad)
 tCtx.drawImage(srcCanvas,-sw/2,-sh/2)
 tCtx.restore()
 // Step 2: Crop rectangle
 let cx=Math.max(0,Math.min(rw-1,Math.round((c.x||0)*rw)))
 let cy=Math.max(0,Math.min(rh-1,Math.round((c.y||0)*rh)))
 let cw=Math.max(1,Math.min(rw-cx,Math.round((c.w??1)*rw)))
 let ch=Math.max(1,Math.min(rh-cy,Math.round((c.h??1)*rh)))
 if(cx===0&&cy===0&&cw===rw&&ch===rh)return tCtx.canvas
 let outCtx=canvas(cw,ch)
 outCtx.drawImage(tCtx.canvas,cx,cy,cw,ch,0,0,cw,ch)
 tCtx.canvas.width=1
 return outCtx.canvas
}
async function loadFile({file,max,raw,decoded,...d}){
 let info=''
 if(raw){
  postMessage({status:'正在解碼 RAW 感光資料…'})
  const wasmBinary=Uint8Array.from(atob(BINARY),c=>c.charCodeAt(0))
  let lib=await Ba({wasmBinary}),r=new lib.LibRaw()
  r.open(new Uint8Array(file),{outputColor:1,outputBps:16,useCameraWb:true,highlight:2,gamm:[1/2.4,12.92]})
  let meta=r.metadata(true)
  check(meta.raw_width||meta.width,meta.raw_height||meta.height)
  let im=r.imageData()
  W=im.width;H=im.height;check(W,H)
  if(im.bits!==16||!(im.data instanceof Uint16Array)||im.data.length!==W*H*3)throw Error('沒有取得完整 16 位元 RGB（可能為不支援的壓縮子格式）。')
  full=im.data
  let make=(meta.camera_make||'').trim(),model=(meta.camera_model||'').trim()
  let cam=model?(make&&!model.toLowerCase().startsWith(make.toLowerCase())?make+' '+model:model):(make||'RAW')
  info=cam+' · RGB 16 bit'
  let lObj=meta.lens||{},lmk=lObj.makernotes||{}
  let lensName=(lObj.Lens||lmk.Lens||'').trim()
  let lMake=(lObj.LensMake||'').trim()
  if(lensName&&lMake&&!lensName.toLowerCase().startsWith(lMake.toLowerCase()))lensName=lMake+' '+lensName
  if(!lensName&&(lObj.MinFocal||lmk.MinFocal)){
   let f1=Math.round(lObj.MinFocal||lmk.MinFocal),f2=Math.round(lObj.MaxFocal||lmk.MaxFocal||f1)
   let ap=lObj.MaxAp4MinFocal||lmk.MaxAp||0
   lensName=(lMake?lMake+' ':'')+(f1===f2?f1+'mm':f1+'-'+f2+'mm')+(ap?' f/'+(Math.round(ap*10)/10):'')
  }
  exifData={
   camera:cam,
   make,
   model,
   lens:lensName,
   focal:meta.focal_len?Math.round(meta.focal_len*10)/10:0,
   focal35:Math.round(lObj.FocalLengthIn35mmFormat||lmk.FocalLengthIn35mmFormat||0),
   aperture:meta.aperture?Math.round(meta.aperture*10)/10:0,
   shutter:meta.shutter||0,
   iso:meta.iso_speed?Math.round(meta.iso_speed):0,
   software:(meta.software||'').trim(),
   desc:(meta.desc||'').trim(),
   date:meta.timestamp>0?new Date(meta.timestamp*1000).toISOString().slice(0,16).replace('T',' '):''
  }
  r.delete()
  postMessage({full,W,H,info,exif:exifData},[full.buffer]);return
 }else if(decoded){
  W=d.W;H=d.H;info=d.info;full=d.full;exifData=d.exif||null
  ;[w,h]=size(W,H,max);small=reduce(full,W,H,w,h)
  ;[tWidth,tHeight]=size(w,h,166);thumb=reduce(small,w,h,tWidth,tHeight)
 }else if(d.compat){
  W=d.W;H=d.H;check(W,H);w=d.w;h=d.h;tWidth=d.tw;tHeight=d.th;small=d.small;thumb=d.thumb;exifData=d.exif||null
  info='sRGB · 8 bit'
 }else{
  source=file;exifData=d.exif||null
  W=source.width;H=source.height;check(W,H)
  ;[w,h]=size(W,H,max);[tWidth,tHeight]=size(w,h,166)
  let ctx=canvas(w,h);ctx.imageSmoothingQuality='high';ctx.drawImage(source,0,0,w,h)
  small=ctx.getImageData(0,0,w,h).data
  let t=canvas(tWidth,tHeight);t.drawImage(ctx.canvas,0,0,tWidth,tHeight)
  thumb=t.getImageData(0,0,tWidth,tHeight).data
  info='sRGB · 8 bit'
 }
 postMessage({ready:true,info,W,H,w,h,tWidth,tHeight,exif:exifData,original:full?render(small,blank(),w):small})
}
async function save({p,max,format,withBar}){
 let [x,y]=size(W,H,max||Math.max(W,H))
 let ctx=canvas(x,y),raw=full&&(x===W?full:reduce(full,W,H,x,y))
 if(source)ctx.drawImage(source,0,0,x,y)
 for(let i=0;i<y;i+=128){
  let rows=Math.min(128,y-i)
  let a=raw?raw.subarray(i*x*3,(i+rows)*x*3):ctx.getImageData(0,i,x,rows).data
  let pixels=render(a,p,x,i*x,false,{row0:i,totalH:y})
  ctx.putImageData(new ImageData(pixels,x,rows),0,i)
  postMessage({status:'輸出中 '+Math.round((i+rows)*100/y)+'%'})
 }
 let imgCanvas=ctx.canvas
 if(hasGeom(p.crop)){
  imgCanvas=applyGeomOffscreen(ctx.canvas,p.crop)
  ctx.canvas.width=1
 }
 let fx=imgCanvas.width,fy=imgCanvas.height
 let bh=withBar?Math.max(1,Math.round(Math.min(fx,fy)*.12)):0
 let outCtx=bh||format==='jpeg'?canvas(fx,fy+bh):imgCanvas.getContext('2d')
 if(outCtx.canvas!==imgCanvas){
  if(format==='jpeg'){outCtx.fillStyle='#fff';outCtx.fillRect(0,0,fx,fy+bh)}
  outCtx.drawImage(imgCanvas,0,0)
  imgCanvas.width=1
 }
 if(bh){
  let {colors}=palette(render(small,p,w,0,false,{row0:0,totalH:h}))
  colors.forEach((c,i)=>{outCtx.fillStyle='rgb('+c.join(',')+')';outCtx.fillRect(Math.floor(i*fx/5),fy,Math.ceil(fx/5)+1,bh)})
 }
 let blob=await outCtx.canvas.convertToBlob({type:'image/'+format,quality:.96})
 if(!blob.size||blob.type!=='image/'+format)throw Error('此瀏覽器無法編碼所選格式。')
 outCtx.canvas.width=1
 postMessage({blob,x:fx,y:fy+bh})
}
let batch
onmessage=async({data:q})=>{
 try{
  if(q.probe)postMessage({compat:typeof OffscreenCanvas==='undefined'||typeof OffscreenCanvas.prototype.convertToBlob!=='function'})
  else if(q.file||q.compat||q.decoded)await loadFile(q)
  else if(q.begin){
   batch={...q,raw:full&&(q.x===W?full:reduce(full,W,H,q.x,q.y))}
   postMessage({portion:true,colors:q.withBar?palette(render(small,q.p,w,0,false,{row0:0,totalH:h})).colors:[]})
  }else if(q.slice){
   const {raw,x,y,p}=batch,{rows,i,data}=q
   let pixels=render(data||raw.subarray(i*x*3,(i+rows)*x*3),p,x,i*x,false,{row0:i,totalH:y})
   postMessage({portion:true,pixels,rows},[pixels.buffer])
   if(rows+i>=y)batch=null
  }
  else if(q.format)await save(q)
  else if(q.thumb){
    let data=render(thumb,q.p,tWidth,0,false,{row0:0,totalH:tHeight});postMessage({thumb:q.thumb,data},[data.buffer])
  }else{
   if(q.mask)q.p.local=q.p.local.slice(0,q.index+1)
   let data=render(small,q.p,w,0,q.mask,{row0:0,totalH:h,clipWarn:!!q.clipWarn,maskShow:q.maskShow??-1})
   postMessage({data,id:q.id,...(q.mask?{}:palette(data))},[data.buffer])
  }
 }catch(e){postMessage({error:(q.raw?'RAW 解碼失敗。':'')+(e.message||String(e)),failedLoad:!!q.file})}
}
