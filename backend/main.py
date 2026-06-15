import pandas as pd
from fastapi import FastAPI, Query
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from fastapi.middleware.cors import CORSMiddleware

app = FastAPI(title="MetroPT-3 API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

try:
    df = pd.read_csv("backend/processed_metropt3.csv")
    df['timestamp'] = pd.to_datetime(df['timestamp'])
    df['Anomalia'] = df['Anomalia'].astype(bool)
except FileNotFoundError:
    df = pd.DataFrame()

columns = [col for col in df.columns if col not in ['timestamp', 'Cluster', 'Anomalia', 'Unnamed: 0']]

app.mount("/frontend", StaticFiles(directory="frontend"), name="frontend")

from fastapi.responses import HTMLResponse

@app.get("/")
def read_index():
    with open("frontend/index.html", "r", encoding="utf-8") as f:
        html = f.read()
    return HTMLResponse(content=html, headers={
        "Cache-Control": "no-cache, no-store, must-revalidate",
        "Pragma": "no-cache",
        "Expires": "0"
    })

@app.get("/api/meta")
def get_meta():
    if df.empty:
        return {}
    return {
        "min_date": df['timestamp'].min().strftime('%Y-%m-%d'),
        "max_date": df['timestamp'].max().strftime('%Y-%m-%d'),
        "columns": columns
    }

@app.get("/api/dashboard")
def get_dashboard_data(start: str = Query(...), end: str = Query(...)):
    if df.empty:
        return {}
    
    mask = (df['timestamp'] >= start) & (df['timestamp'] <= end + ' 23:59:59')
    filtered = df.loc[mask]
    
    normal_df = filtered[~filtered['Anomalia']]
    anomaly_df = filtered[filtered['Anomalia']]
    
    corr_features = columns.copy()
    if 'Anomalia' in filtered.columns:
        corr_features.append('Anomalia')
    
    # fillna(0) previne que variáveis constantes (ex: Oil_level = 1 o tempo todo) gerem NaN e quebrem o Heatmap
    corr_df = filtered[corr_features].corr().fillna(0)
    corr_matrix = corr_df.to_dict()
    
    def df_to_dict(d):
        res = {c: d[c].tolist() for c in columns}
        res['time'] = d['timestamp'].dt.strftime('%Y-%m-%d %H:%M:%S').tolist()
        return res

    anomalies_count = len(anomaly_df)
    total_count = len(filtered)
    
    return {
        "metrics": {
            "total_points": total_count,
            "anomalies": anomalies_count,
            "risk_rate": round((anomalies_count / total_count) * 100, 2) if total_count > 0 else 0
        },
        "data": {
            "normal": df_to_dict(normal_df),
            "anomaly": df_to_dict(anomaly_df)
        },
        "correlation": corr_matrix,
        "corr_columns": columns + ['Anomalia']
    }
