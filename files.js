document.addEventListener('DOMContentLoaded',async()=>{
const D=await (await fetch('files.json')).json(),$=s=>document.querySelector(s);
const size=b=>b>1e6?(b/1e6).toFixed(1)+' MB':b>1e3?(b/1e3).toFixed(0)+' kB':b+' B';
const Q={'Netlist':'netlist/','Testbenches':'analog/tb','Recorded reports':'reports/recorded','RTL':'digital/rtl','Layout':'analog/layout','GDS':'.gds','Paper':'docs/paper','Whole-loop TB':'blocks/pll/tb'};
$('#q').innerHTML=Object.keys(Q).map(k=>`<a href="#${encodeURIComponent(Q[k])}" data-q="${esc(Q[k])}">${esc(k)}</a>`).join('');
const f=$('#f');function run(){const ws=f.value.toLowerCase().split(/\s+/).filter(Boolean),hit=D.files.filter(x=>ws.every(w=>x[0].toLowerCase().includes(w)));
 $('#n').textContent=`${hit.length} of ${D.files.length} at ${D.commit.slice(0,7)}`;
 $('#t').innerHTML=hit.slice(0,400).map(x=>{const p=esc(x[0]),gh=`${D.gh}/blob/${D.commit}/${p}`;return `<tr><td>${x[2]?`<a href="view.html?f=${encodeURIComponent(x[0])}">${p}</a>`:`<span class="dim">${p}</span>`}</td><td class="n small">${size(x[1])}</td><td class="small">${x[2]?`<a href="src/${p}" download>raw</a> · `:''}<a href="${gh}">GitHub</a></td></tr>`;}).join('')+(hit.length>400?`<tr><td colspan=3 class="dim">${hit.length-400} more; filter further.</td></tr>`:'');}
f.oninput=()=>{history.replaceState(null,'','#'+encodeURIComponent(f.value));run();};
const fromHash=()=>{f.value=decodeURIComponent(location.hash.slice(1));run();};window.addEventListener('hashchange',fromHash);fromHash();
});
