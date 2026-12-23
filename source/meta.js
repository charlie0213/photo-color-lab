// Colour profiles, EXIF, and lossless PNG / TIFF codecs. Runs inside the worker, no dependencies.
const ascii=(a,i,n)=>String.fromCharCode(...a.subarray(i,i+n))
const bytes=s=>Uint8Array.from(s,c=>c.charCodeAt(0))
function joinBytes(list){
 let o=new Uint8Array(list.reduce((s,a)=>s+a.length,0)),i=0
 for(let a of list){o.set(a,i);i+=a.length}
 return o
}

// ---------- ICC ----------
// Columns are the red, green and blue primaries in D50 XYZ.
const SRGB=[.4360747,.3850649,.1430804,.2225045,.7168786,.0606169,.0139322,.0971045,.7141733]
const P3=[.5151187,.2919778,.1571035,.2411892,.6922441,.0665668,-.0010505,.0418791,.7840713]
const srgbLinear=x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4
const srgbEncode=x=>x<=.0031308?x*12.92:1.055*x**(1/2.4)-.055
function mat3inv(m){
 let [a,b,c,d,e,f,g,h,i]=m,A=e*i-f*h,B=f*g-d*i,C=d*h-e*g,t=1/(a*A+b*B+c*C)
 return [A*t,(c*h-b*i)*t,(b*f-c*e)*t,B*t,(a*i-c*g)*t,(c*d-a*f)*t,C*t,(b*g-a*h)*t,(a*e-b*d)*t]
}
function mat3mul(a,b){
 let o=[];for(let r=0;r<3;r++)for(let c=0;c<3;c++)o.push(a[r*3]*b[c]+a[r*3+1]*b[c+3]+a[r*3+2]*b[c+6]);return o
}
function parseICC(a){
 if(!a||a.length<132||ascii(a,16,4)!=='RGB ')return null
 const v=new DataView(a.buffer,a.byteOffset,a.length),tags={},s15=i=>v.getInt32(i)/65536
 for(let i=0,n=v.getUint32(128);i<n&&132+i*12+12<=a.length;i++)tags[ascii(a,132+i*12,4)]=v.getUint32(136+i*12)
 const need=['rXYZ','gXYZ','bXYZ','rTRC','gTRC','bTRC']
 if(tags.A2B0||need.some(k=>!(k in tags)))return null
 const m=[];for(let r=0;r<3;r++)for(let k of need.slice(0,3))m.push(s15(tags[k]+8+r*4))
 const curve=o=>{
  let t=ascii(a,o,4)
  if(t==='curv'){
   let n=v.getUint32(o+8)
   if(!n)return x=>x
   if(n===1){let g=v.getUint16(o+12)/256;return x=>x**g}
   return x=>{let p=x*(n-1),i=Math.min(n-2,Math.floor(p)),y=v.getUint16(o+12+i*2),z=v.getUint16(o+14+i*2);return (y+(z-y)*(p-i))/65535}
  }
  if(t==='para'){
   let k=v.getUint16(o+8),q=[];for(let i=0;i<[1,3,4,5,7][k];i++)q.push(s15(o+12+i*4))
   let [g,A=1,B=0,c=0,d=0,e=0,f=0]=q
   if(k===0)return x=>x**g
   if(k===1)return x=>x>=-B/A?(A*x+B)**g:0
   if(k===2)return x=>x>=-B/A?(A*x+B)**g+c:c
   if(k===3)return x=>x>=d?(A*x+B)**g:c*x
   return x=>x>=d?(A*x+B)**g+e:c*x+f
  }
  throw Error('icc')
 }
 try{return {m,trc:need.slice(3).map(k=>curve(tags[k]))}}catch{return null}
}
function classify(prof){
 const near=m=>prof.m.every((x,i)=>Math.abs(x-m[i])<.004)&&prof.trc.every(f=>[.1,.25,.5,.75].every(x=>Math.abs(f(x)-srgbLinear(x))<.006))
 return near(SRGB)?'srgb':near(P3)?'p3':'matrix'
}
function makeICC(kind){
 const m=kind==='p3'?P3:SRGB,name=kind==='p3'?'Display P3':'sRGB',N=1024
 const s15=(...x)=>{let o=new Uint8Array(8+x.length*4),v=new DataView(o.buffer);o.set(bytes('XYZ '));x.forEach((n,i)=>v.setInt32(8+i*4,Math.round(n*65536)));return o}
 let trc=new Uint8Array(12+N*2),tv=new DataView(trc.buffer);trc.set(bytes('curv'));tv.setUint32(8,N)
 for(let i=0;i<N;i++)tv.setUint16(12+i*2,Math.round(srgbLinear(i/(N-1))*65535))
 let desc=new Uint8Array(12+name.length+1+78),dv=new DataView(desc.buffer);desc.set(bytes('desc'));dv.setUint32(8,name.length+1);desc.set(bytes(name),12)
 let cprt=joinBytes([bytes('text\0\0\0\0'),bytes('Public domain\0')])
 const data=[['desc',desc],['cprt',cprt],['wtpt',s15(.9642,1,.8249)],['rXYZ',s15(m[0],m[3],m[6])],['gXYZ',s15(m[1],m[4],m[7])],['bXYZ',s15(m[2],m[5],m[8])],['rTRC',trc],['gTRC',trc],['bTRC',trc]]
 let off=132+data.length*12,parts=[],seen=new Map(),head=new Uint8Array(off),v=new DataView(head.buffer)
 v.setUint32(128,data.length)
 data.forEach(([k,d],i)=>{
  if(!seen.has(d)){seen.set(d,off);let pad=new Uint8Array((d.length+3)&~3);pad.set(d);parts.push(pad);off+=pad.length}
  head.set(bytes(k),132+i*12);v.setUint32(136+i*12,seen.get(d));v.setUint32(140+i*12,d.length)
 })
 v.setUint32(0,off);v.setUint32(8,0x02100000);head.set(bytes('mntrRGB XYZ '),12)
 ;[2026,1,1].forEach((n,i)=>v.setUint16(24+i*2,n));head.set(bytes('acsp'),36)
 v.setInt32(68,Math.round(.9642*65536));v.setInt32(72,65536);v.setInt32(76,Math.round(.8249*65536))
 return joinBytes([head,...parts])
}
// Native file numbers -> numbers of the on-screen canvas. Never touches exported pixels.
function displayTransform(prof,target){
 const m=mat3mul(mat3inv(target==='p3'?P3:SRGB),prof.m)
 const L=prof.trc.map(f=>Float32Array.from({length:256},(_,i)=>f(i/255)))
 const E=Uint8ClampedArray.from({length:8193},(_,i)=>Math.round(srgbEncode(i/8192)*255))
 return a=>{
  for(let i=0;i<a.length;i+=4){
   let r=L[0][a[i]],g=L[1][a[i+1]],b=L[2][a[i+2]]
   for(let c=0;c<3;c++)a[i+c]=E[Math.round(clamp(m[c*3]*r+m[c*3+1]*g+m[c*3+2]*b)*8192)]
  }
  return a
 }
}

// ---------- EXIF ----------
// Reads a bare TIFF-structured EXIF block.
function parseExif(a){
 if(!a||a.length<8)return null
 const v=new DataView(a.buffer,a.byteOffset,a.length),le=v.getUint16(0)===0x4949
 if(!le&&v.getUint16(0)!==0x4d4d||v.getUint16(2,le)!==42)return null
 const ifd=off=>{
  const m={};if(off<8||off+2>a.length)return m
  for(let i=0,n=v.getUint16(off,le);i<n;i++){
   const e=off+2+i*12;if(e+12>a.length)break
   const tag=v.getUint16(e,le),type=v.getUint16(e+2,le),num=v.getUint32(e+4,le),size=num*({1:1,2:1,3:2,4:4,5:8,7:1,9:4,10:8}[type]||0)
   const p=size<=4?e+8:v.getUint32(e+8,le);if(!size||p+size>a.length)continue
   const rat=i=>{let d=v.getUint32(p+i*8+4,le);return d?v.getUint32(p+i*8,le)/d:0}
   if(type===2){try{m[tag]=new TextDecoder().decode(a.subarray(p,p+num)).split('\0')[0].trim()}catch{}}
   else if(type===3)m[tag]=v.getUint16(p,le)
   else if(type===4)m[tag]=v.getUint32(p,le)
   else if(type===5)m[tag]=num===1?rat(0):[0,1,2,3].slice(0,num).map(rat)
  }
  return m
 }
 const A=ifd(v.getUint32(4,le)),B=A[0x8769]?ifd(A[0x8769]):{},s=x=>typeof x==='string'?x:'',n=x=>typeof x==='number'?x:0,r1=x=>Math.round(x*10)/10
 const join=(mk,md)=>md?(mk&&!md.toLowerCase().startsWith(mk.toLowerCase())?mk+' '+md:md):mk
 let lens=join(s(B[0xa433]),s(B[0xa434]))
 if(!s(B[0xa434])&&B[0xa432]?.[0]){let [x,y,f]=B[0xa432].map(r1);lens=[s(B[0xa433]),(x===y||!y?x:x+'-'+y)+'mm',f?'f/'+f:''].filter(Boolean).join(' ')}
 const o={camera:join(s(A[0x10f]),s(A[0x110])),make:s(A[0x10f]),model:s(A[0x110]),lens,focal:r1(n(B[0x920a])),focal35:Math.round(n(B[0xa405])),aperture:r1(n(B[0x829d])),shutter:n(B[0x829a]),iso:Math.round(n(B[0x8827])),software:s(A[0x131]),desc:s(A[0x10e]),date:s(B[0x9003])}
 return o.camera||o.lens||o.focal||o.aperture||o.shutter||o.iso||o.software||o.desc||o.date?o:null
}
// The pixels are already upright and may have been resized, so those tags must follow. Stale thumbnail is unlinked.
function patchExif(src,w,h){
 const a=src.slice(),v=new DataView(a.buffer),le=v.getUint16(0)===0x4949
 const walk=(off,set)=>{
  if(off<8||off+2>a.length)return
  let n=v.getUint16(off,le);if(off+2+n*12>a.length)return
  for(let i=0;i<n;i++){
   const e=off+2+i*12,t=v.getUint16(e,le);if(!(t in set))continue
   if(set[t]===null){walk(v.getUint32(e+8,le),{0xa002:w,0xa003:h});continue}
   if(v.getUint16(e+2,le)===3){v.setUint16(e+8,Math.min(65535,set[t]),le);v.setUint16(e+10,0,le)}else v.setUint32(e+8,set[t],le)
  }
  return off+2+n*12
 }
 try{let next=walk(v.getUint32(4,le),{0x112:1,0x8769:null});if(next+4<=a.length)v.setUint32(next,0,le)}catch{return null}
 return a
}
const rational=x=>x>=1?[Math.round(x*1000),1000]:[10,Math.round(10/x)]
function exifTags(x){
 if(!x)return [[],[]]
 const date=/^\d{4}:\d\d:\d\d \d\d:\d\d:\d\d$/.test(x.date||'')?x.date:'',A=[],B=[]
 if(x.desc)A.push([0x10e,2,x.desc]);if(x.make)A.push([0x10f,2,x.make]);if(x.model)A.push([0x110,2,x.model])
 if(x.shutter)B.push([0x829a,5,rational(x.shutter)]);if(x.aperture)B.push([0x829d,5,rational(x.aperture)])
 if(x.iso)B.push([0x8827,3,[Math.min(65535,x.iso)]])
 B.push([0x9000,7,bytes('0231')])
 if(date)B.push([0x9003,2,date])
 if(x.focal)B.push([0x920a,5,rational(x.focal)]);if(x.focal35)B.push([0xa405,3,[x.focal35]])
 if(x.lens)B.push([0xa434,2,x.lens])
 return [A,B]
}
// Little-endian TIFF header holding IFD0 and an optional EXIF IFD. Shared by EXIF blocks and TIFF files.
function tiffHeader(A,B){
 const enc=([tag,type,val])=>{
  let d
  if(type===2)d=new TextEncoder().encode(val+'\0')
  else if(type===7)d=val
  else{d=new Uint8Array(val.length*(type===3?2:4));let v=new DataView(d.buffer);val.forEach((n,i)=>type===3?v.setUint16(i*2,n,true):v.setUint32(i*4,n,true))}
  return {tag,type,d,n:type===5?val.length/2:type===2||type===7?d.length:val.length}
 }
 const main=A.map(enc),sub=B.map(enc)
 if(sub.length)main.push(enc([0x8769,4,[0]]))
 for(let l of [main,sub])l.sort((a,b)=>a.tag-b.tag)
 const table=l=>l.length?2+l.length*12+4:0
 let subAt=8+table(main),pos=subAt+table(sub)
 for(let e of [...main,...sub])if(e.d.length>4){e.at=pos;pos+=(e.d.length+1)&~1}
 const o=new Uint8Array(pos),v=new DataView(o.buffer);o.set([73,73,42,0,8,0,0,0])
 const put=(l,at)=>{
  v.setUint16(at,l.length,true)
  l.forEach((e,i)=>{let p=at+2+i*12;v.setUint16(p,e.tag,true);v.setUint16(p+2,e.type,true);v.setUint32(p+4,e.n,true)
   if(e.tag===0x8769)v.setUint32(p+8,subAt,true);else if(e.at){v.setUint32(p+8,e.at,true);o.set(e.d,e.at)}else o.set(e.d,p+8)})
 }
 put(main,8);if(sub.length)put(sub,subAt)
 return o
}
function buildExif(x){if(!x)return null;let [A,B]=exifTags(x);return tiffHeader(A,B)}

// ---------- JPEG segments ----------
function readJpegMeta(a){
 const v=new DataView(a.buffer,a.byteOffset,a.length),icc=[];let exif=null,w=0,h=0,comps=3
 for(let j=2;j+4<=a.length;){
  if(a[j]!==255)break
  while(a[j]===255)j++
  let m=a[j++];if(m===0xda||m===0xd9)break
  let n=v.getUint16(j);if(n<2)break
  if(m===0xe1&&!exif&&ascii(a,j+2,6)==='Exif\0\0')exif=a.slice(j+8,j+n)
  if(m===0xe2&&ascii(a,j+2,12)==='ICC_PROFILE\0')icc[a[j+14]-1]=a.slice(j+16,j+n)
  if(m>=0xc0&&m<=0xcf&&![0xc4,0xc8,0xcc].includes(m)){h=v.getUint16(j+3);w=v.getUint16(j+5);comps=a[j+7]}
  j+=n
 }
 return {exif,icc:icc.length?joinBytes(icc.filter(Boolean)):null,w,h,comps}
}
async function jpegWithMeta(blob,exif,icc){
 const a=new Uint8Array(await blob.arrayBuffer()),v=new DataView(a.buffer),seg=(m,d)=>{let o=new Uint8Array(4+d.length);o.set([255,m,(d.length+2)>>8,(d.length+2)&255]);o.set(d,4);return o}
 const parts=[a.subarray(0,2)];let j=2,keep=[]
 while(a[j]===255&&a[j+1]>=0xe0&&a[j+1]<=0xef){let n=v.getUint16(j+2)+2;if(a[j+1]===0xe0)keep.push(a.subarray(j,j+n));j+=n}
 if(exif&&exif.length<65500)parts.push(seg(0xe1,joinBytes([bytes('Exif\0\0'),exif])));else parts.push(...keep)
 if(icc){
  let N=Math.ceil(icc.length/65000)
  for(let i=0;i<N;i++)parts.push(seg(0xe2,joinBytes([bytes('ICC_PROFILE\0'),Uint8Array.of(i+1,N),icc.subarray(i*65000,(i+1)*65000)])))
 }
 parts.push(a.subarray(j))
 return new Blob(parts,{type:'image/jpeg'})
}

// ---------- PNG ----------
const crcTab=(()=>{let t=new Uint32Array(256);for(let i=0;i<256;i++){let c=i;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;t[i]=c>>>0}return t})()
function pngChunk(type,data){
 let o=new Uint8Array(12+data.length),v=new DataView(o.buffer),c=0xffffffff;v.setUint32(0,data.length);o.set(bytes(type),4);o.set(data,8)
 for(let i=4;i<8+data.length;i++)c=crcTab[(c^o[i])&255]^(c>>>8)
 v.setUint32(8+data.length,(c^0xffffffff)>>>0);return o
}
async function pipe(stream,data){return new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(stream)).arrayBuffer())}
const paeth=(a,b,c)=>{let p=a+b-c,x=Math.abs(p-a),y=Math.abs(p-b),z=Math.abs(p-c);return x<=y&&x<=z?a:y<=z?b:c}
// Decodes every non-interlaced PNG at its own bit depth. Browsers would squeeze 16-bit files to 8.
async function decodePNG(a){
 const v=new DataView(a.buffer,a.byteOffset,a.length),idat=[];let W,H,bits,type,pal,trns,icc=null,exif=null
 for(let j=8;j+12<=a.length;){
  let n=v.getUint32(j),t=ascii(a,j+4,4),d=a.subarray(j+8,j+8+n)
  if(t==='IHDR'){W=v.getUint32(j+8);H=v.getUint32(j+12);bits=d[8];type=d[9];if(d[12])return {interlaced:true}}
  else if(t==='PLTE')pal=d
  else if(t==='tRNS')trns=d
  else if(t==='iCCP'){try{icc=await pipe(new DecompressionStream('deflate'),d.subarray(d.indexOf(0)+2))}catch{}}
  else if(t==='eXIf')exif=d.slice()
  else if(t==='IDAT')idat.push(d)
  else if(t==='IEND')break
  j+=n+12
 }
 check(W,H)
 const chan={0:1,2:3,3:1,4:2,6:4}[type],bpp=Math.max(1,chan*bits>>3),row=Math.ceil(W*chan*bits/8),wide=bits===16
 const alpha=type===4||type===6||!!trns,ch=wide?(alpha?4:3):4,out=wide?new Uint16Array(W*H*ch):new Uint8ClampedArray(W*H*4)
 let prev=new Uint8Array(row),cur=new Uint8Array(row),y=0,have=0,filter=-1,hasAlpha=false
 const key=trns&&type!==3?[0,2,4].map(i=>i<trns.length?trns[i]*256+trns[i+1]:0):null
 const line=()=>{
  if(filter===1)for(let i=bpp;i<row;i++)cur[i]+=cur[i-bpp]
  else if(filter===2)for(let i=0;i<row;i++)cur[i]+=prev[i]
  else if(filter===3)for(let i=0;i<row;i++)cur[i]+=((i<bpp?0:cur[i-bpp])+prev[i])>>1
  else if(filter===4)for(let i=0;i<row;i++)cur[i]+=i<bpp?prev[i]:paeth(cur[i-bpp],prev[i],prev[i-bpp])
  const full=wide?65535:255,mul=bits<8&&type===0?255/((1<<bits)-1):1
  for(let x=0,o=y*W*ch;x<W;x++,o+=ch){
   let s=i=>wide?cur[(x*chan+i)*2]*256+cur[(x*chan+i)*2+1]:bits===8?cur[x*chan+i]:(cur[x*bits>>3]>>(8-bits-(x*bits&7)))&((1<<bits)-1)
   let r=s(0),g=r,b=r,A=full
   if(type===3){A=trns&&r<trns.length?trns[r]:255;b=pal[r*3+2];g=pal[r*3+1];r=pal[r*3]}
   else{
    if(chan>2){g=s(1);b=s(2)}
    if(type===4)A=s(1);if(type===6)A=s(3)
    if(key&&r===key[0]&&(type===0||g===key[1]&&b===key[2]))A=0
    if(mul!==1)r=g=b=r*mul
   }
   out[o]=r;out[o+1]=g;out[o+2]=b;if(ch===4)out[o+3]=A
   if(A!==full)hasAlpha=true
  }
  let t=prev;prev=cur;cur=t;y++;have=0;filter=-1
 }
 const reader=new Blob(idat).stream().pipeThrough(new DecompressionStream('deflate')).getReader()
 for(let r;y<H&&!(r=await reader.read()).done;)for(let i=0,d=r.value;i<d.length&&y<H;){
  if(filter<0){filter=d[i++];continue}
  let n=Math.min(row-have,d.length-i);cur.set(d.subarray(i,i+n),have);have+=n;i+=n;if(have===row)line()
 }
 if(y<H)throw Error('PNG 資料不完整。')
 return {W,H,full:out,ch,bits:wide?16:8,hasAlpha,icc,exif}
}
// Encoders take finished rows of 8- or 16-bit samples in `c` channels and never resample them.
function pngEncoder(W,H,c,bits,icc,exif){
 const bpp=c*bits/8,row=W*bpp,cs=new CompressionStream('deflate'),w=cs.writable.getWriter(),done=new Response(cs.readable).blob()
 let prev=new Uint8Array(row),cur=new Uint8Array(row)
 return {
  async push(a,rows){
   const o=new Uint8Array(rows*(row+1)),n=W*c,t=[new Uint8Array(row),new Uint8Array(row),new Uint8Array(row)]
   for(let y=0;y<rows;y++){
    if(bits===16)for(let i=0,k=y*n;i<n;i++,k++){cur[i*2]=a[k]>>8;cur[i*2+1]=a[k]}else cur.set(a.subarray(y*n,y*n+n))
    let s=[0,0,0]
    for(let i=0;i<row;i++){
     let l=i<bpp?0:cur[i-bpp],u=prev[i],q=i<bpp?0:prev[i-bpp],x=cur[i]
     let e=t[0][i]=x-l;s[0]+=e<128?e:256-e;e=t[1][i]=x-u;s[1]+=e<128?e:256-e;e=t[2][i]=x-paeth(l,u,q);s[2]+=e<128?e:256-e
    }
    let k=s.indexOf(Math.min(...s));o[y*(row+1)]=[1,2,4][k];o.set(t[k],y*(row+1)+1)
    let z=prev;prev=cur;cur=z
   }
   await w.write(o)
  },
  async finish(){
   await w.close();const z=await done
   const head=new Uint8Array(13),v=new DataView(head.buffer);v.setUint32(0,W);v.setUint32(4,H);head[8]=bits;head[9]=c===4?6:2
   const parts=[Uint8Array.of(137,80,78,71,13,10,26,10),pngChunk('IHDR',head)]
   if(icc)parts.push(pngChunk('iCCP',joinBytes([bytes('ICC\0\0'),await pipe(new CompressionStream('deflate'),icc)])))
   if(exif)parts.push(pngChunk('eXIf',exif))
   for(let i=0;i<z.size;i+=1<<24)parts.push(pngChunk('IDAT',new Uint8Array(await z.slice(i,i+(1<<24)).arrayBuffer())))
   parts.push(pngChunk('IEND',new Uint8Array(0)))
   return new Blob(parts,{type:'image/png'})
  }
 }
}
function tiffEncoder(W,H,c,icc,exif){
 const parts=[],size=W*H*c*2
 if(size>4.2e9)throw Error('照片超過 TIFF 格式的 4 GB 上限，請改用 PNG。')
 return {
  async push(a){let b=new Uint8Array(a.buffer,a.byteOffset,a.byteLength);parts.push(new Blob([b]))},
  async finish(){
   // One strip: every row has the same width, so a single offset is enough.
   const [A,B]=exifTags(exif),make=start=>tiffHeader([...A,[256,4,[W]],[257,4,[H]],[258,3,Array(c).fill(16)],[259,3,[1]],[262,3,[2]],[273,4,[start]],[277,3,[c]],[278,4,[H]],[279,4,[size]],[282,5,[300,1]],[283,5,[300,1]],[284,3,[1]],[296,3,[2]],[305,2,'Photo Lab'],...(c===4?[[338,3,[2]]]:[]),...(icc?[[34675,7,icc]]:[])],B)
   return new Blob([make(make(0).length),...parts],{type:'image/tiff'})
  }
 }
}
