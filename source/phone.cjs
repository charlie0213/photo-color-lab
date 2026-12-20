// Optional, user-started, single-file LAN delivery. No writable routes.
const os=require('node:os'),http=require('node:http'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),QR=require('./QRCode')
const addrs=Object.values(os.networkInterfaces()).flat().filter(n=>!n.internal&&n.family==='IPv4'&&/^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.)/.test(n.address))
function printQR(link){
 let q=new QR(-1,0);q.addData(link);q.make()
 let n=q.getModuleCount(),dark=(x,y)=>x>=0&&y>=0&&x<n&&y<n&&q.isDark(y,x)
 for(let y=-4;y<n+4;y+=2){
  let line=''
  for(let x=-4;x<n+4;x++)line+=dark(x,y)?(dark(x,y)?' ':'▄'):(dark(x,y)?'▀':'█')
  console.log('\x1b[97;40m'+line+'\x1b[0m')
 }
}
function serve(a,port=43107){
 const token='/'+crypto.randomBytes(16).toString('hex'),html=fs.readFileSync(path.join(__dirname,'../index.html'))
 const srv=http.createServer((req,res)=>{
  let host=a.address+':'+srv.address().port
  if(req.method!=='GET'||req.url!==token||req.headers.host!==host||req.headers['content-length']||req.headers['transfer-encoding']){
   res.writeHead(404,{'Connection':'close'});res.end();return
  }
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','X-Content-Type-Options':'nosniff','Connection':'close'})
  res.end(html)
 })
 srv.on('error',e=>{console.log('無法啟動本機連線',e.code);process.exitCode=1})
 srv.listen(port,a.address,()=>{
  let link='http://'+a.address+':'+srv.address().port+token
  console.log('映色 ｜ 僅在可信任的私人 Wi-Fi 使用。手機掃碼或輸入網址。')
  console.log(link);printQR(link)
  console.log('15 分鐘後停止提供網頁。已載入頁面可繼續調色，請勿重整。按 Ctrl+C 提前結束。')
  setTimeout(()=>srv.close(),900000).unref()
 })
 return {srv,token}
}
if(require.main===module){
 if(!addrs.length){console.log('未找到私人 IPv4 網路。請改用本機 index.html。');process.exitCode=1}
 else if(addrs.length===1)serve(addrs[0])
 else{
  console.log('請選擇與手機相同 Wi-Fi 的網卡編號')
  addrs.forEach((a,i)=>console.log(i+1,a.address))
  let rl=require('node:readline').createInterface({input:process.stdin,output:process.stdout})
  rl.question('編號 > ',v=>{rl.close();let a=addrs[Number(v)-1];if(a)serve(a)})
 }
}
module.exports=serve
