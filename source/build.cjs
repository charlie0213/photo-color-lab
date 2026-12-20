const fs=require('node:fs'),path=require('node:path')
process.chdir(__dirname)
const read=f=>fs.readFileSync(f,'utf8'), b64=f=>fs.readFileSync(f).toString('base64')
const glue=read('vendor/libraw.js').replaceAll('import.meta.url','"file:///libraw.js"').split('export{')[0]
const worker=[glue,'const BINARY="'+b64('vendor/libraw.wasm')+'"',read('looks.js'),read('engine.js'),read('worker.js')].join(';\n')
const app=[read('engine.js'),read('looks.js'),read('app.js'),'start("'+b64('demo.jpg')+'")'].join(';\n')
fs.writeFileSync('../index.html',read('page.html').replace('/*STYLE*/',()=>read('style.css')).replace('/*WORKER*/',()=>worker).replace('/*APP*/',()=>app))

