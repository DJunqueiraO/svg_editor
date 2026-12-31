const $=id=>document.getElementById(id), NS="http://www.w3.org/2000/svg";
let svg=null, selected=[], mode="move", drag=null, marqueeDrag=null, treeSelectionAnchor=null, keyCounter=0, clipboard=[], history=[], historyIndex=-1, zoom=1, panX=0;
let toolsEnabled=false;
let svgAnimationsStopped=false;
let currentSaveName="edited_artwork.svg";
let currentSvgSourcePath="";
let historyBytes=0,codeUndoBytes=0,codeRedoBytes=0;
let roundTransformNumbers=false,roundTransformNumbersChangedByUser=false,roundTransformNumbersPreferenceLoaded=false,roundTransformNumbersPersistenceQueue=Promise.resolve();
let integerNumbers=false,integerNumbersChangedByUser=false,integerNumbersPreferenceLoaded=false,integerNumbersPersistenceQueue=Promise.resolve();
const drawable="g,path,rect,circle,ellipse,line,polyline,polygon,text,use,image";
const MAX_HISTORY_BYTES=32*1024*1024,MAX_TREE_ROWS=200,MAX_HIGHLIGHT_CHARS=250000,MAX_HIGHLIGHT_LINES=5000;
function svgFilenameFor(fileName){
 if(/\.svg$/i.test(fileName))return fileName;
 const stem=fileName.replace(/\.[^.]+$/,"");
 return `${stem||"edited_artwork"}.svg`;
}
function labelFor(el,i){return el.id||el.getAttribute("inkscape:label")||el.getAttribute("aria-label")||`${el.tagName.toLowerCase()} ${i+1}`}
function isEditorExternalVisual(element){return !!element?.closest?.("[data-editor-external-visual]")}
function editorElements(root,selector){return[...(root?.querySelectorAll(selector)||[])].filter(element=>!isEditorExternalVisual(element))}
function externalVisualHost(target){
 const visual=target?.closest?.("[data-editor-external-visual]");
 let host=null;
 for(let node=visual?.parentElement;node&&node!==svg;node=node.parentElement){
   if(node.hasAttribute("data-editor-external-href")&&!isEditorExternalVisual(node))host=node;
 }
 return host;
}
function wrappers(){return editorElements(svg,":scope [data-editor-wrapper]")}
function wrapperOf(el){return el?.closest?.("[data-editor-wrapper]")||null}
function editorBBox(element){
 const overlays=[...(element.matches?.("[data-editor-external-visual]")?[element]:[]),...element.querySelectorAll("[data-editor-external-visual]")];
 const styles=overlays.map(overlay=>overlay.getAttribute("style"));
 try{
   overlays.forEach(overlay=>overlay.style.display="none");
   return element.getBBox();
 }finally{
   overlays.forEach((overlay,index)=>{
     if(styles[index]===null)overlay.removeAttribute("style");
     else overlay.setAttribute("style",styles[index]);
   });
 }
}
function updateAnimationStopButton(){
 const button=$("stopAnimations");
 button.classList.toggle("is-enabled",!svgAnimationsStopped);
 button.classList.toggle("is-paused",svgAnimationsStopped);
 button.setAttribute("aria-pressed",String(!svgAnimationsStopped));
 button.title=svgAnimationsStopped?"Animations paused; click to resume":"Animations enabled; click to pause";
}
function applySvgAnimationStopState(root=svg){
 if(!root)return;
 if(svgAnimationsStopped)root.setAttribute("data-editor-stop-animations","");
 else root.removeAttribute("data-editor-stop-animations");
 if(svgAnimationsStopped&&typeof root.pauseAnimations==="function")root.pauseAnimations();
 else if(!svgAnimationsStopped&&typeof root.unpauseAnimations==="function")root.unpauseAnimations();
}
function toggleSvgAnimations(){
 svgAnimationsStopped=!svgAnimationsStopped;
 applySvgAnimationStopState();
 updateAnimationStopButton();
 scheduleSessionSave();
}
$("stopAnimations").addEventListener("click",toggleSvgAnimations);
updateAnimationStopButton();

/* ===== Resizable viewBox frame ===== */
function round2(n){return Math.round(n*100)/100}
function viewBoxOf(){
 if(!svg)return null;
 const raw=svg.getAttribute("viewBox");
 if(raw){const n=raw.trim().split(/[\s,]+/).map(Number);
   if(n.length===4&&n.every(isFinite)&&n[2]>0&&n[3]>0)return{x:n[0],y:n[1],w:n[2],h:n[3]}}
 return null;
}
function applyViewBox(vb){
 const normalize=integerNumbers?roundIntegerValue:round2;
 svg.setAttribute("viewBox",[normalize(vb.x),normalize(vb.y),normalize(vb.w),normalize(vb.h)].join(" "));
}
function viewBoxEnsure(){
 let vb=viewBoxOf();if(vb)return vb;
 let b=null;try{b=editorBBox(svg)}catch(e){b=null}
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
 refreshSelectionOverlay();
}
function refreshSelectionOverlay(){
 if(!svg)return;
 svg.querySelectorAll("[data-editor-selection-overlay]").forEach(overlay=>overlay.remove());
 if(!selected.length)return;
 const rootMatrix=svg.getCTM();
 if(!rootMatrix)return;
 const rootInverse=rootMatrix.inverse(),overlay=document.createElementNS(NS,"g");
 overlay.setAttribute("data-editor-selection-overlay","");
 overlay.setAttribute("aria-hidden","true");
 overlay.setAttribute("pointer-events","none");
 selected.forEach(element=>{
   try{
     const bounds=editorBBox(element),matrix=rootInverse.multiply(element.getCTM());
     const points=[
       [bounds.x,bounds.y],[bounds.x+bounds.width,bounds.y],
       [bounds.x+bounds.width,bounds.y+bounds.height],[bounds.x,bounds.y+bounds.height]
     ].map(([x,y])=>{
       const point=svg.createSVGPoint();point.x=x;point.y=y;
       const transformed=point.matrixTransform(matrix);
       return `${transformed.x},${transformed.y}`;
     }).join(" ");
     const outline=document.createElementNS(NS,"polygon");
     outline.setAttribute("points",points);
     outline.setAttribute("class","selection-outline");
     overlay.appendChild(outline);
   }catch(error){
     console.warn("Could not draw the selection highlight for an SVG element:",error);
   }
 });
 if(overlay.childElementCount)svg.appendChild(overlay);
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

function loadSvg(source,{preserveViewport=false,parsedDocument=null}={}){
 if(previewTimer){clearTimeout(previewTimer);previewTimer=null}
 const currentHost=svg?.parentElement||$("canvas");
 const viewport=preserveViewport?{
   zoom,panX,scrollTop:currentHost.scrollTop,scrollLeft:currentHost.scrollLeft
 }:null;
 const doc=parsedDocument||new DOMParser().parseFromString(source,"image/svg+xml");
 if(doc.documentElement?.localName==="parsererror"||doc.documentElement?.localName!=="svg"){alert("The file is not a valid SVG.");return false}
 svg=document.adoptNode(doc.documentElement);svg.removeAttribute("width");svg.removeAttribute("height");
 if(svg.querySelector("[data-editor-external-content]"))restoreExternalSvgReferences(svg);
 if(roundTransformNumbers)roundSvgTransformAttributes(svg);
 resetAnimatorState(true);
 svg.style.maxWidth="none";svg.style.maxHeight="none";svg.style.width="auto";svg.style.height="auto";
 selected=[];keyCounter=0;treeSelectionAnchor=null;
 if(viewport){zoom=viewport.zoom;panX=viewport.panX}
 else{zoom=1;panX=0}
 prepareDrawableElements(svg);
 $("canvas").replaceChildren(svg);
 applySvgAnimationStopState(svg);
 applyZoom();
 viewBoxEnsure();refreshViewBoxOverlay();syncDimInputs(true);
 buildTree();$("export").disabled=false;$("import").disabled=false;history=[];historyBytes=0;historyIndex=-1;saveHistory();
 $("pixelizeButton").disabled=false;$("simplifyButton").disabled=false;$("rectifyButton").disabled=false;
 if(codeEnabled&&!codeDirty)syncCodeFromVisual();
 if(builderEnabled){
   const bc=$("bldCanvas"); if(bc){ $("canvas").replaceChildren(); bc.replaceChildren(svg); refreshViewBoxOverlay(); }
 }
 if(animatorEnabled){
   $("canvas").replaceChildren();$("bldCanvas").replaceChildren();
   $("animatorCanvas").replaceChildren(svg);refreshViewBoxOverlay();
 }
 if(viewport){
   const host=builderEnabled?$("bldCanvas"):animatorEnabled?$("animatorCanvas"):$("canvas");
   host.scrollTop=viewport.scrollTop;host.scrollLeft=viewport.scrollLeft;
 }
 return true;
}
function prepareDrawableElements(root){
 const elements=[];
 editorElements(root,".pivot").forEach(el=>{
   if(!el.matches(drawable)||el.closest("defs,clipPath,mask,marker,pattern,symbol"))return;
   const currentWrapper=el.parentElement?.matches("[data-editor-wrapper]")?el.parentElement:null;
   if(currentWrapper?.firstElementChild===el)return;
   const key="part-"+(++keyCounter),wrapper=document.createElementNS(NS,"g");
   wrapper.setAttribute("data-editor-wrapper",key);el.parentNode.insertBefore(wrapper,el);wrapper.appendChild(el);
   el.setAttribute("data-editor-key",key);wrapper.dataset.tx="0";wrapper.dataset.ty="0";wrapper.dataset.angle="0";wrapper.dataset.sx="1";wrapper.dataset.sy="1";wrapper.dataset.label=labelFor(el,keyCounter);
 });
 editorElements(root,drawable).forEach(el=>{
   if(el.closest("[data-editor-wrapper]"))return;
   if(el.closest("defs,clipPath,mask,marker,pattern,symbol"))return;
   if(el.localName==="g"&&!el.hasAttribute("data-editor-external-href")&&el.hasAttribute("transform")&&el.children.length===1&&el.firstElementChild.matches(drawable))return;
   elements.push(el);
 });
 elements.forEach((el,i)=>{
   const key="part-"+(++keyCounter), wrapper=document.createElementNS(NS,"g");
   wrapper.setAttribute("data-editor-wrapper",key);el.parentNode.insertBefore(wrapper,el);wrapper.appendChild(el);
   el.setAttribute("data-editor-key",key);wrapper.dataset.tx="0";wrapper.dataset.ty="0";wrapper.dataset.angle="0";wrapper.dataset.sx="1";wrapper.dataset.sy="1";wrapper.dataset.label=labelFor(el,i);
 });
}
function imageConversionStrategy(){
 return document.querySelector('input[name="imageConversionStrategy"]:checked')?.value==="pixelized"?"pixelized":"vectorized";
}
const settingsDialog=$("settingsDialog");
$("settings").onclick=()=>settingsDialog.showModal();
let imageStrategyChangedByUser=false,imageStrategyPersistenceQueue=Promise.resolve();
try{
 const savedStrategy=localStorage.getItem("imageConversionStrategy");
 if(["vectorized","pixelized"].includes(savedStrategy)){
   document.querySelector(`input[name="imageConversionStrategy"][value="${savedStrategy}"]`).checked=true;
 }
}catch(error){
 console.warn("Could not read image conversion settings:",error);
}
function persistImageConversionStrategy(strategy){
 const write=imageStrategyPersistenceQueue.then(async()=>{
   const api=window.pywebview?.api;
   if(typeof api?.set_image_conversion_strategy!=="function")return;
   const result=await api.set_image_conversion_strategy(strategy);
   if(result?.error)throw new Error(result.error);
 });
 imageStrategyPersistenceQueue=write.catch(()=>{});
 return write;
}
function persistRoundTransformNumbers(enabled){
 const write=roundTransformNumbersPersistenceQueue.then(async()=>{
   try{localStorage.setItem("roundTransformNumbers",String(enabled))}
   catch(error){console.warn("Could not save the round numbers preference in local storage:",error)}
   const api=window.pywebview?.api;
   if(typeof api?.set_round_transform_numbers!=="function")return;
   const result=await api.set_round_transform_numbers(enabled);
   if(result?.error)throw new Error(result.error);
 });
 roundTransformNumbersPersistenceQueue=write.catch(()=>{});
 return write;
}
function persistIntegerNumbers(enabled){
 const write=integerNumbersPersistenceQueue.then(async()=>{
   try{localStorage.setItem("integerNumbers",String(enabled))}
   catch(error){console.warn("Could not save the integer setting in local storage:",error)}
   const api=window.pywebview?.api;
   if(typeof api?.set_integer_numbers!=="function")return;
   const result=await api.set_integer_numbers(enabled);
   if(result?.error)throw new Error(result.error);
 });
 integerNumbersPersistenceQueue=write.catch(()=>{});
 return write;
}
async function syncRoundTransformNumbersWithDesktop(){
 const api=window.pywebview?.api;
 if(typeof api?.get_round_transform_numbers!=="function")return;
 if(roundTransformNumbersChangedByUser){
   await persistRoundTransformNumbers(roundTransformNumbers);
   return;
 }
 const result=await api.get_round_transform_numbers();
 if(result?.error)throw new Error(result.error);
 if(typeof result?.enabled==="boolean"&&result.configured!==false){
   roundTransformNumbers=result.enabled;
   roundTransformNumbersPreferenceLoaded=true;
   $("roundTransformNumbers").checked=roundTransformNumbers;
   try{localStorage.setItem("roundTransformNumbers",String(roundTransformNumbers))}
   catch(error){console.warn("Could not save the restored round numbers preference:",error)}
 }
}
async function syncIntegerNumbersWithDesktop(){
 const api=window.pywebview?.api;
 if(typeof api?.get_integer_numbers!=="function")return;
 if(integerNumbersChangedByUser){
   await persistIntegerNumbers(integerNumbers);
   return;
 }
 const result=await api.get_integer_numbers();
 if(result?.error)throw new Error(result.error);
 if(typeof result?.enabled==="boolean"&&result.configured!==false){
   integerNumbers=result.enabled;
   integerNumbersPreferenceLoaded=true;
   $("integerNumbers").checked=integerNumbers;
   if(integerNumbers){
     roundTransformNumbers=false;
     $("roundTransformNumbers").checked=false;
   }
   try{localStorage.setItem("integerNumbers",String(integerNumbers))}
   catch(error){console.warn("Could not save the restored integer preference:",error)}
 }
}
async function syncImageConversionStrategyWithDesktop(){
 const api=window.pywebview?.api;
 if(typeof api?.get_image_conversion_strategy!=="function")return;
 if(imageStrategyChangedByUser){
   await persistImageConversionStrategy(imageConversionStrategy());
   return;
 }
 const result=await api.get_image_conversion_strategy();
 if(result?.error)throw new Error(result.error);
 if(["vectorized","pixelized"].includes(result?.strategy)){
   document.querySelector(`input[name="imageConversionStrategy"][value="${result.strategy}"]`).checked=true;
   try{localStorage.setItem("imageConversionStrategy",result.strategy)}
   catch(error){console.warn("Could not save the restored image conversion preference:",error)}
 }
}
function handleDesktopApiReady(){
 Promise.all([syncImageConversionStrategyWithDesktop(),syncRoundTransformNumbersWithDesktop(),syncIntegerNumbersWithDesktop()]).catch(error=>{
   console.warn("Could not synchronize application settings:",error);
   $("codeStatus").textContent=`Could not persist application settings: ${error.message}`;
 });
}
if(window.pywebview?.api)handleDesktopApiReady();
else window.addEventListener("pywebviewready",handleDesktopApiReady,{once:true});
document.querySelectorAll('input[name="imageConversionStrategy"]').forEach(input=>input.addEventListener("change",()=>{
 imageStrategyChangedByUser=true;
 try{localStorage.setItem("imageConversionStrategy",input.value)}
 catch(error){console.warn("Could not save image conversion settings:",error)}
 persistImageConversionStrategy(input.value).catch(error=>{
   console.warn("Could not persist image conversion settings:",error);
   $("codeStatus").textContent=`Could not persist image conversion settings: ${error.message}`;
 });
 scheduleSessionSave();
}));
$("roundTransformNumbers").addEventListener("change",event=>{
 roundTransformNumbersChangedByUser=true;
 roundTransformNumbers=event.target.checked;
 if(roundTransformNumbers){
   integerNumbers=false;
   $("integerNumbers").checked=false;
   integerNumbersChangedByUser=true;
   integerNumbersPreferenceLoaded=true;
   persistIntegerNumbers(false).catch(error=>{
     console.warn("Could not persist the integer setting:",error);
     $("codeStatus").textContent=`Could not persist Integer setting: ${error.message}`;
   });
 }
 roundTransformNumbersPreferenceLoaded=true;
 persistRoundTransformNumbers(roundTransformNumbers).catch(error=>{
   console.warn("Could not persist the round numbers preference:",error);
   $("codeStatus").textContent=`Could not persist Round numbers setting: ${error.message}`;
 });
 if(roundTransformNumbers&&svg){
   roundSvgTransformAttributes(svg);
   wrappers().forEach(wrapper=>{
     ["tx","ty","angle","sx","sy"].forEach(key=>{
       const value=Number(wrapper.dataset[key]);
       if(Number.isFinite(value)){
         const rounded=roundTransformValue(value);
         wrapper.dataset[key]=String((key==="sx"||key==="sy")?Math.max(.1,rounded):rounded);
       }
     });
     if(wrapper.firstElementChild)renderTransform(wrapper.firstElementChild);
   });
   saveHistory();
 }else scheduleSessionSave();
});
$("integerNumbers").addEventListener("change",event=>{
 integerNumbersChangedByUser=true;
 integerNumbers=event.target.checked;
 integerNumbersPreferenceLoaded=true;
 if(integerNumbers){
   roundTransformNumbers=false;
   $("roundTransformNumbers").checked=false;
   roundTransformNumbersChangedByUser=true;
   roundTransformNumbersPreferenceLoaded=true;
   persistRoundTransformNumbers(false).catch(error=>{
     console.warn("Could not persist the round numbers preference:",error);
     $("codeStatus").textContent=`Could not persist Round numbers setting: ${error.message}`;
   });
 }
 persistIntegerNumbers(integerNumbers).catch(error=>{
   console.warn("Could not persist the integer setting:",error);
   $("codeStatus").textContent=`Could not persist Integer setting: ${error.message}`;
 });
 if(integerNumbers&&svg){
   wrappers().forEach(wrapper=>{
     ["tx","ty","angle"].forEach(key=>{
       const value=Number(wrapper.dataset[key]);
       if(Number.isFinite(value))wrapper.dataset[key]=String(roundIntegerValue(value));
     });
     if(wrapper.firstElementChild)renderTransform(wrapper.firstElementChild);
   });
   refreshViewBoxOverlay();syncDimInputs(true);
   saveHistory();
 }else scheduleSessionSave();
});
function importGroupId(fileName){
 const base=fileName.replace(/\.[^.]+$/,"").replace(/[^A-Za-z0-9_.-]+/g,"_");
 let id=/^[A-Za-z_]/.test(base)?base:`import_${base||"file"}`;
 const existing=new Set(editorElements(svg,"[id]").map(el=>el.id));
 const root=id;let suffix=2;
 while(existing.has(id))id=`${root}_${suffix++}`;
 return id;
}
function importSvg(source,fileName){
 if(!svg){alert("Load an SVG before importing.");return false}
 const doc=new DOMParser().parseFromString(source,"image/svg+xml");
 if(doc.documentElement?.localName==="parsererror"||doc.documentElement?.localName!=="svg"){
   throw new Error("The file is not a valid SVG.");
 }
 svg.querySelectorAll("[data-editor-overlay]").forEach(node=>node.remove());
 const group=document.createElementNS(NS,"g");
 group.setAttribute("id",importGroupId(fileName));
 [...doc.documentElement.childNodes].forEach(node=>group.appendChild(document.adoptNode(node)));
 const wrapper=document.createElementNS(NS,"g"),key="part-"+(++keyCounter);
 wrapper.setAttribute("data-editor-wrapper",key);
 wrapper.dataset.tx="0";wrapper.dataset.ty="0";wrapper.dataset.angle="0";wrapper.dataset.sx="1";wrapper.dataset.sy="1";wrapper.dataset.label=group.id;
 group.setAttribute("data-editor-key",key);wrapper.appendChild(group);svg.appendChild(wrapper);
 selected=[];treeSelectionAnchor=null;
 buildTree();refreshViewBoxOverlay();syncDimInputs(true);saveHistory();
 if(codeEnabled&&!codeDirty)syncCodeFromVisual();
 return true;
}
function directChildWrappers(node){
 return [...node.children].filter(x=>x.hasAttribute("data-editor-wrapper")&&!isEditorExternalVisual(x));
}
function addTreeBranch(parent,host,offset=0){
 const children=directChildWrappers(parent),end=Math.min(offset+MAX_TREE_ROWS,children.length);
 children.slice(offset,end).forEach(w=>{
   const row=document.createElement("div");row.className="tree-node";
   const line=document.createElement("div");line.className="tree-row";line.dataset.key=w.getAttribute("data-editor-wrapper");line._wrapper=w;
   const hasChildren=directChildWrappers(w.firstElementChild||w).length>0;
   const toggle=document.createElement("button");toggle.className="tree-toggle";toggle.textContent=hasChildren?"▸":"·";
   const name=document.createElement("button");name.className="tree-name";name.textContent=w.dataset.label||w.getAttribute("data-editor-wrapper");name.title=name.textContent;
   name.onclick=e=>selectTreeRow(line,w,e);
   toggle.onclick=()=>{
     let branch=row.querySelector(":scope > .tree-children");
     if(!branch){branch=document.createElement("div");branch.className="tree-children";row.append(branch);addTreeBranch(w.firstElementChild||w,branch)}
     branch.hidden=!branch.hidden;toggle.textContent=branch.hidden?"▸":"▾";
   };
   line.append(toggle,name);row.append(line);host.append(row);
 });
 if(end<children.length){
   const more=document.createElement("button");more.type="button";more.className="tree-more";
   more.textContent=`Show next ${Math.min(MAX_TREE_ROWS,children.length-end)} (${children.length-end} remaining)`;
   more.onclick=()=>{more.remove();addTreeBranch(parent,host,end)};
   host.append(more);
 }
}
function buildTree(){
 const box=$("parts");box.replaceChildren();
 addTreeBranch(svg,box);
 if(!box.children.length)box.innerHTML='<p class="muted">No drawable elements found.</p>';
 updateTreeSelection();
}
function updateTreeSelection(){
 const selectedKeys=new Set(selected.map(el=>wrapperOf(el)?.getAttribute("data-editor-wrapper")));
 $("parts").querySelectorAll(".tree-row").forEach(row=>row.classList.toggle("selected",selectedKeys.has(row.dataset.key)));
 const name=selected.length===0?"None":selected.length===1?(wrapperOf(selected[0]).dataset.label||"Part"):`${selected.length} parts selected`;
 $("selectedName").textContent=name;$("bldSelectedName").textContent=name;
 const selectedWrappers=topSelectedWrappers();
 const canGroup=selectedWrappers.length>1&&selectedWrappers.every(wrapper=>wrapper.parentElement===selectedWrappers[0].parentElement);
 const canUngroup=selected.some(element=>findUngroupTarget(wrapperOf(element)));
 ["groupSelection","bldGroupSelection"].forEach(id=>$(id).disabled=!canGroup);
 ["ungroupSelection","bldUngroupSelection"].forEach(id=>$(id).disabled=!canUngroup);
 if(selected.length===1){
   const w=wrapperOf(selected[0]),angle=+w.dataset.angle||0;
   $("angle").value=angle;$("bldAngle").value=angle;
   $("angleOut").textContent=angle+"°";$("bldAngleOut").textContent=angle+"°";
 }
}
function visibleTreeRows(){
 return [...$("parts").querySelectorAll(".tree-row")].filter(row=>{
   for(let parent=row.parentElement;parent&&parent!==$("parts");parent=parent.parentElement)if(parent.hidden)return false;
   return true;
 });
}
function setSelection(elements,{flash=true}={}){
 const previous=new Set(selected);
 selected=[...new Set(elements)].filter(element=>element?.isConnected&&wrapperOf(element));
 svg?.querySelectorAll(".editor-selected").forEach(element=>element.classList.remove("editor-selected"));
 selected.forEach(element=>{element.classList.add("editor-selected");if(flash&&!previous.has(element))flashSelection(element)});
 refreshSelectionOverlay();
 updateTreeSelection();scheduleSessionSave();
}
function flashSelection(element){
 element.classList.remove("selection-flash");
 requestAnimationFrame(()=>{
   if(!element.isConnected)return;
   element.classList.add("selection-flash");
   setTimeout(()=>element.classList.remove("selection-flash"),420);
 });
}
function select(el,{additive=false,toggle=false}={}){
 if(!el)return;
 let next=additive?[...selected]:[];
 const index=next.indexOf(el);
 if(toggle&&index>=0)next.splice(index,1);
 else if(index<0)next.push(el);
 setSelection(next);
}
function selectTreeRow(row,wrapper,event){
 const element=wrapper.firstElementChild;
 if(!element)return;
 const rows=visibleTreeRows(),clicked=rows.indexOf(row);
 if(event.shiftKey&&treeSelectionAnchor){
   const anchor=rows.findIndex(item=>item.dataset.key===treeSelectionAnchor);
   if(anchor>=0&&clicked>=0){
     const range=rows.slice(Math.min(anchor,clicked),Math.max(anchor,clicked)+1).map(item=>item._wrapper.firstElementChild).filter(Boolean);
     setSelection(event.ctrlKey||event.metaKey?[...new Set([...selected,...range])]:range);
     return;
   }
 }
 treeSelectionAnchor=wrapper.getAttribute("data-editor-wrapper");
 select(element,{additive:event.shiftKey,toggle:event.ctrlKey||event.metaKey});
}
function preferredSelectionElement(target){
 const externalHost=externalVisualHost(target);
 if(externalHost)return externalHost;
 const hit=target.closest("[data-editor-key]");
 if(!hit)return null;
 if(hit.classList.contains("pivot"))return hit;
 if(hit.closest("[data-pixelized-image]"))return hit;
 for(let node=hit;node&&node!==svg;node=node.parentElement){
   if(node!==hit&&node.localName==="g"&&node.hasAttribute("data-editor-key"))return node;
 }
 return hit;
}
function preciseSelectionElement(target){
 const externalHost=externalVisualHost(target);
 if(externalHost)return externalHost;
 const element=target.closest(drawable);
 if(!element||element===svg||!svg.contains(element)||element.closest("defs,clipPath,mask,marker,pattern,symbol,[data-editor-overlay]"))return null;
 if(element.hasAttribute("data-editor-key"))return element;
 const key="part-"+(++keyCounter),wrapper=document.createElementNS(NS,"g");
 wrapper.setAttribute("data-editor-wrapper",key);
 element.parentNode.insertBefore(wrapper,element);
 wrapper.appendChild(element);
 element.setAttribute("data-editor-key",key);
 wrapper.dataset.tx="0";wrapper.dataset.ty="0";wrapper.dataset.angle="0";wrapper.dataset.sx="1";wrapper.dataset.sy="1";
 wrapper.dataset.label=labelFor(element,keyCounter);
 buildTree();
 return element;
}
function baseMatrixOf(wrapper){
 const values=wrapper?.dataset.baseTransform?.match(/matrix\(([^)]+)\)/)?.[1].trim().split(/[\s,]+/).map(Number);
 const matrix=svg.createSVGMatrix();
 if(values?.length===6&&values.every(Number.isFinite))[matrix.a,matrix.b,matrix.c,matrix.d,matrix.e,matrix.f]=values;
 return matrix;
}
function parentPoint(el,x,y){
 const wrapper=wrapperOf(el),parent=wrapper.parentElement,m=parent.getScreenCTM().inverse(),p=svg.createSVGPoint();p.x=x;p.y=y;
 return p.matrixTransform(m).matrixTransform(baseMatrixOf(wrapper).inverse());
}
function centerInParent(el){
 const w=wrapperOf(el),parent=w.parentElement,inv=parent.getCTM().inverse(),old=w.getAttribute("transform");w.removeAttribute("transform");
 const m=el.getCTM(),b=editorBBox(el),pts=[[b.x,b.y],[b.x+b.width,b.y],[b.x,b.y+b.height],[b.x+b.width,b.y+b.height]].map(([x,y])=>{const p=svg.createSVGPoint();p.x=x;p.y=y;return p.matrixTransform(m).matrixTransform(inv)});
 const c={x:(Math.min(...pts.map(p=>p.x))+Math.max(...pts.map(p=>p.x)))/2,y:(Math.min(...pts.map(p=>p.y))+Math.max(...pts.map(p=>p.y)))/2};if(old!==null)w.setAttribute("transform",old);return c;
}
function roundIntegerValue(value){const rounded=Math.round(value);return Object.is(rounded,-0)?0:rounded}
function roundTransformValue(value){const rounded=Math.round(value*10)/10;return Object.is(rounded,-0)?0:rounded}
function formatTransformValue(value){
 if(integerNumbers)return String(roundIntegerValue(value));
 return roundTransformNumbers?roundTransformValue(value).toFixed(1):String(value);
}
function formatTransformCenter(value){
 return roundTransformNumbers?roundTransformValue(value).toFixed(1):String(value);
}
function formatScaleValue(value){return integerNumbers?String(value):formatTransformValue(value)}
function renderTransform(el){const w=wrapperOf(el),c=centerInParent(el),tx=+w.dataset.tx,ty=+w.dataset.ty,a=+w.dataset.angle,sx=+w.dataset.sx||1,sy=+w.dataset.sy||1,base=w.dataset.baseTransform||"";w.setAttribute("transform",`${base} translate(${formatTransformValue(tx)} ${formatTransformValue(ty)}) translate(${formatTransformCenter(c.x)} ${formatTransformCenter(c.y)}) rotate(${formatTransformValue(a)}) scale(${formatScaleValue(sx)} ${formatScaleValue(sy)}) translate(${formatTransformCenter(-c.x)} ${formatTransformCenter(-c.y)})`.trim());refreshSelectionOverlay()}
function normalizeTransformValue(value,min=-Infinity){
 if(integerNumbers)return Math.max(min,roundIntegerValue(value));
 return roundTransformNumbers?Math.max(min,roundTransformValue(value)):value;
}
function roundSvgTransformAttributes(root){
 const numberPattern=/[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/g;
 const elements=[...(root.matches?.("[transform]")?[root]:[]),...editorElements(root,"[transform]")];
 elements.forEach(element=>{
   const value=element.getAttribute("transform");
   element.setAttribute("transform",value.replace(numberPattern,number=>roundTransformValue(Number(number)).toFixed(1)));
 });
}
function setAngle(a){
 if(selected.length!==1)return;
 const w=wrapperOf(selected[0]),value=String(normalizeTransformValue(Math.max(-180,Math.min(180,a))));
 w.dataset.angle=value;renderTransform(selected[0]);
 ["angle","bldAngle"].forEach(id=>{const input=$(id);if(input)input.value=value});
 ["angleOut","bldAngleOut"].forEach(id=>{const output=$(id);if(output)output.textContent=value+"°"});
}
function setMode(m){
 mode=m;
 [["moveMode","move"],["rotateMode","rotate"],["bldMoveMode","move"],["bldRotateMode","rotate"],["bldResizeMode","resize"]].forEach(([id,tool])=>{
   const button=$(id),active=tool===mode;
   button.classList.toggle("active",active);button.setAttribute("aria-pressed",String(active));
 });
 if(svg)svg.style.cursor=mode==="resize"?"nwse-resize":mode==="rotate"?"crosshair":"grab";
 scheduleSessionSave();
}
function applyZoom(){
 if(!svg)return;
 // CSS transform permite deslocar a arte mesmo quando ela cabe inteira na viewport.
 // The SVG matrix (getScreenCTM) continues to reflect scale and translation for tools.
 svg.style.zoom="1";
 svg.style.transformOrigin="center center";
 svg.style.transform=`translateX(${panX}px) scale(${zoom})`;
 refreshViewBoxOverlay();
}
function historySnapshot(){
 const clone=svg.cloneNode(true);
 clone.querySelectorAll("[data-editor-overlay],[data-editor-selection-overlay],[data-editor-animator-overlay],.editor-selected,.selection-flash").forEach(node=>{
   if(node.hasAttribute("data-editor-overlay")||node.hasAttribute("data-editor-selection-overlay")||node.hasAttribute("data-editor-animator-overlay"))node.remove();
   else{
     node.classList.remove("editor-selected","selection-flash");
     if(!node.getAttribute("class"))node.removeAttribute("class");
   }
 });
 return JSON.stringify({h:new XMLSerializer().serializeToString(clone),v:svg.getAttribute("viewBox")||""});
}
function saveHistory(){
 if(!svg)return;
 const state=historySnapshot();
 if(history[historyIndex]!==state){
   history=history.slice(0,historyIndex+1);
   historyBytes=history.reduce((total,snapshot)=>total+snapshot.length*2,0);
   history.push(state);historyBytes+=state.length*2;
   while(history.length>1&&(history.length>80||historyBytes>MAX_HISTORY_BYTES))historyBytes-=history.shift().length*2;
   historyIndex=history.length-1;
 }
 if(codeEnabled&&!codeDirty)syncCodeFromVisual();
 scheduleSessionSave();
}
function restoreHistory(index){
 if(!svg||index<0||index>=history.length)return;
 const snap=JSON.parse(history[index]),doc=new DOMParser().parseFromString(snap.h,"image/svg+xml");
 if(doc.documentElement?.localName!=="svg"||doc.documentElement.namespaceURI!==NS){
   throw new Error("Could not restore the SVG history snapshot.");
 }
 historyIndex=index;
 svg.replaceChildren(...[...doc.documentElement.childNodes].map(node=>document.adoptNode(node)));
 if(snap.v)svg.setAttribute("viewBox",snap.v);else svg.removeAttribute("viewBox");
 selected=[];treeSelectionAnchor=null;buildTree();refreshViewBoxOverlay();syncDimInputs(true);$("angle").value=0;$("angleOut").textContent="0°";
 if(codeEnabled&&!codeDirty)syncCodeFromVisual();
}
function undo(){restoreHistory(historyIndex-1)}function redo(){restoreHistory(historyIndex+1)}
function topSelectedWrappers(){
 const chosen=new Set(selected.map(wrapperOf).filter(Boolean));
 return [...chosen].filter(wrapper=>{
   for(let parent=wrapper.parentElement;parent&&parent!==svg;parent=parent.parentElement){
     if(parent.hasAttribute("data-editor-wrapper")&&chosen.has(parent))return false;
   }
   return true;
 });
}
function deleteSelection(){
 if(!svg||!selected.length)return false;
 const items=topSelectedWrappers();
 if(!items.length)return false;
 items.forEach(wrapper=>wrapper.remove());
 selected=[];treeSelectionAnchor=null;
 refreshSelectionOverlay();buildTree();updateTreeSelection();saveHistory();
 return true;
}
function reportStructureAction(message){
 const status=$("bldStatus");
 if(status)status.textContent=message;
}
function groupSelection(){
 if(!svg)return false;
 const items=sortDocumentOrder(topSelectedWrappers());
 if(items.length<2||!items.every(wrapper=>wrapper.parentElement===items[0].parentElement)){
   reportStructureAction("Group requires at least two selected parts with the same parent.");
   return false;
 }
 const parent=items[0].parentElement,groupWrapper=document.createElementNS(NS,"g"),group=document.createElementNS(NS,"g"),key="part-"+(++keyCounter);
 groupWrapper.setAttribute("data-editor-wrapper",key);
 groupWrapper.dataset.tx="0";groupWrapper.dataset.ty="0";groupWrapper.dataset.angle="0";groupWrapper.dataset.sx="1";groupWrapper.dataset.sy="1";groupWrapper.dataset.label="Group";
 group.setAttribute("data-editor-key",key);
 groupWrapper.appendChild(group);parent.insertBefore(groupWrapper,items[0]);group.append(...items);
 treeSelectionAnchor=null;setSelection([group]);buildTree();saveHistory();
 return true;
}
function findUngroupTarget(wrapper){
 for(let candidate=wrapper;candidate&&candidate!==svg;candidate=candidate.parentElement?.closest?.("[data-editor-wrapper]")){
   const group=candidate.firstElementChild;
   if(group?.localName==="g"&&directChildWrappers(group).length)return candidate;
 }
 return null;
}
function matrixString(matrix){
 return `matrix(${[matrix.a,matrix.b,matrix.c,matrix.d,matrix.e,matrix.f].map(value=>Math.round(value*1e9)/1e9).join(" ")})`;
}
function ungroupSelection(){
 if(!svg)return false;
 const groups=[...new Set(selected.map(element=>findUngroupTarget(wrapperOf(element))).filter(Boolean))]
   .filter((group,index,all)=>!all.some(other=>other!==group&&other.contains(group)));
 if(!groups.length)return false;
 const ungrouped=[];
 groups.forEach(wrapper=>{
   const group=wrapper.firstElementChild,parent=wrapper.parentElement;
   if(!parent||!group)return;
   const parentMatrix=parent.getCTM(),groupMatrix=group.getCTM();
   if(!parentMatrix||!groupMatrix)return;
   const groupToParent=parentMatrix.inverse().multiply(groupMatrix);
   const children=directChildWrappers(group);
   children.forEach(child=>{
     const combined=groupToParent.multiply(baseMatrixOf(child));
     child.dataset.baseTransform=matrixString(combined);
     renderTransform(child.firstElementChild);
     parent.insertBefore(child,wrapper);
     ungrouped.push(child.firstElementChild);
   });
   wrapper.remove();
 });
 if(!ungrouped.length)return false;
 treeSelectionAnchor=null;setSelection(ungrouped);buildTree();saveHistory();
 return true;
}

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

function copySelection(){
 const copiedGroups=new Map();
 topSelectedWrappers().forEach(wrapper=>{
   let container=wrapper;
   while(container.parentElement&&container.parentElement!==svg)container=container.parentElement;
   let item=copiedGroups.get(container);
   if(!item){
     item={node:container.cloneNode(true),source:container,selectedKeys:[]};
     copiedGroups.set(container,item);
   }
   const key=wrapper.firstElementChild?.getAttribute("data-editor-key");
   if(key)item.selectedKeys.push(key);
 });
 clipboard=[...copiedGroups.values()];
}
function makeCloneIdsUnique(root){
 const existing=new Set(editorElements(svg,"[id]").map(element=>element.id));
 const replacements=new Map();
 [...(root.matches("[id]")&&!isEditorExternalVisual(root)?[root]:[]),...editorElements(root,"[id]")].forEach(element=>{
   const oldId=element.id;
   if(!oldId)return;
   let nextId=oldId,suffix=2;
   while(existing.has(nextId))nextId=`${oldId}_${suffix++}`;
   existing.add(nextId);
   if(nextId!==oldId){element.id=nextId;replacements.set(oldId,nextId)}
 });
 if(!replacements.size)return;
 const nodes=[root,...editorElements(root,"*")];
 nodes.forEach(element=>[...element.attributes].forEach(attribute=>{
   let value=attribute.value;
   if(value.startsWith("#")&&replacements.has(value.slice(1)))value="#"+replacements.get(value.slice(1));
   value=value.replace(/url\(#([^)]+)\)/g,(match,id)=>replacements.has(id)?`url(#${replacements.get(id)})`:match);
   if(["aria-labelledby","aria-describedby"].includes(attribute.name)){
     value=value.split(/\s+/).map(id=>replacements.get(id)||id).join(" ");
   }
   if(value!==attribute.value)element.setAttribute(attribute.name,value);
 }));
}
function pasteSelection(){
 if(!svg||!clipboard.length)return;
 selected=[];treeSelectionAnchor=null;
 clipboard.forEach(({node,source,selectedKeys})=>{
   const clone=node.cloneNode(true);
   clone.querySelectorAll(".editor-selected").forEach(element=>element.classList.remove("editor-selected"));
   const selectedClones=selectedKeys.map(key=>editorElements(clone,"[data-editor-key]").find(element=>element.getAttribute("data-editor-key")===key)).filter(Boolean);
   makeCloneIdsUnique(clone);
   assignNewKeys(clone);
   svg.insertBefore(clone,source?.parentElement===svg?source.nextSibling:null);
   selected.push(...selectedClones);
 });
 buildTree();selected.forEach(x=>x.classList.add("editor-selected"));refreshSelectionOverlay();updateTreeSelection();saveHistory();
}
function assignNewKeys(w){
 const all=[w,...w.querySelectorAll("[data-editor-wrapper]")];
 all.forEach((node,i)=>{const key="part-"+(++keyCounter);node.setAttribute("data-editor-wrapper",key);const el=node.firstElementChild;if(el)el.setAttribute("data-editor-key",key);});
}
$("moveMode").onclick=()=>setMode("move");$("rotateMode").onclick=()=>setMode("rotate");
$("bldMoveMode").onclick=()=>setMode("move");$("bldRotateMode").onclick=()=>setMode("rotate");$("bldResizeMode").onclick=()=>setMode("resize");
$("groupSelection").onclick=groupSelection;$("bldGroupSelection").onclick=groupSelection;
$("ungroupSelection").onclick=ungroupSelection;$("bldUngroupSelection").onclick=ungroupSelection;
$("angle").oninput=e=>setAngle(+e.target.value);$("angle").onchange=saveHistory;
$("bldAngle").oninput=e=>setAngle(+e.target.value);$("bldAngle").onchange=saveHistory;
$("left").onclick=()=>selected.length===1&&setAngle(+wrapperOf(selected[0]).dataset.angle-5);$("right").onclick=()=>selected.length===1&&setAngle(+wrapperOf(selected[0]).dataset.angle+5);
$("bldLeft").onclick=()=>selected.length===1&&setAngle(+wrapperOf(selected[0]).dataset.angle-5);$("bldRight").onclick=()=>selected.length===1&&setAngle(+wrapperOf(selected[0]).dataset.angle+5);
$("zUp").onclick=()=>changeZOrder("up");$("zDown").onclick=()=>changeZOrder("down");$("zFront").onclick=()=>changeZOrder("front");$("zBack").onclick=()=>changeZOrder("back");
function resetSelectionTransforms(){
 if(!selected.length)return;
 topSelectedWrappers().forEach(w=>{w.dataset.tx="0";w.dataset.ty="0";w.dataset.angle="0";w.dataset.sx="1";w.dataset.sy="1";renderTransform(w.firstElementChild)});
 saveHistory();updateTreeSelection();
}
$("reset").onclick=resetSelectionTransforms;$("bldReset").onclick=resetSelectionTransforms;
async function importSelectedFile(f,imageMode="vectorized"){
 const extension=f.name.split(".").pop().toLowerCase();
 if(extension==="svg"||f.type==="image/svg+xml"){
   const result=await inlineSvgGroupReferences(await f.text(),f.sourcePath||"");
   return importSvg(result.source,f.name);
 }
 if(!["png","jpg","jpeg","webp","bmp","tif","tiff"].includes(extension)){
   throw new Error("Select an SVG or a PNG, JPEG, WebP, BMP, or TIFF image.");
 }
 if(!window.pywebview?.api||typeof window.pywebview.api.vectorize_image!=="function"){
   throw new Error("Image-to-SVG conversion requires the desktop app. Launch it with ./executar.sh.");
 }
 const dataUrl=await new Promise((resolve,reject)=>{
   const reader=new FileReader();
   reader.onload=()=>resolve(reader.result);
   reader.onerror=()=>reject(reader.error||new Error("Failed to read the selected file."));
   reader.readAsDataURL(f);
 });
 const imageData=String(dataUrl).split(",")[1];
 if(!imageData)throw new Error("Could not read the selected image data.");
 const result=await window.pywebview.api.vectorize_image(imageData,f.name,imageMode);
 if(!result?.svg)throw new Error(result?.error||"The converter did not return an SVG.");
 return importSvg(result.svg,f.name);
}
async function handleSelectedFile(e,importOnly,imageMode="vectorized"){
 const files=[...e.target.files];if(!files.length)return;
 try{
   if(importOnly){
     if(!svg){alert("Load an SVG before importing.");return}
     if(codeEnabled&&codeDirty&&!(await applyCode()))return;
     let imported=0;const failures=[];
     for(const file of files){
       try{
         if(await importSelectedFile(file,imageMode))imported++;
       }catch(error){
         failures.push(`${file.name}: ${error?.message||String(error)}`);
       }
     }
     if(imported)$("codeStatus").textContent=`${imported} file(s) imported into the current SVG.`;
     if(failures.length)alert("Could not import:\n"+failures.join("\n"));
     return;
   }
   const f=files[0];
   const extension=f.name.split(".").pop().toLowerCase();
   if(extension==="svg"||f.type==="image/svg+xml"){
     const originalSource=await f.text(),result=await inlineSvgGroupReferences(originalSource,f.sourcePath||"");
     if(loadSvg(result.source)){
       currentSvgSourcePath=f.sourcePath||"";
       currentSaveName=svgFilenameFor(f.name);
       if(result.changed)showOriginalCodeSource(originalSource);
     }
     if(codeEnabled&&!codeDirty&&!result.changed)syncCodeFromVisual();
     return;
   }
   if(!["png","jpg","jpeg","webp","bmp","tif","tiff"].includes(extension)){
     alert("Select an SVG or a PNG, JPEG, WebP, BMP, or TIFF image.");
     return;
   }
   if(!window.pywebview?.api||typeof window.pywebview.api.vectorize_image!=="function"){
     alert("Image-to-SVG conversion requires the desktop app. Launch it with ./executar.sh.");
     return;
   }
   $("codeStatus").textContent=imageMode==="pixelized"?"Pixelizing image...":"Vectorizing image...";
   const dataUrl=await new Promise((resolve,reject)=>{
     const reader=new FileReader();
     reader.onload=()=>resolve(reader.result);
     reader.onerror=()=>reject(reader.error||new Error("Failed to read the selected file."));
     reader.readAsDataURL(f);
   });
   const imageData=String(dataUrl).split(",")[1];
   if(!imageData)throw new Error("Could not read the selected image data.");
   const result=await window.pywebview.api.vectorize_image(imageData,f.name,imageMode);
   if(!result?.svg)throw new Error(result?.error||"The converter did not return an SVG.");
   if(loadSvg(result.svg)){
     currentSvgSourcePath="";
     currentSaveName=svgFilenameFor(f.name);
   }
   if(codeEnabled&&!codeDirty)syncCodeFromVisual();
   $("codeStatus").textContent=imageMode==="pixelized"?"Image converted to pixel-aligned SVG.":"Image converted to vector SVG.";
 }catch(error){
   const message=error?.message||String(error);
   $("codeStatus").textContent="Failed to load or convert the image.";
   alert(message);
 }finally{
   e.target.value="";
 }
}
$("file").onchange=e=>handleSelectedFile(e,false,imageConversionStrategy());
function nativeFileFromEntry(entry){
 const binary=atob(entry.data),bytes=new Uint8Array(binary.length);
 for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
 const extension=entry.name.split(".").pop().toLowerCase();
 const types={svg:"image/svg+xml",png:"image/png",jpg:"image/jpeg",jpeg:"image/jpeg",webp:"image/webp",bmp:"image/bmp",tif:"image/tiff",tiff:"image/tiff"};
 const file=new File([bytes],entry.name,{type:types[extension]||"application/octet-stream"});
 file.sourcePath=entry.path||"";
 return file;
}
async function inlineSvgGroupReferences(source,sourcePath,ancestry=null,depth=0){
 const parsed=new DOMParser().parseFromString(source,"image/svg+xml");
 if(parsed.documentElement?.localName==="parsererror"||parsed.documentElement?.localName!=="svg"){
   throw new Error("The file is not a valid SVG.");
 }
 if(depth>32)throw new Error("SVG references exceed the 32-file nesting limit.");
 const api=window.pywebview?.api,root=parsed.documentElement,visited=ancestry||new Set(sourcePath?[sourcePath]:[]);
 let changed=false;
 for(const styles of [...root.querySelectorAll("styles,style")]){
   const originalTag=styles.localName;
   let stylesheet=styles;
   if(originalTag==="styles"){
     stylesheet=parsed.createElementNS(NS,"style");
     [...styles.attributes].forEach(attribute=>stylesheet.setAttributeNS(attribute.namespaceURI,attribute.name,attribute.value));
     while(styles.firstChild)stylesheet.appendChild(styles.firstChild);
     styles.replaceWith(stylesheet);
   }
   const originalCss=stylesheet.textContent;
   const replacements=[];
   const rules=/([^{}]+)\{([^{}]*)\}/g;
   let rule;
   while((rule=rules.exec(originalCss))){
     const ids=rule[1].split(",").map(selector=>/^\s*#([A-Za-z_][\w.-]*)\s*$/.exec(selector)?.[1]).filter(Boolean);
     const groups=ids.flatMap(id=>[...root.querySelectorAll("g[id]")].filter(group=>group.id===id));
     if(!groups.length)continue;
     const declarations=/(\bbackground-image\s*:\s*)([^;}]*)(;?)/gi;
     let declaration;
     while((declaration=declarations.exec(rule[2]))){
       const urls=/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*?))\s*\)/gi;
       let url;
       while((url=urls.exec(declaration[2]))){
         const href=(url[1]??url[2]??url[3]??"").trim();
         if(!href||/^(?:#|\/\/|[a-z][a-z\d+.-]*:)/i.test(href)||!/\.svg$/i.test(href.split(/[?#]/,1)[0]))continue;
         const targets=groups.filter(group=>!group.hasAttribute("href")&&!group.hasAttributeNS("http://www.w3.org/1999/xlink","href"));
         if(!targets.length)continue;
         targets.forEach(group=>{
           group.setAttribute("href",href);
           group.setAttribute("data-editor-background-image-href","");
         });
         replacements.push({
           start:rule.index+rule[1].length+declaration.index+declaration[1].length+url.index,
           end:rule.index+rule[1].length+declaration.index+declaration[1].length+urls.lastIndex,
           value:"none"
         });
         changed=true;
       }
     }
   }
   if(replacements.length){
     let css=originalCss;
     for(const replacement of replacements.reverse()){
       css=css.slice(0,replacement.start)+replacement.value+css.slice(replacement.end);
     }
     stylesheet.setAttribute("data-editor-original-css",originalCss);
     stylesheet.textContent=css;
   }
 }
 async function inlineReferences(svgRoot,currentPath,ancestry,depth=0){
   if(depth>32)throw new Error("SVG references exceed the 32-file nesting limit.");
   for(const group of [...svgRoot.querySelectorAll("g")]){
     if(!group.isConnected)continue;
     if(group.parentElement?.closest?.("[data-editor-external-visual]"))continue;
     const href=(group.getAttribute("href")||group.getAttributeNS("http://www.w3.org/1999/xlink","href")||"").trim();
     if(!href||href.startsWith("#"))continue;
     changed=true;
     if(typeof api?.read_svg_reference!=="function"||!currentPath){
       throw new Error(`Cannot resolve external SVG "${href}" without loading the source from the desktop file picker.`);
     }
     const result=await api.read_svg_reference(currentPath,href);
     if(result?.error)throw new Error(result.error);
     if(typeof result?.content!=="string"||typeof result.path!=="string"){
       throw new Error(`Could not read the referenced SVG "${href}".`);
     }
     if(ancestry.has(result.path))throw new Error(`Circular SVG reference detected at "${href}".`);
     const referenced=new DOMParser().parseFromString(result.content,"image/svg+xml");
     if(referenced.documentElement?.localName==="parsererror"||
        referenced.documentElement?.localName!=="svg"||referenced.documentElement.namespaceURI!==NS){
       throw new Error(`The referenced file "${href}" is not a valid SVG.`);
     }
     const nextAncestry=new Set(ancestry);nextAncestry.add(result.path);
     const nested=await inlineSvgGroupReferences(result.content,result.path,nextAncestry,depth+1);
     const expanded=new DOMParser().parseFromString(nested.source,"image/svg+xml");
     const viewBox=(referenced.documentElement.getAttribute("viewBox")||"").trim().split(/[\s,]+/).map(Number);
     let content=[...expanded.documentElement.childNodes];
     const topLevelElements=content.filter(node=>node.nodeType===1);
     const matchingRoot=topLevelElements.length===1&&topLevelElements[0].localName==="g"&&
       topLevelElements[0].getAttribute("id")===group.getAttribute("id");
     if(matchingRoot){
       const sourceGroup=topLevelElements[0];
       const duplicateBackgroundTransform=group.hasAttribute("data-editor-background-image-href")&&
         sourceGroup.hasAttribute("transform")&&
         sourceGroup.getAttribute("transform").trim()===(group.getAttribute("transform")||"").trim();
       const attributes=[...sourceGroup.attributes].filter(attribute=>
         attribute.name!=="id"&&!(duplicateBackgroundTransform&&attribute.name==="transform"));
       content=[...sourceGroup.childNodes];
       if(attributes.length){
         const wrapper=parsed.createElementNS(NS,"g");
         attributes.forEach(attribute=>wrapper.setAttributeNS(attribute.namespaceURI,attribute.name,attribute.value));
         content.forEach(node=>wrapper.appendChild(parsed.importNode(node,true)));
         content=[wrapper];
       }
     }
     const originalStyle=group.getAttribute("style");
     group.setAttribute("data-editor-external-had-style",String(originalStyle!==null));
     group.setAttribute("data-editor-external-style",originalStyle||"");
     group.setAttribute("data-editor-external-href",href);
     group.setAttribute("data-editor-external-href-attribute",
       group.hasAttribute("href")?"href":"xlink:href");
     group.removeAttribute("href");
     group.removeAttributeNS("http://www.w3.org/1999/xlink","href");
     const visual=parsed.createElementNS(NS,"g");
     visual.setAttribute("data-editor-external-visual","");
     visual.style.setProperty("visibility","visible","important");
     visual.style.setProperty("pointer-events","none","important");
     visual.setAttribute("aria-hidden","true");
     group.appendChild(visual);
     let target=visual;
     if(viewBox.length===4&&viewBox.slice(0,2).every(Number.isFinite)&&(viewBox[0]||viewBox[1])){
       target=parsed.createElementNS(NS,"g");
       target.setAttribute("transform",`translate(${-viewBox[0]} ${-viewBox[1]})`);
       visual.appendChild(target);
     }
     content.forEach(node=>target.appendChild(parsed.importNode(node,true)));
   }
 }
 await inlineReferences(root,sourcePath,visited);
 return{source:new XMLSerializer().serializeToString(root),changed};
}
function showOriginalCodeSource(source){
 const editor=$("codeEditor");
 source=source.replace(/<styles(?=[\s/>])/g,"<style").replace(/<\/styles\s*>/gi,"</style>");
 editor.value=source;codeDirty=false;resetCodeHistory(source);
 $("codeStatus").textContent="SVG source preserved; local CSS SVGs are shown in the preview.";
 $("codeError").textContent="";scheduleCodeHighlight();
}
async function openSelectedFiles(importOnly){
 const api=window.pywebview?.api;
 if(typeof api?.open_files!=="function"){
   $(importOnly?"importFile":"file").click();
   return;
 }
 try{
   const imageMode=imageConversionStrategy();
   const result=await api.open_files(importOnly?"import":"load");
   if(result?.cancelled)return;
   if(result?.error)throw new Error(result.error);
   const files=(result?.files||[]).map(nativeFileFromEntry);
   if(files.length)await handleSelectedFile({target:{files,value:""}},importOnly,imageMode);
 }catch(error){
   const message=error?.message||String(error);
   $("codeStatus").textContent="Failed to open the file picker.";
   alert(message);
 }
}
$("load").onclick=()=>openSelectedFiles(false);
$("import").onclick=()=>openSelectedFiles(true);
$("importFile").onchange=e=>handleSelectedFile(e,true,imageConversionStrategy());
function vectorInUnrotatedAxes(point,center,angle){
 const radians=-angle*Math.PI/180,dx=point.x-center.x,dy=point.y-center.y;
 return{x:dx*Math.cos(radians)-dy*Math.sin(radians),y:dx*Math.sin(radians)+dy*Math.cos(radians)};
}
function selectedElementAtHit(candidate,target){
 return selected.find(element=>element===candidate||element.contains(target))||null;
}
function startElementDrag(e,host){
 if(!svg||!host.contains(e.target)||e.button!==0)return;
 host.focus({preventScroll:true});
 const precise=e.ctrlKey||e.metaKey;
 let el=precise?preciseSelectionElement(e.target):preferredSelectionElement(e.target);
 if(!el){
   marqueeDrag={host,pointerId:e.pointerId,start:{x:e.clientX,y:e.clientY},current:{x:e.clientX,y:e.clientY},
     additive:e.shiftKey,toggle:e.ctrlKey||e.metaKey,active:false};
   e.preventDefault();
   try{host.setPointerCapture(e.pointerId)}catch(_){}
   return;
 }
 if(!precise&&!e.shiftKey&&selected.length){
   el=selectedElementAtHit(el,e.target)||el;
 }
 let deselectedWithModifier=false;
 if(precise){
   let alreadySelected=null;
   for(let node=e.target;node&&node!==svg;node=node.parentElement){
     if(selected.includes(node)){alreadySelected=node;break}
   }
   if(alreadySelected){
     setSelection(selected.filter(element=>element!==alreadySelected));
     deselectedWithModifier=true;
   }
   else select(el,{additive:true,toggle:true});
 }
 else if(e.shiftKey)select(el,{additive:true});
 else if(!selected.includes(el))select(el);
 if(deselectedWithModifier)return;
 if((builderEnabled||visualEnabled)&&codeEnabled&&selected.includes(el))navigateCodeToElement(el);
 const items=topSelectedWrappers().map(wrapper=>{
   const element=wrapper.firstElementChild;
   if(!element)return null;
   const center=centerInParent(element),bounds=editorBBox(element);
   return{
     el:element,tx:+wrapper.dataset.tx||0,ty:+wrapper.dataset.ty||0,angle:+wrapper.dataset.angle||0,
     sx:+wrapper.dataset.sx||1,sy:+wrapper.dataset.sy||1,
     start:parentPoint(element,e.clientX,e.clientY),
     center:{x:center.x+(+wrapper.dataset.tx||0),y:center.y+(+wrapper.dataset.ty||0)},
     width:Math.max(bounds.width,.01),height:Math.max(bounds.height,.01)
   };
 }).filter(Boolean);
 if(!items.length)return;
 const item=items.find(entry=>entry.el===el)||items.find(entry=>entry.el.contains(e.target))||items[0];
 const startVector=vectorInUnrotatedAxes(item.start,item.center,item.angle);
 drag={
   host,els:items.map(entry=>entry.el),items,primary:item,
   pointerStart:{x:e.clientX,y:e.clientY},
   startAngle:Math.atan2(item.start.y-item.center.y,item.start.x-item.center.x)*180/Math.PI,
   startVector,moved:false
 };
 e.preventDefault();
 try{host.setPointerCapture(e.pointerId)}catch(_){}
}
function moveElementDrag(e){
 if(marqueeDrag){
   marqueeDrag.current={x:e.clientX,y:e.clientY};
   const distance=Math.hypot(e.clientX-marqueeDrag.start.x,e.clientY-marqueeDrag.start.y);
   if(distance>=3){
     marqueeDrag.active=true;
     let box=document.getElementById("selectionMarquee");
     if(!box){box=document.createElement("div");box.id="selectionMarquee";document.body.appendChild(box)}
     const left=Math.min(marqueeDrag.start.x,e.clientX),top=Math.min(marqueeDrag.start.y,e.clientY);
     box.style.left=`${left}px`;box.style.top=`${top}px`;box.style.width=`${Math.abs(e.clientX-marqueeDrag.start.x)}px`;box.style.height=`${Math.abs(e.clientY-marqueeDrag.start.y)}px`;
     box.classList.toggle("crossing",e.clientX<marqueeDrag.start.x);
   }
   return;
 }
 if(!drag)return;
 if(Math.hypot(e.clientX-drag.pointerStart.x,e.clientY-drag.pointerStart.y)>0.5)drag.moved=true;
 if(mode==="move"){
   drag.items.forEach(item=>{
     const point=parentPoint(item.el,e.clientX,e.clientY),wrapper=wrapperOf(item.el);
     wrapper.dataset.tx=String(normalizeTransformValue(item.tx+point.x-item.start.x));
     wrapper.dataset.ty=String(normalizeTransformValue(item.ty+point.y-item.start.y));
     renderTransform(item.el);
   });
 }else if(mode==="rotate"){
   const primary=drag.primary,point=parentPoint(primary.el,e.clientX,e.clientY);
   const now=Math.atan2(point.y-primary.center.y,point.x-primary.center.x)*180/Math.PI;
   const delta=normalizeAngle(now-drag.startAngle);
   drag.items.forEach(item=>{
     const wrapper=wrapperOf(item.el);
     wrapper.dataset.angle=String(normalizeTransformValue(item.angle+delta));
     renderTransform(item.el);
   });
   updateTreeSelection();
 }else if(mode==="resize"){
   const primary=drag.primary,point=parentPoint(primary.el,e.clientX,e.clientY);
   const next=vectorInUnrotatedAxes(point,primary.center,primary.angle);
   const deltaX=next.x-drag.startVector.x,deltaY=next.y-drag.startVector.y;
   const sideX=drag.startVector.x===0?Math.sign(deltaX):Math.sign(drag.startVector.x);
   const sideY=drag.startVector.y===0?Math.sign(deltaY):Math.sign(drag.startVector.y);
   const nextSx=Math.max(0.02,Math.min(100,primary.sx*(1+sideX*deltaX/(primary.width/2))));
   const nextSy=Math.max(0.02,Math.min(100,primary.sy*(1+sideY*deltaY/(primary.height/2))));
   const scaleX=nextSx/primary.sx,scaleY=nextSy/primary.sy;
   drag.items.forEach(item=>{
     const wrapper=wrapperOf(item.el),requestedSx=Math.max(0.02,Math.min(100,item.sx*scaleX));
     const requestedSy=Math.max(0.02,Math.min(100,item.sy*scaleY));
     const sx=integerNumbers&&item.width>.01?Math.max(1,Math.round(item.width*requestedSx))/item.width:normalizeTransformValue(requestedSx,0.1);
     const sy=integerNumbers&&item.height>.01?Math.max(1,Math.round(item.height*requestedSy))/item.height:normalizeTransformValue(requestedSy,0.1);
     wrapper.dataset.sx=String(sx);wrapper.dataset.sy=String(sy);renderTransform(item.el);
   });
 }
}
function finishElementDrag(e){
 if(marqueeDrag){
   const selection=marqueeDrag,box=document.getElementById("selectionMarquee");
   if(e)selection.current={x:e.clientX,y:e.clientY};
   box?.remove();
   const active=selection.active||Math.hypot(selection.current.x-selection.start.x,selection.current.y-selection.start.y)>=3;
   if(active){
     const left=Math.min(selection.start.x,selection.current.x),right=Math.max(selection.start.x,selection.current.x);
     const top=Math.min(selection.start.y,selection.current.y),bottom=Math.max(selection.start.y,selection.current.y);
     const additive=selection.additive,toggle=selection.toggle,crossing=selection.current.x<selection.start.x;
     const hits=wrappers().filter(wrapper=>!directChildWrappers(wrapper.firstElementChild||wrapper).length).filter(wrapper=>{
       const bounds=wrapper.getBoundingClientRect();
       return crossing
         ? bounds.right>=left&&bounds.left<=right&&bounds.bottom>=top&&bounds.top<=bottom
         : bounds.left>=left&&bounds.right<=right&&bounds.top>=top&&bounds.bottom<=bottom;
     }).map(wrapper=>wrapper.firstElementChild).filter(Boolean);
     const next=additive||toggle?[...selected]:[];
     hits.forEach(element=>{
       const index=next.indexOf(element);
       if(toggle&&index>=0)next.splice(index,1);
       else if(index<0)next.push(element);
     });
     treeSelectionAnchor=null;setSelection(next);
   }else if(!selection.additive&&!selection.toggle){
     treeSelectionAnchor=null;setSelection([]);
   }
   marqueeDrag=null;return;
 }
 if(drag?.moved)saveHistory();
 drag=null;
}
for(const canvas of [$("canvas"),$("bldCanvas")]){
 canvas.addEventListener("pointerdown",e=>{
   if(canvas===$("bldCanvas")&&pathCutterOn)return;
   startElementDrag(e,canvas);
 });
 canvas.addEventListener("pointermove",moveElementDrag);
 canvas.addEventListener("pointerup",finishElementDrag);
 canvas.addEventListener("pointercancel",finishElementDrag);
}
function handleCanvasWheel(e,canvas){
 if(!svg)return;
 e.preventDefault();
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
scheduleSessionSave();
}
$("canvas").addEventListener("wheel",e=>handleCanvasWheel(e,$("canvas")),{passive:false});
$("bldCanvas").addEventListener("wheel",e=>handleCanvasWheel(e,$("bldCanvas")),{passive:false});
$("animatorCanvas").addEventListener("wheel",e=>handleCanvasWheel(e,$("animatorCanvas")),{passive:false});
for(const canvas of [$("canvas"),$("bldCanvas"),$("animatorCanvas")])canvas.addEventListener("scroll",scheduleSessionSave,{passive:true});

function pathCutterScreenPoint(path, length){
  const p=path.getPointAtLength(length), m=path.getScreenCTM();
  const q=svg.createSVGPoint(); q.x=p.x; q.y=p.y;
  const s=q.matrixTransform(m);
  return {x:s.x,y:s.y,local:p};
}
function pointSegmentDistance(px,py,a,b){
  const dx=b.x-a.x,dy=b.y-a.y,den=dx*dx+dy*dy;
  const t=den?Math.max(0,Math.min(1,((px-a.x)*dx+(py-a.y)*dy)/den)):0;
  return Math.hypot(px-(a.x+t*dx),py-(a.y+t*dy));
}
function pointInStroke(sx, sy, stroke, radius){
  for(let j=1;j<stroke.length;j++){
    if(pathCutterShape==="circle"&&pointSegmentDistance(sx,sy,stroke[j-1],stroke[j])<=radius) return true;
    if(pathCutterShape==="square"&&segmentIntersectsBrushSquare(stroke[j-1],stroke[j],sx,sy,radius)) return true;
  }
  return false;
}
function segmentIntersectsBrushSquare(a,b,x,y,radius){
  const dx=b.x-a.x,dy=b.y-a.y;
  let tMin=0,tMax=1;
  for(const [p,q] of [[-dx,a.x-(x-radius)],[dx,(x+radius)-a.x],[-dy,a.y-(y-radius)],[dy,(y+radius)-a.y]]){
    if(p===0){if(q<0)return false;continue;}
    const t=q/p;
    if(p<0)tMin=Math.max(tMin,t);else tMax=Math.min(tMax,t);
    if(tMin>tMax)return false;
  }
  return true;
}

function cutPathElement(path, stroke, radius){
  const d=path.getAttribute("d")||"";
  if(!d.trim()) return {changed:false, skipped:true};
  let total;
  try{total=path.getTotalLength()}catch(_){return {changed:false,skipped:true}}
  if(!isFinite(total)||total<0.5)return {changed:false,skipped:true};

  const matrix=path.getScreenCTM(); if(!matrix)return {changed:false,skipped:true};
  const scale=Math.max(0.01,Math.hypot(matrix.a,matrix.b));

  const step=Math.max(0.1,Math.min(1.5,0.8/scale));
  const count=Math.max(4,Math.ceil(total/step));
  const runs=[];
  let run=[];
  for(let i=0;i<=count;i++){
    const length=total*i/count;
    const screen=pathCutterScreenPoint(path,length);
    if(pointInStroke(screen.x,screen.y,stroke,radius)){
      if(run.length){runs.push(run);run=[];}
    }else{
      run.push(screen.local);
    }
  }
  if(run.length)runs.push(run);
  if(runs.length===1 && runs[0].length===count+1)return {changed:false,skipped:false};
  if(!runs.length){
    path.remove();
    return {changed:true,skipped:false};
  }

  const fmt=n=>String(Math.round(n*1000)/1000);
  const parts=runs.map(points=>{
    const first=points[0];
    return `M ${fmt(first.x)} ${fmt(first.y)}${points.slice(1).map(p=>` L ${fmt(p.x)} ${fmt(p.y)}`).join("")}`;
  });
  const nextD=parts.join(" ");
  path.setAttribute("d",nextD);
  return {changed:true,skipped:false};
}
function finishPathCutter(){
  if(!pathCutterStroke)return;
  const stroke=pathCutterStroke.points;
  pathCutterStroke=null;
  if(stroke.length<2)return;
  const radius=Number($("pathCutterRadius")?.value||8);
  const candidates=editorElements(svg,"path").filter(p=>
    !p.closest("defs,clipPath,mask,marker,pattern,symbol") &&
    !p.hasAttribute("data-editor-overlay") &&
    !p.closest("[data-editor-overlay]")
  );
  let changed=0;
  for(const path of candidates){
    if(!path.isConnected)continue;
    const result=cutPathElement(path,stroke,radius);
    if(result.changed)changed++;
  }
  if(changed){
    selected=selected.filter(el=>el.isConnected);
    refreshSelectionOverlay();saveHistory(); buildTree();
    if(codeEnabled&&!codeDirty)syncCodeFromVisual();
  }
  const st=$("bldStatus");
  if(st)st.textContent=changed
    ? `Path Cutter: points removed from ${changed} path(s).`
    : "Path Cutter: no points were removed in this area.";
}
$("bldCanvas").addEventListener("pointerdown",e=>{
 if(!svg||!builderEnabled||!pathCutterOn)return;
 e.preventDefault();e.stopPropagation();
 pathCutterStroke={points:[{x:e.clientX,y:e.clientY}]};
 try{$("bldCanvas").setPointerCapture(e.pointerId)}catch(_){}
});
$("bldCanvas").addEventListener("pointermove",e=>{
 if(pathCutterStroke){
   const pts=pathCutterStroke.points, last=pts[pts.length-1];
   if(Math.hypot(e.clientX-last.x,e.clientY-last.y)>=1.5)pts.push({x:e.clientX,y:e.clientY});
 }
 if(pathCutterOn && _pcCursor){
   const preview = document.querySelector('.builder-preview');
   if(preview){
     const rect = preview.getBoundingClientRect();
     const x = e.clientX - rect.left, y = e.clientY - rect.top;
     const r = Number($('pathCutterRadius')?.value||8);
     _pcCursor.style.left = x + 'px';
     _pcCursor.style.top = y + 'px';
     _pcCursor.style.width = (r*2) + 'px';
     _pcCursor.style.height = (r*2) + 'px';
     _pcCursor.hidden = false;
   }
 }
});
$("bldCanvas").addEventListener("pointerup",e=>{
 if(!pathCutterStroke)return;
 const pts=pathCutterStroke.points;
 if(pts.length===1)pts.push({x:e.clientX,y:e.clientY});
 finishPathCutter();
});
$("bldCanvas").addEventListener("pointercancel",()=>{pathCutterStroke=null;});
async function expandAllTree(){
 const root=svg,parts=$("parts");
 if(!root)return;
 const loadAllPages=async host=>{
  let page=0,more;
  while((more=[...host.children].find(child=>child.classList.contains("tree-more")))){
   more.click();
   if(++page%5===0){await new Promise(resolve=>requestAnimationFrame(resolve));if(svg!==root)return false}
  }
  return true;
 };
 if(!await loadAllPages(parts))return;
 const queue=[...parts.querySelectorAll(":scope > .tree-node > .tree-row")];
 for(let index=0;index<queue.length;index++){
  if(svg!==root)return;
  const line=queue[index],toggle=line.querySelector(".tree-toggle");
  if(!toggle||toggle.textContent==="·")continue;
  const row=line.parentElement,wrapper=line._wrapper;
  if(!wrapper)continue;
  let branch=row.querySelector(":scope > .tree-children");
  if(!branch){branch=document.createElement("div");branch.className="tree-children";row.append(branch);addTreeBranch(wrapper.firstElementChild||wrapper,branch)}
  branch.hidden=false;toggle.textContent="▾";
  if(!await loadAllPages(branch))return;
  queue.push(...branch.querySelectorAll(":scope > .tree-node > .tree-row"));
  if(index%100===99)await new Promise(resolve=>requestAnimationFrame(resolve));
 }
}
$("expandAll").onclick=expandAllTree;
$("collapseAll").onclick=()=>$("parts").querySelectorAll(".tree-children").forEach(branch=>{branch.hidden=true;branch.previousElementSibling.querySelector(".tree-toggle").textContent="▸"});
document.addEventListener("keydown",e=>{
 if(!svg)return;
 const mod=e.ctrlKey||e.metaKey,key=e.key.toLowerCase(),target=e.target;
 if(target===$("codeEditor"))return;
 const tag=target?.tagName?.toLowerCase();
 const builderControl=builderEnabled&&!!target?.closest?.("#builderView");
 const animatorControl=animatorEnabled&&!!target?.closest?.("#animatorView");
 if((["input","textarea"].includes(tag)||target?.isContentEditable)&&
    !(builderControl&&mod&&["a","c","v","y","z"].includes(key))&&
    !(animatorControl&&mod&&["y","z"].includes(key)))return;
 if(mod&&key==="g"){e.preventDefault();e.shiftKey?ungroupSelection():groupSelection()}
 else if(mod&&key==="c"){e.preventDefault();copySelection()}
 else if(mod&&key==="v"){e.preventDefault();pasteSelection()}
 else if(mod&&key==="y"){e.preventDefault();animatorEnabled?restoreAnimatorHistory("redo"):redo()}
 else if(mod&&key==="z"){e.preventDefault();animatorEnabled?restoreAnimatorHistory(e.shiftKey?"redo":"undo"):e.shiftKey?redo():undo()}
 else if(mod&&key==="a"){e.preventDefault();setSelection(editorElements(svg,"[data-editor-key]"),{flash:false})}
 else if((e.key==="Delete"||e.key==="Del"||e.key==="Backspace")&&deleteSelection())e.preventDefault();
 else if(e.key==="Escape"){treeSelectionAnchor=null;setSelection([])}
});
function restoreExternalSvgReferences(root){
 const linkedGroups=[...root.querySelectorAll("[data-editor-external-href]")].reverse();
 linkedGroups.forEach(group=>{
   const originalContent=group.getAttribute("data-editor-external-content");
   if(originalContent!==null){
     const source=new DOMParser().parseFromString(`<svg xmlns="${NS}" xmlns:xlink="http://www.w3.org/1999/xlink">${originalContent}</svg>`,"image/svg+xml");
     if(source.documentElement?.localName==="parsererror")throw new Error("Could not restore a linked SVG group's original contents.");
     group.replaceChildren(...[...source.documentElement.childNodes].map(node=>document.importNode(node,true)));
   }else group.querySelectorAll("[data-editor-external-visual]").forEach(visual=>visual.remove());
   const href=group.getAttribute("data-editor-external-href");
   if(group.hasAttribute("data-editor-background-image-href")){
     group.removeAttribute("href");
     group.removeAttributeNS("http://www.w3.org/1999/xlink","href");
   }else if(group.getAttribute("data-editor-external-href-attribute")==="xlink:href"){
     group.setAttributeNS("http://www.w3.org/1999/xlink","xlink:href",href);
   }else group.setAttribute("href",href);
   if(group.getAttribute("data-editor-external-had-style")==="true"){
     group.setAttribute("style",group.getAttribute("data-editor-external-style")||"");
   }else group.removeAttribute("style");
   group.removeAttribute("data-editor-external-href");
   group.removeAttribute("data-editor-external-href-attribute");
   group.removeAttribute("data-editor-external-had-style");
   group.removeAttribute("data-editor-external-style");
   group.removeAttribute("data-editor-external-content");
   group.removeAttribute("data-editor-background-image-href");
 });
}
function restoreEditorStyles(root){
 [...root.querySelectorAll("style[data-editor-original-css]")].forEach(styles=>{
   styles.textContent=styles.getAttribute("data-editor-original-css");
   styles.removeAttribute("data-editor-original-css");
 });
}
function serializeSvg(codeTarget=null,{preserveLinkedContent=false}={}){
 if(!svg)return "";
 const clone=svg.cloneNode(true);
 let target=null;
 if(codeTarget&&svg.contains(codeTarget)){
   const path=[];
   for(let node=codeTarget;node!==svg;node=node.parentNode)path.unshift([...node.parentNode.childNodes].indexOf(node));
   target=path.reduce((node,index)=>node.childNodes[index],clone);
   for(let node=target;node&&node!==clone;node=node.parentElement){
     if(node.hasAttribute("data-editor-external-href")){target=node;break}
   }
   target.setAttribute("data-editor-code-target","selected");
 }
 if(!preserveLinkedContent){
   restoreEditorStyles(clone);
   restoreExternalSvgReferences(clone);
 }
 clone.removeAttribute("data-editor-stop-animations");
 clone.querySelectorAll("[data-editor-overlay],[data-editor-selection-overlay],[data-editor-animator-overlay]").forEach(n=>n.remove());
 clone.querySelectorAll("[data-editor-wrapper]").forEach(w=>{
   const child=w.firstElementChild;
   // Without a transform, the wrapper is redundant and can be removed.
   // With a transform, the <g> must remain to preserve the rendered result.
   if(child&&!w.hasAttribute("transform"))w.replaceWith(child);
   else {
     w.removeAttribute("data-editor-wrapper");
     ["data-tx","data-ty","data-angle","data-sx","data-sy","data-base-transform","data-label"].forEach(a=>w.removeAttribute(a));
     if(child)child.removeAttribute("data-editor-key");
   }
 });
 clone.querySelectorAll("*").forEach(el=>{el.classList.remove("editor-selected");if(!el.getAttribute("class"))el.removeAttribute("class")});
 editorElements(clone,"[data-editor-key]").forEach(el=>el.removeAttribute("data-editor-key"));
 clone.removeAttribute("style");
 return '<?xml version="1.0" encoding="UTF-8"?>\n'+new XMLSerializer().serializeToString(clone);
}
function navigateCodeToElement(element){
 if(!codeEnabled||codeDirty||!element||!svg?.contains(element))return;
 const editor=$("codeEditor"),currentSource=serializeSvg(),source=serializeSvg(element),marker='data-editor-code-target="selected"',markerIndex=source.indexOf(marker);
 if(markerIndex<0)return;
 let start=source.lastIndexOf("<",markerIndex),end=source.indexOf(">",markerIndex)+1-marker.length-1;
 if(editor.value!==currentSource){
   let externalGroup=element;
   while(externalGroup&&externalGroup!==svg&&!externalGroup.hasAttribute("data-editor-external-href"))externalGroup=externalGroup.parentElement;
   if(externalGroup&&externalGroup!==svg){
     const href=externalGroup.getAttribute("data-editor-external-href"),hrefIndex=editor.value.indexOf(href);
     if(hrefIndex>=0){start=editor.value.lastIndexOf("<g",hrefIndex);end=editor.value.indexOf(">",hrefIndex)+1}
   }else if(element.id){
     const escapedId=element.id.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
     const match=new RegExp(`<${element.localName}\\b(?=[^>]*\\bid\\s*=\\s*["']${escapedId}["'])[^>]*>`).exec(editor.value);
     if(match){start=match.index;end=start+match[0].length}
   }
 }
 if(start<0||end<=0)return;
 editor.setSelectionRange(start,end);
 const lineNumber=editor.value.slice(0,start).split("\n").length-1;
 const lineHeight=parseFloat(getComputedStyle(editor).lineHeight);
 if(Number.isFinite(lineHeight))editor.scrollTop=lineNumber*lineHeight;
 const highlight=$("codeHighlight");
 if(highlight){highlight.scrollTop=editor.scrollTop;highlight.scrollLeft=editor.scrollLeft}
}
async function saveSvgDocument(data,name,status=$("codeStatus")){
 const say=t=>{if(status)status.textContent=t};
 // Native app window (pywebview/GTK): Python opens the Save As dialog.
 try{
   if(window.pywebview&&window.pywebview.api&&typeof window.pywebview.api.save_svg==="function"){
     const res=await window.pywebview.api.save_svg(data,name)||{};
     if(res.saved){say("Saved to "+res.path);return true}
     if(res.cancelled){say("Save cancelled.");return false}
     if(res.error){say("Failed to save: "+res.error);return null}
   }
 }catch(err){/* bridge unavailable: continue with browser-based options */}
 // Browsers with File System Access: native Save As dialog.
 if(typeof window.showSaveFilePicker==="function"){
   try{
     const handle=await window.showSaveFilePicker({
       suggestedName:name,
       types:[{description:"SVG image",accept:{"image/svg+xml":[".svg"]}}]
     });
     const stream=await handle.createWritable();
     await stream.write(new Blob([data],{type:"image/svg+xml"}));
     await stream.close();
     say("File saved using the save dialog.");
     return true;
   }catch(err){
     if(err&&err.name==="AbortError"){say("Save cancelled.");return false}
   }
 }
 // Last resort: standard download with a suggested filename.
 const blob=new Blob([data],{type:"image/svg+xml"});
 const url=URL.createObjectURL(blob),a=document.createElement("a");
 a.href=url;a.download=name;a.rel="noopener";document.body.appendChild(a);a.click();a.remove();
 setTimeout(()=>URL.revokeObjectURL(url),1000);
 say("Download started as "+name+".");return true;
}
async function exportSvg(){
 if(!svg)return;
 await saveSvgDocument(serializeSvg(),currentSaveName,$("codeStatus"));
}
$("export").onclick=exportSvg;

/* ===== Code panel syntax highlighting (SVG + embedded CSS) ===== */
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
function isLargeCodeDocument(source){
 if(source.length>MAX_HIGHLIGHT_CHARS)return true;
 let position=-1;
 for(let line=0;line<MAX_HIGHLIGHT_LINES;line++){
   position=source.indexOf("\n",position+1);
   if(position<0)return false;
 }
 return true;
}
function renderCodeHighlight(){
 const editor=$("codeEditor"),layer=$("codeHighlight");
 if(!editor||!layer)return;
 const plainText=isLargeCodeDocument(editor.value),container=editor.closest(".code-editor-wrap");
 container.classList.toggle("plain-code-mode",plainText);
 if(plainText){layer.replaceChildren();return}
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


let visualEnabled=true,codeEnabled=false,builderEnabled=false,animatorEnabled=false,codeDirty=false,nudgePending=false,previewTimer=null;
let pathCutterOn=false, pathCutterStroke=null, pathCutterShape="circle";
let codeUndoStack=[],codeRedoStack=[],lastCodeSnapshot="",restoringCodeHistory=false;
let continueSession=true,sessionReady=false,sessionSaveTimer=null,sessionWriteQueue=Promise.resolve();
let animatorRig=[],animatorFrames=[],animatorFrameIndex=-1,animatorBaseSvg="",animatorSelectedId="",animatorPlayback=null,animatorDrag=null,animatorHistory=[],animatorHistoryIndex=-1,animatorCenter=null,animatorTool="rotate";
const ANIMATOR_CENTER_ID="@center";
const SESSION_DATABASE="svg-editor-session",SESSION_STORE="state",SESSION_KEY="last-session";
function resetCodeHistory(value=$("codeEditor").value){codeUndoStack=[];codeRedoStack=[];codeUndoBytes=0;codeRedoBytes=0;lastCodeSnapshot=value;}
function matrix(a=1,b=0,c=0,d=1,e=0,f=0){return{a,b,c,d,e,f}}
function matrixFromSvg(value){return matrix(value.a,value.b,value.c,value.d,value.e,value.f)}
function multiplyMatrix(a,b){
 return matrix(a.a*b.a+a.c*b.b,a.b*b.a+a.d*b.b,a.a*b.c+a.c*b.d,a.b*b.c+a.d*b.d,
  a.a*b.e+a.c*b.f+a.e,a.b*b.e+a.d*b.f+a.f);
}
function inverseMatrix(m){
 const determinant=m.a*m.d-m.b*m.c;
 if(Math.abs(determinant)<1e-12)throw new Error("A singular SVG transform prevents this joint from being animated.");
 return matrix(m.d/determinant,-m.b/determinant,-m.c/determinant,m.a/determinant,
  (m.c*m.f-m.d*m.e)/determinant,(m.b*m.e-m.a*m.f)/determinant);
}
function translateMatrix(x,y){return matrix(1,0,0,1,x,y)}
function rotateMatrix(degrees){
 const radians=degrees*Math.PI/180,cosine=Math.cos(radians),sine=Math.sin(radians);
 return matrix(cosine,sine,-sine,cosine,0,0);
}
function transformPoint(m,x,y){return{x:m.a*x+m.c*y+m.e,y:m.b*x+m.d*y+m.f}}
function matrixAttribute(m){return`matrix(${[m.a,m.b,m.c,m.d,m.e,m.f].map(value=>Number(value.toPrecision(17))).join(" ")})`}
function normalizeAngle(angle){return((angle+180)%360+360)%360-180}
function animatorStatus(message,error=false){
 const status=$("animatorStatus");status.textContent=message;status.classList.toggle("error",error);
}
function resetAnimatorState(clearUi=true){
 if(animatorPlayback){clearInterval(animatorPlayback);animatorPlayback=null}
 animatorRig=[];animatorFrames=[];animatorFrameIndex=-1;animatorBaseSvg="";animatorSelectedId="";animatorDrag=null;animatorCenter=null;
 animatorHistory=[];animatorHistoryIndex=-1;
 if(clearUi){
   $("animatorTree").innerHTML='<p class="muted">No rig loaded.</p>';
   $("animatorFrames").replaceChildren();$("animatorSelected").textContent="None";
   $("animatorAngle").disabled=true;$("animatorAngleNumber").disabled=true;$("animatorReset").disabled=true;
   $("animatorSaveAnimated").disabled=true;$("animatorSaveProject").disabled=!svg;
   $("animatorDuplicateFrame").disabled=true;$("animatorDeleteFrame").disabled=true;
   $("animatorPlay").textContent="Play";
   animatorStatus("Load an SVG; read pivots for joint controls or drag groups to move them.");
 }
}
function serializeAnimatorBaseSvg(){
 const saved=wrappers().map(wrapper=>({wrapper,transform:wrapper.getAttribute("transform")}));
 try{
   wrappers().forEach(wrapper=>{
     const base=wrapper.dataset.baseTransform;
     if(base)wrapper.setAttribute("transform",base);
     else wrapper.removeAttribute("transform");
   });
   return serializeSvg(null,{preserveLinkedContent:true});
 }finally{
   saved.forEach(({wrapper,transform})=>{
     if(transform===null)wrapper.removeAttribute("transform");
     else wrapper.setAttribute("transform",transform);
   });
   refreshSelectionOverlay();
 }
}
function animatorHistoryState(){
 return JSON.stringify({
   pose:currentAnimatorPose(),
   scales:currentAnimatorScales(),
   translations:currentAnimatorTranslations(),
   centerOffset:animatorCenter?{...animatorCenter.offset}:null,
   frames:animatorFrames.map(frame=>({angles:{...frame.angles},scales:cloneAnimatorScales(frame.scales),translations:{...(frame.translations||{})}})),
   frameIndex:animatorFrameIndex
 });
}
function resetAnimatorHistory(){
 animatorHistory=svg?[animatorHistoryState()]:[];
 animatorHistoryIndex=animatorHistory.length-1;
}
function recordAnimatorHistory(){
 if(!svg)return;
 const state=animatorHistoryState();
 if(animatorHistory[animatorHistoryIndex]===state)return;
 animatorHistory=animatorHistory.slice(0,animatorHistoryIndex+1);
 animatorHistory.push(state);
 if(animatorHistory.length>100)animatorHistory.shift();
 animatorHistoryIndex=animatorHistory.length-1;
}
function restoreAnimatorHistory(direction){
 const next=animatorHistoryIndex+(direction==="undo"?-1:1);
 if(next<0||next>=animatorHistory.length)return false;
 const state=JSON.parse(animatorHistory[next]);
 animatorHistoryIndex=next;animatorFrames=state.frames;
 animatorFrameIndex=state.frameIndex;
 if(animatorCenter&&state.centerOffset){
   animatorCenter.offset={x:Number(state.centerOffset.x)||0,y:Number(state.centerOffset.y)||0};
 }
 applyAnimatorAngles(state.pose);
 applyAnimatorScales(state.scales);
 applyAnimatorTranslations(state.translations);
 renderAnimatorFrames();scheduleSessionSave();
 return true;
}
function findSvgId(id){
 return editorElements(svg,"[id]").filter(element=>element.id===id);
}
function animatorWrapperFor(element){
 const parent=element.parentElement;
 if(parent?.hasAttribute("data-editor-wrapper")&&parent.firstElementChild===element)return parent;
 const wrapper=document.createElementNS(NS,"g"),key="part-"+(++keyCounter);
 wrapper.setAttribute("data-editor-wrapper",key);
 wrapper.dataset.tx="0";wrapper.dataset.ty="0";wrapper.dataset.angle="0";
 wrapper.dataset.sx="1";wrapper.dataset.sy="1";wrapper.dataset.label=labelFor(element,0);
 element.setAttribute("data-editor-key",key);
 parent.insertBefore(wrapper,element);wrapper.appendChild(element);
 return wrapper;
}
function attachMatchingExternalVisual(element,partId){
 const normalize=value=>value.toLowerCase().replace(/[^a-z0-9]/g,"");
 const normalizedId=normalize(partId);
 for(let host=element.parentElement;host&&host!==svg;host=host.parentElement){
   if(!host.hasAttribute("data-editor-external-href"))continue;
   const href=host.getAttribute("data-editor-external-href")||"";
   const filename=href.split(/[?#]/,1)[0].split(/[\\/]/).pop()||"";
   const stem=normalize(filename.replace(/\.svg$/i,""));
   if(!stem||!normalizedId.endsWith(stem))continue;
   [...host.querySelectorAll("[data-editor-external-visual]")].forEach(visual=>{
     for(let ancestor=visual.parentElement;ancestor&&ancestor!==host;ancestor=ancestor.parentElement){
       if(ancestor.hasAttribute("data-editor-external-href"))return;
     }
     element.appendChild(visual);
   });
   return;
 }
}
function readAnimatorRig({saveBase=true}={}){
 if(!svg){animatorStatus("Load an SVG before reading its pivots.",true);return false}
 const pivotMarkers=editorElements(svg,"circle.pivot[connection]");
 const centerPivots=pivotMarkers.filter(pivot=>pivot.getAttribute("connection").trim()==="center");
 const centerElements=editorElements(svg,".pivot-center");
 const pivots=pivotMarkers.filter(pivot=>pivot.getAttribute("connection").trim()!=="center");
 const byChild=new Map(),errors=[],jointPositions=[];
 const rootMatrix=svg.getCTM();
 if(!rootMatrix){resetAnimatorState(true);animatorStatus("The SVG must be visible to read its pivot coordinates.",true);return false}
 const rootInverse=inverseMatrix(matrixFromSvg(rootMatrix));
 if(centerPivots.length+centerElements.length>1){
   resetAnimatorState(true);animatorStatus('Define the rig center with one connection="center" pivot or one class="pivot-center" group, not both.',true);return false;
 }
 if(!pivots.length){
   animatorRig=[];animatorCenter=null;animatorSelectedId="";
   $("animatorAngle").disabled=true;$("animatorAngleNumber").disabled=true;$("animatorReset").disabled=true;
   renderAnimatorTree();renderAnimatorFrames();
   animatorStatus('No <circle class="pivot" connection="child+parent"> joints were found. Groups can still be moved directly.');
   return false;
 }
 animatorRig.forEach(bone=>{
   if(bone.baseTransform===null)bone.wrapper.removeAttribute("transform");
   else bone.wrapper.setAttribute("transform",bone.baseTransform);
 });
 if(animatorCenter){
   if(animatorCenter.baseTransform===null)animatorCenter.wrapper.removeAttribute("transform");
   else animatorCenter.wrapper.setAttribute("transform",animatorCenter.baseTransform);
 }
 pivots.forEach((pivot,pivotIndex)=>{
   const connection=(pivot.getAttribute("connection")||"").split("+");
   if(connection.length!==2||connection.some(value=>!value.trim())){
     errors.push("Invalid connection syntax on a pivot.");return;
   }
   const [childId,parentId]=connection.map(value=>value.trim());
   const childMatches=findSvgId(childId),parentMatches=findSvgId(parentId);
   if(childMatches.length!==1||parentMatches.length!==1){
     errors.push(`Connection ${childId}+${parentId} must reference unique existing IDs.`);return;
   }
   const wrapper=animatorWrapperFor(childMatches[0]);
   attachMatchingExternalVisual(childMatches[0],childId);
   const cx=pivot.hasAttribute("cx")?Number(pivot.getAttribute("cx")):0;
   const cy=pivot.hasAttribute("cy")?Number(pivot.getAttribute("cy")):0;
   if(!Number.isFinite(cx)||!Number.isFinite(cy)){
     errors.push(`Pivot for "${childId}" has invalid coordinates.`);return;
   }
   const pivotCtm=pivot.getCTM(),wrapperCtm=wrapper.getCTM();
   if(!pivotCtm||!wrapperCtm){errors.push(`Could not resolve SVG coordinates for connection ${childId}+${parentId}.`);return}
   const circleMatrix=multiplyMatrix(rootInverse,matrixFromSvg(pivotCtm));
   const point=transformPoint(circleMatrix,cx,cy);
   const duplicate=jointPositions.find(existing=>Math.hypot(existing.x-point.x,existing.y-point.y)<1e-6);
   if(duplicate){errors.push(`More than one pivot is placed at the same position (${point.x}, ${point.y}).`);return}
   jointPositions.push(point);
   const baseSvgMatrix=multiplyMatrix(rootInverse,matrixFromSvg(wrapperCtm));
   const bone={
     key:pivot.id?`pivot:${pivot.id}:${pivotIndex}`:`pivot-index:${pivotIndex}`,
     childId,parentId,pivot,point,element:childMatches[0],wrapper,angle:0,scaleX:1,scaleY:1,
     baseMatrix:baseSvgMatrix,baseTransform:wrapper.getAttribute("transform")
   };
   if(!byChild.has(childId))byChild.set(childId,[]);
   byChild.get(childId).push(bone);
 });
 let centerElement=centerElements[0]||null,centerPivot=centerPivots[0]||null,centerPoint=null;
 if(centerElement){
   if(centerElement.localName!=="g"){
     errors.push('The element marked class="pivot-center" must be an SVG group.');
   }else if(![...byChild.values()].flat().every(bone=>centerElement.contains(bone.element))){
     errors.push('The group marked class="pivot-center" must contain every connected part.');
   }
 }else if(centerPivot){
   const connectedElements=[...byChild.values()].flat().map(bone=>bone.element);
    for(let node=connectedElements[0]?.parentElement;node&&node!==svg;node=node.parentElement){
     if(node.localName==="g"&&!node.hasAttribute("data-editor-wrapper")&&
        connectedElements.every(element=>node===element||node.contains(element))){
       centerElement=node;break;
     }
   }
   if(!centerElement){
      errors.push('The connected parts must share an SVG group so the connection="center" pivot can move the whole rig.');
   }else{
     const cx=Number(centerPivot.getAttribute("cx")),cy=Number(centerPivot.getAttribute("cy"));
     const pivotCtm=centerPivot.getCTM();
     if(!Number.isFinite(cx)||!Number.isFinite(cy)||!pivotCtm){
       errors.push('The connection="center" pivot has invalid coordinates.');
     }else{
       centerPoint=transformPoint(multiplyMatrix(rootInverse,matrixFromSvg(pivotCtm)),cx,cy);
     }
   }
 }
 if(errors.length){resetAnimatorState(true);animatorStatus(errors.join(" "),true);return false}
 if(!byChild.size){
   resetAnimatorState(true);animatorStatus('No <circle class="pivot" connection="child+parent"> elements were found.',true);return false;
 }
 const state=new Map();
 function visit(id,stack=[]){
   if(state.get(id)===1)throw new Error(`Pivot connections contain a cycle: ${[...stack,id].join(" → ")}`);
   if(state.get(id)===2)return;
   state.set(id,1);
   for(const bone of byChild.get(id)||[])if(byChild.has(bone.parentId))visit(bone.parentId,[...stack,id]);
   state.set(id,2);
 }
 try{for(const id of byChild.keys())visit(id)}
 catch(error){resetAnimatorState(true);animatorStatus(error.message,true);return false}
 animatorRig=[...byChild.values()].flat();
 animatorRig.forEach(bone=>bone.angle=0);
 if(centerElement){
   const wrapper=animatorWrapperFor(centerElement),wrapperCtm=wrapper.getCTM();
   if(!wrapperCtm){resetAnimatorState(true);animatorStatus("Could not resolve the rig center transform.",true);return false}
   const previousCenter=animatorCenter?.element===centerElement&&animatorCenter.pivot===centerPivot?animatorCenter:null;
   if(!centerPoint){
     const bounds=editorBBox(centerElement),elementCtm=centerElement.getCTM();
     if(!elementCtm){resetAnimatorState(true);animatorStatus("Could not resolve the rig center position.",true);return false}
     centerPoint=transformPoint(multiplyMatrix(rootInverse,matrixFromSvg(elementCtm)),
       bounds.x+bounds.width/2,bounds.y+bounds.height/2);
   }
   animatorCenter={
     element:centerElement,pivot:centerPivot,wrapper,id:centerElement.id||"center",
     baseTransform:previousCenter?previousCenter.baseTransform:wrapper.getAttribute("transform"),
     baseMatrix:previousCenter?previousCenter.baseMatrix:multiplyMatrix(rootInverse,matrixFromSvg(wrapperCtm)),
     point:centerPoint,offset:previousCenter?{...previousCenter.offset}:{x:0,y:0}
   };
 }
 animatorSelectedId=animatorCenter?ANIMATOR_CENTER_ID:animatorRig[0].key;
 animatorBaseSvg=saveBase?serializeAnimatorBaseSvg():"";
 if(!animatorBaseSvg)animatorBaseSvg=serializeSvg();
 applyAnimatorPose();renderAnimatorTree();renderAnimatorFrames();
 resetAnimatorHistory();
 animatorStatus(`Rig ready: ${animatorRig.length} connected part(s).`);
 return true;
}
function getAnimatorJointScreenPoint(bone){
 const rootCtm=svg?.getScreenCTM();
 if(!rootCtm)return null;
 const point=animatorJointSvgPoint(bone);
 const screenPoint=transformPoint(matrixFromSvg(rootCtm),point.x,point.y);
 return screenPoint;
}
function animatorJointSvgPoint(bone){
 const parentTransform=animatorWorldTransforms().get(bone.parentId)||matrix();
 const point=transformPoint(parentTransform,bone.point.x,bone.point.y);
 return{x:point.x+(animatorCenter?.offset.x||0),y:point.y+(animatorCenter?.offset.y||0)};
}
function animatorWorldTransforms(){
 const identity=matrix(),bonesByChild=new Map(),worldTransforms=new Map(),visiting=new Set();
 animatorRig.forEach(bone=>{
   if(!bonesByChild.has(bone.childId))bonesByChild.set(bone.childId,[]);
   bonesByChild.get(bone.childId).push(bone);
 });
 function worldTransformFor(childId){
   if(worldTransforms.has(childId))return worldTransforms.get(childId);
   if(visiting.has(childId))throw new Error(`Pivot connections contain a cycle at "${childId}".`);
   visiting.add(childId);
   let transform=identity;
   for(const bone of bonesByChild.get(childId)||[]){
     const parentTransform=bonesByChild.has(bone.parentId)?worldTransformFor(bone.parentId):identity;
     const joint=transformPoint(parentTransform,bone.point.x,bone.point.y);
     const around=multiplyMatrix(translateMatrix(joint.x,joint.y),
      multiplyMatrix(rotateMatrix(bone.angle),multiplyMatrix(matrix(bone.scaleX,0,0,bone.scaleY,0,0),translateMatrix(-joint.x,-joint.y))));
     transform=multiplyMatrix(multiplyMatrix(around,parentTransform),transform);
   }
   visiting.delete(childId);
   worldTransforms.set(childId,transform);
   return transform;
 }
 bonesByChild.forEach((_,childId)=>worldTransformFor(childId));
 return worldTransforms;
}
function applyAnimatorPose(){
 if(!svg||!animatorRig.length)return;
 const rootCtm=svg.getCTM();if(!rootCtm)return;
 const rootInverse=inverseMatrix(matrixFromSvg(rootCtm)),worldTransforms=animatorWorldTransforms();
 animatorRig.forEach(bone=>{
   if(bone.baseTransform===null)bone.wrapper.removeAttribute("transform");
   else bone.wrapper.setAttribute("transform",bone.baseTransform);
 });
 if(animatorCenter){
   if(animatorCenter.baseTransform===null)animatorCenter.wrapper.removeAttribute("transform");
   else animatorCenter.wrapper.setAttribute("transform",animatorCenter.baseTransform);
 }
 if(animatorCenter){
   const {wrapper,baseTransform,baseMatrix,offset}=animatorCenter;
   const parentActual=multiplyMatrix(rootInverse,matrixFromSvg(wrapper.parentElement.getCTM()));
   const editOffset=translateMatrix(Number(wrapper.dataset.animatorTx)||0,Number(wrapper.dataset.animatorTy)||0);
   const desired=multiplyMatrix(editOffset,multiplyMatrix(translateMatrix(offset.x||0,offset.y||0),baseMatrix));
   wrapper.setAttribute("transform",matrixAttribute(multiplyMatrix(inverseMatrix(parentActual),desired)));
 }
 const domDepth=wrapper=>{
   let depth=0;
   for(let node=wrapper.parentElement;node&&node!==svg;node=node.parentElement)depth++;
   return depth;
 };
 const appliedElements=new Set();
 [...animatorRig].sort((a,b)=>domDepth(a.wrapper)-domDepth(b.wrapper)).forEach(bone=>{
   if(appliedElements.has(bone.childId))return;
   appliedElements.add(bone.childId);
   const parentActual=multiplyMatrix(rootInverse,matrixFromSvg(bone.wrapper.parentElement.getCTM()));
   const centerTransform=animatorCenter?translateMatrix(animatorCenter.offset.x,animatorCenter.offset.y):matrix();
   const desired=multiplyMatrix(translateMatrix(Number(bone.wrapper.dataset.animatorTx)||0,Number(bone.wrapper.dataset.animatorTy)||0),
     multiplyMatrix(centerTransform,multiplyMatrix(worldTransforms.get(bone.childId),bone.baseMatrix)));
   const local=multiplyMatrix(inverseMatrix(parentActual),desired);
   bone.wrapper.setAttribute("transform",matrixAttribute(local));
 });
 wrappers().filter(wrapper=>!animatorRig.some(bone=>bone.wrapper===wrapper)&&animatorCenter?.wrapper!==wrapper)
   .sort((a,b)=>domDepth(a)-domDepth(b)).forEach(wrapper=>{
     const element=wrapper.firstElementChild;
     if(!element)return;
     renderTransform(element);
     const x=Number(wrapper.dataset.animatorTx)||0,y=Number(wrapper.dataset.animatorTy)||0;
     if(x||y){
       const parentActual=multiplyMatrix(rootInverse,matrixFromSvg(wrapper.parentElement.getCTM()));
       const parentOffset=multiplyMatrix(inverseMatrix(parentActual),multiplyMatrix(translateMatrix(x,y),parentActual));
       wrapper.setAttribute("transform",`${matrixAttribute(parentOffset)} ${wrapper.getAttribute("transform")||""}`.trim());
     }
   });
 refreshViewBoxOverlay();
 drawAnimatorRigOverlay();
 const selectedBone=animatorRig.find(bone=>bone.key===animatorSelectedId);
 const centerSelected=animatorSelectedId===ANIMATOR_CENTER_ID&&!!animatorCenter;
 const angle=selectedBone?Math.round(selectedBone.angle*100)/100:0;
 $("animatorAngle").value=String(angle);$("animatorAngleNumber").value=String(angle);
 $("animatorAngleOut").textContent=`${angle}°`;
 $("animatorAngle").disabled=centerSelected;
 $("animatorAngleNumber").disabled=centerSelected;
 $("animatorReset").disabled=centerSelected;
 if(animatorEnabled&&codeEnabled&&!codeDirty)syncCodeFromVisual();
 scheduleSessionSave();
}
function drawAnimatorRigOverlay(){
 if(!svg||!animatorEnabled||!animatorRig.length)return;
 svg.querySelector("[data-editor-animator-overlay]")?.remove();
 const rootCtm=svg.getCTM();if(!rootCtm)return;
 const rootInverse=inverseMatrix(matrixFromSvg(rootCtm)),group=document.createElementNS(NS,"g");
 group.setAttribute("data-editor-animator-overlay","");group.setAttribute("pointer-events","none");
 function center(element){
   try{
     const bounds=editorBBox(element),matrix=multiplyMatrix(rootInverse,matrixFromSvg(element.getCTM()));
     return transformPoint(matrix,bounds.x+bounds.width/2,bounds.y+bounds.height/2);
   }catch(error){
     console.warn("Could not locate an Animator connection endpoint:",error);
     return null;
   }
 }
 const worldTransforms=animatorWorldTransforms();
 animatorRig.forEach(bone=>{
   const parentTransform=worldTransforms.get(bone.parentId)||matrix();
   const baseJoint=transformPoint(parentTransform,bone.point.x,bone.point.y);
   const joint={x:baseJoint.x+(animatorCenter?.offset.x||0),y:baseJoint.y+(animatorCenter?.offset.y||0)};
   const childCenter=center(bone.element),parentElement=findSvgId(bone.parentId)[0];
   const parentCenter=parentElement&&parentElement!==svg?center(parentElement):null;
   [childCenter,parentCenter].filter(Boolean).forEach(endpoint=>{
     const line=document.createElementNS(NS,"line");
     line.setAttribute("x1",joint.x);line.setAttribute("y1",joint.y);
     line.setAttribute("x2",endpoint.x);line.setAttribute("y2",endpoint.y);
     line.setAttribute("stroke","#ffd166");line.setAttribute("stroke-opacity",".75");
     line.setAttribute("stroke-width","1.5");line.setAttribute("vector-effect","non-scaling-stroke");
     group.append(line);
   });
   const handle=document.createElementNS(NS,"circle");
   handle.setAttribute("cx",joint.x);handle.setAttribute("cy",joint.y);
   handle.setAttribute("r",String(5/Math.max(Math.hypot(rootCtm.a,rootCtm.b),1e-6)));
   handle.setAttribute("fill",bone.key===animatorSelectedId?"#42a5e8":"#ffcf5a");
   handle.setAttribute("stroke","#382a00");handle.setAttribute("stroke-width","1.5");
   handle.setAttribute("vector-effect","non-scaling-stroke");
   handle.setAttribute("data-animator-joint",bone.key);
   handle.setAttribute("pointer-events","all");
   group.append(handle);
 });
 if(animatorCenter){
   try{
     const point={x:animatorCenter.point.x+(animatorCenter.offset.x||0),y:animatorCenter.point.y+(animatorCenter.offset.y||0)};
     const scale=Math.max(Math.hypot(rootCtm.a,rootCtm.b),1e-6);
     const handle=document.createElementNS(NS,"circle");
     handle.setAttribute("cx",point.x);handle.setAttribute("cy",point.y);handle.setAttribute("r",String(6/scale));
     handle.setAttribute("class","animator-center-handle");
     handle.setAttribute("data-animator-center-handle","");
     handle.setAttribute("fill",animatorSelectedId===ANIMATOR_CENTER_ID?"#42a5e8":"#55d6a5");
     handle.setAttribute("stroke","#10271e");handle.setAttribute("stroke-width",String(1.5/scale));
     handle.setAttribute("vector-effect","non-scaling-stroke");handle.setAttribute("pointer-events","all");
     handle.setAttribute("cursor","move");group.append(handle);
   }catch(error){console.warn("Could not locate the Animator center handle:",error)}
 }
 if(group.childElementCount)svg.append(group);
}
function renderAnimatorTree(){
 const tree=$("animatorTree");tree.replaceChildren();
 if(animatorCenter){
   const button=document.createElement("button");button.type="button";
   button.classList.toggle("active",animatorSelectedId===ANIMATOR_CENTER_ID);
   button.classList.add("animator-center-row");button.textContent=`${animatorCenter.id}  ·  Rig center`;
   button.title="Drag the center handle to move the entire rig";
   button.onclick=selectAnimatorCenter;tree.append(button);
 }
 animatorRig.forEach(bone=>{
   const button=document.createElement("button");button.type="button";
   button.classList.toggle("active",bone.key===animatorSelectedId);
   let depth=0,parent=bone.parentId,seen=new Set();
   while(animatorRig.some(item=>item.childId===parent)&&!seen.has(parent)){
     seen.add(parent);depth++;
     parent=animatorRig.find(item=>item.childId===parent).parentId;
   }
   button.style.paddingInlineStart=`${8+depth*14}px`;
   button.textContent=`${bone.childId}  ←  ${bone.parentId}`;
   button.title=`${bone.childId} connected to ${bone.parentId}`;
   button.onclick=()=>selectAnimatorBone(bone.key);tree.append(button);
 });
 if(!animatorRig.length)tree.innerHTML='<p class="muted">No valid connections.</p>';
}
function selectAnimatorBone(id){
 const bone=animatorRig.find(item=>item.key===id)||animatorRig.find(item=>item.childId===id);
 if(!bone){animatorSelectedId="";$("animatorSelected").textContent="None";return}
 animatorSelectedId=bone.key;$("animatorSelected").textContent=`${bone.childId} connected to ${bone.parentId}`;
 renderAnimatorTree();applyAnimatorPose();
}
function selectAnimatorCenter(){
 if(!animatorCenter)return;
 animatorSelectedId=ANIMATOR_CENTER_ID;
 $("animatorSelected").textContent=`${animatorCenter.id} (rig center)`;
 renderAnimatorTree();applyAnimatorPose();
}
function currentAnimatorPose(){return Object.fromEntries(animatorRig.map(bone=>[bone.key,bone.angle]))}
function currentAnimatorScales(){return Object.fromEntries(animatorRig.map(bone=>[bone.key,{x:bone.scaleX,y:bone.scaleY}]))}
function currentAnimatorTranslations(){
 return Object.fromEntries(wrappers().map(wrapper=>[wrapper.getAttribute("data-editor-wrapper"),{
   x:Number(wrapper.dataset.animatorTx)||0,y:Number(wrapper.dataset.animatorTy)||0
 }]));
}
function applyAnimatorTranslations(translations){
 if(!translations||typeof translations!=="object")return;
 wrappers().forEach(wrapper=>{
   const value=translations[wrapper.getAttribute("data-editor-wrapper")]||{};
   const x=Number(value.x)||0,y=Number(value.y)||0;
   wrapper.dataset.animatorTx=String(x);wrapper.dataset.animatorTy=String(y);
   if(animatorRig.length)return;
   wrapper.dataset.tx=String(x);wrapper.dataset.ty=String(y);
   if(wrapper.firstElementChild)renderTransform(wrapper.firstElementChild);
 });
 if(animatorRig.length)applyAnimatorPose();
}
function animatorScaleValue(value,fallback=1){
 const scale=Number(value);
 return Number.isFinite(scale)?Math.max(.01,Math.min(100,scale)):fallback;
}
function cloneAnimatorScales(scales){
 return Object.fromEntries(Object.entries(scales||{}).map(([key,value])=>[key,{x:animatorScaleValue(value?.x),y:animatorScaleValue(value?.y)}]));
}
function applyAnimatorAngles(angles){
 animatorRig.forEach(bone=>{bone.angle=normalizeAngle(Number(angles?.[bone.key]??angles?.[bone.childId])||0)});
 applyAnimatorPose();
}
function applyAnimatorScales(scales){
 animatorRig.forEach(bone=>{
   const value=scales?.[bone.key]??scales?.[bone.childId];
   bone.scaleX=animatorScaleValue(value?.x);bone.scaleY=animatorScaleValue(value?.y);
 });
 applyAnimatorPose();
}
function renderAnimatorFrames(){
 const host=$("animatorFrames");host.replaceChildren();
 animatorFrames.forEach((frame,index)=>{
   const button=document.createElement("button");button.type="button";button.className="animator-frame";
   button.classList.toggle("active",index===animatorFrameIndex);
   button.setAttribute("role","tab");button.setAttribute("aria-selected",String(index===animatorFrameIndex));
   const count=Object.values(frame.angles).filter(angle=>Math.abs(Number(angle)||0)>.01).length;
   const resized=Object.values(frame.scales||{}).filter(scale=>Math.abs((Number(scale?.x)||1)-1)>.01||Math.abs((Number(scale?.y)||1)-1)>.01).length;
   const moved=Object.values(frame.translations||{}).filter(position=>Math.hypot(Number(position?.x)||0,Number(position?.y)||0)>.01).length;
   button.innerHTML=`<strong>Frame ${index+1}</strong><span>${count} joint(s), ${resized} resized, ${moved} moved</span>`;
   button.title=`Select frame ${index+1}`;button.onclick=()=>selectAnimatorFrame(index);host.append(button);
 });
 $("animatorSaveAnimated").disabled=animatorFrames.length===0;
 $("animatorSaveProject").disabled=!svg;
 $("animatorDeleteFrame").disabled=animatorFrameIndex<0;
 $("animatorDuplicateFrame").disabled=animatorFrameIndex<0;
}
function selectAnimatorFrame(index){
 if(index<0||index>=animatorFrames.length)return;
 if(animatorPlayback)stopAnimatorPlayback();
 animatorFrameIndex=index;applyAnimatorAngles(animatorFrames[index].angles);applyAnimatorScales(animatorFrames[index].scales);
 applyAnimatorTranslations(animatorFrames[index].translations);renderAnimatorFrames();scheduleSessionSave();
}
function saveAnimatorPose(){
 if(!svg){animatorStatus("Load an SVG before adding a frame.",true);return}
 if(animatorPlayback)stopAnimatorPlayback();
 if(!animatorHistory.length)resetAnimatorHistory();
 animatorFrames.push({angles:currentAnimatorPose(),scales:currentAnimatorScales(),translations:currentAnimatorTranslations()});animatorFrameIndex=animatorFrames.length-1;
 renderAnimatorFrames();animatorStatus(`Saved frame ${animatorFrameIndex+1}.`);
 recordAnimatorHistory();
 scheduleSessionSave();
}
function changeAnimatorAngle(value,{record=true}={}){
 const bone=animatorRig.find(item=>item.key===animatorSelectedId);
 if(!bone)return;
 bone.angle=normalizeAngle(Number(value)||0);
 if(animatorFrameIndex>=0&&animatorFrames[animatorFrameIndex]){
   animatorFrames[animatorFrameIndex].angles=currentAnimatorPose();
   renderAnimatorFrames();
 }
 applyAnimatorPose();
 if(record)recordAnimatorHistory();
}
function resetAnimatorJoint(){
 const bone=animatorRig.find(item=>item.key===animatorSelectedId);
 if(!bone)return;
 bone.angle=0;bone.scaleX=1;bone.scaleY=1;
 if(animatorFrameIndex>=0&&animatorFrames[animatorFrameIndex]){
   animatorFrames[animatorFrameIndex].angles=currentAnimatorPose();
   animatorFrames[animatorFrameIndex].scales=currentAnimatorScales();renderAnimatorFrames();
 }
 applyAnimatorPose();recordAnimatorHistory();
}
function changeAnimatorScale(bone,scaleX,scaleY,{record=true}={}){
 if(!bone)return;
 bone.scaleX=animatorScaleValue(scaleX,.01);
 bone.scaleY=animatorScaleValue(scaleY,.01);
 if(animatorFrameIndex>=0&&animatorFrames[animatorFrameIndex]){
   animatorFrames[animatorFrameIndex].scales=currentAnimatorScales();
   renderAnimatorFrames();
 }
 applyAnimatorPose();
 if(record)recordAnimatorHistory();
}
function setAnimatorTool(tool){
 if(!["rotate","resize"].includes(tool))return;
 animatorTool=tool;
 for(const [id,value] of [["animatorRotateMode","rotate"],["animatorResizeMode","resize"]]){
   const button=$(id),active=value===tool;
   button.classList.toggle("active",active);button.setAttribute("aria-pressed",String(active));
 }
 $("animatorCanvas").classList.toggle("animator-resize",tool==="resize");
 $("animatorCanvas").style.cursor=tool==="resize"?"nwse-resize":"crosshair";
}
function resetAnimatorPose(){
 if(!animatorRig.length)return;
 animatorRig.forEach(bone=>{bone.angle=0;bone.scaleX=1;bone.scaleY=1});
 if(animatorFrameIndex>=0&&animatorFrames[animatorFrameIndex]){
   animatorFrames[animatorFrameIndex].angles=currentAnimatorPose();
   animatorFrames[animatorFrameIndex].scales=currentAnimatorScales();renderAnimatorFrames();
 }
 applyAnimatorPose();
 recordAnimatorHistory();
}
function stopAnimatorPlayback(){
 if(animatorPlayback){clearInterval(animatorPlayback);animatorPlayback=null}
 $("animatorPlay").textContent="Play";
}
function toggleAnimatorPlayback(){
 if(animatorPlayback){stopAnimatorPlayback();return}
 if(!animatorFrames.length){animatorStatus("Add at least one frame before playback.",true);return}
 const fps=Math.max(1,Math.min(60,Number($("animatorFps").value)||8));
 const started=performance.now(),startIndex=animatorFrameIndex>=0?animatorFrameIndex:0,frameDuration=1000/fps;
 $("animatorPlay").textContent="Pause";
 animatorPlayback=setInterval(()=>{
   const elapsed=performance.now()-started,step=Math.floor(elapsed/frameDuration);
   const index=(startIndex+step)%animatorFrames.length,progress=(elapsed%frameDuration)/frameDuration;
   const from=animatorFrames[index].angles,to=animatorFrames[(index+1)%animatorFrames.length].angles;
   const fromScales=animatorFrames[index].scales||{},toScales=animatorFrames[(index+1)%animatorFrames.length].scales||{},angles={},scales={},translations={};
   animatorRig.forEach(bone=>{
     const start=Number(from[bone.key]??from[bone.childId])||0,end=Number(to[bone.key]??to[bone.childId])||0;
     angles[bone.key]=start+normalizeAngle(end-start)*progress;
     const startScale=fromScales[bone.key]??fromScales[bone.childId]??{x:1,y:1};
     const endScale=toScales[bone.key]??toScales[bone.childId]??{x:1,y:1};
     const startX=animatorScaleValue(startScale.x),endX=animatorScaleValue(endScale.x);
     const startY=animatorScaleValue(startScale.y),endY=animatorScaleValue(endScale.y);
     scales[bone.key]={x:startX+(endX-startX)*progress,y:startY+(endY-startY)*progress};
   });
   if(!animatorRig.length){
     const fromTranslations=animatorFrames[index].translations||{},toTranslations=animatorFrames[(index+1)%animatorFrames.length].translations||{};
     wrappers().forEach(wrapper=>{
       const key=wrapper.getAttribute("data-editor-wrapper"),from=fromTranslations[key]||{},to=toTranslations[key]||{};
       translations[key]={
         x:(Number(from.x)||0)+((Number(to.x)||0)-(Number(from.x)||0))*progress,
         y:(Number(from.y)||0)+((Number(to.y)||0)-(Number(from.y)||0))*progress
       };
     });
   }
   animatorFrameIndex=index;applyAnimatorAngles(angles);applyAnimatorScales(scales);applyAnimatorTranslations(translations);renderAnimatorFrames();
 },1000/30);
}
function serializeAnimatedFrame(){
 const doc=new DOMParser().parseFromString(serializeSvg(null,{preserveLinkedContent:true}),"image/svg+xml");
 if(doc.documentElement?.localName!=="svg")throw new Error("Could not serialize an animation frame.");
 doc.querySelectorAll("style[data-editor-original-css]").forEach(styles=>styles.removeAttribute("data-editor-original-css"));
 doc.querySelectorAll("[data-editor-external-href]").forEach(group=>{
  ["data-editor-external-href","data-editor-external-href-attribute","data-editor-external-had-style",
   "data-editor-external-style","data-editor-external-content","data-editor-background-image-href"]
   .forEach(attribute=>group.removeAttribute(attribute));
 });
 doc.querySelectorAll("[data-editor-external-visual]").forEach(visual=>visual.removeAttribute("data-editor-external-visual"));
 return doc.documentElement;
}
function makeAnimatedSvg(){
 if(!animatorFrames.length)throw new Error("Add at least one animation frame first.");
 const savedPose=currentAnimatorPose(),savedScales=currentAnimatorScales(),savedTranslations=currentAnimatorTranslations(),savedIndex=animatorFrameIndex,frames=[];
 try{
   animatorFrames.forEach(frame=>{
     applyAnimatorAngles(frame.angles);
     applyAnimatorScales(frame.scales);
     applyAnimatorTranslations(frame.translations);
     frames.push(serializeAnimatedFrame());
   });
 }finally{
   applyAnimatorAngles(savedPose);applyAnimatorScales(savedScales);applyAnimatorTranslations(savedTranslations);animatorFrameIndex=savedIndex;renderAnimatorFrames();
 }
 const animated=frames[0].cloneNode(false),frameCount=frames.length;
 const keyTimes=frames.map((_,index)=>(index/frameCount).toString()).join(";");
 const duration=frameCount/Math.max(1,Math.min(60,Number($("animatorFps").value)||8));
 frames.forEach((frame,index)=>{
   const group=animated.ownerDocument.createElementNS(NS,"g");group.setAttribute("opacity","0");
   const animate=animated.ownerDocument.createElementNS(NS,"animate");
   animate.setAttribute("attributeName","opacity");
   animate.setAttribute("values",frameCount===1?"1;1":frames.map((_,frameIndex)=>frameIndex===index?"1":"0").join(";"));
   animate.setAttribute("keyTimes",frameCount===1?"0;1":keyTimes);animate.setAttribute("dur",`${duration}s`);
   animate.setAttribute("repeatCount","indefinite");animate.setAttribute("calcMode","discrete");
   group.append(animate);
   [...frame.childNodes].forEach(node=>group.append(frame.ownerDocument.importNode(node,true)));
   animated.append(group);
 });
 return'<?xml version="1.0" encoding="UTF-8"?>\n'+new XMLSerializer().serializeToString(animated);
}
async function saveAnimatorSvg(animated=false){
 try{
   const data=animated?makeAnimatedSvg():serializeSvg();
   const name=animated?currentSaveName.replace(/\.svg$/i,"")+"_animated.svg":currentSaveName;
   const saved=await saveSvgDocument(data,name,$("codeStatus"));
   animatorStatus(saved===false?"Save cancelled.":saved===null?"Save failed; see the status above.":animated?"Animated SVG saved.":"Current pose saved.");
 }catch(error){animatorStatus(error.message||String(error),true)}
}
async function saveAnimatorProject(){
 if(!svg){animatorStatus("Load an SVG before saving a project.",true);return}
 const project={
   format:"svg-editor-animation",version:1,sourceSvg:animatorBaseSvg||serializeSvg(),filename:currentSaveName,
   fps:Math.max(1,Math.min(60,Number($("animatorFps").value)||8)),
   frames:animatorFrames.map(frame=>({angles:{...frame.angles},scales:cloneAnimatorScales(frame.scales),translations:{...(frame.translations||{})}})),
   frameIndex:animatorFrameIndex,pose:currentAnimatorPose(),scales:currentAnimatorScales(),translations:currentAnimatorTranslations(),
   centerOffset:animatorCenter?{...animatorCenter.offset}:null
 };
 const content=JSON.stringify(project),name=currentSaveName.replace(/\.svg$/i,"")+".svgaproj",api=window.pywebview?.api;
 try{
   if(typeof api?.save_animation_project==="function"){
     const result=await api.save_animation_project(content,name);
     if(result?.error)throw new Error(result.error);
     animatorStatus(result?.saved?`Project saved to ${result.path}`:"Project save cancelled.");return;
   }
   if(typeof window.showSaveFilePicker==="function"){
     const handle=await window.showSaveFilePicker({suggestedName:name,types:[{description:"SVG Animator project",accept:{"application/json":[".svgaproj"]}}]});
     const stream=await handle.createWritable();await stream.write(new Blob([content],{type:"application/json"}));await stream.close();
   }else{
     const url=URL.createObjectURL(new Blob([content],{type:"application/json"})),link=document.createElement("a");
     link.href=url;link.download=name;link.rel="noopener";document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
   }
   animatorStatus("Animation project download started.");
 }catch(error){
   if(error?.name==="AbortError"){animatorStatus("Project save cancelled.");return}
   animatorStatus(`Could not save project: ${error.message||String(error)}`,true);
 }
}
async function loadAnimatorProject(file){
 try{
   const project=JSON.parse(await file.text());
   if(project?.format!=="svg-editor-animation"||project.version!==1||typeof project.sourceSvg!=="string"||!Array.isArray(project.frames)){
     throw new Error("This is not a supported SVG Animator project.");
   }
   const parsed=new DOMParser().parseFromString(project.sourceSvg,"image/svg+xml");
   if(parsed.documentElement?.localName!=="svg"||parsed.documentElement.namespaceURI!==NS)throw new Error("The project source is not a valid SVG.");
   if(!loadSvg(project.sourceSvg,{parsedDocument:parsed}))return;
   currentSaveName=typeof project.filename==="string"?project.filename:"edited_artwork.svg";
   currentSvgSourcePath=file.sourcePath||"";
   if(!animatorEnabled)setView("animator");
   const hasRig=editorElements(svg,'circle.pivot[connection]').some(pivot=>pivot.getAttribute("connection").trim()!=="center")||
     editorElements(svg,".pivot-center").length>0;
   const rigLoaded=hasRig&&readAnimatorRig(),rigError=hasRig&&!rigLoaded?$("animatorStatus").textContent:"";
   animatorBaseSvg=project.sourceSvg;
   if(animatorCenter&&project.centerOffset){
     animatorCenter.offset={x:Number(project.centerOffset.x)||0,y:Number(project.centerOffset.y)||0};
   }
   animatorFrames=project.frames.map(frame=>({angles:{...(frame?.angles||{})},scales:cloneAnimatorScales(frame?.scales),translations:{...(frame?.translations||{})}}));
   $("animatorFps").value=String(Math.max(1,Math.min(60,Number(project.fps)||8)));
   animatorFrameIndex=Number.isInteger(project.frameIndex)&&project.frameIndex>=0&&project.frameIndex<animatorFrames.length?project.frameIndex:-1;
   if(project.pose&&typeof project.pose==="object")applyAnimatorAngles(project.pose);
   else if(animatorFrameIndex>=0&&animatorFrames[animatorFrameIndex])applyAnimatorAngles(animatorFrames[animatorFrameIndex].angles);
   if(project.scales&&typeof project.scales==="object")applyAnimatorScales(project.scales);
   else if(animatorFrameIndex>=0&&animatorFrames[animatorFrameIndex])applyAnimatorScales(animatorFrames[animatorFrameIndex].scales);
   if(project.translations&&typeof project.translations==="object")applyAnimatorTranslations(project.translations);
   else if(animatorFrameIndex>=0&&animatorFrames[animatorFrameIndex])applyAnimatorTranslations(animatorFrames[animatorFrameIndex].translations);
   renderAnimatorFrames();resetAnimatorHistory();scheduleSessionSave();
   animatorStatus(`Loaded project with ${animatorFrames.length} frame(s)${
     rigLoaded?"":hasRig?`; joint controls unavailable: ${rigError}`:"; read pivots to enable joint controls"
   }.`,hasRig&&!rigLoaded);
 }catch(error){animatorStatus(`Could not load project: ${error.message||String(error)}`,true)}
}
function animatorPointerDown(event){
 if(!animatorEnabled||event.button!==0)return;
 if(event.target.closest?.("[data-editor-overlay],[data-editor-external-visual]"))return;
 const precise=event.ctrlKey||event.metaKey;
 const directSelectedHit=animatorRig.length&&!precise
   ?selected.find(element=>element===event.target||element.contains(event.target))
   :null;
 if(!animatorRig.length||precise||event.shiftKey||directSelectedHit){
   let target=precise?preciseSelectionElement(event.target):directSelectedHit||preferredSelectionElement(event.target);
   if(target&&svg?.contains(target)&&!target.hasAttribute("data-editor-wrapper"))target=animatorWrapperFor(target);
   else if(!target)target=event.target.closest?.("[data-editor-key]");
   if(!target)return;
   const selectedHit=selected.find(element=>element===target||element.contains(event.target));
   if(precise){
     const wasSelected=selected.includes(target)||!!selectedHit;
     select(selectedHit||target,{additive:true,toggle:true});
     if(wasSelected)return;
   }else if(selectedHit)target=selectedHit;
   else select(target,{additive:event.shiftKey});
   if(!animatorHistory.length)resetAnimatorHistory();
   buildTree();
   const items=topSelectedWrappers().map(wrapper=>{
     const element=wrapper.firstElementChild;
     if(!element)return null;
     const tx=animatorRig.length?Number(wrapper.dataset.animatorTx)||0:Number(wrapper.dataset.tx)||0;
     const ty=animatorRig.length?Number(wrapper.dataset.animatorTy)||0:Number(wrapper.dataset.ty)||0;
     const start=animatorRig.length?userPointAt(event.clientX,event.clientY):parentPoint(element,event.clientX,event.clientY);
     return{element,tx,ty,start};
   }).filter(Boolean);
   if(!items.length)return;
   event.preventDefault();
   animatorDrag={type:"translate",items,moved:false};
   event.currentTarget.setPointerCapture?.(event.pointerId);
   return;
 }
 if(animatorCenter&&event.target.closest?.("[data-animator-center-handle]")){
   event.preventDefault();selectAnimatorCenter();
   const point=userPointAt(event.clientX,event.clientY);
   animatorDrag={type:"center",startPoint:point,offset:{...animatorCenter.offset},moved:false};
   event.currentTarget.setPointerCapture?.(event.pointerId);
   return;
 }
 const jointHandle=event.target.closest?.("[data-animator-joint]");
 const handleBone=jointHandle&&animatorRig.find(item=>item.key===jointHandle.getAttribute("data-animator-joint"));
 if(handleBone){
   event.preventDefault();selectAnimatorBone(handleBone.key);
   if(animatorTool==="resize"){beginAnimatorResize(handleBone,event);event.currentTarget.setPointerCapture?.(event.pointerId);return}
   const pivot=getAnimatorJointScreenPoint(handleBone);if(!pivot)return;
   animatorDrag={bone:handleBone,startAngle:Math.atan2(event.clientY-pivot.y,event.clientX-pivot.x)*180/Math.PI,angle:handleBone.angle,moved:false};
   event.currentTarget.setPointerCapture?.(event.pointerId);
   return;
 }
 const target=event.target.closest?.("[data-editor-key]");if(!target)return;
 const bone=animatorBoneForTarget(target);
 if(!bone)return;
 event.preventDefault();selectAnimatorBone(bone.key);
 if(animatorTool==="resize"){beginAnimatorResize(bone,event);event.currentTarget.setPointerCapture?.(event.pointerId);return}
 const pivot=getAnimatorJointScreenPoint(bone);if(!pivot)return;
 animatorDrag={bone,startAngle:Math.atan2(event.clientY-pivot.y,event.clientX-pivot.x)*180/Math.PI,angle:bone.angle,moved:false};
 event.currentTarget.setPointerCapture?.(event.pointerId);
}
function beginAnimatorResize(bone,event){
 const point=userPointAt(event.clientX,event.clientY);
 const rootCtm=svg?.getScreenCTM();if(!rootCtm)return;
 const bounds=boundsInSvg(bone.element,rootCtm.inverse());
 animatorDrag={
   type:"resize",bone,startPoint:point,
   scaleX:bone.scaleX,scaleY:bone.scaleY,
   width:Math.max(bounds.right-bounds.left,1e-6),height:Math.max(bounds.bottom-bounds.top,1e-6),moved:false
 };
}
function animatorBoneForTarget(target){
 for(let element=target;element&&element!==svg;element=element.parentElement){
   const bone=animatorRig.find(item=>item.element===element);
   if(bone)return bone;
 }
 return null;
}
function animatorPointerMove(event){
 if(!animatorDrag)return;
 if(animatorDrag.type==="translate"){
   const translations=currentAnimatorTranslations();
   animatorDrag.items.forEach(item=>{
     const point=animatorRig.length?userPointAt(event.clientX,event.clientY):parentPoint(item.element,event.clientX,event.clientY);
     const wrapper=wrapperOf(item.element);
     const tx=item.tx+point.x-item.start.x,ty=item.ty+point.y-item.start.y;
     if(Math.hypot(tx-item.tx,ty-item.ty)>.001)animatorDrag.moved=true;
     if(animatorRig.length){
       translations[wrapper.getAttribute("data-editor-wrapper")]={x:normalizeTransformValue(tx),y:normalizeTransformValue(ty)};
     }else{
       wrapper.dataset.tx=String(normalizeTransformValue(tx));wrapper.dataset.ty=String(normalizeTransformValue(ty));
       wrapper.dataset.animatorTx=wrapper.dataset.tx;wrapper.dataset.animatorTy=wrapper.dataset.ty;
       renderTransform(item.element);
     }
   });
   if(animatorRig.length)applyAnimatorTranslations(translations);
   return;
 }
 if(animatorDrag.type==="center"){
   const point=userPointAt(event.clientX,event.clientY);
   const next={x:animatorDrag.offset.x+point.x-animatorDrag.startPoint.x,y:animatorDrag.offset.y+point.y-animatorDrag.startPoint.y};
   if(Math.hypot(next.x-animatorCenter.offset.x,next.y-animatorCenter.offset.y)>.001)animatorDrag.moved=true;
   animatorCenter.offset=next;applyAnimatorPose();
   return;
 }
 if(animatorDrag.type==="resize"){
   const {bone,startPoint,width,height,scaleX,scaleY}=animatorDrag;
   const point=userPointAt(event.clientX,event.clientY);
   const nextX=Math.max(.01,Math.min(100,scaleX*(1+(point.x-startPoint.x)/width)));
   const nextY=Math.max(.01,Math.min(100,scaleY*(1+(point.y-startPoint.y)/height)));
   if(Math.abs(nextX-bone.scaleX)>.001||Math.abs(nextY-bone.scaleY)>.001)animatorDrag.moved=true;
   changeAnimatorScale(bone,nextX,nextY,{record:false});
   return;
 }
 const {bone}=animatorDrag,pivot=getAnimatorJointScreenPoint(bone);if(!pivot)return;
 const angle=Math.atan2(event.clientY-pivot.y,event.clientX-pivot.x)*180/Math.PI;
 const nextAngle=animatorDrag.angle+normalizeAngle(angle-animatorDrag.startAngle);
 if(Math.abs(normalizeAngle(nextAngle-bone.angle))>.001)animatorDrag.moved=true;
 changeAnimatorAngle(nextAngle,{record:false});
}
function animatorPointerUp(){
 if(animatorDrag?.moved){
   if(animatorDrag.type==="translate"&&animatorFrameIndex>=0&&animatorFrames[animatorFrameIndex]){
     animatorFrames[animatorFrameIndex].translations=currentAnimatorTranslations();
     renderAnimatorFrames();
   }
   recordAnimatorHistory();scheduleSessionSave();
 }
 animatorDrag=null;
}
$("animatorRig").addEventListener("click",()=>readAnimatorRig());
$("animatorShowPivots").addEventListener("change",event=>$("animatorCanvas").classList.toggle("show-pivots",event.target.checked));
$("animatorAngle").addEventListener("input",event=>changeAnimatorAngle(event.target.value,{record:false}));
$("animatorAngle").addEventListener("change",recordAnimatorHistory);
$("animatorAngleNumber").addEventListener("change",event=>changeAnimatorAngle(event.target.value));
$("animatorReset").addEventListener("click",resetAnimatorJoint);
$("animatorResetPose").addEventListener("click",resetAnimatorPose);
$("animatorAddFrame").addEventListener("click",saveAnimatorPose);
$("animatorSavePose").addEventListener("click",()=>saveAnimatorSvg(false));
$("animatorSaveAnimated").addEventListener("click",()=>saveAnimatorSvg(true));
$("animatorSaveProject").addEventListener("click",saveAnimatorProject);
$("animatorLoadProject").addEventListener("click",()=>$("animatorProjectFile").click());
$("animatorProjectFile").addEventListener("change",event=>{
 const file=event.target.files?.[0];if(file)loadAnimatorProject(file);event.target.value="";
});
$("animatorPrev").addEventListener("click",()=>selectAnimatorFrame((animatorFrameIndex-1+animatorFrames.length)%animatorFrames.length));
$("animatorNext").addEventListener("click",()=>selectAnimatorFrame((animatorFrameIndex+1)%animatorFrames.length));
$("animatorDuplicateFrame").addEventListener("click",()=>{
 if(animatorFrameIndex<0)return;
 if(animatorPlayback)stopAnimatorPlayback();
 animatorFrames.splice(animatorFrameIndex+1,0,{
   angles:{...animatorFrames[animatorFrameIndex].angles},
   scales:cloneAnimatorScales(animatorFrames[animatorFrameIndex].scales),
   translations:{...(animatorFrames[animatorFrameIndex].translations||{})}
 });
 selectAnimatorFrame(animatorFrameIndex+1);
 recordAnimatorHistory();
});
$("animatorDeleteFrame").addEventListener("click",()=>{
 if(animatorFrameIndex<0)return;
 if(animatorPlayback)stopAnimatorPlayback();
 animatorFrames.splice(animatorFrameIndex,1);
 animatorFrameIndex=animatorFrames.length?Math.min(animatorFrameIndex,animatorFrames.length-1):-1;
 if(animatorFrameIndex>=0){
   applyAnimatorAngles(animatorFrames[animatorFrameIndex].angles);
   applyAnimatorScales(animatorFrames[animatorFrameIndex].scales);
   applyAnimatorTranslations(animatorFrames[animatorFrameIndex].translations);
 }
 renderAnimatorFrames();recordAnimatorHistory();scheduleSessionSave();
});
$("animatorPlay").addEventListener("click",toggleAnimatorPlayback);
$("animatorRotateMode").addEventListener("click",()=>setAnimatorTool("rotate"));
$("animatorResizeMode").addEventListener("click",()=>setAnimatorTool("resize"));
$("animatorCanvas").addEventListener("pointerdown",animatorPointerDown);
document.addEventListener("pointermove",animatorPointerMove);
document.addEventListener("pointerup",animatorPointerUp);
$("animatorFps").addEventListener("change",scheduleSessionSave);
function openSessionDatabase(){
 return new Promise((resolve,reject)=>{
   if(!window.indexedDB){reject(new Error("Session storage is unavailable in this browser."));return}
   const request=indexedDB.open(SESSION_DATABASE,1);
   request.onupgradeneeded=()=>request.result.createObjectStore(SESSION_STORE);
   request.onsuccess=()=>resolve(request.result);
   request.onerror=()=>reject(request.error||new Error("Could not open session storage."));
 });
}
async function useSessionStore(operation,value){
 const database=await openSessionDatabase();
 try{
   return await new Promise((resolve,reject)=>{
     const transaction=database.transaction(SESSION_STORE,operation==="get"?"readonly":"readwrite");
     const store=transaction.objectStore(SESSION_STORE);
     const request=operation==="get"?store.get(SESSION_KEY):operation==="put"?store.put(value,SESSION_KEY):store.delete(SESSION_KEY);
     request.onsuccess=()=>resolve(request.result);
     request.onerror=()=>reject(request.error||new Error("Session storage request failed."));
     transaction.onabort=()=>reject(transaction.error||new Error("Session storage transaction failed."));
   });
 }finally{database.close()}
}
async function readSavedSession(){
 const api=window.pywebview?.api;
 if(typeof api?.get_session_state==="function"){
   const result=await api.get_session_state();
   if(result?.error)throw new Error(result.error);
   return result||{enabled:true,session:null};
 }
 let enabled=true;
 try{
   const setting=localStorage.getItem("continueSession");
   if(setting!==null)enabled=setting==="true";
 }catch(error){console.warn("Could not read the session setting:",error)}
 return{enabled,session:enabled?await useSessionStore("get"):null};
}
async function persistSession(session){
 const api=window.pywebview?.api;
 if(typeof api?.save_session==="function"){
   const result=await api.save_session(session);
   if(result?.error)throw new Error(result.error);
   return;
 }
 await useSessionStore("put",session);
}
async function removeSavedSession(){
 clearTimeout(sessionSaveTimer);
 await sessionWriteQueue;
 const api=window.pywebview?.api;
 if(typeof api?.set_continue_session==="function"){
   const result=await api.set_continue_session(false);
   if(result?.error)throw new Error(result.error);
   return;
 }
 await useSessionStore("delete");
 try{localStorage.setItem("continueSession","false")}
 catch(error){console.warn("Could not save the session setting:",error)}
}
async function enableSessionPersistence(){
 const api=window.pywebview?.api;
 if(typeof api?.set_continue_session==="function"){
   const result=await api.set_continue_session(true);
   if(result?.error)throw new Error(result.error);
 }else{
   try{localStorage.setItem("continueSession","true")}
   catch(error){console.warn("Could not save the session setting:",error)}
 }
}
function scheduleSessionSave(){
 if(!sessionReady||!continueSession)return;
 clearTimeout(sessionSaveTimer);
 sessionSaveTimer=setTimeout(flushSessionSave,400);
}
function flushSessionSave(){
 if(!sessionReady||!continueSession)return;
 clearTimeout(sessionSaveTimer);sessionSaveTimer=null;
 const host=builderEnabled?$("bldCanvas"):animatorEnabled?$("animatorCanvas"):$("canvas");
 const session={
   version:1,
   svg:svg?(animatorEnabled&&animatorBaseSvg?animatorBaseSvg:serializeSvg(null,{preserveLinkedContent:true})):"",
   code:$("codeEditor").value,
   codeDirty,
   fileName:currentSaveName,
   svgSourcePath:currentSvgSourcePath,
   view:{visualEnabled,codeEnabled,builderEnabled,animatorEnabled},
   viewport:{zoom,panX,scrollTop:host.scrollTop,scrollLeft:host.scrollLeft},
   selected:selected.map(element=>element.getAttribute("data-editor-key")).filter(Boolean),
   mode,
   animationsStopped:svgAnimationsStopped,
   imageConversionStrategy:imageConversionStrategy(),
   roundTransformNumbers,
   integerNumbers,
   animator:animatorBaseSvg||animatorFrames.length||animatorRig.length?{
     sourceSvg:animatorBaseSvg,
     frames:animatorFrames.map(frame=>({angles:{...frame.angles},scales:cloneAnimatorScales(frame.scales),translations:{...(frame.translations||{})}})),
     frameIndex:animatorFrameIndex,
     selectedId:animatorSelectedId,
     fps:Number($("animatorFps").value)||8,
     pose:currentAnimatorPose(),
     scales:currentAnimatorScales(),
     translations:currentAnimatorTranslations(),
     tool:animatorTool,
     centerOffset:animatorCenter?{...animatorCenter.offset}:null
   }:null
 };
 const write=sessionWriteQueue.then(()=>persistSession(session));
 sessionWriteQueue=write.catch(error=>{
   console.warn("Could not save the editing session:",error);
   $("codeStatus").textContent=`Session autosave failed: ${error.message}`;
 });
}
async function initializeSession(){
 let session=null;
 try{
   const saved=await readSavedSession();
   continueSession=saved.enabled!==false;
   session=continueSession?saved.session:null;
   let localRoundPreference=null;
   try{
     const value=localStorage.getItem("roundTransformNumbers");
     if(value==="true"||value==="false")localRoundPreference=value==="true";
   }catch(error){console.warn("Could not read the round numbers preference:",error)}
   let localIntegerPreference=null;
   try{
     const value=localStorage.getItem("integerNumbers");
     if(value==="true"||value==="false")localIntegerPreference=value==="true";
   }catch(error){console.warn("Could not read the integer preference:",error)}
   let desktopRoundPreference=null;
   const roundSettingsApi=window.pywebview?.api;
   if(typeof roundSettingsApi?.get_round_transform_numbers==="function"){
     const result=await roundSettingsApi.get_round_transform_numbers();
     if(result?.error)throw new Error(result.error);
     if(typeof result?.enabled==="boolean"&&result.configured!==false)desktopRoundPreference=result.enabled;
   }
   let desktopIntegerPreference=null;
   if(typeof roundSettingsApi?.get_integer_numbers==="function"){
     const result=await roundSettingsApi.get_integer_numbers();
     if(result?.error)throw new Error(result.error);
     if(typeof result?.enabled==="boolean"&&result.configured!==false)desktopIntegerPreference=result.enabled;
   }
   if(!roundTransformNumbersChangedByUser){
     const savedRoundPreference=desktopRoundPreference??localRoundPreference??
       (typeof session?.roundTransformNumbers==="boolean"?session.roundTransformNumbers:false);
     roundTransformNumbers=savedRoundPreference;
     roundTransformNumbersPreferenceLoaded=desktopRoundPreference!==null||localRoundPreference!==null;
     $("roundTransformNumbers").checked=roundTransformNumbers;
     if(!roundTransformNumbersPreferenceLoaded){
       roundTransformNumbersPreferenceLoaded=true;
       persistRoundTransformNumbers(roundTransformNumbers).catch(error=>{
         console.warn("Could not persist the restored round numbers preference:",error);
         $("codeStatus").textContent=`Could not persist Round numbers setting: ${error.message}`;
       });
     }
   }
   if(!integerNumbersChangedByUser){
     integerNumbers=desktopIntegerPreference??localIntegerPreference??
       (typeof session?.integerNumbers==="boolean"?session.integerNumbers:false);
     integerNumbersPreferenceLoaded=desktopIntegerPreference!==null||localIntegerPreference!==null;
     if(integerNumbers)roundTransformNumbers=false;
     $("integerNumbers").checked=integerNumbers;
     $("roundTransformNumbers").checked=roundTransformNumbers;
     if(!integerNumbersPreferenceLoaded){
       integerNumbersPreferenceLoaded=true;
       persistIntegerNumbers(integerNumbers).catch(error=>{
         console.warn("Could not persist the restored integer preference:",error);
         $("codeStatus").textContent=`Could not persist Integer setting: ${error.message}`;
       });
     }
   }
   let localStrategy=null;
   try{
     const value=localStorage.getItem("imageConversionStrategy");
     if(["vectorized","pixelized"].includes(value))localStrategy=value;
   }catch(error){console.warn("Could not read the image conversion preference:",error)}
   let persistedStrategy=null;
   const api=window.pywebview?.api;
   if(typeof api?.get_image_conversion_strategy==="function"){
     const result=await api.get_image_conversion_strategy();
     if(result?.error)throw new Error(result.error);
     if(["vectorized","pixelized"].includes(result?.strategy))persistedStrategy=result.strategy;
   }
   const sessionStrategy=session&&["vectorized","pixelized"].includes(session.imageConversionStrategy)?session.imageConversionStrategy:null;
   const strategy=persistedStrategy||localStrategy||sessionStrategy;
   if(strategy){
     document.querySelector(`input[name="imageConversionStrategy"][value="${strategy}"]`).checked=true;
     try{localStorage.setItem("imageConversionStrategy",strategy)}
     catch(error){console.warn("Could not save the restored image conversion preference:",error)}
     if(typeof api?.set_image_conversion_strategy==="function"&&strategy!==persistedStrategy){
       const result=await api.set_image_conversion_strategy(strategy);
       if(result?.error)throw new Error(result.error);
     }
   }
 }catch(error){
   console.warn("Could not restore the editing session:",error);
   $("codeStatus").textContent=`Could not restore the previous session: ${error.message}`;
 }
 $("continueSession").checked=continueSession;
 if(session&&session.version===1&&typeof session.svg==="string"&&session.svg){
   const parsedDocument=new DOMParser().parseFromString(session.svg,"image/svg+xml");
   const root=parsedDocument.documentElement;
   if(root?.localName==="svg"){
     const view=session.view||{};
     visualEnabled=view.visualEnabled!==false;
     codeEnabled=view.codeEnabled===true;
     builderEnabled=view.builderEnabled===true;
     animatorEnabled=view.animatorEnabled===true;
     if(animatorEnabled){visualEnabled=false;builderEnabled=false}
     if(!visualEnabled&&!codeEnabled&&!builderEnabled&&!animatorEnabled)visualEnabled=true;
     svgAnimationsStopped=session.animationsStopped===true;
     currentSaveName=typeof session.fileName==="string"?session.fileName:"edited_artwork.svg";
     currentSvgSourcePath=typeof session.svgSourcePath==="string"?session.svgSourcePath:"";
     loadSvg(session.svg,{parsedDocument});
     if(typeof session.code==="string")$("codeEditor").value=session.code;
     codeDirty=session.codeDirty===true;
     resetCodeHistory($("codeEditor").value);
     const viewport=session.viewport||{};
     zoom=Number.isFinite(viewport.zoom)?Math.max(.15,Math.min(5,viewport.zoom)):1;
     panX=Number.isFinite(viewport.panX)?viewport.panX:0;
     applyZoom();
     const host=builderEnabled?$("bldCanvas"):animatorEnabled?$("animatorCanvas"):$("canvas");
     host.scrollTop=Number.isFinite(viewport.scrollTop)?viewport.scrollTop:0;
     host.scrollLeft=Number.isFinite(viewport.scrollLeft)?viewport.scrollLeft:0;
     const selectedKeys=new Set(Array.isArray(session.selected)?session.selected:[]);
     selected=editorElements(svg,"[data-editor-key]").filter(element=>selectedKeys.has(element.getAttribute("data-editor-key")));
     selected.forEach(element=>element.classList.add("editor-selected"));
     refreshSelectionOverlay();
     mode=["move","rotate","resize"].includes(session.mode)?session.mode:"move";
     setMode(mode);
     updateTreeSelection();
     updateAnimationStopButton();
     updateViewLayout();
     if(codeDirty)scheduleCodeHighlight();
     if(session.animator){
       const savedAnimator=session.animator;
       const savedBaseSvg=typeof savedAnimator.sourceSvg==="string"&&savedAnimator.sourceSvg?savedAnimator.sourceSvg:session.svg;
       const restoredFrames=Array.isArray(savedAnimator.frames)
         ?savedAnimator.frames.filter(frame=>frame&&frame.angles&&typeof frame.angles==="object")
           .map(frame=>({angles:{...frame.angles},scales:cloneAnimatorScales(frame.scales),translations:{...(frame.translations||{})}}))
         :[];
       animatorBaseSvg=savedBaseSvg;
       animatorFrames=restoredFrames;
       $("animatorFps").value=String(Math.max(1,Math.min(60,Number(savedAnimator.fps)||8)));
       animatorSelectedId=typeof savedAnimator.selectedId==="string"?savedAnimator.selectedId:"";
       if(savedAnimator.tool==="resize"||savedAnimator.tool==="rotate")setAnimatorTool(savedAnimator.tool);
       animatorFrameIndex=Number.isInteger(savedAnimator.frameIndex)&&savedAnimator.frameIndex>=0&&savedAnimator.frameIndex<restoredFrames.length
         ?savedAnimator.frameIndex:-1;
       if(animatorEnabled){
         readAnimatorRig({saveBase:false});
         animatorFrames=restoredFrames;animatorBaseSvg=savedBaseSvg;
         if(savedAnimator.pose&&typeof savedAnimator.pose==="object"){
           animatorRig.forEach(bone=>{bone.angle=normalizeAngle(Number(savedAnimator.pose[bone.key]??savedAnimator.pose[bone.childId])||0)});
           applyAnimatorPose();
         }
         if(savedAnimator.scales&&typeof savedAnimator.scales==="object")applyAnimatorScales(savedAnimator.scales);
         if(savedAnimator.translations&&typeof savedAnimator.translations==="object")applyAnimatorTranslations(savedAnimator.translations);
         if(animatorCenter&&savedAnimator.centerOffset){
           animatorCenter.offset={x:Number(savedAnimator.centerOffset.x)||0,y:Number(savedAnimator.centerOffset.y)||0};
         }
         renderAnimatorTree();
         if(animatorSelectedId===ANIMATOR_CENTER_ID)selectAnimatorCenter();
         else selectAnimatorBone(animatorSelectedId);
       }
       renderAnimatorFrames();
       resetAnimatorHistory();
     }
   }else{
     console.warn("The saved session does not contain a valid SVG document.");
     loadSvg('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 300" width="300" height="300"></svg>');
     if(codeEnabled)syncCodeFromVisual();
   }
 }else if(!svg){
   const tpl='<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 300" width="300" height="300">\n</svg>';
   loadSvg(tpl);
   if(codeEnabled)syncCodeFromVisual();
 }
 sessionReady=true;
 if(roundTransformNumbersChangedByUser)scheduleSessionSave();
}
$("continueSession").addEventListener("change",async event=>{
 continueSession=event.target.checked;
 try{
   if(continueSession)await enableSessionPersistence();
   else await removeSavedSession();
   $("codeStatus").textContent=continueSession?"Session continuation enabled.":"Saved session removed; continuation disabled.";
   if(continueSession)scheduleSessionSave();
 }catch(error){
   continueSession=!event.target.checked;event.target.checked=continueSession;
   $("codeStatus").textContent=`Could not update session settings: ${error.message}`;
 }
});
document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="hidden")flushSessionSave()});
window.addEventListener("pagehide",flushSessionSave);
function recordCodeEdit(largeDocument=false){
 const value=$("codeEditor").value;
 if(restoringCodeHistory||value===lastCodeSnapshot)return;
 if(largeDocument||isLargeCodeDocument(lastCodeSnapshot)){resetCodeHistory(value);return}
 codeUndoStack.push(lastCodeSnapshot);codeUndoBytes+=lastCodeSnapshot.length*2;
 while(codeUndoStack.length>500||codeUndoBytes>MAX_HISTORY_BYTES)codeUndoBytes-=codeUndoStack.shift().length*2;
 codeRedoStack=[];codeRedoBytes=0;lastCodeSnapshot=value;
}
function restoreCodeEdit(direction){
 const editor=$("codeEditor"),current=editor.value;
 const source=direction==="undo"?codeUndoStack:codeRedoStack,destination=direction==="undo"?codeRedoStack:codeUndoStack;
 const sourceIsUndo=direction==="undo";
 if(!source.length)return false;
 destination.push(current);
 if(sourceIsUndo)codeRedoBytes+=current.length*2;else codeUndoBytes+=current.length*2;
 const value=source.pop();
 if(sourceIsUndo)codeUndoBytes-=value.length*2;else codeRedoBytes-=value.length*2;
 let destinationBytes=sourceIsUndo?codeRedoBytes:codeUndoBytes;
 while(destination.length>500||destinationBytes>MAX_HISTORY_BYTES)destinationBytes-=destination.shift().length*2;
 if(sourceIsUndo)codeRedoBytes=destinationBytes;else codeUndoBytes=destinationBytes;
 restoringCodeHistory=true;editor.value=value;lastCodeSnapshot=value;restoringCodeHistory=false;
 codeDirty=true;editor.dispatchEvent(new Event("input",{bubbles:true}));return true;
}
function updateViewLayout(focusCode=false){
 const main=document.querySelector("main");
 $("visualView").hidden=toolsEnabled||!visualEnabled;$("codeView").hidden=toolsEnabled||!codeEnabled;
 const bv=$("builderView");if(bv)bv.hidden=toolsEnabled||!builderEnabled;
 const av=$("animatorView");if(av)av.hidden=toolsEnabled||!animatorEnabled;
 const tv=$("toolsView");if(tv)tv.hidden=!toolsEnabled;
 $("editorFileActions").hidden=toolsEnabled;
 $("animatorCanvas").classList.toggle("show-pivots",$("animatorShowPivots").checked);
 $("visualTab").classList.toggle("active",!toolsEnabled&&visualEnabled);$("codeTab").classList.toggle("active",!toolsEnabled&&codeEnabled);
 const bt=$("builderTab");if(bt)bt.classList.toggle("active",builderEnabled);
 const at=$("animatorTab");if(at)at.classList.toggle("active",animatorEnabled);
 const tt=$("toolsTab");if(tt)tt.classList.toggle("active",toolsEnabled);
 $("visualTab").setAttribute("aria-pressed",String(!toolsEnabled&&visualEnabled));$("codeTab").setAttribute("aria-pressed",String(!toolsEnabled&&codeEnabled));
 if(bt){bt.classList.toggle("active",!toolsEnabled&&builderEnabled);bt.setAttribute("aria-pressed",String(!toolsEnabled&&builderEnabled))}
 if(at){at.classList.toggle("active",!toolsEnabled&&animatorEnabled);at.setAttribute("aria-pressed",String(!toolsEnabled&&animatorEnabled))}
 if(tt)tt.setAttribute("aria-pressed",String(toolsEnabled));
 const hasLeft = visualEnabled||builderEnabled||animatorEnabled;
 main.classList.toggle("tools-mode",toolsEnabled);
 main.classList.toggle("split-view",!toolsEnabled&&hasLeft&&codeEnabled);main.classList.toggle("single-view",toolsEnabled||!(hasLeft&&codeEnabled));
 main.classList.toggle("split-builder-code",!toolsEnabled&&builderEnabled&&codeEnabled);
 main.classList.toggle("split-animator-code",!toolsEnabled&&animatorEnabled&&codeEnabled);
 if(focusCode&&codeEnabled)$("codeEditor").focus();
 scheduleSessionSave();
}
function syncCodeFromVisual(){
 if(!svg)return;
 const value=serializeSvg(),editor=$("codeEditor");
 if(editor.value!==value){editor.value=value;resetCodeHistory(value);}
 $("codeStatus").textContent="SVG code synchronized with the visual editor.";$("codeError").textContent="";codeDirty=false;
 scheduleCodeHighlight();
}
async function setView(view){
 if(view==="tools"){
   toolsEnabled=true;
   updateViewLayout(false);
   return;
 }
 if(toolsEnabled){
   const activeView=visualEnabled?"visual":builderEnabled?"builder":animatorEnabled?"animator":"code";
   toolsEnabled=false;
   updateViewLayout(false);
   if(view===activeView)return;
 }
 if(view==="visual"){
   const enabling=!visualEnabled;
   if(!enabling){
     if(!codeEnabled) return;
     visualEnabled=false;
   } else {
     visualEnabled=true; builderEnabled=false;animatorEnabled=false;
     if(svg){ $("bldCanvas")?.replaceChildren();$("animatorCanvas")?.replaceChildren();$("canvas")?.replaceChildren(svg); }
     if(codeEnabled && !codeDirty) syncCodeFromVisual();
   }
   updateViewLayout(false);
   if(visualEnabled) $("canvas")?.focus();
   return;
 }
 if(view==="builder"){
   const enabling=!builderEnabled;
   if(!enabling){
     if(!codeEnabled) return;
     builderEnabled=false;
   } else {
     builderEnabled=true; visualEnabled=false;animatorEnabled=false;
     if(svg){ $("canvas")?.replaceChildren();$("animatorCanvas")?.replaceChildren();$("bldCanvas")?.replaceChildren(svg); }
     if(codeEnabled && !codeDirty) syncCodeFromVisual();
   }
   updateViewLayout(false);
   return;
 }
 if(view==="animator"){
   const enabling=!animatorEnabled;
   if(!enabling){
     if(!codeEnabled)return;
     animatorEnabled=false;
   }else{
     animatorEnabled=true;visualEnabled=false;builderEnabled=false;
     if(svg&&!animatorBaseSvg)animatorBaseSvg=serializeAnimatorBaseSvg();
     if(svg&&!animatorRig.length&&animatorFrames.some(frame=>Object.keys(frame.angles||{}).length)){
       const savedFrames=animatorFrames;
       const savedIndex=animatorFrameIndex;
       const savedBaseSvg=animatorBaseSvg;
       const rigLoaded=readAnimatorRig();
       const readBaseSvg=animatorBaseSvg;
       animatorFrames=savedFrames;animatorFrameIndex=savedIndex;
       animatorBaseSvg=rigLoaded?readBaseSvg:savedBaseSvg||readBaseSvg;
       if(rigLoaded&&savedIndex>=0&&savedIndex<animatorFrames.length){
         const frame=animatorFrames[savedIndex];
         applyAnimatorAngles(frame.angles);applyAnimatorScales(frame.scales);applyAnimatorTranslations(frame.translations);
       }
     }
     if(svg&&!animatorHistory.length)resetAnimatorHistory();
     if(svg){$("canvas").replaceChildren();$("bldCanvas").replaceChildren();$("animatorCanvas").replaceChildren(svg);refreshViewBoxOverlay()}
     if(codeEnabled&&!codeDirty)syncCodeFromVisual();
   }
   updateViewLayout(false);
   if(animatorEnabled)renderAnimatorFrames();
   return;
 }
 if(view==="code"){
   const enabling=!codeEnabled;
   if(!enabling){
     if(!visualEnabled && !builderEnabled&&!animatorEnabled) return;
     if((visualEnabled||builderEnabled||animatorEnabled)&&codeDirty&&!(await applyCode()))return;
     codeEnabled=false;
   } else {
     codeEnabled=true;
     if(!codeDirty) syncCodeFromVisual();
   }
   updateViewLayout(codeEnabled && !(visualEnabled||builderEnabled||animatorEnabled));
   if(codeEnabled && !(visualEnabled||builderEnabled||animatorEnabled)) $("codeEditor")?.focus();
   else if(codeEnabled&&(builderEnabled||visualEnabled)&&selected.length)navigateCodeToElement(selected[0]);
   return;
 }
}
async function applyCode(){
 const source=$("codeEditor").value;
 if(!source.trim()){ $("codeError").textContent="Paste or type an SVG document before applying it.";return false; }
 const doc=new DOMParser().parseFromString(source,"image/svg+xml");
 const err=doc.documentElement?.localName==="parsererror"?doc.documentElement:null;
 if(err||doc.documentElement?.localName!=="svg"){
   $("codeError").textContent="Invalid SVG: "+(err?.textContent?.replace(/\s+/g," ").slice(0,260)||"the document must have an <svg> root element.");
   return false;
 }
 try{
   const previewSource=currentSvgSourcePath?(await inlineSvgGroupReferences(source,currentSvgSourcePath)).source:source;
   if($("codeEditor").value!==source)return false;
   $("codeError").textContent="";
   if(!loadSvg(previewSource))return false;
   $("codeStatus").textContent="Code applied to the visual editor.";codeDirty=false;resetCodeHistory(source);return true;
 }catch(error){
   $("codeError").textContent=`Could not resolve linked SVG backgrounds: ${error.message}`;
   return false;
 }
}
$("visualTab").onclick=()=>setView("visual");$("codeTab").onclick=()=>setView("code");
const _bldTab=$("builderTab");if(_bldTab)_bldTab.onclick=()=>setView("builder");
const _animatorTab=$("animatorTab");if(_animatorTab)_animatorTab.onclick=()=>setView("animator");
$("toolsTab").onclick=()=>setView("tools");
updateViewLayout();renderCodeHighlight();
initializeSession().catch(error=>{
 console.error("Could not initialize the editing session:",error);
 $("codeStatus").textContent=`Could not initialize session: ${error.message}`;
 if(!svg)loadSvg('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 300" width="300" height="300"></svg>');
 sessionReady=true;
});
$("codeEditor").addEventListener("input",()=>{
 const editor=$("codeEditor"),largeDocument=isLargeCodeDocument(editor.value);
 recordCodeEdit(largeDocument);
 codeDirty=true;$("codeStatus").textContent="Code changes pending";
 scheduleSessionSave();
 scheduleCodeHighlight();
 if(previewTimer)clearTimeout(previewTimer);
 if(largeDocument&&(visualEnabled||builderEnabled||animatorEnabled)&&codeEnabled){
   $("codeStatus").textContent="Large SVG: automatic preview paused. Use Apply Code to update the canvas.";
   return;
 }
 if((visualEnabled||builderEnabled||animatorEnabled)&&codeEnabled){
   previewTimer=setTimeout(async()=>{
     const source=$("codeEditor").value,doc=new DOMParser().parseFromString(source,"image/svg+xml"),err=doc.documentElement?.localName==="parsererror"?doc.documentElement:null;
     if(err||doc.documentElement?.localName!=="svg"){$("codeStatus").textContent="Preview waiting for valid SVG";return;}
     const editor=$("codeEditor"),hadFocus=document.activeElement===editor;
     try{
       const previewSource=currentSvgSourcePath?(await inlineSvgGroupReferences(source,currentSvgSourcePath)).source:source;
       if(editor.value!==source)return;
       const start=editor.selectionStart,end=editor.selectionEnd,scroll=editor.scrollTop;
       loadSvg(previewSource,{preserveViewport:true});codeDirty=false;lastCodeSnapshot=source;
       $("codeStatus").textContent="Preview updated automatically";$("codeError").textContent="";
       if(hadFocus)editor.focus();
       editor.setSelectionRange(start,end);editor.scrollTop=scroll;
     }catch(error){
       if(editor.value===source)$("codeStatus").textContent=`Preview could not resolve linked SVG backgrounds: ${error.message}`;
     }
   },400);
 }
});
function formatSvgSource(source){
 const doc=new DOMParser().parseFromString(source,"image/svg+xml");
 const root=doc.documentElement;
 if(root?.localName==="parsererror"||root?.localName!=="svg"){
   throw new Error("Invalid SVG: the document must have an <svg> root element.");
 }
 const serializer=new XMLSerializer();
 const textSensitiveElements=new Set(["text","tspan","textpath","title","desc","style","script","foreignobject","metadata"]);
 const svgNamespace="http://www.w3.org/2000/svg";
 function serializeNode(node,inheritedDefaultNamespace=node.parentElement?.lookupNamespaceURI(null)){
   const serialized=serializer.serializeToString(node);
   if(node.nodeType!==Node.ELEMENT_NODE||node===root||node.namespaceURI!==svgNamespace||
      inheritedDefaultNamespace!==svgNamespace)return serialized;
   let tagEnd=-1,quote="";
   for(let index=0;index<serialized.length;index++){
     const character=serialized[index];
     if(quote){
       if(character===quote)quote="";
     }else if(character==="\""||character==="'")quote=character;
     else if(character===">"){tagEnd=index;break}
   }
   if(tagEnd<0)return serialized;
   const opening=serialized.slice(0,tagEnd).replace(/\s+xmlns="http:\/\/www\.w3\.org\/2000\/svg"/u,"");
   return opening+serialized.slice(tagEnd);
 }
 function removeRedundantSvgNamespaces(element){
   for(const child of element.children){
     if(child.namespaceURI===svgNamespace&&child.hasAttribute("xmlns")&&
        child.getAttribute("xmlns")===svgNamespace&&
        child.parentElement?.lookupNamespaceURI(null)===svgNamespace){
       child.removeAttribute("xmlns");
     }
     removeRedundantSvgNamespaces(child);
   }
 }
 removeRedundantSvgNamespaces(root);
 function formatNode(node,depth,preserveWhitespace=false){
   const indent="  ".repeat(depth);
   if(node.nodeType!==Node.ELEMENT_NODE)return indent+serializeNode(node);
   const space=node.getAttributeNS("http://www.w3.org/XML/1998/namespace","space");
   preserveWhitespace=space==="preserve"||(space!=="default"&&preserveWhitespace)||
     textSensitiveElements.has(node.localName.toLowerCase());
   if(preserveWhitespace)return indent+serializeNode(node);
   const elementChildren=[...node.childNodes].filter(child=>child.nodeType===Node.ELEMENT_NODE);
   const hasText=[...node.childNodes].some(child=>
     (child.nodeType===Node.TEXT_NODE&&/\S/.test(child.nodeValue||""))||
     child.nodeType===Node.CDATA_SECTION_NODE
   );
   if(!elementChildren.length||hasText)return indent+serializeNode(node);
   const opening=serializeNode(node.cloneNode(false),node.parentElement?.lookupNamespaceURI(null)).replace(/\s*\/>$/u,">");
   const children=[...node.childNodes]
     .filter(child=>!(child.nodeType===Node.TEXT_NODE&&!(child.nodeValue||"").trim()))
     .map(child=>formatNode(child,depth+1,preserveWhitespace));
   return `${indent}${opening}\n${children.join("\n")}\n${indent}</${node.nodeName}>`;
 }
 const declaration=source.match(/^\s*(<\?xml[\s\S]*?\?>)/i)?.[1];
 const parts=[...(declaration?[declaration]:[])];
 [...doc.childNodes].forEach(node=>{
   if(node.nodeType===Node.TEXT_NODE&&!(node.nodeValue||"").trim())return;
   parts.push(formatNode(node,0));
 });
 return parts.join("\n");
}
function toggleCodeComment(editor){
 const source=editor.value,start=editor.selectionStart,end=editor.selectionEnd;
 const blockStart=source.lastIndexOf("\n",Math.max(0,start-1))+1;
 const selectionEndForLine=end>start&&source[end-1]==="\n"?end-1:end;
 let blockEnd=source.indexOf("\n",selectionEndForLine);
 if(blockEnd<0)blockEnd=source.length;else blockEnd++;
 const block=source.slice(blockStart,blockEnd),lineEnding=block.endsWith("\n")?"\n":"";
 const content=lineEnding?block.slice(0,-1):block;
 const trimmed=content.trim();
 let replacement,selectionStart,selectionEnd;
 const multilineMatch=/^(\s*)<!--\n([\s\S]*?)\n\1-->$/.exec(content);
 const inlineMatch=/^(\s*)<!-- ([\s\S]*?) -->(\s*)$/.exec(content);
 if(multilineMatch){
   replacement=multilineMatch[2]+lineEnding;
   selectionStart=blockStart+multilineMatch[1].length;
   selectionEnd=selectionStart+multilineMatch[2].length;
 }else if(inlineMatch){
   replacement=inlineMatch[1]+inlineMatch[2]+inlineMatch[3]+lineEnding;
   selectionStart=blockStart+inlineMatch[1].length;
   selectionEnd=selectionStart+inlineMatch[2].length;
 }else{
   if(!trimmed)return;
   if(content.includes("--")){
     $("codeStatus").textContent="Cannot comment this selection: XML comments cannot contain '--'.";
     return;
   }
   const indent=content.match(/^\s*/)?.[0]||"";
   const selectedContent=content.slice(indent.length);
   if(selectedContent.includes("\n")){
     replacement=`${indent}<!--\n${selectedContent}\n${indent}-->${lineEnding}`;
     selectionStart=blockStart+indent.length;
     selectionEnd=selectionStart+selectedContent.length;
   }else{
     replacement=`${indent}<!-- ${selectedContent} -->${lineEnding}`;
     selectionStart=blockStart+indent.length+5;
     selectionEnd=selectionStart+selectedContent.length;
   }
 }
 editor.setRangeText(replacement,blockStart,blockEnd,"select");
 editor.dispatchEvent(new Event("input",{bubbles:true}));
 editor.setSelectionRange(selectionStart,selectionEnd);
 editor.focus();
 $("codeStatus").textContent=trimmed.startsWith("<!--")?"SVG comment removed.":"SVG comment added.";
}
$("codeEditor").addEventListener("keydown",e=>{
 const mod=e.ctrlKey||e.metaKey,key=e.key.toLowerCase();
 if(mod&&key==="/"){
   e.preventDefault();toggleCodeComment(e.target);return;
 }
 if(mod&&!e.shiftKey&&key==="f"){
   e.preventDefault();openCodeFind();return;
 }
 if(e.key==="Escape"&&!$("codeFindBar").hidden){
   e.preventDefault();closeCodeFind();return;
 }
 if(mod&&e.shiftKey&&key==="f"){
   e.preventDefault();
   try{
     const editor=e.target;
     editor.value=formatSvgSource(editor.value);
     editor.dispatchEvent(new Event("input",{bubbles:true}));
     $("codeStatus").textContent="SVG code formatted.";
     $("codeError").textContent="";
   }catch(error){
     $("codeError").textContent=error?.message||String(error);
     $("codeStatus").textContent="Could not format the SVG.";
   }
   return;
 }
 if(mod&&key==="x"){
   const ed=e.target;
   if(ed.selectionStart===ed.selectionEnd){
     e.preventDefault();
     const val=ed.value, start=ed.selectionStart;
     const lineStart=val.lastIndexOf('\n', start-1)+1;
     let lineEnd=val.indexOf('\n', start);
     if(lineEnd<0) lineEnd=val.length; else lineEnd+=1;
     const line=val.slice(lineStart, lineEnd);
     try{ navigator.clipboard.writeText(line); }catch(_){}
     ed.setSelectionRange(lineStart, lineEnd);
     document.execCommand('cut');
     return;
   }
   // has selection, let default cut
 }
 if(mod&&key==="z"){if(restoreCodeEdit(e.shiftKey?"redo":"undo"))e.preventDefault();return;}
 if(mod&&key==="y"){if(restoreCodeEdit("redo"))e.preventDefault();return;}
 if(mod&&key==="s"){e.preventDefault();exportSvg();return;}
 if(mod&&key==="a"){e.preventDefault();e.target.select();return;}
 if(e.key==="Tab"){e.preventDefault();const a=e.target.selectionStart,b=e.target.selectionEnd;e.target.setRangeText("  ",a,b,"end");e.target.dispatchEvent(new Event("input",{bubbles:true}));}
});
function openCodeFind(){
 const editor=$("codeEditor"),find=$("codeFindInput"),selection=editor.value.slice(editor.selectionStart,editor.selectionEnd);
 $("codeFindBar").hidden=false;
 if(selection&&!/[\r\n]/.test(selection))find.value=selection;
 find.focus();find.select();
 findCodeMatch(1,false);
}
function closeCodeFind(){
 $("codeFindBar").hidden=true;$("codeEditor").focus();
}
function findCodeMatch(direction=1,focusEditor=true){
 const editor=$("codeEditor"),query=$("codeFindInput").value,status=$("codeFindStatus"),text=editor.value;
 if(!query){status.textContent="";return false}
 const start=direction>0?editor.selectionEnd:editor.selectionStart;
 let index=direction>0?text.indexOf(query,start):text.lastIndexOf(query,start-1);
 if(index<0)index=direction>0?text.indexOf(query):text.lastIndexOf(query);
 if(index<0){status.textContent="Not found";return false}
 const matches=[];let match=text.indexOf(query);
 while(match>=0){matches.push(match);match=text.indexOf(query,match+query.length)}
 if(focusEditor)editor.focus();
 editor.setSelectionRange(index,index+query.length);
 const lineNumber=text.slice(0,index).split("\n").length-1;
 const styles=getComputedStyle(editor),lineHeight=parseFloat(styles.lineHeight);
 if(Number.isFinite(lineHeight)){
   editor.scrollTop=lineNumber*lineHeight;
   const highlight=$("codeHighlight");
   if(highlight){highlight.scrollTop=editor.scrollTop;highlight.scrollLeft=editor.scrollLeft}
 }
 status.textContent=`${matches.indexOf(index)+1} / ${matches.length}`;
 return true;
}
function replaceCodeMatch(){
 const editor=$("codeEditor"),query=$("codeFindInput").value;
 if(!query){$("codeFindStatus").textContent="Enter text to find";return}
 if(editor.value.slice(editor.selectionStart,editor.selectionEnd)!==query&&!findCodeMatch(1))return;
 const start=editor.selectionStart,replacement=$("codeReplaceInput").value;
 editor.setRangeText(replacement,start,editor.selectionEnd,"end");
 editor.dispatchEvent(new Event("input",{bubbles:true}));
 findCodeMatch(1);
}
function replaceAllCodeMatches(){
 const editor=$("codeEditor"),query=$("codeFindInput").value,status=$("codeFindStatus");
 if(!query){status.textContent="Enter text to find";return}
 const matches=editor.value.split(query).length-1;
 if(!matches){status.textContent="Not found";return}
 const start=editor.selectionStart,newValue=editor.value.split(query).join($("codeReplaceInput").value);
 editor.value=newValue;editor.setSelectionRange(Math.min(start,newValue.length),Math.min(start,newValue.length));
 editor.dispatchEvent(new Event("input",{bubbles:true}));
 status.textContent=`${matches} occurrence(s) replaced`;
}
$("codeFindNext").onclick=()=>findCodeMatch(1);
$("codeFindPrevious").onclick=()=>findCodeMatch(-1);
$("codeReplace").onclick=replaceCodeMatch;
$("codeReplaceAll").onclick=replaceAllCodeMatches;
$("codeFindClose").onclick=closeCodeFind;
$("codeFindInput").addEventListener("input",()=>findCodeMatch(1,false));
$("codeFindInput").addEventListener("keydown",e=>{
 if(e.key==="Enter"){e.preventDefault();findCodeMatch(e.shiftKey?-1:1)}
 else if(e.key==="Escape"){e.preventDefault();closeCodeFind()}
});
$("codeReplaceInput").addEventListener("keydown",e=>{
 if(e.key==="Enter"){e.preventDefault();replaceCodeMatch()}
 else if(e.key==="Escape"){e.preventDefault();closeCodeFind()}
});

function nudgeSelection(dx,dy){
 const targets=topSelectedWrappers();if(!targets.length)return false;
 targets.forEach(w=>{w.dataset.tx=String(normalizeTransformValue((+w.dataset.tx||0)+dx));w.dataset.ty=String(normalizeTransformValue((+w.dataset.ty||0)+dy));renderTransform(w.firstElementChild);});
 updateTreeSelection();return true;
}
function rotateSelection(delta){
 if(selected.length!==1)return false;const el=selected[0],w=wrapperOf(el);setAngle((+w.dataset.angle||0)+delta);return true;
}
document.addEventListener("keydown",e=>{
 if(!(visualEnabled||builderEnabled||animatorEnabled)||!svg)return;
 const target=e.target,tag=target?.tagName?.toLowerCase();
 if(["input","textarea","select"].includes(tag)||target?.isContentEditable)return;
 const mod=e.ctrlKey||e.metaKey,key=e.key.toLowerCase();
 if(mod&&key==="s"){e.preventDefault();exportSvg();return;}
 if(e.key==="Delete"||e.key==="Del"||e.key==="Backspace"){
   deleteSelection();e.preventDefault();return;
 }
 if(animatorEnabled){
   if(!mod&&!e.altKey&&!e.shiftKey&&key==="r"){setAnimatorTool("rotate");e.preventDefault();return;}
   if(!mod&&!e.altKey&&!e.shiftKey&&key==="e"){setAnimatorTool("resize");e.preventDefault();return;}
   return;
 }
 if(!mod&&!e.altKey&&!e.shiftKey&&key==="m"){setMode("move");e.preventDefault();return;}
 if(!mod&&!e.altKey&&!e.shiftKey&&key==="r"){setMode("rotate");e.preventDefault();return;}
 if(!mod&&!e.altKey&&!e.shiftKey&&key==="e"){setMode("resize");e.preventDefault();return;}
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
function syncBuilderFromSvg(){
  const bc=$("bldCanvas"); if(!bc||!svg) return;
  if(svg.parentElement !== bc){ $("canvas")?.replaceChildren(); bc.replaceChildren(svg); }
  $("pixelizeButton").disabled=false;
  $("simplifyButton").disabled=false;
  $("rectifyButton").disabled=false;
  const st=$("bldStatus"); if(st) st.textContent="Builder: SVG loaded.";
}
function getVBCenter(){
  const vb = viewBoxOf()||{x:0,y:0,w:300,h:300};
  return {cx: vb.x + vb.w/2, cy: vb.y + vb.h/2, vb};
}
function bldInsertShape(kind){
  if(!svg){ alert('Load an SVG first.'); return; }
  const {cx,cy,vb} = getVBCenter();
  let el;
  if(kind==='rect'){ el=document.createElementNS(NS,'rect'); el.setAttribute('x',cx-20); el.setAttribute('y',cy-15); el.setAttribute('width',40); el.setAttribute('height',30); el.setAttribute('fill','#6aa0ff'); }
  else if(kind==='circle'){ el=document.createElementNS(NS,'circle'); el.setAttribute('cx',cx); el.setAttribute('cy',cy); el.setAttribute('r',Math.min(vb.w,vb.h)*0.08); el.setAttribute('fill','#6aa0ff'); }
  else if(kind==='ellipse'){ el=document.createElementNS(NS,'ellipse'); el.setAttribute('cx',cx); el.setAttribute('cy',cy); el.setAttribute('rx',Math.min(vb.w,vb.h)*0.15); el.setAttribute('ry',Math.min(vb.w,vb.h)*0.1); el.setAttribute('fill','#6aa0ff'); }
  else if(kind==='line'){ el=document.createElementNS(NS,'line'); el.setAttribute('x1',cx-30); el.setAttribute('y1',cy); el.setAttribute('x2',cx+30); el.setAttribute('y2',cy); el.setAttribute('stroke','#dce2eb'); el.setAttribute('stroke-width','2'); }
  else if(kind==='polyline'){ el=document.createElementNS(NS,'polyline'); el.setAttribute('points',`${cx-30},${cy+15} ${cx},${cy-15} ${cx+30},${cy+15}`); el.setAttribute('fill','none'); el.setAttribute('stroke','#dce2eb'); el.setAttribute('stroke-width','2'); }
  else if(kind==='polygon'){ el=document.createElementNS(NS,'polygon'); el.setAttribute('points',`${cx},${cy-20} ${cx+20},${cy+15} ${cx-20},${cy+15}`); el.setAttribute('fill','#6aa0ff'); }
  else if(kind==='path'){ el=document.createElementNS(NS,'path'); el.setAttribute('d',`M ${cx-20} ${cy+10} Q ${cx} ${cy-25} ${cx+20} ${cy+10} Z`); el.setAttribute('fill','#6aa0ff'); }
  else if(kind==='text'){ el=document.createElementNS(NS,'text'); el.setAttribute('x',cx); el.setAttribute('y',cy); el.setAttribute('fill','#e8eaf0'); el.setAttribute('font-size','16'); el.textContent='Text'; }
  else if(kind==='image'){ el=document.createElementNS(NS,'image'); el.setAttribute('x',cx-40); el.setAttribute('y',cy-30); el.setAttribute('width',80); el.setAttribute('height',60); el.setAttribute('href',''); }
  else if(kind==='g'){ el=document.createElementNS(NS,'g'); }
  if(!el) return;
  const parent=svg;
  parent.appendChild(el);
  // Wrap drawable elements for Visual manipulation
  if(el.matches && el.matches(drawable)){
    const key='part-'+(++keyCounter);
    const wrapper=document.createElementNS(NS,'g');
    wrapper.setAttribute('data-editor-wrapper',key);
    parent.insertBefore(wrapper, el);
    wrapper.appendChild(el);
    el.setAttribute('data-editor-key',key);
    wrapper.dataset.tx='0'; wrapper.dataset.ty='0'; wrapper.dataset.angle='0';wrapper.dataset.sx='1';wrapper.dataset.sy='1';
    wrapper.dataset.label = labelFor(el, keyCounter);
    selected=[el];
  }
  saveHistory();
  syncBuilderFromSvg();
  if(codeEnabled && !codeDirty) syncCodeFromVisual();
  const st=$("bldStatus"); if(st) st.textContent = `Inserted: ${kind}`;
  buildTree();selected.forEach(element=>element.classList.add("editor-selected"));refreshSelectionOverlay();updateTreeSelection();
}
function builderPivotCenterExists(){
 return editorElements(svg,".pivot[connection]").some(pivot=>pivot.getAttribute("connection").trim()==="center")||
   editorElements(svg,".pivot-center").length>0;
}
function builderPivotSelectionError(){
 const parts=selected.filter(element=>element instanceof SVGElement&&element!==svg&&element.isConnected&&svg.contains(element));
 if(!parts.length)return "Select one part for the rig center, or at least two parts for a joint.";
 if(parts.length>=2&&parts[0]===parts[1])return "Select two different parts for a joint.";
 if(parts.length===1&&builderPivotCenterExists())return "This SVG already has a center pivot.";
 for(const part of parts.slice(0,2)){
   const id=part.getAttribute("id");
   if(id&&editorElements(svg,"[id]").filter(node=>node.getAttribute("id")===id).length>1)
     return `The selected part has a duplicate ID: "${id}".`;
 }
 return "";
}
function pivotElementId(element,index){
 const currentId=element.getAttribute("id");
 const sameIds=editorElements(svg,"[id]").filter(node=>node.getAttribute("id")===currentId);
 if(currentId&&sameIds.length>1)throw new Error(`The selected part has a duplicate ID: "${currentId}".`);
 if(currentId)return currentId;
 const label=(wrapperOf(element)?.dataset.label||element.localName||`part_${index+1}`)
   .toLowerCase().replace(/[^a-z0-9_-]+/g,"_").replace(/^([^a-z_])/, "_$1");
 const base=`${label||"part"}_pivoter`;
 const used=new Set(editorElements(svg,"[id]").map(node=>node.getAttribute("id")));
 let id=base,suffix=2;
 while(used.has(id))id=`${base}_${suffix++}`;
 return id;
}
function builderPivotConnectionError(childId,parentId){
 if(childId===parentId)return `Element "${childId}" cannot be connected to itself.`;
 const parentByChild=new Map();
 for(const pivot of editorElements(svg,".pivot[connection]")){
   const connection=pivot.getAttribute("connection").split("+").map(value=>value.trim());
   if(connection.length!==2||connection.some(value=>!value)||connection[0]==="center")continue;
   if(!parentByChild.has(connection[0]))parentByChild.set(connection[0],new Set());
   parentByChild.get(connection[0]).add(connection[1]);
 }
 const pending=[parentId],visited=new Set();
 while(pending.length){
   const current=pending.pop();
   if(current===childId)return `This pivot would create a cycle between "${childId}" and "${parentId}".`;
   if(visited.has(current))continue;
   visited.add(current);
   pending.push(...(parentByChild.get(current)||[]));
 }
 return "";
}
function ensureBuilderPivotPositionAvailable(position){
 const rootMatrix=svg.getScreenCTM();
 if(!rootMatrix)throw new Error("Cannot determine the SVG canvas coordinates.");
 const rootInverse=rootMatrix.inverse(),viewBox=viewBoxOf();
 const tolerance=Math.max(1,viewBox?.w||0,viewBox?.h||0)*1e-6;
 for(const pivot of editorElements(svg,"circle.pivot[connection]")){
   const cx=pivot.hasAttribute("cx")?Number(pivot.getAttribute("cx")):0;
   const cy=pivot.hasAttribute("cy")?Number(pivot.getAttribute("cy")):0;
   const transform=pivot.getCTM();
   if(!Number.isFinite(cx)||!Number.isFinite(cy)||!transform)continue;
   const existing=transformPoint(multiplyMatrix(rootInverse,matrixFromSvg(transform)),cx,cy);
   if(Math.hypot(existing.x-position.x,existing.y-position.y)<=tolerance)
     throw new Error("A pivot already exists at this position. Move it before adding another joint here.");
 }
}
function boundsInSvg(element,rootInverse){
 const box=editorBBox(element),matrix=element.getScreenCTM();
 if(!matrix)throw new Error("Cannot determine the selected part's position.");
 const corners=[[box.x,box.y],[box.x+box.width,box.y],[box.x,box.y+box.height],[box.x+box.width,box.y+box.height]]
   .map(([x,y])=>{
     const point=svg.createSVGPoint();point.x=x;point.y=y;
     return point.matrixTransform(matrix).matrixTransform(rootInverse);
   });
 return{
   left:Math.min(...corners.map(point=>point.x)),right:Math.max(...corners.map(point=>point.x)),
   top:Math.min(...corners.map(point=>point.y)),bottom:Math.max(...corners.map(point=>point.y))
 };
}
function pivotPositionForParts(parts){
 const rootMatrix=svg.getScreenCTM();
 if(!rootMatrix)throw new Error("Cannot determine the SVG canvas coordinates.");
 const rootInverse=rootMatrix.inverse(),first=boundsInSvg(parts[0],rootInverse);
 if(parts.length===1)return{x:(first.left+first.right)/2,y:(first.top+first.bottom)/2};
 const second=boundsInSvg(parts[1],rootInverse);
 const left=Math.max(first.left,second.left),right=Math.min(first.right,second.right);
 const top=Math.max(first.top,second.top),bottom=Math.min(first.bottom,second.bottom);
 const scale=Math.max(1,first.right-first.left,first.bottom-first.top,second.right-second.left,second.bottom-second.top);
 const epsilon=scale*1e-7;
 if(left>right+epsilon||top>bottom+epsilon)
   throw new Error("The first two selected parts do not touch or overlap.");
 if(right-left>epsilon&&bottom-top>epsilon){
   const center={x:(left+right)/2,y:(top+bottom)/2};
   const sideCenters=[
     {x:first.left,y:(first.top+first.bottom)/2},
     {x:first.right,y:(first.top+first.bottom)/2},
     {x:(first.left+first.right)/2,y:first.top},
     {x:(first.left+first.right)/2,y:first.bottom},
     {x:second.left,y:(second.top+second.bottom)/2},
     {x:second.right,y:(second.top+second.bottom)/2},
     {x:(second.left+second.right)/2,y:second.top},
     {x:(second.left+second.right)/2,y:second.bottom}
   ];
   sideCenters.sort((a,b)=>Math.hypot(a.x-center.x,a.y-center.y)-Math.hypot(b.x-center.x,b.y-center.y));
   return sideCenters[0];
 }
 return{x:(left+right)/2,y:(top+bottom)/2};
}
function placeBuilderPivot(){
 if(!svg||!builderEnabled)return;
 const error=builderPivotSelectionError();
 if(error){$("bldStatus").textContent=error;return}
 const parts=selected.filter(element=>element instanceof SVGElement&&element!==svg&&element.isConnected&&svg.contains(element));
 const isCenter=parts.length===1;
 try{
   const position=pivotPositionForParts(parts);
   if(!isCenter)ensureBuilderPivotPositionAvailable(position);
   let connection="center";
   let childId=null,parentId=null;
   if(!isCenter){
     childId=pivotElementId(parts[0],0);parentId=pivotElementId(parts[1],1);
     const connectionError=builderPivotConnectionError(childId,parentId);
     if(connectionError)throw new Error(connectionError);
     connection=`${childId}+${parentId}`;
   }
   const format=value=>String(Number(value.toFixed(6)));
   const pivot=document.createElementNS(NS,"circle");
   pivot.setAttribute("cx",format(position.x));
   pivot.setAttribute("cy",format(position.y));
   pivot.setAttribute("r",".5");
   pivot.setAttribute("fill",isCenter?"black":"white");
   pivot.setAttribute("class","pivot");
   pivot.setAttribute("connection",connection);
   if(!isCenter){
     if(!parts[0].id)parts[0].setAttribute("id",childId);
     if(!parts[1].id)parts[1].setAttribute("id",parentId);
   }
   svg.appendChild(pivot);
   prepareDrawableElements(svg);
   saveHistory();buildTree();refreshSelectionOverlay();updateTreeSelection();
   $("bldStatus").textContent=isCenter?"Rig center pivot added.":`Pivot added: ${connection}`;
 }catch(error){
   $("bldStatus").textContent=`Could not add pivot: ${error.message}`;
 }
}

async function pixelizeSvg({buttonId="pixelizeButton",grid:fixedGrid=null,colorIntensity:fixedColorIntensity=null,operation="Pixelize",outputId="pixelized"}={}){
 const button=$(buttonId),status=$("bldStatus");
 if(!svg){status.textContent=`Load an SVG before using ${operation}.`;return}
 const grid=fixedGrid??Number($("pixelizeGridSize").value),vb=viewBoxOf();
 const colorIntensity=fixedColorIntensity??Number($("pixelizeColorTolerance").value);
 if(!Number.isFinite(grid)||grid<0.1||grid>1024){
   status.textContent="Grid cell size must be between 0.1 and 1024 SVG units.";return;
 }
 if(!Number.isFinite(colorIntensity)||colorIntensity<0||colorIntensity>100){
   status.textContent="Color merge intensity must be between 0 and 100.";return;
 }
 if(!vb){status.textContent=`${operation} requires a valid SVG viewBox.`;return}
 const columns=Math.ceil(vb.w/grid),rows=Math.ceil(vb.h/grid);
 if(!columns||!rows||columns>8192||rows>8192||columns*rows>2000000){
   status.textContent="Grid is too detailed to process. Increase the cell size.";return;
 }
 const originalCount=editorElements(svg,"[data-editor-wrapper]").length;
 button.disabled=true;status.textContent=`${operation==="Rectify"?"Rectifying":"Pixelizing"} SVG…`;
 let objectUrl="";
 try{
   const renderDocument=new DOMParser().parseFromString(serializeSvg(null,{preserveLinkedContent:true}),"image/svg+xml");
   renderDocument.documentElement.setAttribute("width",String(vb.w));
   renderDocument.documentElement.setAttribute("height",String(vb.h));
   const blob=new Blob([new XMLSerializer().serializeToString(renderDocument.documentElement)],{type:"image/svg+xml;charset=utf-8"});
   objectUrl=URL.createObjectURL(blob);
   const image=new Image();
   await new Promise((resolve,reject)=>{
     image.onload=resolve;
     image.onerror=()=>reject(new Error("The SVG could not be rasterized. It may contain unsupported external resources."));
     image.src=objectUrl;
   });
   const canvas=document.createElement("canvas");
   canvas.width=columns;canvas.height=rows;
   const context=canvas.getContext("2d",{willReadFrequently:true});
   if(!context)throw new Error("The browser could not create a rasterization canvas.");
   context.clearRect(0,0,columns,rows);
   context.drawImage(image,0,0,vb.w/grid,vb.h/grid);
   const pixels=context.getImageData(0,0,columns,rows).data;
   const colorMap=new Map(),colorCounts=new Map(),tolerance=colorIntensity;
   if(tolerance>0){
     for(let i=0;i<pixels.length;i+=4){
       if(pixels[i+3]===0)continue;
       const key=`${pixels[i]},${pixels[i+1]},${pixels[i+2]},${pixels[i+3]}`;
       colorCounts.set(key,(colorCounts.get(key)||0)+1);
       if(colorCounts.size>100000)throw new Error("Too many distinct colors to merge safely. Increase the grid cell size.");
     }
     const toLab=([r,g,b])=>{
       const linear=value=>{value/=255;return value<=0.04045?value/12.92:((value+0.055)/1.055)**2.4};
       r=linear(r);g=linear(g);b=linear(b);
       const x=(r*0.4124564+g*0.3575761+b*0.1804375)/0.95047;
       const y=(r*0.2126729+g*0.7151522+b*0.072175)/1;
       const z=(r*0.0193339+g*0.119192+b*0.9503041)/1.08883;
       const f=value=>value>0.008856?Math.cbrt(value):7.787037*value+16/116;
       const fx=f(x),fy=f(y),fz=f(z);
       return[116*fy-16,500*(fx-fy),200*(fy-fz)];
     };
     const buckets=new Map(),bucketSize=tolerance;
     [...colorCounts].sort((a,b)=>b[1]-a[1]).forEach(([key])=>{
       const [r,g,b,a]=key.split(",").map(Number),lab=toLab([r,g,b]);
       const cell=lab.map(value=>Math.floor(value/bucketSize)),alpha=a;
       let closest=null,bestDistance=tolerance;
       for(let dl=-1;dl<=1;dl++)for(let da=-1;da<=1;da++)for(let db=-1;db<=1;db++){
         const candidates=buckets.get(`${alpha}:${cell[0]+dl}:${cell[1]+da}:${cell[2]+db}`)||[];
         candidates.forEach(candidate=>{
           const distance=Math.hypot(lab[0]-candidate.lab[0],lab[1]-candidate.lab[1],lab[2]-candidate.lab[2]);
           if(distance<=bestDistance){closest=candidate;bestDistance=distance}
         });
       }
       if(closest)colorMap.set(key,closest.rgb);
       else{
         const representative={rgb:[r,g,b],lab};
         const bucketKey=`${alpha}:${cell[0]}:${cell[1]}:${cell[2]}`;
         if(!buckets.has(bucketKey))buckets.set(bucketKey,[]);
         buckets.get(bucketKey).push(representative);
         colorMap.set(key,representative.rgb);
       }
     });
   }
   const rectangles=[],active=new Map();
   for(let y=0;y<rows;y++){
     const next=new Map(),rowTop=vb.y+y*grid,rowBottom=Math.min(vb.y+(y+1)*grid,vb.y+vb.h);
     let x=0;
     while(x<columns){
       const offset=(y*columns+x)*4,a=pixels[offset+3];
       if(a===0){x++;continue}
       const start=x,colorKey=`${pixels[offset]},${pixels[offset+1]},${pixels[offset+2]},${a}`;
       const [r,g,b]=colorMap.get(colorKey)||[pixels[offset],pixels[offset+1],pixels[offset+2]];
       const color=`${r},${g},${b},${a}`;
       x++;
       while(x<columns){
         const i=(y*columns+x)*4;
         if(pixels[i+3]!==a)break;
         const nextKey=`${pixels[i]},${pixels[i+1]},${pixels[i+2]},${a}`;
         const [nextR,nextG,nextB]=colorMap.get(nextKey)||[pixels[i],pixels[i+1],pixels[i+2]];
         if(nextR!==r||nextG!==g||nextB!==b)break;
         x++;
       }
       const end=x,key=`${start}:${end}:${color}`,rectangle=active.get(key);
       if(rectangle){rectangle.height=rowBottom-rectangle.y;next.set(key,rectangle)}
       else next.set(key,{
         x:vb.x+start*grid,y:rowTop,width:Math.min(vb.x+end*grid,vb.x+vb.w)-(vb.x+start*grid),
         height:rowBottom-rowTop,r,g,b,a
       });
       if(rectangles.length+next.size>100000)throw new Error("This grid would create too many rectangles. Increase the cell size.");
     }
     active.forEach((rectangle,key)=>{if(!next.has(key))rectangles.push(rectangle)});
     active.clear();next.forEach((rectangle,key)=>active.set(key,rectangle));
   }
   active.forEach(rectangle=>rectangles.push(rectangle));
   const outputGroup=document.createElementNS(NS,"g");
   outputGroup.setAttribute("id",outputId);
   rectangles.forEach(rectangle=>{
     const element=document.createElementNS(NS,"rect");
     element.setAttribute("x",String(round2(rectangle.x)));
     element.setAttribute("y",String(round2(rectangle.y)));
     element.setAttribute("width",String(round2(rectangle.width)));
     element.setAttribute("height",String(round2(rectangle.height)));
     element.setAttribute("fill",`#${[rectangle.r,rectangle.g,rectangle.b].map(value=>value.toString(16).padStart(2,"0")).join("")}`);
     if(rectangle.a<255)element.setAttribute("fill-opacity",String(round2(rectangle.a/255)));
     outputGroup.appendChild(element);
   });
   const preserved=[...svg.children].filter(element=>["title","desc","metadata"].includes(element.localName));
   svg.replaceChildren(...preserved,outputGroup);
   selected=[];treeSelectionAnchor=null;prepareDrawableElements(svg);buildTree();refreshViewBoxOverlay();saveHistory();
   const reduction=originalCount?Math.round((1-rectangles.length/originalCount)*100):0;
   const pastTense=operation==="Rectify"?"Rectified":"Pixelized";
   const colorNote=operation==="Rectify"?"exact colors":`color merge ${colorIntensity}%`;
   status.textContent=`${pastTense}: ${originalCount} elements to ${rectangles.length} rectangles (${reduction}% fewer; ${colorNote}).`;
 }catch(error){
   status.textContent=`${operation} failed: ${error.message}`;
 }finally{
   if(objectUrl)URL.revokeObjectURL(objectUrl);
   button.disabled=!svg;
 }
}
$("pixelizeButton").addEventListener("click",pixelizeSvg);
$("rectifyButton").addEventListener("click",()=>pixelizeSvg({
 buttonId:"rectifyButton",grid:1,colorIntensity:0,operation:"Rectify",outputId:"rectified"
}));
$("pixelizeColorTolerance").addEventListener("input",event=>{
 $("pixelizeColorToleranceOut").textContent=event.target.value;
});

function flattenPixelLayers(sourceRoot){
 const root=sourceRoot.cloneNode(true);
 const numberPattern="[+-]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)(?:[eE][+-]?\\d+)?";
 const parseTransform=value=>{
   let result=matrix(),cursor=0,match;
   const pattern=new RegExp(`([a-zA-Z]+)\\s*\\(([^()]*)\\)`,"g");
   while((match=pattern.exec(value||""))){
     if(!/^[\s,]*$/.test((value||"").slice(cursor,match.index)))throw new Error("Ignore layers found an unsupported transform.");
     const args=match[2].trim().split(/[\s,]+/).filter(Boolean).map(Number);
     if(args.some(number=>!Number.isFinite(number)))throw new Error("Ignore layers found an invalid transform.");
     let next;
     switch(match[1]){
       case "translate":
         if(args.length<1||args.length>2)throw new Error("Ignore layers found an invalid translation.");
         next=translateMatrix(args[0],args[1]||0);break;
       case "scale":
         if(args.length<1||args.length>2)throw new Error("Ignore layers found an invalid scale.");
         next=matrix(args[0],0,0,args[1]??args[0],0,0);break;
       case "rotate":{
         if(args.length!==1&&args.length!==3)throw new Error("Ignore layers found an invalid rotation.");
         const angle=rotateMatrix(args[0]);
         next=args.length===1?angle:multiplyMatrix(translateMatrix(args[1],args[2]),
           multiplyMatrix(angle,translateMatrix(-args[1],-args[2])));
         break;
       }
       case "matrix":
         if(args.length!==6)throw new Error("Ignore layers found an invalid matrix.");
         next=matrix(...args);break;
       case "skewX":
         if(args.length!==1)throw new Error("Ignore layers found an invalid skew.");
         next=matrix(1,0,Math.tan(args[0]*Math.PI/180),1,0,0);break;
       case "skewY":
         if(args.length!==1)throw new Error("Ignore layers found an invalid skew.");
         next=matrix(1,Math.tan(args[0]*Math.PI/180),0,1,0,0);break;
       default:throw new Error("Ignore layers found an unsupported transform.");
     }
     result=multiplyMatrix(result,next);
     cursor=pattern.lastIndex;
   }
   if(!/^[\s,]*$/.test((value||"").slice(cursor)))throw new Error("Ignore layers found an unsupported transform.");
   return result;
 };
 const isDataAttribute=name=>name.startsWith("data-");
 const checkAttributes=(element,allowed)=>{
   for(const attribute of element.attributes){
     if(!allowed.has(attribute.name)&&!isDataAttribute(attribute.name)){
       throw new Error("Ignore layers supports only pixel rectangles without styling, effects, or external references.");
     }
   }
 };
 const parseRectPath=data=>{
   const match=new RegExp(`^\\s*M\\s*(${numberPattern})[\\s,]+(${numberPattern})\\s*h\\s*(${numberPattern})\\s*v\\s*(${numberPattern})\\s*h\\s*(${numberPattern})\\s*z\\s*$`,"i").exec(data);
   if(!match)return null;
   const [x,y,width,height,closingWidth]=match.slice(1).map(Number);
   if(width<=0||height<=0||closingWidth!==-width)return null;
   return{x,y,width,height};
 };
 const graphics=[],preservedNodes=[];
 const opaqueDuplicateKeys=new Map();
 const format=value=>String(Object.is(value,-0)?0:value);
 const appendGraphic=(element,transform)=>{
   let bounds;
   if(element.localName==="rect"){
     checkAttributes(element,new Set(["x","y","width","height","fill","fill-opacity","id","class","transform"]));
     bounds={
       x:Number(element.getAttribute("x")),y:Number(element.getAttribute("y")),
       width:Number(element.getAttribute("width")),height:Number(element.getAttribute("height"))
     };
   }else if(element.localName==="path"){
     checkAttributes(element,new Set(["d","fill","fill-opacity","id","class","transform"]));
     bounds=parseRectPath(element.getAttribute("d")||"");
     if(!bounds)throw new Error("Ignore layers can only flatten simple rectangular pixel paths.");
   }else{
     throw new Error("Ignore layers supports only groups and pixel rectangles.");
   }
   if(element.hasAttribute("class")&&element.getAttribute("class").trim()!=="editor-selected"){
     throw new Error("Ignore layers cannot preserve custom classes on pixel rectangles.");
   }
   const fill=element.getAttribute("fill"),fillOpacity=element.getAttribute("fill-opacity");
   if(!fill||/url\s*\(|var\s*\(|context-(?:fill|stroke)/i.test(fill)){
     throw new Error("Ignore layers requires solid fill colors.");
   }
   const corners=[
     transformPoint(transform,bounds.x,bounds.y),
     transformPoint(transform,bounds.x+bounds.width,bounds.y),
     transformPoint(transform,bounds.x,bounds.y+bounds.height),
     transformPoint(transform,bounds.x+bounds.width,bounds.y+bounds.height)
   ];
   const xs=corners.map(point=>point.x),ys=corners.map(point=>point.y);
   const minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys);
   if(corners.some(point=>
     !(Math.abs(point.x-minX)<1e-10||Math.abs(point.x-maxX)<1e-10)||
     !(Math.abs(point.y-minY)<1e-10||Math.abs(point.y-maxY)<1e-10)
   ))throw new Error("Ignore layers cannot flatten rotated or skewed pixel shapes.");
   const snap=value=>Math.abs(value-Math.round(value))<1e-10?Math.round(value):value;
   bounds={x:snap(minX),y:snap(minY),width:snap(maxX-minX),height:snap(maxY-minY)};
   if(![bounds.x,bounds.y,bounds.width,bounds.height].every(Number.isFinite)||
      bounds.width<=0||bounds.height<=0){
     throw new Error("Ignore layers found invalid pixel geometry.");
   }
   const rect=document.createElementNS(NS,"rect");
   rect.setAttribute("x",format(bounds.x));rect.setAttribute("y",format(bounds.y));
   rect.setAttribute("width",format(bounds.width));rect.setAttribute("height",format(bounds.height));
   ["fill","fill-opacity","id"].forEach(name=>{
     if(element.hasAttribute(name))rect.setAttribute(name,element.getAttribute(name));
   });
   for(const attribute of element.attributes){
     if(isDataAttribute(attribute.name))rect.setAttribute(attribute.name,attribute.value);
   }
   const opaque=root.getAttribute("shape-rendering")==="crispEdges"&&
     [bounds.x,bounds.y,bounds.width,bounds.height].every(Number.isSafeInteger)&&
     /^#[\da-f]{3}(?:[\da-f]{3})?$/i.test(fill)&&(!fillOpacity||Number(fillOpacity)===1);
   if(opaque){
     const key=JSON.stringify([bounds.x,bounds.y,bounds.width,bounds.height]);
     const previous=opaqueDuplicateKeys.get(key);
     if(previous!==undefined)graphics[previous]=null;
     opaqueDuplicateKeys.set(key,graphics.length);
   }
   graphics.push(rect);
 };
 const rasterizeOpaquePixels=()=>{
   if(root.getAttribute("shape-rendering")!=="crispEdges")return;
   const pixelRects=graphics.filter(Boolean);
   let area=0;
   for(const rect of pixelRects){
     const x=Number(rect.getAttribute("x")),y=Number(rect.getAttribute("y"));
     const width=Number(rect.getAttribute("width")),height=Number(rect.getAttribute("height"));
     const fill=rect.getAttribute("fill"),opacity=rect.getAttribute("fill-opacity");
     if(rect.hasAttribute("id")||![x,y,width,height].every(Number.isSafeInteger)||
        width<=0||height<=0||!/^#[\da-f]{3}(?:[\da-f]{3})?$/i.test(fill)||
        opacity!==null&&Number(opacity)!==1)return;
     area+=width*height;
     if(area>1048576)return;
   }
   const rows=new Map();
   for(const rect of pixelRects){
     const x=Number(rect.getAttribute("x")),y=Number(rect.getAttribute("y"));
     const width=Number(rect.getAttribute("width")),height=Number(rect.getAttribute("height"));
     let fill=rect.getAttribute("fill").toUpperCase();
     if(fill.length===4)fill=`#${fill[1]}${fill[1]}${fill[2]}${fill[2]}${fill[3]}${fill[3]}`;
     for(let py=y;py<y+height;py++){
       if(!rows.has(py))rows.set(py,new Map());
       const row=rows.get(py);
       for(let px=x;px<x+width;px++)row.set(px,fill);
     }
   }
   const completed=[],active=new Map();
   let previousY=null;
   const finishActive=()=>{for(const rectangle of active.values())completed.push(rectangle);active.clear()};
   for(const [y,row] of [...rows].sort((a,b)=>a[0]-b[0])){
     if(previousY!==null&&y!==previousY+1)finishActive();
     const pixels=[...row].sort((a,b)=>a[0]-b[0]),runs=[];
     for(let index=0;index<pixels.length;){
       const [x,fill]=pixels[index];
       let end=x+1;
       index++;
       while(index<pixels.length&&pixels[index][0]===end&&pixels[index][1]===fill){end++;index++}
       runs.push({x,width:end-x,fill});
     }
     const current=new Set(runs.map(run=>JSON.stringify([run.x,run.width,run.fill])));
     for(const [key,rectangle] of active)if(!current.has(key)){completed.push(rectangle);active.delete(key)}
     for(const run of runs){
       const key=JSON.stringify([run.x,run.width,run.fill]),existing=active.get(key);
       if(existing)existing.height++;
       else{
         const rect=document.createElementNS(NS,"rect");
         rect.setAttribute("x",run.x);rect.setAttribute("y",y);rect.setAttribute("width",run.width);
         rect.setAttribute("height",1);rect.setAttribute("fill",run.fill);active.set(key,rect);
       }
     }
     previousY=y;
   }
   finishActive();
   graphics.splice(0,graphics.length,...completed);
 };
 const visit=(element,parentTransform)=>{
   const transform=multiplyMatrix(parentTransform,parseTransform(element.getAttribute("transform")));
   if(element.localName==="g"){
     checkAttributes(element,new Set(["id","transform","class"]));
     if(element.hasAttribute("class")&&element.getAttribute("class").trim()!=="editor-selected"){
       throw new Error("Ignore layers cannot preserve custom classes on groups.");
     }
     if([...element.childNodes].some(node=>node.nodeType===3&&node.textContent.trim())){
       throw new Error("Ignore layers cannot preserve text nodes inside groups.");
     }
     for(const child of element.children){
       if(child.hasAttribute("data-editor-overlay")||child.hasAttribute("data-editor-selection-overlay")||
          child.hasAttribute("data-editor-animator-overlay"))continue;
       visit(child,transform);
     }
     return;
   }
   if(element.localName==="rect"||element.localName==="path"){
     appendGraphic(element,transform);
     return;
   }
   throw new Error("Ignore layers supports only groups and pixel rectangles.");
 };
 const allowedRootAttributes=new Set(["xmlns","viewBox","width","height","version","preserveAspectRatio","shape-rendering","id","transform"]);
 if(sourceRoot===svg)root.removeAttribute("style");
 checkAttributes(root,allowedRootAttributes);
 const rootTransform=parseTransform(root.getAttribute("transform"));
 if(root.hasAttribute("transform"))root.removeAttribute("transform");
 for(const child of [...root.childNodes]){
   if(child.nodeType===3||child.nodeType===8){
     if(child.nodeType===3&&!child.textContent.trim())continue;
     if(child.nodeType===8){preservedNodes.push(child);continue;}
     throw new Error("Ignore layers cannot preserve text nodes inside the SVG.");
   }
   if(child.nodeType!==1)continue;
   if(["title","desc","metadata"].includes(child.localName)){
     preservedNodes.push(child);
     continue;
   }
   if(child.hasAttribute?.("data-editor-overlay")||child.hasAttribute?.("data-editor-selection-overlay")||
      child.hasAttribute?.("data-editor-animator-overlay"))continue;
   if(child.localName==="style")throw new Error("Ignore layers cannot safely flatten SVGs with CSS styles.");
   if(child.localName==="g"||child.localName==="rect"||child.localName==="path"){
     visit(child,rootTransform);
     continue;
   }
   throw new Error("Ignore layers supports SVGs made from pixel-art groups and rectangles only.");
 }
 rasterizeOpaquePixels();
 const merged=document.createElementNS(NS,"g");
 merged.append(...graphics.filter(Boolean));
 root.replaceChildren(...preservedNodes,merged);
 return root;
}

async function simplifySvg({root=svg,detached=false,shouldCancel=()=>false,trustedPixelized=false,ignoreLayers=false}={}){
 const originalRoot=root;
 const button=detached?null:$("simplifyButton"),status=detached?null:$("bldStatus");
 if(!root){
   if(detached)throw new Error("Load an SVG before using Simplify.");
   status.textContent="Load an SVG before using Simplify.";return null;
 }
 if(button)button.disabled=true;
 if(status)status.textContent="Simplifying SVG…";
 let pendingSimplifyWork=0;
 const yieldSimplifyWork=(weight=1)=>{
   pendingSimplifyWork+=weight;
   if(pendingSimplifyWork<2000)return false;
   pendingSimplifyWork=0;
   return true;
 };
 const pauseSimplify=async()=>{
   await new Promise(resolve=>setTimeout(resolve,0));
   if(shouldCancel())throw new Error("Simplification was canceled.");
 };
 const normalizeTransform=source=>{
   const numberPattern="[+-]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)(?:[eE][+-]?\\d+)?";
   const functionPattern=new RegExp(`([a-zA-Z]+)\\s*\\(([^()]*)\\)`,"g");
   const transforms=[];
   let cursor=0,match;
   while((match=functionPattern.exec(source))){
     if(!/^[\s,]*$/.test(source.slice(cursor,match.index)))return source;
     const values=match[2].trim().split(/[\s,]+/).filter(Boolean);
     if(values.some(value=>!new RegExp(`^${numberPattern}$`).test(value)))return source;
     const args=values.map(Number);
     if(args.some(value=>!Number.isFinite(value)))return source;
     const name=match[1],identity=
       name==="translate"&&args.length>=1&&args.length<=2&&args[0]===0&&(args[1]??0)===0||
       name==="scale"&&args.length>=1&&args.length<=2&&args[0]===1&&(args[1]??args[0])===1||
       name==="rotate"&&(args.length===1||args.length===3)&&args[0]===0||
       (name==="skewX"||name==="skewY")&&args.length===1&&args[0]===0||
       name==="matrix"&&args.length===6&&args[0]===1&&args[1]===0&&args[2]===0&&args[3]===1&&args[4]===0&&args[5]===0;
     if(!identity){
       if(name==="translate"&&args.length>=1&&args.length<=2){
         const x=args[0],y=args[1]??0,previous=transforms[transforms.length-1];
         if(previous?.name==="translate"){
           const combinedX=previous.args[0]+x,combinedY=previous.args[1]+y;
           if(!Number.isFinite(combinedX)||!Number.isFinite(combinedY))return source;
           transforms.pop();
           if(combinedX!==0||combinedY!==0)transforms.push({name,args:[combinedX,combinedY]});
         }else transforms.push({name,args:[x,y]});
       }else transforms.push({name,source:match[0]});
     }
     cursor=functionPattern.lastIndex;
   }
   if(!/^[\s,]*$/.test(source.slice(cursor)))return source;
   if(!transforms.length)return "";
   return transforms.map(transform=>transform.source||`${transform.name}(${transform.args.map(value=>Object.is(value,-0)?0:value).join(" ")})`).join(" ");
 };
 try{
   await new Promise(resolve=>setTimeout(resolve,0));
   if(shouldCancel())throw new Error("Simplification was canceled.");
   if(ignoreLayers){
     const beforeSource=originalRoot===svg?serializeSvg():new XMLSerializer().serializeToString(originalRoot);
     root=flattenPixelLayers(root);
     const flattenedSource=new XMLSerializer().serializeToString(root);
     if(flattenedSource.length>=beforeSource.length){
       const message="Ignore layers made no size reduction; the SVG was left unchanged.";
       if(status)status.textContent=message;
       if(detached)throw new Error(message);
       return null;
     }
     if(detached){
       const rectCount=root.querySelectorAll("rect").length;
       const reduction=Math.round((1-flattenedSource.length/beforeSource.length)*100);
       const message=`Simplified pixel layers to ${rectCount} rectangles (${reduction}% fewer characters; ${beforeSource.length.toLocaleString()} → ${flattenedSource.length.toLocaleString()}).`;
       if(status)status.textContent=message;
       return{source:flattenedSource,message};
     }
     originalRoot.replaceChildren(...[...root.childNodes].map(node=>node.cloneNode(true)));
     selected=[];treeSelectionAnchor=null;
     prepareDrawableElements(originalRoot);
     buildTree();refreshViewBoxOverlay();saveHistory();
     const source=serializeSvg();
     const rectCount=originalRoot.querySelectorAll("rect").length;
     const reduction=Math.round((1-source.length/beforeSource.length)*100);
     const message=`Simplified pixel layers to ${rectCount} rectangles (${reduction}% fewer characters; ${beforeSource.length.toLocaleString()} → ${source.length.toLocaleString()}).`;
     if(status)status.textContent=message;
     return{source,message};
   }
   const allowedWrapperAttributes=new Set(["data-editor-wrapper","data-editor-key","data-tx","data-ty","data-angle","data-sx","data-sy","data-base-transform","data-label","class"]);
   const rectangleOf=child=>{
     if(child.localName==="rect")return child;
     if(child.localName!=="g"||!child.hasAttribute("data-editor-wrapper")||child.children.length!==1||
        child.firstElementChild.localName!=="rect"||child.hasAttribute("transform")||
        (child.hasAttribute("class")&&child.getAttribute("class").trim()!=="editor-selected")||
        [...child.attributes].some(attribute=>!allowedWrapperAttributes.has(attribute.name))||
        child.getAttribute("data-base-transform")||
        child.getAttribute("data-tx")!=="0"||child.getAttribute("data-ty")!=="0"||
        child.getAttribute("data-angle")!=="0"||child.getAttribute("data-sx")!=="1"||
        child.getAttribute("data-sy")!=="1")return null;
     return child.firstElementChild;
   };
   const groupAnimationOf=child=>
     child.namespaceURI===NS&&["animate","animateTransform","animateMotion","set"].includes(child.localName)&&
     !child.hasAttribute("href")&&!child.hasAttributeNS("http://www.w3.org/1999/xlink","href");
   const candidateGroups=[];
   for(const group of editorElements(root,"g")){
     if(group.querySelector("[data-editor-external-visual]")||
        group.hasAttribute("data-editor-wrapper")||!group.children.length)continue;
     let hasRectangle=false,onlyRectangles=true;
     for(const child of group.children){
       if(yieldSimplifyWork())await pauseSimplify();
       const isAnimation=groupAnimationOf(child),isRectangle=rectangleOf(child)?.localName==="rect";
       if(isRectangle)hasRectangle=true;
       if(!isAnimation&&!isRectangle)onlyRectangles=false;
     }
     if(hasRectangle&&onlyRectangles)candidateGroups.push(group);
   }
   const groupTransformUpdates=editorElements(root,"g[transform]").flatMap(group=>{
     const original=group.getAttribute("transform"),normalized=normalizeTransform(original);
     return normalized.length<original.length?[{group,original,normalized}]:[];
   });
   if(!candidateGroups.length){
     if(groupTransformUpdates.length){
       groupTransformUpdates.forEach(({group,normalized})=>normalized?group.setAttribute("transform",normalized):group.removeAttribute("transform"));
       const source=root===svg?serializeSvg():new XMLSerializer().serializeToString(root);
       const message=`Simplified redundant transforms in ${groupTransformUpdates.length} group(s).`;
       if(!detached){
         root.querySelectorAll(".editor-selected").forEach(element=>element.classList.remove("editor-selected"));
         selected=[];treeSelectionAnchor=null;
         prepareDrawableElements(ignoreLayers?originalRoot:root);
         buildTree();refreshViewBoxOverlay();saveHistory();
       }
       if(status)status.textContent=message;
       return{source,message};
     }
     if(!editorElements(root,"path,rect,circle,ellipse,line,polyline,polygon,text,use,image").length){
       const source=root===svg?serializeSvg():new XMLSerializer().serializeToString(root);
       const message="Nothing to simplify; the SVG is already blank.";
       if(status)status.textContent=message;
       return{source,message};
     }
     throw new Error("Simplify could not find groups containing pixel-art rectangles.");
   }

   const rectanglesByGroup=new Map();
   let rectangleCount=0;
   const allowedRectAttributes=new Set(["x","y","width","height","fill","fill-opacity","id","data-editor-key","class"]);
   for(const group of candidateGroups){
     if([...group.childNodes].some(node=>node.nodeType!==1&&node.nodeType!==8&&node.textContent.trim())){
       throw new Error("Simplify cannot preserve text inside a pixel-art group.");
     }
     const rectangles=[];
     for(const child of group.children){
       if(yieldSimplifyWork())await pauseSimplify();
       if(groupAnimationOf(child))continue;
       const element=rectangleOf(child);
       if([...element.attributes].some(attribute=>
         !allowedRectAttributes.has(attribute.name)&&
         !(attribute.namespaceURI==="http://www.w3.org/2000/xmlns/"&&attribute.localName==="xmlns"&&attribute.value===NS)
       )){
         throw new Error("Simplify supports pixel rectangles with geometry and solid fill attributes only.");
       }
       if(element.hasAttribute("class")&&element.getAttribute("class").trim()!=="editor-selected"){
         throw new Error("Simplify cannot preserve custom classes on individual rectangles.");
       }
       const x=Number(element.getAttribute("x")),y=Number(element.getAttribute("y"));
       const width=Number(element.getAttribute("width")),height=Number(element.getAttribute("height"));
       const fill=element.getAttribute("fill"),fillOpacity=element.getAttribute("fill-opacity");
       if(![x,y,width,height].every(Number.isFinite)||width<=0||height<=0||
          !Number.isFinite(x+width)||!Number.isFinite(y+height)||!fill||
          /url\s*\(|var\s*\(|context-(?:fill|stroke)/i.test(fill)){
         throw new Error("Simplify requires finite rectangle geometry and solid fill colors.");
       }
       rectangles.push({element,x,y,width,height,fill,fillOpacity,id:element.getAttribute("id")});
     }
     rectangleCount+=rectangles.length;
     rectanglesByGroup.set(group,rectangles);
   }
   if(rectangleCount>1048576)throw new Error("This SVG exceeds the 1,048,576-rectangle limit for safe simplification.");

   for(const styleElement of editorElements(root,"style")){
     let rules;
     try{rules=styleElement.sheet?.cssRules}
     catch(error){throw new Error(`Simplify could not inspect embedded CSS: ${error.message}`)}
     if(!rules&&styleElement.textContent.trim())throw new Error("Simplify could not inspect an embedded CSS stylesheet.");
     const inspectRules=async rules=>{
       for(const rule of rules||[]){
         if(yieldSimplifyWork())await pauseSimplify();
         if(rule.type===1&&typeof rule.selectorText==="string"){
           if(/:(?:first|last|only|nth|empty|has)\b|:(?:hover|active|focus|focus-within|focus-visible|target|checked|disabled|enabled|link|visited)\b/i.test(rule.selectorText)||
              /\bpath\b|\*/i.test(rule.selectorText)){
             throw new Error("Simplify cannot safely replace rectangles targeted by path or structural CSS selectors.");
           }
           for(const [group,rectangles] of rectanglesByGroup){
             const probe=document.createElementNS(NS,"path");
             probe.setAttribute("d","M0 0h1v1z");
             probe.setAttribute("fill",rectangles[0].fill);
             group.appendChild(probe);
             try{
               let matchesRectangle=false;
               for(const rectangle of rectangles){
                 if(yieldSimplifyWork())await pauseSimplify();
                 if(rectangle.element.matches(rule.selectorText)){matchesRectangle=true;break}
               }
               if(matchesRectangle||probe.matches(rule.selectorText)){
                 throw new Error("Simplify cannot preserve CSS rules that target individual rectangles or generated paths.");
               }
             }catch(error){
               if(error.message.startsWith("Simplify cannot preserve CSS"))throw error;
               throw new Error(`Simplify could not verify CSS selector "${rule.selectorText}".`);
             }finally{probe.remove()}
           }
         }
         if(rule.styleSheet)await inspectRules(rule.styleSheet.cssRules);
         if(rule.cssRules)await inspectRules(rule.cssRules);
       }
     };
     try{await inspectRules(rules)}
     catch(error){
       if(error.message.startsWith("Simplify "))throw error;
       throw new Error(`Simplify could not inspect embedded CSS: ${error.message}`);
     }
   }

   const outputs=new Map();
   let overlapChecks=0;
   for(const [group,rectangles] of rectanglesByGroup){
     let hasOverlaps=false;
     if(!(trustedPixelized&&group.hasAttribute("data-pixelized-image"))){
       const active=[];
       for(const rectangle of [...rectangles].sort((a,b)=>a.x-b.x||a.y-b.y)){
         if(yieldSimplifyWork())await pauseSimplify();
         for(let i=active.length-1;i>=0;i--)if(active[i].x+active[i].width<=rectangle.x)active.splice(i,1);
         for(const other of active){
           if(yieldSimplifyWork())await pauseSimplify();
           if(++overlapChecks>5000000)throw new Error("This SVG is too complex to check for overlapping pixels safely.");
           if(other.y<rectangle.y+rectangle.height&&rectangle.y<other.y+other.height){
             hasOverlaps=true;
           }
         }
         active.push(rectangle);
       }
     }
     if(hasOverlaps){
       const paths=[];
       for(const rectangle of rectangles){
         if(yieldSimplifyWork())await pauseSimplify();
         const path=document.createElementNS(NS,"path");
         path.setAttribute("d",`M${rectangle.x} ${rectangle.y}h${rectangle.width}v${rectangle.height}h${String(-rectangle.width)}z`);
         path.setAttribute("fill",rectangle.fill);
         if(rectangle.id!==null)path.setAttribute("id",rectangle.id);
         if(rectangle.fillOpacity!==null)path.setAttribute("fill-opacity",rectangle.fillOpacity);
         paths.push(path);
       }
       outputs.set(group,paths);
       continue;
     }
     const edgesByStyle=new Map();
     for(let rectangleIndex=0;rectangleIndex<rectangles.length;rectangleIndex++){
       const rectangle=rectangles[rectangleIndex];
       if(yieldSimplifyWork())await pauseSimplify();
       const hasId=rectangle.element.hasAttribute("id");
       const key=JSON.stringify([rectangle.fill,rectangle.fillOpacity,hasId?rectangleIndex:null]);
       let shape=edgesByStyle.get(key);
       if(!shape){shape={fill:rectangle.fill,fillOpacity:rectangle.fillOpacity,id:hasId?rectangle.id:null,horizontal:new Map(),vertical:new Map(),rectangleData:"",traceable:true};edgesByStyle.set(key,shape)}
       const addEdge=(lines,coordinate,start,end,direction)=>{
         const lineKey=String(coordinate);
         if(!lines.has(lineKey))lines.set(lineKey,{coordinate,events:new Map()});
         const events=lines.get(lineKey).events;
         events.set(start,(events.get(start)||0)+direction);
         events.set(end,(events.get(end)||0)-direction);
       };
       shape.rectangleData+=`M${rectangle.x} ${rectangle.y}h${rectangle.width}v${rectangle.height}h${String(-rectangle.width)}z`;
       if(![rectangle.x,rectangle.y,rectangle.width,rectangle.height,rectangle.x+rectangle.width,rectangle.y+rectangle.height].every(Number.isSafeInteger)){
         shape.traceable=false;
         continue;
       }
       addEdge(shape.horizontal,rectangle.y,rectangle.x,rectangle.x+rectangle.width,1);
       addEdge(shape.horizontal,rectangle.y+rectangle.height,rectangle.x,rectangle.x+rectangle.width,-1);
       addEdge(shape.vertical,rectangle.x,rectangle.y,rectangle.y+rectangle.height,-1);
       addEdge(shape.vertical,rectangle.x+rectangle.width,rectangle.y,rectangle.y+rectangle.height,1);
     }
     const paths=[];
     for(const shape of edgesByStyle.values()){
       let data=shape.rectangleData;
       if(shape.traceable){
       const edges=[];
       const addBoundaryEdges=async(lines,horizontal)=>{
         for(const {coordinate,events} of lines.values()){
           if(yieldSimplifyWork())await pauseSimplify();
           const positions=[...events.keys()].sort((a,b)=>a-b);
           let direction=0;
           for(let i=0;i<positions.length-1;i++){
             if(yieldSimplifyWork())await pauseSimplify();
             const position=positions[i];
             direction+=events.get(position);
             const next=positions[i+1];
             if(!direction||next===position)continue;
             const start=horizontal
               ?(direction>0?{x:position,y:coordinate}:{x:next,y:coordinate})
               :(direction>0?{x:coordinate,y:position}:{x:coordinate,y:next});
             const end=horizontal
               ?(direction>0?{x:next,y:coordinate}:{x:position,y:coordinate})
               :(direction>0?{x:coordinate,y:next}:{x:coordinate,y:position});
             edges.push({start,end,used:false});
           }
         }
       };
       await addBoundaryEdges(shape.horizontal,true);
       await addBoundaryEdges(shape.vertical,false);
       const pointKey=point=>`${point.x},${point.y}`,outgoing=new Map();
       for(let index=0;index<edges.length;index++){
         if(yieldSimplifyWork())await pauseSimplify();
         const edge=edges[index];
         const key=pointKey(edge.start);
         if(!outgoing.has(key))outgoing.set(key,[]);
         outgoing.get(key).push(index);
       }
       data="";
       const directionOf=edge=>edge.end.x>edge.start.x?0:edge.end.y>edge.start.y?1:edge.end.x<edge.start.x?2:3;
       for(let i=0;i<edges.length;i++){
         if(yieldSimplifyWork())await pauseSimplify();
         const first=edges[i];
         if(first.used)continue;
         const start=first.start,points=[start];
         let edge=first,closed=false;
         for(let steps=0;steps<=edges.length;steps++){
           if(yieldSimplifyWork())await pauseSimplify();
           edge.used=true;points.push(edge.end);
           if(pointKey(edge.end)===pointKey(start)){closed=true;break}
           const candidates=(outgoing.get(pointKey(edge.end))||[]).filter(index=>!edges[index].used);
           if(!candidates.length)break;
           const incoming=directionOf(edge);
           candidates.sort((a,b)=>{
             const turnA=(directionOf(edges[a])-incoming+4)%4;
             const turnB=(directionOf(edges[b])-incoming+4)%4;
             return [1,0,3,2].indexOf(turnA)-[1,0,3,2].indexOf(turnB);
           });
           edge=edges[candidates[0]];
         }
         if(!closed)throw new Error("Simplify could not close a color boundary.");
         points.pop();
         if(points.length<3)throw new Error("Simplify found an invalid color boundary.");
         const corners=[];
         for(let index=0;index<points.length;index++){
           if(yieldSimplifyWork())await pauseSimplify();
           const point=points[index];
           const previous=points[(index+points.length-1)%points.length],next=points[(index+1)%points.length];
           if(!((previous.x===point.x&&point.x===next.x)||(previous.y===point.y&&point.y===next.y)))corners.push(point);
         }
         if(corners.length<3)throw new Error("Simplify found an invalid color boundary.");
         let pathData=`M${corners[0].x} ${corners[0].y}`;
         for(let j=0;j<corners.length;j++){
           if(yieldSimplifyWork())await pauseSimplify();
           const from=corners[j],to=corners[(j+1)%corners.length];
           if(from.y===to.y)pathData+=`h${String(to.x-from.x)}`;
           else if(from.x===to.x)pathData+=`v${String(to.y-from.y)}`;
           else throw new Error("Simplify found a non-orthogonal pixel boundary.");
         }
         data+=`${pathData}z`;
       }
       if(shape.rectangleData.length<data.length)data=shape.rectangleData;
       }
       const path=document.createElementNS(NS,"path");
       path.setAttribute("d",data);
       path.setAttribute("fill",shape.fill);
       if(shape.id!==null)path.setAttribute("id",shape.id);
       if(shape.fillOpacity!==null)path.setAttribute("fill-opacity",shape.fillOpacity);
       paths.push(path);
     }
     outputs.set(group,paths);
   }
   const sourceLength=()=>root===svg?serializeSvg().length:new XMLSerializer().serializeToString(root).length;
   const beforeLength=ignoreLayers
     ?(originalRoot===svg?serializeSvg().length:new XMLSerializer().serializeToString(originalRoot).length)
     :sourceLength();
   outputs.forEach((paths,group)=>{
     let insertedPaths=false;
     const children=[...group.childNodes].flatMap(child=>{
       if(child.nodeType!==1||groupAnimationOf(child))return[child];
       if(!insertedPaths){insertedPaths=true;return paths}
       return[];
     });
     group.replaceChildren(...children);
   });
   groupTransformUpdates.forEach(({group,normalized})=>normalized?group.setAttribute("transform",normalized):group.removeAttribute("transform"));
   root.querySelectorAll(".editor-selected").forEach(element=>element.classList.remove("editor-selected"));
   if(!detached&&!ignoreLayers){
     selected=[];treeSelectionAnchor=null;
     prepareDrawableElements(root);
     buildTree();refreshViewBoxOverlay();saveHistory();
   }
   const afterLength=sourceLength();
   if(afterLength>=beforeLength){
     if(detached)throw new Error("Simplify made no size reduction; the SVG was left unchanged.");
     if(!ignoreLayers)undo();
     status.textContent="Simplify made no size reduction; the SVG was left unchanged.";
     return null;
   }
   if(ignoreLayers){
     originalRoot.replaceChildren(...[...root.childNodes].map(node=>node.cloneNode(true)));
     if(!detached){
       selected=[];treeSelectionAnchor=null;
       prepareDrawableElements(originalRoot);
       buildTree();refreshViewBoxOverlay();saveHistory();
     }
   }
   const reduction=Math.round((1-afterLength/beforeLength)*100);
   const pathCount=[...outputs.values()].reduce((total,paths)=>total+paths.length,0);
   const message=`Simplified: ${rectangleCount} rectangles in ${outputs.size} groups to ${pathCount} paths (${reduction}% fewer characters; ${beforeLength.toLocaleString()} → ${afterLength.toLocaleString()}).`;
   if(status)status.textContent=message;
   return {source:new XMLSerializer().serializeToString(root),message};
 }catch(error){
   if(detached)throw error;
   status.textContent=`Simplify failed: ${error.message}`;
   return null;
 }finally{
   if(button)button.disabled=!svg;
 }
}
$("simplifyButton").addEventListener("click",()=>simplifySvg({ignoreLayers:$("simplifyIgnoreLayers").checked}));

let activeToolsConversion=null;
async function convertMultipleImages(fromFolder=false){
 const button=$("convertMultipleImages"),folderButton=$("convertImageFolder");
 const cancelButton=$("cancelToolsConversion");
 const status=$("toolsStatus"),results=$("toolsResults");
 const api=window.pywebview?.api;
 if(activeToolsConversion)return;
 results.replaceChildren();
 if(typeof api?.vectorize_image!=="function"||typeof api?.save_svg_to_output!=="function"||
    (fromFolder
      ?typeof api?.open_tools_folder!=="function"||typeof api?.read_tool_image!=="function"
      :typeof api?.open_files!=="function")){
   status.textContent="Batch conversion requires the desktop app.";
   return;
 }
 const run={cancelled:false};
 activeToolsConversion=run;
 button.disabled=true;folderButton.disabled=true;
 cancelButton.hidden=false;cancelButton.disabled=false;cancelButton.textContent="Cancel";
 try{
   status.textContent=fromFolder?"Choose a folder containing images.":"Choose the images to convert.";
   const selection=fromFolder?await api.open_tools_folder():await api.open_files("tools");
   if(selection?.error)throw new Error(selection.error);
   if(selection?.cancelled||run.cancelled){
     if(run.cancelled)status.textContent="Canceled before conversion.";
     return;
   }
   if(!Array.isArray(selection?.files)){
     throw new Error("The file picker returned an invalid image list.");
   }
   if(!selection.files.length){
     status.textContent=fromFolder?"No supported images were found in the selected folder.":"No images were selected.";
     for(const message of selection.errors||[]){
       const item=document.createElement("li");item.className="tools-failure";item.textContent=message;
       results.appendChild(item);
     }
     return;
   }
   if(selection.files.some(file=>typeof file?.name!=="string"||
      (fromFolder&&(typeof file.source_path!=="string"||typeof file.relative_path!=="string")))){
     throw new Error("The file picker returned an invalid image entry.");
   }
   const files=selection.files,simplify=$("toolsSimplify").checked,format=$("toolsFormat").checked;
   const imageMode=imageConversionStrategy();
   let savedCount=0;
   for(const message of selection.errors||[]){
     const item=document.createElement("li");item.className="tools-failure";item.textContent=message;
     results.appendChild(item);
   }
   status.textContent=`Converting ${files.length} image(s)…`;
   for(let index=0;index<files.length;index++){
     if(run.cancelled)break;
     const file=files[index];
     try{
       const extension=String(file.name||"").split(".").pop().toLowerCase();
       if(!["png","jpg","jpeg","webp","bmp","tif","tiff"].includes(extension)){
         throw new Error("Unsupported image format.");
       }
       const image=fromFolder?await api.read_tool_image(file.source_path):{data:file.data};
       if(run.cancelled)break;
       if(image?.error)throw new Error(image.error);
       if(typeof image?.data!=="string"||!image.data){
         throw new Error("The selected image data is missing.");
       }
       const converted=await api.vectorize_image(image.data,file.name,imageMode);
       if(run.cancelled)break;
       if(!converted?.svg)throw new Error(converted?.error||"The converter did not return an SVG.");
       let source=converted.svg;
       if(simplify){
         const parsed=new DOMParser().parseFromString(source,"image/svg+xml");
         if(parsed.documentElement?.localName==="parsererror"||parsed.documentElement?.localName!=="svg"){
           throw new Error("The converter returned an invalid SVG for simplification.");
         }
         const simplified=await simplifySvg({
           root:parsed.documentElement,detached:true,shouldCancel:()=>run.cancelled,
           trustedPixelized:imageMode==="pixelized"
         });
         if(run.cancelled)break;
         source=simplified.source;
       }
       if(run.cancelled)break;
       if(format)source=formatSvgSource(source);
       const relativePath=fromFolder
         ?[selection.folder_name,file.relative_path].filter(Boolean).join("/")
         :"";
       const output=await api.save_svg_to_output(source,file.name,relativePath);
       if(run.cancelled)break;
       if(!output?.saved)throw new Error(output?.error||"The SVG could not be saved.");
       savedCount++;
       const item=document.createElement("li");
       item.textContent=`${fromFolder?file.relative_path:file.name} → ${output.path}`;
       results.appendChild(item);
     }catch(error){
       if(run.cancelled)break;
       const item=document.createElement("li");
       item.className="tools-failure";
       item.textContent=`${file.name||`Image ${index+1}`}: ${error?.message||String(error)}`;
       results.appendChild(item);
     }
     status.textContent=`Processed ${index+1} of ${files.length} image(s); ${savedCount} saved to out/.`;
   }
   status.textContent=run.cancelled
     ?`Canceled: ${savedCount} of ${files.length} SVG(s) saved to out/.`
     :`Finished: ${savedCount} of ${files.length} SVG(s) saved to out/.`;
 }catch(error){
   status.textContent=error?.message||String(error);
 }finally{
   activeToolsConversion=null;
   button.disabled=false;folderButton.disabled=false;
   cancelButton.hidden=true;cancelButton.disabled=false;cancelButton.textContent="Cancel";
 }
}
$("convertMultipleImages").addEventListener("click",()=>convertMultipleImages(false));
$("convertImageFolder").addEventListener("click",()=>convertMultipleImages(true));
$("cancelToolsConversion").addEventListener("click",()=>{
 if(!activeToolsConversion)return;
 activeToolsConversion.cancelled=true;
 $("cancelToolsConversion").disabled=true;
 $("cancelToolsConversion").textContent="Canceling…";
 $("toolsStatus").textContent="Canceling after the current operation…";
});

// Builder wiring
document.querySelectorAll('[data-shape]').forEach(btn=>{
  btn.addEventListener('click',()=> bldInsertShape(btn.getAttribute('data-shape')));
});
 $("builderPivotTool").addEventListener("click",placeBuilderPivot);
const _pathCutterToggle = document.getElementById('pathCutterToggle');
const _pcCursor = document.getElementById('pathCutterCursor');
function setPathCutterShape(shape){
  pathCutterShape=shape;
  _pcCursor?.classList.toggle("square",shape==="square");
  document.querySelectorAll("[data-cutter-shape]").forEach(button=>{
    const active=button.dataset.cutterShape===shape;
    button.classList.toggle("active",active);
    button.setAttribute("aria-pressed",String(active));
  });
}
document.querySelectorAll("[data-cutter-shape]").forEach(button=>{
  button.addEventListener("click",()=>setPathCutterShape(button.dataset.cutterShape));
});
function updatePCCursor(e){
  if(!_pcCursor) return;
  if(!pathCutterOn || !builderEnabled){ _pcCursor.hidden = true; return; }
  const preview = document.querySelector('.builder-preview');
  if(!preview) return;
  const rect = preview.getBoundingClientRect();
  const x = e.clientX - rect.left, y = e.clientY - rect.top;
  const r = Number($('pathCutterRadius')?.value||8);
  _pcCursor.style.left = x + 'px';
  _pcCursor.style.top = y + 'px';
  _pcCursor.style.width = (r*2) + 'px';
  _pcCursor.style.height = (r*2) + 'px';
  _pcCursor.hidden = false;
}
if(_pathCutterToggle){ _pathCutterToggle.addEventListener('change', e=>{
 pathCutterOn=e.target.checked;
 $("bldCanvas").style.cursor=pathCutterOn?"crosshair":"default";
  if(!pathCutterOn && _pcCursor) _pcCursor.hidden = true;
  const st=$("bldStatus"); if(st) st.textContent=pathCutterOn
    ?"Path Cutter active: drag over paths to remove points within the radius."
    :"Builder ready.";
}); }
const _pathCutterRadius=$("pathCutterRadius");
if(_pathCutterRadius)_pathCutterRadius.addEventListener("input",()=>{
  const out=$("pathCutterRadiusOut");if(out)out.textContent=_pathCutterRadius.value;
});
$("bldCanvas").addEventListener('mousemove', updatePCCursor);
$("bldCanvas").addEventListener('mouseleave', ()=>{ if(_pcCursor) _pcCursor.hidden = true; });
