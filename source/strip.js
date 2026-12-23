// Shared by the photo worker and its helpers: one export strip, from source samples to finished file samples.
const quantize=(f,wide,c,W,x0,cw)=>{
 const rows=f.length/4/W,o=wide?new Uint16Array(rows*cw*c):new Uint8Array(rows*cw*c),m=wide?257:1,top=wide?65535:255
 for(let y=0,k=0;y<rows;y++)for(let x=0,i=(y*W+x0)*4;x<cw;x++,i+=4)for(let j=0;j<c;j++){let v=f[i+j]*m+.5;o[k++]=v<0?0:v>top?top:v}
 return o
}
// q: p, W/H photo size, ch, a0/rows rows held in `a`, skip/n rows wanted, wide, c, cx/cw columns wanted, nr, plain, sigma
function makeStrip(a,q){
 const {p,W,H,ch,a0,rows,skip,n}=q;let f
 if(q.plain){const m=a instanceof Uint16Array?1/257:1;f=new Float32Array(a.length/ch*4);for(let k=0,o=0;k<a.length;k+=ch,o+=4){f[o]=a[k]*m;f[o+1]=a[k+1]*m;f[o+2]=a[k+2]*m;f[o+3]=ch===4?a[k+3]*m:255}}
 else{
  if(q.nr)a=denoise(a,W,rows,ch,p,q.sigma)
  f=render(a,p,W,0,false,{row0:a0,totalH:H,ch,float:true})
 }
 return quantize(f.subarray(skip*W*4,(skip+n)*W*4),q.wide,q.c,W,q.cx,q.cw)
}
