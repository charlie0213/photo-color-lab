// Install as an app. Only on https (or localhost); opening the file directly works as before.
{
 const btn=$('install'),installed=matchMedia('(display-mode: standalone)').matches||navigator.standalone
 const apple=/iPhone|iPad|iPod/.test(navigator.userAgent)||navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1
 let ask=null
 if('serviceWorker' in navigator&&isSecureContext&&location.protocol.startsWith('http'))navigator.serviceWorker.register('sw.js').catch(()=>{})
 addEventListener('beforeinstallprompt',e=>{e.preventDefault();ask=e;btn.hidden=false})
 addEventListener('appinstalled',()=>{btn.hidden=true;toast('已安裝，可從主畫面開啟')})
 if(apple&&!installed&&location.protocol==='https:')btn.hidden=false
 btn.onclick=async()=>{
  if(ask){ask.prompt();const r=await ask.userChoice;ask=null;if(r.outcome==='accepted')btn.hidden=true;return}
  dialog('<h2>加到主畫面</h2><p>用 Safari 開啟這個網頁，按「分享」，再選「加入主畫面」。之後就能像 App 一樣開啟，沒有網路也能用。</p>')
 }
}
