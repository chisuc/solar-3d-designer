# Solar 3D Designer — Phase 1

Prototype for rapid rooftop/site massing and solar-layout preparation.

## Phase 1 scope
- Parametric building envelope: length, width, wall height.
- Roof presets: flat, mono-pitch, gable, hip (conceptual massing).
- Three.js viewport: orbit, pan, zoom, grid, axes, reset camera.
- Hybrid survey workflow: manual dimensions plus upload/reference preview of site photos.
- Save/load a local JSON project file.
- FastAPI backend with health endpoint and a simple project-validation endpoint.

## Not included yet
- AI extraction of dimensions/roof geometry from photos.
- Automatic PV optimization, shading simulation, rail/Z-bracket layout.
- Structural engineering checks or bill of materials.
- Production authentication/database.

## Run locally

### Backend
```bash
cd backend
python -m venv .venv
# Windows:
.venv\\Scripts\\activate
# macOS/Linux:
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload
```
Open http://127.0.0.1:8000

### Frontend only
You can also open `frontend/index.html` in a browser, but some browsers restrict module imports from `file://`.
Recommended: run the backend above, which serves the frontend.

## Deploy on Render
Create a new Web Service connected to this repository:
- Root Directory: `backend`
- Build Command: `pip install -r requirements.txt`
- Start Command: `uvicorn app.main:app --host 0.0.0.0 --port $PORT`

No environment variables are required for this prototype.

## Important engineering note
The 3D model is for concept/layout visualization only. It does not verify roof capacity, wind uplift, fasteners, purlins, steel member sizes, deflection, or structural safety. Those checks must be designed and approved by a qualified engineer using actual site measurements and applicable standards.
