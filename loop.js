document.addEventListener('DOMContentLoaded',()=>{
const $=s=>document.querySelector(s);
const BASE={icp:18.84,code:0,kvco:116.45,r1:27.01,c1:20.09,c2:2.13,cpad:0,pn:16,fref:6.25};
const S=[['kvco','Kvco, MHz/V',20,300,.5],['r1','R1, kΩ',5,80,.1],['c1','C1, pF',5,40,.1],['c2','C2, pF',.5,10,.05],['cpad','Pad, pF',0,5,.1],['fref','f ref, MHz',5,12.5,.05]];
const SC=[20,25,30,40];let v={...BASE};
const ctl=$('#ctl');
ctl.innerHTML=`<div class="sl"><label><span>Trim code</span><b id="v-code"></b></label><input type="range" id="s-code" min="0" max="3" step="1"></div><div class="sl"><label><span>P×N</span><b id="v-pn"></b></label><input type="range" id="s-pn" min="0" max="4" step="1"></div>`+S.map(s=>`<div class="sl"><label><span>${s[1]}</span><b id="v-${s[0]}"></b></label><input type="range" id="s-${s[0]}" min="${s[2]}" max="${s[3]}" step="${s[4]}"></div>`).join('');
const PN=[8,16,24,32,40];
const P=(pn)=>({icp:v.icp*1e-6*SC[v.code]/20,kvco:v.kvco*1e6,r1:v.r1*1e3,c1:v.c1*1e-12,c2:v.c2*1e-12,pn:pn||v.pn,cpad:v.cpad*1e-12});
const a0=LoopCalc.analyse({icp:BASE.icp*1e-6,kvco:BASE.kvco*1e6,r1:BASE.r1*1e3,c1:BASE.c1*1e-12,c2:BASE.c2*1e-12,pn:16,cpad:0});
const tile=(t,val,base,d)=>`<div class="tile"><b>${val.toFixed(d)}</b><span>${t}; design ${base.toFixed(d)}</span></div>`;
function up(){const p=P(),a=LoopCalc.analyse(p),b=LoopCalc.bode(p,160);
 $('#v-code').textContent=v.code.toString(2).padStart(2,'0')+', '+(v.icp*SC[v.code]/20).toFixed(1)+' µA';$('#v-pn').textContent=v.pn+', VCO '+(v.fref*v.pn).toFixed(0)+' MHz';$('#s-code').value=v.code;$('#s-pn').value=PN.indexOf(v.pn);
 for(const s of S){$('#v-'+s[0]).textContent=(+v[s[0]]).toFixed(s[4]<.1?2:1);$('#s-'+s[0]).value=v[s[0]];}
 $('#out').innerHTML=tile('phase margin, °',a.pm,a0.pm,1)+tile('crossover, kHz',a.fc/1e3,a0.fc/1e3,0)+tile('damping ζ',a.zeta,a0.zeta,2)+tile('settle 4/ζωn, µs',a.settle*1e6,a0.settle*1e6,2);
 const w=[],r=a.fc/(v.fref*1e6);if(a.pm<30)w.push(`Phase margin under the 30° floor at corners.`);if(r>.1)w.push(`Crossover is ${(r*100).toFixed(0)}% of f ref: over about 10% this continuous-time model gets optimistic.`);if(v.fref*v.pn>114)w.push(`VCO target ${(v.fref*v.pn).toFixed(0)} MHz is over the 114 MHz all-corner range.`);if(v.fref*v.pn<12)w.push(`VCO target is under the 12 MHz all-corner floor.`);
 const W=$('#warn');W.hidden=!w.length;W.innerHTML=w.map(esc).join('<br>');
 lineChart($('#ch-mag'),{series:[{name:'Open-loop gain',var:'--c1',pts:b.map(q=>[q.f,q.db])}],logx:true,xlabel:'frequency, Hz',ylabel:'dB',unit:'dB',refs:[{y:0,label:'0 dB'}],h:220});
 lineChart($('#ch-ph'),{series:[{name:'Open-loop phase',var:'--c2',pts:b.map(q=>[q.f,q.ph])}],logx:true,xlabel:'frequency, Hz',ylabel:'degrees',unit:'°',refs:[{y:-180,label:'−180°'}],h:220});
 $('#sweep').innerHTML='<div class="tw"><table><thead><tr><th class="n">P×N</th><th class="n">PM, °</th><th class="n">Crossover, kHz</th><th class="n">ζ</th><th class="n">Settle, µs</th></tr></thead><tbody>'+PN.map(n=>{const q=LoopCalc.analyse(P(n));return `<tr${n==v.pn?' style="font-weight:600"':''}><td class="n">${n}</td><td class="n">${q.pm.toFixed(1)}</td><td class="n">${(q.fc/1e3).toFixed(0)}</td><td class="n">${q.zeta.toFixed(2)}</td><td class="n">${(q.settle*1e6).toFixed(2)}</td></tr>`;}).join('')+'</tbody></table></div>';
 $('#area').textContent=`At about 4 fF/µm², C1 is ${(v.c1*1e3/4).toFixed(0)} µm² against the design's ${(BASE.c1*1e3/4).toFixed(0)}. The Kvco here is the local slope at the operating point (116 MHz/V), not the mean across the range (77 MHz/V post-layout) the corner table shows.`;}
$('#s-code').oninput=e=>{v.code=+e.target.value;up();};$('#s-pn').oninput=e=>{v.pn=PN[+e.target.value];up();};for(const s of S)$('#s-'+s[0]).oninput=e=>{v[s[0]]=+e.target.value;up();};
$('#reset').onclick=()=>{v={...BASE};up();};up();
});
