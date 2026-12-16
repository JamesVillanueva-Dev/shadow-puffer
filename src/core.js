/* Browser side of the image code: reading images, encoding shadows, and the UFD console builder.
   The pixel work is all in shadow.js; only decoding non-GIF images and encoding PNG/WebP happen here.
   These are stringified into the console builder (SNIP in page.html) with moves.js and shadow.js, so they must stay
   plain function declarations that only use each other, the browser, and those files. */
function isGif(u){return u.length>3&&u[0]===71&&u[1]===73&&u[2]===70}
// A frame source for makeShadowData/scanFrames: GIFs stream through decodeGif; any other image is a single frame.
async function frameSource(u){
  if(isGif(u))return fn=>decodeGif(u,fn);
  const bm=await createImageBitmap(new Blob([u])),c=document.createElement('canvas');c.width=bm.width;c.height=bm.height;
  const x=c.getContext('2d');x.drawImage(bm,0,0);const W=c.width,H=c.height,d=x.getImageData(0,0,W,H).data;
  return fn=>{fn(d,0,W,H);return{W,H,n:1}};
}
function toB64(u){let s='';for(let i=0;i<u.length;i+=0x8000)s+=String.fromCharCode.apply(null,u.subarray(i,i+0x8000));return btoa(s)}
// Silhouette PNG: the same palette PNG the Node builder writes, deflated with CompressionStream (canvas PNG as a fallback).
async function silURL(alpha,w,h){
  if(typeof CompressionStream==='function'){
    const{lv,raw}=pngRows(w,h,alpha),z=new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
    return'data:image/png;base64,'+toB64(pngWrap(w,h,lv,z,SIL_RGB()))}
  const c=document.createElement('canvas'),rgb=SIL_RGB(),d=new Uint8ClampedArray(w*h*4);c.width=w;c.height=h;
  for(let i=0;i<w*h;i++){d[i*4]=rgb[0];d[i*4+1]=rgb[1];d[i*4+2]=rgb[2];d[i*4+3]=alpha[i]}
  c.getContext('2d').putImageData(new ImageData(d,w,h),0,0);return c.toDataURL('image/png');
}
function revURL(rgba,w,h){
  const c=document.createElement('canvas');c.width=w;c.height=h;c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(rgba),w,h),0,0);
  return c.toDataURL('image/webp',.8);
}
// Image bytes -> {sil, rev, fi, ...} data URLs, or {drop: reason}.
async function makeShadow(u,o){
  const r=makeShadowData(await frameSource(u),o);if(r.drop)return r;
  return{...r,sil:await silURL(r.alpha,r.box.ow,r.box.oh),rev:revURL(r.rgba,r.box.ow,r.box.oh)};
}
// Read the open UFD character page into the same entries scripts/ufd.mjs parses from its HTML.
function ufdEntries(){
  const out=[];let cat='';
  for(const el of document.querySelectorAll('.movecategory,.movecontainer')){
    if(el.classList.contains('movecategory')){cat=el.textContent.trim().replace(/\s+/g,' ');continue}
    const n=el.querySelector('.movename');if(!n)continue;
    out.push({cat,name:n.textContent.trim().replace(/\s+/g,' '),srcs:[...el.querySelectorAll('img[data-src]')].map(im=>new URL(im.getAttribute('data-src'),location.href).href)})}
  return out;
}
async function ufdPack(dry){
  const cn=(document.title.split(' - ')[0]||document.querySelector('.charactername')?.textContent||'').trim(),list=pickUfdMoves(ufdEntries(),16);
  if(!list.length){console.log('Shadow Showdown: no moves here. Open a character page on ultimateframedata.com and run this again.');return 0}
  const moves=[],dropped=[];
  for(const[i,it]of list.entries()){
    console.log(`Shadow Showdown: ${i+1}/${list.length} ${it.t}`);
    try{const s=await makeShadow(new Uint8Array(await(await fetch(it.u)).arrayBuffer()));
      if(s.drop){dropped.push(it.t);console.log(`Shadow Showdown: left out ${it.t} (${s.drop})`)}
      else moves.push({id:'u-'+norm(cn)+'-'+norm(it.t),char:cn,...parseMoveName(it.t),sil:s.sil,rev:s.rev})}
    catch(e){console.warn('Shadow Showdown: skipped',it.t,e)}
    await new Promise(r=>setTimeout(r,250))}
  if(dry)return moves;
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify({app:'shadow-puffer',v:1,moves})],{type:'application/json'}));
  a.download=norm(cn)+'.shadowpack.json';document.body.append(a);a.click();a.remove();
  console.log(`Shadow Showdown: saved ${moves.length} moves for ${cn}${dropped.length?` (left out ${dropped.length}: ${dropped.join(', ')})`:''}. Drop the file into the game's Move pack tab.`);return moves.length;
}
const CORE_LIB=[isGif,frameSource,toB64,silURL,revURL,makeShadow,ufdEntries,ufdPack];
