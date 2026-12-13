const MOVES=`Jab 1:jab:jab,jab1|Jab 2:jab:jab2|Jab 3:jab:jab3|Rapid Jab:jab:rapidjab,jabflurry|Rapid Jab Finisher:jab:rapidjabfinisher,jabfinisher|Forward Tilt:ftilt:ftilt,sidetilt,ftiltup,ftiltdown|Up Tilt:utilt:utilt|Down Tilt:dtilt:dtilt|Dash Attack:dashattack:da|Forward Smash:fsmash:fsmash,sidesmash,fsmashup,fsmashdown|Up Smash:usmash:usmash|Down Smash:dsmash:dsmash|Neutral Air:nair:nair,neutralaerial|Forward Air:fair:fair,forwardaerial|Back Air:bair:bair,backaerial,backwardair|Up Air:uair:uair,upaerial|Down Air:dair:dair,downaerial|Neutral Special:neutralb:neutralb,nb,nspecial,b|Side Special:sideb:sideb,sspecial,forwardb|Up Special:upb:upb,uspecial,recovery|Down Special:downb:downb,dspecial|Grab:grab:grab,standinggrab|Dash Grab:grab:dashgrab|Pivot Grab:grab:pivotgrab|Pummel:pummel:pummel|Forward Throw:fthrow:fthrow|Back Throw:bthrow:bthrow,backwardthrow|Up Throw:uthrow:uthrow|Down Throw:dthrow:dthrow|Ledge Attack:ledge:ledgeattack|Getup Attack:getup:getupattack,getup`.split('|').map(s=>{const[n,g,a]=s.split(':');return{n,g,k:[norm(n),...a.split(',')]}});
/* Move names. Plain function declarations: page.html also stringifies them into the UFD console builder (SNIP). */
function norm(s){return String(s||'').toLowerCase().replace(/&/g,'and').replace(/[^a-z0-9]/g,'')}
function moveOf(s){const k=norm(s);if(!k)return null;for(const m of MOVES)if(m.k.includes(k))return m;return null}
function moveLoose(s){const k=norm(s);let best=null,bl=0;for(const m of MOVES)for(const a of m.k)if(a.length>1&&k.startsWith(a)&&a.length>bl){best=m;bl=a.length}return best}
function parseMoveName(t){const par=(t.match(/\(([^)]+)\)/)||[])[1],slot=t.replace(/\([^)]*\)/g,'').trim(),m=moveOf(slot)||moveLoose(slot);return{move:m?m.n:slot,alts:par?[par.trim()]:[]}}
/* Which moves of a UFD character page go in a pack: one per slot (tilts, dash attack, smashes, aerials, specials),
   the first GIF in page order. PNG info cards, grabs/throws, dodges and misc are skipped.
   entries: [{cat, name, srcs}] read from the page (DOM in the browser, HTML in scripts/build-pack.mjs). */
function pickUfdMoves(entries,max){
  const SLOTS=['ftilt','utilt','dtilt','dashattack','fsmash','usmash','dsmash','nair','fair','bair','uair','dair','neutralb','sideb','upb','downb'],seen=new Set(),out=[];
  for(const e of entries){
    if(/grab|throw|dodge|roll|misc/i.test(e.cat||''))continue;
    const slot=e.name.replace(/\([^)]*\)/g,'').trim(),m=moveOf(slot)||moveLoose(slot);
    if(!m||!SLOTS.includes(m.g)||seen.has(m.g))continue;
    const u=e.srcs.find(s=>/\.gif$/i.test(s.split(/[?#]/)[0]));if(!u)continue;
    seen.add(m.g);out.push({t:e.name,u,slot:m.g});if(out.length>=(max||16))break}
  return out;
}
if(typeof module==='object'&&module.exports)module.exports={MOVES,norm,moveOf,moveLoose,parseMoveName,pickUfdMoves};
