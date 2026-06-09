const fs = require('fs');

let content = fs.readFileSync('src/App.tsx', 'utf-8');

// Global changes wrapper
content = content.replace('bg-slate-50 font-sans text-slate-900', 'bg-[#1b1c1c] font-sans text-slate-100');

// General dark mode swaps
content = content.replace(/bg-white/g, 'bg-[#252626]');
content = content.replace(/bg-slate-50/g, 'bg-[#1b1c1c]');
content = content.replace(/bg-slate-100/g, 'bg-[#2a2b2c]');

content = content.replace(/text-slate-900/g, 'text-slate-100');
content = content.replace(/text-slate-700/g, 'text-slate-300');
content = content.replace(/text-slate-600/g, 'text-slate-400');
content = content.replace(/text-slate-500/g, 'text-slate-400');
content = content.replace(/text-slate-400/g, 'text-slate-500');

content = content.replace(/border-slate-200/g, 'border-[#3a3b3c]');
content = content.replace(/border-slate-300/g, 'border-[#4a4b4c]');

// Hover states
content = content.replace(/hover:bg-slate-50/g, 'hover:bg-[#3a3b3c]');
content = content.replace(/hover:text-slate-600/g, 'hover:text-slate-300');
content = content.replace(/hover:text-slate-700/g, 'hover:text-slate-200');

// Indigo overrides for visibility in dark mode
content = content.replace(/bg-indigo-50 /g, 'bg-indigo-500/10 ');
content = content.replace(/text-indigo-600/g, 'text-indigo-400');
content = content.replace(/text-indigo-700/g, 'text-indigo-300');
content = content.replace(/border-indigo-100/g, 'border-indigo-500/20');
content = content.replace(/hover:bg-indigo-100/g, 'hover:bg-indigo-500/20');
content = content.replace(/bg-indigo-50\"/g, 'bg-indigo-500/10\"');

// Small extra tweaks
content = content.replace(/shadow-indigo-200/g, 'shadow-indigo-900/40');
content = content.replace(/bg-white\/80/g, 'bg-[#252626]/80');
content = content.replace(/bg-white\/50/g, 'bg-[#252626]/50');

fs.writeFileSync('src/App.tsx', content);
console.log('Replacements complete');
