[Türkçe](README.md) / **English**

# SwarmGCS

[![Live demo · Render](https://img.shields.io/badge/Live%20demo-Render-5736b2?style=for-the-badge&logo=render&logoColor=white)](https://swarmgcs.onrender.com) · [Project portfolio ↗](https://egemen-portfoy.vercel.app/en/)

Every push to `main` deploys automatically to the existing live demo on Render.

**12 drones · 30 Hz physics · Live WebSocket telemetry**

SwarmGCS is a browser-based ground control station for experimenting with autonomous swarm behavior on a synthetic map. Assign waypoints, draw no-fly zones, change formation, and inspect each drone’s telemetry.

![SwarmGCS desktop map and selected drone telemetry](docs/screenshots/desktop.png)

## Why we built it

We wanted to see how formation rules, obstacle avoidance, wind, and battery constraints interact. A formation can spread out to pass an obstacle, then regroup. A drone that runs low on battery can return to base, recharge, and rejoin the mission.

| Control | What it does |
| --- | --- |
| **Waypoint** | Click the map to add a target to the mission queue. |
| **No-fly zone** | Drag outward from a center point to draw a circular restricted area. |
| **Formation and wind** | Switch between V and circle formations and set X/Y wind from −25 to +25 m/s. |
| **Drone telemetry** | Select a drone on the map or in the fleet list to inspect its state and speed/distance history. |

## How it works

- **Python** runs the 30 Hz simulation. Boids rules handle separation, alignment, and cohesion. Waypoints and formation offsets set each drone’s target.
- **Collision and battery rules** check the full movement segment against other drones and obstacles. Low charge or the estimated return reserve triggers a return to the drone’s charging pad. It rejoins at 95% battery.
- **FastAPI and WebSocket** validate commands and stream telemetry through `/ws`. The [health endpoint](https://swarmgcs.onrender.com/health) reports the target rate and current simulation tick.
- **React, TypeScript, Vite, and Canvas 2D** provide controls, the live map, flight trails, and the speed/distance chart.

The free Render service can sleep when idle, so the first visit may take a moment. Visitors share the demo’s simulation state.

## Run locally

Use Python 3.12, Node.js 22.12+, and npm.

~~~sh
git clone https://github.com/egemenulutas123-wq/swarmgcs.git
cd swarmgcs
~~~

**Windows PowerShell**

~~~powershell
python -m venv .venv
.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
npm.cmd ci
~~~

**macOS and Linux**

~~~sh
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
npm ci
~~~

Run `npm start` and open [127.0.0.1:8000](http://127.0.0.1:8000). Uvicorn serves the built React app, API, and WebSocket on one address. On Windows, use `npm.cmd start` if PowerShell blocks the npm script.

## Verification

~~~sh
python -m pytest -q
npm run build
~~~

Eight physics tests cover collisions, obstacles, battery and charging, and the simulation clock. A Chrome smoke test covered telemetry for 12 drones, selection, formations, waypoints, no-fly zones, wind, and pause/resume.

## Repository layout

~~~text
backend/
├── app.py              # FastAPI, WebSocket, and 30 Hz loop
└── simulation.py       # Swarm physics, collision, and energy model
src/
├── main.tsx            # React ground control station
├── map.ts              # Canvas map and telemetry chart
└── style.css           # Responsive UI
tests/test_simulation.py
docs/screenshots/
Dockerfile             # Frontend build and Python runtime
render.yaml            # Render service configuration
~~~

## Mobile view

<img src="docs/screenshots/mobile.png" alt="SwarmGCS mobile layout, flight map, and fleet list" width="390">
