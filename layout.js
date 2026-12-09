// Layout page: wires GdsView to the sidebar.
document.addEventListener('DOMContentLoaded',async()=>{
const tile=new URLSearchParams(location.search).get('v')==='tile';
const $=s=>document.querySelector(s);
$(tile?'#vt':'#vm').classList.add('on');
const net=window.PLL_NETLIST,LN=window.PLL_DEVLINES,BO=window.PLL_BLOCK_OF,BL=window.PLL_BLOCKS;
let J;
const rowNames={ring:'Ring and ÷2',mix_n:'Mixed NMOS',buf_p:'PMOS: buffer, bias',res:'Resistors',cp_n:'Pump NMOS',cp_p:'Pump PMOS',cap:'MOS caps',cap_a:'MOS caps',cap_b:'MOS caps'};
const cfg={json:`view/${tile?'tile':'macro'}.json`,bin:`view/${tile?'tile':'macro'}.bin.gz`,nets:tile?null:'view/macro_nets.bin.gz',rowNames,blocks:BL,parts:(window.PLL_PARTS||{})[tile?'tile':'macro'],
 deviceHtml(d){const l=LN[d.name],b=BO[d.name];let h=`<p><b>${esc(d.name)}</b> ${b?`in <a href="blocks.html#${b}">${esc(BL[b].title)}</a>`:''}</p>`;
  if(l)h+=`<p><code>${esc(l[2])}</code> ${esc(l[3])}<br>Nodes: ${l[1].split(' ').map(n=>`<a href="#net=${esc(n)}"><code>${esc(n)}</code></a>`).join(' ')}<br><a href="view.html?f=${net}#L${l[0]}">Netlist line ${l[0]}</a></p>`;return h;},
 netHtml(n){const name=/^n\d|unnamed/.test(n)?'unnamed wire':n;return `<p>Net <b>${esc(name)}</b> lit up.</p>`;},
 cellHtml(i){const n=i[0].replace(/^.*__/,'');if(i[0]==='pll_analog')return `<p><b>The analog macro.</b> <a href="layout.html?v=macro">Open it</a>.</p>`;return `<p><b>${esc(n)}</b><br><span class="small dim">${esc(i[0])}, ${((i[3]-i[1])/1e3).toFixed(2)} × ${((i[4]-i[2])/1e3).toFixed(2)} µm</span></p>`;},
 onload(v){J=v.j;sidebar(v);}};
const view=new GdsView($('#gds'),cfg);window.view=view;
function sidebar(v){
 const pre={'Everything':null,'Metal':['Metal1','Metal2','Metal3','Metal4','Via1','Via2','Via3'],'Devices':['Poly2','COMP','Nwell','Contact'],'M1 + poly':['Metal1','Poly2','Contact','COMP']};
 for(const k in pre){const b=document.createElement('button');b.textContent=k;b.onclick=()=>v.preset(pre[k]);$('#presets').appendChild(b);}
 v.onMode=on=>{$('#flyt').textContent=on?'Orbit':'Fly';};
 $('#d3').onchange=e=>{v.set3(e.target.checked);$('#zsw').hidden=$('#d3b').hidden=!e.target.checked;};
 $('#flyt').onclick=()=>{v.setFly(!v.fly);v.ov.focus({preventScroll:true});};
 $('#rst3').onclick=()=>{v.reset3();v.ov.focus({preventScroll:true});};
 $('#zs').oninput=e=>{v.zscale=+e.target.value;v.draw3();};
 $('#lab').onchange=e=>{v.showLabels=e.target.checked;v.draw();};
 $('#parts').onchange=e=>{v.showParts=e.target.checked;v.draw();};
 if(new URLSearchParams(location.search).get('parts')==='0'){v.showParts=false;$('#parts').checked=false;}
 $('#rows').onchange=e=>{v.showRows=e.target.checked;v.draw();};
 const side=$('#side');
 if(!tile){
  const opts=[...new Set(J.devices.map(d=>d.name))].concat(J.nets.map(n=>n.name).filter(n=>!/^n\d/.test(n)));
  $('#ql').innerHTML=opts.map(o=>`<option value="${esc(o)}">`).join('');
  $('#q').onchange=e=>{const q=e.target.value.trim();v.clearHi();let h='';if(v.selNet(q)){h=cfg.netHtml(q);}else if(v.selDevice(q)){h=cfg.deviceHtml(J.devices.find(d=>d.name===q));}else h=`<p>Nothing called ${esc(q)}.</p>`;$('#info').innerHTML=h;v.setHash();v.draw();};
  let h='<h3>Blocks</h3><div class="btns">';for(const id in BL)h+=`<button data-b="${id}">${esc(BL[id].title.replace(/^\S+\s/,''))}</button>`;side.innerHTML=h+'<button data-b="">Clear</button></div>';
  side.querySelectorAll('button').forEach(b=>b.onclick=()=>{const id=b.dataset.b;v.clearHi();if(id){v.selDevices(BL[id].devices,BL[id].title);$('#info').innerHTML=`<p><b>${esc(BL[id].title)}</b>: ${BL[id].devices.length} devices. <a href="blocks.html#${id}">Read about it</a>.</p>`;history.replaceState(null,'','#block='+id);}else{v.fit();$('#info').innerHTML='';history.replaceState(null,'',location.pathname+location.search);}v.draw();});
  $('#dl').innerHTML=`<a href="src/blocks/pll/analog/layout/pll_analog.gds" download>pll_analog.gds</a>, <a href="gf180mcu.lyp" download>gf180mcu.lyp</a>. <a href="tools.html">How</a>.`;
 }else{
  $('#find').hidden=true;$('#rowsw').hidden=true;
  v.showCells=true;
  const counts={};for(const i of J.instances)counts[i[0]]=(counts[i[0]]||0)+1;
  const isFill=n=>/fill|endcap|tap/.test(n)||n==='pll_analog';
  const ty=Object.keys(counts).filter(k=>!isFill(k)).sort((a,b)=>counts[b]-counts[a]);
  side.innerHTML=`<h3>Logic cells</h3><label class="small"><input type="checkbox" id="cells" checked> Outline all logic</label><p class="small dim" style="margin:4px 0">Click a type to find it.</p><div class="btns" style="max-height:170px;overflow:auto">${ty.map(k=>`<button data-c="${esc(k)}">${esc(k.replace(/^.*__/,''))} ${counts[k]}</button>`).join('')}</div>`;
  $('#cells').onchange=e=>{v.showCells=e.target.checked;v.cellType=null;v.draw();};
  side.querySelectorAll('[data-c]').forEach(b=>b.onclick=()=>{v.showCells=true;v.cellType=v.cellType===b.dataset.c?null:b.dataset.c;v.draw();});
  $('#dl').innerHTML=`<a href="src/gds/tt_um_ihsan_sa_pll.gds" download>tt_um_ihsan_sa_pll.gds</a>, <a href="gf180mcu.lyp" download>gf180mcu.lyp</a>. <a href="tools.html">How</a>.`;
  $('#info').innerHTML='<p>The whole tile. The big block is the analog macro; cyan outlines are logic cells. Click a cell for its type.</p>';
 }
 v.draw();
}
try{await view.load();if(new URLSearchParams(location.search).get('3d')){$('#d3').checked=true;$('#d3').onchange({target:$('#d3')});}}catch(e){$('.msg').textContent='Could not load the layout: '+e.message;$('.msg').hidden=false;}
window.addEventListener('hashchange',()=>{view.clearHi();view.fromHash();});
});
