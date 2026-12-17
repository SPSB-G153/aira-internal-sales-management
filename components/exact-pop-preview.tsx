"use client";

import { useEffect, useRef, useState } from "react";

export function ExactPdfPagePreview({src,pageNumber=1,label="PDF page"}:{src:string;pageNumber?:number;label?:string}){
  const canvasRef=useRef<HTMLCanvasElement>(null);
  const[status,setStatus]=useState<"loading"|"ready"|"error">("loading");

  useEffect(()=>{
    let cancelled=false;
    let cleanup:(()=>void)|undefined;
    async function render(){
      try{
        setStatus("loading");
        const response=await fetch(src,{cache:"no-store"});
        if(!response.ok)throw new Error("Uploaded POP could not be loaded");
        const bytes=new Uint8Array(await response.arrayBuffer());
        const pdfjs=await import("pdfjs-dist/legacy/build/pdf.mjs");
        pdfjs.GlobalWorkerOptions.workerSrc="/pdf.worker.min.mjs";
        const task=pdfjs.getDocument({data:bytes});
        const pdf=await task.promise;
        cleanup=()=>{void task.destroy();};
        const page=await pdf.getPage(pageNumber);
        const viewport=page.getViewport({scale:2});
        const canvas=canvasRef.current;
        if(cancelled||!canvas)return;
        canvas.width=Math.ceil(viewport.width);
        canvas.height=Math.ceil(viewport.height);
        const context=canvas.getContext("2d",{alpha:false});
        if(!context)throw new Error("POP preview canvas is unavailable");
        await page.render({canvas,canvasContext:context,viewport}).promise;
        if(!cancelled)setStatus("ready");
      }catch(error){
        console.error("Exact POP preview failed",error);
        if(!cancelled)setStatus("error");
      }
    }
    void render();
    return()=>{cancelled=true;cleanup?.();};
  },[src,pageNumber]);

  return <div className="exact-pop-preview">
    {status==="loading"&&<p className="exact-pop-preview-message">Loading exact uploaded POP…</p>}
    {status==="error"&&<p className="exact-pop-preview-message">The exact uploaded POP could not be displayed. Use Print / Save PDF to open it.</p>}
    <canvas ref={canvasRef} aria-label={label} hidden={status!=="ready"}/>
  </div>;
}

export function ExactPopPreview({src}:{src:string}){
  return <ExactPdfPagePreview src={src} label="Uploaded Prospect Offer Proposal Form"/>;
}
