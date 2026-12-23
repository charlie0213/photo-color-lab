// Shared renderer. Input is interleaved 16-bit, 8-bit or 0..1 float samples; extra.ch gives the channel count.
// extra.float returns unrounded 0..255 values so export rounds only once, at its own bit depth.
const clamp=(x,m=0,M=1)=>Math.max(m,Math.min(M,x))
// Same results as x%360 and x%2 for the ranges used here, many times faster than a floating-point remainder.
const turn360=x=>{if(x<0)return x%360;while(x>=360)x-=360;return x},even=a=>a<2?a:a<4?a-2:a<6?a-4:a%2
function hue(r,g,b,max,d){
 return !d?0:turn360((max===r?(g-b)/d:max===g?2+(b-r)/d:4+(r-g)/d)*60+360)
}
function spline(values,x){
 let i=Math.min(3,Math.floor(x*4)),t=x*4-i,a=values[i],b=values[i+1],d=b-a
 let v=i?a-values[i-1]:d,w=i===3?d:values[i+2]-b
 return a+(b-a)*t*t*(3-2*t)+(v*d>0?2*v*d/(v+d):0)*t*(1-t)**2-(w*d>0?2*w*d/(w+d):0)*t*t*(1-t)
}
function smoothstep(e0,e1,x){
 if(e1<=e0)return x>=e1?1:0
 let t=clamp((x-e0)/(e1-e0))
 return t*t*(3-2*t)
}
function hash2(x,y){
 let z=Math.imul(x|0,374761393)+Math.imul(y|0,668265263)
 z=Math.imul(z^(z>>>13),1274126177)
 return ((z^(z>>>16))>>>0)/4294967295
}
function maskWeight(m,nx,ny){
 let a=0
 if(m.type==='linear'){
  let dx=m.x2-m.x1,dy=m.y2-m.y1,d2=dx*dx+dy*dy
  if(d2<1e-6)a=0
  else{
   let t=((nx-m.x1)*dx+(ny-m.y1)*dy)/d2
   a=1-smoothstep(0,1,t)
  }
 }else if(m.type==='radial'){
  let rx=Math.max(.02,m.rx||.25),ry=Math.max(.02,m.ry||.25)
  let dist=Math.hypot((nx-m.cx)/rx,(ny-m.cy)/ry)
  let f=Math.max(.02,(m.feather??50)/100)
  a=1-smoothstep(Math.max(0,1-f),1+f*.5,dist)
 }else if(m.type==='rect'){
  let rx=Math.max(.02,m.rx||.25),ry=Math.max(.02,m.ry||.25)
  let qx=Math.abs(nx-m.cx)-rx,qy=Math.abs(ny-m.cy)-ry
  let d=Math.hypot(Math.max(qx,0),Math.max(qy,0))+Math.min(Math.max(qx,qy),0)
  let f=Math.max(.005,(m.feather??30)/100*Math.min(rx,ry))
  a=1-smoothstep(-f,f,d)
 }
 return m.invert?1-a:a
}
function render(src,p,width,offset=0,mask=false,extra=null){
 const raw=src instanceof Uint16Array,unit=src instanceof Float32Array,step=extra?.ch||(raw?3:4),f=unit?1:raw?1/65535:1/255
 const totalPx=src.length/step,rows=Math.max(1,Math.round(totalPx/width))
 const out=extra?.float?new Float32Array(totalPx*4):new Uint8ClampedArray(totalPx*4),mix=(p.mix??100)/100
 const row0=extra?.row0??Math.floor(offset/width),totalH=extra?.totalH??rows,col0=extra?.col0||0,totalW=extra?.totalW||width
 const clipWarn=!!extra?.clipWarn,maskShow=extra?.maskShow??-1
 const lut=new Float32Array(4097),bands=new Float32Array(361*3),edges=[0,30,60,120,182,220,270,322,360]
 const dehaze=p.dehaze||0
 let points=p.curve.map((x,i)=>i*.25+x/255)
 for(let i=0;i<=4096;i++){
  let y=i/4096,t=y
  if(p.ev){
   let linear=(y<=.04045?y/12.92:((y+.055)/1.055)**2.4)*2**(p.ev/100)
   t=linear<=.0031308?12.92*linear:1.055*linear**(1/2.4)-.055
   if(p.ev>0){let shoulder=Math.min(.3,p.ev*.003);if(t>1-shoulder)t=1-shoulder*Math.exp(-(t-1+shoulder)/shoulder)}
  }
  let arc=t*(1-t)
  let v=spline(points,t)+arc*(.013*(p.light||0)+.018*(p.contrast||0)*(t-.5)+.019*((p.shadow||0)*(1-t)**2+(p.high||0)*t*t))
  if(dehaze){
   let dh=dehaze/100
   // Dehaze deepens dark haze & expands midtone contrast; negative adds dreamy atmospheric mist
   v=v-dh*.11*(1-t)**1.8+dh*.14*arc*(t-.35)
  }
  lut[i]=v
 }
 for(let j=0;j<8;j++)for(let i=edges[j];i<edges[j+1];i++){
  let t=(i-edges[j])/(edges[j+1]-edges[j]);t=t*t*(3-2*t)
  for(let s=0;s<3;s++)bands[i*3+s]=p.hsl[j*3+s]*(1-t)+p.hsl[(j+1)%8*3+s]*t
 }
 bands.set(bands.subarray(0,3),1080)
 const wheels=p.wheels.map(([h,s])=>[0,120,240].map(k=>s*.0012*Math.cos((h-k)*Math.PI/180)))
 const locals=(p.local||[]).map(l=>{
   let [r,g,b]=l.rgb.map(x=>x/255),m=Math.max(r,g,b),d=m-Math.min(r,g,b)
   let target=(l.target||l.rgb).map(x=>x/255)
   return {...l,target,ty:target[0]*.2126+target[1]*.7152+target[2]*.0722,h0:hue(r,g,b,m,d),c:d,y:r*.2126+g*.7152+b*.0722,k:l.range/100}
 })
 const masks=(p.masks||[]).filter(m=>m&&!m.hidden)
 const hasMasks=masks.length>0||maskShow>=0
 const vig=p.vignette||0,vigMid=clamp((p.vigMid??50)/100,.05,1),vigF=clamp((p.vigFeather??60)/100,.05,1)
 const grainAmt=p.grain||0,grainScale=Math.max(1,1+((p.grainSize??35)/100)*2.8),grainRough=(p.grainRough??50)/100
 const temp=(p.temp||0)*.0023,tint=(p.tint||0)*.0016,dhSat=dehaze*.22
 // Everything up to the masks depends on the colour alone. 8-bit photos repeat colours a lot, so finished ones are kept.
 const memo=!raw&&!unit&&!mask&&totalPx>20000,keys=memo?new Int32Array(65536).fill(-1):null,known=memo?new Float64Array(196608):null
 const nLocals=locals.length,where=hasMasks||vig||grainAmt
 for(let n=0,o=0,px=0;n<src.length;n+=step,o+=4,px++){
  let r,g,b,wt=0,slot=0,key=0
  if(memo){key=src[n]<<16|src[n+1]<<8|src[n+2];slot=Math.imul(key,-1640531527)>>>16}
  if(memo&&keys[slot]===key){slot*=3;r=known[slot];g=known[slot+1];b=known[slot+2]}
  else{
  let R=src[n]*f,G=src[n+1]*f,B=src[n+2]*f
  r=R*(1+temp+tint*.5);g=G*(1-tint);b=B*(1-temp+tint*.5)
  let mx=Math.max(r,g,b),mn=Math.min(r,g,b),d=mx-mn,y=.2126*r+.7152*g+.0722*b
  let u=clamp(y)*4096,j=Math.min(4095,u|0),Y=lut[j]+(lut[j+1]-lut[j])*(u-j)
  let h=hue(r,g,b,mx,d),i=Math.round(h)*3
  let k=clamp(d*12),s=1+((p.sat||0)+dhSat+bands[i+1]*k)*.01
  Y+=bands[i+2]*.007*k*(1-Math.abs(2*y-1))
  let a=turn360(h+bands[i]*k+360)/60,ch=d*Math.max(0,s)*(1+clamp((Y-y)/(y+.08),-.65,.45)*.76)
  let v=ch*(1-Math.abs(even(a)-1))
  r=a<1||a>=5?ch:a<2||a>=4?v:0
  g=a<1?v:a<3?ch:a<4?v:0
  b=a<2?0:a<3?v:a<5?ch:v
  if(mix>1&&s<=0){let gray=.2126*R+.7152*G+.0722*B;R=G=B=gray}
  let base=Y-(.2126*r+.7152*g+.0722*b)
  let w=clamp(5*y)*clamp((1-y)*6),lo=w*clamp(1-2*y),hi=w*clamp(2*y-1),mid=w-lo-hi
  r+=base+lo*wheels[0][0]+mid*wheels[1][0]+hi*wheels[2][0]
  g+=base+lo*wheels[0][1]+mid*wheels[1][1]+hi*wheels[2][1]
  b+=base+lo*wheels[0][2]+mid*wheels[1][2]+hi*wheels[2][2]
  r=R+mix*(r-R);g=G+mix*(g-G);b=B+mix*(b-B)
  // Roll off excursions towards the gamut boundary without rotating the hue.
  let upper=Math.max(r,g,b),lower=Math.min(r,g,b)
  if(upper>.92||lower<.055){
   let center=clamp(.2126*r+.7152*g+.0722*b),scale=1
   let soft=Math.max(.92,Math.max(R,G,B))
   if(upper>soft&&upper>center){
    let cap=soft===1?1:soft+(upper-soft)*(1-soft)/((upper-soft)+(1-soft))
    scale=clamp((cap-center)/(upper-center))
   }
   let foot=Math.min(.055,R,G,B)
   if(lower<foot&&lower<center){
    let floor=foot===0?0:foot*foot/(2*foot-lower)
    scale=Math.min(scale,clamp((center-floor)/(center-lower)))
   }
   r=center+(r-center)*scale;g=center+(g-center)*scale;b=center+(b-center)*scale
  }
  r=clamp(r);g=clamp(g);b=clamp(b)
  for(let q=0;q<nLocals;q++){
    const l=locals[q]
    let m=Math.max(r,g,b),c=m-Math.min(r,g,b),H=hue(r,g,b,m,c),L=.2126*r+.7152*g+.0722*b
    let dh=Math.abs(H-l.h0),neutral=l.c<.075
    let D=((L-l.y)/(.075+l.k*.52))**2+((c-l.c)/(neutral?.035+l.k*.105:.12+l.k*.58))**2
    if(!neutral) D+=(Math.min(dh,360-dh)/(7+l.k*62))**2
    wt=Math.exp(-1.55*D)*(neutral?1:clamp((c-.025)/.055))
    if(wt<.0001||!(l.h||l.s||l.l||l.power)) continue
    let A=turn360(H+l.h*wt+360)/60,C=c*(1+l.s*.01*wt),V=C*(1-Math.abs(even(A)-1))
    r=A<1||A>=5?C:A<2||A>=4?V:0;g=A<1?V:A<3?C:A<4?V:0;b=A<2?0:A<3?V:A<5?C:V
    let b0=L+l.l*.004*wt-(r*.2126+g*.7152+b*.0722)
    r=clamp(r+b0);g=clamp(g+b0);b=clamp(b+b0)
    if(l.power){
     let amt=wt*l.power*.01
     let offset0=clamp((L-l.ty)*.78,-.75,.75)
     r+=amt*(clamp(l.target[0]+offset0)-r)
     g+=amt*(clamp(l.target[1]+offset0)-g)
     b+=amt*(clamp(l.target[2]+offset0)-b)
    }
  }
  if(memo){keys[slot]=key;slot*=3;known[slot]=r;known[slot+1]=g;known[slot+2]=b}
  }
  let col=0,gy=0,nx=0,ny=0
  if(where){col=col0+px%width;gy=row0+(px/width|0);nx=(col+.5)/totalW;ny=(gy+.5)/totalH}
  // Shape Masks (Linear / Radial / Rect) with independent local adjustments
  let showAlpha=0
  if(hasMasks){
   for(let mi=0;mi<masks.length;mi++){
    let m=masks[mi],ma=maskWeight(m,nx,ny)
    if(mi===maskShow)showAlpha=ma
    if(ma<.001||!(m.ev||m.contrast||m.shadow||m.high||m.temp||m.tint||m.sat))continue
    let mr=r,mg=g,mb=b
    if(m.temp||m.tint){
     let mt=(m.temp||0)*.0023,mn0=(m.tint||0)*.0016
     mr=mr*(1+mt+mn0*.5);mg=mg*(1-mn0);mb=mb*(1-mt+mn0*.5)
    }
    if(m.ev){
     let mult=2**(m.ev/100)
     mr*=mult;mg*=mult;mb*=mult
    }
    let ml=clamp(.2126*mr+.7152*mg+.0722*mb),arcM=ml*(1-ml)
    let dL=arcM*(.018*(m.contrast||0)*(ml-.5)+.019*((m.shadow||0)*(1-ml)**2+(m.high||0)*ml*ml))
    mr+=dL;mg+=dL;mb+=dL
    if(m.sat){
     let l0=.2126*mr+.7152*mg+.0722*mb,sf=Math.max(0,1+m.sat*.01)
     mr=l0+(mr-l0)*sf;mg=l0+(mg-l0)*sf;mb=l0+(mb-l0)*sf
    }
    r=clamp(r+ma*(clamp(mr)-r))
    g=clamp(g+ma*(clamp(mg)-g))
    b=clamp(b+ma*(clamp(mb)-b))
   }
  }
  // Vignette
  if(vig){
   let ax=(nx-.5)*2,ay=(ny-.5)*2,dist=Math.sqrt(ax*ax+ay*ay)
   let vf=smoothstep(vigMid*.85,vigMid*.85+vigF*1.25,dist)
   let vm=1+vf*(vig/100)*.82
   r=clamp(r*vm);g=clamp(g*vm);b=clamp(b*vm)
  }
  // Film Grain v2 (Strength + Size + Roughness)
  let noise=0
  if(grainAmt){
   let gx=col/grainScale,gy0=gy/grainScale
   let ix=gx|0,iy=gy0|0,fx=gx-ix,fy=gy0-iy
   let n00=hash2(ix,iy),n10=hash2(ix+1,iy),n01=hash2(ix,iy+1),n11=hash2(ix+1,iy+1)
   let coarse=(n00*(1-fx)+n10*fx)*(1-fy)+(n01*(1-fx)+n11*fx)*fy
   let fine=hash2(col,gy)
   let gn=(coarse*(1-grainRough*.55)+fine*(grainRough*.55))*2-1
   let yL=.2126*r+.7152*g+.0722*b
   noise=gn*grainAmt*1.15*clamp(5*yL)*clamp(5-5*yL)
  }
  let ro=mask?255*wt:r*255+noise,go=mask?255*wt:g*255+noise,bo=mask?255*wt:b*255+noise
  if(showAlpha>.01&&!mask){
   let aR=showAlpha*.52
   ro=ro*(1-aR)+235*aR;go=go*(1-aR)+64*aR;bo=bo*(1-aR)+52*aR
  }
  out[o]=ro;out[o+1]=go;out[o+2]=bo;out[o+3]=step===4?src[n+3]*f*255:255
 }
 // Clarity (midtone local contrast) & Sharpen (high-frequency unsharp mask)
 const clarity=p.clarity||0,sharpen=p.sharpen||0
 if(!mask&&(clarity||sharpen)&&width>2&&rows>2){
  const lum=new Float32Array(totalPx)
  for(let i=0,o=0;i<totalPx;i++,o+=4)lum[i]=.2126*out[o]+.7152*out[o+1]+.0722*out[o+2]
  const cAmt=clarity*.009,sAmt=sharpen*.014
  for(let y=1;y<rows-1;y++){
   let rowIdx=y*width
   for(let x=1;x<width-1;x++){
    let idx=rowIdx+x,L=lum[idx]
    // 3x3 weighted blur for sharpen
    let blur3=(lum[idx-width-1]+2*lum[idx-width]+lum[idx-width+1]+2*lum[idx-1]+4*L+2*lum[idx+1]+lum[idx+width-1]+2*lum[idx+width]+lum[idx+width+1])/16
    let delta=0
    if(sharpen)delta+=(L-blur3)*sAmt
    if(clarity){
     let x2=Math.max(0,x-2),x3=Math.min(width-1,x+2),y2=Math.max(0,y-2),y3=Math.min(rows-1,y+2)
     let blur5=(blur3*4+lum[y2*width+x]+lum[y3*width+x]+lum[y*width+x2]+lum[y*width+x3])/8
     let midW=clamp(4*(L/255)*(1-L/255))
     delta+=(L-blur5)*cAmt*midW
    }
    if(delta){
     let o=idx*4
     out[o]=out[o]+delta;out[o+1]=out[o+1]+delta;out[o+2]=out[o+2]+delta
    }
   }
  }
 }
 // Clipping warning overlay (preview only)
 if(clipWarn&&!mask){
  for(let o=0;o<out.length;o+=4){
   let r=out[o],g=out[o+1],b=out[o+2]
   if(r>=254||g>=254||b>=254){out[o]=255;out[o+1]=42;out[o+2]=42}
   else if(r<=1&&g<=1&&b<=1){out[o]=42;out[o+1]=123;out[o+2]=255}
  }
 }
 return out
}
// Weighted farthest points followed by medoids. Representatives always occur in the rendered sample.
function palette(a){
 let bins=new Map(),hist=new Uint32Array(256)
 for(let i=0;i<a.length;i+=4*Math.max(1,Math.floor(a.length/120000))){
  if(a[i+3]<16)continue
  let r=a[i],g=a[i+1],b=a[i+2],key=(r>>4)*256+(g>>4)*16+(b>>4)
  hist[Math.round(.2126*r+.7152*g+.0722*b)]++
  let c=bins.get(key);if(c)c.n++;else bins.set(key,{x:[r,g,b],n:1})
 }
 const dist=(a,b)=>.95*(a[0]-b[0])**2+1.35*(a[1]-b[1])**2+.7*(a[2]-b[2])**2
 if(bins.size<5){
  bins.clear()
  for(let i=0;i<a.length;i+=4*Math.max(1,Math.floor(a.length/120000))){
   if(a[i+3]<16)continue
   const x=[a[i],a[i+1],a[i+2]],key=x.join(','),c=bins.get(key)
   if(c)c.n++;else bins.set(key,{x,n:1})
  }
 }
 let list=[...bins.values()].sort((a,b)=>b.n-a.n)
 if(!list.length)return {colors:[],hist}
 let pick=[list[0]]
 while(pick.length<5){
  let score=-1,best
  for(let c of list){
   let d=Math.min(...pick.map(p=>dist(p.x,c.x))),s=d*Math.pow(c.n,.38)
   if(s>score){best=c;score=s}
  }
  pick.push(best)
 }
 for(let k=0;k<3;k++){
  let groups=pick.map(()=>[])
  for(let c of list){
    let ds=pick.map(p=>dist(p.x,c.x));groups[ds.indexOf(Math.min(...ds))].push(c)
  }
  pick=groups.map((g,i)=>{
   if(!g.length)return pick[i]
   let avg=[0,1,2].map(j=>g.reduce((t,c)=>t+c.n*c.x[j],0)/g.reduce((t,c)=>t+c.n,0))
   return g.reduce((u,v)=>dist(u.x,avg)<dist(v.x,avg)?u:v)
  })
 }
 return {hist,colors:pick.map(p=>p.x).sort((a,b)=>a[0]+2*a[1]+a[2]-b[0]-2*b[1]-b[2])}
}
