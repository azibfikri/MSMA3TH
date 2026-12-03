# MSMA Tools

Client-side calculators for **MSMA** (Malaysian Stormwater Management Manual) workflows.

🌐 **Live:** [https://msma3th.onrender.com/](https://msma3th.onrender.com/)

## Tools

| Tool | Path | Status |
|------|------|--------|
| **Hub** | `/` | Landing — choose a calculator |
| **Rainfall / Time–Area** | `/rainfall/` | Live — IDF, pattern, losses, hydrograph |
| **Pond Routing** | `/pond/` | Step 1 live — pre/post \(t_c\) from overland + channel |

## Pond Routing Step 1

Matches the Aiza pond-routing workbook:

- Overland travel time: \( t_o = 107 \cdot n \cdot L_o^{1/3} / S_o^{1/5} \) (\(S_o\) in %)
- Channel/stream: \( t_d = n \cdot L / (60 \cdot R^{2/3} \cdot S_d^{1/2}) \)
- Governing \( t_c = \max(t_o + t_d) \) across reaches (pre and post)

Example reaches load from the workbook; values save in `localStorage` for later steps.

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
