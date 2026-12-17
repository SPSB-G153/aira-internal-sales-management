"use client";

import { useState } from "react";

export function SpaChecklistWordDownload({wordUrl,popUrl,pdfUrl,filename}:{wordUrl:string;popUrl:string;pdfUrl:string;filename:string}){
  const[busy,setBusy]=useState(false);
  const[error,setError]=useState("");

  async function download(){
    try{
      setBusy(true);setError("");
      let source=await fetch(popUrl,{cache:"no-store"});
      let pageNumber=1;
      if(!source.ok){source=await fetch(pdfUrl,{cache:"no-store"});pageNumber=2;}
      if(!source.ok)throw new Error("The checklist POP page could not be loaded.");
      const pdfjs=await import("pdfjs-dist/legacy/build/pdf.mjs");
      pdfjs.GlobalWorkerOptions.workerSrc="/pdf.worker.min.mjs";
      const task=pdfjs.getDocument({data:new Uint8Array(await source.arrayBuffer())});
      const pdf=await task.promise;const page=await pdf.getPage(pageNumber);const viewport=page.getViewport({scale:2});
      const canvas=document.createElement("canvas");canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
      const context=canvas.getContext("2d",{alpha:false});if(!context)throw new Error("The POP preview could not be prepared.");
      await page.render({canvas,canvasContext:context,viewport}).promise;
      const png=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(value=>value?resolve(value):reject(new Error("The POP preview could not be prepared.")),"image/png"));
      await task.destroy();
      const response=await fetch(wordUrl,{method:"POST",headers:{"Content-Type":"image/png"},body:png});
      if(!response.ok)throw new Error(await response.text()||"The Word document could not be created.");
      const blob=await response.blob();const href=URL.createObjectURL(blob);const anchor=document.createElement("a");
      anchor.href=href;anchor.download=filename;document.body.appendChild(anchor);anchor.click();anchor.remove();setTimeout(()=>URL.revokeObjectURL(href),1000);
    }catch(cause){setError(cause instanceof Error?cause.message:"The Word document could not be created.");}
    finally{setBusy(false);}
  }

  return <span className="word-download-control"><button type="button" className="button secondary" onClick={download} disabled={busy}>{busy?"Preparing Word…":"Download Word"}</button>{error&&<small className="field-error" role="alert">{error}</small>}</span>;
}
