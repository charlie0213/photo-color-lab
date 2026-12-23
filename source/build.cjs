const fs=require('node:fs'),path=require('node:path')
process.chdir(__dirname)
const read=f=>fs.readFileSync(f,'utf8'), b64=f=>fs.readFileSync(f).toString('base64')
const glue=read('vendor/libraw.js').replaceAll('import.meta.url','"file:///libraw.js"').split('export{')[0]
const helper=[read('xtrans.js'),read('looks.js'),read('engine.js'),read('denoise.js'),read('strip.js'),read('helper.js')].join(';\n')
const worker=[glue,'const BINARY="'+b64('vendor/libraw.wasm')+'"',read('looks.js'),read('engine.js'),read('meta.js'),read('denoise.js'),'const FFDNET="'+b64('vendor/ffdnet-color.f16')+'"',read('ai.js'),read('xtrans.js'),read('strip.js'),'const HELPER='+JSON.stringify(helper),read('pool.js'),read('worker.js')].join(';\n')
const app=[read('engine.js'),read('looks.js'),read('app.js'),read('install.js'),'start("'+b64('demo.jpg')+'")'].join(';\n')
const html=read('page.html').replace('/*STYLE*/',()=>read('style.css')).replace('/*WORKER*/',()=>worker).replace('/*APP*/',()=>app)
// index.html works alone. The files below only matter when it is served over https and installed as an app.
const assets=['manifest.webmanifest','icon-192.png','icon-512.png','icon-maskable.png','apple-touch-icon.png'],sum=require('node:crypto').createHash('sha256').update(html)
for(const f of assets){const b=fs.readFileSync(f);sum.update(b);fs.writeFileSync('../'+f,b)}
fs.writeFileSync('../index.html',html)
fs.writeFileSync('../sw.js',read('sw.js').replace('/*VERSION*/',sum.digest('hex').slice(0,12)))
