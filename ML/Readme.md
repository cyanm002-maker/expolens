# ExoLens — Machine Learning Pipeline (`ML/`)

End-to-end deep learning pipeline for exoplanet transit classification on Kepler Objects of Interest (KOI) phase-folded light curves.

## Directory Structure

```text
ML/
├── .gitignore
├── README.md
├── requirements.txt
├── configs/
│   └── config.yaml
├── notebooks/
│   ├── 01_eda_koi_catalog.ipynb
│   └── 02_visualize_phase_folding.ipynb
├── src/
│   ├── __init__.py
│   ├── data/
│   │   ├── download_data.py
│   │   ├── preprocess.py
│   │   └── dataset.py
│   ├── models/
│   │   ├── cnn_baseline.py
│   │   ├── cnn_transformer.py
│   │   └── gradcam.py
│   ├── train.py
│   ├── evaluate.py
│   └── predict.py
├── artifacts/
│   ├── checkpoints/
│   └── plots/
└── tests/
    └── test_preprocess.py
```

## Setup

```bash
cd ML
python -m venv .venv
# Windows: .venv\Scripts\activate  |  Linux/macOS: source .venv/bin/activate
pip install -r requirements.txt
```

## Quickstart

### 1. Download KOI Catalog & Light Curves

Fetch the Kepler cumulative catalog from the NASA Exoplanet Archive and download light curves via `lightkurve`:

```bash
python -m src.data.download_data --config configs/config.yaml --max-targets 200
```

For quick offline development or CI smoke tests, generate a realistic synthetic dataset (planet transits, eclipsing binaries with secondary eclipses, and noise/non-transiting curves):

```bash
python -m src.data.download_data --config configs/config.yaml --synthetic-demo --max-targets 240
```

### 2. Preprocess Light Curves

Build detrended, phase-folded **global** (2001 bins) and **local** (201 bins) views and save leak-free `kepid`-grouped train/val/test splits:

```bash
python -m src.data.preprocess --config configs/config.yaml
```

### 3. Train Models

Train the dual-branch 1D CNN baseline (`cnn_baseline`) or the hybrid 1D CNN + Transformer encoder (`cnn_transformer`):

```bash
python -m src.train --config configs/config.yaml --model cnn_baseline
python -m src.train --config configs/config.yaml --model cnn_transformer
```

Checkpoints and training curves are saved under `artifacts/checkpoints/` and `artifacts/plots/`.

### 4. Evaluate & Explain with Grad-CAM

Compute classification & calibration metrics (ROC-AUC, PR-AUC, F1, Brier score, ECE) and save ROC/PR/confusion/calibration plots plus 1D Grad-CAM attribution overlays:

```bash
python -m src.evaluate --config configs/config.yaml --checkpoint artifacts/checkpoints/cnn_transformer_best.pt
```

### 5. Run Inference

Predict on a single CSV/NPZ light curve (outputs JSON aligned with the ExoLens frontend contract in `../docs/Frontend.md`):

```bash
python -m src.predict \
  --checkpoint artifacts/checkpoints/cnn_transformer_best.pt \
  --input data/raw/lightcurves/example.csv \
  --period 3.5247 \
  --t0 131.51 \
  --duration-hours 2.8
```

## Tests

```bash
pytest tests/
```
