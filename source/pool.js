// Spreads noise reduction and export over several CPU cores. Every caller falls back to doing the work itself.
let helpers=null
function crew(most=4){
 if(helpers)return helpers
 const cores=(navigator.hardwareConcurrency||4)-1,n=Math.min(navigator.deviceMemory<=3?2:most,cores);helpers=[]
 if(n>1&&typeof Worker==='function')try{
  const url=URL.createObjectURL(new Blob([HELPER],{type:'text/javascript'}))
  for(let i=0;i<n;i++){
   const w=new Worker(url),o={w,jobs:[]}
   w.onmessage=({data:d})=>{const j=o.jobs.shift();d.error?j.no(Error(d.error)):j.ok(d.out)}
   w.onerror=e=>{e.preventDefault?.();helpers.forEach(h=>{h.w.terminate();h.jobs.splice(0).forEach(j=>j.no(Error('helper stopped')))});helpers=[]}
   helpers.push(o)
  }
 }catch{helpers=[]}
 return helpers
}
function delegate(msg,transfer,o=crew().reduce((a,b)=>!a||b.jobs.length<a.jobs.length?b:a,null)){
 if(!o)return Promise.reject(Error('no helpers'))
 return new Promise((ok,no)=>{o.jobs.push({ok,no,long:!msg.paint});try{o.w.postMessage(msg,transfer)}catch(e){o.jobs.pop();no(e)}})
}
const breathe=()=>new Promise(r=>setTimeout(r))
// render() in row strips on every free core, same pixels as one call. `each` sees every finished strip. Stops early, returning null, once stale() is true.
async function renderRows(a,p,w,h,ch,mask,ex,each,rows,stale=()=>false){
 const data=new Uint8ClampedArray(w*h*4),pad=!mask&&(p.clarity||p.sharpen)?2:0,free=crew().filter(o=>!o.jobs.some(j=>j.long)),live=!rows;let next=0
 rows||=Math.max(16,Math.ceil(h/(free.length?2*free.length+2:1)))
 const lane=async o=>{
  while(next<h&&!stale()){
   const y=next,n=Math.min(rows,h-y);next+=n
   const y0=Math.max(0,y-pad),part=a.subarray(y0*w*ch,Math.min(h,y+n+pad)*w*ch),e={...ex,row0:ex.row0+y0,ch},here=()=>render(part,p,w,0,mask,e);let d
   if(o){const c=part.slice();d=await delegate({paint:true,a:c,p,w,mask,ex:e},[c.buffer],o).catch(here)}
   else{d=here();if(!live)await breathe()}
   d=d.subarray((y-y0)*w*4,(y-y0+n)*w*4);each?.(d);data.set(d,y*w*4)
  }
 }
 await Promise.all([...free.map(lane),...(live||!free.length?[lane(null)]:[])])
 return stale()?null:data
}
let aiTurn=Promise.resolve()
// Noise tools for the screen, AI first. `store` keeps each finished step, so moving one slider redoes only its own part.
async function clean(a,w,h,ch,p,sigma,store={},away=false){
 if(p.ai){if(store.ai!==p.ai){const run=aiTurn.then(()=>aiDenoise(a,w,h,ch,p.ai,sigma));aiTurn=run.catch(()=>{});store.aiOut=await run;store.ai=p.ai}a=store.aiOut}
 if(!(p.nrL||p.nrC))return a
 if(p.ai)sigma=sigma.map(c=>c.map(l=>l.map(x=>x*.35)))
 if(store.from!==a){const planes=split3(a,ch);Object.assign(store,{from:a,planes,idx:brightness(planes[0],w,h),done:[]})}
 const {planes,idx,done}=store,out=planes.slice(),todo=[]
 for(const {c,gains} of noiseJobs(p)){const key=gains.join();if(done[c]?.key===key)out[c]=done[c].plane;else todo.push({c,gains,key})}
 await Promise.all(todo.map(async j=>{
  const here=()=>shrink(planes[j.c],w,h,sigma[j.c],j.gains,idx)
  out[j.c]=todo.length>1||away?await delegate({a:planes[j.c],w,h,sigma:sigma[j.c],gains:j.gains,idx}).catch(here):here()
  done[j.c]={key:j.key,plane:out[j.c]}
 }))
 return merge3(a,ch,out)
}
