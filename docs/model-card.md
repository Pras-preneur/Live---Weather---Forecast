# Model card: hazard risk models (Phase 5)

**Read this first.** These models are trained on **simulated data**, not on observed disaster outcomes. No labelled dataset of floods, heatwaves, cyclones, droughts or landslides ships with this project, and I did not invent one and call it real. What the models do is learn a smooth version of the transparent rules in `ai-service/app/rules.py`, which are anchored to public IMD categories where they exist. The numbers below measure **agreement with those rules on held-out simulated data**, not accuracy in the real world. Every API response carries `model.trainedOn: "synthetic"` and the UI says so.

## What it does
For a place and its forecast, it estimates for each of six hazards (flood, heavy rainfall, cyclone, heatwave, drought, landslide) a level (Low / Moderate / High / Severe), a 0..1 score, a confidence, and the top factors behind it. The level feeds `/checklists?risk=…` so the most relevant checklists come first.

## Inputs (24 features, `app/features.py`)
- **Forecast, next ≤5 days** (Open-Meteo via the Node API): max/mean/apparent temperature, warmest night, heaviest 1-day rain, 3- and 5-day rain totals, highest rain probability, wind and gust maxima.
- **Now**: humidity, pressure.
- **Recent rain, last 30 days** (Open-Meteo past data): antecedent wetness/dryness. If it is unavailable a month-typical value is assumed, the request is flagged `missingInputs`, and confidence drops (drought confidence becomes Low).
- **Place traits** from the seeded locations: coastal, hilly, latitude, indicative hazard tags (these are atlas-style tags, not measured risk).
- **Season**: month as sin/cos.
Out-of-range values are clipped and flagged.

## How it is built
1. `synthetic.py` simulates 24,000 situations across five regimes (calm, wet spell, extreme rain, heat event, cyclone-like wind), so rare severe cases are present.
2. Each situation is labelled by the rules plus Gaussian noise (σ = 0.07) so the model cannot just memorise rule edges.
3. One gradient-boosting classifier per hazard (scikit-learn `HistGradientBoostingClassifier` by default; XGBoost and LightGBM selectable with `ML_ALGORITHM`, if installed) predicts the 4-level class. The probability-weighted score is blended **0.6 × ML + 0.4 × rules** so the rules anchor extremes.
4. If ML and rules disagree by > 0.30 the hazard's confidence is lowered and a note is added.
5. "Factors" come from occlusion: each input is reset to its training median (or 0 for place flags) and the drop in ML score is reported. These are what the Phase 6 explanation may cite.

## Held-out results (20% split, 24,000 rows, scikit-learn)
| Hazard | Accuracy | Macro-F1 | Within one level | Quadratic κ |
|---|---|---|---|---|
| flood | 0.945 | 0.839 | 1.000 | 0.969 |
| heavy rainfall | 0.952 | 0.828 | 1.000 | 0.974 |
| cyclone | 0.981 | 0.799 | 1.000 | 0.934 |
| heatwave | 0.956 | 0.839 | 1.000 | 0.964 |
| drought | 0.892 | 0.796 | 1.000 | 0.953 |
| landslide | 0.969 | 0.804 | 1.000 | 0.967 |

High scores here are expected: the labels come from rules the model can see the inputs of. They say the model reproduces the rules; they say nothing about whether the rules predict real disasters.

## Known limits
- Not validated against real events; do not use for decisions without that.
- A 5-day weather forecast carries little information about **drought** (a slow process) and about **flood** from upstream rivers or dam releases; the model cannot see river levels, terrain slope, soil type, or infrastructure.
- Cyclone risk only reflects wind and pressure at the point, not track forecasts: always follow IMD cyclone bulletins.
- Place hazard tags are coarse and static; district boundaries and elevations are not modelled.
- Rainfall bands follow IMD's 24-hour categories; heat thresholds are simple absolute values, not IMD's regional departure-from-normal criteria.

## How to make it real
Replace `synthetic.generate()` with a loader that returns the same feature columns plus `level_<hazard>` labels built from real records (e.g. NDMA/SDMA event reports, IMD warning archives, EM-DAT, Dartmouth Flood Observatory, India Heat Wave records) matched to the stored `weatherrecords`; keep the pipeline, metrics and API unchanged; evaluate with time-based and region-based splits; report precision/recall for the High+ levels; then set `trainedOn` to `real` or `mixed`.

## Reproduce
```bash
cd ai-service
pip install -r requirements-dev.txt
python -m app.train --rows 24000 --algo sklearn     # writes models/models.joblib + model_meta.json
pytest -q
uvicorn app.main:app --port 8000
```
The service also trains automatically on first start (or if the stored model was built with a different scikit-learn), and the Docker image trains during build.
