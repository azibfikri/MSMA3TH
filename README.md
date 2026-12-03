# MSMA Tools

Client-side calculators for **MSMA** (Malaysian Stormwater Management Manual) workflows.

🌐 **Live:** [https://msma3th.onrender.com/](https://msma3th.onrender.com/)

## Tools

| Tool | Path | Status |
|------|------|--------|
| **Hub** | `/` | Landing — choose a calculator |
| **Rainfall / Time–Area** | `/rainfall/` | Live — IDF, pattern, losses, hydrograph |
| **Pond Routing** | `/pond/` | Steps 1–3 live — \(t_c\), inflow, outflow / pond % |

## Pond Routing

Matches the Aiza pond-routing workbook:

### Step 1 — \(t_c\)
- Overland: \( t_o = 107 \cdot n \cdot L_o^{1/3} / S_o^{1/5} \) (\(S_o\) in %)
- Channel/stream: \( t_d = n \cdot L / (60 \cdot R^{2/3} \cdot S_d^{1/2}) \)
- Governing \( t_c = \max(t_o + t_d) \) across reaches (pre and post)

### Step 2 — Inflow hydrograph
- Station IDF: \( i = \lambda_K \cdot \mathrm{ARI}^{x} / (d + \theta)^{n} \)
- Rational: \( Q = C \cdot i \cdot A / 360 \)
- PRE peaks at \(d = t_c\); POST at \(1\)–\(5\,t_c\) (by ARI)
- Triangular / trapezoidal modified-rational inflow plot (click a POST row)

### Step 3 — Outflow limits & pond area
- **3a** \(Q_{\mathrm{allow}} < Q_{\mathrm{pre},20}\)
- **3b** 100-yr post/pre ratio + land use → Table 2.11-style pond area % guidance; actual % from pond m² / catchment

Defaults: station `3116004`, Aiza IDF coeffs. Saves in `localStorage`.

## Structure

```
.
├── index.html          # Hub landing
├── style.css           # Shared styles
├── rainfall/
│   ├── index.html      # Time–Area calculator
│   ├── app.js
│   └── flags/
└── pond/
    ├── index.html      # Pond routing Step 1
    └── pond.js
```

Plain HTML/CSS/JS — no backend.
