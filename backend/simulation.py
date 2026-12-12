from dataclasses import dataclass
from math import atan2, cos, hypot, pi, sin
from statistics import median

WIDTH, HEIGHT = 1000, 640
DT = 1 / 30
CLEARANCE = 14
CRITICAL = 19
COUNT = 12


@dataclass(frozen=True, slots=True)
class Vec:
    x: float
    y: float

    def __add__(self, other):
        return Vec(self.x + other.x, self.y + other.y)

    def __sub__(self, other):
        return Vec(self.x - other.x, self.y - other.y)

    def __mul__(self, scale):
        return Vec(self.x * scale, self.y * scale)

    def dot(self, other):
        return self.x * other.x + self.y * other.y

    def length(self):
        return hypot(self.x, self.y)

    def unit(self):
        length = self.length()
        return self * (1 / length) if length else ZERO

    def limited(self, maximum):
        length = self.length()
        return self * (maximum / length) if length > maximum else self

    def left(self):
        return Vec(-self.y, self.x)

    def json(self):
        return [round(self.x, 2), round(self.y, 2)]


ZERO = Vec(0, 0)
BASE = Vec(150, 471)


@dataclass(frozen=True, slots=True)
class Circle:
    center: Vec
    radius: float

    def json(self):
        return {"center": self.center.json(), "radius": self.radius}


@dataclass(slots=True)
class Drone:
    id: int
    p: Vec
    pad: Vec
    v: Vec = ZERO
    heading: float = 0
    battery: float = 100
    status: str = "mission"
    distance: float = 0


def segment_distance(start, end):
    """Closest distance to the origin along a segment, including endpoints."""
    delta = end - start
    squared = delta.dot(delta)
    t = max(0., min(1., -start.dot(delta) / squared)) if squared else 0.
    return (start + delta * t).length()


class World:
    def __init__(self):
        self.tick = 0
        self.paused = False
        self.formation = "v"
        self.wind = Vec(3, -1)
        self.axis = Vec(1, -.28).unit()
        self.waypoints = [Vec(845, 179)]
        self.zones = [Circle(Vec(701, 456), 61)]
        self.obstacles = [Circle(Vec(459, 390), 65), Circle(Vec(651, 224), 48), Circle(Vec(335, 155), 40)]
        self.drones = [
            Drone(i+1, Vec(309, 385) + self.offset(i), BASE + Vec((i % 4 - 1.5)*28, (i // 4 - 1)*28),
                  battery=94-i*2.4 if i != 8 else 22)
            for i in range(COUNT)
        ]

    def offset(self, i):
        if self.formation == "circle":
            angle = i * 2 * pi / COUNT
            return self.axis * (cos(angle)*68) + self.axis.left() * (sin(angle)*68)
        rank = (i+1)//2
        return self.axis * (-(rank-2.5)*24) + self.axis.left() * ((1 if i%2 else -1)*rank*17)

    def barriers(self):
        return self.obstacles + self.zones

    def add_waypoint(self, point):
        if len(self.waypoints) >= 12:
            raise ValueError("En fazla 12 waypoint eklenebilir.")
        if any((point-c.center).length() < c.radius+24 for c in self.barriers()):
            raise ValueError("Waypoint engellerin ve yasak bölgelerin dışında olmalı.")
        if not self.waypoints:
            self.axis = (point-BASE).unit() if point != BASE else self.axis
        self.waypoints.append(point)

    def add_zone(self, circle):
        p, radius = circle.center, circle.radius
        if len(self.zones) >= 12:
            raise ValueError("En fazla 12 yasak bölge eklenebilir.")
        if not (radius <= p.x <= WIDTH-radius and radius <= p.y <= HEIGHT-radius):
            raise ValueError("Bölge harita sınırları içinde kalmalı.")
        if (p-BASE).length() < radius+78 or any((p-d.p).length() < radius+20 for d in self.drones):
            raise ValueError("Bölge üsse veya bir drone’a çok yakın.")
        if any((p-w).length() < radius+24 for w in self.waypoints):
            raise ValueError("Bölge bir waypoint’e çok yakın.")
        if any((p-c.center).length() < radius+c.radius+24 for c in self.barriers()):
            raise ValueError("Bölgeler arasında geçiş boşluğu bırak.")
        self.zones.append(circle)

    def desired(self, drone, i, center, goal, barriers):
        if drone.status in ("charging","depleted"):
            return ZERO
        mission = drone.status == "mission"
        slot = ZERO if not mission else self.offset(i)
        target = goal + slot if mission else drone.pad
        target = Vec(min(WIDTH-25,max(25,target.x)), min(HEIGHT-25,max(25,target.y)))
        direct = target-drone.p
        speed = min(48 if mission else 56, direct.length()*1.5)
        result = direct.unit()*speed
        if mission:
            peers = [d for d in self.drones if d is not drone and d.status == "mission" and (d.p-drone.p).length() < 114]
            if peers:
                align = Vec(sum(p.v.x for p in peers),sum(p.v.y for p in peers))*(1/len(peers))
                result = result + (align-drone.v)*.10
            result = result + (center+slot-drone.p).limited(100)*.10
        for other in self.drones:
            if other is drone:
                continue
            away = drone.p-other.p
            distance = away.length()
            if 0 < distance < 42:
                result = result + away.unit()*((42-distance)*2.1)
                if distance < 24 and (drone.v-other.v).dot(away) < 0:
                    result = result + away.unit().left()*(24-distance)*1.7

        for circle in barriers:
            away = drone.p-circle.center
            margin = away.length()-circle.radius
            if margin < 75:
                radial = away.unit()
                result = result + radial*(max(0, 52-margin)*2.3)
                toward = target-circle.center
                if segment_distance(away,toward) < circle.radius+29 and margin < 68:
                    tangent = radial.left()
                    side = 1 if tangent.dot(toward) >= 0 else -1
                    result = result + tangent*(side*max(12,83-margin))
        return result.limited(64)

    def step(self):
        if self.paused:
            return
        self.tick += 1
        for d in self.drones:
            reserve = max(CRITICAL, 4 + (d.p-d.pad).length()/42 * (.23+.017*(56+self.wind.length())))
            if d.status == "mission" and d.battery <= reserve:
                d.status = "return"
        mission = [d for d in self.drones if d.status == "mission"]
        center = Vec(sum(d.p.x for d in mission)/len(mission),sum(d.p.y for d in mission)/len(mission)) if mission else BASE
        goal = self.waypoints[0] if self.waypoints else center
        if len(self.waypoints) > 1 and mission and median((d.p-goal).length() for d in mission) < 85:
            reached = self.waypoints.pop(0)
            goal = self.waypoints[0]
            if goal != reached:
                self.axis = (goal-reached).unit()
        barriers = self.barriers()
        ends = []
        for i, d in enumerate(self.drones):
            if d.status in ("charging","depleted"):
                ends.append(d.p)
                continue
            velocity = self.desired(d,i,center,goal,barriers)
            # Air-relative velocity compensates for most wind; the residual advects the drone.
            velocity = velocity + self.wind*.24
            if d.status == "return" and (d.p-d.pad).length() < 8:
                velocity = (d.pad-d.p)*5
            velocity = d.v + (velocity-d.v).limited(115*DT)
            nxt = d.p+velocity*DT
            nxt = Vec(min(WIDTH-10,max(10,nxt.x)),min(HEIGHT-10,max(10,nxt.y)))
            if any(segment_distance(d.p-c.center,nxt-c.center) < c.radius+8 for c in barriers):
                nxt = d.p
            ends.append(nxt)
        self.prevent_collisions(ends)
        for d, nxt in zip(self.drones,ends):
            if d.status == "depleted":
                continue
            if d.status == "charging":
                d.battery = min(100., d.battery+11*DT)
                if d.battery >= 95:
                    d.status = "mission"
                continue
            if d.status == "return" and (nxt-d.pad).length() < 2 and (nxt-d.p).length()/DT < 15:
                d.status, d.v = "charging", ZERO
                d.distance += (nxt-d.p).length()
                d.p = nxt
                continue
            d.v = (nxt-d.p)*(1/DT)
            speed = d.v.length()
            if speed > .15:
                d.heading = atan2(d.v.y,d.v.x)
            d.distance += speed*DT
            d.p = nxt
            effort = (d.v-self.wind).length()
            d.battery = max(0.,d.battery-(.23+effort*.017)*DT)
            if d.battery == 0:
                d.status, d.v = "depleted", ZERO

    def prevent_collisions(self, ends):
        """Reject conflicting swept paths, repeating to account for newly stopped drones."""
        while True:
            blocked = set()
            for i, a in enumerate(self.drones):
                for j in range(i+1,len(self.drones)):
                    b = self.drones[j]
                    if ends[i] == a.p and ends[j] == b.p:
                        continue
                    if segment_distance(a.p-b.p,ends[i]-ends[j]) < CLEARANCE:
                        blocked.update((i,j))
            if not blocked:
                return
            for i in blocked:
                ends[i] = self.drones[i].p

    def snapshot(self):
        return {"type":"snapshot","tick":self.tick,"paused":self.paused,"formation":self.formation,
                "wind":self.wind.json(),"base":BASE.json(),"waypoints":[p.json() for p in self.waypoints],
                "zones":[c.json() for c in self.zones],"obstacles":[c.json() for c in self.obstacles],
                "drones":[{"id":d.id,"position":d.p.json(),"velocity":d.v.json(),
                           "heading":round(d.heading,4),"battery":round(d.battery,1),
                           "status":d.status,"distance":round(d.distance,1),"speed":round(d.v.length(),1)}
                          for d in self.drones]}



