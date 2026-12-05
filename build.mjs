import fs from 'node:fs';
// node build.mjs           -> index.html (offline: solo and local play)
// node build.mjs --public  -> also public/ for Cloudflare (index.html with online play enabled + runtime images)
const root=new URL('./',import.meta.url);
const read=p=>fs.readFileSync(new URL(p,root),'utf8');
const files=['engine/dist/data.js','engine/dist/engine.js','engine/dist/ai.js','src/record.js','src/theme.js','src/sound.js','src/results.js','src/online.js','src/app.js'];
const bundle=files.map(p=>read(p).replace(/^import .*;\s*$/gm,'').replace(/^export /gm,'')).join('\n');
const page=online=>read('index.template.html').replace('/*__CSS__*/',()=>read('src/styles.css')).replace('/*__JS__*/',()=>(online?'globalThis.SUBULLAN_ONLINE=true;\n':'')+bundle.replace(/<\/script/gi,'<\\/script'));
fs.writeFileSync(new URL('index.html',root),page(false));
if(process.argv.includes('--public')){
 const out=new URL('public/',root);
 fs.rmSync(out,{recursive:true,force:true});
 for(const d of ['sm','md','ui'])fs.cpSync(new URL(`assets/${d}/`,root),new URL(`assets/${d}/`,out),{recursive:true});
 fs.writeFileSync(new URL('index.html',out),page(true));
 console.log('public/ ready');
}
