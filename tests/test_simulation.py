from itertools import combinations

import pytest

from backend.simulation import BASE, CLEARANCE, COUNT, CRITICAL, DT, Circle, Vec, World, segment_distance


def test_swept_distance_catches_crossing():
    assert segment_distance(Vec(-10,0),Vec(10,0)) == 0
    assert segment_distance(Vec(-5,4),Vec(5,4)) == 4


def test_head_on_swept_paths_are_rejected():
    world = World()
    world.drones = world.drones[:2]
    a,b = world.drones
    a.p,b.p = Vec(30,40),Vec(50,40)
    ends = [b.p,a.p]
    world.prevent_collisions(ends)
    assert ends == [a.p,b.p]


@pytest.mark.parametrize("formation",["v","circle"])
def test_swarm_invariants_at_30hz(formation):
    world = World()
    world.formation = formation
    world.wind = Vec(20,-15)
    previous = [d.p for d in world.drones]
    for _ in range(int(24/DT)):
        world.step()
        for d in world.drones:
            assert 0 <= d.battery <= 100
            assert d.v.length() < 77
            for circle in world.barriers():
                assert segment_distance(previous[d.id-1]-circle.center,d.p-circle.center) >= circle.radius+8-1e-8
        for a,b in combinations(world.drones,2):
            start = previous[a.id-1]-previous[b.id-1]
            assert segment_distance(start,a.p-b.p) >= CLEARANCE-1e-8
        previous = [d.p for d in world.drones]
    assert len(world.drones) == COUNT
    assert max(d.distance for d in world.drones) > 370
    assert min((d.p-world.waypoints[0]).length() for d in world.drones) < 100


def test_low_battery_returns_charges_and_rejoins():
    world = World()
    drone = world.drones[0]
    drone.p = drone.pad + Vec(0,-55)
    drone.battery = CRITICAL-1
    world.step()
    assert drone.status == "return"
    for _ in range(1500):
        world.step()
        if drone.status == "charging":
            break
    assert drone.status == "charging"
    assert (drone.p-drone.pad).length() < 2
    charged = drone.battery
    for _ in range(40):
        world.step()
    assert drone.battery > charged
    for _ in range(600):
        world.step()
        if drone.status == "mission":
            break
    assert drone.status == "mission"
    assert drone.battery >= 95


def test_zone_safety_and_waypoint_queue():
    world = World()
    with pytest.raises(ValueError):
        world.add_zone(Circle(BASE,35))
    world.add_zone(Circle(Vec(897,522),45))
    with pytest.raises(ValueError):
        world.add_waypoint(Vec(897,522))
    world.waypoints.clear()
    world.add_waypoint(Vec(906,93))
    world.add_waypoint(Vec(884,342))
    assert len(world.waypoints) == 2


def test_pause_stops_simulation_clock():
    world = World()
    world.paused = True
    before = world.snapshot()
    world.step()
    assert world.snapshot() == before


def test_exhausted_drone_stops_when_reserve_is_insufficient():
    world = World()
    drone = world.drones[0]
    drone.battery = 0
    world.step()
    assert drone.status == "depleted"
    stopped = drone.p
    world.step()
    assert drone.p == stopped
    assert drone.v == Vec(0, 0)
