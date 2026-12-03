# MSMA Tools

Client-side calculators for **MSMA** (Malaysian Stormwater Management Manual) workflows.

🌐 **Live:** [https://msma3th.onrender.com/](https://msma3th.onrender.com/)

## Tools

| Tool | Path | Status |
|------|------|--------|
| **Hub** | `/` | Landing — choose a calculator |
| **Rainfall / Time–Area** | `/rainfall/` | Live — IDF, pattern, losses, hydrograph |
| **Pond Routing** | `/pond/` | Steps 1–8 live — full detention workflow |

## Pond Routing

Matches the Aiza pond-routing workbook:

1. **t<sub>c</sub>** — overland + channel, pre/post
2. **Inflow** — IDF + Rational peaks and modified-rational hydrograph
3. **Outflow** — Q<sub>allow</sub> vs Q<sub>pre,20</sub>; pond area % (Table 2.11-style)
4. **Volume** — preliminary storage by storm duration
5. **Grading** — LSD + stage→area plan
6. **Stage–storage** — trapezoidal S(h) curve
7. **Outlet** — weir/orifice rating + storage indicator
8. **Route** — storage-indication routing (1 min steps)

Defaults: station `3116004`, Aiza example. Saves in `localStorage`.

## Structure

```
.
├── index.html          # Hub landing
├── style.css           # Shared styles
├── rainfall/
│   ├── index.html
│   ├── app.js
│   └── flags/
└── pond/
    ├── index.html
    └── pond.js
```

Plain HTML/CSS/JS — no backend.
