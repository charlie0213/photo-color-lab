let full,small,thumb,source,W,H,w,h,tWidth,tHeight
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
async function loadFile({file,max,raw,decoded,...d}){
 let info=''
 if(raw){
  postMessage({status:'正在解碼感光資料…'})
  const wasmBinary=Uint8Array.from(atob(BINARY),c=>c.charCodeAt(0))
  let lib=await Ba({wasmBinary}),r=new lib.LibRaw()
  r.open(new Uint8Array(file),{outputColor:1,outputBps:16,useCameraWb:true,highlight:2,gamm:[1/2.4,12.92]})
  let meta=r.metadata(false)
  check(meta.raw_width||meta.width,meta.raw_height||meta.height)
  let im=r.imageData()
  W=im.width;H=im.height;check(W,H)
  if(im.bits!==16||!(im.data instanceof Uint16Array)||im.data.length!==W*H*3)throw Error('沒有取得完整 16 位元 RGB（可能為不支援的壓縮子格式）。')
  full=im.data
  let make=(meta.camera_make||'').trim(),model=(meta.camera_model||'').trim()
  let cam=model?(make&&!model.toLowerCase().startsWith(make.toLowerCase())?make+' '+model:model):(make||'RAW')
  info=cam+' · RGB 16 bit';r.delete()
  postMessage({full,W,H,info},[full.buffer]);return
 }else if(decoded){
  W=d.W;H=d.H;info=d.info;full=d.full
  ;[w,h]=size(W,H,max);small=reduce(full,W,H,w,h)
  ;[tWidth,tHeight]=size(w,h,166);thumb=reduce(small,w,h,tWidth,tHeight)
 }else if(d.compat){
  W=d.W;H=d.H;check(W,H);w=d.w;h=d.h;tWidth=d.tw;tHeight=d.th;small=d.small;thumb=d.thumb
  info='sRGB · 8 bit'
 }else{
  source=file
  W=source.width;H=source.height;check(W,H)
  ;[w,h]=size(W,H,max);[tWidth,tHeight]=size(w,h,166)
  let ctx=canvas(w,h);ctx.imageSmoothingQuality='high';ctx.drawImage(source,0,0,w,h)
  small=ctx.getImageData(0,0,w,h).data
  let t=canvas(tWidth,tHeight);t.drawImage(ctx.canvas,0,0,tWidth,tHeight)
  thumb=t.getImageData(0,0,tWidth,tHeight).data
  info='sRGB · 8 bit'
 }
 postMessage({ready:true,info,W,H,w,h,tWidth,tHeight,original:full?render(small,blank(),w):small})
}
async function save({p,max,format,withBar}){
 let [x,y]=size(W,H,max||Math.max(W,H)),bh=withBar?Math.max(1,Math.round(Math.min(x,y)*.12)):0
 let ctx=canvas(x,y+bh),raw=full&&(x===W?full:reduce(full,W,H,x,y))
 if(source)ctx.drawImage(source,0,0,x,y)
 for(let i=0;i<y;i+=128){
  let rows=Math.min(128,y-i)
  let a=raw?raw.subarray(i*x*3,(i+rows)*x*3):ctx.getImageData(0,i,x,rows).data
  let pixels=render(a,p,x,i*x)
  ctx.putImageData(new ImageData(pixels,x,rows),0,i)
  postMessage({status:'輸出中 '+Math.round((i+rows)*100/y)+'%'})
 }
 if(bh){
  let {colors}=palette(render(small,p,w))
  colors.forEach((c,i)=>{ctx.fillStyle='rgb('+c.join(',')+')';ctx.fillRect(Math.floor(i*x/5),y,Math.ceil(x/5)+1,bh)})
 }
 if(format==='jpeg'){ctx.globalCompositeOperation='destination-over';ctx.fillStyle='#fff';ctx.fillRect(0,0,x,y+bh)}
 let blob=await ctx.canvas.convertToBlob({type:'image/'+format,quality:.96})
 if(!blob.size||blob.type!=='image/'+format)throw Error('此瀏覽器無法編碼所選格式。')
 ctx.canvas.width=1
 postMessage({blob,x,y:y+bh})
}
let batch
onmessage=async({data:q})=>{
 try{
  if(q.probe)postMessage({compat:typeof OffscreenCanvas==='undefined'||typeof OffscreenCanvas.prototype.convertToBlob!=='function'})
  else if(q.file||q.compat||q.decoded)await loadFile(q)
  else if(q.begin){
   batch={...q,raw:full&&(q.x===W?full:reduce(full,W,H,q.x,q.y))}
   postMessage({portion:true,colors:q.withBar?palette(render(small,q.p,w)).colors:[]})
  }else if(q.slice){
   const {raw,x,y,p}=batch,{rows,i,data}=q
   let pixels=render(data||raw.subarray(i*x*3,(i+rows)*x*3),p,x,i*x)
   postMessage({portion:true,pixels,rows},[pixels.buffer])
   if(rows+i>=y)batch=null
  }
  else if(q.format)await save(q)
  else if(q.thumb){
    let data=render(thumb,q.p,tWidth);postMessage({thumb:q.thumb,data},[data.buffer])
  }else{
   if(q.mask)q.p.local=q.p.local.slice(0,q.index+1)
   let data=render(small,q.p,w,0,q.mask)
   postMessage({data,id:q.id,...(q.mask?{}:palette(data))},[data.buffer])
  }
 }catch(e){postMessage({error:(q.raw?'RAW 解碼失敗。':'')+(e.message||String(e)),failedLoad:!!q.file})}
}
