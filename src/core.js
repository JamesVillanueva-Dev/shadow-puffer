function norm(s){return String(s||'').toLowerCase().replace(/&/g,'and').replace(/[^a-z0-9]/g,'')}
function moveOf(s){const k=norm(s);if(!k)return null;for(const m of MOVES)if(m.k.includes(k))return m;return null}
function moveLoose(s){const k=norm(s);let best=null,bl=0;for(const m of MOVES)for(const a of m.k)if(a.length>1&&k.startsWith(a)&&a.length>bl){best=m;bl=a.length}return best}
function parseMoveName(t){const par=(t.match(/\(([^)]+)\)/)||[])[1],slot=t.replace(/\([^)]*\)/g,'').trim(),m=moveOf(slot)||moveLoose(slot);return{move:m?m.n:slot,alts:par?[par.trim()]:[]}}
function decodeGif(u){
  let p=0;const rd=()=>u[p++],rd16=()=>{const v=u[p]|(u[p+1]<<8);p+=2;return v};
  if(u.length<13||u[0]!==71||u[1]!==73||u[2]!==70)throw new Error('Not a GIF');
  p=6;const W=rd16(),H=rd16(),f=rd();p+=2;
  let gct=null;if(f&128){const n=3*(1<<((f&7)+1));gct=u.subarray(p,p+n);p+=n}
  const frames=[];let cv=new Uint8ClampedArray(W*H*4),g={disp:0,trans:-1};
  while(p<u.length){
    const b=rd();
    if(b===0x3B)break;
    if(b===0x21){const lab=rd();
      if(lab===0xF9){const sz=rd(),pf=rd();rd16();const ti=rd();p+=sz-4;rd();g={disp:(pf>>2)&7,trans:(pf&1)?ti:-1}}
      else{let s;while(p<u.length&&(s=rd()))p+=s}
      continue}
    if(b!==0x2C)break;
    const x=rd16(),y=rd16(),w=rd16(),h=rd16(),lf=rd();
    let ct=gct;if(lf&128){const n=3*(1<<((lf&7)+1));ct=u.subarray(p,p+n);p+=n}
    const mc=rd(),parts=[];let len=0,s;
    while(p<u.length&&(s=rd())){parts.push(u.subarray(p,p+s));p+=s;len+=s}
    const dat=new Uint8Array(len);let o=0;for(const c of parts){dat.set(c,o);o+=c.length}
    const idx=lzw(dat,mc,w*h);
    let rows=null;if(lf&64){rows=[];for(const[st,step]of[[0,8],[4,8],[2,4],[1,2]])for(let r=st;r<h;r+=step)rows.push(r)}
    const prev=g.disp===3?cv.slice():null;
    if(ct)for(let i=0;i<h;i++){const yy=y+(rows?rows[i]:i);if(yy>=H)continue;
      for(let j=0;j<w;j++){const xx=x+j;if(xx>=W)continue;const c=idx[i*w+j];if(c===g.trans||c*3>=ct.length)continue;
        const q=(yy*W+xx)*4;cv[q]=ct[c*3];cv[q+1]=ct[c*3+1];cv[q+2]=ct[c*3+2];cv[q+3]=255}}
    frames.push({data:cv.slice()});
    if(g.disp===2){for(let i=0;i<h;i++)for(let j=0;j<w;j++){const xx=x+j,yy=y+i;if(xx<W&&yy<H)cv.fill(0,(yy*W+xx)*4,(yy*W+xx)*4+4)}}
    else if(prev)cv=prev;
    g={disp:0,trans:-1};
  }
  if(!frames.length)throw new Error('No frames');
  return{W,H,frames};
}
function lzw(d,mc,n){
  const out=new Uint8Array(n),clr=1<<mc,eoi=clr+1,pre=new Int16Array(4096),suf=new Uint8Array(4096),fst=new Uint8Array(4096),ln=new Uint16Array(4096);
  for(let i=0;i<clr;i++){pre[i]=-1;suf[i]=i;fst[i]=i;ln[i]=1}
  let size=mc+1,mask=(1<<size)-1,next=eoi+1,old=-1,op=0,acc=0,bits=0,dp=0;
  const put=c=>{const l=ln[c];let q=op+l-1;while(c>=0){if(q<n)out[q]=suf[c];q--;c=pre[c]}op+=l};
  while(op<n){
    while(bits<size){if(dp>=d.length)return out;acc|=d[dp++]<<bits;bits+=8}
    const code=acc&mask;acc>>>=size;bits-=size;
    if(code===clr){size=mc+1;mask=(1<<size)-1;next=eoi+1;old=-1;continue}
    if(code===eoi)break;
    if(old<0){if(code>=next)break;put(code);old=code;continue}
    if(code<next){put(code);if(next<4096){pre[next]=old;suf[next]=fst[code];fst[next]=fst[old];ln[next]=ln[old]+1;next++}}
    else{if(next>=4096)break;pre[next]=old;suf[next]=fst[old];fst[next]=fst[old];ln[next]=ln[old]+1;next++;put(next-1)}
    old=code;
    if(next>mask&&size<12){size++;mask=(1<<size)-1}
  }
  return out;
}
async function toFrames(buf){
  if(buf[0]===71&&buf[1]===73&&buf[2]===70)return shrink(decodeGif(buf));
  const bm=await createImageBitmap(new Blob([buf])),c=document.createElement('canvas');c.width=bm.width;c.height=bm.height;
  const x=c.getContext('2d');x.drawImage(bm,0,0);return shrink({W:c.width,H:c.height,frames:[{data:x.getImageData(0,0,c.width,c.height).data}]});
}
function shrink(g){
  if(g.frames.length>120){const k=Math.ceil(g.frames.length/120);g.frames=g.frames.filter((_,i)=>i%k===0)}
  const s=560/Math.max(g.W,g.H);if(s>=1)return g;
  const W=Math.round(g.W*s),H=Math.round(g.H*s),a=document.createElement('canvas'),b=document.createElement('canvas');
  a.width=g.W;a.height=g.H;b.width=W;b.height=H;const x=a.getContext('2d'),y=b.getContext('2d',{willReadFrequently:true});
  return{W,H,frames:g.frames.map(f=>{x.putImageData(new ImageData(f.data,g.W,g.H),0,0);y.clearRect(0,0,W,H);y.drawImage(a,0,0,W,H);return{data:y.getImageData(0,0,W,H).data}})};
}
function bgColor(d,W,H){
  const cnt=new Map(),add=i=>{const q=i*4;if(d[q+3]<128)return;const k=(d[q]>>4)<<8|(d[q+1]>>4)<<4|(d[q+2]>>4),e=cnt.get(k)||[0,0,0,0];e[0]++;e[1]+=d[q];e[2]+=d[q+1];e[3]+=d[q+2];cnt.set(k,e)};
  for(let x=0;x<W;x++){add(x);add((H-1)*W+x)}for(let y=0;y<H;y++){add(y*W);add(y*W+W-1)}
  let b=null;for(const e of cnt.values())if(!b||e[0]>b[0])b=e;
  return b?[Math.round(b[1]/b[0]),Math.round(b[2]/b[0]),Math.round(b[3]/b[0])]:null;
}
function keyMask(d,W,H,keys,tol){
  const m=new Uint8Array(W*H),t=tol*tol;
  for(let i=0,q=0;i<W*H;i++,q+=4){if(d[q+3]<128)continue;let on=1;
    for(const k of keys){const a=d[q]-k[0],b=d[q+1]-k[1],c=d[q+2]-k[2];if(a*a+b*b+c*c<=t){on=0;break}}m[i]=on}
  return m;
}
function comps(m,W,H,v){
  const lab=new Int32Array(W*H),st=new Int32Array(W*H),sz=[0],edge=[0];let n=0;
  for(let s=0;s<W*H;s++){if(m[s]!==v||lab[s])continue;n++;let top=0,c=0,e=0;st[top++]=s;lab[s]=n;
    while(top){const i=st[--top];c++;const x=i%W,y=(i-x)/W;if(!x||!y||x===W-1||y===H-1)e=1;
      if(x>0&&m[i-1]===v&&!lab[i-1]){lab[i-1]=n;st[top++]=i-1}
      if(x<W-1&&m[i+1]===v&&!lab[i+1]){lab[i+1]=n;st[top++]=i+1}
      if(y>0&&m[i-W]===v&&!lab[i-W]){lab[i-W]=n;st[top++]=i-W}
      if(y<H-1&&m[i+W]===v&&!lab[i+W]){lab[i+W]=n;st[top++]=i+W}}
    sz.push(c);edge.push(e)}
  return{lab,sz,edge};
}
function clean(m,W,H){
  const a=comps(m,W,H,1);let big=0,area=0;for(const s of a.sz)if(s>big)big=s;const min=Math.max(10,big*.12);
  for(let i=0;i<W*H;i++)if(m[i]){if(a.sz[a.lab[i]]<min)m[i]=0;else area++}
  const h=comps(m,W,H,0);for(let i=0;i<W*H;i++)if(!m[i]&&!h.edge[h.lab[i]]&&h.sz[h.lab[i]]<area*.015)m[i]=1;
  return m;
}
function bbox(on,W,H){let x0=W,y0=H,x1=-1,y1=-1;for(let y=0;y<H;y++)for(let x=0;x<W;x++)if(on(y*W+x)){if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y}return x1<0?null:{x0,y0,x1,y1}}
function hitScore(d){let n=0;for(let q=0;q<d.length;q+=4){const r=d[q],g=d[q+1],b=d[q+2],mx=Math.max(r,g,b);if((mx>150&&mx-Math.min(r,g,b)>110)||(r>g+40&&b>g+40))n++}return n}
function pickFrame(g,keys,tol){
  const F=g.frames,n=F.length;if(n===1)return 0;
  const s=F.map(f=>hitScore(f.data)),srt=[...s].sort((a,b)=>a-b),lim=srt[Math.floor(n*.25)]*2.5+g.W*g.H*.01,hit=s.map(v=>v>lim),first=hit.indexOf(true);
  if(first>=0){let e=first;while(e<n&&hit[e])e++;if(first>0&&e-first>Math.max(8,n*.3))return first-1;if(e<n)return e;if(first>0)return first-1}
  let best=0,score=-1;const step=Math.max(1,Math.floor(n/40));
  for(let i=0;i<n;i+=step){if(hit[i])continue;const m=keyMask(F[i].data,g.W,g.H,keys,tol),b=bbox(j=>m[j],g.W,g.H);if(b){const a=(b.x1-b.x0+1)*(b.y1-b.y0+1);if(a>score){score=a;best=i}}}
  return best;
}
function silData(m){const d=new Uint8ClampedArray(m.length*4);for(let i=0;i<m.length;i++)if(m[i]){d[i*4]=11;d[i*4+1]=26;d[i*4+2]=29;d[i*4+3]=255}return d}
function cropTo(data,W,H,bb,type){
  const a=document.createElement('canvas');a.width=W;a.height=H;a.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(data),W,H),0,0);
  const pw=bb.x1-bb.x0+1,ph=bb.y1-bb.y0+1,pad=Math.round(Math.max(pw,ph)*.08),w=pw+pad*2,h=ph+pad*2,s=Math.min(1,300/Math.max(w,h)),c=document.createElement('canvas');
  c.width=Math.max(1,Math.round(w*s));c.height=Math.max(1,Math.round(h*s));const x=c.getContext('2d');x.imageSmoothingQuality='high';
  x.drawImage(a,bb.x0-pad,bb.y0-pad,w,h,0,0,c.width,c.height);return c.toDataURL(type,.86);
}
function makeShadow(g,fi,tol,keys){
  keys=keys||[bgColor(g.frames[0].data,g.W,g.H)].filter(Boolean);if(fi==null)fi=pickFrame(g,keys,tol);
  const fr=g.frames[fi].data,m=clean(keyMask(fr,g.W,g.H,keys,tol),g.W,g.H),bb=bbox(i=>m[i],g.W,g.H);if(!bb)return null;
  const cc=comps(m,g.W,g.H,1);let big=0,tot=0;for(const v of cc.sz){tot+=v;if(v>big)big=v}if(big<tot*.45)return null;
  return{fi,keys,mask:m,bb,sil:cropTo(silData(m),g.W,g.H,bb,'image/png'),rev:cropTo(fr,g.W,g.H,bb,'image/webp')};
}
async function ufdPack(dry){
  const cn=(document.title.split(' - ')[0]||document.querySelector('.charactername')?.textContent||'').trim(),list=[];let cat='';
  for(const el of document.querySelectorAll('.movecategory,.movecontainer')){
    if(el.classList.contains('movecategory')){cat=el.textContent;continue}
    if(/dodge|roll|misc/i.test(cat))continue;
    const n=el.querySelector('.movename'),im=el.querySelector('img[data-src]');
    if(n&&im&&/\.gif$/i.test(im.getAttribute('data-src')))list.push({t:n.textContent.trim().replace(/\s+/g,' '),u:new URL(im.getAttribute('data-src'),location.href).href})}
  if(!list.length){console.log('Shadow Puffer: no moves here. Open a character page on ultimateframedata.com and run this again.');return 0}
  const moves=[];
  for(const[i,it]of list.entries()){
    console.log(`Shadow Puffer: ${i+1}/${list.length} ${it.t}`);
    try{const g=await toFrames(new Uint8Array(await(await fetch(it.u)).arrayBuffer())),s=makeShadow(g,null,30);
      if(s)moves.push({id:'u-'+norm(cn)+'-'+norm(it.t),char:cn,...parseMoveName(it.t),sil:s.sil,rev:s.rev})}
    catch(e){console.warn('Shadow Puffer: skipped',it.t,e)}
    await new Promise(r=>setTimeout(r,250))}
  if(dry)return moves;
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify({app:'shadow-puffer',v:1,moves})],{type:'application/json'}));
  a.download=norm(cn)+'.shadowpack.json';document.body.append(a);a.click();a.remove();
  console.log(`Shadow Puffer: saved ${moves.length} moves for ${cn}. Drop the file into the game's Move pack tab.`);return moves.length;
}
