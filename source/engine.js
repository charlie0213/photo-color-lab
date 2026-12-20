// Shared sRGB renderer. Input is interleaved 16-bit RGB or 8-bit RGBA.
const clamp=(x,m=0,M=1)=>Math.max(m,Math.min(M,x))
function hue(r,g,b,max,d){
 return !d?0:((max===r?(g-b)/d:max===g?2+(b-r)/d:4+(r-g)/d)*60+360)%360
}
function spline(values,x){
 let i=Math.min(3,Math.floor(x*4)),t=x*4-i,a=values[i],b=values[i+1],d=b-a
 let v=i?a-values[i-1]:d,w=i===3?d:values[i+2]-b
 return a+(b-a)*t*t*(3-2*t)+(v*d>0?2*v*d/(v+d):0)*t*(1-t)**2-(w*d>0?2*w*d/(w+d):0)*t*t*(1-t)
}
function render(src,p,width,offset=0,mask=false){
 const raw=src instanceof Uint16Array,step=raw?3:4,f=raw?1/65535:1/255
 const out=new Uint8ClampedArray(src.length/step*4),mix=p.mix/100
 const lut=new Float32Array(4097),bands=new Float32Array(361*3),edges=[0,30,60,120,182,220,270,322,360]
 let points=p.curve.map((x,i)=>i*.25+x/255)
 for(let i=0;i<=4096;i++){
  let y=i/4096,t=y
  if(p.ev){
   let linear=(y<=.04045?y/12.92:((y+.055)/1.055)**2.4)*2**(p.ev/100)
   t=linear<=.0031308?12.92*linear:1.055*linear**(1/2.4)-.055
   if(p.ev>0){let shoulder=Math.min(.3,p.ev*.003);if(t>1-shoulder)t=1-shoulder*Math.exp(-(t-1+shoulder)/shoulder)}
  }
  let arc=t*(1-t)
  lut[i]=spline(points,t)+arc*(.013*p.light+.018*p.contrast*(t-.5)+.019*(p.shadow*(1-t)**2+p.high*t*t))
 }
 for(let j=0;j<8;j++)for(let i=edges[j];i<edges[j+1];i++){
  let t=(i-edges[j])/(edges[j+1]-edges[j]);t=t*t*(3-2*t)
  for(let s=0;s<3;s++)bands[i*3+s]=p.hsl[j*3+s]*(1-t)+p.hsl[(j+1)%8*3+s]*t
 }
 bands.set(bands.subarray(0,3),1080)
 const wheels=p.wheels.map(([h,s])=>[0,120,240].map(k=>s*.0012*Math.cos((h-k)*Math.PI/180)))
 const locals=p.local.map(l=>{
   let [r,g,b]=l.rgb.map(x=>x/255),m=Math.max(r,g,b),d=m-Math.min(r,g,b)
   let target=(l.target||l.rgb).map(x=>x/255)
   return {...l,target,ty:target[0]*.2126+target[1]*.7152+target[2]*.0722,h0:hue(r,g,b,m,d),c:d,y:r*.2126+g*.7152+b*.0722,k:l.range/100}
 })
 const temp=p.temp*.0023,tint=p.tint*.0016
 for(let n=0,o=0;n<src.length;n+=step,o+=4){
  let R=src[n]*f,G=src[n+1]*f,B=src[n+2]*f
  let r=R*(1+temp+tint*.5),g=G*(1-tint),b=B*(1-temp+tint*.5)
  let mx=Math.max(r,g,b),mn=Math.min(r,g,b),d=mx-mn,y=.2126*r+.7152*g+.0722*b
  let u=clamp(y)*4096,j=Math.min(4095,u|0),Y=lut[j]+(lut[j+1]-lut[j])*(u-j)
  let h=hue(r,g,b,mx,d),i=Math.round(h)*3
  let k=clamp(d*12),s=1+(p.sat+bands[i+1]*k)*.01
  Y+=bands[i+2]*.007*k*(1-Math.abs(2*y-1))
  let a=(h+bands[i]*k+360)%360/60,ch=d*Math.max(0,s)*(1+clamp((Y-y)/(y+.08),-.65,.45)*.76)
  let v=ch*(1-Math.abs(a%2-1))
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
  let wt=0
  for(let l of locals){
    let m=Math.max(r,g,b),c=m-Math.min(r,g,b),H=hue(r,g,b,m,c),L=.2126*r+.7152*g+.0722*b
    let dh=Math.abs(H-l.h0),neutral=l.c<.075
    let D=((L-l.y)/(.075+l.k*.52))**2+((c-l.c)/(neutral?.035+l.k*.105:.12+l.k*.58))**2
    if(!neutral) D+=(Math.min(dh,360-dh)/(7+l.k*62))**2
    wt=Math.exp(-1.55*D)*(neutral?1:clamp((c-.025)/.055))
    if(wt<.0001||!(l.h||l.s||l.l||l.power)) continue
    let A=(H+l.h*wt+360)%360/60,C=c*(1+l.s*.01*wt),V=C*(1-Math.abs(A%2-1))
    r=A<1||A>=5?C:A<2||A>=4?V:0;g=A<1?V:A<3?C:A<4?V:0;b=A<2?0:A<3?V:A<5?C:V
    let b0=L+l.l*.004*wt-(r*.2126+g*.7152+b*.0722)
    r=clamp(r+b0);g=clamp(g+b0);b=clamp(b+b0)
    if(l.power){
     let amt=wt*l.power*.01
     let offset=clamp((L-l.ty)*.78,-.75,.75)
     r+=amt*(clamp(l.target[0]+offset)-r)
     g+=amt*(clamp(l.target[1]+offset)-g)
     b+=amt*(clamp(l.target[2]+offset)-b)
    }
  }
  let noise=0
  if(p.grain){
   let z=Math.imul(offset+(o>>2),0x45d9f3b);z=Math.imul(z^(z>>>16),0x45d9f3b)
   noise=(((z&255)+(z>>>24))/255-1)*p.grain*.82*clamp(5*y)*clamp(5-5*y)
  }
  out[o]=mask?255*wt:r*255+noise;out[o+1]=mask?255*wt:g*255+noise;out[o+2]=mask?255*wt:b*255+noise;out[o+3]=raw?255:src[n+3]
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
