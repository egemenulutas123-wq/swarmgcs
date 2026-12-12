import asyncio
import json
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Annotated, Literal

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, TypeAdapter, ValidationError

from .simulation import Circle, DT, HEIGHT, Vec, WIDTH, World


class Waypoint(BaseModel):
    type: Literal["waypoint"]
    x: float = Field(ge=20, le=WIDTH-20)
    y: float = Field(ge=20, le=HEIGHT-20)


class Zone(Waypoint):
    type: Literal["zone"]
    radius: float = Field(ge=20, le=150)


class Formation(BaseModel):
    type: Literal["formation"]
    value: Literal["v", "circle"]


class Wind(BaseModel):
    type: Literal["wind"]
    x: float = Field(ge=-25, le=25)
    y: float = Field(ge=-25, le=25)


class Control(BaseModel):
    type: Literal["clear_waypoints", "clear_zones", "pause", "reset"]


command_type = TypeAdapter(Annotated[Waypoint | Zone | Formation | Wind | Control, Field(discriminator="type")])
world = World()
packet = ""


async def run():
    global packet
    loop = asyncio.get_running_loop()
    next_tick = loop.time()
    while True:
        world.step()
        packet = json.dumps(world.snapshot(), separators=(",", ":"))
        next_tick += DT
        now = loop.time()
        if next_tick < now-DT*3:
            next_tick = now
        await asyncio.sleep(max(0, next_tick-now))


@asynccontextmanager
async def lifespan(_app):
    task = asyncio.create_task(run())
    try:
        yield
    finally:
        task.cancel()
        await asyncio.gather(task, return_exceptions=True)


app = FastAPI(title="SwarmGCS", lifespan=lifespan)


@app.get("/health")
async def health():
    return {"ok": True, "tick": world.tick, "hz": 30}


def apply(command):
    global world
    if command.type == "waypoint":
        world.add_waypoint(Vec(command.x,command.y))
    elif command.type == "zone":
        world.add_zone(Circle(Vec(command.x,command.y),command.radius))
    elif command.type == "formation":
        world.formation = command.value
    elif command.type == "wind":
        world.wind = Vec(command.x,command.y)
    elif command.type == "clear_waypoints":
        world.waypoints.clear()
    elif command.type == "clear_zones":
        world.zones.clear()
    elif command.type == "pause":
        world.paused = not world.paused
    elif command.type == "reset":
        world = World()


@app.websocket("/ws")
async def telemetry(ws: WebSocket):
    origin = ws.headers.get("origin")
    if origin and origin not in (f"http://{ws.url.netloc}", f"https://{ws.url.netloc}"):
        await ws.close(code=1008)
        return
    await ws.accept()
    errors = asyncio.Queue(maxsize=12)

    async def transmit():
        while True:
            while not errors.empty():
                await ws.send_json({"type":"error","message":errors.get_nowait()})
            if packet:
                await ws.send_text(packet)
            await asyncio.sleep(DT)

    sender = asyncio.create_task(transmit())
    try:
        while True:
            raw = await ws.receive_text()
            try:
                if len(raw) > 4096:
                    raise ValueError("Komut çok uzun.")
                apply(command_type.validate_json(raw))
            except ValueError as error:
                message = "Geçersiz komut veya sınır dışı değer." if isinstance(error,ValidationError) else str(error)
                if not errors.full():
                    errors.put_nowait(message)
    except WebSocketDisconnect:
        pass
    finally:
        sender.cancel()
        await asyncio.gather(sender, return_exceptions=True)


dist = Path(__file__).resolve().parents[1] / "dist"
if dist.is_dir():
    app.mount("/", StaticFiles(directory=dist, html=True), name="frontend")

