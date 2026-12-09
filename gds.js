// GDS viewer: WebGL, no libraries. Data comes from tools/export_gds.py.
(function(){
const $=s=>document.querySelector(s);
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
async function bin(url){
  const r=await fetch(url); if(!r.ok) throw new Error(url+' '+r.status);
  let b=await r.arrayBuffer(); const u=new Uint8Array(b,0,2);
  if(u[0]===0x1f&&u[1]===0x8b){
    b=await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  }
  return new Int32Array(b);
}
const hex=c=>[1,3,5].map(i=>parseInt(c.substr(i,2),16)/255);
const VS=`attribute vec2 p;uniform vec4 t;void main(){gl_Position=vec4(p.x*t.x+t.z,p.y*t.y+t.w,0.,1.);}`;
const FS=`precision mediump float;uniform vec4 c;void main(){gl_FragColor=c;}`;
const LAYER_NOTE={Metal1:'bottom metal',Metal2:'second metal, the pins are here',Metal3:'third metal',Metal4:'top metal available to the macro, power straps',
  Poly2:'gates and resistor bodies',COMP:'active area',Nwell:'n-well, under PMOS',Nplus:'n implant',Pplus:'p implant',Contact:'contact to active or poly',
  Via1:'M1 to M2',Via2:'M2 to M3',Via3:'M3 to M4',SAB:'silicide block, marks resistor bodies',RES_MK:'resistor marker',MOS_CAP_MK:'MOS capacitor marker',Dualgate:'3.3 V gate oxide marker',PR_bndry:'cell boundary'};
class View{
  constructor(root,cfg){this.root=root;this.cfg=cfg;this.cv=root.querySelector('canvas.gl');this.ov=root.querySelector('canvas.ov');
    this.gl=this.cv.getContext('webgl',{antialias:false,alpha:false,preserveDrawingBuffer:true});
    this.h=null;this.hiDev=[];this.hiNet=null;this.pt=null;this.showLabels=true;this.showRows=false;this.showParts=true;this.showCells=false;this.cellType=null;
    if(!this.gl){root.querySelector('.msg').textContent='This browser has WebGL off, so the layout cannot draw here. The GDS download on this page opens in KLayout.';root.querySelector('.msg').hidden=false;return;}
    const g=this.gl,sh=(k,s)=>{const o=g.createShader(k);g.shaderSource(o,s);g.compileShader(o);return o;};
    const pr=g.createProgram();g.attachShader(pr,sh(g.VERTEX_SHADER,VS));g.attachShader(pr,sh(g.FRAGMENT_SHADER,FS));g.linkProgram(pr);g.useProgram(pr);this.prog2=pr;
    this.ap=g.getAttribLocation(pr,'p');this.ut=g.getUniformLocation(pr,'t');this.uc=g.getUniformLocation(pr,'c');g.enableVertexAttribArray(this.ap);g.enable(g.BLEND);g.blendFunc(g.SRC_ALPHA,g.ONE_MINUS_SRC_ALPHA);
    this.bind();
  }
  buffer(arr){const g=this.gl,b=g.createBuffer();g.bindBuffer(g.ARRAY_BUFFER,b);g.bufferData(g.ARRAY_BUFFER,arr,g.STATIC_DRAW);return b;}
  // quads in dbu to triangle positions in um
  tris(a,off,nq){const o=new Float32Array(nq*12);for(let i=0,k=off,j=0;i<nq;i++,k+=8){
      const x0=a[k]/1e3,y0=a[k+1]/1e3,x1=a[k+2]/1e3,y1=a[k+3]/1e3,x2=a[k+4]/1e3,y2=a[k+5]/1e3,x3=a[k+6]/1e3,y3=a[k+7]/1e3;
      o[j++]=x0;o[j++]=y0;o[j++]=x1;o[j++]=y1;o[j++]=x2;o[j++]=y2;o[j++]=x0;o[j++]=y0;o[j++]=x2;o[j++]=y2;o[j++]=x3;o[j++]=y3;}
    return o;}
  async load(){
    const c=this.cfg,msg=this.root.querySelector('.msg');msg.textContent='Loading layout…';msg.hidden=false;
    this.j=await (await fetch(c.json)).json();this.a=await bin(c.bin);
    if(c.nets)this.na=await bin(c.nets);
    const j=this.j;this.layers=j.layers.map(l=>{const off=l.off/4;
      const out={...l,on:!(l.nq===0),rgb:hex(l.color),qo:off};out.on=out.nq>0&&l.dt===0;
      if(l.nq){out.fb=this.buffer(this.tris(this.a,off,l.nq));}
      if(l.ne){const e=new Float32Array(l.ne*4),eo=off+l.nq*8;for(let i=0;i<l.ne*4;i++)e[i]=this.a[eo+i]/1e3;out.eb=this.buffer(e);}
      return out;});
    this.rows={};(j.devices||[]).forEach(d=>{const r=this.rows[d.row]=this.rows[d.row]||[1e9,1e9,-1e9,-1e9];r[0]=Math.min(r[0],d.box[0]);r[1]=Math.min(r[1],d.box[1]);r[2]=Math.max(r[2],d.box[2]);r[3]=Math.max(r[3],d.box[3]);});
    msg.hidden=true;this.buildLayerPanel();this.resize();this.fit();
    if(c.onload)c.onload(this);
    this.fromHash();
    new ResizeObserver(()=>{this.resize();this.draw();}).observe(this.cv.parentElement);
    window.__gdsReady=true;
  }
  resize(){const r=this.cv.parentElement.getBoundingClientRect(),d=window.devicePixelRatio||1;this.w=r.width;this.hh=r.height;this.d=d;
    for(const c of[this.cv,this.ov]){c.width=r.width*d;c.height=r.height*d;c.style.width=r.width+'px';c.style.height=r.height+'px';}
    this.gl.viewport(0,0,this.cv.width,this.cv.height);}
  box(){const b=this.j.bbox;return b.map(v=>v/1e3);}
  fit(b){b=b||this.box();const m=1.06,bw=(b[2]-b[0])||1,bh=(b[3]-b[1])||1;this.s=Math.min(this.w/(bw*m),this.hh/(bh*m));this.cx=(b[0]+b[2])/2;this.cy=(b[1]+b[3])/2;this.draw();}
  toScr(x,y){return[(x-this.cx)*this.s+this.w/2,this.hh/2-(y-this.cy)*this.s];}
  toWorld(px,py){return[(px-this.w/2)/this.s+this.cx,(this.hh/2-py)/this.s+this.cy];}
  draw(){if(!this.j)return;if(this.m3){this.draw3();return;}const g=this.gl;g.clearColor(.075,.075,.08,1);g.clear(g.COLOR_BUFFER_BIT);
    const sx=2*this.s/this.w,sy=2*this.s/this.hh;g.uniform4f(this.ut,sx,sy,-this.cx*sx,-this.cy*sy);
    const dim=(this.hiNet||this.hiDev.length)?.35:1;
    for(const l of this.layers){if(!l.on)continue;
      if(l.fb){g.bindBuffer(g.ARRAY_BUFFER,l.fb);g.vertexAttribPointer(this.ap,2,g.FLOAT,false,0,0);g.uniform4f(this.uc,l.rgb[0],l.rgb[1],l.rgb[2],.38*dim);g.drawArrays(g.TRIANGLES,0,l.nq*6);}
      if(l.eb&&this.s*0.3>0.15){g.bindBuffer(g.ARRAY_BUFFER,l.eb);g.vertexAttribPointer(this.ap,2,g.FLOAT,false,0,0);g.uniform4f(this.uc,l.rgb[0],l.rgb[1],l.rgb[2],.9*dim);g.drawArrays(g.LINES,0,l.ne*2);}}
    if(this.hiNet){for(const b of this.hiNet.bufs){g.bindBuffer(g.ARRAY_BUFFER,b.b);g.vertexAttribPointer(this.ap,2,g.FLOAT,false,0,0);g.uniform4f(this.uc,1,1,1,.72);g.drawArrays(g.TRIANGLES,0,b.n*6);}}
    this.drawOverlay();
  }
  drawOverlay(){const c=this.ov.getContext('2d');c.setTransform(this.d,0,0,this.d,0,0);c.clearRect(0,0,this.w,this.hh);c.font='12px system-ui,sans-serif';c.textBaseline='middle';const j=this.j;
    const tag=(s,x,y,col)=>{const w=c.measureText(s).width+8;c.fillStyle='rgba(10,10,10,.8)';c.fillRect(x,y-8,w,16);c.fillStyle=col||'#f0efec';c.fillText(s,x+4,y);};
    if(this.showRows&&j.devices){c.strokeStyle='rgba(255,255,255,.28)';c.lineWidth=1;for(const k in this.rows){const r=this.rows[k],[x0,y0]=this.toScr(r[0],r[3]),[x1,y1]=this.toScr(r[2],r[1]);c.strokeRect(x0,y0,x1-x0,y1-y0);tag((this.cfg.rowNames||{})[k]||k,x0+2,y0+10,'#d9d8d2');}}
    if(j.devices&&this.s>14){c.fillStyle='#f0efec';c.font='11px system-ui,sans-serif';const seen={};for(const d of j.devices){const[x0,y0]=this.toScr(d.box[0],d.box[3]),[x1,y1]=this.toScr(d.box[2],d.box[1]);if(x1<0||y1<0||x0>this.w||y0>this.hh)continue;if(x1-x0>c.measureText(d.name).width+4&&y1-y0>12){c.fillStyle='rgba(10,10,10,.7)';c.fillRect(x0+1,y0+1,c.measureText(d.name).width+6,14);c.fillStyle='#f0efec';c.fillText(d.name,x0+4,y0+8);}}c.font='12px system-ui,sans-serif';}
    if(this.showCells&&j.instances){for(const i of j.instances){const n=i[0].replace(/^.*__/,'');const isFill=/^(fill|filltie|endcap|fillcap)/.test(n)||n==='fillcap';if(this.cellType?i[0]!==this.cellType:isFill||i[0]==='pll_analog')continue;const[x0,y0]=this.toScr(i[1]/1e3,i[4]/1e3),[x1,y1]=this.toScr(i[3]/1e3,i[2]/1e3);c.strokeStyle='#39d0ff';c.lineWidth=1.2;c.strokeRect(x0,y0,x1-x0,y1-y0);}}
    c.lineWidth=2;c.strokeStyle='#ffffff';for(const d of this.hiDev){const[x0,y0]=this.toScr(d.box[0],d.box[3]),[x1,y1]=this.toScr(d.box[2],d.box[1]);c.strokeRect(x0-1,y0-1,x1-x0+2,y1-y0+2);}
    if(this.hiDev.length&&this.hiLabel){const d=this.hiDev[0],[x0,y0]=this.toScr(d.box[0],d.box[3]);tag(this.hiLabel,x0,Math.max(10,y0-12),'#fff');}
    if(this.showLabels){const placed=[];const put=(k,x,y)=>{const w=c.measureText(k).width+8;let yy=y;while(placed.some(b=>x<b[0]+b[2]&&x+w>b[0]&&Math.abs(yy-b[1])<16))yy+=16;placed.push([x,yy,w]);tag(k,x,yy);};if(j.pins){for(const p of j.pins){const[x,y]=this.toScr(p.x,p.y);c.fillStyle='#fff';c.beginPath();c.arc(x,y,3,0,7);c.fill();put(p.name,x+5,y);}}
      else if(j.labels){const done={};for(const l of j.labels){const k=l.s;if(/^V(GND|PWR)$/.test(k)&&done[k])continue;done[k]=1;const[x,y]=this.toScr(l.x/1e3,l.y/1e3);if(x<-50||y<-10||x>this.w||y>this.hh+10)continue;c.fillStyle='#fff';c.beginPath();c.arc(x,y,2,0,7);c.fill();if(this.s>1.5||/^(VGND|VPWR|ua|clk)/.test(k))put(k,x+4,y);}}}
    this.drawParts(c);
    if(this.pt){const[x,y]=this.toScr(this.pt[0],this.pt[1]);c.strokeStyle='#fff';c.lineWidth=1;c.beginPath();c.moveTo(x-7,y);c.lineTo(x+7,y);c.moveTo(x,y-7);c.lineTo(x,y+7);c.stroke();}
    // scale bar
    const nice=[.1,.2,.5,1,2,5,10,20,50,100,200];let um=nice[0];for(const n of nice){if(n*this.s<140)um=n;}c.fillStyle='#f0efec';c.fillRect(14,this.hh-16,um*this.s,2);c.fillText(um+' µm',14,this.hh-26);
  }
  bind(){const v=this.ov;let drag=null,moved=0;const wrap=this.ov;
    wrap.addEventListener('pointerdown',e=>{drag=[e.clientX,e.clientY];moved=0;wrap.setPointerCapture(e.pointerId);});
    wrap.addEventListener('pointermove',e=>{const r=wrap.getBoundingClientRect();const[wx,wy]=this.toWorld(e.clientX-r.left,e.clientY-r.top);const co=this.root.querySelector('.coords');if(co)co.textContent=wx.toFixed(2)+', '+wy.toFixed(2)+' µm';
      if(!drag)return;const dx=e.clientX-drag[0],dy=e.clientY-drag[1];moved+=Math.abs(dx)+Math.abs(dy);
      if(this.m3){this.yaw-=dx*.006;this.pitch=this.fly?Math.max(-1.55,Math.min(1.55,this.pitch+dy*.006)):Math.max(.05,Math.min(1.55,this.pitch+dy*.008));drag=[e.clientX,e.clientY];this.draw3();return;}this.cx-=dx/this.s;this.cy+=dy/this.s;drag=[e.clientX,e.clientY];this.draw();});
    wrap.addEventListener('pointerup',e=>{if(drag&&moved<5&&!this.m3){const r=wrap.getBoundingClientRect();this.click(...this.toWorld(e.clientX-r.left,e.clientY-r.top));}drag=null;});
    wrap.addEventListener('wheel',e=>{e.preventDefault();if(this.m3){if(this.fly){const[fx,fy,fz]=this.fwd(),k=-e.deltaY*.0006*this.size3;this.eye=[this.eye[0]+fx*k,this.eye[1]+fy*k,this.eye[2]+fz*k];}else this.dist*=Math.exp(e.deltaY*.0016);this.draw3();return;}const r=wrap.getBoundingClientRect(),px=e.clientX-r.left,py=e.clientY-r.top,[wx,wy]=this.toWorld(px,py);this.s*=Math.exp(-e.deltaY*.0016);const[nx,ny]=this.toWorld(px,py);this.cx+=wx-nx;this.cy+=wy-ny;this.draw();},{passive:false});
    this.keys=new Set();this.ov.tabIndex=0;this.ov.style.outline='none';
    const typing=t=>t&&(t.tagName==='TEXTAREA'||t.tagName==='SELECT'||(t.tagName==='INPUT'&&!/checkbox|radio|range|button/.test(t.type)));
    const MOVE=new Set(['KeyW','KeyA','KeyS','KeyD','KeyQ','KeyE']),TURN=new Set(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown']);
    window.addEventListener('keydown',e=>{if(!this.m3||typing(e.target)||e.ctrlKey||e.metaKey||e.altKey)return;const k=e.code;
      if(k==='KeyF'){e.preventDefault();this.setFly(!this.fly);return;}
      if(k==='KeyR'){e.preventDefault();this.reset3();return;}
      if(MOVE.has(k)||TURN.has(k)||k==='ShiftLeft'||k==='ShiftRight'){if(k.startsWith('Shift')){this.keys.add('Shift');return;}e.preventDefault();if(MOVE.has(k)&&!this.fly)this.setFly(true);this.keys.add(k);if(e.shiftKey)this.keys.add('Shift');this.loop3();}});
    window.addEventListener('keyup',e=>{const k=e.code.startsWith('Shift')?'Shift':e.code;this.keys.delete(k);if(!e.shiftKey)this.keys.delete('Shift');});
    window.addEventListener('blur',()=>this.keys.clear());
    this.ov.addEventListener('pointerdown',()=>{if(this.m3)this.ov.focus({preventScroll:true});});
  }
  // ---- 3D camera: orbit (eye on a sphere round a target on the floor) or fly (free eye, WASD) ----
  fwd(){const cy=Math.cos(this.yaw),sy=Math.sin(this.yaw),cp=Math.cos(this.pitch),sp=Math.sin(this.pitch);return[-sy*cp,cy*cp,-sp];}
  eyeOrbit(){const[fx,fy,fz]=this.fwd(),d=this.dist;return[this.cx3-fx*d,this.cy3-fy*d,-fz*d];}
  setFly(on){if(on===!!this.fly)return;if(on){this.eye=this.eyeOrbit();}
    else{const[fx,fy,fz]=this.fwd(),e=this.eye;let t=fz<-.05?-e[2]/fz:this.size3*.8;t=Math.max(this.size3*.05,Math.min(this.size3*3,t));this.cx3=e[0]+fx*t;this.cy3=e[1]+fy*t;
      this.pitch=Math.max(.05,Math.min(1.55,this.pitch));this.dist=t;}
    this.fly=on;this.keys.clear();this.draw3();if(this.onMode)this.onMode(on);}
  reset3(){const b=this.box();this.fly=false;this.keys.clear();this.yaw=-.6;this.pitch=.8;this.cx3=(b[0]+b[2])/2;this.cy3=(b[1]+b[3])/2;this.dist=this.size3*1.1;this.draw3();if(this.onMode)this.onMode(false);}
  loop3(){if(this.raf)return;let last=performance.now();
    const step=now=>{const dt=Math.min(.1,(now-last)/1e3);last=now;const K=this.keys;
      if(!this.m3||![...K].some(k=>k!=='Shift')){this.raf=0;return;}
      const v=this.size3*.25*(K.has('Shift')?4:1)*dt,turn=1.4*dt;
      if(K.has('ArrowLeft'))this.yaw+=turn;if(K.has('ArrowRight'))this.yaw-=turn;
      const lo=this.fly?-1.55:.05;if(K.has('ArrowUp'))this.pitch=Math.max(lo,this.pitch-turn);if(K.has('ArrowDown'))this.pitch=Math.min(1.55,this.pitch+turn);
      if(this.fly){const[fx,fy,fz]=this.fwd(),cy=Math.cos(this.yaw),sy=Math.sin(this.yaw);let[x,y,z]=this.eye;
        const a=(K.has('KeyW')?1:0)-(K.has('KeyS')?1:0),r=(K.has('KeyD')?1:0)-(K.has('KeyA')?1:0),u=(K.has('KeyE')?1:0)-(K.has('KeyQ')?1:0);
        x+=v*(a*fx+r*cy);y+=v*(a*fy+r*sy);z+=v*(a*fz+u);this.eye=[x,y,z];}
      this.draw3();this.raf=requestAnimationFrame(step);};
    this.raf=requestAnimationFrame(step);}

  // ---- part labels: outline each part (cfg.parts: [{t,s,b:[x0,y0,x1,y1]}]) and stack its label in a side column, leader line to it ----
  proj(x,y,z){if(!this.m3)return this.toScr(x,y);const M=this.M3,zz=z*this.zscale,X=M[0]*x+M[4]*y+M[8]*zz+M[12],Y=M[1]*x+M[5]*y+M[9]*zz+M[13],W=M[3]*x+M[7]*y+M[11]*zz+M[15];
    return W<=0?null:[(X/W+1)/2*this.w,(1-Y/W)/2*this.hh];}
  drawParts(c){const P=this.cfg.parts;if(!this.showParts||!P||!P.length)return;const zt=this.m3?1.0:0,col='#ffd166';
    c.save();c.setTransform(this.d,0,0,this.d,0,0);c.textBaseline='alphabetic';
    const items=[];
    for(const p of P){const[x0,y0,x1,y1]=p.b,q=[[x0,y0],[x1,y0],[x1,y1],[x0,y1]].map(([x,y])=>this.proj(x,y,zt));if(q.some(v=>!v))continue;
      const ax=q.reduce((a,v)=>a+v[0],0)/4,ay=q.reduce((a,v)=>a+v[1],0)/4;if(ax<0||ay<0||ax>this.w||ay>this.hh)continue;
      c.strokeStyle=col;c.lineWidth=1.5;c.setLineDash([5,3]);c.beginPath();q.forEach((v,i)=>i?c.lineTo(v[0],v[1]):c.moveTo(v[0],v[1]));c.closePath();c.stroke();c.setLineDash([]);
      items.push({p,ax,ay});}
    const lh=34,pad=6;
    const mid=items.length?(Math.min(...items.map(i=>i.ax))+Math.max(...items.map(i=>i.ax)))/2:0;
    for(const side of[0,1]){const L=items.filter(i=>(i.ax<mid)===!side).sort((a,b)=>a.ay-b.ay);
      // place at anchor height, push down to avoid overlap, then pull up if the column runs off the bottom
      let y=8;for(const i of L){i.y=Math.max(y,i.ay-lh/2);y=i.y+lh+4;}
      let my=this.hh-30-lh;for(let k=L.length-1;k>=0;k--){L[k].y=Math.min(L[k].y,my);my=L[k].y-lh-4;}
      for(const i of L){c.font='bold 13px system-ui,sans-serif';const w1=c.measureText(i.p.t).width;c.font='11px system-ui,sans-serif';const w=Math.max(w1,c.measureText(i.p.s).width)+2*pad;
        const x=side?this.w-w-10:10,ex=side?x:x+w,ey=i.y+lh/2;
        c.strokeStyle='rgba(255,209,102,.85)';c.lineWidth=1;c.beginPath();c.moveTo(ex,ey);c.lineTo(i.ax,i.ay);c.stroke();
        c.fillStyle=col;c.beginPath();c.arc(i.ax,i.ay,3,0,7);c.fill();
        c.fillStyle='rgba(12,12,14,.88)';c.fillRect(x,i.y,w,lh);c.fillStyle=col;c.fillRect(side?x+w-3:x,i.y,3,lh);
        c.fillStyle='#fff';c.font='bold 13px system-ui,sans-serif';c.fillText(i.p.t,x+pad,i.y+15);c.fillStyle='#c9c7c0';c.font='11px system-ui,sans-serif';c.fillText(i.p.s,x+pad,i.y+28);}}
    c.restore();}

  // ---- 3D: each layer quad extruded to a slab, orbit camera ----
  zstack(){const Z={Nwell:[-.4,0],LVPWELL:[-.4,0],COMP:[0,.2],COMP_Dummy:[0,.2],Nplus:[0,.25],Pplus:[0,.25],Poly2:[.2,.55],Contact:[.2,1.0],Metal1:[1.0,1.5],Via1:[1.5,2.1],Metal2:[2.1,2.7],Via2:[2.7,3.3],Metal3:[3.3,3.9],Via3:[3.9,4.5],Metal4:[4.5,5.3],Via4:[5.3,5.9],Metal5:[5.9,6.7],RES_MK:[.55,.65],MOS_CAP_MK:[.55,.65],SAB:[.55,.65]};return Z;}
  build3(){const g=this.gl,Z=this.zstack();let k=0;
    for(const l of this.layers){if(!l.nq||l.dt>1&&!Z[l.name]){l.b3=null;continue;}
      const z=Z[l.name];if(!z){l.b3=null;continue;}
      const [z0,z1]=z,n=l.nq,o=new Float32Array(n*10*3*4);let j=0;const a=this.a;
      const put=(x,y,zz,sh)=>{o[j++]=x;o[j++]=y;o[j++]=zz;o[j++]=sh;};
      for(let i=0,q=l.qo;i<n;i++,q+=8){const X=[],Y=[];for(let t=0;t<4;t++){X.push(a[q+2*t]/1e3);Y.push(a[q+2*t+1]/1e3);}
        // top
        put(X[0],Y[0],z1,1);put(X[1],Y[1],z1,1);put(X[2],Y[2],z1,1);put(X[0],Y[0],z1,1);put(X[2],Y[2],z1,1);put(X[3],Y[3],z1,1);
        // sides
        for(let t=0;t<4;t++){const u=(t+1)%4,dx=X[u]-X[t],dy=Y[u]-Y[t],len=Math.hypot(dx,dy)||1,sh=.55+.25*(dy/len)-.2*(dx/len);
          put(X[t],Y[t],z0,sh);put(X[u],Y[u],z0,sh);put(X[u],Y[u],z1,sh);put(X[t],Y[t],z0,sh);put(X[u],Y[u],z1,sh);put(X[t],Y[t],z1,sh);}}
      l.b3=this.buffer(o);l.n3=n*30;}
    this.built3=true;}
  init3(){if(this.p3)return;const g=this.gl,sh=(k,s)=>{const o=g.createShader(k);g.shaderSource(o,s);g.compileShader(o);return o;};
    const pr=g.createProgram();
    g.attachShader(pr,sh(g.VERTEX_SHADER,`attribute vec4 p;uniform mat4 m;uniform float zs;varying float s;void main(){gl_Position=m*vec4(p.xy,p.z*zs,1.);s=p.w;}`));
    g.attachShader(pr,sh(g.FRAGMENT_SHADER,`precision mediump float;uniform vec4 c;varying float s;void main(){gl_FragColor=vec4(c.rgb*s,c.a);}`));
    g.linkProgram(pr);this.p3=pr;this.a3=g.getAttribLocation(pr,'p');this.um3=g.getUniformLocation(pr,'m');this.uz3=g.getUniformLocation(pr,'zs');this.uc3=g.getUniformLocation(pr,'c');
    this.yaw=-.6;this.pitch=.8;this.zscale=6;}
  set3(on){this.m3=on;const g=this.gl;this.ov.style.pointerEvents='auto';
    if(on){this.init3();if(!this.built3)this.build3();const b=this.box();this.size3=Math.max(b[2]-b[0],b[3]-b[1]);this.cx3=(b[0]+b[2])/2;this.cy3=(b[1]+b[3])/2;this.dist=this.size3*1.1;this.fly=false;if(this.onMode)this.onMode(false);
      this.ov.getContext('2d').clearRect(0,0,this.ov.width,this.ov.height);this.draw3();}
    else{this.keys.clear();this.fly=false;this.restore2();this.draw();}}
  restore2(){const g=this.gl;g.disable(g.DEPTH_TEST);g.enable(g.BLEND);g.useProgram(this.prog2);g.enableVertexAttribArray(this.ap);}
  draw3(){const g=this.gl;    g.useProgram(this.p3);g.enable(g.DEPTH_TEST);g.depthFunc(g.LEQUAL);g.disable(g.BLEND);
    g.clearColor(.075,.075,.08,1);g.clear(g.COLOR_BUFFER_BIT|g.DEPTH_BUFFER_BIT);
    const w=this.cv.width,h=this.cv.height,asp=w/h,d=this.fly?this.size3:this.dist;
    // orbit: eye at target - d*forward; fly: eye is free. forward comes from yaw and pitch (pitch > 0 looks down)
    const[ex,ey,ez]=this.fly?this.eye:this.eyeOrbit();let[fx,fy,fz]=this.fwd();
    let rx=Math.cos(this.yaw),ry=Math.sin(this.yaw),rz=0;
    const ux=ry*fz-rz*fy,uy=rz*fx-rx*fz,uz=rx*fy-ry*fx;
    const f=1/Math.tan(.4),n=this.fly?d*.001:d*.02,fa=d*20,A=(fa+n)/(n-fa),B=2*fa*n/(n-fa);
    const V=[rx,ux,-fx,0, ry,uy,-fy,0, rz,uz,-fz,0, -(rx*ex+ry*ey+rz*ez),-(ux*ex+uy*ey+uz*ez),(fx*ex+fy*ey+fz*ez),1];
    const P=[f/asp,0,0,0, 0,f,0,0, 0,0,A,-1, 0,0,B,0];
    const M=new Float32Array(16);for(let c=0;c<4;c++)for(let r=0;r<4;r++){let s=0;for(let k=0;k<4;k++)s+=P[k*4+r]*V[c*4+k];M[c*4+r]=s;}
    this.M3=M;g.uniformMatrix4fv(this.um3,false,M);g.uniform1f(this.uz3,this.zscale);g.enableVertexAttribArray(this.a3);
    for(const l of this.layers){if(!l.on||!l.b3)continue;g.bindBuffer(g.ARRAY_BUFFER,l.b3);g.vertexAttribPointer(this.a3,4,g.FLOAT,false,0,0);g.uniform4f(this.uc3,l.rgb[0],l.rgb[1],l.rgb[2],1);g.drawArrays(g.TRIANGLES,0,l.n3);}
    g.disableVertexAttribArray(this.a3);
    const c=this.ov.getContext('2d');c.setTransform(this.d,0,0,this.d,0,0);c.clearRect(0,0,this.w,this.hh);c.fillStyle='#f0efec';c.font='12px system-ui,sans-serif';this.drawParts(c);{const t1=this.fly?'Fly: W/S forward and back, A/D sideways, Q/E down and up, Shift faster. Drag or arrow keys to look. F orbit, R reset.':'Orbit: drag or arrow keys to turn, scroll to zoom. WASD flies in, F fly, R reset.';c.fillStyle='rgba(19,19,20,.85)';c.fillRect(8,this.hh-46,c.measureText(t1).width+12,40);c.fillStyle='#f0efec';}c.fillText(this.fly?'Fly: W/S forward and back, A/D sideways, Q/E down and up, Shift faster. Drag or arrow keys to look. F orbit, R reset.':'Orbit: drag or arrow keys to turn, scroll to zoom. WASD flies in, F fly, R reset.',14,this.hh-30);c.fillText('Heights are stretched '+this.zscale+'×.',14,this.hh-14);}
  pointInQuad(a,k,x,y){let sign=0;for(let i=0;i<4;i++){const ax=a[k+2*i]/1e3,ay=a[k+2*i+1]/1e3,j=(i+1)%4,bx=a[k+2*j]/1e3,by=a[k+2*j+1]/1e3,cr=(bx-ax)*(y-ay)-(by-ay)*(x-ax);if(cr===0&&ax===bx&&ay===by)continue;if(cr!==0){if(sign===0)sign=Math.sign(cr);else if(sign!==Math.sign(cr))return false;}}return true;}
  layersAt(x,y){const out=[];for(const l of this.layers){let hit=false;for(let i=0,k=l.qo;i<l.nq;i++,k+=8){if(this.pointInQuad(this.a,k,x,y)){hit=true;break;}}if(hit)out.push(l);}return out;}
  netAt(x,y){if(!this.na)return null;const pri=[46,42,36,34,30];for(const ln of pri){const lay=this.layers.find(l=>l.ln===ln&&l.dt===0);if(lay&&!lay.on)continue;for(const n of this.j.nets){for(const r of n.r){if(r[0]!==ln)continue;for(let i=0,k=r[1]/4;i<r[2];i++,k+=8){if(this.pointInQuad(this.na,k,x,y))return{name:n.name,layer:ln};}}}}return null;}
  click(x,y){this.pt=[x,y];const j=this.j,ats=this.layersAt(x,y);let h='';
    if(j.devices){let d=j.devices.filter(d=>x>=d.box[0]&&x<=d.box[2]&&y>=d.box[1]&&y<=d.box[3]);const n=this.netAt(x,y);
      if(d.length){d.sort((a,b)=>(a.box[2]-a.box[0])*(a.box[3]-a.box[1])-(b.box[2]-b.box[0])*(b.box[3]-b.box[1]));h+=this.cfg.deviceHtml(d[0]);this.selDevice(d[0].name,false);}
      if(n){this.selNet(n.name,false);h+=this.cfg.netHtml(n.name);}else if(!d.length){this.clearHi();}
      this.setHash();}
    else if(j.instances){const hit=j.instances.filter(i=>x*1e3>=i[1]&&x*1e3<=i[3]&&y*1e3>=i[2]&&y*1e3<=i[4]).sort((a,b)=>(a[3]-a[1])-(b[3]-b[1]))[0];if(hit)h+=this.cfg.cellHtml(hit);}
    h+=`<p class="dim">At ${x.toFixed(2)}, ${y.toFixed(2)} µm: ${ats.length?ats.map(l=>esc(l.name)).join(', '):'no layer'}.</p>`;
    this.root.querySelector('.info').innerHTML=h;this.draw();}
  clearHi(){this.hiDev=[];this.hiNet=null;this.hiLabel=null;}
  selDevice(name,fit=true){const ds=this.j.devices.filter(d=>d.name===name);if(!ds.length)return false;this.hiDev=ds;this.hiLabel=name;if(fit)this.fit(ds.length===1?this.pad(ds[0].box,4):this.union(ds));return true;}
  selDevices(names,label){const set=new Set(names);const ds=this.j.devices.filter(d=>set.has(d.name));this.hiDev=ds;this.hiNet=null;this.hiLabel=label;if(ds.length)this.fit(this.pad(this.union(ds),3));}
  union(ds){return ds.reduce((r,d)=>[Math.min(r[0],d.box[0]),Math.min(r[1],d.box[1]),Math.max(r[2],d.box[2]),Math.max(r[3],d.box[3])],[1e9,1e9,-1e9,-1e9]);}
  pad(b,m){return[b[0]-m,b[1]-m,b[2]+m,b[3]+m];}
  selNet(name,fit=true){const n=this.j.nets.find(n=>n.name===name);if(!n)return false;const bufs=n.r.map(r=>({b:this.buffer(this.tris(this.na,r[1]/4,r[2])),n:r[2]}));this.hiNet={name,bufs};if(fit){let b=[1e9,1e9,-1e9,-1e9];for(const r of n.r)for(let i=0,k=r[1]/4;i<r[2];i++,k+=8)for(let t=0;t<4;t++){const x=this.na[k+2*t]/1e3,y=this.na[k+2*t+1]/1e3;b=[Math.min(b[0],x),Math.min(b[1],y),Math.max(b[2],x),Math.max(b[3],y)];}this.fit(this.pad(b,3));}return true;}
  setHash(){const p=new URLSearchParams();if(this.hiLabel&&this.hiDev.length&&!this.hiLabel.includes(' '))p.set('dev',this.hiLabel);if(this.hiNet)p.set('net',this.hiNet.name);history.replaceState(null,'',p.toString()?'#'+p:location.pathname+location.search);}
  fromHash(){const p=new URLSearchParams(location.hash.slice(1));const info=this.root.querySelector('.info');let h='';
    if(p.get('block')&&this.cfg.blocks){const b=this.cfg.blocks[p.get('block')];if(b){this.selDevices(b.devices,b.title);h+=`<p><b>${esc(b.title)}</b>: ${b.devices.length} devices outlined. <a href="blocks.html#${esc(p.get('block'))}">Read about this block</a>.</p>`;}}
    if(p.get('dev')&&this.j.devices){const name=p.get('dev');if(this.selDevice(name)){const d=this.j.devices.find(d=>d.name===name);h+=this.cfg.deviceHtml(d);}else h+=`<p>No device called ${esc(name)} in the layout.</p>`;}
    if(p.get('net')&&this.j.nets){const name=p.get('net');if(this.selNet(name,!p.get('dev')))h+=this.cfg.netHtml(name);else h+=`<p>No net called ${esc(name)} in the trace.</p>`;}
    if(h&&info)info.innerHTML=h;this.draw();}
  buildLayerPanel(){const box=this.root.querySelector('.layers');if(!box)return;box.innerHTML='';
    const list=[...this.layers].filter(l=>l.nq>0).reverse();
    for(const l of list){const id='l'+l.ln+'_'+l.dt,lab=document.createElement('label');lab.title=(LAYER_NOTE[l.name]||'')+` (GDS ${l.ln}/${l.dt})`;
      lab.innerHTML=`<input type="checkbox" id="${id}" ${l.on?'checked':''}><span class="sw" style="background:${l.color}"></span>${esc(l.name)}<small>${l.nq.toLocaleString()}</small>`;
      lab.querySelector('input').onchange=e=>{l.on=e.target.checked;this.draw();};box.appendChild(lab);}
    this.syncLayers=()=>{for(const l of list){const i=box.querySelector('#l'+l.ln+'_'+l.dt);if(i)i.checked=l.on;}this.draw();};
  }
  preset(names){for(const l of this.layers){if(l.nq)l.on=names===null?true:(l.dt===0&&names.includes(l.name));}this.syncLayers();}
}
window.GdsView=View;
})();
