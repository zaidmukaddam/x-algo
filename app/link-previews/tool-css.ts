// The tool's stylesheet: one root class, everything scoped under it (tool.md §1–9).
export const TOOL_CSS = `
.lp{--lp-font:var(--font-inter),Inter,system-ui,sans-serif;--lp-font-weight:400;--lp-surface:#fff;--lp-canvas:#f5f5f5;--lp-fill:#e8e8e8;--lp-selected:#f0f0f0;--lp-text:#171717;--lp-muted:#737373;--lp-hairline:rgba(0,0,0,.08);--lp-thumb:#fff;--lp-soft-shadow:0 1px 4px rgba(0,0,0,.12);--lp-shadow:0 8px 28px rgba(0,0,0,.12);--lp-draft:#d9a54a;--lp-stale:#d4805f;--lp-sidebar:240px;--lp-spring:linear(0,.0534,.1757,.3247,.4743,.6097,.7238,.8149,.8841,.9343,.9689,.9914,1.0049,1.012,1.0148,1.015,1.0136,1.0115,1.0092,1.007,1.0051,1.0035,1.0023,1.0014,1);--lp-spring-duration:330ms;
  position:fixed;inset:0;z-index:0;display:grid;grid-template-columns:var(--lp-sidebar) minmax(0,1fr);height:100dvh;overflow:hidden;background:var(--lp-surface);color:var(--lp-text);color-scheme:light;
  font-family:var(--lp-font);font-weight:var(--lp-font-weight);font-optical-sizing:auto;font-size:14px;line-height:20px;letter-spacing:normal;text-align:left;-webkit-font-smoothing:antialiased}
@media (prefers-color-scheme:dark){.lp{--lp-surface:#171717;--lp-canvas:#0f0f0f;--lp-fill:#262626;--lp-selected:#262626;--lp-text:#f5f5f5;--lp-muted:#a3a3a3;--lp-hairline:rgba(255,255,255,.1);--lp-thumb:#3a3a3a;--lp-soft-shadow:0 1px 4px rgba(0,0,0,.5);--lp-shadow:0 8px 28px rgba(0,0,0,.6);--lp-draft:#c3913a;--lp-stale:#c0704f;color-scheme:dark}}
.lp *,.lp *::before,.lp *::after{box-sizing:border-box}
:where(.lp) :where(button,input,select){margin:0;font:inherit;color:inherit;letter-spacing:inherit}
:where(.lp) :where(h1,h2,h3,p,ul,ol,li,figure,figcaption,nav,header,main,aside,section,label,mark){margin:0;padding:0;border:0;font:inherit;color:inherit;letter-spacing:inherit;text-transform:none;background:none;box-shadow:none}
.lp :focus-visible{outline:2px solid var(--lp-text);outline-offset:2px}
.lp-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.lp-sidebar{min-height:0;overflow-y:auto;padding:12px}
.lp-row{display:flex;width:100%;height:32px;align-items:center;gap:8px;padding:0 8px;border:0;border-radius:8px;background:transparent;color:var(--lp-text);font-size:14px;line-height:20px;font-weight:var(--lp-font-weight);text-align:left;cursor:pointer;transition:font-weight 160ms ease}
.lp-row[aria-current=page]{font-weight:600}
.lp-row-label,.lp-path{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.lp-group{margin:24px 0 4px;padding:0 8px;color:var(--lp-muted);font-size:12px;line-height:16px;font-weight:var(--lp-font-weight)}
.lp-dot{flex:none;width:6px;height:6px;border-radius:999px}
.lp-dot-draft{background:var(--lp-draft)}.lp-dot-stale{background:var(--lp-stale)}.lp-dot-missing{background:transparent;box-shadow:inset 0 0 0 1px var(--lp-muted)}
.lp-canvas{position:relative;min-width:0;min-height:0;margin:8px 8px 8px 0;overflow-y:auto;border-radius:16px;background:var(--lp-canvas)}
.lp-header{position:sticky;top:0;z-index:2;display:flex;min-height:52px;align-items:center;justify-content:space-between;gap:16px;padding:10px 24px;background:var(--lp-canvas)}
.lp-header h1{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:14px;line-height:20px;font-weight:600}
.lp-actions{display:flex;min-width:0;align-items:center;gap:12px}
.lp-note{min-width:0;font-size:13px;line-height:20px;color:var(--lp-muted);text-align:right}
.lp-content{padding:8px 24px 32px}
.lp-primary,.lp-quiet{display:inline-flex;flex:none;align-items:center;justify-content:center;white-space:nowrap;border:0;cursor:pointer;border-radius:999px;box-shadow:var(--lp-soft-shadow);font-size:13px;line-height:20px;font-weight:500}
.lp-primary{height:32px;padding:0 14px;gap:6px;background:var(--lp-text);color:var(--lp-surface)}
.lp-primary:hover{opacity:.85}.lp-primary:disabled,.lp-quiet:disabled{opacity:.6;cursor:default}
.lp-quiet{height:36px;padding:0 16px;background:var(--lp-thumb);color:var(--lp-text)}
.lp-quiet:hover{background:color-mix(in srgb,var(--lp-thumb),var(--lp-text) 4%)}
.lp-seg{position:relative;isolation:isolate;display:inline-flex;align-items:stretch;height:36px;padding:3px;border-radius:999px;background:var(--lp-fill)}
.lp-seg-thumb{position:absolute;top:3px;bottom:3px;left:0;z-index:-1;width:0;border-radius:999px;background:var(--lp-thumb);box-shadow:var(--lp-soft-shadow);pointer-events:none;transition:transform var(--lp-spring-duration) var(--lp-spring),width var(--lp-spring-duration) var(--lp-spring)}
.lp-seg-opt{display:inline-flex;align-items:center;justify-content:center;padding:0 16px;border:0;border-radius:999px;background:transparent;color:var(--lp-muted);white-space:nowrap;cursor:pointer;transition:color 150ms ease;font-size:13px;line-height:20px;font-weight:500}
.lp-seg-opt:hover,.lp-seg-opt[aria-checked=true]{color:var(--lp-text)}
.lp-controls{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.lp-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,300px),1fr));gap:28px 20px}
.lp-card{position:relative;display:flex;min-width:0;flex-direction:column;gap:8px;margin:0}
.lp-card:focus-within:has(.lp-cover:focus-visible){outline:2px solid var(--lp-text);outline-offset:4px;border-radius:2px}
.lp-cover{position:absolute;inset:0;z-index:1;padding:0;border:0;background:transparent;cursor:pointer}
.lp-cover:focus-visible{outline:none}
.lp-caption{display:flex;align-items:center;gap:8px;color:var(--lp-muted);font-size:13px;line-height:20px}
.lp-frame{position:relative;width:100%;aspect-ratio:1200/630;overflow:hidden;outline:1px solid var(--lp-hairline)}
.lp-layer{position:absolute;top:0;left:0;width:1200px;height:630px;transform-origin:top left}
.lp-current .lp-frame{outline:2px solid var(--lp-text);outline-offset:4px}
.lp-work{display:flex;flex-direction:column;gap:16px;width:min(100%,900px);margin-inline:auto;padding-top:40px}
.lp-drop[data-over] .lp-frame{outline:2px solid var(--lp-text)}
.lp-title{outline:none}
.lp-title:focus-visible{outline:calc(2px / var(--frame-scale)) solid color-mix(in srgb,var(--lp-text),transparent 60%);outline-offset:calc(8px / var(--frame-scale))}
.lp-crop{position:absolute;z-index:1;touch-action:none}
.lp-crop:focus-visible{outline:calc(3px / var(--frame-scale)) solid var(--lp-text);outline-offset:calc(-3px / var(--frame-scale))}
.lp-status{display:flex;flex-wrap:wrap;align-items:center;gap:8px 16px;min-height:20px;color:var(--lp-muted);font-size:13px;line-height:20px}
.lp-alert{display:inline-flex;align-items:center;gap:8px}
.lp-tnum{font-variant-numeric:tabular-nums}
.lp-picker{display:inline-flex;max-width:260px;height:36px;align-items:center;gap:8px;padding:0 14px 0 6px;border:0;border-radius:999px;background:var(--lp-thumb);box-shadow:var(--lp-soft-shadow);color:var(--lp-text);cursor:pointer;font-size:13px;line-height:20px;font-weight:500}
.lp-picker img,.lp-picker-empty{display:block;flex:none;width:24px;height:24px;max-width:none;border-radius:50%;object-fit:cover;background:var(--lp-surface)}
.lp-pop{position:absolute;bottom:calc(100% + 8px);left:0;z-index:10;display:flex;flex-direction:column;width:min(360px,calc(100vw - 32px));max-height:min(420px,70dvh);border-radius:20px;background:var(--lp-surface);box-shadow:var(--lp-shadow)}
.lp-pop-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;padding:12px;overflow-y:auto}
.lp-opt{display:flex;flex-direction:column;gap:4px;padding:4px;border:0;border-radius:12px;background:transparent;color:var(--lp-muted);font-size:12px;line-height:16px;cursor:pointer;text-align:left}
.lp-opt:hover,.lp-opt[aria-selected=true]{background:var(--lp-selected);color:var(--lp-text)}
.lp-opt img{display:block;width:100%;max-width:none;aspect-ratio:4/3;border-radius:8px;object-fit:cover;background:var(--lp-canvas);outline:1px solid var(--lp-hairline);outline-offset:-1px}
.lp-pop-foot{display:flex;align-items:center;gap:12px;padding:4px 12px 12px;color:var(--lp-muted);font-size:13px}
.lp-video{display:flex;align-items:center;gap:16px}
.lp-video video{display:block;flex:none;width:auto;max-width:160px;height:90px;border-radius:8px;background:var(--lp-fill);object-fit:contain}
.lp-video-meta{display:flex;min-width:0;flex-direction:column;gap:2px;color:var(--lp-muted);font-size:13px;line-height:20px}
.lp-gallery{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:40px 32px;max-width:1280px}
.lp-color{position:relative;z-index:2;display:inline-flex;height:36px;align-items:center;gap:8px;padding:0 14px 0 6px;border-radius:999px;background:var(--lp-thumb);box-shadow:var(--lp-soft-shadow);color:var(--lp-text);font-size:13px;line-height:20px;font-weight:500;font-variant-numeric:tabular-nums;cursor:pointer}
.lp-color:has(input:focus-visible){outline:2px solid var(--lp-text);outline-offset:2px}
.lp-swatch{flex:none;width:24px;height:24px;border-radius:999px;box-shadow:inset 0 0 0 1px var(--lp-hairline)}
.lp-color input{position:absolute;inset:0;width:100%;height:100%;padding:0;border:0;opacity:0;cursor:pointer}
.lp-prompt{position:relative;width:100%;aspect-ratio:1200/630;display:flex;flex-direction:column;gap:8px;padding:16px 20px;overflow:hidden;container-type:inline-size;background:var(--lp-surface);outline:1px dashed color-mix(in srgb,var(--lp-text),transparent 75%);outline-offset:-1px}
.lp-prompt p{white-space:pre-wrap;color:var(--lp-text);font-size:clamp(11px,2.55cqw,14px);line-height:1.45;overflow-y:auto}
.lp-prompt mark{background:color-mix(in srgb,var(--lp-draft),transparent 75%);border-radius:4px;color:inherit}
.lp-prompt .lp-quiet{align-self:flex-start}
@supports (corner-shape:squircle){.lp-canvas,.lp-pop,.lp-opt{corner-shape:squircle}}
@media (prefers-reduced-motion:reduce){.lp-row,.lp-seg-thumb{transition:none}}
@media (max-width:1180px){.lp-gallery{grid-template-columns:minmax(0,1fr)}}
@media (max-width:900px){.lp{--lp-sidebar:208px}.lp-header,.lp-content{padding-inline:16px}}
@media (max-width:600px){.lp{grid-template-columns:1fr;grid-template-rows:auto minmax(0,1fr)}.lp-sidebar{max-height:36dvh;padding:8px}.lp-canvas{margin:0 8px 8px}}
`;
