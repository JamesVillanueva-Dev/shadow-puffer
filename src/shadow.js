/* Pure RGBA image code shared by the game (inlined by build.py), the UFD console builder (stringified into SNIP)
   and scripts/build-pack.mjs (required from Node). No DOM, no canvas, no closures over outside state:
   plain function declarations only, so each one still works after String(fn). */

/* GIF decoding. With each(rgba,i,W,H), frames are streamed through one buffer instead of kept (each may return true to stop),
   so a 1300 px, 80-frame GIF never needs 300 MB of RGBA at once. */
function decodeGif(u,each){
  let p=0;const rd=()=>u[p++],rd16=()=>{const v=u[p]|(u[p+1]<<8);p+=2;return v};
  if(u.length<13||u[0]!==71||u[1]!==73||u[2]!==70)throw new Error('Not a GIF');
  p=6;const W=rd16(),H=rd16(),f=rd();p+=2;
  let gct=null;if(f&128){const n=3*(1<<((f&7)+1));gct=u.subarray(p,p+n);p+=n}
  const frames=[];let cv=new Uint8ClampedArray(W*H*4),g={disp:0,trans:-1},n=0;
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
    if(each){if(each(cv,n++,W,H))return{W,H,n}}else frames.push({data:cv.slice()});
    if(g.disp===2){for(let i=0;i<h;i++)for(let j=0;j<w;j++){const xx=x+j,yy=y+i;if(xx<W&&yy<H)cv.fill(0,(yy*W+xx)*4,(yy*W+xx)*4+4)}}
    else if(prev)cv=prev;
    g={disp:0,trans:-1};
  }
  if(each){if(!n)throw new Error('No frames');return{W,H,n}}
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
/* Nearest-neighbour downscale by an integer step: keeps exact palette colours, which the overlay tests rely on. */
function sampleRGBA(d,W,H,step){
  const w=Math.ceil(W/step),h=Math.ceil(H/step),o=new Uint8ClampedArray(w*h*4);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){const q=((y*step)*W+x*step)*4,p=(y*w+x)*4;o[p]=d[q];o[p+1]=d[q+1];o[p+2]=d[q+2];o[p+3]=d[q+3]}
  return{W:w,H:h,data:o};
}

/* Background and keys */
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

/* Overlays. UFD draws on flat gray: hurtboxes are white at about 30% (gray 64 -> 121 -> 161 -> 189 as capsules stack),
   and hitbox, grab, counter and reflect bubbles are a pure colour at 50% (red over gray is 159,32,32; red over a hurtbox
   is 188,61,61; two reds are 207,16,16). The fighter seen through a bubble is brighter and textured, so it fails these tests. */
function overlayLevels(bg){
  const b=bg?(bg[0]+bg[1]+bg[2])/3:64,L=[b];for(let k=0;k<3;k++)L.push(L[k]+(255-L[k])*.3);
  return L;
}
// A translucent coloured bubble over plain gray? UFD's bubble colours (red 254,0,0, magenta 254,0,254, purple 254,128,254,
// salmon 254,84,84, pink 254,170,170, teal 128,254,254...) use only the levels below, with one channel at full.
// One layer over the background or over one hurtbox, or two layers over the background. (Deeper stacks are skipped:
// flat-shaded fighters such as Steve would match them.)
// Returns 1 for a bubble over the background, 2 for a bubble over a hurtbox, 0 otherwise.
function bubbleColor(r,g,b,L){
  const mx=r>g?(r>b?r:b):(g>b?g:b),mn=r<g?(r<b?r:b):(g<b?g:b);
  if(mx-mn<26)return 0;
  for(const[u,t,z]of[[L[0],.5,1],[L[0],.25,1],[L[1],.5,2]]){const k=1-t;if(palColor((r-u*t)/k,(g-u*t)/k,(b-u*t)/k))return z}
  return 0;
}
// One of UFD's bubble colours: every channel at a palette level (0, 84, 128, 170, 254, give or take 7), one at full, not
// white; or the dark purple of grab boxes (128, 0, 128), which command grabs such as Falcon Dive show.
function palColor(r,g,b){
  const lv=v=>v>=-7&&(v<=7||Math.abs(v-84)<=7||Math.abs(v-128)<=7||Math.abs(v-170)<=7||(v>=246&&v<=262));
  if(Math.abs(r-128)<=7&&g>=-7&&g<=7&&Math.abs(b-128)<=7)return true;
  return Math.max(r,g,b)>=246&&Math.min(r,g,b)<200&&lv(r)&&lv(g)&&lv(b);
}
function hurtGray(r,g,b,L,e){
  const mx=r>g?(r>b?r:b):(g>b?g:b),mn=r<g?(r<b?r:b):(g<b?g:b);if(mx-mn>5)return false;
  const v=(r+g+b)/3;e=e||4.5;for(let i=1;i<L.length;i++)if(Math.abs(v-L[i])<=e)return true;return false;
}
// The hurtbox grays actually present: the single-capsule level is the sharpest peak of neutral pixels within 6 of the
// expected 121 (dithered GIFs sit a little off it); stacked capsules follow from it. A tight match around the real level
// keeps dark clothes out. Only the first level is learned: flat steel such as Cloud's sword would win a search near 161.
function hurtLevels(A,n,L){
  const h=new Float64Array(256);
  for(let i=0,q=0;i<n;i++,q+=4){const r=A[q],g=A[q+1],b=A[q+2],mx=Math.max(r,g,b),mn=Math.min(r,g,b);if(mx-mn<=4)h[Math.round((r+g+b)/3)]++}
  let best=-1,l1=L[1];
  for(let v=Math.round(L[1])-6;v<=Math.round(L[1])+6;v++){const s=h[v-1]*.5+h[v]+h[v+1]*.5;if(s>best){best=s;l1=v}}
  if(best<40)l1=L[1];
  const out=[L[0],l1];for(let k=2;k<L.length;k++)out.push(out[k-1]+(255-out[k-1])*.3);
  return out;
}
// 3x3 box average of an RGBA image (alpha copied)
function box3(d,W,H){
  const o=new Uint8ClampedArray(d.length);
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){let r=0,g=0,b=0,k=0;
    for(let yy=y>0?y-1:0;yy<=(y<H-1?y+1:y);yy++)for(let xx=x>0?x-1:0;xx<=(x<W-1?x+1:x);xx++){const q=(yy*W+xx)*4;r+=d[q];g+=d[q+1];b+=d[q+2];k++}
    const p=(y*W+x)*4;o[p]=Math.round(r/k);o[p+1]=Math.round(g/k);o[p+2]=Math.round(b/k);o[p+3]=d[p+3]}
  return o;
}
/* Per-pixel class: 0 background or keyed out, 1 fighter, 2 hurtbox, 3 bubble.
   Background (keys[0]) uses hysteresis: within 6 it is background; between 6 and tol it is kept only when it connects to
   fighter pixels, so dark clothes (Joker's coat, Cloud's trousers) survive while faint rings and the dithered haze that
   some GIFs leave around capsules don't. Extra keys picked by hand remove everything within tol.
   Overlay tests read a 3x3-averaged copy, which evens out the dithering some GIFs have without flattening real texture.
   Overlays over plain gray are flat, so a pixel only counts as overlay when all 8 pixels R away share its colour
   (a seed); seeds then flood into neighbours of the same kind and colour, which takes in bubble edges and the narrow
   strips of capsule beside a limb. Textured fighter pixels that happen to match a colour test stay fighter.
   Two checks then catch flat-shaded fighters (Steve's shirt matches teal over a hurtbox):
   - a bubble over a hurtbox only counts when it joins a bubble over the background, as real bubbles spill out;
   - an overlay only counts when it comes within 3 px of the background. One lying wholly on the fighter can't change
     the silhouette, so it is left as fighter rather than punching a hole. */
function classify(d,W,H,keys,tol,L,R){
  R=R||4;const n=W*H,c=new Uint8Array(n),ov=new Uint8Array(n),t=tol*tol,lo=Math.min(tol,6),t0=lo*lo,weak=new Uint8Array(n),k0=keys[0];
  const st=new Int32Array(n);let top=0;const A=box3(d,W,H),HL=hurtLevels(A,n,L);
  for(let i=0,q=0;i<n;i++,q+=4){
    if(d[q+3]<128)continue;let on=1;
    for(let j=1;j<keys.length;j++){const k=keys[j],a=d[q]-k[0],b=d[q+1]-k[1],e=d[q+2]-k[2];if(a*a+b*b+e*e<=t){on=0;break}}
    if(!on)continue;
    if(k0){const a=d[q]-k0[0],b=d[q+1]-k0[1],e=d[q+2]-k0[2],dd=a*a+b*b+e*e;if(dd<=t0)continue;if(dd<=t)weak[i]=1}
    c[i]=1;const r=A[q],g=A[q+1],b=A[q+2];
    if(!weak[i])ov[i]=hurtGray(r,g,b,HL,3)?2:[0,3,4][bubbleColor(r,g,b,L)]}  // 2 hurtbox, 3 bubble over gray, 4 bubble over hurtbox
  const near=(p,q,e)=>Math.abs(A[p]-A[q])<=e&&Math.abs(A[p+1]-A[q+1])<=e&&Math.abs(A[p+2]-A[q+2])<=e;
  const done=new Uint8Array(n);
  const flat=(x,y,r)=>{r=r||R;if(x<r||y<r||x>=W-r||y>=H-r)return false;const q=(y*W+x)*4;
    for(let dy=-r;dy<=r;dy+=r)for(let dx=-r;dx<=r;dx+=r)if((dx||dy)&&!near(((y+dy)*W+x+dx)*4,q,3))return false;return true};
  for(let y=R;y<H-R;y++)for(let x=R;x<W-R;x++){const i=y*W+x;if(ov[i]&&flat(x,y)){c[i]=ov[i];done[i]=1;st[top++]=i}}
  for(let h=0;h<top;h++){const i=st[h],x=i%W,y=(i-x)/W;
    for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const xx=x+dx,yy=y+dy;if(xx<0||yy<0||xx>=W||yy>=H)continue;const j=yy*W+xx;
      if(done[j]||ov[j]!==ov[i]||!near(j*4,i*4,4))continue;done[j]=1;c[j]=ov[j];st[top++]=j}}
  const lab=new Int32Array(n);let nl=0;const keep=[0],sub=[0];
  const grow=(s0,pass,mark)=>{let t=0;st[t++]=s0;lab[s0]=mark;let hit=0;
    for(let h=0;h<t;h++){const i=st[h],x=i%W,y=(i-x)/W;if(pass(i,true))hit=1;
      for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const xx=x+dx,yy=y+dy;if(xx<0||yy<0||xx>=W||yy>=H)continue;const j=yy*W+xx;
        if(lab[j]!==0||!pass(j,false))continue;lab[j]=mark;st[t++]=j}}
    return hit};
  // bubbles over hurtboxes must join bubbles over gray
  for(let i=0;i<n;i++)if(c[i]===4&&!lab[i]){nl++;sub.push(grow(i,(j,chk)=>chk?c[j]===3:c[j]===3||c[j]===4,nl))}
  for(let i=0;i<n;i++)if(c[i]===4)c[i]=sub[lab[i]]?3:1;
  // overlays must reach the background (faint pixels count as background here)
  lab.fill(0);nl=0;const bgm=new Uint8Array(n);for(let i=0;i<n;i++)bgm[i]=!c[i]||(weak[i]&&c[i]===1)?1:0;
  const D=distTo(bgm,W,H,1);
  for(let i=0;i<n;i++)if((c[i]===2||c[i]===3)&&!lab[i]){nl++;keep.push(grow(i,(j,chk)=>chk?D[j]<=3:c[j]===2||c[j]===3,nl))}
  for(let i=0;i<n;i++)if((c[i]===2||c[i]===3)&&!keep[lab[i]])c[i]=1;
  // Overlapping bubbles: each adds a 50% layer, so where they overlap the colour is one more palette colour over the
  // colour beside it (Link's spin attack stacks three). A flat patch near a kept bubble is bubble too when its colour is
  // a palette colour at 50% over a bubble colour within reach of it: a kept bubble, or a sliver of plain bubble too
  // narrow to have passed the flatness test. Rounds take in deeper stacks. The test is against colours actually beside
  // the patch, and a patch must be nearly one exact colour (its two commonest colours cover 60% of it), as overlays over
  // plain gray are; the fighter seen through a bubble shades smoothly over many colours and doesn't pass.
  // Slivers of plain bubble between a kept bubble and the background (too narrow for the flatness test, too wide for
  // the opening later) go too: flat at radius 1, a bubble colour, and touching the background.
  const reach=2*R+4,dist=new Uint8Array(n),mk=new Int32Array(n),q2=new Int32Array(n);let stamp=0;
  const nb=(i,f)=>{const x=i%W,y=(i-x)/W;for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const xx=x+dx,yy=y+dy;if((dx||dy)&&xx>=0&&yy>=0&&xx<W&&yy<H)f(yy*W+xx)}};
  const inner3=i=>{const x=i%W,y=(i-x)/W;if(x<1||y<1||x>=W-1||y>=H-1)return false;for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++)if(c[i+dy*W+dx]!==3)return false;return true};
  for(let round=0;round<4;round++){
    // pixels within reach of a kept bubble
    stamp++;let t=0;for(let i=0;i<n;i++)if(c[i]===3){mk[i]=stamp;dist[i]=0;q2[t++]=i}
    for(let h=0;h<t;h++){const i=q2[h];if(dist[i]<reach)nb(i,j=>{if(mk[j]!==stamp){mk[j]=stamp;dist[j]=dist[i]+1;q2[t++]=j}})}
    const near3=stamp,regs=[];
    // flat patches of fighter pixels there
    const seen=++stamp;
    for(let i=0;i<n;i++){
      if(c[i]!==1||weak[i]||mk[i]!==near3)continue;const x=i%W,y=(i-x)/W,q=i*4;
      const sl=bubbleColor(A[q],A[q+1],A[q+2],L)===1&&flat(x,y,1);if(!sl&&!flat(x,y))continue;
      const reg=[i];mk[i]=seen;
      for(let h=0;h<reg.length;h++)nb(reg[h],j=>{if(mk[j]!==seen&&c[j]===1&&!weak[j]&&near(j*4,q,5)){mk[j]=seen;reg.push(j)}});
      regs.push([q,reg,sl])}
    let added=0;
    for(const[,reg,sl]of regs){
      const hist=new Map();for(const p of reg){const z=p*4,k=d[z]<<16|d[z+1]<<8|d[z+2];hist.set(k,(hist.get(k)||0)+1)}
      const hc=[...hist].sort((a,b)=>b[1]-a[1]);if((hc[0][1]+(hc[1]?hc[1][1]:0))<reg.length*.6)continue;
      const P=hc[0][0],pr=P>>16,pg=P>>8&255,pb=P&255;
      if(sl&&reg.some(p=>D[p]<=3)){for(const p of reg)c[p]=3;added++;continue}
      // bubble colours within reach of the patch
      const me=++stamp,us=new Set();let k=0;for(const p of reg){mk[p]=me;dist[p]=0;q2[k++]=p}
      for(let h=0;h<k&&us.size<64;h++){const i=q2[h];if(dist[i]>=reach)continue;
        nb(i,j=>{if(mk[j]===me)return;mk[j]=me;dist[j]=dist[i]+1;q2[k++]=j;const z=j*4;
          if(c[j]===3){if(inner3(j))us.add(A[z]<<16|A[z+1]<<8|A[z+2])}
          else if(c[j]===1&&bubbleColor(d[z],d[z+1],d[z+2],L)===1&&!flat(j%W,(j-j%W)/W))us.add(d[z]<<16|d[z+1]<<8|d[z+2])})}
      let ok=false;
      for(const u of us){const r=u>>16,g=u>>8&255,b=u&255;if(Math.abs(r-pr)<=6&&Math.abs(g-pg)<=6&&Math.abs(b-pb)<=6)continue;
        if(palColor(2*pr-r,2*pg-g,2*pb-b)){ok=true;break}}
      if(ok){for(const p of reg)c[p]=3;added++}}
    if(!added)break}
  // faint pixels stay only when joined to fighter pixels
  top=0;for(let i=0;i<n;i++)if(c[i]===1&&!weak[i])st[top++]=i;
  for(let h=0;h<top;h++){const i=st[h],x=i%W;
    for(const j of[x>0?i-1:-1,x<W-1?i+1:-1,i-W,i+W])if(j>=0&&j<n&&weak[j]&&c[j]===1){weak[j]=0;st[top++]=j}}
  for(let i=0;i<n;i++)if(weak[i]&&c[i]===1)c[i]=0;
  return c;
}

/* Binary morphology on 0/1 masks, using a chamfer distance transform so the structuring element is a disc of any radius. */
function distTo(m,W,H,v){
  const D=new Float32Array(W*H),INF=1e9,a=1,b=Math.SQRT2;
  for(let i=0;i<W*H;i++)D[i]=m[i]===v?0:INF;
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){const i=y*W+x;let d=D[i];if(!d)continue;
    if(x>0&&D[i-1]+a<d)d=D[i-1]+a;if(y>0){if(D[i-W]+a<d)d=D[i-W]+a;if(x>0&&D[i-W-1]+b<d)d=D[i-W-1]+b;if(x<W-1&&D[i-W+1]+b<d)d=D[i-W+1]+b}D[i]=d}
  for(let y=H-1;y>=0;y--)for(let x=W-1;x>=0;x--){const i=y*W+x;let d=D[i];if(!d)continue;
    if(x<W-1&&D[i+1]+a<d)d=D[i+1]+a;if(y<H-1){if(D[i+W]+a<d)d=D[i+W]+a;if(x<W-1&&D[i+W+1]+b<d)d=D[i+W+1]+b;if(x>0&&D[i+W-1]+b<d)d=D[i+W-1]+b}D[i]=d}
  return D;
}
function erode(m,W,H,r){const D=distTo(m,W,H,0),o=new Uint8Array(W*H);for(let i=0;i<W*H;i++)o[i]=m[i]&&D[i]>r?1:0;return o}
function dilate(m,W,H,r){const D=distTo(m,W,H,1),o=new Uint8Array(W*H);for(let i=0;i<W*H;i++)o[i]=D[i]<=r?1:0;return o}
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
// Drop specks (under 12% of the biggest piece) and small pieces far from it, then fill enclosed holes smaller than
// holeFrac of the shape.
function clean(m,W,H,holeFrac){
  const a=comps(m,W,H,1);let big=0,bi=0,area=0;a.sz.forEach((s,k)=>{if(s>big){big=s;bi=k}});const min=Math.max(10,big*.12);
  // pieces well away from the main body go too, unless they are big: a projectile across the screen (Fox's blaster
  // shot) would otherwise stretch the crop and shrink the fighter to a speck
  const bx=a.sz.map(()=>[W,H,-1,-1]);
  for(let i=0;i<W*H;i++)if(m[i]){const b=bx[a.lab[i]],x=i%W,y=(i-x)/W;if(x<b[0])b[0]=x;if(y<b[1])b[1]=y;if(x>b[2])b[2]=x;if(y>b[3])b[3]=y}
  const B=bx[bi],g=.35*Math.max(B[2]-B[0],B[3]-B[1]),far=b=>b[2]<B[0]-g||b[0]>B[2]+g||b[3]<B[1]-g||b[1]>B[3]+g;
  for(let i=0;i<W*H;i++)if(m[i]){const k=a.lab[i];if(a.sz[k]<min||(a.sz[k]<big*.5&&far(bx[k])))m[i]=0;else area++}
  const h=comps(m,W,H,0),lim=area*(holeFrac==null?.015:holeFrac);for(let i=0;i<W*H;i++)if(!m[i]&&!h.edge[h.lab[i]]&&h.sz[h.lab[i]]<lim)m[i]=1;
  return m;
}
function bbox(on,W,H){let x0=W,y0=H,x1=-1,y1=-1;for(let y=0;y<H;y++)for(let x=0;x<W;x++)if(on(y*W+x)){if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y}return x1<0?null:{x0,y0,x1,y1}}

/* The fighter mask for one full-resolution frame:
   1. classify pixels; overlay pixels (hurtbox gray, bubble colours) and background are off
   2. open (radius ~2 px) and drop the thin pieces it removes when they sit on or beside an overlay: crosshairs, bubble rims
   3. close and fill small holes to repair the body where overlays covered it, then drop specks */
function fighterMask(d,W,H,keys,tol,L){
  const s=Math.max(1,Math.max(W,H)/700),c=classify(d,W,H,keys,tol,L,Math.max(2,Math.round(2*s))),m=new Uint8Array(W*H),ov=new Uint8Array(W*H);
  for(let i=0;i<W*H;i++){m[i]=c[i]===1?1:0;ov[i]=c[i]>=2?1:0}
  const r=Math.round(2*s),op=dilate(erode(m,W,H,r),W,H,r),near=dilate(ov,W,H,Math.round(3*s)),thin=new Uint8Array(W*H);
  for(let i=0;i<W*H;i++)thin[i]=m[i]&&!op[i]?1:0;
  const t=comps(thin,W,H,1),kill=new Uint8Array(t.sz.length);
  for(let i=0;i<W*H;i++)if(thin[i]&&near[i])kill[t.lab[i]]=1;
  for(let i=0;i<W*H;i++)if(thin[i]&&kill[t.lab[i]])m[i]=0;
  const rc=Math.round(4*s),cl=erode(dilate(m,W,H,rc),W,H,rc);
  for(let i=0;i<W*H;i++)if(cl[i]&&!m[i]&&c[i]!==0)m[i]=1;  // closing only re-fills pixels covered by overlays, never background
  return clean(m,W,H,.02);
}

/* Shape checks on a finished mask. Returns null when the shadow is usable, or the reason to drop it. */
function shapeProblem(m,W,H,info){
  const a=comps(m,W,H,1);let big=0,tot=0,bi=0;for(let k=1;k<a.sz.length;k++){tot+=a.sz[k];if(a.sz[k]>big){big=a.sz[k];bi=k}}
  if(!tot)return'empty';
  if(big<tot*.45)return'scattered pieces';
  // compare with the ellipse that has the same second moments: circles and capsules (leftover bubbles) match it closely
  let sx=0,sy=0;for(let i=0;i<W*H;i++)if(m[i]){const x=i%W;sx+=x;sy+=(i-x)/W}
  const mx=sx/tot,my=sy/tot;let xx=0,yy=0,xy=0;
  for(let i=0;i<W*H;i++)if(m[i]){const x=i%W-mx,y=(i-i%W)/W-my;xx+=x*x;yy+=y*y;xy+=x*y}
  xx/=tot;yy/=tot;xy/=tot;const tr=xx+yy,dt=Math.sqrt(Math.max(0,(xx-yy)*(xx-yy)/4+xy*xy)),l1=tr/2+dt,l2=Math.max(1e-6,tr/2-dt),th=.5*Math.atan2(2*xy,xx-yy);
  const A=2*Math.sqrt(l1),B=2*Math.sqrt(l2),ct=Math.cos(th),st=Math.sin(th);let inE=0,both=0;
  const bb=bbox(i=>m[i],W,H),R=Math.ceil(A)+2;
  for(let y=Math.max(0,Math.floor(my-R));y<=Math.min(H-1,Math.ceil(my+R));y++)for(let x=Math.max(0,Math.floor(mx-R));x<=Math.min(W-1,Math.ceil(mx+R));x++){
    const u=(x-mx)*ct+(y-my)*st,v=-(x-mx)*st+(y-my)*ct;if(u*u/(A*A)+v*v/(B*B)<=1){inE++;if(m[y*W+x])both++}}
  const iou=both/(inE+tot-both);
  // convex hull area from each row's ends gives solidity; a lone box (Steve's TNT) is near 1
  const pts=[];for(let y=bb.y0;y<=bb.y1;y++){let l=-1,r=-1;for(let x=bb.x0;x<=bb.x1;x++)if(m[y*W+x]){if(l<0)l=x;r=x}if(l>=0){pts.push([l,y],[r+1,y],[l,y+1],[r+1,y+1])}}
  pts.sort((p,q)=>p[0]-q[0]||p[1]-q[1]);const cr=(o,p,q)=>(p[0]-o[0])*(q[1]-o[1])-(p[1]-o[1])*(q[0]-o[0]),lo=[],up=[];
  for(const p of pts){while(lo.length>=2&&cr(lo[lo.length-2],lo[lo.length-1],p)<=0)lo.pop();lo.push(p)}
  for(let i=pts.length-1;i>=0;i--){const p=pts[i];while(up.length>=2&&cr(up[up.length-2],up[up.length-1],p)<=0)up.pop();up.push(p)}
  const hull=lo.slice(0,-1).concat(up.slice(0,-1));let ha=0;for(let i=0;i<hull.length;i++){const p=hull[i],q=hull[(i+1)%hull.length];ha+=p[0]*q[1]-q[0]*p[1]}
  const sol=tot/Math.max(1,Math.abs(ha)/2);
  if(info)Object.assign(info,{iou,sol,big:big/tot,w:bb.x1-bb.x0+1,h:bb.y1-bb.y0+1});
  if(iou>=.9)return'mostly a circle or capsule';
  if(sol>=.96)return'a plain blob or box';
  return null;
}

/* Frame picking, on a downscaled copy. A frame has a hitbox when it shows enough bubble pixels (a bubble lying wholly
   on the fighter doesn't change the silhouette, so it doesn't count). Take the first clean frame after the first run of
   hitbox frames: the move's follow-through. When the run is long, use the clean frame before it instead if the bubbles
   fly away from the fighter (projectiles) or that pose is more spread out. Frames where the fighter touches the GIF's
   edge are skipped, so shadows aren't cut off. */
function frameStat(d,W,H,keys,tol,L){
  const c=classify(d,W,H,keys,tol,L,2);let hit=0,fig=0,edge=0,x0=W,y0=H,x1=-1,y1=-1,hx=0,hy=0;
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){const v=c[y*W+x];
    if(v===3){hit++;hx+=x;hy+=y}
    else if(v===1){fig++;if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y;if(!x||!y||x===W-1||y===H-1)edge++}}
  return{hit,fig,edge,area:x1<0?0:(x1-x0+1)*(y1-y0+1),box:x1<0?null:[x0,y0,x1,y1],hc:hit?[hx/hit,hy/hit]:null};
}
function pickFrames(st,W,H){
  const n=st.length;if(n===1)return[0];
  const lim=Math.max(4,W*H*.0015),hit=st.map(s=>s.hit>lim),first=hit.indexOf(true),ok=i=>i>=0&&i<n&&!hit[i]&&st[i].fig>0&&!st[i].edge,out=[];
  if(first>=0){let e=first;while(e<n&&hit[e])e++;
    let a=-1,b=-1;for(let k=0;k<8;k++){if(a<0&&ok(e+k))a=e+k;if(b<0&&ok(first-1-k))b=first-1-k}
    if(a>=0&&b>=0&&e-first>Math.max(8,n*.3)){let away=0;
      for(let i=first;i<e;i++){const s=st[i],x=s.box,c=s.hc;if(!x||!c)continue;const mw=(x[2]-x[0])*.25,mh=(x[3]-x[1])*.25;
        if(c[0]<x[0]-mw||c[0]>x[2]+mw||c[1]<x[1]-mh||c[1]>x[3]+mh)away++}
      if(away>=(e-first)/2||st[b].area>st[a].area*1.15){const t=a;a=b;b=t}}
    for(const i of[a,b])if(i>=0)out.push(i)}
  // then the remaining clean frames, most spread-out pose first; only when no frame is clean, the least covered ones
  const rest=[...st.keys()].filter(i=>!out.includes(i)),clean=rest.filter(ok);
  out.push(...clean.sort((x,y)=>st[y].area-st[x].area));
  if(!out.length)out.push(...rest.sort((x,y)=>(st[y].fig-st[y].hit*4)-(st[x].fig-st[x].hit*4)));
  return out;
}
function pickFrame(st,W,H){return pickFrames(st,W,H)[0]}

/* Output: crop with 8% padding, scale so the long side is SIZE px, and draw the mask as a smooth, solid silhouette.
   The mask is blurred slightly and re-thresholded at 4x4 subsamples per output pixel: stair-steps become smooth curves,
   the inside stays fully opaque, and only the outermost edge pixels get partial alpha. */
function shadowBox(bb,W,H,size){
  const pw=bb.x1-bb.x0+1,ph=bb.y1-bb.y0+1,pad=Math.round(Math.max(pw,ph)*.08),w=pw+pad*2,h=ph+pad*2,s=size/Math.max(w,h);
  return{x:bb.x0-pad,y:bb.y0-pad,w,h,s,ow:Math.max(1,Math.round(w*s)),oh:Math.max(1,Math.round(h*s))};
}
function blurMask(m,W,H,box,sig){
  // gaussian-blurred float copy of the crop (plus a margin), so sampling outside the frame reads 0
  const M=Math.ceil(sig*3)+2,w=box.w+2*M,h=box.h+2*M,a=new Float32Array(w*h),b=new Float32Array(w*h),R=Math.ceil(sig*3),k=[];let ks=0;
  for(let i=-R;i<=R;i++){const v=Math.exp(-i*i/(2*sig*sig));k.push(v);ks+=v}for(let i=0;i<k.length;i++)k[i]/=ks;
  for(let y=0;y<h;y++){const sy=box.y-M+y;if(sy<0||sy>=H)continue;for(let x=0;x<w;x++){const sx=box.x-M+x;if(sx>=0&&sx<W&&m[sy*W+sx])a[y*w+x]=1}}
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){let s=0;for(let j=-R;j<=R;j++){const xx=x+j;if(xx>=0&&xx<w)s+=a[y*w+xx]*k[j+R]}b[y*w+x]=s}
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){let s=0;for(let j=-R;j<=R;j++){const yy=y+j;if(yy>=0&&yy<h)s+=b[yy*w+x]*k[j+R]}a[y*w+x]=s}
  return{f:a,w,h,M};
}
function silAlpha(m,W,H,box,sig){
  const B=blurMask(m,W,H,box,sig==null?1:sig),{f,w,h,M}=B,{ow,oh,s}=box,out=new Uint8Array(ow*oh),SS=4,at=(x,y)=>{
    // bilinear sample of the blurred mask at crop coordinates (x,y)
    x+=M-.5;y+=M-.5;if(x<0)x=0;if(y<0)y=0;if(x>w-1.001)x=w-1.001;if(y>h-1.001)y=h-1.001;
    const xi=x|0,yi=y|0,fx=x-xi,fy=y-yi,i=yi*w+xi;
    return(f[i]*(1-fx)+f[i+1]*fx)*(1-fy)+(f[i+w]*(1-fx)+f[i+w+1]*fx)*fy};
  for(let oy=0;oy<oh;oy++)for(let ox=0;ox<ow;ox++){
    const cx=(ox+.5)/s,cy=(oy+.5)/s,v=at(cx,cy);
    if(v>.9){out[oy*ow+ox]=255;continue}if(v<.1){continue}   // far from the edge: no need to subsample
    let n=0;for(let j=0;j<SS;j++)for(let i=0;i<SS;i++)if(at((ox+(i+.5)/SS)/s,(oy+(j+.5)/SS)/s)>=.5)n++;
    out[oy*ow+ox]=Math.round(n*255/(SS*SS))}
  return out;
}
/* Resample a crop of an RGBA frame to ow x oh: bilinear when enlarging, area average when shrinking. Edges clamp. */
function cropRGBA(d,W,H,box){
  const{ow,oh,s}=box,o=new Uint8ClampedArray(ow*oh*4),px=(x,y,c)=>{x=x<0?0:x>=W?W-1:x;y=y<0?0:y>=H?H-1:y;return d[(y*W+x)*4+c]};
  if(s>=1){for(let oy=0;oy<oh;oy++)for(let ox=0;ox<ow;ox++){
    const x=box.x+(ox+.5)/s-.5,y=box.y+(oy+.5)/s-.5,xi=Math.floor(x),yi=Math.floor(y),fx=x-xi,fy=y-yi,p=(oy*ow+ox)*4;
    for(let c=0;c<4;c++)o[p+c]=Math.round((px(xi,yi,c)*(1-fx)+px(xi+1,yi,c)*fx)*(1-fy)+(px(xi,yi+1,c)*(1-fx)+px(xi+1,yi+1,c)*fx)*fy)}
   return o}
  const k=1/s;for(let oy=0;oy<oh;oy++)for(let ox=0;ox<ow;ox++){
    const x0=box.x+ox*k,x1=x0+k,y0=box.y+oy*k,y1=y0+k,acc=[0,0,0,0];let wt=0;
    for(let y=Math.floor(y0);y<Math.ceil(y1);y++){const wy=Math.min(y+1,y1)-Math.max(y,y0);
      for(let x=Math.floor(x0);x<Math.ceil(x1);x++){const wx=Math.min(x+1,x1)-Math.max(x,x0),ww=wx*wy;wt+=ww;for(let c=0;c<4;c++)acc[c]+=px(x,y,c)*ww}}
    const p=(oy*ow+ox)*4;for(let c=0;c<4;c++)o[p+c]=Math.round(acc[c]/wt)}
  return o;
}

/* The whole pipeline for one GIF (or still image). forFrames(fn) calls fn(rgba,i,W,H) for each frame and stops when fn
   returns true: decodeGif for GIFs, a single call for stills.
   scanFrames reads every frame once, scoring a downscaled copy of each (each(rgba,i,W,H) also sees the full frames,
   which the shadow maker uses for its previews). makeShadowData then decodes the chosen frame at full resolution and
   returns {fi,n,W,H,mask,box,alpha,rgba}, or {drop:reason}. o: {tol, keys, fi, force, size}. */
function SHADOW_SIZE(){return 720}
function scanFrames(forFrames,o,each){
  o=o||{};const tol=o.tol==null?30:o.tol,st=[];let keys=o.keys,L=null,W=0,H=0,step=1;
  const info=forFrames((d,i,w,h)=>{
    if(!i){W=w;H=h;keys=keys||[bgColor(d,W,H)].filter(Boolean);L=overlayLevels(keys[0]);step=Math.max(1,Math.ceil(Math.max(W,H)/320))}
    const sm=sampleRGBA(d,W,H,step);st.push(frameStat(sm.data,sm.W,sm.H,keys,tol,L));if(each)each(d,i,W,H)});
  return{W,H,n:info.n,keys,L,tol,st,cand:pickFrames(st,Math.ceil(W/step),Math.ceil(H/step))};
}
function makeShadowData(forFrames,o){
  o=o||{};const MIN=140;let sc;
  if(o.fi==null)sc=scanFrames(forFrames,o);
  else{let W=0,H=0,keys=o.keys;const info=forFrames((d,i,w,h)=>{W=w;H=h;if(!keys)keys=[bgColor(d,w,h)].filter(Boolean);return true});
    sc={W,H,keys,L:overlayLevels(keys[0]),tol:o.tol==null?30:o.tol,cand:[o.fi]}}
  // try the best frames in order (up to 4) and keep the first whose shadow passes the checks
  const{W,H,keys,L,tol}=sc,cand=sc.cand.slice(0,o.force?1:4),fr={},last=Math.max(...cand);let n=0;
  forFrames((d,i)=>{n=i+1;if(cand.includes(i))fr[i]=new Uint8ClampedArray(d);return i>=last});
  if(sc.n)n=sc.n;
  let first=null;
  for(const fi of cand){
    if(!fr[fi])continue;
    const mask=fighterMask(fr[fi],W,H,keys,tol,L),bb=bbox(i=>mask[i],W,H),r={fi,n,W,H,keys,frame:fr[fi],mask,bb};
    let why=bb?shapeProblem(mask,W,H):'empty';
    if(!why&&Math.max(bb.x1-bb.x0,bb.y1-bb.y0)+1<MIN)why=`too small in its GIF (${Math.max(bb.x1-bb.x0,bb.y1-bb.y0)+1} px) for a clear shadow`;
    if(o.force&&bb)why=null;
    if(why){if(!first)first={...r,drop:why};continue}
    const box=shadowBox(bb,W,H,o.size||SHADOW_SIZE());
    return{...r,box,tried:cand.indexOf(fi),alpha:silAlpha(mask,W,H,box,Math.max(.8,1/box.s)),rgba:cropRGBA(fr[fi],W,H,box)};
  }
  return first||{fi:cand[0],n,W,H,drop:'empty'};
}

/* PNG for a one-colour silhouette: palette entries share the colour and differ only in alpha (tRNS), filter 'Up'.
   pngRows gives the bytes to deflate; pngWrap wraps the deflated data. Same pixels in Node and in the browser. */
function SIL_RGB(){return[11,26,29]}
function pngRows(w,h,alpha){
  const used=new Uint8Array(256);for(let i=0;i<alpha.length;i++)used[alpha[i]]=1;
  const lv=[];for(let i=0;i<256;i++)if(used[i])lv.push(i);const map=new Uint8Array(256);lv.forEach((a,i)=>map[a]=i);
  const raw=new Uint8Array((w+1)*h);
  for(let y=0;y<h;y++){raw[y*(w+1)]=y?2:0;for(let x=0;x<w;x++){const v=map[alpha[y*w+x]];raw[y*(w+1)+1+x]=y?(v-map[alpha[(y-1)*w+x]])&255:v}}
  return{lv,raw};
}
function pngWrap(w,h,lv,idat,rgb){
  const crcT=new Int32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;crcT[n]=c}
  const chunks=[],be=(v,a,o)=>{a[o]=v>>>24;a[o+1]=(v>>>16)&255;a[o+2]=(v>>>8)&255;a[o+3]=v&255};
  const add=(type,data)=>{const c=new Uint8Array(12+data.length);be(data.length,c,0);for(let i=0;i<4;i++)c[4+i]=type.charCodeAt(i);c.set(data,8);
    let r=-1;for(let i=4;i<8+data.length;i++)r=crcT[(r^c[i])&255]^(r>>>8);be((r^-1)>>>0,c,8+data.length);chunks.push(c)};
  const hd=new Uint8Array(13);be(w,hd,0);be(h,hd,4);hd[8]=8;hd[9]=3;add('IHDR',hd);
  const pl=new Uint8Array(lv.length*3),tr=new Uint8Array(lv.length);lv.forEach((a,i)=>{if(a){pl[i*3]=rgb[0];pl[i*3+1]=rgb[1];pl[i*3+2]=rgb[2]}tr[i]=a});
  add('PLTE',pl);add('tRNS',tr);add('IDAT',idat);add('IEND',new Uint8Array(0));
  const out=new Uint8Array(8+chunks.reduce((s,c)=>s+c.length,0));out.set([137,80,78,71,13,10,26,10]);let o=8;for(const c of chunks){out.set(c,o);o+=c.length}
  return out;
}
function silData(m){const d=new Uint8ClampedArray(m.length*4),c=SIL_RGB();for(let i=0;i<m.length;i++)if(m[i]){d[i*4]=c[0];d[i*4+1]=c[1];d[i*4+2]=c[2];d[i*4+3]=255}return d}

const SHADOW_LIB={decodeGif,lzw,sampleRGBA,bgColor,keyMask,overlayLevels,bubbleColor,palColor,hurtGray,hurtLevels,box3,classify,distTo,erode,dilate,comps,clean,bbox,fighterMask,shapeProblem,frameStat,pickFrames,pickFrame,shadowBox,blurMask,silAlpha,cropRGBA,SHADOW_SIZE,scanFrames,makeShadowData,pngRows,pngWrap,SIL_RGB,silData};
if(typeof module==='object'&&module.exports)module.exports=SHADOW_LIB;
