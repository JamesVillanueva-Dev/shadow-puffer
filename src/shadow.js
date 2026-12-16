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
   Everything that isn't the fighter is the background seen through a stack of flat, translucent layers: hurtbox capsules
   are white at about 30%, and hitbox, grab, counter and reflect bubbles are a palette colour at 50%. Each capsule or
   bubble edge adds or removes exactly one layer. So the overlays are found by flooding outward from the background:
   the flood enters a flat patch when its colour is the colour beside it with one layer added or taken away
   (layerStep), and steps over the thin lines between patches (capsule outlines, anti-aliased edges, crosshairs),
   up to T pixels, without claiming them. The fighter is textured and doesn't keep those exact relations, so the
   flood stops at its edge, wherever the capsules are; overlays lying on the fighter are never reached and stay fighter.
   Background (keys[0]) uses hysteresis. UFD's background is one exact colour, so within 1 of it is background, and so is
   a large patch of one exact colour within 6 of it: the faint trails and ground shadows some GIFs draw (Sonic's down
   tilt, Cloud's neutral air). Anything else within tol is kept only when it connects to fighter pixels, so dark clothes
   a few levels off the background (Cloud's coat, Steve's boots, Joker's coat) survive while faint rings and haze don't:
   cloth is noisy, so its patches of one exact colour stay small.
   Extra keys picked by hand remove everything within tol, and the flood starts from them too. */
function flatColors(d,W,H){
  // packed colour of each pixel whose neighbourhood is flat (5 of its 8 neighbours within 3), else -1; dithered patches
  // are tested on a 3x3 average. Bit 24 is set when all 8 neighbours are within 2: the inside of an overlay, where
  // the flood may land after stepping over a line. Fabric seen through a capsule is rarely that even.
  const n=W*H,col=new Int32Array(n).fill(-1),A=box3(d,W,H);
  const flat=(s,q,x,y)=>{let k=0,e=0;
    for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){if(!dx&&!dy)continue;const xx=x+dx,yy=y+dy;if(xx<0||yy<0||xx>=W||yy>=H)continue;
      const z=(yy*W+xx)*4,m=Math.max(Math.abs(s[z]-s[q]),Math.abs(s[z+1]-s[q+1]),Math.abs(s[z+2]-s[q+2]));if(m<=3)k++;if(m<=2)e++}
    return k<5?0:e>=8?2:1};
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){const i=y*W+x,q=i*4;if(d[q+3]<128)continue;
    let f=flat(d,q,x,y);if(f){col[i]=(f>1?1<<24:0)|d[q]<<16|d[q+1]<<8|d[q+2];continue}
    f=flat(A,q,x,y);if(f)col[i]=(f>1?1<<24:0)|A[q]<<16|A[q+1]<<8|A[q+2]}
  return col;
}
// The overlay colour c (packed) is u (packed, an exact overlay colour) with one layer added or removed: white at alpha a
// (hurtboxes) or a UFD palette colour at 50% (palColor). Returns the exact colour that layer gives, so errors never add
// up along the flood, plus the step kind in bits 24-25 (0 white added, 1 white removed, 2 colour added, 3 colour
// removed) and the number of coloured layers in bits 26-27; or -1.
function layerStep(u,c,a){
  const ur=u>>16&255,ug=u>>8&255,ub=u&255,cr=c>>16&255,cg=c>>8&255,cb=c&255,k=1-a,w=255*a,pk=(r,g,b,t)=>((t&15)<<24|Math.round(r)<<16|Math.round(g)<<8|Math.round(b))>>>0;
  let r=ur*k+w,g=ug*k+w,b=ub*k+w;
  if(Math.abs(cr-r)<=3&&Math.abs(cg-g)<=3&&Math.abs(cb-b)<=3)return pk(r,g,b,0);
  r=(ur-w)/k;g=(ug-w)/k;b=(ub-w)/k;
  if(r>=-2&&g>=-2&&b>=-2&&Math.abs(cr-r)<=3&&Math.abs(cg-g)<=3&&Math.abs(cb-b)<=3)return pk(Math.max(0,r),Math.max(0,g),Math.max(0,b),1);
  // intangible hurtboxes are blue instead of white and darken toward (0,0,142): about 36% each, about 52% for reflect
  // and counter boxes. Counted as hurtbox layers (kind 0 or 1) and told apart from white by m=1.
  if(ur+ug>=24){const k=(cr+cg)/(ur+ug),bb=ub*k+(1-k)*142;
    if(k>=.4&&k<=.82&&Math.abs(cr-ur*k)<=2&&Math.abs(cg-ug*k)<=2&&Math.abs(cb-bb)<=4)return pk(ur*k,ug*k,bb,4)}
  if(cr+cg>=24){const k=(ur+ug)/(cr+cg),bb=(ub-(1-k)*142)/k;
    if(k>=.4&&k<=.82&&Math.abs(ur-cr*k)<=2&&Math.abs(ug-cg*k)<=2&&bb>=-3&&Math.abs(cb-bb)<=4)return pk(ur/k,ug/k,Math.max(0,bb),5)}
  // coloured layers: m identical bubbles with the same edge (Steve's four pickaxe hitboxes) cover at 1-0.5^m
  const sn=v=>v<42?0:v<106?84:v<149?128:v<212?170:254;   // nearest palette level
  for(let m=1;m<=3;m++){const t=1-Math.pow(.5,m),q=(v,o)=>o+(v-o)/t;
    if(palColor(q(cr,ur),q(cg,ug),q(cb,ub)))return pk(ur+t*(sn(q(cr,ur))-ur),ug+t*(sn(q(cg,ug))-ug),ub+t*(sn(q(cb,ub))-ub),2|m<<2);
    if(m>2)continue;
    if(palColor(q(ur,cr),q(ug,cg),q(ub,cb))){r=(ur-t*sn(q(ur,cr)))/(1-t);g=(ug-t*sn(q(ug,cg)))/(1-t);b=(ub-t*sn(q(ub,cb)))/(1-t);
      if(r>=-3&&g>=-3&&b>=-3&&r<=258&&g<=258&&b<=258)return pk(Math.min(255,Math.max(0,r)),Math.min(255,Math.max(0,g)),Math.min(255,Math.max(0,b)),3|m<<2)}}
  return -1;
}
// Can pixel colour c sit on a thin line or anti-aliased edge of the overlay colour u? Such pixels lie on the colour line
// from u toward white or toward a palette colour (a partial layer added or removed). Textured fighter pixels don't.
function overlayEdge(u,c,hi){
  const ur=u>>16&255,ug=u>>8&255,ub=u&255,dr=(c>>16&255)-ur,dg=(c>>8&255)-ug,db=(c&255)-ub;
  if(dr*dr+dg*dg+db*db<=100)return true;
  const L=[255,255,255,254,0,0,254,0,254,254,84,84,128,254,254,254,128,254,0,254,254,128,0,128,254,84,254,254,128,128,254,170,170,0,0,254,254,254,0,0,254,0,0,0,142];
  for(let i=0;i<L.length;i+=3){const xr=L[i]-ur,xg=L[i+1]-ug,xb=L[i+2]-ub,xx=xr*xr+xg*xg+xb*xb;if(xx<100)continue;
    const t=(dr*xr+dg*xg+db*xb)/xx;if(t<-1.1||t>(hi||.8))continue;const er=dr-t*xr,eg=dg-t*xg,eb=db-t*xb;if(er*er+eg*eg+eb*eb<=64)return true}
  return false;
}
function classify(d,W,H,keys,tol,L,R,out){
  R=R||2;const n=W*H,c=new Uint8Array(n),t=tol*tol,k0=keys[0],T=Math.max(2,R),weak=new Uint8Array(n),seed=new Uint8Array(n);
  // hurtbox alpha from the learned single-capsule gray
  const bgv=k0?(k0[0]+k0[1]+k0[2])/3:64,HL=hurtLevels(box3(d,W,H),n,L),a=Math.min(.45,Math.max(.15,(HL[1]-bgv)/(255-bgv)));
  // near-background pixels in 4-connected patches of one exact colour at least 25R² big: trails and ground shadows
  const big=new Uint8Array(n);
  if(k0){const nb=new Int32Array(n).fill(-1),lab=new Uint8Array(n),st=[],ls=[];
    for(let i=0,q=0;i<n;i++,q+=4){const x=d[q]-k0[0],y=d[q+1]-k0[1],z=d[q+2]-k0[2];if(d[q+3]>=128&&x*x+y*y+z*z<=36)nb[i]=d[q]<<16|d[q+1]<<8|d[q+2]}
    for(let s0=0;s0<n;s0++){if(nb[s0]<0||lab[s0])continue;ls.length=0;st.push(s0);lab[s0]=1;
      while(st.length){const i=st.pop(),x=i%W;ls.push(i);for(const j of[x>0?i-1:-1,x<W-1?i+1:-1,i-W,i+W])if(j>=0&&j<n&&!lab[j]&&nb[j]===nb[i]){lab[j]=1;st.push(j)}}
      if(ls.length>=25*R*R)for(const i of ls)big[i]=1}}
  for(let i=0,q=0;i<n;i++,q+=4){
    if(d[q+3]<128){seed[i]=1;continue}
    for(let j=1;j<keys.length;j++){const k=keys[j],x=d[q]-k[0],y=d[q+1]-k[1],z=d[q+2]-k[2];if(x*x+y*y+z*z<=t){seed[i]=1;break}}
    if(seed[i]||!k0)continue;
    const x=d[q]-k0[0],y=d[q+1]-k0[1],z=d[q+2]-k0[2],dd=x*x+y*y+z*z;if(Math.abs(x)<=1&&Math.abs(y)<=1&&Math.abs(z)<=1||dd<=36&&big[i])seed[i]=1;else if(dd<=t)weak[i]=1}
  const col=flatColors(d,W,H),twin=new Uint8Array(n),reg=new Int32Array(n).fill(-1),dep=new Uint8Array(n),car=new Int32Array(n),nw=new Uint8Array(n),np=new Uint8Array(n),cw=new Uint8Array(n),cp=new Uint8Array(n);
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){const i=y*W+x;if(col[i]>=0)continue;const q=i*4;let k=0;
    for(let dy=-1;dy<=1&&k<2;dy++)for(let dx=-1;dx<=1;dx++){if(!dx&&!dy)continue;const xx=x+dx,yy=y+dy;if(xx<0||yy<0||xx>=W||yy>=H)continue;
      const z=(yy*W+xx)*4;if(Math.abs(d[z]-d[q])<=2&&Math.abs(d[z+1]-d[q+1])<=2&&Math.abs(d[z+2]-d[q+2])<=2)k++}
    if(k>=2)twin[i]=1}
  let qu=new Int32Array(Math.max(1024,n)),head=0,tail=0;
  const push=i=>{if(tail>=qu.length){const z=new Int32Array(qu.length*2);z.set(qu.subarray(head,tail));tail-=head;head=0;qu=z}qu[tail++]=i};
  for(let i=0;i<n;i++)if(seed[i]){const q=i*4;reg[i]=d[q]<<16|d[q+1]<<8|d[q+2];push(i)}
  const near=(u,v,e)=>Math.abs((u>>16&255)-(v>>16&255))<=e&&Math.abs((u>>8&255)-(v>>8&255))<=e&&Math.abs((u&255)-(v&255))<=e,
    nbg=u=>{if(!k0)return false;const x=(u>>16&255)-k0[0],y=(u>>8&255)-k0[1],z=(u&255)-k0[2];return x*x+y*y+z*z<=36};
  while(head<tail){
    if(head>1<<20&&head*2>tail){qu.copyWithin(0,head,tail);tail-=head;head=0}
    // each region also counts its white and coloured layers (nw, np; carried over a hop in cw, cp): stacks deeper than
    // 4 white or 6 coloured layers aren't followed, as a light fighter seen through a few capsules matches them
    const p=qu[head++],x=p%W,y=(p-x)/W,inR=reg[p]>=0,u=inR?reg[p]:car[p],dp=inR?0:dep[p],w0=inR?nw[p]:cw[p],p0=inR?np[p]:cp[p];
    for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){if(!dx&&!dy)continue;const xx=x+dx,yy=y+dy;if(xx<0||yy<0||xx>=W||yy>=H)continue;
      const q=yy*W+xx;if(reg[q]>=0)continue;const cf=col[q];
      if(cf>=0){const cq=cf&0xffffff;
        // inside a region: same exact colour (2; 1 for the background and its trails, which dark clothes come within 2
        // of). After a hop: one layer more or less, landing where it's very flat or on the exact colour.
        if(!dp&&near(cq,u,nbg(u)?1:2)){reg[q]=u;nw[q]=w0;np[q]=p0;push(q);continue}
        const v=layerStep(u,cq,a);
        if(v>=0&&(!dp||cf>>>24||near(cq,v&0xffffff,1))){const kd=v>>>24&3,nm=v>>>26&3,w1=kd===0?w0+1:kd===1?Math.max(0,w0-1):w0,p1=kd===2?p0+nm:kd===3?Math.max(0,p0-nm):p0;
          if(w1<=4&&p1<=6){reg[q]=v&0xffffff;nw[q]=w1;np[q]=p1;push(q);continue}}}
      else if(twin[q]){
        // a band of overlay too thin to look flat (a capsule sticking out 2 px past a limb): exact colour only
        const z=q*4,rc=d[z]<<16|d[z+1]<<8|d[z+2];
        if(!dp&&near(rc,u,1)){reg[q]=u;nw[q]=w0;np[q]=p0;push(q);continue}
        const v=layerStep(u,rc,a);
        if(v>=0&&near(rc,v&0xffffff,1)){const kd=v>>>24&3,nm=v>>>26&3,w1=kd===0?w0+1:kd===1?Math.max(0,w0-1):w0,p1=kd===2?p0+nm:kd===3?Math.max(0,p0-nm):p0;
          if(w1<=4&&p1<=6){reg[q]=v&0xffffff;nw[q]=w1;np[q]=p1;push(q);continue}}}
      if(dp<T&&(!dep[q]||dep[q]>dp+1)){const z=q*4;if(!overlayEdge(u,d[z]<<16|d[z+1]<<8|d[z+2]))continue;dep[q]=dp+1;car[q]=u;cw[q]=w0;cp[q]=p0;push(q)}}}
  // The outlines and anti-aliased rims stepped over above stay unclaimed, so a 3 px capsule outline running along a
  // limb a capsule's width away from it survives the opening as a stray line (Captain Falcon's up tilt). A stepped-over
  // pixel is overlay too when the shortest straight line through it (across, down or diagonal) crosses only
  // stepped-over pixels, at most 2T of them, between flood regions of different colours, one of them a sizeable
  // overlay patch: an outline always parts a capsule from the background or from where it overlaps another.
  // These stay:
  // - the up to T px the hop reaches into a light limb from the overlay beside it: the fighter is on their other side
  // - a thin blade with the background or one capsule on both sides, or beside a small flat spot of it the flood took
  //   for overlay
  // - a band darker than the regions it parts (outlines and rims are lighter or in between)
  // - a band that doesn't run along the edge: an outline still parts the same two regions T px further along it, but
  //   a blade crossing a capsule's edge has the background or the capsule on both sides by then
  // - against the background, a band parting regions two layers apart unless it is at most T+1 px wide and runs on
  //   for 2T px both ways: two capsules ending together draw one outline over the other, but a pale blade lying along
  //   a capsule's thin outer ring for a short way parts its inside from the background too
  {const bgc=u=>k0&&Math.abs((u>>16&255)-k0[0])<=6&&Math.abs((u>>8&255)-k0[1])<=6&&Math.abs((u&255)-k0[2])<=6,
      lum=u=>(u>>16&255)+(u>>8&255)+(u&255),cl=new Uint8Array(n),om=new Uint8Array(n),DIR=[[1,0],[0,1],[1,1],[1,-1]],big=16*R*R;
    for(let i=0;i<n;i++)om[i]=reg[i]>=0&&!bgc(reg[i])?1:0;
    const oc=comps(om,W,H,1),large=j=>om[j]&&oc.sz[oc.lab[j]]>=big;
    const end=(x,y,dx,dy)=>{for(let k=1;k<=2*T;k++){const xx=x+k*dx,yy=y+k*dy;if(xx<0||yy<0||xx>=W||yy>=H)return null;const j=yy*W+xx;
      if(reg[j]>=0)return[k,j];if(!dep[j])return null}return null};
    const cross=(x,y,dx,dy)=>{if(x<0||y<0||x>=W||y>=H)return null;const i=y*W+x;if(reg[i]>=0||!dep[i])return null;
      const a=end(x,y,dx,dy);if(!a)return null;const b=end(x,y,-dx,-dy);return b&&a[0]+b[0]-1<=2*T?[a[0]+b[0],a[1],b[1]]:null};
    for(let i=0;i<n;i++){if(reg[i]>=0||!dep[i])continue;const x=i%W,y=(i-x)/W,z=i*4,li=d[z]+d[z+1]+d[z+2];let best=1e9,ja=0,jb=0,bd=null,bn=0;
      for(const D of DIR){const c=cross(x,y,D[0],D[1]);if(!c)continue;const w=c[0]*(D[0]&&D[1]?Math.SQRT2:1);if(w<best){best=w;ja=c[1];jb=c[2];bd=D;bn=c[0]-1}}
      if(!bd||!(large(ja)||large(jb))||near(reg[ja],reg[jb],6)||li<Math.min(lum(reg[ja]),lum(reg[jb]))-12)continue;
      const[dx,dy]=bd,same=(g,k)=>{const c=cross(x-g*k*dy,y+g*k*dx,dx,dy);return c&&near(reg[c[1]],reg[ja],6)&&near(reg[c[2]],reg[jb],6)};
      if(layerStep(reg[ja],reg[jb],a)<0&&(bgc(reg[ja])||bgc(reg[jb]))){if(bn<=T+1&&same(1,T)&&same(-1,T)&&same(1,2*T)&&same(-1,2*T))cl[i]=1}
      else if(same(1,T)||same(-1,T))cl[i]=1}
    for(let i=0;i<n;i++)if(cl[i]){reg[i]=car[i];nw[i]=cw[i];np[i]=cp[i]}}
  // Light cloth seen through a capsule (Link's trousers, Cloud's coat) is quantized to a mix of the capsule's exact grey
  // and a palette entry or two beside it (161 and 166 in turns), so the flood seeps into it through the exact-grey
  // pixels and leaves the limb ragged. A real overlay patch is one solid colour: a hurtbox-grey pixel goes back to the
  // fighter when its 5x5 neighbourhood holds at least half as many unclaimed pixels of a close but different colour
  // (within 8, not within 2) as pixels of its own region. Blue intangible capsules and coloured bubbles stay as they are:
  // a fighter seen through them is close in colour too, and is often all of the frame (Fox's reflector).
  {const un=new Uint8Array(n),grey=u=>{const r=u>>16&255,g=u>>8&255,b=u&255;return Math.max(r,g,b)-Math.min(r,g,b)<=12};
    for(let y=0;y<H;y++)for(let x=0;x<W;x++){const i=y*W+x,u=reg[i];if(u<0||seed[i]||nbg(u)||!grey(u))continue;let same=0,mix=0;
      for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++){const xx=x+dx,yy=y+dy;if(xx<0||yy<0||xx>=W||yy>=H)continue;const j=yy*W+xx;
        if(reg[j]===u){same++;continue}if(reg[j]>=0)continue;const z=j*4,v=d[z]<<16|d[z+1]<<8|d[z+2];if(near(v,u,8)&&!near(v,u,2))mix++}
      if(mix*2>=same)un[i]=1}
    for(let i=0;i<n;i++)if(un[i])reg[i]=-1}
  if(out)out.reg=reg;
  // classes
  for(let i=0;i<n;i++){
    if(seed[i])continue;const u=reg[i];
    if(u<0){c[i]=1;continue}
    const r=u>>16&255,g=u>>8&255,b=u&255;
    if(k0&&Math.abs(r-k0[0])<=6&&Math.abs(g-k0[1])<=6&&Math.abs(b-k0[2])<=6)continue;
    c[i]=Math.max(r,g,b)-Math.min(r,g,b)<=12||!np[i]?2:3}
  // faint pixels stay only when joined to fighter pixels
  const st=new Int32Array(n);let top=0;for(let i=0;i<n;i++)if(c[i]===1&&!weak[i])st[top++]=i;
  for(let h=0;h<top;h++){const i=st[h],x=i%W;
    for(const j of[x>0?i-1:-1,x<W-1?i+1:-1,i-W,i+W])if(j>=0&&j<n&&weak[j]&&c[j]===1){weak[j]=0;st[top++]=j}}
  for(let i=0;i<n;i++)if(weak[i]&&c[i]===1)c[i]=0;
  if(out){for(let i=0;i<n;i++)if(c[i]!==1)weak[i]=0;out.faint=weak}  // faint pixels kept as fighter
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
// holeFrac of the shape. A piece of at least 1% and gap px thick, within gap px of a kept one, stays though: a shin or
// foot that only joined the knee through capsule outlines, where the overlay between them was flooded. A thin stick
// beside the body still goes.
function clean(m,W,H,holeFrac,gap){
  const a=comps(m,W,H,1);let big=0,bi=0,area=0;a.sz.forEach((s,k)=>{if(s>big){big=s;bi=k}});const min=Math.max(10,big*.12);
  // pieces well away from the main body go too, unless they are big: a projectile across the screen (Fox's blaster
  // shot) would otherwise stretch the crop and shrink the fighter to a speck
  const bx=a.sz.map(()=>[W,H,-1,-1]);
  for(let i=0;i<W*H;i++)if(m[i]){const b=bx[a.lab[i]],x=i%W,y=(i-x)/W;if(x<b[0])b[0]=x;if(y<b[1])b[1]=y;if(x>b[2])b[2]=x;if(y>b[3])b[3]=y}
  const B=bx[bi],g=.35*Math.max(B[2]-B[0],B[3]-B[1]),far=b=>b[2]<B[0]-g||b[0]>B[2]+g||b[3]<B[1]-g||b[1]>B[3]+g;
  const keep=a.sz.map((s,k)=>k>0&&s>=min&&!(s<big*.5&&far(bx[k])));
  if(gap){const D0=distTo(m,W,H,0),thick=new Float32Array(a.sz.length);for(let i=0;i<W*H;i++)if(m[i]&&D0[i]>thick[a.lab[i]])thick[a.lab[i]]=D0[i];
    for(let more=1,it=0;more&&it<4;it++){more=0;const km=new Uint8Array(W*H);for(let i=0;i<W*H;i++)if(m[i]&&keep[a.lab[i]])km[i]=1;
      const D=distTo(km,W,H,1);
      for(let i=0;i<W*H;i++)if(m[i]){const k=a.lab[i];if(!keep[k]&&a.sz[k]>=Math.max(10,big*.01)&&thick[k]>=gap&&D[i]<=gap){keep[k]=true;more=1}}}}
  for(let i=0;i<W*H;i++)if(m[i]){if(!keep[a.lab[i]])m[i]=0;else area++}
  const h=comps(m,W,H,0),lim=area*(holeFrac==null?.015:holeFrac);for(let i=0;i<W*H;i++)if(!m[i]&&!h.edge[h.lab[i]]&&h.sz[h.lab[i]]<lim)m[i]=1;
  return m;
}
function bbox(on,W,H){let x0=W,y0=H,x1=-1,y1=-1;for(let y=0;y<H;y++)for(let x=0;x<W;x++)if(on(y*W+x)){if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y}return x1<0?null:{x0,y0,x1,y1}}

/* The fighter mask for one full-resolution frame:
   1. classify pixels; overlay pixels (hurtbox gray, bubble colours) and background are off
   2. open and drop the thin pieces it removes when they run along an overlay for at least half their length (capsule
      outlines and anti-aliased edges the flood stepped over, crosshairs, lines) or are mostly faint, near-background
      pixels (the afterimage rings some GIFs draw). A thin part of the fighter (Joker's knife, a sword) only touches an
      overlay at its base, so it stays; dark clothes are faint too, but thick.
   3. drop specks and fill small holes */
function fighterMask(d,W,H,keys,tol,L){
  const n=W*H,s=Math.max(1,Math.max(W,H)/700),o={},c=classify(d,W,H,keys,tol,L,Math.max(2,Math.round(2*s)),o),fa=o.faint,m=new Uint8Array(n),ov=new Uint8Array(n);
  for(let i=0;i<n;i++){m[i]=c[i]===1?1:0;ov[i]=c[i]>=2?1:0}
  const r=Math.max(1,Math.round(1.2*s)),op=dilate(erode(m,W,H,r),W,H,r),near=dilate(ov,W,H,Math.round(1.5*s)+1),thin=new Uint8Array(n);
  for(let i=0;i<n;i++)thin[i]=m[i]&&!op[i]?1:0;
  const t=comps(thin,W,H,1),hit=new Int32Array(t.sz.length),dim=new Int32Array(t.sz.length);
  for(let i=0;i<n;i++)if(thin[i]){if(near[i])hit[t.lab[i]]++;if(fa[i])dim[t.lab[i]]++}
  for(let i=0;i<n;i++)if(thin[i]){const k=t.lab[i];if(hit[k]*2>=t.sz[k]||dim[k]*2>=t.sz[k])m[i]=0}
  return clean(m,W,H,.02,Math.round(4*s));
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
    // blur by 1.4 source px (one output px when the GIF is scaled down): the mask's edge is only exact to a source
    // pixel, and small GIFs are scaled up 2-3x, so a lighter blur shows that 1 px wobble as ragged edges
    return{...r,box,tried:cand.indexOf(fi),alpha:silAlpha(mask,W,H,box,Math.max(1.4,1/box.s)),rgba:cropRGBA(fr[fi],W,H,box)};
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

const SHADOW_LIB={decodeGif,lzw,sampleRGBA,bgColor,keyMask,overlayLevels,bubbleColor,palColor,hurtGray,hurtLevels,box3,flatColors,layerStep,overlayEdge,classify,distTo,erode,dilate,comps,clean,bbox,fighterMask,shapeProblem,frameStat,pickFrames,pickFrame,shadowBox,blurMask,silAlpha,cropRGBA,SHADOW_SIZE,scanFrames,makeShadowData,pngRows,pngWrap,SIL_RGB,silData};
if(typeof module==='object'&&module.exports)module.exports=SHADOW_LIB;
