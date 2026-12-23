// Optional AI noise reduction: FFDNet colour (Kai Zhang, MIT), run on the local GPU through WebGPU.
// The network sees 2x2 pixel blocks plus a noise map built from this photo's own measured noise.
const AI_PAD=24,AI_TILE=512
let aiReady=null
function halfToFloat(u){
 const s=u&0x8000?-1:1,e=u>>10&31,f=u&1023
 return e===0?s*f*2**-24:s*(1+f/1024)*2**(e-15)
}
function aiSetup(){
 return aiReady||=(async()=>{
  const adapter=await navigator.gpu?.requestAdapter({powerPreference:'high-performance'})
  if(!adapter)throw Error('這個瀏覽器或裝置無法使用 AI 降噪（需要 WebGPU）。請把 AI 降噪調回 0，改用手動降噪。')
  const dev=await adapter.requestDevice(),bin=Uint8Array.from(atob(FFDNET),c=>c.charCodeAt(0)),half=new Uint16Array(bin.buffer)
  dev.lost.then(()=>{aiReady=null})
  let at=0;const layers=[]
  for(let l=0;l<12;l++){
   const ci=l?96:13,co=l===11?12:96,I=Math.ceil(ci/4),O=co/4,w=new Float32Array(O*9*I*16),b=new Float32Array(co)
   for(let o=0;o<co;o++)for(let i=0;i<ci;i++)for(let k=0;k<9;k++)w[(((o>>2)*9+k)*I+(i>>2))*16+(i&3)*4+(o&3)]=halfToFloat(half[at++])
   for(let o=0;o<co;o++)b[o]=halfToFloat(half[at++])
   const put=a=>{let g=dev.createBuffer({size:a.byteLength,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST});dev.queue.writeBuffer(g,0,a);return g}
   const code=`
struct Size{w:u32,h:u32}
@group(0)@binding(0) var<storage,read> src:array<vec4f>;
@group(0)@binding(1) var<storage,read_write> dst:array<vec4f>;
@group(0)@binding(2) var<storage,read> weight:array<mat4x4f>;
@group(0)@binding(3) var<storage,read> bias:array<vec4f>;
@group(0)@binding(4) var<uniform> size:Size;
@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) g:vec3u){
 if(g.x>=size.w||g.y>=size.h){return;}
 var sum=bias[g.z];
 for(var k=0u;k<9u;k++){
  let x=i32(g.x)+i32(k%3u)-1;let y=i32(g.y)+i32(k/3u)-1;
  if(x<0||y<0||x>=i32(size.w)||y>=i32(size.h)){continue;}
  let p=(u32(y)*size.w+u32(x))*${I}u;let q=(g.z*9u+k)*${I}u;
  for(var i=0u;i<${I}u;i++){sum+=weight[q+i]*src[p+i];}
 }
 dst[(g.y*size.w+g.x)*${O}u+g.z]=${l===11?'sum':'max(sum,vec4f(0))'};
}`
   layers.push({O,w:put(w),b:put(b),pipe:await dev.createComputePipelineAsync({layout:'auto',compute:{module:dev.createShaderModule({code}),entryPoint:'main'}})})
  }
  const max=(AI_TILE/2+AI_PAD)**2,U=GPUBufferUsage,buf=(n,u)=>dev.createBuffer({size:n,usage:u})
  return {dev,layers,io:buf(max*64,U.STORAGE|U.COPY_DST),a:buf(max*384,U.STORAGE),b:buf(max*384,U.STORAGE),out:buf(max*48,U.STORAGE|U.COPY_SRC),read:buf(max*48,U.MAP_READ|U.COPY_DST),size:buf(8,U.UNIFORM|U.COPY_DST)}
 })().catch(e=>{aiReady=null;throw e})
}
async function aiTile(gpu,input,w,h){
 const {dev,layers,io,a,b,out,read,size}=gpu;dev.queue.writeBuffer(io,0,input);dev.queue.writeBuffer(size,0,Uint32Array.of(w,h))
 const cmd=dev.createCommandEncoder();let from=io,to=a
 layers.forEach((l,i)=>{
  if(i===11)to=out
  const pass=cmd.beginComputePass();pass.setPipeline(l.pipe)
  pass.setBindGroup(0,dev.createBindGroup({layout:l.pipe.getBindGroupLayout(0),entries:[from,to,l.w,l.b,size].map((buffer,binding)=>({binding,resource:{buffer}}))}))
  pass.dispatchWorkgroups(Math.ceil(w/8),Math.ceil(h/8),l.O);pass.end();from=to;to=from===a?b:a
 })
 cmd.copyBufferToBuffer(out,0,read,0,w*h*48);dev.queue.submit([cmd.finish()])
 await read.mapAsync(GPUMapMode.READ,0,w*h*48);const r=new Float32Array(read.getMappedRange(0,w*h*48)).slice();read.unmap();return r
}
// One brightness-dependent noise level from all measured scales and channels.
const aiSigma=s=>Float32Array.from({length:65},(_,i)=>Math.sqrt([0,1,2,3].reduce((t,l)=>t+s[0][l][i]**2+(s[1][l][i]**2+s[2][l][i]**2)/3,0)))
async function aiDenoise(a,w,h,ch,strength,sigma){
 const gpu=await aiSetup(),f=a instanceof Uint16Array?1/65535:a instanceof Float32Array?1:1/255,o=new Float32Array(a.length),level=aiSigma(sigma),k=strength/33
 const luma=split3(a,ch)[0],guide=smooth(smooth(luma,w,h,1),w,h,2)
 for(let ty=0;ty<h;ty+=AI_TILE)for(let tx=0;tx<w;tx+=AI_TILE){
  const x0=Math.max(0,tx-AI_PAD),y0=Math.max(0,ty-AI_PAD),x1=Math.min(w,tx+AI_TILE+AI_PAD),y1=Math.min(h,ty+AI_TILE+AI_PAD),W=Math.ceil((x1-x0)/2),H=Math.ceil((y1-y0)/2),t=new Float32Array(W*H*16)
  for(let y=0,n=0;y<H;y++)for(let x=0;x<W;x++,n+=16){
   for(let s=0;s<4;s++){const p=(Math.min(h-1,y0+y*2+(s>>1))*w+Math.min(w-1,x0+x*2+(s&1)))*ch;for(let c=0;c<3;c++)t[n+c*4+s]=a[p+c]*f}
   t[n+12]=Math.min(75/255,level[Math.round(clamp(guide[Math.min(h-1,y0+y*2)*w+Math.min(w-1,x0+x*2)])*64)]*k)
  }
  const r=await aiTile(gpu,t,W,H)
  for(let y=ty;y<Math.min(h,ty+AI_TILE);y++)for(let x=tx;x<Math.min(w,tx+AI_TILE);x++){
   const u=x-x0,v=y-y0,n=((v>>1)*W+(u>>1))*12+(v&1)*2+(u&1),p=(y*w+x)*ch
   for(let c=0;c<3;c++)o[p+c]=clamp(r[n+c*4]);if(ch===4)o[p+3]=a[p+3]*f
  }
 }
 return o
}
