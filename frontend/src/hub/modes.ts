export type ModeId = "bottleneck" | "womm" | "chaos";

export const MODES: { id: ModeId; name: string; kind: string; pitch: string; color: string; path: string }[] = [
  { id: "bottleneck", name: "The Great Bottleneck", kind: "Branching saga", color: "#ffb547", path: "/bottleneck",
    pitch: "Every choice speeds something up and chokes something else. Three acts, three bosses, and at the end the Big Bottleneck itself." },
  { id: "womm", name: "Works On My Machine", kind: "Deployment mysteries", color: "#ffd84d", path: "/womm",
    pitch: "The code is fine. It always is. Find what's different about production and fix that instead." },
  { id: "chaos", name: "Chaos Monkey Inc.", kind: "Datacenter tycoon", color: "#3fe0c5", path: "/chaos",
    pitch: "Grow from a garage server to the edge of the internet, through six eras. Keep legacy alive, migrate it safely, and survive the monkey." },
];
