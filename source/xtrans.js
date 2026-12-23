// Fujifilm X-Trans demosaicing: Frank Markesteijn's three-pass algorithm and the colour steps around it,
// ported from LibRaw 0.22.1 (xtrans_demosaic.cpp, ahd_demosaic.cpp, postprocessing). (c) LibRaw LLC, Dave Coffin. CDDL 1.0,
// see vendor/LICENSE.CDDL. Same arithmetic, but in small tiles that fit the CPU cache and in strips that run on several cores.
const XT=160,XM=12,XBAND=XT-2*XM
let xtBuf=null
function xtBuffers(){
 if(xtBuf)return xtBuf
 const n=XT*XT,cb=new Float32Array(65536);for(let i=0;i<65536;i++){const r=Math.fround(i/65535);cb[i]=r>Math.fround(.008856)?r**Math.fround(1/3):Math.fround(7.787)*r+Math.fround(16/116)}
 return xtBuf={rgb:new Uint16Array(n*24),lab:new Int16Array(n*3),drv:new Float32Array(n*8),homo:new Uint8Array(n*8),lo:new Uint16Array(n),hi:new Uint16Array(n),F:new Uint8Array(n),cb,col:new Int32Array(XT*8)}
}
// Hexagon of greens around every pixel (as row/column steps) and the position of the solitary greens.
function xtShape(X){
 const orth=[1,0,0,1,-1,0,0,-1,1,0,0,1],patt=[[0,1,0,-1,2,0,-1,0,1,1,1,-1,0,0,0,0],[0,1,0,-2,1,0,-2,0,1,1,-2,-2,1,-1,-1,1]],f=(r,c)=>X[(r+6)%6*6+(c+6)%6]
 const V=new Int32Array(72),H=new Int32Array(72);let sr=0,sc=0
 for(let row=0;row<3;row++)for(let col=0;col<3;col++)for(let ng=0,d=0;d<10;d+=2){
  const g=f(row,col)===1?1:0;if(f(row+orth[d],col+orth[d+2])===1)ng=0;else ng++
  if(ng===4){sr=row;sc=col}
  if(ng===g+1)for(let c=0;c<8;c++){const k=(row*3+col)*8+(c^(g*2&d));V[k]=orth[d]*patt[g][c*2]+orth[d+1]*patt[g][c*2+1];H[k]=orth[d+2]*patt[g][c*2]+orth[d+3]*patt[g][c*2+1]}
 }
 return {V,H,sr,sc}
}
const xclip=v=>v<0?0:v>65535?65535:v
// q: raw (visible rows r0..), r0, W, H, from, to, X, black[36], mul[3], out[9], xyz[9], clip, gamma(Uint16Array 65536)
function xtransStrip(q){
 const {raw,r0,W,H,from,to,X,black,mul}=q,{V,H:HH,sr,sc}=xtShape(X),B=xtBuffers(),{rgb,lab,drv,homo,lo,hi,F,cb,col:cs}=B,N=XT*XT,N3=N*3
 const m=new Uint16Array(raw.length),hexM=V.map((v,i)=>v*W+HH[i]),hexT=V.map((v,i)=>v*XT+HH[i])
 for(let i=0,y=0,n=raw.length/W;y<n;y++)for(let x=0,r=(y+r0)%6*6;x<W;x++,i++){const k=r+x%6,v=raw[i]-black[k];if(v>0){const s=Math.trunc(Math.fround(v*mul[X[k]]));m[i]=s>65535?65535:s}}
 const res=new Uint16Array((to-from)*W*3),[x0,x1,x2,y0,y1,y2,z0,z1,z2]=q.xyz
 const top=Math.max(3,from-XM),bottom=Math.min(H-3,to+XM)
 for(let start=0;start<W;start+=XBAND){
  const left=Math.max(3,start-XM),right=Math.min(W-3,start+XBAND+XM),mr=bottom-top,mc=right-left
  if(mc<17)continue
  // Copy the tile, find the allowed green range, and make the first green guesses in four directions.
  for(let r=0;r<mr;r++){
   const row=r+top,fl=(row-sr)%3?0:1,h3=row%3*3
   for(let c=0;c<mc;c++){
    const col=c+left,f=X[row%6*6+col%6],i=r*XT+c,p=(row-r0)*W+col,a=i*3;F[i]=f
    for(let d=0;d<4;d++){const o=a+d*N3;rgb[o]=rgb[o+1]=rgb[o+2]=0;rgb[o+f]=m[p]}
    if(f===1)continue
    const h=(h3+col%3)*8,e0=hexM[h],e1=hexM[h+1],e2=hexM[h+2],e3=hexM[h+3],e4=hexM[h+4],e5=hexM[h+5]
    const g0=m[p+e0],g1=m[p+e1],g2=m[p+e2],g3=m[p+e3],g4=m[p+e4],g5=m[p+e5],mn=Math.min(g0,g1,g2,g3,g4,g5),mx=Math.max(g0,g1,g2,g3,g4,g5),v=m[p]
    lo[i]=mn;hi[i]=mx
    const lim=x=>x<mn?mn:x>mx?mx:x
    rgb[a+(0^fl)*N3+1]=lim(174*(g1+g0)-46*(m[p+2*e1]+m[p+2*e0])>>8)
    rgb[a+(1^fl)*N3+1]=lim(223*g3+g2*33+92*(v-m[p-e2])>>8)
    rgb[a+(2^fl)*N3+1]=lim(164*g4+92*m[p-2*e4]+33*(2*v-m[p+3*e4]-m[p-3*e4])>>8)
    rgb[a+(3^fl)*N3+1]=lim(164*g5+92*m[p-2*e5]+33*(2*v-m[p+3*e5]-m[p-3*e5])>>8)
   }
  }
  for(let pass=0;pass<3;pass++){
   const base=pass?4*N3:0
   if(pass===1)rgb.copyWithin(4*N3,0,4*N3)
   if(pass)for(let r=2;r<mr-2;r++){
    const row=r+top,fl=(row-sr)%3?0:1,h3=row%3*3
    for(let c=2;c<mc-2;c++){
     const i=r*XT+c,f=F[i];if(f===1)continue
     const h=(h3+(c+left)%3)*8,mn=lo[i],mx=hi[i]
     for(let d=3;d<6;d++){
      const a=base+((d-2)^fl)*N3+i*3,e=hexT[h+d]*3,v=Math.trunc((rgb[a-2*e+1]+2*rgb[a+e+1]-rgb[a-2*e+f]-2*rgb[a+e+f]+3*rgb[a+f])/3)
      rgb[a+1]=v<mn?mn:v>mx?mx:v
     }
    }
   }
   // Red and blue at solitary greens.
   for(let row=Math.trunc((top-sr+4)/3)*3+sr;row<bottom-2;row+=3)for(let col=Math.trunc((left-sc+4)/3)*3+sc;col<right-2;col+=3){
    const a0=base+((row-top)*XT+col-left)*3;let h=X[row%6*6+(col+1)%6],pr=0,pb=0,pd=0,a=a0
    for(let d=0,s=3;d<6;d++,s=s===3?XT*3:3,h^=2){
     const g2=2*rgb[a+1];let r=0,b=0,df=0
     for(let c=0,t=s;c<2;c++,t*=2,h^=2){
      const p=rgb[a+t+1],n=rgb[a-t+1],P=rgb[a+t+h],Q=rgb[a-t+h],g=g2-p-n;if(h)b=g+P+Q;else r=g+P+Q
      if(d>1){const u=p-n-P+Q;df+=u*u+g*g}
     }
     if(d>1&&d&1&&pd<df){r=pr;b=pb}
     if(d<2||d&1){rgb[a]=xclip(Math.trunc(r/2));rgb[a+2]=xclip(Math.trunc(b/2));a+=N3}
     pr=r;pb=b;pd=df
    }
   }
   // Red at blue and blue at red.
   for(let r=3;r<mr-3;r++){
    const horiz=(r+top-sr)%3===0,s=(horiz?1:XT)*3,l=(horiz?XT:1)*9
    for(let c=3;c<mc-3;c++){
     const i=r*XT+c,f=2-F[i];if(f===1)continue
     for(let d=0,a=base+i*3;d<4;d++,a+=N3){
      const g=rgb[a+1],k=d>1||((d^(horiz?1:0))&1)||Math.abs(g-rgb[a+s+1])+Math.abs(g-rgb[a-s+1])<2*(Math.abs(g-rgb[a+l+1])+Math.abs(g-rgb[a-l+1]))?s:l
      rgb[a+f]=xclip(Math.trunc((rgb[a+k+f]+rgb[a-k+f]+2*g-rgb[a+k+1]-rgb[a-k+1])/2))
     }
    }
   }
   // Red and blue inside the 2x2 green blocks.
   for(let r=2;r<mr-2;r++){
    const row=r+top;if((row-sr)%3===0)continue
    for(let c=2;c<mc-2;c++){
     const col=c+left;if((col-sc)%3===0)continue
     const h=(row%3*3+col%3)*8
     for(let d=0,a=base+(r*XT+c)*3;d<8;d+=2,a+=N3){
      const u=hexT[h+d]*3,v=hexT[h+d+1]*3
      if(u+v){const g=3*rgb[a+1]-2*rgb[a+u+1]-rgb[a+v+1];rgb[a]=xclip(Math.trunc((g+2*rgb[a+u]+rgb[a+v])/3));rgb[a+2]=xclip(Math.trunc((g+2*rgb[a+u+2]+rgb[a+v+2])/3))}
      else{const g=2*rgb[a+1]-rgb[a+u+1]-rgb[a+v+1];rgb[a]=xclip(Math.trunc((g+rgb[a+u]+rgb[a+v])/2));rgb[a+2]=xclip(Math.trunc((g+rgb[a+u+2]+rgb[a+v+2])/2))}
     }
    }
   }
  }
  // How smooth is each of the eight candidates, measured in CIELab?
  for(let d=0;d<8;d++){
   for(let r=2;r<mr-2;r++)for(let i=r*XT+2,e=r*XT+mc-2,a=d*N3+i*3,o=i*3;i<e;i++,a+=3,o+=3){
    const R=rgb[a],G=rgb[a+1],b=rgb[a+2],x=cb[xclip(.5+x0*R+x1*G+x2*b|0)],y=cb[xclip(.5+y0*R+y1*G+y2*b|0)],z=cb[xclip(.5+z0*R+z1*G+z2*b|0)]
    lab[o]=64*(116*y-16);lab[o+1]=32000*(x-y);lab[o+2]=12800*(y-z)
   }
   const s=[1,XT,XT+1,XT-1][d&3]*3
   for(let r=3;r<mr-3;r++)for(let i=r*XT+3,e=r*XT+mc-3,o=i*3;i<e;i++,o+=3){
    const g=2*lab[o]-lab[o+s]-lab[o-s],u=2*lab[o+1]-lab[o+s+1]-lab[o-s+1]+Math.trunc(g*500/232),v=2*lab[o+2]-lab[o+s+2]-lab[o-s+2]-Math.trunc(g*500/580)
    drv[d*N+i]=g*g+u*u+v*v
   }
  }
  homo.fill(0)
  for(let r=4;r<mr-4;r++)for(let i=r*XT+4,e=r*XT+mc-4;i<e;i++){
   let t=Infinity;for(let d=0,k=i;d<8;d++,k+=N)if(drv[k]<t)t=drv[k]
   t*=8
   for(let d=0,k=i;d<8;d++,k+=N)homo[k]=(drv[k-XT-1]<=t)+(drv[k-XT]<=t)+(drv[k-XT+1]<=t)+(drv[k-1]<=t)+(drv[k]<=t)+(drv[k+1]<=t)+(drv[k+XT-1]<=t)+(drv[k+XT]<=t)+(drv[k+XT+1]<=t)
  }
  // Average the most even candidates.
  const c0=Math.max(8,start),c1=Math.min(W-8,start+XBAND),hm=new Int32Array(8)
  for(let row=Math.max(8,from),re=Math.min(H-8,to);row<re;row++){
   const r=row-top
   for(let d=0;d<8;d++)for(let c=c0-left-2,e=c1-left+2;c<e;c++){const k=d*N+r*XT+c;cs[d*XT+c]=homo[k-2*XT]+homo[k-XT]+homo[k]+homo[k+XT]+homo[k+2*XT]}
   for(let col=c0;col<c1;col++){
    const c=col-left,i=r*XT+c;let mx=0,R=0,G=0,b=0,n=0
    for(let d=0;d<8;d++){const k=d*XT+c;hm[d]=cs[k-2]+cs[k-1]+cs[k]+cs[k+1]+cs[k+2]}
    for(let d=0;d<4;d++)if(hm[d]<hm[d+4])hm[d]=0;else if(hm[d]>hm[d+4])hm[d+4]=0
    for(let d=0;d<8;d++)if(hm[d]>mx)mx=hm[d]
    mx-=mx>>3
    for(let d=0;d<8;d++)if(hm[d]>=mx){const a=d*N3+i*3;R+=rgb[a];G+=rgb[a+1];b+=rgb[a+2];n++}
    const o=((row-from)*W+col)*3;res[o]=R/n;res[o+1]=G/n;res[o+2]=b/n
   }
  }
 }
 // The outermost eight pixels: plain neighbour averages.
 const sum=new Float64Array(3),cnt=new Int32Array(3)
 for(let row=from;row<to;row++)for(let col=0;col<W;col++){
  if(col===8&&row>=8&&row<H-8)col=W-8
  sum.fill(0);cnt.fill(0)
  for(let y=Math.max(0,row-1);y<=Math.min(H-1,row+1);y++)for(let x=Math.max(0,col-1);x<=Math.min(W-1,col+1);x++){const f=X[y%6*6+x%6];sum[f]+=m[(y-r0)*W+x];cnt[f]++}
  const f=X[row%6*6+col%6],o=((row-from)*W+col)*3;for(let c=0;c<3;c++)res[o+c]=c===f?m[(row-r0)*W+col]:cnt[c]?sum[c]/cnt[c]:0
 }
 finishColour(res,q);return res
}
// Whole photo, spread over the helper workers. Returns the same shape as LibRaw's imageData(), turned upright.
async function xtransDecode(meta,R,file){
 const plan=xtransPlan(meta,R,file);if(!plan)return null
 const {W,H}=plan,flip=meta.flip||0,side=flip&4,OW=side?H:W,OH=side?W:H,data=new Uint16Array(W*H*3),busy=[],ahead=crew(8).length*2||1;let done=0
 const place=(a,from)=>{
  if(!flip)return data.set(a,from*W*3)
  for(let y=from,i=0,n=from+a.length/W/3;y<n;y++)for(let x=0;x<W;x++,i+=3){
   const r=flip&2?H-1-y:y,c=flip&1?W-1-x:x,o=(side?c*OW+r:r*OW+c)*3;data[o]=a[i];data[o+1]=a[i+1];data[o+2]=a[i+2]
  }
 }
 for(let y=0;y<H;y+=XBAND){
  const to=Math.min(H,y+XBAND),q=xtransRows(plan,R,y,to),here=()=>xtransStrip(xtransRows(plan,R,y,to))
  busy.push((crew(8).length?delegate({xtrans:q},[q.raw.buffer]).catch(here):Promise.resolve().then(here)).then(a=>{place(a,y);done+=to-y;postMessage({status:'正在解碼 RAW… '+Math.round(done/H*100)+'%'})}))
  if(busy.length>=ahead)await busy.shift()
 }
 await Promise.all(busy)
 return {data,width:OW,height:OH,bits:16,colors:3}
}
// Highlight blending, camera colour to Display P3, tone curve.
function finishColour(a,{out:M,clip,gamma}){
 const S3=Math.fround(1.7320508),H3=Math.fround(.8660254),[a0,a1,a2,b0,b1,b2,c0,c1,c2]=M,f=Math.fround
 for(let i=0;i<a.length;i+=3){
  let r=a[i],g=a[i+1],b=a[i+2]
  if(r>clip||g>clip||b>clip){
   const R=Math.min(r,clip),G=Math.min(g,clip),B=Math.min(b,clip),L=r+g+b,t=Math.trunc
   let u=t(f(S3*r))+t(f(-S3*g)),v=2*b-r-g;const U=t(f(S3*R))+t(f(-S3*G)),Z=2*B-R-G,k=f(Math.sqrt((U*U+Z*Z)/(u*u+v*v)))
   u=f(u*k);v=f(v*k);r=t((L+H3*u-.5*v)/3)&65535;g=t((L-H3*u-.5*v)/3)&65535;b=t((L+v)/3)&65535
  }
  a[i]=gamma[xclip(a0*r+a1*g+a2*b|0)];a[i+1]=gamma[xclip(b0*r+b1*g+b2*b|0)];a[i+2]=gamma[xclip(c0*r+c1*g+c2*b|0)]
 }
}
// Black level of each of the 36 pattern positions, from the TIFF block inside the RAF file.
function rafBlack(file,dv){
 const base=dv.getUint32(100);if(base+8>file.length||dv.getUint16(base)!==0x4949)return null
 const find=(ifd,tag)=>{const p=base+ifd,n=dv.getUint16(p,true);for(let i=0;i<n;i++){const e=p+2+i*12;if(dv.getUint16(e,true)===tag)return {n:dv.getUint32(e+4,true),v:dv.getUint32(e+8,true),type:dv.getUint16(e+2,true)}}}
 const sub=find(dv.getUint32(base+4,true),0xf000),b=sub&&find(sub.v,0xf00a);if(!b||b.n!==36||b.type!==4)return null
 return Int32Array.from({length:36},(_,i)=>dv.getUint32(base+b.v+i*4,true))
}
// Everything the strips need, read from the decoder and the RAF header. Null when this is not a file we can handle ourselves.
function xtransPlan(meta,R,file){
 const C=meta.color_data
 if(meta.filters!==9||meta.colors!==3||!R?.data||!(C.cam_mul[0]>0&&C.cam_mul[2]>0))return null
 const dv=new DataView(file.buffer,file.byteOffset,file.byteLength);if(String.fromCharCode(...file.subarray(0,8))!=='FUJIFILM')return null
 let at=dv.getUint32(92),n=dv.getUint32(at),abs=null;at+=4;if(n>255)return null
 while(n--){const tag=dv.getUint16(at),len=dv.getUint16(at+2);if(tag===0x131&&len===36)abs=file.slice(at+4,at+40).reverse().map(x=>x&3);at+=4+len}
 if(!abs)return null
 const {width:W,height:H,left_margin:L,top_margin:T,raw_width:RW}=R,X=new Uint8Array(36),cnt=[0,0,0,0];for(let r=0;r<6;r++)for(let c=0;c<6;c++)cnt[X[r*6+c]=abs[(r+T)%6*6+(c+L)%6]]++
 if(cnt[1]!==20||cnt[0]!==8||cnt[2]!==8||W<200||H<200)return null
 const black=rafBlack(file,dv);if(!black)return null
 let real=0;for(let y=0;y<H;y++)for(let x=0,i=(y+T)*RW+L,r=y%6*6;x<W;x++,i++){const v=R.data[i]-black[r+x%6];if(v>real)real=v}
 const f=Math.fround;let max=C.maximum-Math.min(...black)
 if(real>0&&real<max&&real>max*.75)max=real
 const wb=C.cam_mul.slice(0,3);if(!wb[1])wb[1]=1
 const big=Math.max(...wb),pre=wb.map(x=>f(x/big)),mul=pre.map(x=>f(f(x*65535)/max)),cam=C.rgb_cam
 const P3=[[.822488,.177511,0],[.0332,.9668,0],[.017089,.072411,.910499]],XYZ=[[.4124564,.3575761,.1804375],[.2126729,.7151522,.072175],[.0193339,.119192,.9503041]],white=[.95047,1,1.08883]
 const times=(m,d)=>m.flatMap((row,i)=>[0,1,2].map(j=>f(row.reduce((s,x,k)=>s+x*cam[k][j],0)/(d?d[i]:1))))
 // The tone curve LibRaw builds for gamma 1/2.4 with slope 12.92.
 const g=[1/2.4,12.92,0,0,0],bnd=[0,1];for(let i=0;i<48;i++){g[2]=(bnd[0]+bnd[1])/2;bnd[(Math.pow(g[2]/g[1],-g[0])-1)/g[0]-1/g[2]>-1?1:0]=g[2]}
 g[3]=g[2]/g[1];g[4]=g[2]*(1/g[0]-1);const gamma=new Uint16Array(65536);for(let i=0;i<65536;i++){const r=i/65536;gamma[i]=65536*(r<g[3]?r*g[1]:Math.pow(r,g[0])*(1+g[4])-g[4])}
 return {W,H,L,T,RW,X,black,mul,xyz:times(XYZ,white),out:times(P3),clip:Math.min(...pre.map(x=>Math.trunc(f(65535*x)))),gamma}
}
const xtransRows=(plan,R,from,to)=>{
 const {W,H,L,T,RW}=plan,r0=Math.max(0,from-XM-6),r1=Math.min(H,to+XM+6),raw=new Uint16Array((r1-r0)*W)
 for(let y=r0;y<r1;y++)raw.set(R.data.subarray((y+T)*RW+L,(y+T)*RW+L+W),(y-r0)*W)
 const {X,black,mul,xyz,out,clip,gamma}=plan;return {raw,r0,W,H,from,to,X,black,mul,xyz,out,clip,gamma}
}
