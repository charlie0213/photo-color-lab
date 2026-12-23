// Entry point of the small helper workers (see pool.js).
onmessage=({data:q})=>{
 try{
  const out=q.paint?render(q.a,q.p,q.w,0,q.mask,q.ex):q.xtrans?xtransStrip(q.xtrans):q.strip?makeStrip(q.a,q.strip):shrink(q.a,q.w,q.h,q.sigma,q.gains,q.idx)
  postMessage({out},[out.buffer])
 }catch(e){postMessage({error:e.message||String(e)})}
}
