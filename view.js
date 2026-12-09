document.addEventListener('DOMContentLoaded',async()=>{
const f=new URLSearchParams(location.search).get('f')||'',$=s=>document.querySelector(s),v=$('#v');
document.title=f.split('/').pop()+' · PLL';$('#fp').textContent=f;
const safe=f.split('/').map(encodeURIComponent).join('/'),src='src/'+safe,files=await (await fetch('files.json')).json(),ent=files.files.find(x=>x[0]===f),gh=`${files.gh}/blob/${files.commit}/${safe}`;
$('#fl').innerHTML=`<a href="${src}" download>download</a> <a href="${gh}">GitHub</a> <a href="files.html">all files</a>`;
if(!ent){v.innerHTML='<p>No such file at this commit.</p>';return;}
if(!ent[2]){v.innerHTML=`<p>This file isn't served here (scratch or over 3 MB). <a href="${gh}">Open it on GitHub</a>.</p>`;$('#fl').innerHTML=`<a href="${gh}">GitHub</a>`;return;}
if(/\.(png|jpe?g|gif|svg)$/i.test(f)){v.innerHTML=`<img src="${src}" alt="" style="max-width:100%">`;return;}
if(/\.pdf$/i.test(f)){v.innerHTML=`<iframe src="${src}" style="width:100%;height:85vh;border:1px solid var(--line)"></iframe>`;return;}
if(/\.(gds|gz|oas|fst|vcd|dat|bin|raw)$/i.test(f)||(ent[1]>1.5e6)){v.innerHTML=`<p>Binary or very large (${(ent[1]/1e6).toFixed(1)} MB). <a href="${src}" download>Download</a>.</p>`+(/\.gds$/.test(f)?`<p><a href="tools.html#r2">How to open it</a>.</p>`:'');return;}
const t=await (await fetch(src)).text();
if(/\.md$/i.test(f)&&!location.hash.startsWith('#L')){v.className='md';v.innerHTML=renderMd(t,f);return;}
if(/\.json$/i.test(f)){try{codeView(v,JSON.stringify(JSON.parse(t),null,1),f);return;}catch(e){}}
codeView(v,t,f);
});
