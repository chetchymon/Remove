import React, { useState, useRef, ChangeEvent, useEffect } from 'react';
import { 
  ArrowUpTrayIcon, 
  ArrowDownTrayIcon, 
  SparklesIcon, 
  TrashIcon, 
  PhotoIcon,
  UserIcon,
  AdjustmentsHorizontalIcon
} from '@heroicons/react/24/outline';
import * as imgly from '@imgly/background-removal';
import { FaceLandmarker, FilesetResolver } from "@mediapipe/tasks-vision";

// @ts-ignore
const removeBackground = imgly.removeBackground || imgly.default?.removeBackground || imgly.default || imgly;

let faceLandmarkerInstance: FaceLandmarker | null = null;
async function initFaceLandmarker() {
  if (faceLandmarkerInstance) return faceLandmarkerInstance;
  const vision = await FilesetResolver.forVisionTasks(
    "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm"
  );
  faceLandmarkerInstance = await FaceLandmarker.createFromOptions(vision, {
    baseOptions: {
      modelAssetPath: `https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task`,
      delegate: "GPU"
    },
    outputFaceBlendshapes: false,
    runningMode: "IMAGE",
    numFaces: 1
  });
  return faceLandmarkerInstance;
}

export default function App() {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [imageSize, setImageSize] = useState({ w: 1000, h: 1000 });
  const [resultImage, setResultImage] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [progressText, setProgressText] = useState('');
  const [mode, setMode] = useState<'subject' | 'head'>('head');
  const fileInputRef = useRef<HTMLInputElement>(null);
  
  const svgRef = useRef<SVGSVGElement>(null);
  const [controlPoints, setControlPoints] = useState<{x: number, y: number}[] | null>(null);
  const [draggingPoint, setDraggingPoint] = useState<number | null>(null);

  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const [panStart, setPanStart] = useState({ x: 0, y: 0 });
  const [isPanLocked, setIsPanLocked] = useState(false);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !e.repeat) {
        if (document.activeElement?.tagName === 'INPUT') return;
        e.preventDefault();
        setIsPanLocked(prev => !prev);
        setIsPanning(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const handleImageUpload = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      setSelectedFile(file);
      const imageUrl = URL.createObjectURL(file);
      setSelectedImage(imageUrl);
      setResultImage(null);
      setControlPoints(null);
      setProgressText('');
      setProgress(0);
      setZoom(1);
      setPan({x: 0, y: 0});
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      const file = e.dataTransfer.files[0];
      if (file.type.startsWith('image/')) {
        setSelectedFile(file);
        const imageUrl = URL.createObjectURL(file);
        setSelectedImage(imageUrl);
        setResultImage(null);
        setControlPoints(null);
        setProgressText('');
        setProgress(0);
        setZoom(1);
        setPan({x: 0, y: 0});
      }
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };

  useEffect(() => {
    if (selectedImage && mode === 'head' && !controlPoints && !isProcessing && !resultImage) {
      const initPoints = async () => {
        try {
          setProgressText('Detecting face geometry...');
          setIsProcessing(true);
          const landmarker = await initFaceLandmarker();
          const img = new Image();
          img.src = selectedImage;
          await new Promise((resolve) => { img.onload = resolve; });
          
          const landmarksResult = landmarker.detect(img);
          if (landmarksResult.faceLandmarks.length > 0) {
            const landmarks = landmarksResult.faceLandmarks[0];
            const jawIndices = [234, 93, 132, 58, 172, 136, 150, 149, 176, 148, 152, 377, 400, 378, 379, 365, 397, 288, 361, 323, 454];
            
            const center = landmarks[1]; // nose tip
            const faceWidth = Math.max(...landmarks.map(l => l.x)) - Math.min(...landmarks.map(l => l.x));
            const faceHeight = Math.max(...landmarks.map(l => l.y)) - Math.min(...landmarks.map(l => l.y));
            
            const reversedJaw = [...jawIndices].reverse();
            const jawPts = reversedJaw.map(idx => {
               const lm = landmarks[idx];
               const dx = lm.x - center.x;
               const dy = lm.y - center.y;
               // Dilate gently
               let factorX = 1.05;
               let factorY = 1.05;
               return { x: center.x + dx * factorX, y: center.y + dy * factorY };
            });

            // Add generous overhead boundaries to form a solid mask area
            const padX = Math.max(0.15, faceWidth * 0.4);
            const padY = Math.max(0.2, faceHeight * 0.4);

            const rightEarBase = jawPts[0];
            const leftEarBase = jawPts[jawPts.length - 1];

            const pts = [
              { x: 0, y: 0 },
              { x: 1, y: 0 },
              { x: 1, y: rightEarBase.y + padY },
              { x: rightEarBase.x + padX, y: rightEarBase.y + padY },
              ...jawPts,
              { x: leftEarBase.x - padX, y: leftEarBase.y + padY },
              { x: 0, y: leftEarBase.y + padY }
            ];

            setControlPoints(pts);
          } else {
             // Fallback polygon
             setControlPoints([
               { x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 0.7 }, { x: 0.5, y: 0.9 }, { x: 0, y: 0.7 }
             ]);
          }
        } catch (err) {
          console.error(err);
        } finally {
          setIsProcessing(false);
          setProgressText('');
        }
      };
      initPoints();
    }
  }, [selectedImage, mode, controlPoints, isProcessing, resultImage]);

  const handleMouseMove = (e: React.MouseEvent) => {
    if (draggingPoint === null || !svgRef.current) return;
    e.stopPropagation();
    const svg = svgRef.current;
    let ptX = e.clientX;
    let ptY = e.clientY;
    
    // Check if we have scaled bounding box relative to the view
    const rect = svg.getBoundingClientRect();
    const viewBoxW = imageSize.w;
    const viewBoxH = imageSize.h;

    // Direct geometric intersection is more accurate for preserveAspectRatio="xMidYMid meet"
    // But SVG point mapping is standard:
    const pt = svg.createSVGPoint();
    pt.x = ptX;
    pt.y = ptY;
    const svgP = pt.matrixTransform(svg.getScreenCTM()!.inverse());
    
    // Convert to normalized coordinates relative to natural image dimensions
    const nx = Math.max(0, Math.min(1, svgP.x / viewBoxW));
    const ny = Math.max(0, Math.min(1, svgP.y / viewBoxH));
    
    setControlPoints(prev => {
      if (!prev) return prev;
      const next = [...prev];
      next[draggingPoint] = { x: nx, y: ny };
      return next;
    });
  };

  const handleMouseUp = (e?: React.SyntheticEvent) => {
    if (e && e.stopPropagation) {
       e.stopPropagation();
    }
    setDraggingPoint(null);
  };

  const processImage = async () => {
    if (!selectedFile || !selectedImage) return;

    try {
      setIsProcessing(true);
      setProgress(0);
      setProgressText('Initializing AI Model...');

      // Note: First run will download the model (~40MB)
      const blob = await removeBackground(selectedFile, {
        progress: (key, current, total) => {
          if (total > 0 && current <= total) {
            setProgress(Math.round((current / total) * 100));
          }
          if (key.includes('fetch')) {
            setProgressText(`Downloading AI assets...`);
          } else if (key.includes('compute')) {
             if (current === total) setProgressText('Refining edges...');
             else setProgressText(`Processing background...`);
          } else {
             setProgressText(key);
          }
        }
      });

      if (mode === 'head' && controlPoints) {
        setProgressText('Applying sculpt mask...');
        setProgress(100);
        
        const resultImg = new Image();
        resultImg.src = URL.createObjectURL(blob);
        await new Promise((resolve) => { resultImg.onload = resolve; });

        const canvas = document.createElement('canvas');
        canvas.width = resultImg.width;
        canvas.height = resultImg.height;
        const ctx = canvas.getContext('2d')!;

        ctx.drawImage(resultImg, 0, 0);

        ctx.globalCompositeOperation = 'destination-in';
        ctx.beginPath();
        controlPoints.forEach((p, i) => {
            const px = p.x * canvas.width;
            const py = p.y * canvas.height;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
        });
        ctx.closePath();
        ctx.fill();

        const newBlob = await new Promise<Blob>((resolve) => canvas.toBlob(b => resolve(b!), 'image/png'));
        const url = URL.createObjectURL(newBlob);
        setResultImage(url);
        return;
      }

      const url = URL.createObjectURL(blob);
      setResultImage(url);
    } catch (error) {
      console.error(error);
      alert('Failed to process image. The image might be too complex or an error occurred during model loading.');
    } finally {
      setIsProcessing(false);
      setProgressText('');
    }
  };

  const handleDownload = () => {
    if (!resultImage) return;
    const a = document.createElement('a');
    a.href = resultImage;
    a.download = mode === 'head' ? 'sculpted_head.png' : 'removed_background.png';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const reset = () => {
    setSelectedFile(null);
    setSelectedImage(null);
    setResultImage(null);
    setControlPoints(null);
    setProgress(0);
    setProgressText('');
    setZoom(1);
    setPan({x: 0, y: 0});
    if (fileInputRef.current) {
        fileInputRef.current.value = '';
    }
  };

  return (
    <div className="flex flex-col h-screen w-full bg-[#1b1c1c] font-sans text-slate-100 overflow-hidden">
      {/* Top Navigation Bar */}
      <nav className="flex items-center justify-between px-6 py-3 bg-[#252626] border-b border-[#3a3b3c] shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 bg-indigo-600 rounded-lg flex items-center justify-center text-white font-bold text-xl">
            H
          </div>
          <span className="font-semibold text-lg tracking-tight">H remover</span>
          <span className="ml-2 px-2 py-0.5 rounded bg-[#2a2b2c] text-[10px] font-bold text-slate-500 uppercase tracking-widest">Pro v2.4</span>
        </div>
        <div className="flex items-center gap-6">
          <button 
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-2 bg-indigo-600 text-white px-4 py-2 rounded-lg font-medium text-sm hover:bg-indigo-700 shadow-sm transition-colors"
          >
            <ArrowUpTrayIcon className="w-4 h-4" />
            Upload Image
          </button>
        </div>
      </nav>

      {/* Main Workspace */}
      <div className="flex flex-1 min-h-0 overflow-hidden">
        {/* Tool Strip */}
        <div className="w-16 bg-[#252626] border-r border-[#3a3b3c] flex flex-col items-center py-4 gap-4 shrink-0">
          <button onClick={reset} className="p-2 text-slate-400 hover:text-white" title="Discard">
            <TrashIcon className="w-6 h-6" />
          </button>
          <div className="w-8 h-[1px] bg-[#3a3b3c]"></div>
          <button 
            className={`p-2 rounded-lg transition-colors ${mode === 'head' && controlPoints && !resultImage ? 'bg-indigo-500/10 text-indigo-400' : 'text-slate-400 hover:text-white'}`} 
            title="Edit Sculpt Path"
          >
            <AdjustmentsHorizontalIcon className="w-6 h-6" />
          </button>
        </div>

        {/* Image Canvas */}
        <div 
          className="flex-1 bg-[#2a2b2c] p-8 flex items-center justify-center relative overflow-hidden"
          onDrop={handleDrop}
          onDragOver={handleDragOver}
        >
          <div className="absolute top-4 left-4 flex gap-2 z-20">
            <span className="px-2 py-1 bg-[#252626]/80 backdrop-blur rounded text-[10px] font-mono border border-[#3a3b3c]">ZOOM: AUTOFIT</span>
          </div>

          {!selectedImage ? (
            // Empty State
            <div 
              className="border-2 border-dashed border-[#4a4b4c] hover:border-indigo-500/50 transition-colors bg-[#252626]/50 rounded-2xl p-12 text-center group cursor-pointer"
              onClick={() => fileInputRef.current?.click()}
            >
              <div className="w-16 h-16 rounded-full bg-[#2a2b2c] flex items-center justify-center mx-auto mb-6 group-hover:scale-110 group-hover:bg-indigo-500/10 transition-all duration-300">
                <ArrowUpTrayIcon className="w-8 h-8 text-slate-500 group-hover:text-indigo-500 transition-colors" />
              </div>
              <h3 className="text-xl font-semibold text-slate-100 mb-2">Click or drag an image here</h3>
              <p className="text-slate-500 mb-6 font-medium">Supports JPG, PNG, WEBP (Max 10MB)</p>
              <button className="bg-[#252626] text-slate-100 font-bold px-6 py-2.5 rounded-xl border border-[#3a3b3c] hover:bg-[#1b1c1c] transition-colors shadow-sm">
                Select Image
              </button>
            </div>
          ) : (
            // Split Canvas Area
            <div className="w-full h-full flex flex-col md:flex-row gap-6 relative">
              
              {/* Processing Overlay inside Canvas */}
              {isProcessing && (
                <div className="absolute inset-0 z-50 flex items-center justify-center bg-[#252626]/80 backdrop-blur-sm rounded-xl">
                  <div className="text-center w-full max-w-sm px-6">
                    <div className="w-16 h-16 rounded-full bg-indigo-500/10 flex items-center justify-center mx-auto mb-6">
                      <SparklesIcon className="w-8 h-8 text-indigo-500 animate-pulse" />
                    </div>
                    <h3 className="text-sm font-bold text-slate-100 uppercase tracking-widest mb-2">Isolating Subject</h3>
                    <p className="text-slate-500 text-xs mb-6 h-4">{progressText}</p>
                    
                    <div className="w-full bg-[#2a2b2c] rounded-full h-1.5 mb-2 overflow-hidden">
                      <div 
                        className="bg-indigo-500 h-1.5 rounded-full transition-all duration-300 ease-out"
                        style={{ width: `${progress}%` }}
                      />
                    </div>
                    <p className="text-right text-[10px] text-slate-500 font-mono">{progress}%</p>
                  </div>
                </div>
              )}

              {/* Original Image */}
              <div className="flex-1 relative rounded-xl bg-[#252626] border border-[#3a3b3c] overflow-hidden flex flex-col shadow-sm">
                <div className="absolute top-4 left-4 z-10 flex gap-2">
                  <span className="px-2 py-1 bg-[#252626]/80 backdrop-blur rounded text-[10px] font-mono border border-[#3a3b3c] flex items-center gap-2">
                    <span>ORIGINAL {mode === 'head' && controlPoints && !resultImage && (isPanLocked ? ' - LOCKED (EDITING)' : ' - PANNING')}</span>
                    {mode === 'head' && controlPoints && !resultImage && (
                        <>
                          <span className="text-slate-400 pl-2 border-l border-[#3a3b3c]">ZOOM: {Math.round(zoom * 100)}%</span>
                          <span className="text-slate-400 pl-2 border-l border-[#3a3b3c]">SPACEBAR: {isPanLocked ? 'UNLOCK PAN' : 'LOCK PAN'}</span>
                        </>
                    )}
                  </span>
                  {mode === 'head' && controlPoints && !resultImage && (
                    <>
                      <button onClick={() => setZoom(z => Math.min(20, z * 1.5))} className="px-2 py-1 bg-[#252626]/80 backdrop-blur rounded text-[10px] font-mono border border-[#3a3b3c] hover:bg-[#3a3b3c]">+</button>
                      <button onClick={() => setZoom(z => Math.max(0.2, z / 1.5))} className="px-2 py-1 bg-[#252626]/80 backdrop-blur rounded text-[10px] font-mono border border-[#3a3b3c] hover:bg-[#3a3b3c]">-</button>
                      <button onClick={() => { setZoom(1); setPan({x:0, y:0}); }} className="px-2 py-1 bg-[#252626]/80 backdrop-blur rounded text-[10px] font-mono border border-[#3a3b3c] hover:bg-[#3a3b3c]">RESET</button>
                      <button onClick={() => setIsPanLocked(p => !p)} className={`px-2 py-1 backdrop-blur rounded text-[10px] font-mono border ${isPanLocked ? 'bg-indigo-500/20 border-indigo-500/50 text-indigo-300' : 'bg-[#252626]/80 border-[#3a3b3c] hover:bg-[#3a3b3c]'}`}>
                        {isPanLocked ? 'MAP MODE' : 'PAN MODE'}
                      </button>
                    </>
                  )}
                </div>
                <div 
                  className={`flex-1 relative flex items-center justify-center bg-[#1b1c1c] overflow-hidden flex-col p-4 ${!isPanLocked ? 'cursor-grab active:cursor-grabbing' : 'cursor-crosshair'}`}
                  onWheel={(e) => {
                    if (mode === 'head' && controlPoints && !resultImage) {
                      const zoomFactor = 1.1;
                      const direction = e.deltaY < 0 ? 1 : -1;
                      setZoom(prev => Math.max(0.2, Math.min(40, prev * (direction > 0 ? zoomFactor : 1 / zoomFactor))));
                    }
                  }}
                  onMouseDown={(e) => {
                    if (!isPanLocked && draggingPoint === null && mode === 'head' && controlPoints && !resultImage) {
                      setIsPanning(true);
                      setPanStart({ x: e.clientX - pan.x, y: e.clientY - pan.y });
                    }
                  }}
                  onMouseMove={(e) => {
                    if (isPanning) {
                      setPan({ x: e.clientX - panStart.x, y: e.clientY - panStart.y });
                    }
                  }}
                  onMouseUp={() => setIsPanning(false)}
                  onMouseLeave={() => setIsPanning(false)}
                >
                  <div 
                    className="relative max-w-full max-h-full flex items-center justify-center"
                    style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`, transformOrigin: 'center' }}
                  >
                      <img 
                        src={selectedImage} 
                        alt="Original upload" 
                        className="max-w-full max-h-full object-contain rounded drop-shadow-sm pointer-events-none"
                        style={{ height: '100%', width: '100%' }}
                        onLoad={(e) => setImageSize({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
                      />
                      
                      {/* Interactive Mask Overlay */}
                      {mode === 'head' && controlPoints && !resultImage && (
                        <svg 
                          ref={svgRef}
                          className="absolute inset-0 w-full h-full pointer-events-auto touch-none"
                          viewBox={`0 0 ${imageSize.w} ${imageSize.h}`}
                          preserveAspectRatio="xMidYMid meet"
                          onMouseMove={handleMouseMove}
                          onMouseUp={handleMouseUp}
                          onMouseLeave={handleMouseUp}
                          onTouchMove={(e) => {
                            if (e.touches[0]) {
                              const touch = e.touches[0];
                              handleMouseMove({ clientX: touch.clientX, clientY: touch.clientY } as any);
                            }
                          }}
                          onTouchEnd={handleMouseUp}
                        >
                          <polygon 
                            points={controlPoints.map(p => `${p.x * imageSize.w},${p.y * imageSize.h}`).join(' ')}
                            fill="rgba(99, 102, 241, 0.15)"
                            stroke="rgba(99, 102, 241, 0.8)"
                            strokeWidth={Math.max(1, (imageSize.w / 250) / zoom)}
                            strokeDasharray={`${Math.max(2, (imageSize.w / 50) / zoom)},${Math.max(2, (imageSize.w / 50) / zoom)}`}
                          />
                          {controlPoints.map((p, i) => (
                            <circle 
                              key={i}
                              cx={p.x * imageSize.w}
                              cy={p.y * imageSize.h}
                              r={Math.max(3, (imageSize.w / 60) / zoom)}
                              fill={draggingPoint === i ? "#ffffff" : "#4f46e5"}
                              stroke="#ffffff"
                              strokeWidth={Math.max(1, (imageSize.w / 300) / zoom)}
                              className={draggingPoint === i ? "cursor-grabbing" : "cursor-grab hover:fill-indigo-400"}
                              onMouseDown={(e) => {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  setDraggingPoint(i);
                              }}
                              onTouchStart={(e) => {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  setDraggingPoint(i);
                              }}
                            />
                          ))}
                        </svg>
                      )}
                  </div>
                </div>
              </div>

              {/* Result Image */}
              <div className="flex-1 relative rounded-xl bg-[#252626] border border-[#3a3b3c] overflow-hidden flex flex-col shadow-sm">
                <div className="absolute top-4 left-4 z-10 flex gap-2">
                  <span className="px-2 py-1 bg-[#252626]/80 backdrop-blur rounded text-[10px] font-mono border border-[#3a3b3c] text-indigo-400">RESULT</span>
                </div>
                {/* Checkerboard Pattern */}
                <div className="absolute inset-0 opacity-20 z-0" style={{ backgroundImage: 'linear-gradient(45deg, #eee 25%, transparent 25%), linear-gradient(-45deg, #eee 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #eee 75%), linear-gradient(-45deg, transparent 75%, #eee 75%)', backgroundSize: '20px 20px', backgroundPosition: '0 0, 0 10px, 10px -10px, -10px 0px' }} />
                
                <div className="flex-1 relative p-4 flex items-center justify-center z-10 hidden sm:flex">
                  {resultImage ? (
                    <img 
                      src={resultImage} 
                      alt="Isolated subject" 
                      className="max-w-full max-h-full object-contain drop-shadow-2xl"
                    />
                  ) : (
                    <div className="text-center text-slate-500">
                      <PhotoIcon className="w-12 h-12 mx-auto mb-3 opacity-30 text-slate-300" />
                      <p className="text-xs font-medium">Result will appear here</p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Sidebar Controls */}
        <div className="w-72 bg-[#252626] border-l border-[#3a3b3c] p-5 flex flex-col gap-6 overflow-y-auto shrink-0">
          <div>
            <h3 className="text-[11px] font-bold text-slate-500 uppercase tracking-widest mb-4">Removal Settings</h3>
            <div className="space-y-4">
              <div className="flex bg-[#2a2b2c] p-1 rounded-lg mb-4">
                <button
                  onClick={() => {
                     setMode('subject');
                     setResultImage(null); // Reset result to process again
                  }}
                  className={`flex-1 py-1.5 text-xs font-semibold rounded-md transition-all ${mode === 'subject' ? 'bg-[#252626] text-indigo-400 shadow-sm' : 'text-slate-500 hover:text-slate-300'}`}
                >
                  Full Subject
                </button>
                <button
                  onClick={() => {
                     setMode('head');
                     if (mode !== 'head') {
                         setResultImage(null);
                         setControlPoints(null);
                     }
                  }}
                  className={`flex-1 py-1.5 text-xs font-semibold rounded-md transition-all ${mode === 'head' ? 'bg-[#252626] text-indigo-400 shadow-sm' : 'text-slate-500 hover:text-slate-300'}`}
                >
                  Head Only
                </button>
              </div>

              {mode === 'head' && selectedImage && !resultImage && (
                 <div className="bg-indigo-500/10 border border-indigo-500/20 rounded-lg p-3 text-xs text-indigo-300 mb-4 animate-pulse">
                    Drag the blue points on the original image to sculpt the perfect head outline before processing.
                 </div>
              )}

              <button 
                onClick={processImage}
                disabled={isProcessing || !selectedImage || (mode === 'head' && !controlPoints)}
                className="w-full py-2.5 text-xs font-semibold rounded-xl transition-colors flex items-center justify-center gap-2 border-2 border-indigo-500 bg-indigo-500/10 text-indigo-300 hover:bg-indigo-500/20 disabled:opacity-50 disabled:border-[#3a3b3c] disabled:bg-[#1b1c1c] disabled:text-slate-500"
              >
                <SparklesIcon className="w-4 h-4" />
                {isProcessing ? 'Processing...' : 'Process Image'}
              </button>
              
              {resultImage && mode === 'head' && (
                  <button 
                  onClick={() => setResultImage(null)}
                  disabled={isProcessing}
                  className="w-full py-2 text-xs font-semibold rounded-xl transition-colors flex items-center justify-center gap-2 border border-[#3a3b3c] bg-[#252626] text-slate-300 hover:bg-[#1b1c1c]"
                >
                  Edit Points
                </button>
              )}
            </div>
          </div>

          <div className="h-[1px] bg-[#2a2b2c]"></div>

          <div>
            <h3 className="text-[11px] font-bold text-slate-500 uppercase tracking-widest mb-4">Output Details</h3>
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500">Format</span>
                <span className="font-bold">PNG (Transparent)</span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500">Execution</span>
                <span className="font-bold">Local Browser Edge</span>
              </div>
            </div>
          </div>

          <div className="mt-auto pt-6 flex flex-col gap-2">
            <button 
              onClick={handleDownload}
              disabled={!resultImage}
              className="w-full py-3 bg-indigo-600 text-white rounded-xl font-bold flex items-center justify-center gap-2 hover:bg-indigo-700 shadow-lg shadow-indigo-900/40 transition-colors disabled:opacity-50 disabled:cursor-not-allowed disabled:shadow-none"
            >
              <ArrowDownTrayIcon className="w-5 h-5" />
              Download PNG
            </button>
            <button 
              onClick={reset}
              disabled={!selectedImage}
              className="w-full py-2.5 text-xs font-semibold text-slate-500 border border-[#3a3b3c] rounded-xl hover:bg-[#1b1c1c] disabled:opacity-50"
            >
              Discard & Clear
            </button>
          </div>
        </div>
      </div>

      {/* Hidden Input */}
      <input 
        type="file" 
        ref={fileInputRef}
        onChange={handleImageUpload}
        accept="image/*"
        className="hidden"
      />
    </div>
  );
}
