// Edge-preserving noise reduction: undecimated wavelet shrinkage on luma and chroma.
// Thresholds follow noise measured in this photo, per brightness and per scale.
const NR_PAD=64,NR_LEVELS=5,NR_BINS=8,NR_FLOOR=[.002,.0012,.0008,.0005,.0004]
const mirror=(i,n)=>{if(n===1)return 0;let p=2*n-2;i=((i%p)+p)%p;return i<n?i:p-i}
// One work buffer, reused: fetching fresh memory for every step costs more than the arithmetic.
let spare=null
const scratch=n=>spare?.length===n?spare:spare=new Float32Array(n)
function smooth(src,w,h,step,o=new Float32Array(w*h)){
 const t=scratch(w*h),s2=step*2,lo=Math.min(s2,w),hi=Math.max(lo,w-s2)
 for(let y=0;y<h;y++){
  const k=y*w,edge=x=>{t[k+x]=.375*src[k+x]+.25*(src[k+mirror(x-step,w)]+src[k+mirror(x+step,w)])+.0625*(src[k+mirror(x-s2,w)]+src[k+mirror(x+s2,w)])}
  for(let x=0;x<lo;x++)edge(x)
  for(let i=k+lo,e=k+hi;i<e;i++)t[i]=.375*src[i]+.25*(src[i-step]+src[i+step])+.0625*(src[i-s2]+src[i+s2])
  for(let x=hi;x<w;x++)edge(x)
 }
 for(let y=0;y<h;y++){
  let k=y*w,a=mirror(y-step,h)*w,b=mirror(y+step,h)*w,c=mirror(y-s2,h)*w,d=mirror(y+s2,h)*w
  for(let x=0;x<w;x++)o[k+x]=.375*t[k+x]+.25*(t[a+x]+t[b+x])+.0625*(t[c+x]+t[d+x])
 }
 return o
}
// k-th smallest value without sorting everything. Reorders `a`.
function nth(a,k){
 let l=0,r=a.length-1
 while(l<r){
  const m=a[(l+r)>>1];let i=l,j=r
  while(i<=j){while(a[i]<m)i++;while(a[j]>m)j--;if(i<=j){const t=a[i];a[i++]=a[j];a[j--]=t}}
  if(k<=j)r=j;else if(k>=i)l=i;else break
 }
 return a[k]
}
// Interleaved samples -> luma and two colour differences, all on a 0..1 scale.
function split3(a,ch){
 const n=a.length/ch,f=a instanceof Uint16Array?1/65535:a instanceof Float32Array?1:1/255,Y=new Float32Array(n),U=new Float32Array(n),V=new Float32Array(n)
 for(let i=0,k=0;i<n;i++,k+=ch){let r=a[k]*f,g=a[k+1]*f,b=a[k+2]*f,y=.2126*r+.7152*g+.0722*b;Y[i]=y;U[i]=b-y;V[i]=r-y}
 return [Y,U,V]
}
// `get(x,y,w,h)` returns interleaved samples. Flat, textured and clipped tiles are told apart by taking a low quantile.
function measureNoise(get,W,H,ch){
 const T=Math.min(128,W,H),n=Math.min(7,Math.floor(W/T)),m=Math.min(7,Math.floor(H/T)),tiles=[]
 for(let j=0;j<m;j++)for(let i=0;i<n;i++){
  const planes=split3(get(Math.floor((i+.5)*W/n-T/2),Math.floor((j+.5)*H/m-T/2),T,T),ch)
  const mean=planes[0].reduce((s,x)=>s+x,0)/(T*T);if(mean<.012||mean>.975)continue
  tiles.push({mean,s:planes.map(p=>{
   let out=[]
   for(let l=0;l<NR_LEVELS;l++){
    const q=smooth(p,T,T,1<<l),d=new Float32Array(p.length);for(let i=0;i<d.length;i++)d[i]=Math.abs(p[i]-q[i]);out.push(nth(d,d.length>>1)/.6745);p=q
   }
   return out
  })})
 }
 const low=(l,f)=>{let a=l.map(f).sort((a,b)=>a-b);return a[Math.floor(a.length*.25)]||0}
 return [0,1,2].map(c=>Array.from({length:NR_LEVELS},(_,l)=>{
  let known=[]
  for(let b=0;b<NR_BINS;b++){let g=tiles.filter(t=>Math.abs(t.mean*NR_BINS-.5-b)<=.75);if(g.length)known.push([b,low(g,t=>t.s[c][l])])}
  return Float32Array.from({length:65},(_,i)=>{
   let x=i/64*NR_BINS-.5,a=known.filter(k=>k[0]<=x).at(-1),b=known.find(k=>k[0]>x),v=!a&&!b?0:!a?b[1]:!b?a[1]:a[1]+(b[1]-a[1])*(x-a[0])/(b[0]-a[0])
   return Math.max(v,NR_FLOOR[l])
  })
 }))
}
// Brightness step (0..64) of every pixel, used to look up its noise level.
function brightness(Y,w,h){
 const g=smooth(smooth(Y,w,h,1),w,h,2),o=new Uint8Array(g.length);for(let i=0;i<o.length;i++)o[i]=Math.round(clamp(g[i])*64)
 return o
}
function shrink(p,w,h,sigma,gains,idx){
 const out=new Float32Array(p.length);p=p.slice();let next=new Float32Array(p.length)
 for(let l=0;l<gains.length;l++){
  const q=smooth(p,w,h,1<<l,next),st=1<<l,T2=Float64Array.from(sigma[l],s=>{const t=gains[l]*s;return t*t})
  for(let i=0;i<p.length;i++)p[i]-=q[i]
  for(let y=0,i=0;y<h;y++){
   const u=y<st?0:-st*w,v=y>=h-st?0:st*w
   for(let x=0;x<w;x++,i++){
    const d=p[i],t2=T2[idx[i]];let d2=d*d
    if(d2<=t2)continue
    // An edge has strong neighbours, a leftover noise speck does not.
    const a=x<st?0:-st,b=x>=w-st?0:st,A=p[i+a],B=p[i+b],C=p[i+u],D=p[i+v],E=p[i+u+a],F=p[i+u+b],G=p[i+v+a],H=p[i+v+b],n=A*A+B*B+C*C+D*D+E*E+F*F+G*G+H*H
    d2=Math.min(d2,n*.25);if(d2>t2){const r=t2/d2;out[i]+=d*(1-r*r*r)}
   }
  }
  next=p;p=q
 }
 for(let i=0;i<p.length;i++)out[i]+=p[i]
 return out
}
const wantsNoise=p=>p.nrL>0||p.nrC>0||p.ai>0
// Which planes need work, and how strongly at each scale.
function noiseJobs(p){
 const L=(p.nrL||0)/100,C=(p.nrC||0)/100,D=(p.nrD??50)/100,o=[]
 if(L)o.push({c:0,gains:[0,1,2,3].map(l=>L*3.4*(l<2?1.5-D:1.25-.5*D))})
 if(C)for(const c of [1,2])o.push({c,gains:Array(5).fill(C*5)})
 return o
}
function merge3(a,ch,[Y,U,V]){
 const o=new Float32Array(a.length),f=a instanceof Uint16Array?1/65535:a instanceof Float32Array?1:1/255
 for(let i=0,k=0;i<Y.length;i++,k+=ch){
  let r=Y[i]+V[i],b=Y[i]+U[i];o[k]=clamp(r);o[k+2]=clamp(b);o[k+1]=clamp((Y[i]-.2126*r-.0722*b)/.7152);if(ch===4)o[k+3]=a[k+3]*f
 }
 return o
}
function denoise(a,w,h,ch,p,sigma){
 const s=split3(a,ch),idx=brightness(s[0],w,h);for(const {c,gains} of noiseJobs(p))s[c]=shrink(s[c],w,h,sigma[c],gains,idx)
 return merge3(a,ch,s)
}
