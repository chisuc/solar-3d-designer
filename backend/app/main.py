from pathlib import Path

from fastapi import FastAPI
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, model_validator

APP_DIR = Path(__file__).resolve().parent
FRONTEND_DIR = APP_DIR.parent.parent / "frontend"

app = FastAPI(title="Solar 3D Designer API", version="0.1.0")
app.mount("/assets", StaticFiles(directory=FRONTEND_DIR), name="assets")


class BuildingModel(BaseModel):
    name: str = "Công trình mới"
    length_m: float = Field(20, gt=1, le=300)
    width_m: float = Field(10, gt=1, le=200)
    wall_height_m: float = Field(4, gt=1, le=100)
    roof_type: str = "gable"
    roof_pitch_deg: float = Field(10, ge=0, le=45)

    @model_validator(mode="after")
    def validate_roof(self):
        allowed = {"flat", "mono", "gable", "hip"}
        if self.roof_type not in allowed:
            raise ValueError(f"roof_type must be one of {sorted(allowed)}")
        return self


@app.get("/api/health")
def health():
    return {"status": "ok", "app": "Solar 3D Designer", "version": "0.1.0"}


@app.post("/api/validate-model")
def validate_model(model: BuildingModel):
    return {
        "valid": True,
        "model": model.model_dump(),
        "roof_area_plan_m2": round(model.length_m * model.width_m, 2),
        "note": "Conceptual geometry only; not a structural approval.",
    }


@app.get("/")
def index():
    return FileResponse(FRONTEND_DIR / "index.html")
