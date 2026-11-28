/* Viking Culture image importer. OCR runs in the browser; screenshots are not uploaded. */
(() => {
  "use strict";
  const $p = id => document.getElementById(id);
  const BASE_W = 1536, BASE_H = 709;
  const TYPES = {
    buildings: [
      {id:"bee",name:"벌집",prod:"벌집",level:[91,118,171,152],count:[181,51,232,102]},
      {id:"fishpier",name:"부두",prod:"부두",level:[222,118,301,151],count:[310,51,362,102]},
      {id:"expedition",name:"탐험 부두",prod:"탐험 부두",level:[220,250,307,285],count:[310,184,361,236]},
      {id:"harbor",name:"선원 항구",prod:"선원 항구"},
      {id:"tavern",name:"선술집",prod:null,level:[91,380,171,417],count:[182,314,232,375]},
      {id:"workerhome",name:"일꾼의 집",home:"Home_Worker",level:[222,382,304,415],count:[304,312,360,368]},
      {id:"sailorhome",name:"선원의 집",home:"Home_Sailor",level:[91,513,176,548],count:[181,451,233,503]}
    ],
    stock: [
      {id:"penny",name:"페니",box:[448,14,510,39],target:"penny"},
      {id:"honey",name:"꿀",box:[556,14,617,39],target:"벌집"},
      // The fish icon extends through x=658. Start after it so OCR cannot
      // mistake the icon for a leading digit (320.4K -> 8320.4K).
      {id:"fish",name:"생선",box:[662,14,726,39],target:"부두"},
      {id:"mead",name:"벌꿀 술",box:[367,182,457,217],target:"벌꿀 술"},
      {id:"pottery",name:"도자기 보물",box:[684,182,764,219],target:"도자기 보물"},
      {id:"gold",name:"황금 보물",box:[1000,182,1080,220],target:"황금 보물"},
      {id:"dried",name:"건어물",box:[376,269,449,302],target:"건어물"},
      {id:"spice",name:"향신료 보물",box:[686,269,770,302],target:"향신료 보물"},
      {id:"gem",name:"보석 보물",box:[997,269,1090,302],target:"보석 보물"}
    ]
  };
  let ocrWorker = null, busy = false, findings = [];
  const photoPrompt = "건물 목록과 보유량 사진을 함께 선택할 수 있습니다.";

  function setStatus(message, error=false) {
    const el=$p("photoStatus");
    el.textContent=message;
    el.classList.toggle("bad",error);
  }
  function setApplyStatus(message="") {
    const status=$p("photoApplyStatus");
    status.textContent=message;
    status.hidden=!message;
  }
  function makeEntry(id,label,value,source,kind,extra="") {
    return {id,label,value,source,kind,extra};
  }
  function numeric(text, level=false) {
    const cleaned=String(text||"").toUpperCase().replace(/\s/g,"").replace(/[O]/g,"0");
    if(level){
      return /^[1-6]$/.test(cleaned)?Number(cleaned):null;
    }
    const match=cleaned.match(/^(?:[X×])?(\d[\d,]*(?:\.\d+)?)([KM]?)$/);
    if(!match)return null;
    const raw=Number(match[1].replace(/,/g,""));
    const value=raw*(match[2]==="M"?1e6:match[2]==="K"?1e3:1);
    return Number.isFinite(value)&&value>=0&&value<=1e12?Math.round(value):null;
  }
  async function loadOCR() {
    if(ocrWorker)return ocrWorker;
    if(!window.Tesseract){
      await new Promise((resolve,reject)=>{
        const s=document.createElement("script");
        s.src="https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js";
        s.async=true;
        s.onload=resolve;
        s.onerror=()=>reject(new Error("인식 엔진을 불러오지 못했습니다. 인터넷 연결을 확인하세요."));
        document.head.append(s);
      });
    }
    if(!window.Tesseract?.createWorker)throw new Error("사진 인식 엔진이 지원되지 않습니다.");
    const worker=await window.Tesseract.createWorker("eng",1,{logger:()=>{}});
    await worker.setParameters({tessedit_char_whitelist:"0123456789.,KkMmXx",tessedit_pageseg_mode:"7"});
    ocrWorker=worker;
    return worker;
  }
  async function readImage(file){
    if(!file||!file.type.startsWith("image/"))throw new Error("이미지 파일을 선택해주세요.");
    if(file.size>20*1024*1024)throw new Error("20MB 이하 사진을 사용해주세요.");
    const url=URL.createObjectURL(file);
    try {
      const img=new Image();
      await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=()=>reject(new Error("사진을 열 수 없습니다."));img.src=url;});
      if(Math.abs(img.width/img.height - BASE_W/BASE_H)>0.30)throw new Error("가로형 게임 전체 화면을 캡처해주세요. 현재 화면 비율은 인식하기 어렵습니다.");
      return img;
    } finally { URL.revokeObjectURL(url); }
  }
  function crop(img,box,scale=5){
    const sx=img.width/BASE_W,sy=img.height/BASE_H;
    const [x1,y1,x2,y2]=box;
    const width=Math.max(2,Math.round((x2-x1)*scale));
    const height=Math.max(2,Math.round((y2-y1)*scale));
    const canvas=document.createElement("canvas");
    canvas.width=width;canvas.height=height;
    const ctx=canvas.getContext("2d",{willReadFrequently:true});
    ctx.fillStyle="#fff";ctx.fillRect(0,0,width,height);
    ctx.imageSmoothingEnabled=true;
    ctx.drawImage(img,x1*sx,y1*sy,(x2-x1)*sx,(y2-y1)*sy,0,0,width,height);
    return canvas;
  }
  function isStockScreen(img){
    // The inventory dialog leaves several large areas of parchment below the items.
    // Check all three so scenery or another game panel cannot supply stock numbers.
    const patches=[[750,340,790,364],[500,435,536,459],[1120,490,1156,514]];
    return patches.every(box=>{
      const canvas=crop(img,box,1);
      const pixels=canvas.getContext("2d").getImageData(0,0,canvas.width,canvas.height).data;
      let paper=0;
      for(let i=0;i<pixels.length;i+=4){
        const r=pixels[i],g=pixels[i+1],b=pixels[i+2];
        if(r>205&&g>182&&r>g&&g>b+17)paper++;
      }
      return paper*4/pixels.length>.75;
    });
  }
  function badgeExists(img,box){
    const canvas=crop(img,box,1);
    const data=canvas.getContext("2d",{willReadFrequently:true}).getImageData(0,0,canvas.width,canvas.height).data;
    let colored=0,total=0;
    for(let p=0;p<data.length;p+=4){
      const [r,g,b]=[data[p],data[p+1],data[p+2]];
      if(r>140&&r>g+25&&g>b+13&&g>70&&g<210)colored++;
      total++;
    }
    return colored/total>0.09;
  }
  async function readValue(worker,img,box,isLevel=false){
    const canvas=crop(img,box);
    let result=(await worker.recognize(canvas)).data.text;
    let val=numeric(result,isLevel);
    if(val===null){
      const ctx=canvas.getContext("2d",{willReadFrequently:true});
      const pixels=ctx.getImageData(0,0,canvas.width,canvas.height);
      for(let j=0;j<pixels.data.length;j+=4)for(let k=0;k<3;k++)pixels.data[j+k]=255-pixels.data[j+k];
      ctx.putImageData(pixels,0,0);
      result=(await worker.recognize(canvas)).data.text;
      val=numeric(result,isLevel);
    }
    return val;
  }

  function stockVariant(img,box,mode){
    const cv=crop(img,box,mode==='original'?5:6);
    if(mode==='original')return cv;
    const ctx=cv.getContext('2d',{willReadFrequently:true}),d=ctx.getImageData(0,0,cv.width,cv.height);
    // Stock dialogs dim the game header. A fixed 145 threshold can erase
    // every fish digit; adapt to the brightness of this icon-free number crop.
    let fishThreshold=145;
    if(box[1]<60){
      let brightest=0;
      for(let i=0;i<d.data.length;i+=4)brightest=Math.max(brightest,.299*d.data[i]+.587*d.data[i+1]+.114*d.data[i+2]);
      fishThreshold=Math.max(45,brightest*.65);
    }
    for(let i=0;i<d.data.length;i+=4){
      const r=d.data[i],g=d.data[i+1],b=d.data[i+2],gray=.299*r+.587*g+.114*b;
      // Header digits are light on dark; stock-panel digits are dark on light.
      const header=box[1]<60;
      const v=mode==='contrast'?(header?255-gray:gray):(header?(gray>fishThreshold?0:255):(gray<135?0:255));
      d.data[i]=d.data[i+1]=d.data[i+2]=v;
    }
    ctx.putImageData(d,0,0);
    let left=0,top=0,right=cv.width,bottom=cv.height;
    if(mode==='binary'){
      left=cv.width;top=cv.height;right=0;bottom=0;
      for(let y=0;y<cv.height;y++)for(let x=0;x<cv.width;x++){
        if(d.data[(y*cv.width+x)*4]<128){left=Math.min(left,x);top=Math.min(top,y);right=Math.max(right,x+1);bottom=Math.max(bottom,y+1);}
      }
      if(right<=left||bottom<=top){left=0;top=0;right=cv.width;bottom=cv.height;}
    }
    const padded=document.createElement('canvas');padded.width=right-left+20;padded.height=bottom-top+20;
    const c=padded.getContext('2d');c.fillStyle='white';c.fillRect(0,0,padded.width,padded.height);c.drawImage(cv,left,top,right-left,bottom-top,10,10,right-left,bottom-top);
    return padded;
  }
  function stockConsensus(readings){
    const valid=readings.filter(r=>r.value!==null), votes=new Map();
    for(const r of valid)votes.set(r.value,(votes.get(r.value)||0)+1);
    const ranked=[...votes].sort((a,b)=>b[1]-a[1]);
    const agreed=ranked.length>0&&ranked[0][1]>=2;
    const conflict=ranked.length>1;
    return {value:ranked.length?(agreed||ranked.length===1?ranked[0][0]:null):null,
      candidates:ranked.map(([value])=>value),
      needsReview:!agreed||conflict, approximate:valid.some(r=>/[KM]/i.test(r.text)),
      extra:conflict?'인식 결과 불일치: '+ranked.map(r=>r[0]).join(' / ')+' · 직접 확인':
        !agreed?'교차 검증 부족 · 직접 확인':''};
  }

  function stockNumber(text,header){
    const cleaned=String(text||"").toUpperCase().replace(/\s/g,"").replace(/O/g,"0");
    if(header&&/^\d+(?:[.,]\d+)?[KM]$/.test(cleaned))return numeric(cleaned.replace(",","."));
    // Exact balances are integers. OCR can mistake their thousands comma for a dot.
    if(!/^(?:\d+|\d{1,3}(?:[.,]\d{3})+)$/.test(cleaned))return null;
    return numeric(cleaned.replace(/[.,]/g,""));
  }

  // Independently count full-height glyphs in the stock panel. OCR agreement
  // alone is insufficient: several variants can all drop the same digits.
  function panelNumberImage(img,box,threshold=135,direct=false){
    const cv=direct?img:crop(img,box,4),ctx=cv.getContext('2d',{willReadFrequently:true});
    const {data}=ctx.getImageData(0,0,cv.width,cv.height),w=cv.width,h=cv.height;
    const mask=new Uint8Array(w*h),seen=new Uint8Array(w*h),parts=[];
    for(let i=0;i<mask.length;i++)mask[i]=.299*data[i*4]+.587*data[i*4+1]+.114*data[i*4+2]<threshold?1:0;
    for(let i=0;i<mask.length;i++){
      if(!mask[i]||seen[i])continue;
      const stack=[i],points=[];seen[i]=1;
      let left=w,right=0,top=h,bottom=0;
      while(stack.length){
        const p=stack.pop(),x=p%w,y=Math.floor(p/w);points.push(p);
        left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
        for(let yy=Math.max(0,y-1);yy<=Math.min(h-1,y+1);yy++)for(let xx=Math.max(0,x-1);xx<=Math.min(w-1,x+1);xx++){
          const q=yy*w+xx;if(mask[q]&&!seen[q]){seen[q]=1;stack.push(q);}
        }
      }
      parts.push({left,right,top,bottom,points});
    }
    const tallest=Math.max(0,...parts.map(p=>p.bottom-p.top+1));
    const digits=parts.filter(p=>p.bottom-p.top+1>=Math.max(20,tallest*.65)&&p.points.length>=30);
    if(!digits.length)return null;
    const top=Math.min(...digits.map(p=>p.top)),bottom=Math.max(...digits.map(p=>p.bottom));
    // Reject non-aligned shapes instead of claiming a reliable digit count.
    if(digits.some(p=>Math.abs(p.top-top)>(bottom-top+1)*.25))return null;
    // Touching the crop edge or implausibly wide components can indicate a
    // clipped digit, adjacent icon, or merged digits. Do not trust that count.
    const height=bottom-top+1;
    if(digits.some(p=>p.left===0||p.right===w-1||p.top===0||p.bottom===h-1||p.right-p.left+1>height*.95))return null;
    digits.sort((a,b)=>a.left-b.left);
    const left=Math.min(...digits.map(p=>p.left)),right=Math.max(...digits.map(p=>p.right));
    const result=document.createElement('canvas');result.width=right-left+33;result.height=bottom-top+33;
    const c=result.getContext('2d'),d=c.createImageData(result.width,result.height);d.data.fill(255);
    for(const part of digits)for(const p of part.points){
      const i=((Math.floor(p/w)-top+16)*result.width+(p%w)-left+16)*4;
      d.data[i]=d.data[i+1]=d.data[i+2]=0;
    }
    c.putImageData(d,0,0);
    return {canvas:result,count:digits.length,digits:digits.map(part=>{
      const digit=document.createElement('canvas');digit.width=part.right-part.left+33;digit.height=height+32;
      const c=digit.getContext('2d');c.fillStyle='white';c.fillRect(0,0,digit.width,digit.height);
      c.drawImage(result,part.left-left+16,16,part.right-part.left+1,height,16,16,part.right-part.left+1,height);
      return digit;
    })};
  }

  const STOCK_DIGIT_PATTERNS={"0":["AAAAH4AH/AB/4A//APnwHw+B8PgfB4HgeB4Hg+B8PgfD4Hw+B8PgfD4Hw+B8PgfD4HweB8HgeB4HgfD4Hw+B8PgPnwD/8Af+AH/gA/gAAAA=","AAAADwAD/AB/4A//AP/wHw8B4PgeB4HgeB4HgeB4HgeB4HgeB4HgeB4HgeB4HgeB4HgeB4HgeB4HgeB4Hg+B8PgPnwD/8A/+AH/AA/gAAAA=","AAAAP4AH/AB/4A/+APvwHx8B4PgeD4PgeD4Hg+B4PgfD4Hw+B8PgfD4Hw+B8PgfD4Hw+B4PgeD4HgeD4Hg+B8fAPvwD/4A/+AH/AA/gAAAA="],"1":["AAAAAeAAPgAH8AD/AB/wA/8Af/AP3wBx8AIfAAHwAB8AAfAAHwAB8AAfAAHwAB8AAfAAHwAB8AAfAAHwAB8AAfAAHwAB8AAfAAHwAB4AAAA=","AAAAAeAAPgAH4AD+AB/gA/4Af+AH3gBx4AAeAAHgAB4AAeAAHgAB4AAeAAHgAB4AAeAAHgAB4AAeAAHgAB4AAeAAHgAB4AAeAAHgAB4AAAA="],"2":["AAAAP4AH/gD/8B//Af/wDB+AAfgAD4AA+AAPgAD4AB8AAfAAHwAD8AB+AAfAAPwAD4AB8AA+AAPgAHwAD4AB+AAfyAH//D//w//8H//AAAA=","AAAAP4AH/gD/8B//Af/wHB+AAPgAD4AA+AAPgAD4AA8AAfAAHwAD4AA+AAfAAPwAD4AB8AA+AAfgAHwAD4AB+AAfwQH//D//wf/8H/+AAAA=","AAAAP4AH/AD/8B//Af/4DB+AAPgAD4AA+AAPgAD4AB8AAfAAHwAD8AB+AAfAAPwAD4AB8AA+AAPgAHwAD4AB+AAfzAH/+D//w//8H/+AAAA="],"3":["AAAAP4AH/gH/8B//AP/4AA+AAPgAD4AA+AAPgADwAB8AB+AD/AA/wAP+AAfwAB+AAPgAB8AAfAAHwAB8AA/AAPgcP4H/8B/+Af/AB/AAAAA=","AAAAPwAP/AH/8B//Af/wAB+AAPgAD4AA+AAPgAHwAB8AB+AD/AB/gAf8AB/gAB8AAfgAD4AAeAAHwAB8AA+AAPgQP4P/8D//A//AH/gAAAA=","AAAAf8AP/gH/8B//AOP4AA+AAPgAD4AA+AAPgADwAB8AB+AD/AA/wAP+AAfwAB+AAPgAD8AAfAAHwAB8AA/AAPgwP4P/8D//A//gH/gAAAA="],"4":["AAAAA+AAfwAH8AB/AA/wAP8AH/AD/wA/8AP/ADnwB58A8fAPHwHh8B4fAeHwPB8DwfB//8f//n//5//+H//AAfAAHwAB8AAfAAHwAB4AAAA=","AAAAAeAAPgAH8AB/AA/wAP8AH/AB/wA/8APfAH3wB58AcfAPHwHx8B4fAeHwPB8DwfB+/4f//H//5//+H//AAfAAHwAB8AAfAAHwAB4AAAA=","AAAAA+AAfgAH4AD+AA/gAf4AH+AD/gA/4AP+AHvgB74A8eAfHgHh4B4eA8HgPB8Hw/B//8f//n//5//+P//AA/AAHwAB8AAeAAHgAB4AAAA="],"5":["AAAAf+AP/wH/8B//Af9AHwAB8AAfAAHwAB8AAfAAH/AB/8Af/gH/8A//gAH4AB+AAPgAD4AA+AAPgAD4AB+AAfgcf4H/4B/+Af/AD+AAAAA=","AAAA/+AP/wD/8A/+APgAHwAB8AAeAAHgAB4AAfAAH/AD/+A//wH/8AA/AAH4AA+AAPwAD8AA/AAPwAD4AA+AAfA8fwP/8D/+Af+AD+AAAAA=","AAAAf+AP/wD/8A//AP/gDwAA8AAPAADgAB8AAfAAH/AB/8Af/gH/8AR/AAH4AA+AAPgAB4AAeAAPgAD4AA+AAfg//wP/8D/+Af+AD/AAAAA="],"6":["AAAAB/AA/wA/8AP/AH4AB8AA+AAPAADwAB4AAeAAHjwD//A//wP/+D+fg/D4PgfD4Hw+B8PgfB4HweB8HgfA8PgP34D/8Af/AD/gAfwAAAA=","AAAAB+AB/wA/8Af+AH4AD4AA8AAPAAHgAB4AAeAAHjwB7+Af/wP/+D+fg/D4PweD4Hw+B8HgfB4HweB8HweB8PgPn4D/8Af+AH/gAfgAAAA=","AAAAB/AA/wAf8AP/AH4AD8AA+AAPAAHwAB4AAeAAHzwB9+Af/wP/+D+fg/D4Pw+D8Hw+B8HgfB4HwfB4Hw+A8PgPn4D/8Af/AD/gAfgAAAA="],"7":["AAAB//gf/4P//B//gf/4AA+AAPgADwAB8AAfAAHwAB4AA+AAPgAHwAB8AAfAAHwAD4AA+AAPAAHwAB8AA+AAPgAD4AA+AAfAAHwAB4AAAAA=","AAAB//g//8P//B//wAH4AA+AAPgAD4AA8AAfAAHwAD8AA+AAPgADwAB8AAfAAHgAD4AA+AAfgAHwAB8AAfAAPgAD4AA8AAfAAHwAB4AAAAA=","AAAA//Af/8P//B//wf/8AA+AAPgAD4AB8AAfAAHwAB4AA+AAPgADwAB8AAfAAHwAD4AA+AAPgAHwAB8AA+AAPgAD4AA+AAfAAHwAB8AAAAA="],"8":["AAAAH4AH/gD/8A//Afn4Hw+B4HgeB4HgeB8PgPnwD/8Af+AD/AA/wAf8AH/gD58B8PgeB4HgeB4HgeB4HgeB8Pgfn4D/8A//AH/gAfgAAAA=","AAAAP4AH/gD/8B//AfHwHg+B4HgeB4Hg8B8PAPnwD/4Af8AH/AA/wAf8AP/gH58B8PAeD4HgeB4HgeB4HgeB8Pgfn4H/8A/+AH/AAfAAAAA="],"9":["AAAAH4AH/AD/4A//Af34Hw+B4HgeB4HgeD4Hg+B8HgfB4HwfD8Hx/B//wP/4B+eAHHgAB4AAeAAHgAD4AB8AA/AA/gB/4A/8AP8AD8AAAAA=","AAAAP4AH/AD/4B//Af/wHw+B4Pg+B4PgeD4Hg+B4PgeD4HwfD4Hx+B//gP/4D+eAGHgAB4AAeAAPgAHwAB8AA/AB/gD/wB/4Af4AD8AAAAA="]};
  function stockGlyphSignature(cv){const {data}=cv.getContext('2d').getImageData(0,0,cv.width,cv.height);let l=cv.width,t=cv.height,r=0,b=0;for(let y=0;y<cv.height;y++)for(let x=0;x<cv.width;x++)if(data[(y*cv.width+x)*4]<128){l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);}const out=document.createElement('canvas');out.width=20;out.height=32;const c=out.getContext('2d');c.fillStyle='white';c.fillRect(0,0,20,32);const scale=Math.min(18/(r-l+1),30/(b-t+1));c.drawImage(cv,l,t,r-l+1,b-t+1,(20-(r-l+1)*scale)/2,(32-(b-t+1)*scale)/2,(r-l+1)*scale,(b-t+1)*scale);const d=c.getImageData(0,0,20,32).data;return Array.from({length:640},(_,i)=>d[i*4]<128?1:0);}
  function readStockGlyphs(glyphs,patterns=STOCK_DIGIT_PATTERNS,minScore=.80,minMargin=.10){
    let text='',lowest=1;
    for(const cv of glyphs.digits){
      const actual=stockGlyphSignature(cv);
      const scores=Object.entries(patterns).map(([digit,patterns])=>({digit,score:Math.max(...patterns.map(p=>comparePattern(actual,patternBits(p,640))))})).sort((a,b)=>b.score-a.score);
      if(scores[0].score<minScore||scores[0].score-scores[1].score<minMargin)return null;
      lowest=Math.min(lowest,scores[0].score);text+=scores[0].digit;
    }
    return {text,value:numeric(text),score:lowest};
  }

  async function readStock(worker,img,box){
    // Modest padding retains the first digit while keeping nearby icons out.
    const area=[box[0]-1,box[1]-1,box[2]+1,box[3]+1],readings=[],header=box[1]<60;
    for(const [mode,psm] of [['original','7'],['contrast','7'],['binary','7']]){
      await worker.setParameters({tessedit_char_whitelist:'0123456789.,KkMm',tessedit_pageseg_mode:psm});
      const text=(await worker.recognize(stockVariant(img,area,mode))).data.text;
      readings.push({text,value:stockNumber(text,header),mode});
    }
    let rejected=false,unverifiedDigits=false,glyphs=null;
    // K/M describes the mantissa, so its visible glyph count must never be
    // compared with the expanded integer (446.0K -> 446000).
    const compactHeader=header&&readings.some(r=>r.value!==null&&/[KM]/i.test(r.text));
    if(!compactHeader){
      const source=header?stockVariant(img,area,'binary'):img;
      glyphs=panelNumberImage(source,area,135,header);
      const alternate=panelNumberImage(source,area,110,header);
      if(!alternate||alternate.count!==glyphs?.count)glyphs=null;
      if(glyphs){
        const visual=readStockGlyphs(glyphs);
        if(visual&&String(visual.value).length===glyphs.count)readings.push({...visual,mode:'게임 글꼴 비교'});
        await worker.setParameters({tessedit_char_whitelist:'0123456789',tessedit_pageseg_mode:'8'});
        const text=(await worker.recognize(glyphs.canvas)).data.text;
        readings.push({text,value:numeric(text),mode:"숫자 분리"});
        for(const reading of readings){
          if(reading.value!==null&&String(reading.value).length!==glyphs.count){reading.rejectedValue=reading.value;reading.value=null;rejected=true;}
        }
      }else unverifiedDigits=true;
    }
    let result=stockConsensus(readings);
    const visualReading=readings.find(r=>r.mode==='게임 글꼴 비교');
    if(visualReading&&readings.some(r=>r!==visualReading&&r.value===visualReading.value)){
      result={...result,value:visualReading.value,candidates:[visualReading.value],needsReview:false,extra:''};
    }
    if(result.needsReview&&glyphs){
      // Retry each glyph independently when whole-line OCR disagrees or drops
      // digits. Never reconstruct missing digits by multiplying or appending 0.
      await worker.setParameters({tessedit_char_whitelist:'0123456789',tessedit_pageseg_mode:'10'});
      let text='';
      for(const digit of glyphs.digits){
        const part=(await worker.recognize(digit)).data.text.trim();
        if(!/^[0-9]$/.test(part)){text='';break;}
        text+=part;
      }
      if(text&&String(numeric(text)).length===glyphs.count){
        readings.push({text,value:numeric(text),mode:"한 글자씩"});
        result=stockConsensus(readings);
      }
    }
    if(unverifiedDigits){result.needsReview=true;result.extra=[result.extra,'숫자 자릿수 확인 실패 · 직접 확인'].filter(Boolean).join(' · ');}
    if(rejected&&result.needsReview)result.extra=[result.extra,'숫자 자릿수 불일치 감지 · 직접 확인'].filter(Boolean).join(' · ');
    const rejectedCandidates=result.needsReview?[...new Set(readings.filter(r=>r.rejectedValue!==undefined).map(r=>r.rejectedValue))]:[];
    return {...result,candidates:[...new Set([...result.candidates,...rejectedCandidates])],
      rejectedCandidates,diagnostics:readings.map(r=>({mode:r.mode,text:r.text.trim(),accepted:r.value!==null})),
      preview:crop(img,area,3).toDataURL('image/png')};
  }

  // Locate building cards by text, not their fixed row or column.
  let koreanWorker;
  function buildingId(text){
    const v=String(text||"").replace(/[\s.,·"'‘’“”()[\]{}~^\-]/g,"");
    if(/탐험.*부두|원정부두/.test(v))return "expedition";
    if(/일꾼/.test(v))return "workerhome";
    if(/호화/.test(v))return "ignore";
    if(/선원항구|^항구$/.test(v))return "harbor";
    if(/선원의집|선원주택|서워의|서원의/.test(v))return "sailorhome";
    if(/선술집|술집/.test(v))return "tavern";
    if(/벌집|벌통|벌질|벌짐|벌진|별집|법집/.test(v))return "bee";
    if(/시청/.test(v))return "ignore";
    if(/어업|부두/.test(v))return "fishpier";
    return null;
  }
  async function koreanOCR(){
    if(koreanWorker)return koreanWorker;
    await loadOCR();
    koreanWorker=await window.Tesseract.createWorker(["kor","eng"],1,{logger:()=>{}});
    return koreanWorker;
  }
  function blackWhite(img,box,zoom=3){
    const cv=crop(img,box,zoom),c=cv.getContext("2d",{willReadFrequently:true}),d=c.getImageData(0,0,cv.width,cv.height);
    for(let i=0;i<d.data.length;i+=4){
      const gray=.299*d.data[i]+.587*d.data[i+1]+.114*d.data[i+2],v=gray>=155?255:0;
      d.data[i]=d.data[i+1]=d.data[i+2]=v;
    }
    c.putImageData(d,0,0);return cv;
  }
  async function verifyStockScreen(img){
    const worker=await koreanOCR();
    await worker.setParameters({tessedit_pageseg_mode:"7"});
    const heading=crop(img,[296,121,465,148],4);
    const result=await worker.recognize(heading);
    const title=result.data.text.replace(/\s/g,"");
    if(/마야|중국|이집트|아라비아|이타카|Maya|China|Egypt|Arabia|Ithaca/i.test(title)){
      throw new Error("바이킹 문명의 보유량 사진을 선택하세요.");
    }
  }
  function extractLevels(tsv){
    const groups=new Map();
    for(const row of String(tsv||"").split(/\r?\n/).slice(1)){
      const a=row.split("\t");if(a.length<12||a[0]!=="5"||!a.slice(11).join("\t").trim())continue;
      const key=a.slice(1,5).join(":");
      if(!groups.has(key))groups.set(key,[]);
      groups.get(key).push({text:a.slice(11).join("\t"),x:Number(a[6]),y:Number(a[7])});
    }
    const arr=[];
    for(const words of groups.values()){
      words.sort((a,b)=>a.x-b.x);
      const found=words.map(w=>w.text).join("").replace(/\s/g,"").match(/레벨([1-6])/);
      if(found)arr.push({x:45+Math.min(...words.map(w=>w.x))/3,y:Math.min(...words.map(w=>w.y))/3,lv:Number(found[1])});
    }
    return arr.filter((c,i)=>arr.findIndex(p=>Math.abs(p.x-c.x)<18&&Math.abs(p.y-c.y)<18)===i);
  }

  // Exact visual fallback for the very short in-game label "부두".
  // Derived solely from the label glyphs, not a hardcoded card position.
  // High threshold avoids treating other dark-backed building names as the pier.
  // The in-game "벌집" card label may not decode reliably through Korean OCR.
  // A position-relative text-glyph check covers that case without binding
  // recognition to a fixed card row or column.
  const BEE_GLYPH="AAAAAAAAAAAAAAA4AAAAAAAAADgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAGAAAAAAAAGMYADAAAAAAYxj/MAAAAAB/+P4wAAAAAH/4HDAAAAAAZ7g8MAAAAAB/GH4wAAAAAH8Y57AAAAAAIhjDMAAAAAAf+AAwAAAAgB/4MDAAAADAADg4cAAAAOAf+D/wAAAAwB/wP/AAAACAH/g/8AAAAAAf+D/wAAAA";
  const FISH_PIER_GLYPH="AAAAAAAABAAAAAAAAAAMEAAAAAAKAB7AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAAAAAAAAYHAAgAAAAAB/8P/AAAAAAH/w7IAAAAAAYHDAAAAAAABgcOAAAAAAAHlw/+AAAAAAf/D/wAAAAAAewAAAAAAAAAAAAAAAAAAB//v/8AAAAAH/+//wAAAAAAYADAAAAAAABgAMAAAAAAAGAAwAAAAAAAYADAAAAAA";
  let fishPierGlyphBits=null;
  function getFishPierBits(){
    if(fishPierGlyphBits)return fishPierGlyphBits;
    const bytes=atob(FISH_PIER_GLYPH),bits=new Uint8Array(64*24);
    for(let i=0;i<bits.length;i++)bits[i]=((bytes.charCodeAt(i>>3)>>(7-(i&7)))&1);
    return (fishPierGlyphBits=bits);
  }
  function looksLikeFishPier(img,card){
    const target=getFishPierBits();
    const canvas=crop(img,[card.x-11,card.y-41,card.x+65,card.y-7],1);
    const ctx=canvas.getContext("2d",{willReadFrequently:true});
    const data=ctx.getImageData(0,0,canvas.width,canvas.height).data;
    // The stored 64x24 glyph appears at +6,+6; compensate for OCR
    // bounding-box offsets without assuming any absolute row or column.
    let best=0;
    for(let dx=2;dx<=10;dx++)for(let dy=2;dy<=10;dy++){
      let both=0,either=0;
      for(let y=0;y<24;y++)for(let x=0;x<64;x++){
        const p=((dy+y)*canvas.width+(dx+x))*4;
        const pixel=.299*data[p]+.587*data[p+1]+.114*data[p+2]>=155?1:0;
        const stored=target[y*64+x];
        if(pixel&&stored)both++;
        if(pixel||stored)either++;
      }
      if(either)best=Math.max(best,both/either);
    }
    return best>=.70;
  }

  let beeGlyphBits=null;
  function looksLikeBee(img,card){
    if(!beeGlyphBits){
      const bytes=atob(BEE_GLYPH),bits=new Uint8Array(64*24);
      for(let i=0;i<bits.length;i++)bits[i]=(bytes.charCodeAt(i>>3)>>(7-(i&7)))&1;
      beeGlyphBits=bits;
    }
    const canvas=crop(img,[card.x-11,card.y-41,card.x+65,card.y-7],1);
    const data=canvas.getContext("2d",{willReadFrequently:true}).getImageData(0,0,canvas.width,canvas.height).data;
    let best=0;
    for(let dx=2;dx<=10;dx++)for(let dy=2;dy<=10;dy++){
      let both=0,either=0;
      for(let y=0;y<24;y++)for(let x=0;x<64;x++){
        const p=((dy+y)*canvas.width+(dx+x))*4;
        const pixel=.299*data[p]+.587*data[p+1]+.114*data[p+2]>=155?1:0;
        const stored=beeGlyphBits[y*64+x];
        if(pixel&&stored)both++;
        if(pixel||stored)either++;
      }
      if(either)best=Math.max(best,both/either);
    }
    return best>=.70;
  }

  // Locate count badges without requiring the Korean '레벨' OCR pass to succeed.
  // Template coordinates are RELATIVE to the badge, so card reordering is fine.
  const LABEL_PATTERNS={
    harbor:"AAAAAAAAAAAAAAAAAAAAAAAAAAADYAAAAAAAP5+AAAAAAH8EAAAAAAF4EAAAAAAH7+AAAAAAD4QAAAAAAHYQAAAAAAH4QAAAAAAAgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
    fishpier:"AAAAcAAAAAAAAAAAAAAAAAAAAAAGYAAAAAAAH58AAAAAAGZAAAAAAAH58AAAAAAAAAAAAAAAP/+AAAAAABgQAAAAAABgQAAAAAAAgQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
    bee:"AAAAAAAAAAAAAAAAAAAAAAAAAAAFoGAAAAAAH7+AAAAAAH52AAAAAAHr+AAAAAAD7eAAAAAAD5mAAAAAAD5+AAAAAAD5+AAAAAAAAAAAAAAAAAAAAAAAAAAAAAPAAAAAAACeAAAAAAAA4AAA",
    tavern:"AAAAAAAAAAAAAAAAAAAAAAAAAAAAIQBAAAAADI49AAAAAD7uZAAAAAHr+9AAAAAHp8lAAAAACJ8RAAAAACB8fAAAAAD5+fAAAAAAB+AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
    expedition:"AAAAAAAAAAAAAAAAAAAAAAAAAAAAYmMQAAAAH7+Pz4AAAHd+MTAAAAH7ePz8AAAH52AAAAAAD5+P/8AAAGZ+DAwAAAH5+DAgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
    workerhome:"AAAAAAAAAAAAAAAAAAAAAAAAAAADIABAMAAAHp89H8AAAFoklBsAAAHr+9H8AAAD7+dGcAAAD5QPDMAAAD5A/D8AAAD58BD8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
    sailorhome:"AAAAAAAAAAAAAAAAAAAAAAAAAAAAJ2BAMAAADJe9H8AAAD5+lBsAAAHp+9H8AAAHr+dGcAAACIuPDMAAACBg/D8AAAD5+BD8AAAAAAAAAAAAAAAAAAAAAAAAAACAAAAAAAAEAAAAAAAAAAAA"
  };
  // These count templates are high-confidence visual anchors only.
  // Unlisted numbers still use digit OCR below, never the closest template
  // unless its shape score and separation pass confidence checks.
  const BADGE_PATTERNS={
    "10":"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACAAA4OAADw6AAPhgAMLDECwGGIFgMMQOAYYgcAwxg4BhiBwDDEDwGHYFgMHwBgYPAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==",
    "25":"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA8GAAD8OAAE4YAAAwwAMBhgCwDDAHgMPwOAYLgcBgBg4HACBwMAEDw4AYFj+PwBn8fAAAgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==",
    "6":"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABwAAAHgAAAYAAAAwAAYzAAA7GwAA+PwAA4dwABwxgADhjAAPDGAAfHMAB2H4ADOHgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==",

    3:"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAHgAAAfwAAADgAAADAAYwGAA7AYAA+DgAB4HgABwDgADgDAAPAGAAfAMAB2P4ADOfgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==",
    9:"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADgAAAPgAAA5gAABjAAYjGAA7GMAA+MYAB4f4ABwdgADgDAAPAGAAfAcAB2BwADMPAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==",
    12:"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAMGAAA4eAADwCAAPgAAMDAMCwGAYHgMAwOAYDgcAwGA4BgcBwDBwDwGDAFgMPwBgYfAAAAIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==",
    23:"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA8GAAD8eAAEYCAAAwAAMBgMCwDAYHgODgOAYHgcBwDg4HACBwMAEDw4AIFj8PwBn+fAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==",

    2:"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADgAAAfgAAATgAAADAAYgGAAbAcAA+AwAB4BgABwGAADgcAAHBwAAfDAAA2PgADMfwAAAfgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==",
    4:"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABwAAAHgAAAPAAYg+AAbB8AA+GYAA4MwABwzgADh3AAHD/AAfB+AA2A4ADGAwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==",
    5:"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAHwAAAPgAAAYAAAAwAAYxgAAbDAAA+HwAA4BwABwBgADgDAAHAGAAfAMAA2H4ADGPgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==",
    19:"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAYGAABweAAHhwAAfDEAYGGIFgMMQPAYZgcAw/g4Bg+BwDAEDgGAIHgMAwDAYHADAweAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==",
    21:"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAB4AAAH4GAAJwcAABh8AYDCYFgGAwPAcBgcAwDA4DAGBwOAMDgYA4HhwAwDH8BADP4CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==",
    7:"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD4AAAf4AAABgAAADAAYgGAAbAYAA+AwAA4BgABwGAADgMAAHAYAAfBwAA2DAADGGAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=="
  };
  const LEVEL_PATTERNS={
    4:"AAAAAAAAAADADAHAHAPAJAZAfgfgBABAAAAAAAAAAAAAAAAA",
    2:"AAAAAAAAAAPAfABgDgDADAGAMAMAfgfgAAAAAAAAAAAAAAAA",
    3:"AAAAAAAAAAPAfABgBAHAOADABgBgfAeAAAAAAAAAAAAAAAAA"
  };
  function patternBits(str,n){
    const bytes=atob(str),out=new Uint8Array(n);
    if(bytes.length*8<n)throw new Error("사진 인식 기준 데이터가 손상되었습니다.");
    for(let i=0;i<n;i++)out[i]=(bytes.charCodeAt(i>>3)>>(7-(i&7)))&1;
    return out;
  }
  const labelBits=Object.fromEntries(Object.entries(LABEL_PATTERNS).map(([k,v])=>[k,patternBits(v,54*16)]));
  const badgeBits=Object.fromEntries(Object.entries(BADGE_PATTERNS).map(([k,v])=>[k,patternBits(v,29*29)]));
  const levelBits=Object.fromEntries(Object.entries(LEVEL_PATTERNS).map(([k,v])=>[k,patternBits(v,12*24)]));
  function pixelMask(data,width,x0,y0,w,h,kind){
    const bits=new Uint8Array(w*h);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const ix=x0+x,iy=y0+y;if(ix<0||iy<0||ix>=width||iy>=BASE_H)continue;
      const p=(iy*width+ix)*4,r=data[p],g=data[p+1],b=data[p+2];
      if(kind==="ink"){
        const dx=x-14,dy=y-14;
        bits[y*w+x]=(dx*dx+dy*dy<=144&&r<155&&g<145&&b<100)?1:0;
      }else{
        bits[y*w+x]=((r+g+b)/3>(kind==="level"?170:180)&&Math.max(r,g,b)-Math.min(r,g,b)<65)?1:0;
      }
    }
    return bits;
  }
  function comparePattern(a,b){
    let common=0,either=0;
    for(let i=0;i<a.length;i++){if(a[i]&&b[i])common++;if(a[i]||b[i])either++;}
    return either?common/either:0;
  }
  function matchPattern(data,w,cx,cy,patterns,pw,ph,ox,oy,kind){
    const scores=[];
    for(const [id,pattern] of Object.entries(patterns)){
      let best=0;
      for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++){
        const full=pixelMask(data,w,cx+ox+dx,cy+oy+dy,pw,ph,kind);
        let actual=full;
        if(kind==="label"){
          actual=new Uint8Array(54*16);
          for(let y=0;y<16;y++)for(let x=0;x<54;x++){
            const i=y*2*108+x*2;
            actual[y*54+x]=full[i]|full[i+1]|full[i+108]|full[i+109];
          }
        }
        best=Math.max(best,comparePattern(actual,pattern));
      }
      scores.push([id,best]);
    }
    scores.sort((a,b)=>b[1]-a[1]);
    return {value:scores[0]?.[0]??null,score:scores[0]?.[1]??0,margin:(scores[0]?.[1]??0)-(scores[1]?.[1]??0)};
  }
  function findOrangeBadges(pixels){
    const {data,width:w}=pixels,mask=new Uint8Array(w*BASE_H),seen=new Uint8Array(w*BASE_H),result=[];
    for(let y=25;y<BASE_H-24;y++)for(let x=55;x<430;x++){
      const p=(y*w+x)*4;if(isOrange(data[p],data[p+1],data[p+2]))mask[y*w+x]=1;
    }
    const stack=[];
    for(let y=25;y<BASE_H-24;y++)for(let x=55;x<430;x++){
      const start=y*w+x;if(!mask[start]||seen[start])continue;
      let area=0,left=x,right=x,top=y,bottom=y,sumx=0,sumy=0;
      stack.push(start);seen[start]=1;
      while(stack.length){
        const p=stack.pop(),px=p%w,py=(p-px)/w;
        area++;sumx+=px;sumy+=py;
        left=Math.min(left,px);right=Math.max(right,px);
        top=Math.min(top,py);bottom=Math.max(bottom,py);
        for(let yy=Math.max(25,py-1);yy<=Math.min(BASE_H-25,py+1);yy++)
          for(let xx=Math.max(55,px-1);xx<=Math.min(429,px+1);xx++){
            const at=yy*w+xx;if(mask[at]&&!seen[at]){seen[at]=1;stack.push(at);}
          }
      }
      const ww=right-left+1,hh=bottom-top+1;
      if(area>=450&&area<=1000&&ww>=27&&ww<=39&&hh>=27&&hh<=39){
        result.push({cx:Math.round(sumx/area),cy:Math.round(sumy/area),isolated:true});
      }
    }
    // A count badge can touch an orange roof. In that case connected-
    // component analysis merges the two areas and rejects the large blob.
    // A circular color-ring check recovers the badge without a fixed position.
    const offsets=r=>Array.from({length:32},(_,i)=>[Math.round(r*Math.cos(i*Math.PI/16)),Math.round(r*Math.sin(i*Math.PI/16))]);
    const rings=[offsets(11),offsets(13)],outside=offsets(19);
    const colorAt=(x,y)=>{
      if(x<55||x>=430||y<25||y>=BASE_H-24)return 0;
      return mask[y*w+x];
    };
    const candidates=[];
    for(let y=44;y<BASE_H-24;y+=2)for(let x=65;x<410;x+=2){
      let inner=0,outer=0;
      for(const ring of rings)for(const [dx,dy] of ring)inner+=colorAt(x+dx,y+dy);
      if(inner<46)continue; // at least 72% of the orange ring
      for(const [dx,dy] of outside)outer+=colorAt(x+dx,y+dy);
      const score=inner/64-.18*outer/32;
      if(score>=.69)candidates.push({cx:x,cy:y,score});
    }
    candidates.sort((a,b)=>b.score-a.score);
    for(const point of candidates){
      if(result.every(b=>(b.cx-point.cx)**2+(b.cy-point.cy)**2>20**2))
        result.push({cx:point.cx,cy:point.cy});
    }
    const anchors=result.filter(badge=>badge.isolated);
    return result.map(badge=>{
      if(badge.isolated)return badge;
      // A merged roof can pull the detected center away from the column.
      // Nearby intact badges provide an independent alignment reference.
      const column=anchors.filter(anchor=>Math.abs(anchor.cx-badge.cx)<=7);
      if(column.length<2)return badge;
      return {...badge,cx:Math.round(column.reduce((sum,anchor)=>sum+anchor.cx,0)/column.length)};
    });
  }
  // Roofs can merge into the orange badge ring and shift the detected center.
  // Refine it with the actual digit ink before looking up the building name
  // and level; otherwise a 3px displacement can hide an entire housing card.
  function refineBadgeCenter(pixels,badge){
    const {data,width}=pixels;
    let best=null;
    for(let dy=-6;dy<=6;dy++)for(let dx=-6;dx<=6;dx++){
      const ink=pixelMask(data,width,badge.cx+dx-14,badge.cy+dy-14,29,29,"ink");
      const scores=Object.entries(badgeBits)
        .map(([value,pattern])=>({value,score:comparePattern(ink,pattern)}))
        .sort((a,b)=>b.score-a.score);
      const candidate={dx,dy,count:Number(scores[0].value),
        score:scores[0].score,margin:scores[0].score-scores[1].score};
      if(!best||candidate.score>best.score+1e-9||
          (Math.abs(candidate.score-best.score)<=1e-9&&candidate.margin>best.margin)){
        best=candidate;
      }
    }
    if(!best||best.score<.77||best.margin<.17)return {badge,count:null};
    return {badge:{...badge,cx:badge.cx+best.dx,cy:badge.cy+best.dy},
      count:best.count};
  }
  function badgeLocatedCards(pixels,badges){
    const cards=new Map();
    for(const detected of badges){
      const refined=refineBadgeCenter(pixels,detected),badge=refined.badge;
      const m=matchPattern(pixels.data,BASE_W,badge.cx,badge.cy,labelBits,108,32,-113,18,"label");
      if(m.score<.70||m.margin<.12)continue;
      const lv=matchPattern(pixels.data,BASE_W,badge.cx,badge.cy,levelBits,12,24,-77,49,"level");
      const card={x:badge.cx-113,y:badge.cy+50,lv:lv.score>=.79&&lv.margin>=.16?Number(lv.value):null,
        levelHint:lv.score>=.71&&lv.margin>=.20?Number(lv.value):null,count:null,badge};
      if(!cards.has(m.value))cards.set(m.value,[]);
      // Avoid duplicate ring candidates that belong to one physical badge.
      if(!cards.get(m.value).some(c=>Math.hypot(c.badge.cx-badge.cx,c.badge.cy-badge.cy)<18)){
        cards.get(m.value).push(card);
      }
    }
    return cards;
  }
  // A single harbor has no orange count badge. Search for its label glyphs
  // across the panel rather than assuming a particular card row or column.
  function unbadgedHarborCards(img){
    const cv=document.createElement("canvas");cv.width=BASE_W;cv.height=BASE_H;
    const ctx=cv.getContext("2d",{willReadFrequently:true});ctx.drawImage(img,0,0,BASE_W,BASE_H);
    const pixels=ctx.getImageData(0,0,BASE_W,BASE_H),target=labelBits.harbor;
    const white=new Uint8Array(BASE_W*BASE_H);
    for(let y=0;y<BASE_H;y++)for(let x=50;x<430;x++){
      const p=(y*BASE_W+x)*4,r=pixels.data[p],g=pixels.data[p+1],b=pixels.data[p+2];
      white[y*BASE_W+x]=(r+g+b)/3>180&&Math.max(r,g,b)-Math.min(r,g,b)<65?1:0;
    }
    let best=null;
    for(let y=35;y<BASE_H-80;y+=2)for(let x=65;x<330;x+=2){
      let common=0,either=0;
      for(let yy=0;yy<16;yy++)for(let xx=0;xx<54;xx++){
        const p=(y+yy*2)*BASE_W+x+xx*2;
        const actual=white[p]|white[p+1]|white[p+BASE_W]|white[p+BASE_W+1],stored=target[yy*54+xx];
        if(actual&&stored)common++;if(actual||stored)either++;
      }
      const score=either?common/either:0;
      if(score>=.50&&(!best||score>best.score))best={x,y,score};
    }
    if(!best)return [];
    const m=matchPattern(pixels.data,BASE_W,best.x+113,best.y-18,labelBits,108,32,-113,18,"label");
    if(m.value!=="harbor"||m.score<.80||m.margin<.15)return [];
    // Refine the two-pixel search before locating the adjacent level numeral.
    let anchor=best;
    for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++){
      const full=pixelMask(pixels.data,BASE_W,best.x+dx,best.y+dy,108,32,"label"),actual=new Uint8Array(864);
      for(let y=0;y<16;y++)for(let x=0;x<54;x++){
        const i=y*216+x*2;actual[y*54+x]=full[i]|full[i+1]|full[i+108]|full[i+109];
      }
      const score=comparePattern(actual,target);if(score>anchor.score)anchor={x:best.x+dx,y:best.y+dy,score};
    }
    const virtual={cx:anchor.x+113,cy:anchor.y-18};
    const lv=matchPattern(pixels.data,BASE_W,virtual.cx,virtual.cy,levelBits,12,24,-77,49,"level");
    return [{x:anchor.x,y:anchor.y+32,lv:lv.score>=.79&&lv.margin>=.16?Number(lv.value):null,
      levelAnchor:virtual,preview:crop(img,[anchor.x,anchor.y-65,anchor.x+130,anchor.y+60],2).toDataURL("image/png")}];
  }
  async function detectedCardLevel(worker,img,card){
    if(card.lv!==null)return card.lv;
    if(!card.badge&&!card.levelAnchor)return null;
    await worker.setParameters({tessedit_char_whitelist:"123456",tessedit_pageseg_mode:"10"});
    const b=card.badge||card.levelAnchor;
    const value=await readValue(worker,img,[b.cx-79,b.cy+47,b.cx-63,b.cy+74],true);
    // An isolated numeral can confuse 2 and 3 after JPEG compression.
    // Use the aligned template when both readings are covered by its glyphs.
    return card.levelHint&&levelBits[value]?card.levelHint:value;
  }
  async function locateCards(img){
    const ocr=await koreanOCR();
    await ocr.setParameters({tessedit_pageseg_mode:"11"});
    const result=await ocr.recognize(blackWhite(img,[45,0,430,BASE_H]),{}, {tsv:true});
    const cards=extractLevels(result.data.tsv),recognized=new Map();
    await ocr.setParameters({tessedit_pageseg_mode:"7"});
    for(const card of cards){
      const region=[card.x-8,card.y-37,card.x+110,card.y-9];
      const name=(await ocr.recognize(blackWhite(img,region,4))).data.text;
      let id=buildingId(name);
      if(!id)id=buildingId((await ocr.recognize(crop(img,region,4))).data.text);
      if(!id&&looksLikeBee(img,card))id="bee";
      if(!id&&looksLikeFishPier(img,card))id="fishpier";
      if(!id||id==="ignore")continue;
      if(!recognized.has(id))recognized.set(id,[]);
      const entries=recognized.get(id);
      if(!entries.some(x=>Math.abs(x.x-card.x)<18&&Math.abs(x.y-card.y)<18))entries.push(card);
    }
    return recognized;
  }
  function isOrange(r,g,b){return r>175&&g>98&&g<227&&b<140&&r>g+30&&g>b+20;}
  function badgeAt(pixels,badges,x,y){
    const nearby=badges.filter(badge=>Math.abs(badge.cx-x-113)<=9&&Math.abs(badge.cy-y+50)<=10);
    if(nearby.length===1)return refineBadgeCenter(pixels,nearby[0]).badge;
    const {data,width,height}=pixels;let best=null;
    for(let cx=Math.round(x+98);cx<=Math.round(x+120);cx+=2){
      for(let cy=Math.round(y-63);cy<=Math.round(y-34);cy+=2){
        let ok=0,all=0;
        for(let dx=-18;dx<=18;dx+=3)for(let dy=-18;dy<=18;dy+=3){
          const r2=dx*dx+dy*dy;if(r2<145||r2>312)continue;
          const px=cx+dx,py=cy+dy;
          if(px<0||py<0||px>=width||py>=height)continue;
          const n=(py*width+px)*4;
          if(isOrange(data[n],data[n+1],data[n+2]))ok++;
          all++;
        }
        const rate=all?ok/all:0,score=rate-.008*(Math.abs(cx-x-113)+Math.abs(cy-y+50));
        if(rate>=.47&&(!best||score>best.score))best={cx,cy,score};
      }
    }
    return best;
  }
  function badgeDigitImage(img,badge,threshold){
    // Keep the complete interior, including the left digit; remove the orange
    // background and circular edge before OCR, then add a small white border.
    const cv=crop(img,[badge.cx-15,badge.cy-15,badge.cx+15,badge.cy+15],6);
    const ctx=cv.getContext("2d",{willReadFrequently:true}),d=ctx.getImageData(0,0,cv.width,cv.height);
    for(let y=0;y<cv.height;y++)for(let x=0;x<cv.width;x++){
      const p=(y*cv.width+x)*4,r=d.data[p],g=d.data[p+1],b=d.data[p+2];
      const inside=(x-cv.width/2)**2+(y-cv.height/2)**2<(cv.width*.47)**2;
      const ink=inside&&r<threshold&&g<threshold&&b<110;
      d.data[p]=d.data[p+1]=d.data[p+2]=ink?0:255;
    }
    ctx.putImageData(d,0,0);
    const padded=document.createElement("canvas");padded.width=cv.width+24;padded.height=cv.height+24;
    const c=padded.getContext("2d");c.fillStyle="white";c.fillRect(0,0,padded.width,padded.height);c.drawImage(cv,12,12);
    return padded;
  }
  function badgeNumberOnly(canvas){
    const ctx=canvas.getContext('2d'),{data}=ctx.getImageData(0,0,canvas.width,canvas.height);
    const runs=[];let start=null;
    for(let x=0;x<=canvas.width;x++){
      let ink=0;
      if(x<canvas.width)for(let y=0;y<canvas.height;y++)if(data[(y*canvas.width+x)*4]<128)ink++;
      if(ink>1&&start===null)start=x;
      if(ink<=1&&start!==null){runs.push([start,x]);start=null;}
    }
    // The multiplication sign is a separate leftmost glyph. Keep every digit,
    // including repeated narrow 1s, and preserve the full vertical extent.
    if(runs.length<2||runs.length>5)return null;
    const left=runs[1][0],right=runs.at(-1)[1];
    const out=document.createElement('canvas');out.width=right-left+32;out.height=canvas.height;
    const c=out.getContext('2d');c.fillStyle='white';c.fillRect(0,0,out.width,out.height);
    c.drawImage(canvas,left,0,right-left,canvas.height,16,0,right-left,canvas.height);
    return out;
  }
  const BADGE_DIGIT_PATTERNS={"1":["AAAAAcAAfAAH4AH+AD/gA/4Ae+ACPgAB4AAeAAHgAB4AAeAAHgAB4AAeAAHgAB4AAeAAHgAB4AAeAAHgAB4AAeAAHgAB4AAeAAHgABwAAAA=","AAAAAcAAfAAPwAH8AD/AB/wAc8AAPAADwAAcAAHAABwAAcAAHAABwAAcAAHAABwAAcAAHAABwAAcAAHAAB4AAeAAHAABwAAcAAHAABwAAAA=","AAAAB8AAfgAf4AH+AD/gB/4AeeAAHgAB4AAeAAHgAB4AAeAAHgAB4AAeAAHgAB4AAeAAHgAB4AAcAAHAABwAAcAAHAAAwAAMAADAAAwAAAA="],"2":["AAAAH4AH/gD/8A4fAED4AA+AAHgAB4AAeAAHgAD4AA8AAPAAHgAB4AAeAAPAAHgABwAA4AAeAAHAADwAB4AAeAAPgAH/4B//Af/4D/AAAAA=","AAAAHwAH/AD/4A8/AADwAA+AAHgAB4AAeAAHgAB4AA8AAPAADgAA4AAcAAOAAHgAB4AA8AAeAAPAADwAB4AAeAAPgAH/wB//gf/4D/8AAAA="],"3":["AAAAf4AP/AH/4AA/AADwAA+AAHgAB4AAcAAHAADgAB4AA8AB+AAfgAH4AAPAAB4AAPAAB4AAeAAHgAB4AAeAAHgADwAD8A/+Af/AD/AAAAA=","AAAAf8AH/gD/8AR/AAD4AAeAAHgAB4AAeAAHAABwAB4AAcAB+AAfgAD8AAPgAA8AAHgAB4AAOAADgAB4AAeAAHgAD4AH+B//Af/AB/gAAAA="],"4":["AAAAAEAADAABwAA+AAPwAD8AB/AAfwAP+AD/gAz4AYeAOHgDh4AweAYHgGB4DgeA4HgeB4Hg+B8fgf/wD/8AB/AADwAAYAAGAABAAAQAAAA="],"6":["AAAAA+AA/gAf4APgAHgABwAAcAAOAADgAA4AAOAAHgAB48Af/wH5+B8PgfB4HgeB4HgeB4HgeB4HgeB4DgeA4HgPB4B58Af+AD/AAPAAAAA="],"7":["AAAAAPAP/4H/+AB/gAH4AA8AAPAADwAA8AAOAADgABwAAcAAHAADwAA8AAeAAHgADwAA8AAPAADwAA4AAeAAHAADwAA4AAOAADgAA4AAAAA="]};
  async function badgeQuantity(worker,img,pixels,badge){
    const votes=new Map(), separatedVotes=new Map(), glyphVotes=new Map(),digitCounts=new Map();
    for(const [threshold,mode] of [[140,"7"],[165,"13"],[155,"8"]]){
      await worker.setParameters({tessedit_char_whitelist:"0123456789xX×",tessedit_pageseg_mode:mode});
      const image=badgeDigitImage(img,badge,threshold),digits=badgeNumberOnly(image);
      if(digits){
        const glyphs=panelNumberImage(digits,null,135,true);
        if(glyphs)digitCounts.set(glyphs.count,(digitCounts.get(glyphs.count)||0)+1);
        const visualDigits=glyphs&&readStockGlyphs(glyphs,BADGE_DIGIT_PATTERNS,.88,.14);
        if(visualDigits&&visualDigits.value>=1&&visualDigits.value<=10000)
          glyphVotes.set(visualDigits.value,(glyphVotes.get(visualDigits.value)||0)+1);
        await worker.setParameters({tessedit_char_whitelist:'0123456789',tessedit_pageseg_mode:'7'});
        const value=numeric((await worker.recognize(digits)).data.text);
        if(value!==null&&value>=1&&value<=10000)separatedVotes.set(value,(separatedVotes.get(value)||0)+1);
        await worker.setParameters({tessedit_char_whitelist:'0123456789xX×',tessedit_pageseg_mode:mode});
      }
      const value=numeric((await worker.recognize(image)).data.text);
      if(value===null||value<1||value>10000)continue;
      votes.set(value,(votes.get(value)||0)+1);

    }
    const shape=matchPattern(pixels.data,BASE_W,badge.cx,badge.cy,badgeBits,29,29,-14,-14,"ink");
    const visual=shape.score>=.82&&shape.margin>=.12?Number(shape.value):null;
    // Count visible digit components before comparing numeric OCR results.
    // A dropped 1 must not veto two independently verified digit shapes.
    const sizes=[...digitCounts].sort((a,b)=>b[1]-a[1]);
    const stableShapes=[...glyphVotes].filter(([,n])=>n>=2);
    const expectedDigits=stableShapes.length===1&&sizes.length&&sizes[0][1]>=2&&
      String(stableShapes[0][0]).length===sizes[0][0]&&
      (sizes.length===1||sizes[0][1]>sizes[1][1])?sizes[0][0]:null;
    const validLength=value=>expectedDigits===null||String(value).length===expectedDigits;
    const ranked=[...votes].filter(([v])=>validLength(v)).sort((a,b)=>b[1]-a[1]);
    const separated=[...separatedVotes].filter(([v])=>validLength(v)).sort((a,b)=>b[1]-a[1]);
    const glyphs=[...glyphVotes].filter(([v])=>validLength(v));
    const diagnostics=[
      ...[...votes].map(([v,n])=>({mode:'배지 전체 OCR ('+n+'회)',text:String(v),accepted:validLength(v)})),
      ...[...separatedVotes].map(([v,n])=>({mode:'숫자 분리 OCR ('+n+'회)',text:String(v),accepted:validLength(v)})),
      ...glyphs.map(([v,n])=>({mode:'숫자 모양 대조 ('+n+'회)',text:String(v),accepted:true}))
    ];
    const finish=(value,needsReview=value===null)=>({value,candidates:[...new Set([
      ...ranked.map(([v])=>v),...separated.map(([v])=>v),...glyphs.map(([v])=>v)
    ])],diagnostics,needsReview});
    if(glyphs.length===1&&glyphs[0][1]>=2&&
      (visual===null||!validLength(visual)||visual===glyphs[0][0])&&
      ranked.every(([v])=>v===glyphs[0][0])&&
      separated.every(([v])=>v===glyphs[0][0]))return finish(glyphs[0][0]);
    if(glyphs.length===1&&glyphs[0][1]>=2&&
      (ranked.some(([v])=>v!==glyphs[0][0])||separated.some(([v])=>v!==glyphs[0][0])))return finish(null);
    if(separated.length===1&&separated[0][1]>=2&&ranked.some(([v])=>v===separated[0][0])&&
      (visual===null||!validLength(visual)||visual===separated[0][0]))return finish(separated[0][0]);
    if(visual!==null&&validLength(visual)){
      if(ranked[0]?.[0]===visual)return finish(visual);
    }
    if(ranked.length===1&&ranked[0][1]>=2&&(visual===null||!validLength(visual)))return finish(ranked[0][0]);

    // When the whole badge is hard to read, look for a repeatable value
    // after removing the multiplication sign. Keep it flagged for review.
    const plausibleLength=value=>!ranked.some(([other])=>
      String(other).length>String(value).length&&String(other).includes(String(value)));
    const corroborated=separated.filter(([value])=>plausibleLength(value)&&ranked.some(([v])=>v===value));
    if(corroborated.length===1)return finish(corroborated[0][0],true);
    const repeated=separated.filter(([,count])=>count>=2);
    if(repeated.length===1){
      const [value]=repeated[0];
      if(plausibleLength(value)&&(ranked.some(([v])=>v===value)||!ranked.length))return finish(value,true);
    }
    return finish(null);
  }

  async function recognizeBuildings(img,worker,progress){
    const cv=crop(img,[0,0,BASE_W,BASE_H],1);
    const pixels=cv.getContext("2d",{willReadFrequently:true}).getImageData(0,0,BASE_W,BASE_H);
    const badges=findOrangeBadges(pixels),cards=badgeLocatedCards(pixels,badges);
    if(!cards.has("harbor")){const harbor=unbadgedHarborCards(img);if(harbor.length)cards.set("harbor",harbor);}
    // OCR remains a secondary route for single buildings without count badges.
    if(TYPES.buildings.some(item=>!cards.has(item.id))){
      try{
        const ocrCards=await locateCards(img);
        for(const [id,entries] of ocrCards){
          const existing=cards.get(id)||[];
          for(const card of entries){
            if(!existing.some(c=>Math.abs(c.x-card.x)<35&&Math.abs(c.y-card.y)<24))existing.push(card);
          }
          cards.set(id,existing);
        }
      }catch(e){console.warn("보조 건물 OCR 실패",e);}
    }
    const rows=[];
    if(!cards.size)return rows;
    for(const item of TYPES.buildings){
      const found=cards.get(item.id)||[];
      if(!found.length){
        rows.push(makeEntry(item.id+"_lv",item.name+" 레벨",null,"buildings","level","건물명 미인식 · 직접 확인"));
        rows.push(makeEntry(item.id+"_count",item.name+" 수량",null,"buildings","count","건물명 미인식 · 직접 확인"));
        continue;
      }
      const cardsWithCounts=[];
      for(const card of found){
        setStatus(progress+" · "+item.name+" 수량 인식 중…");
        const badge=card.badge||badgeAt(pixels,badges,card.x,card.y);
        const reading=badge?await badgeQuantity(worker,img,pixels,badge):null;
        const count=card.count!==undefined&&card.count!==null?card.count:(reading?reading.value:1);
        const lv=card.lv!==null&&card.lv!==undefined?card.lv:await detectedCardLevel(worker,img,card);
        cardsWithCounts.push({...card,badge,lv,count,candidates:reading?.candidates,diagnostics:reading?.diagnostics,needsReview:reading?.needsReview,
          extra:lv===null?"레벨 인식 실패 · 직접 확인":
            !badge?"배지 없음 · 1개":
            count===null?"배지 숫자 인식 실패 · 직접 확인":
            ""});
      }
      if(cardsWithCounts.length>1&&cardsWithCounts.every(card=>card.lv!==null)){
        const groups=new Map();
        for(const card of cardsWithCounts){
          if(!groups.has(card.lv))groups.set(card.lv,[]);
          groups.get(card.lv).push(card);
        }
        for(const [lv,group]of [...groups].sort((a,b)=>a[0]-b[0])){
          const count=group.some(c=>c.count===null)?null:group.reduce((sum,c)=>sum+c.count,0);
          const card=group.length===1?group[0]:null,badge=card?.badge;
          rows.push({...makeEntry(item.id+"_mix_"+lv,item.name+" Lv."+lv+" 수량",count,"buildings","count",
            count===null?"배지 숫자 인식 실패 · 직접 확인":group.some(c=>c.needsReview)?"배지 숫자 직접 확인":""),
            candidates:card?.candidates,diagnostics:card?.diagnostics,needsReview:group.some(c=>c.needsReview),
            preview:badge?crop(img,[badge.cx-19,badge.cy-19,badge.cx+19,badge.cy+19],3).toDataURL("image/png"):card?.preview});
        }
      }else if(cardsWithCounts.length>1){
        // Never silently choose one of multiple production configurations.
        rows.push(makeEntry(item.id+"_lv",item.name+" 레벨",null,"buildings","level","여러 레벨의 건물 발견 · 상세 설정에서 직접 확인"));
        rows.push(makeEntry(item.id+"_count",item.name+" 수량",null,"buildings","count","여러 건물 카드 발견 · 상세 설정에서 직접 확인"));
      }else{
        const card=cardsWithCounts[0];
        rows.push(makeEntry(item.id+"_lv",item.name+" 레벨",card.lv,"buildings","level",card.lv===null?"레벨 인식 실패 · 직접 확인":""));
        rows.push({...makeEntry(item.id+"_count",item.name+" 수량",card.count,"buildings","count",card.extra),candidates:card.candidates,diagnostics:card.diagnostics,needsReview:card.needsReview,preview:card.badge?crop(img,[card.badge.cx-19,card.badge.cy-19,card.badge.cx+19,card.badge.cy+19],3).toDataURL("image/png"):card.preview||null});
      }
    }
    await worker.setParameters({tessedit_char_whitelist:"0123456789.,KkMmXx",tessedit_pageseg_mode:"7"});
    return rows;
  }

  function reviewableValue(entry,value){
    const number=numeric(value,entry.kind==="level");
    return number!==null&&(entry.kind!=="count"||number<=10000)?number:null;
  }
  function reviewGroups(){
    const groups=new Map();
    for(const entry of findings){
      const building=entry.source==="buildings"?TYPES.buildings.find(item=>entry.id.startsWith(item.id+"_")):null;
      const id=building?.id??entry.id;
      if(!groups.has(id))groups.set(id,{id,label:building?.name??entry.label,building,entries:[]});
      groups.get(id).entries.push(entry);
    }
    return [...groups.values()];
  }
  function canSelectField(entry,input){
    return reviewableValue(entry,input.value)!==null&&
      (entry.confirmed||!entry.needsReview&&!entry.hasConflict&&!(entry.candidates?.length>1));
  }
  function renderReviewField(entry,values,notes,onEdit,unit=""){
    const number=document.createElement("input");
    number.type="text";
    number.inputMode=entry.kind==="stock"?"decimal":"numeric";
    number.className="photo-amount";
    number.value=entry.value===null?"":String(entry.value);
    number.dataset.id=entry.id;
    number.dataset.kind=entry.kind;
    number.setAttribute("aria-label",entry.label+" 인식값");
    number.placeholder=unit?"?":"직접 입력";
    const changed=()=>{
      entry.confirmed=reviewableValue(entry,number.value)!==null;
      onEdit();
    };
    number.addEventListener("input",changed);
    if(unit){
      const field=document.createElement("span");
      field.className="photo-building-field";
      field.append(number,unit);
      values.append(field);
    }else values.append(number);
    const candidates=[...new Set(entry.candidates||[])];
    if(candidates.length>1||(entry.needsReview&&candidates.length)){
      const options=document.createElement("div");
      options.className="photo-candidates";
      const hint=document.createElement("small");
      hint.textContent=unit?entry.label+" 후보":"원본과 비교해 후보 선택";
      options.append(hint);
      const buttons=[];
      const update=()=>buttons.forEach(({button,value})=>button.setAttribute("aria-pressed",String(numeric(number.value)===value)));
      for(const value of candidates){
        const button=document.createElement("button");
        button.type="button";
        const rejected=entry.rejectedCandidates?.includes(value)&&!entry.diagnostics?.some(r=>r.accepted&&numeric(r.text)===value);
        button.textContent=value.toLocaleString("ko-KR")+(rejected?" (자릿수 불일치)":"");
        button.setAttribute("aria-label",entry.label+" "+value.toLocaleString("ko-KR")+" 선택");
        button.addEventListener("click",()=>{
          number.value=String(value);
          changed();
          update();
        });
        buttons.push({button,value});
        options.append(button);
      }
      update();
      number.addEventListener("input",update);
      notes.append(options);
    }
    if(entry.preview){
      const preview=document.createElement("img");
      preview.src=entry.preview;
      preview.alt=entry.label+" 원본 숫자 확대";
      preview.className="photo-preview";
      if(unit){
        const details=document.createElement("details"),summary=document.createElement("summary");
        summary.textContent=entry.id.includes("_mix_")?entry.label+" 원본 보기":"수량 원본 보기";
        details.append(summary,preview);
        notes.append(details);
      }else notes.append(preview);
    }
    if(entry.needsReview&&entry.diagnostics){
      const details=document.createElement("details"),summary=document.createElement("summary");
      summary.textContent=entry.id.includes("_mix_")?entry.label+" 판독 내역":"판독 내역";
      const list=document.createElement("small");
      list.style.cssText="display:block;white-space:pre-wrap;overflow-wrap:anywhere";
      list.textContent=entry.diagnostics.map(r=>r.mode+": "+(r.text||"미인식")+(r.accepted?"":" (검증 제외)")).join("\n");
      details.append(summary,list);
      notes.append(details);
    }
    return number;
  }
  function review(groups){
    const root=$p("photoReview");
    root.replaceChildren();
    if(!groups.length){$p("photoApply").disabled=true;return;}
    const actions=document.createElement("div");actions.className="photo-review-actions";
    const selectAll=document.createElement("button"),deselectAll=document.createElement("button");
    selectAll.type=deselectAll.type="button";
    selectAll.textContent="모두 선택";deselectAll.textContent="모두 해제";
    actions.append(selectAll,deselectAll);root.append(actions);
    const table=document.createElement("table");
    table.className="photo-table";
    const header=document.createElement("thead");
    header.innerHTML="<tr><th>적용</th><th>항목</th><th>인식값 · 수정 가능</th></tr>";
    const body=document.createElement("tbody");
    const controls=[];
    for(const group of groups){
      const tr=document.createElement("tr"),selection=document.createElement("td"),label=document.createElement("td");
      const check=document.createElement("input");
      check.type="checkbox";
      check.className="photo-select";
      check.setAttribute("aria-label",group.label+" 적용");
      check.dataset.id=group.id;
      check.addEventListener("change",()=>setApplyStatus());
      selection.append(check);
      tr.append(selection,label);
      const fields=[];
      controls.push({check,fields});
      const onEdit=()=>{
        const selected=check.checked;
        check.checked=fields.every(([entry,input])=>selected?
          reviewableValue(entry,input.value)!==null:canSelectField(entry,input));
        setApplyStatus();
      };
      const cautions=new Set(group.entries.map(entry=>entry.extra||
        (entry.needsReview||entry.candidates?.length>1?"추가 확인 필요":"")).filter(Boolean));
      const showCautions=container=>{
        for(const message of cautions){
          const small=document.createElement("small");
          small.className="photo-caution";
          small.textContent=message;
          container.append(small);
        }
      };
      if(group.building){
        label.colSpan=2;
        label.className="photo-building";
        const heading=document.createElement("strong");
        heading.textContent=group.label;
        const layout=document.createElement("div");
        layout.className="photo-building-layout";
        const values=document.createElement("div");
        values.className="photo-building-values";
        const notes=document.createElement("div");
        notes.className="photo-building-notes";
        label.append(layout,notes);
        layout.append(heading,values);
        showCautions(notes);
        const mixed=group.entries.some(entry=>entry.id.includes("_mix_"));
        const entries=mixed?[...group.entries].sort((a,b)=>a.id.localeCompare(b.id)):group.entries;
        for(const entry of entries){
          let line=values;
          if(mixed){
            line=document.createElement("div");
            line.className="photo-building-line";
            line.append(entry.id.split("_").at(-1)+"렙");
            values.append(line);
          }
          fields.push([entry,renderReviewField(entry,line,notes,onEdit,entry.kind==="level"?"렙":"개")]);
        }
      }else{
        const values=document.createElement("td");
        label.textContent=group.label;
        showCautions(label);
        const [entry]=group.entries;
        fields.push([entry,renderReviewField(entry,values,values,onEdit)]);
        tr.append(values);
      }
      body.append(tr);
    }
    selectAll.addEventListener("click",()=>{
      for(const {check,fields} of controls)check.checked=fields.every(([entry,input])=>canSelectField(entry,input));
      const skipped=controls.filter(({check})=>!check.checked).length;
      setApplyStatus(skipped?"입력값이 없거나 확인이 필요한 항목 "+skipped+"개는 선택에서 제외했습니다.":"");
    });
    deselectAll.addEventListener("click",()=>{
      for(const {check} of controls)check.checked=false;
      setApplyStatus();
    });
    const hint=document.createElement("p");
    hint.className="photo-description";
    hint.textContent="인식값을 확인하거나 수정한 뒤 적용할 항목을 체크하세요.";
    table.append(header,body);root.append(table,hint);
    $p("photoApply").disabled=false;
  }
  function syncPhotoControls(){
    $p("photoFiles").disabled=busy;
    $p("photoReset").disabled=busy||(!findings.length&&!$p("photoFiles").files.length);
  }
  function clearPhotoResults(message){
    setApplyStatus();findings=[];$p('photoReview').replaceChildren();$p('photoApply').disabled=true;
    setStatus(message);syncPhotoControls();
  }
  function resetPhotos(){
    if(busy)return;
    $p("photoFiles").value="";
    clearPhotoResults(photoPrompt);
  }
  function mergePhotoRows(results){
    const groups=[];
    for(const item of TYPES.buildings){
      const pages=new Map();
      for(const row of results){
        if(row.source!=="buildings"||row.page===undefined||!row.id.startsWith(item.id+"_"))continue;
        if(!pages.has(row.page))pages.set(row.page,[]);
        pages.get(row.page).push(row);
      }
      const batches=[...pages.values()].flatMap(rows=>{
        const level=rows.find(row=>row.id===item.id+"_lv"&&row.value!==null);
        const count=rows.find(row=>row.id===item.id+"_count");
        return level&&count?[{...count,level:level.value}]:[];
      });
      const hasMixed=results.some(row=>row.id.startsWith(item.id+"_mix_"));
      if(hasMixed||new Set(batches.map(row=>row.level)).size>1){
        groups.push(...batches.map(row=>({...row,id:item.id+"_mix_"+row.level,label:item.name+" Lv."+row.level+" 수량"})));
      }
    }
    const byId=new Map();
    for(const entry of [...results,...groups]){
      if(!byId.has(entry.id))byId.set(entry.id,[]);
      byId.get(entry.id).push(entry);
    }
    const mixed=new Set([...byId.keys()].filter(id=>id.includes("_mix_")).map(id=>id.split("_mix_")[0]));
    return [...byId.entries()].flatMap(([id,entries])=>{
      if(mixed.has(id.replace(/_(lv|count)$/,"")))return [];
      const readable=entries.filter(entry=>entry.value!==null);
      const preferred=readable.find(entry=>!entry.needsReview)||readable[0]||
        entries.find(entry=>entry.candidates?.length)||entries.find(entry=>entry.preview)||entries[0];
      const observed=[...new Set(readable.map(entry=>entry.value))];
      const candidates=[...new Set([...observed,...entries.flatMap(entry=>entry.candidates||[])])];
      if(observed.length<=1)return [{...preferred,candidates}];
      return [{...preferred,value:null,needsReview:true,hasConflict:true,candidates,
        extra:"사진마다 값이 다릅니다 · 적용할 원본과 숫자를 확인하세요."}];
    });
  }
  async function scan(){
    if(busy)return;
    const files=Array.from($p("photoFiles").files);
    if(!files.length){setStatus("사진을 선택해 주세요.",true);return;}
    findings=[];setApplyStatus();$p("photoReview").replaceChildren();
    busy=true;$p("photoScan").disabled=true;$p("photoApply").disabled=true;syncPhotoControls();
    try{
      setStatus("인식 엔진 준비 중… 처음 이용할 때 다운로드가 필요합니다.");
      const worker=await loadOCR(),results=[],errors=[];
      for(const [index,file] of files.entries()){
        const progress="사진 "+(index+1)+" / "+files.length;
        try{
          setStatus(progress+" · 화면 종류와 숫자를 확인하고 있습니다…");
          const img=await readImage(file);
          if(!isStockScreen(img)){
            const rows=await recognizeBuildings(img,worker,progress);
            if(!rows.length)throw new Error("건물이나 보유량을 읽지 못했습니다.");
            results.push(...rows.map(row=>({...row,page:index})));
            continue;
          }
          setStatus(progress+" · 보유량 분석 중…");
          await verifyStockScreen(img);
          for(const item of TYPES.stock){
            const result=await readStock(worker,img,item.box);
            const extra=[result.extra,result.approximate?"K/M 단위 표시는 반올림된 근삿값":""].filter(Boolean).join(" · ");
            results.push({...makeEntry(item.id,item.name,result.value,"stock","stock",extra),
              needsReview:result.needsReview,preview:result.preview,diagnostics:result.diagnostics,
              candidates:result.candidates,rejectedCandidates:result.rejectedCandidates});
          }
        }catch(err){errors.push(progress+" · "+(err?.message||"인식 실패"));}
      }
      findings=mergePhotoRows(results);
      const groups=reviewGroups();
      review(groups);
      const recognized=groups.filter(group=>group.entries.some(item=>item.value!==null||item.candidates?.length)).length;
      const result=recognized?"인식값 "+recognized+"개 · 사진과 비교한 뒤 적용하세요.":"읽을 수 있는 건물과 보유량이 없습니다.";
      setStatus([result,...errors].join(" / "),!recognized||errors.length>0);
    }catch(err){setStatus(err?.message||"사진 인식에 실패했습니다.",true);}
    finally{busy=false;$p("photoScan").disabled=false;syncPhotoControls();}
  }
  function apply(){
    if(busy)return;
    setApplyStatus();
    const values={};
    let selected=0;
    const entries=new Map(findings.map(entry=>[entry.id,entry]));
    const selectedRows=[...$p("photoReview").querySelectorAll(".photo-select:checked")].map(check=>
      [...check.closest("tr").querySelectorAll(".photo-amount")]);
    for(const inputs of selectedRows){
      for(const input of inputs){
        const entry=entries.get(input.dataset.id);
        const value=reviewableValue(entry,input.value);
        if(value===null){
          setApplyStatus(entry.label+"의 "+(entry.kind==="level"?"레벨(1~6)을":"숫자를")+" 확인하세요.");
          return;
        }
        values[entry.id]=value;
        selected++;
      }
    }
    if(!selected){setApplyStatus("적용할 항목을 체크하세요.");return;}
    // An imported level and count update that level within an existing
    // detailed setup. Other levels and their operating settings are preserved.
    const detailWarnings=[];
    function updateProduction(building,lv,count){
      const basic=app.buildings[building],detail=app.details[building];
      if(detail.enabled&&count!==undefined&&lv!==undefined){
        const matching=detail.rows.filter(row=>row.lv===lv);
        if(!matching.length){
          if(detail.rows.length>=20)return false;
          detail.rows.push({lv,count,mode:modeForLevel(building,lv,basic.mode),hours:''});
        }else{
          let remaining=count;
          for(const row of matching){
            row.count=Math.min(row.count,remaining);
            remaining-=row.count;
          }
          matching[0].count+=remaining;
        }
      }
      if(lv!==undefined){basic.lv=lv;basic.mode=modeForLevel(building,lv,basic.mode);}
      if(count!==undefined)basic.bldgs=detail.enabled?actualBuildings(building):count;
      return true;
    }
    const mixedProductions=new Map();
    for(const {id,prod,name} of TYPES.buildings){
      if(!prod)continue;
      const detail=app.details[prod];
      const prefix=id+"_mix_";
      const entries=Object.keys(values).filter(key=>key.startsWith(prefix));
      if(entries.length){
        const levels=entries.map(key=>({lv:closestAvailableLevel(prod,Number(key.slice(prefix.length))),count:values[key]}));
        const added=levels.filter(({lv})=>!detail.rows.some(row=>row.lv===lv)).length;
        if(detail.enabled&&detail.rows.length+added>20){
          detailWarnings.push(name+" 상세 구성 한도(20개)에 도달했습니다.");
          for(const key of entries)delete values[key];
          selected-=entries.length;
        }else{
          mixedProductions.set(prod,levels);
        }
        continue;
      }
      if(!detail.enabled)continue;
      const levelKey=id+"_lv",countKey=id+"_count",lv=values[levelKey];
      if(lv===undefined||detail.rows.length<20||
        detail.rows.some(row=>row.lv===closestAvailableLevel(prod,lv)))continue;
      detailWarnings.push(name+" 상세 구성 한도(20개)에 도달했습니다.");
      delete values[levelKey];
      delete values[countKey];
      selected-=2;
    }
    if(!selected){setApplyStatus(detailWarnings.join(" "));return;}
    for(const item of TYPES.buildings){
      const lv=values[item.id+"_lv"],count=values[item.id+"_count"];
      if(item.home){
        const mixed=Object.entries(values)
          .filter(([key])=>key.startsWith(item.id+"_mix_"))
          .map(([key,value])=>({lv:Number(key.slice((item.id+"_mix_").length)),count:value}))
          .filter(group=>group.lv>=1&&group.lv<=6);
        if(mixed.length){
          app.city.homeMix??={};
          app.city.homeMix[item.home]=mixed;
          const total=mixed.reduce((sum,g)=>sum+g.count,0);
          const main=[...mixed].sort((a,b)=>b.count-a.count)[0];
          app.city.homes[item.home]={lv:main.lv,count:total};
        }else if(lv!==undefined||count!==undefined){
          if(app.city.homeMix)delete app.city.homeMix[item.home];
          if(lv!==undefined)app.city.homes[item.home].lv=lv;
          if(count!==undefined)app.city.homes[item.home].count=count;
        }
      } else if(item.prod){
        const mix=mixedProductions.get(item.prod);
        if(mix){
          const detail=app.details[item.prod];
          if(!detail.enabled){
            detail.enabled=true;
            detail.rows=[];
          }
          for(const {lv,count} of mix)updateProduction(item.prod,lv,count);
        }else{
          if(lv===undefined&&count===undefined)continue;
          const level=lv===undefined?undefined:closestAvailableLevel(item.prod,lv);
          updateProduction(item.prod,level,count);
        }
        const map={bee:"Beehive_Average",fishpier:"FishingPier_Average",expedition:"ExpeditionPier_Average",harbor:"SailorPort_Average"};
        if(map[item.id])delete app.city.manual[map[item.id]];
      }
    }
    const tavernMix=Object.entries(values).filter(([key])=>key.startsWith('tavern_mix_'));
    if(tavernMix.length)app.city.manual.Workshop_Tavern=tavernMix.reduce((sum,[,count])=>sum+count,0);
    const tavernLv=values.tavern_lv,tavernCount=values.tavern_count;
    if(tavernCount!==undefined){
      app.city.manual.Workshop_Tavern=tavernCount;
      if(tavernLv!==undefined&&tavernLv<4){
        if(!updateProduction("벌꿀 술",tavernLv,tavernCount))detailWarnings.push("벌꿀 술 상세 구성 한도(20개)에 도달했습니다.");
        if(!app.details["건어물"].enabled)app.buildings["건어물"].bldgs=0;
      }
    }
    if(tavernLv!==undefined&&tavernLv<4){
      app.buildings["벌꿀 술"].lv=tavernLv;
      app.buildings["벌꿀 술"].mode=modeForLevel("벌꿀 술",tavernLv,app.buildings["벌꿀 술"].mode);
    }
    const stocks={penny:["city","pennyStock"],honey:["벌집","stock"],fish:["부두","stock"],mead:["벌꿀 술","stock"],dried:["건어물","stock"],pottery:["도자기 보물"],gold:["황금 보물"],spice:["향신료 보물"],gem:["보석 보물"]};
    for(const [key,destination]of Object.entries(stocks)){
      if(values[key]===undefined)continue;
      if(destination[0]==="city")app.city.pennyStock=values[key];
      else if(destination.length===2)app.buildings[destination[0]].stock=values[key];
      else app.treasureStocks[destination[0]]=values[key];
    }
    renderAll();saveState();
    $p("photoImportDialog").close();
    const applied=selectedRows.filter(inputs=>inputs.some(input=>values[input.dataset.id]!==undefined)).length;
    $p("resetStatus").textContent="사진 입력 "+applied+"개 항목 적용 완료";
    if(tavernMix.length||(tavernCount!==undefined&&(tavernLv===undefined||tavernLv>=4))){
      $p("resetStatus").textContent+=" · 선술집 총수는 도시 관리에 반영했습니다. 벌꿀 술·건어물의 생산별 건물 수와 레벨은 생산 계산기에서 직접 확인하세요.";
    }
    if(detailWarnings.length)$p("resetStatus").textContent+=" · "+detailWarnings.join(" ");
    $p("resetStatus").scrollIntoView({block:"nearest",behavior:"smooth"});
  }
  $p("photoImportBtn").addEventListener("click",()=>{$p("photoImportDialog").showModal();});
  $p("photoImportClose").addEventListener("click",()=>$p("photoImportDialog").close());
  $p("photoFiles").addEventListener("change",()=>{
    const count=$p("photoFiles").files.length;
    clearPhotoResults(count?"사진 "+count+"장 선택":photoPrompt);
  });
  $p('photoReset').addEventListener('click',resetPhotos);
  syncPhotoControls();
  $p("photoScan").addEventListener("click",scan);
  $p("photoApply").addEventListener("click",apply);
})();



