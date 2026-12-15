const $=id=>document.getElementById(id), NS="http://www.w3.org/2000/svg";
let svg=null, selected=[], mode="move", drag=null, keyCounter=0, clipboard=[], history=[], historyIndex=-1, zoom=1, panX=0;
const drawable="g,path,rect,circle,ellipse,line,polyline,polygon,text,use,image";
function labelFor(el,i){return el.id||el.getAttribute("inkscape:label")||el.getAttribute("aria-label")||`${el.tagName.toLowerCase()} ${i+1}`}
function wrappers(){return svg?[...svg.querySelectorAll(":scope [data-editor-wrapper]")]:[]}
function wrapperOf(el){return el?.closest?.("[data-editor-wrapper]")||null}

/* ===== Moldura do viewBox: dimensões visíveis e arrastáveis ===== */
function round2(n){return Math.round(n*100)/100}
function viewBoxOf(){
 if(!svg)return null;
 const raw=svg.getAttribute("viewBox");
 if(raw){const n=raw.trim().split(/[\s,]+/).map(Number);
   if(n.length===4&&n.every(isFinite)&&n[2]>0&&n[3]>0)return{x:n[0],y:n[1],w:n[2],h:n[3]}}
 return null;
}
function applyViewBox(vb){svg.setAttribute("viewBox",[round2(vb.x),round2(vb.y),round2(vb.w),round2(vb.h)].join(" "))}
function viewBoxEnsure(){
 let vb=viewBoxOf();if(vb)return vb;
 let b=null;try{b=svg.getBBox()}catch(e){b=null}
 vb=(b&&isFinite(b.width)&&b.width>0&&b.height>0)?{x:b.x,y:b.y,w:b.width,h:b.height}:{x:0,y:0,w:100,h:100};
 applyViewBox(vb);return vb;
}
function userPointAt(cx,cy){
 const m=svg?.getScreenCTM&&svg.getScreenCTM();
 if(!m)return{x:0,y:0};
 const pt=svg.createSVGPoint();pt.x=cx;pt.y=cy;
 const q=pt.matrixTransform(m.inverse());return{x:q.x,y:q.y};
}
function frameScale(){
 const m=svg?.getScreenCTM&&svg.getScreenCTM();
 return m?Math.max(Math.hypot(m.a,m.b),1e-6):1;
}
let vbDrag=null;
function refreshViewBoxOverlay(){
 if(!svg)return;
 [...svg.querySelectorAll("[data-editor-overlay]")].forEach(n=>n.remove());
 const vb=viewBoxOf();if(!vb)return;
 const s=frameScale(),g=document.createElementNS(NS,"g");
 g.setAttribute("data-editor-overlay","frame");g.setAttribute("pointer-events","none");
 const rect=document.createElementNS(NS,"rect");
 rect.setAttribute("x",vb.x);rect.setAttribute("y",vb.y);
 rect.setAttribute("width",vb.w);rect.setAttribute("height",vb.h);
 rect.setAttribute("fill","none");rect.setAttribute("stroke","#43b9ff");
 rect.setAttribute("stroke-dasharray","6 4");rect.setAttribute("vector-effect","non-scaling-stroke");
 g.appendChild(rect);
 const label=document.createElementNS(NS,"text");
 label.setAttribute("x",vb.x+8/s);label.setAttribute("y",vb.y+16/s);
 label.setAttribute("font-size",Math.max(9/s,1));label.setAttribute("fill","#9fe8ff");
 label.setAttribute("paint-order","stroke");label.setAttribute("stroke","rgba(0,18,28,.9)");
 label.setAttribute("stroke-width",3/s);
 label.textContent=`${round2(vb.w)} × ${round2(vb.h)} · viewBox ${round2(vb.x)} ${round2(vb.y)} ${round2(vb.w)} ${round2(vb.h)}`;
 g.appendChild(label);
 const kinds={nw:[vb.x,vb.y],n:[vb.x+vb.w/2,vb.y],ne:[vb.x+vb.w,vb.y],e:[vb.x+vb.w,vb.y+vb.h/2],se:[vb.x+vb.w,vb.y+vb.h],s:[vb.x+vb.w/2,vb.y+vb.h],sw:[vb.x,vb.y+vb.h],w:[vb.x,vb.y+vb.h/2],c:[vb.x+vb.w/2,vb.y+vb.h/2]};
 const cursors={nw:"nwse-resize",n:"ns-resize",ne:"nesw-resize",e:"ew-resize",se:"nwse-resize",s:"ns-resize",sw:"nesw-resize",w:"ew-resize",c:"move"};
 Object.entries(kinds).forEach(([k,[hx,hy]])=>{
   const h=document.createElementNS(NS,k==="c"?"circle":"rect"),size=8/s;
   if(k==="c"){h.setAttribute("cx",hx);h.setAttribute("cy",hy);h.setAttribute("r",Math.max(5/s,1))}
   else{h.setAttribute("x",hx-size/2);h.setAttribute("y",hy-size/2);h.setAttribute("width",size);h.setAttribute("height",size)}
   h.setAttribute("fill",k==="c"?"rgba(67,185,255,.35)":"#43b9ff");
   h.setAttribute("stroke","#0b2b3a");h.setAttribute("stroke-width",1);
   h.setAttribute("pointer-events","all");h.setAttribute("cursor",cursors[k]);
   h.addEventListener("pointerdown",e=>framePointerDown(e,k));
   g.appendChild(h);
 });
 svg.appendChild(g);
}
function framePointerDown(e,kind){
 e.stopPropagation();e.preventDefault();
 if(!svg)return;
 vbDrag={kind,start:userPointAt(e.clientX,e.clientY),vb0:viewBoxOf()};
 if(!vbDrag.vb0){vbDrag=null;return}
 e.target.setPointerCapture(e.pointerId);
 svg.style.cursor=kind==="c"?"move":"crosshair";
}
function framePointerMove(e){
 if(!vbDrag||!svg)return;
 const p=userPointAt(e.clientX,e.clientY),v0=vbDrag.vb0,k=vbDrag.kind;
 const vb={x:v0.x,y:v0.y,w:v0.w,h:v0.h};
 if(k==="c"){vb.x=v0.x+(p.x-vbDrag.start.x);vb.y=v0.y+(p.y-vbDrag.start.y)}
 else{
   if(k.includes("w")){vb.x=Math.min(p.x,v0.x+v0.w);vb.w=Math.max(1,(v0.x+v0.w)-vb.x)}
   if(k.includes("e")){vb.w=Math.max(1,p.x-v0.x)}
   if(k.includes("n")){vb.y=Math.min(p.y,v0.y+v0.h);vb.h=Math.max(1,(v0.y+v0.h)-vb.y)}
   if(k.includes("s")){vb.h=Math.max(1,p.y-v0.y)}
 }
 applyViewBox(vb);refreshViewBoxOverlay();syncDimInputs();
}
function framePointerEnd(){
 if(!vbDrag)return;
 svg.style.cursor="";vbDrag=null;saveHistory();
}
document.addEventListener("pointermove",e=>{if(vbDrag)framePointerMove(e)});
document.addEventListener("pointerup",()=>{if(vbDrag)framePointerEnd()});
document.addEventListener("pointercancel",()=>{if(vbDrag)framePointerEnd()});
function syncDimInputs(force){
 const vb=viewBoxOf(),map={vbX:"x",vbY:"y",vbW:"w",vbH:"h"};
 Object.entries(map).forEach(([id,key])=>{
   const el=$(id);if(!el)return;
   if(!force&&document.activeElement===el)return;
   el.value=vb?String(round2(vb[key])):"";
 });
}
["vbX","vbY","vbW","vbH"].forEach(id=>{
 const el=$(id);if(!el)return;
 const key={vbX:"x",vbY:"y",vbW:"w",vbH:"h"}[id];
 el.addEventListener("input",()=>{
   const vb=viewBoxOf();if(!vb)return;
   const num=parseFloat(el.value);if(!isFinite(num))return;
   const next={...vb,[key]:(key==="w"||key==="h")?Math.max(1,num):num};
   applyViewBox(next);refreshViewBoxOverlay();
 });
 el.addEventListener("change",saveHistory);
});

function loadSvg(source){
 const doc=new DOMParser().parseFromString(source,"image/svg+xml");
 if(doc.querySelector("parsererror")||doc.documentElement.tagName.toLowerCase()!=="svg"){alert("O arquivo não é um SVG válido.");return}
 svg=document.importNode(doc.documentElement,true);svg.removeAttribute("width");svg.removeAttribute("height");
 svg.style.maxWidth="none";svg.style.maxHeight="none";svg.style.width="auto";svg.style.height="auto";
 $("canvas").replaceChildren(svg);selected=[];keyCounter=0;zoom=1;panX=0;applyZoom();
 const elements=[...svg.querySelectorAll(drawable)].filter(el=>{
   if(el.closest("defs,clipPath,mask,marker,pattern,symbol"))return false;
   // Grupos de transformação já exportados pelo editor não devem ganhar outro invólucro.
   if(el.localName==="g"&&el.hasAttribute("transform")&&el.children.length===1&&el.firstElementChild.matches(drawable))return false;
   return true;
 });
 elements.forEach((el,i)=>{
   const key="part-"+(++keyCounter), wrapper=document.createElementNS(NS,"g");
   wrapper.setAttribute("data-editor-wrapper",key);el.parentNode.insertBefore(wrapper,el);wrapper.appendChild(el);
   el.setAttribute("data-editor-key",key);wrapper.dataset.tx="0";wrapper.dataset.ty="0";wrapper.dataset.angle="0";wrapper.dataset.label=labelFor(el,i);
 });
 viewBoxEnsure();refreshViewBoxOverlay();syncDimInputs(true);
 buildTree();$("export").disabled=false;history=[];historyIndex=-1;saveHistory();if(codeEnabled&&!codeDirty)syncCodeFromVisual();$("canvas").focus();
}
function directChildWrappers(node){
 return [...node.children].filter(x=>x.hasAttribute("data-editor-wrapper"));
}
function buildTree(){
 const box=$("parts");box.replaceChildren();
 function addBranch(parent,host){
   directChildWrappers(parent).forEach(w=>{
     const row=document.createElement("div");row.className="tree-node";
     const line=document.createElement("div");line.className="tree-row";line.dataset.key=w.getAttribute("data-editor-wrapper");
     const children=directChildWrappers(w.firstElementChild||w);
     const toggle=document.createElement("button");toggle.className="tree-toggle";toggle.textContent=children.length?"▾":"·";
     const name=document.createElement("button");name.className="tree-name";name.textContent=w.dataset.label||w.getAttribute("data-editor-wrapper");name.title=name.textContent;
     name.onclick=e=>select(w,e.ctrlKey||e.metaKey||e.shiftKey);
     toggle.onclick=()=>{const c=row.querySelector(":scope > .tree-children");if(!c)return;c.hidden=!c.hidden;toggle.textContent=c.hidden?"▸":"▾"};
     line.append(toggle,name);row.append(line);host.append(row);
     if(children.length){const sub=document.createElement("div");sub.className="tree-children";sub.hidden=true;toggle.textContent="▸";row.append(sub);addBranch(w.firstElementChild||w,sub)}
   });
 }
 addBranch(svg,box);
 if(!box.children.length)box.innerHTML='<p class="muted">Nenhuma parte vetorial encontrada.</p>';
 updateTreeSelection();
}
function updateTreeSelection(){
 document.querySelectorAll(".tree-row").forEach(row=>row.classList.toggle("selected",selected.some(el=>wrapperOf(el)?.getAttribute("data-editor-wrapper")===row.dataset.key)));
 $("selectedName").textContent=selected.length===0?"Nenhuma":selected.length===1?(wrapperOf(selected[0]).dataset.label||"Parte"):`${selected.length} partes selecionadas`;
 if(selected.length===1){const w=wrapperOf(selected[0]);$("angle").value=+w.dataset.angle||0;$("angleOut").textContent=(w.dataset.angle||0)+"°"}
}
function select(el,add=false){
 if(!add)selected=[];
 const i=selected.indexOf(el);if(add&&i>=0)selected.splice(i,1);else if(i<0)selected.push(el);
 svg.querySelectorAll(".editor-selected").forEach(x=>x.classList.remove("editor-selected"));selected.forEach(x=>x.classList.add("editor-selected"));updateTreeSelection();
}
function parentPoint(el,x,y){const parent=wrapperOf(el).parentElement,m=parent.getScreenCTM().inverse(),p=svg.createSVGPoint();p.x=x;p.y=y;return p.matrixTransform(m)}
function centerInParent(el){
 const w=wrapperOf(el),parent=w.parentElement,inv=parent.getCTM().inverse(),old=w.getAttribute("transform");w.removeAttribute("transform");
 const m=el.getCTM(),b=el.getBBox(),pts=[[b.x,b.y],[b.x+b.width,b.y],[b.x,b.y+b.height],[b.x+b.width,b.y+b.height]].map(([x,y])=>{const p=svg.createSVGPoint();p.x=x;p.y=y;return p.matrixTransform(m).matrixTransform(inv)});
 const c={x:(Math.min(...pts.map(p=>p.x))+Math.max(...pts.map(p=>p.x)))/2,y:(Math.min(...pts.map(p=>p.y))+Math.max(...pts.map(p=>p.y)))/2};if(old!==null)w.setAttribute("transform",old);return c;
}
function renderTransform(el){const w=wrapperOf(el),c=centerInParent(el),tx=+w.dataset.tx,ty=+w.dataset.ty,a=+w.dataset.angle;w.setAttribute("transform",`translate(${tx} ${ty}) translate(${c.x} ${c.y}) rotate(${a}) translate(${-c.x} ${-c.y})`)}
function setAngle(a){if(selected.length!==1)return;const w=wrapperOf(selected[0]);w.dataset.angle=String(Math.max(-180,Math.min(180,a)));renderTransform(selected[0]);$("angle").value=w.dataset.angle;$("angleOut").textContent=w.dataset.angle+"°"}
function setMode(m){mode=m;$("moveMode").classList.toggle("active",m==="move");$("rotateMode").classList.toggle("active",m==="rotate")}
function applyZoom(){
 if(!svg)return;
 // CSS transform permite deslocar a arte mesmo quando ela cabe inteira na viewport.
 // A matriz SVG (getScreenCTM) continua refletindo escala e deslocamento para ferramentas.
 svg.style.zoom="1";
 svg.style.transformOrigin="center center";
 svg.style.transform=`translateX(${panX}px) scale(${zoom})`;
 refreshViewBoxOverlay();
}
function historySnapshot(){
 // A moldura do viewBox é artefato do editor: sai do instantâneo e volta em seguida.
 const overlay=[...svg.querySelectorAll("[data-editor-overlay]")];
 overlay.forEach(n=>n.remove());
 const snap=JSON.stringify({h:svg.innerHTML,v:svg.getAttribute("viewBox")||""});
 overlay.forEach(n=>svg.appendChild(n));
 return snap;
}
function saveHistory(){if(!svg)return;const state=historySnapshot(); if(history[historyIndex]!==state){history=history.slice(0,historyIndex+1);history.push(state);if(history.length>80)history.shift();historyIndex=history.length-1;}if(codeEnabled&&!codeDirty)syncCodeFromVisual();}
function restoreHistory(index){if(!svg||index<0||index>=history.length)return;historyIndex=index;const snap=JSON.parse(history[index]);svg.innerHTML=snap.h;if(snap.v)svg.setAttribute("viewBox",snap.v);else svg.removeAttribute("viewBox");selected=[];buildTree();refreshViewBoxOverlay();syncDimInputs(true);$("angle").value=0;$("angleOut").textContent="0°";if(codeEnabled&&!codeDirty)syncCodeFromVisual();}
function undo(){restoreHistory(historyIndex-1)}function redo(){restoreHistory(historyIndex+1)}
function topSelectedWrappers(){return selected.map(wrapperOf).filter((w,i,a)=>w&&!a.some(other=>other!==w&&other.contains(w)))}

function sortDocumentOrder(nodes){
 return [...nodes].sort((a,b)=>{if(a===b)return 0;return a.compareDocumentPosition(b)&Node.DOCUMENT_POSITION_FOLLOWING?-1:1});
}
function changeZOrder(direction){
 if(!svg||!selected.length)return;
 const items=sortDocumentOrder(topSelectedWrappers());
 let changed=false;
 const parents=[...new Set(items.map(w=>w.parentElement))];
 parents.forEach(parent=>{
   const chosen=items.filter(w=>w.parentElement===parent);
   if(!chosen.length)return;
   const siblings=[...parent.children].filter(n=>n.hasAttribute("data-editor-wrapper"));
   const set=new Set(chosen);
   if(direction==="up") {
     siblings.forEach((node,i)=>{if(set.has(node)&&i>0&&!set.has(siblings[i-1])){parent.insertBefore(node,siblings[i-1]);changed=true;}});
   } else if(direction==="down") {
     for(let i=siblings.length-1;i>=0;i--){const node=siblings[i];if(set.has(node)&&i<siblings.length-1&&!set.has(siblings[i+1])){parent.insertBefore(siblings[i+1],node);changed=true;}}
   } else if(direction==="front") {
     const before=chosen.map(w=>w.nextSibling);
     chosen.forEach(w=>{parent.appendChild(w);});
     if(chosen.some((w,i)=>before[i]!==w.nextSibling))changed=true;
   } else if(direction==="back") {
     const firstOther=siblings.find(w=>!set.has(w));
     if(firstOther){chosen.forEach(w=>parent.insertBefore(w,firstOther));changed=true;}
   }
 });
 if(changed){buildTree();selected.forEach(el=>el.classList.add("editor-selected"));updateTreeSelection();saveHistory();}
}

function copySelection(){clipboard=topSelectedWrappers().map(w=>w.cloneNode(true))}
function pasteSelection(){
 if(!svg||!clipboard.length)return;selected=[];
 clipboard.forEach(src=>{const clone=src.cloneNode(true);assignNewKeys(clone);const parent=src.parentElement;parent.insertBefore(clone,src.nextSibling);const el=clone.querySelector("[data-editor-key]");if(el){clone.dataset.tx=String((+clone.dataset.tx||0)+20);clone.dataset.ty=String((+clone.dataset.ty||0)+20);renderTransform(el);selected.push(el)}});
 buildTree();selected.forEach(x=>x.classList.add("editor-selected"));updateTreeSelection();saveHistory();
}
function assignNewKeys(w){
 const all=[w,...w.querySelectorAll("[data-editor-wrapper]")];
 all.forEach((node,i)=>{const key="part-"+(++keyCounter);node.setAttribute("data-editor-wrapper",key);const el=node.firstElementChild;if(el)el.setAttribute("data-editor-key",key);});
}
$("moveMode").onclick=()=>setMode("move");$("rotateMode").onclick=()=>setMode("rotate");$("angle").oninput=e=>setAngle(+e.target.value);$("angle").onchange=saveHistory;
$("left").onclick=()=>selected.length===1&&setAngle(+wrapperOf(selected[0]).dataset.angle-5);$("right").onclick=()=>selected.length===1&&setAngle(+wrapperOf(selected[0]).dataset.angle+5);
$("zUp").onclick=()=>changeZOrder("up");$("zDown").onclick=()=>changeZOrder("down");$("zFront").onclick=()=>changeZOrder("front");$("zBack").onclick=()=>changeZOrder("back");
$("reset").onclick=()=>{if(!selected.length)return;topSelectedWrappers().forEach(w=>{w.dataset.tx="0";w.dataset.ty="0";w.dataset.angle="0";renderTransform(w.firstElementChild)});saveHistory();updateTreeSelection()};
$("file").onchange=e=>{const f=e.target.files[0];if(!f)return;const r=new FileReader();r.onload=()=>{loadSvg(r.result);if(codeEnabled){syncCodeFromVisual();}};r.readAsText(f)};
$("canvas").addEventListener("pointerdown",e=>{
 if(!svg)return;const el=e.target.closest("[data-editor-key]");if(!el)return;select(el,e.ctrlKey||e.metaKey||e.shiftKey);
 const targets=topSelectedWrappers().map(w=>w.firstElementChild).filter(Boolean);if(!targets.includes(el)&&targets.length===1)targets[0]&&select(targets[0]);
 const p=parentPoint(el,e.clientX,e.clientY),w=wrapperOf(el),c=centerInParent(el);
 drag={els:targets.length?targets:[el],start:p,items:targets.map(item=>{const ww=wrapperOf(item),cc=centerInParent(item);return{el:item,tx:+ww.dataset.tx,ty:+ww.dataset.ty,angle:+ww.dataset.angle,center:{x:cc.x+(+ww.dataset.tx),y:cc.y+(+ww.dataset.ty)}}}),angle:+w.dataset.angle,startAngle:Math.atan2(p.y-(c.y+(+w.dataset.ty)),p.x-(c.x+(+w.dataset.tx)))*180/Math.PI};
 $("canvas").setPointerCapture(e.pointerId);
});
$("canvas").addEventListener("pointermove",e=>{
 if(!drag)return;const p=parentPoint(drag.els[0],e.clientX,e.clientY);
 if(mode==="move"){drag.items.forEach(it=>{const w=wrapperOf(it.el);w.dataset.tx=String(it.tx+p.x-drag.start.x);w.dataset.ty=String(it.ty+p.y-drag.start.y);renderTransform(it.el)})}
 else if(drag.items.length===1){const it=drag.items[0],c=it.center,now=Math.atan2(p.y-c.y,p.x-c.x)*180/Math.PI;const w=wrapperOf(it.el);w.dataset.angle=String(it.angle+now-drag.startAngle);renderTransform(it.el)}
});
$("canvas").addEventListener("pointerup",()=>{if(drag)saveHistory();drag=null});$("canvas").addEventListener("pointercancel",()=>{if(drag)saveHistory();drag=null});
$("canvas").addEventListener("wheel",e=>{
 if(!svg)return;
 e.preventDefault();
 const canvas=$("canvas");
 // Ctrl + roda: zoom; Shift + roda: deslocamento horizontal da arte;
 // roda sem modificadores: rolagem vertical tradicional da viewport.
 if(e.ctrlKey){
   const delta=e.deltaY||e.deltaX;
   const factor=Math.exp(-delta*0.002);
   zoom=Math.max(.15,Math.min(5,zoom*factor));
   applyZoom();
 }else if(e.shiftKey){
   const delta=e.deltaY||e.deltaX;
   panX-=delta;
   applyZoom();
 }else{
   canvas.scrollTop+=e.deltaY;
 }
},{passive:false});
$("expandAll").onclick=()=>document.querySelectorAll(".tree-children").forEach(x=>{x.hidden=false;x.previousElementSibling.querySelector(".tree-toggle").textContent="▾"});
$("collapseAll").onclick=()=>document.querySelectorAll(".tree-children").forEach(x=>{x.hidden=true;x.previousElementSibling.querySelector(".tree-toggle").textContent="▸"});
document.addEventListener("keydown",e=>{
 if(!svg)return;const tag=document.activeElement?.tagName?.toLowerCase();if(["input","textarea"].includes(tag))return;
 const mod=e.ctrlKey||e.metaKey,key=e.key.toLowerCase();
 if(mod&&key==="c"){e.preventDefault();copySelection()}
 else if(mod&&key==="v"){e.preventDefault();pasteSelection()}
 else if(mod&&key==="y"){e.preventDefault();redo()}
 else if(mod&&key==="z"){e.preventDefault();undo()}
 else if(mod&&key==="a"){e.preventDefault();selected=[...svg.querySelectorAll("[data-editor-key]")];updateTreeSelection();selected.forEach(x=>x.classList.add("editor-selected"))}
 else if(e.key==="Escape"){selected=[];svg.querySelectorAll(".editor-selected").forEach(x=>x.classList.remove("editor-selected"));updateTreeSelection()}
});
function serializeSvg(){
 if(!svg)return "";
 const clone=svg.cloneNode(true);
 clone.querySelectorAll("[data-editor-overlay]").forEach(n=>n.remove());
 clone.querySelectorAll("[data-editor-wrapper]").forEach(w=>{
   const child=w.firstElementChild;
   // Sem transformação, o invólucro é redundante e pode ser removido.
   // Com transformação, o <g> precisa permanecer para preservar o resultado visual.
   if(child&&!w.hasAttribute("transform"))w.replaceWith(child);
   else {
     w.removeAttribute("data-editor-wrapper");
     ["data-tx","data-ty","data-angle","data-label"].forEach(a=>w.removeAttribute(a));
     if(child)child.removeAttribute("data-editor-key");
   }
 });
 clone.querySelectorAll("*").forEach(el=>{el.classList.remove("editor-selected");if(!el.getAttribute("class"))el.removeAttribute("class")});
 clone.querySelectorAll("[data-editor-key]").forEach(el=>el.removeAttribute("data-editor-key"));
 clone.removeAttribute("style");
 return '<?xml version="1.0" encoding="UTF-8"?>\n'+new XMLSerializer().serializeToString(clone);
}
async function exportSvg(){
 if(!svg)return;
 const data=serializeSvg(),name="personagem_editado.svg",status=$("codeStatus");
 const say=t=>{if(status)status.textContent=t};
 // Janela nativa do app (pywebview/GTK): o Python abre o diálogo "Salvar como".
 try{
   if(window.pywebview&&window.pywebview.api&&typeof window.pywebview.api.save_svg==="function"){
     const res=await window.pywebview.api.save_svg(data,name)||{};
     if(res.saved){say("Salvo em "+res.path);return}
     if(res.cancelled){say("Salvamento cancelado.");return}
     if(res.error){say("Falha ao salvar: "+res.error);return}
   }
 }catch(err){/* ponte indisponível: segue para os caminhos do navegador */}
 // Navegadores com File System Access: diálogo nativo "Salvar como".
 if(typeof window.showSaveFilePicker==="function"){
   try{
     const handle=await window.showSaveFilePicker({
       suggestedName:name,
       types:[{description:"Imagem SVG",accept:{"image/svg+xml":[".svg"]}}]
     });
     const stream=await handle.createWritable();
     await stream.write(new Blob([data],{type:"image/svg+xml"}));
     await stream.close();
     say("Arquivo salvo pelo diálogo de salvamento.");
     return;
   }catch(err){
     if(err&&err.name==="AbortError"){say("Salvamento cancelado.");return}
   }
 }
 // Último recurso: download clássico com nome sugerido.
 const blob=new Blob([data],{type:"image/svg+xml"});
 const url=URL.createObjectURL(blob),a=document.createElement("a");
 a.href=url;a.download=name;a.rel="noopener";document.body.appendChild(a);a.click();a.remove();
 setTimeout(()=>URL.revokeObjectURL(url),1000);
 say("Download iniciado como "+name+".");
}
$("export").onclick=exportSvg;

/* ===== Realce de sintaxe do painel Code (SVG + CSS embutido) ===== */
function escapeHtml(s){return s.replace(/[&<>]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;"})[c])}
function hlSpan(cls,text){return '<span class="'+cls+'">'+escapeHtml(text)+'</span>'}
const SVG_HL_RE=/(<!--[\s\S]*?-->)|(<!\[CDATA\[[\s\S]*?\]\]>)|(<![^>]*>)|(<\?[\s\S]*?\?>)|(<style\b[^>]*>[\s\S]*?<\/style\s*>)|(<\/?[A-Za-z][^<>]*\/?>)/g;
function highlightSvgCode(source){
 let out="",last=0,m;SVG_HL_RE.lastIndex=0;
 while((m=SVG_HL_RE.exec(source))){
   out+=escapeHtml(source.slice(last,m.index));
   const tok=m[0];
   if(m[1])out+=hlSpan("xml-comment",tok);
   else if(m[2])out+=hlSpan("xml-cdata",tok);
   else if(m[3])out+=hlSpan("xml-doctype",tok);
   else if(m[4])out+=hlSpan("xml-decl",tok);
   else if(m[5])out+=highlightStyleBlock(tok);
   else out+=highlightTagToken(tok);
   last=m.index+tok.length;
 }
 out+=escapeHtml(source.slice(last));return out;
}
function highlightTagToken(tag){
 let out="",p=0;
 if(tag.startsWith("</")){out+=hlSpan("xml-punct","</");p=2}
 else{out+=hlSpan("xml-punct","<");p=1}
 const nm=/^[A-Za-z][^\s/>]*/.exec(tag.slice(p));
 if(nm){out+=hlSpan("xml-tag",nm[0]);p+=nm[0].length}
 while(p<tag.length){
   const rest=tag.slice(p);
   const ws=/^\s+/.exec(rest);
   if(ws){out+=escapeHtml(ws[0]);p+=ws[0].length;continue}
   if(rest.startsWith("/>")){out+=hlSpan("xml-punct","/>");break}
   if(rest.startsWith(">")){out+=hlSpan("xml-punct",">");break}
   const nm2=/^[^\s=>/]+/.exec(rest);
   if(!nm2){out+=escapeHtml(rest[0]);p++;continue}
   out+=hlSpan("xml-attr",nm2[0]);p+=nm2[0].length;
   const eq=/^\s*=\s*/.exec(tag.slice(p));
   if(!eq)continue;
   out+=hlSpan("xml-punct",eq[0]);p+=eq[0].length;
   const seg=tag.slice(p),q=seg[0];
   if(q==='"'||q==="'"){
     const end=seg.indexOf(q,1);const val=end<0?seg:seg.slice(0,end+1);
     out+=highlightAttrValue(nm2[0],val);p+=val.length;
   }else{
     const vm=/^[^\s>]*/.exec(seg)[0];let val=vm;
     if(val.endsWith("/")&&seg.slice(val.length).startsWith(">"))val=val.slice(0,-1);
     out+=highlightAttrValue(nm2[0],val);p+=val.length;
   }
 }
 return out;
}
function highlightAttrValue(attr,val){
 if(/^style$/i.test(attr)&&/^["']/.test(val)&&val.length>2){
   const q=val[0];
   return hlSpan("xml-string",q)+highlightCssDeclarations(val.slice(1,-1))+hlSpan("xml-string",q);
 }
 return hlSpan("xml-string",val);
}
function highlightStyleBlock(tok){
 const openEnd=tok.indexOf(">")+1,closeStart=tok.toLowerCase().lastIndexOf("</style");
 if(openEnd>0&&closeStart>openEnd){
   const open=highlightTagToken(tok.slice(0,openEnd)),close=highlightTagToken(tok.slice(closeStart));
   const inner=tok.slice(openEnd,closeStart),cdStart=inner.indexOf("<![CDATA[");
   if(cdStart>=0){
     const cdEnd=inner.indexOf("]]>",cdStart);
     if(cdEnd>=0){
       return open+highlightCss(inner.slice(0,cdStart))+hlSpan("xml-cdata","<![CDATA[")+highlightCss(inner.slice(cdStart+9,cdEnd))+hlSpan("xml-cdata","]]>")+highlightCss(inner.slice(cdEnd+3))+close;
     }
   }
   return open+highlightCss(inner)+close;
 }
 return highlightTagToken(tok);
}
function highlightCssDeclarations(text){
 let out="",pos=0;
 while(pos<text.length){
   const ws=/^\s+/.exec(text.slice(pos));
   if(ws){out+=escapeHtml(ws[0]);pos+=ws[0].length;continue}
   if(text[pos]===";"){out+=hlSpan("css-punct",";");pos++;continue}
   const seg=text.slice(pos),cIdx=seg.indexOf(":"),tIdx=seg.search(/[;}]/);
   if(cIdx>0&&(tIdx<0||cIdx<tIdx)){
     const pm=/^[^\s:]+/.exec(seg)[0];
     out+=hlSpan("css-prop",pm);pos+=pm.length;
     const cm=/^\s*:\s*/.exec(text.slice(pos));
     if(cm){out+=hlSpan("css-punct",cm[0]);pos+=cm[0].length}
     let end=text.indexOf(";",pos);const brace=text.indexOf("}",pos);
     if(end<0||(brace>=0&&brace<end))end=brace<0?text.length:brace;
     out+=highlightCssValue(text.slice(pos,end));pos=end;continue;
   }
   const stop=tIdx<0?text.length:pos+tIdx;
   out+=escapeHtml(text.slice(pos,stop));pos=stop;
 }
 return out;
}
function highlightCss(css){
 let out="",pos=0,sel="";
 const stack=[];
 const inDecl=()=>stack.length>0&&stack[stack.length-1];
 while(pos<css.length){
   const ch=css[pos];
   if(ch==="/"&&css[pos+1]==="*"){let end=css.indexOf("*/",pos+2);end=end<0?css.length:end+2;out+=hlSpan("css-comment",css.slice(pos,end));pos=end;continue}
   if(ch==='"'||ch==="'"){let j=pos+1;while(j<css.length&&css[j]!==ch){if(css[j]==="\\")j++;j++}const t=css.slice(pos,Math.min(j+1,css.length));out+=hlSpan("css-string",t);pos+=t.length;continue}
   if(ch==="{"){
     const head=sel.trim();
     const nests=/^@(?:-|media|supports|document|layer|container|scope|keyframes|font-feature-values|starting-style)/i.test(head);
     stack.push(!nests);out+=hlSpan("css-punct","{");sel="";pos++;continue;
   }
   if(ch==="}"){stack.pop();out+=hlSpan("css-punct","}");sel="";pos++;continue}
   if(inDecl()){
     const ws=/^\s+/.exec(css.slice(pos));
     if(ws){out+=escapeHtml(ws[0]);pos+=ws[0].length;continue}
     if(ch===";"){out+=hlSpan("css-punct",";");pos++;continue}
     if(ch===":"){out+=hlSpan("css-punct",":");pos++;continue}
     const seg=css.slice(pos),cIdx=seg.indexOf(":"),tIdx=seg.search(/[;}]/);
     if(cIdx>0&&(tIdx<0||cIdx<tIdx)){
       const pm=/^[^\s:]+/.exec(seg)[0];
       out+=hlSpan("css-prop",pm);pos+=pm.length;
       const cm=/^\s*:\s*/.exec(css.slice(pos));
       if(cm){out+=hlSpan("css-punct",cm[0]);pos+=cm[0].length}
       let j=pos,depth=0;
       while(j<css.length){
         const c=css[j];
         if(c==='"'||c==="'"){let k=j+1;while(k<css.length&&css[k]!==c){if(css[k]==="\\")k++;k++}j=Math.min(k+1,css.length);continue}
         if(c==="(")depth++;else if(c===")")depth--;
         else if(depth<=0&&(c===";"||c==="}"))break;
         j++;
       }
       out+=highlightCssValue(css.slice(pos,j));pos=j;continue;
     }
     const stop=tIdx<0?css.length:pos+tIdx;
     out+=escapeHtml(css.slice(pos,stop));pos=stop;continue;
   }
   if(ch===";"){out+=hlSpan("css-punct",";");sel="";pos++;continue}
   let end=pos;
   while(end<css.length&&!"{};".includes(css[end])&&!(css[end]==="/"&&css[end+1]==="*"))end++;
   const piece=css.slice(pos,end);
   sel+=piece;out+=highlightSelector(piece);pos=end;
 }
 return out;
}
function highlightSelector(sel){
 let out="",last=0,m;
 const re=/(@[\w-]+)|(::[A-Za-z-]+)|(:[A-Za-z-]+(?:\([^)]*\))?)|(\.[\w-]+)|(#[\w-]+)|(\[[^\]]*\])|([A-Za-z][\w-]*)|([*+>~])/g;
 while((m=re.exec(sel))){
   out+=escapeHtml(sel.slice(last,m.index));
   const cls=m[1]?"css-at":m[2]?"css-pe":m[3]?"css-pseudo":m[4]?"css-class":m[5]?"css-id":m[6]?"css-attrs":m[7]?"css-element":m[8]?"css-comb":"css-entity";
   out+=hlSpan(cls,m[0]);last=re.lastIndex;
 }
 out+=escapeHtml(sel.slice(last));return out;
}
function highlightCssValue(val){
 let out="",last=0,m;
 const re=/("[^"]*"|'[^']*')|(#[0-9a-fA-F]{3,8}(?![\w-]))|(-?\d+(?:\.\d+)?(?:[a-zA-Z%]+)?)|([A-Za-z_-][\w-]*(?=\())|(!\s*important\b)/g;
 while((m=re.exec(val))){
   out+=hlSpan("css-keyword",val.slice(last,m.index));
   const cls=m[1]?"css-string":m[2]?"css-hex":m[3]?"css-number":m[4]?"css-func":"css-important";
   out+=hlSpan(cls,m[0]);last=re.lastIndex;
 }
 out+=hlSpan("css-keyword",val.slice(last));return out;
}
let hlPending=false;
function renderCodeHighlight(){
 const editor=$("codeEditor"),layer=$("codeHighlight");
 if(!editor||!layer)return;
 layer.innerHTML=highlightSvgCode(editor.value)+"\n";
}
function scheduleCodeHighlight(){
 if(hlPending)return;hlPending=true;
 requestAnimationFrame(()=>{hlPending=false;renderCodeHighlight()});
}
$("codeEditor").addEventListener("scroll",()=>{
 const editor=$("codeEditor"),layer=$("codeHighlight");
 if(layer){layer.scrollTop=editor.scrollTop;layer.scrollLeft=editor.scrollLeft}
});


let visualEnabled=true,codeEnabled=false,codeDirty=false,nudgePending=false,previewTimer=null;
let codeUndoStack=[],codeRedoStack=[],lastCodeSnapshot="",restoringCodeHistory=false;
function resetCodeHistory(value=$("codeEditor").value){codeUndoStack=[];codeRedoStack=[];lastCodeSnapshot=value;}
function recordCodeEdit(){
 const value=$("codeEditor").value;
 if(restoringCodeHistory||value===lastCodeSnapshot)return;
 codeUndoStack.push(lastCodeSnapshot);if(codeUndoStack.length>500)codeUndoStack.shift();
 codeRedoStack=[];lastCodeSnapshot=value;
}
function restoreCodeEdit(direction){
 const editor=$("codeEditor"),current=editor.value;
 const source=direction==="undo"?codeUndoStack:codeRedoStack,destination=direction==="undo"?codeRedoStack:codeUndoStack;
 if(!source.length)return false;
 destination.push(current);const value=source.pop();
 restoringCodeHistory=true;editor.value=value;lastCodeSnapshot=value;restoringCodeHistory=false;
 codeDirty=true;editor.dispatchEvent(new Event("input",{bubbles:true}));return true;
}
function updateViewLayout(focusCode=false){
 const main=document.querySelector("main");
 $("visualView").hidden=!visualEnabled;$("codeView").hidden=!codeEnabled;
 $("visualTab").classList.toggle("active",visualEnabled);$("codeTab").classList.toggle("active",codeEnabled);
 $("visualTab").setAttribute("aria-pressed",String(visualEnabled));$("codeTab").setAttribute("aria-pressed",String(codeEnabled));
 main.classList.toggle("split-view",visualEnabled&&codeEnabled);main.classList.toggle("single-view",visualEnabled!==codeEnabled);
 if(focusCode&&codeEnabled)$("codeEditor").focus();
}
function syncCodeFromVisual(){
 if(!svg)return;
 const value=serializeSvg(),editor=$("codeEditor");
 if(editor.value!==value){editor.value=value;resetCodeHistory(value);}
 $("codeStatus").textContent="Código SVG sincronizado com o visual.";$("codeError").textContent="";codeDirty=false;
 scheduleCodeHighlight();
}
function setView(view){
 const enabling=view==="visual"? !visualEnabled : !codeEnabled;
 if(!enabling){
   // Não permitir que os dois painéis sejam desligados ao mesmo tempo.
   if(view==="visual"&&!codeEnabled||view==="code"&&!visualEnabled)return;
   if(view==="visual"&&codeEnabled&&codeDirty&&!applyCode())return;
   if(view==="code"&&visualEnabled&&codeDirty&&!applyCode())return;
   if(view==="visual")visualEnabled=false;else codeEnabled=false;
 }else{
   if(view==="visual")visualEnabled=true;else{
     codeEnabled=true;
     if(!codeDirty)syncCodeFromVisual();
   }
 }
 updateViewLayout(view==="code"&&codeEnabled&&!(visualEnabled&&codeEnabled));
 if(visualEnabled&&view==="visual"&&!(visualEnabled&&codeEnabled))$("canvas").focus();
}
function applyCode(){
 const source=$("codeEditor").value;
 if(!source.trim()){ $("codeError").textContent="Cole ou escreva um documento SVG antes de aplicar.";return false; }
 const doc=new DOMParser().parseFromString(source,"image/svg+xml");
 const err=doc.querySelector("parsererror");
 if(err||doc.documentElement?.localName!=="svg"){
   $("codeError").textContent="SVG inválido: "+(err?.textContent?.replace(/\s+/g," ").slice(0,260)||"o documento precisa ter um elemento raiz <svg>.");
   return false;
 }
 $("codeError").textContent="";loadSvg(source);$("codeStatus").textContent="Código aplicado ao visual.";codeDirty=false;resetCodeHistory(source);return true;
}
$("visualTab").onclick=()=>setView("visual");$("codeTab").onclick=()=>setView("code");$("applyCode").onclick=applyCode;
updateViewLayout();renderCodeHighlight();
$("codeEditor").addEventListener("input",()=>{
 recordCodeEdit();
 codeDirty=true;$("codeStatus").textContent="Alterações no código";
 scheduleCodeHighlight();
 if(previewTimer)clearTimeout(previewTimer);
 if(visualEnabled&&codeEnabled){
   previewTimer=setTimeout(()=>{
     const source=$("codeEditor").value,doc=new DOMParser().parseFromString(source,"image/svg+xml"),err=doc.querySelector("parsererror");
     if(err||doc.documentElement?.localName!=="svg"){$("codeStatus").textContent="Prévia aguardando um SVG válido";return;}
     const start=$("codeEditor").selectionStart,end=$("codeEditor").selectionEnd,scroll=$("codeEditor").scrollTop;
     loadSvg(source);codeDirty=false;lastCodeSnapshot=source;$("codeStatus").textContent="Prévia atualizada automaticamente";$("codeError").textContent="";
     $("codeEditor").focus();$("codeEditor").setSelectionRange(start,end);$("codeEditor").scrollTop=scroll;
   },120);
 }
});
$("codeEditor").addEventListener("keydown",e=>{
 const mod=e.ctrlKey||e.metaKey,key=e.key.toLowerCase();
 if(mod&&key==="z"){e.preventDefault();restoreCodeEdit(e.shiftKey?"redo":"undo");return;}
 if(mod&&key==="y"){e.preventDefault();restoreCodeEdit("redo");return;}
 if(mod&&key==="s"){e.preventDefault();exportSvg();return;}
 if(mod&&key==="enter"){e.preventDefault();applyCode();return;}
 if(mod&&key==="a"){e.preventDefault();e.target.select();return;}
 if(e.key==="Tab"){e.preventDefault();const a=e.target.selectionStart,b=e.target.selectionEnd;e.target.setRangeText("  ",a,b,"end");e.target.dispatchEvent(new Event("input",{bubbles:true}));}
});

function nudgeSelection(dx,dy){
 const targets=topSelectedWrappers();if(!targets.length)return false;
 targets.forEach(w=>{w.dataset.tx=String((+w.dataset.tx||0)+dx);w.dataset.ty=String((+w.dataset.ty||0)+dy);renderTransform(w.firstElementChild);});
 updateTreeSelection();return true;
}
function rotateSelection(delta){
 if(selected.length!==1)return false;const el=selected[0],w=wrapperOf(el);setAngle((+w.dataset.angle||0)+delta);return true;
}
document.addEventListener("keydown",e=>{
 if(!visualEnabled||!svg)return;
 const target=e.target,tag=target?.tagName?.toLowerCase();
 if(["input","textarea","select"].includes(tag)||target?.isContentEditable)return;
 const mod=e.ctrlKey||e.metaKey,key=e.key.toLowerCase();
 if(mod&&key==="s"){e.preventDefault();exportSvg();return;}
 if(!mod&&!e.altKey&&!e.shiftKey&&key==="m"){setMode("move");e.preventDefault();return;}
 if(!mod&&!e.altKey&&!e.shiftKey&&key==="r"){setMode("rotate");e.preventDefault();return;}
 if(!mod&&!e.altKey&&(key==="["||key==="]")&&selected.length){
   e.preventDefault();changeZOrder(key==="]"?(e.shiftKey?"front":"up"):(e.shiftKey?"back":"down"));return;
 }
 if(["arrowleft","arrowright","arrowup","arrowdown"].includes(key)&&selected.length){
   e.preventDefault();
   if(e.altKey){const step=e.shiftKey?5:1;if(key==="arrowleft")rotateSelection(-step);if(key==="arrowright")rotateSelection(step);}
   else {const step=e.shiftKey?10:1;let dx=0,dy=0;if(key==="arrowleft")dx=-step;if(key==="arrowright")dx=step;if(key==="arrowup")dy=-step;if(key==="arrowdown")dy=step;nudgeSelection(dx,dy);}
   nudgePending=true;return;
 }
});
document.addEventListener("keyup",e=>{if(nudgePending&&["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"].includes(e.key)){saveHistory();nudgePending=false;}});
