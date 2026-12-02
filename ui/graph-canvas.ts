export interface StarNode {
  id: string;
  label: string;
  kind: "domain" | "note" | "fact" | "task" | "agent";
  domain?: string;
  weight: number;
  recordId?: string;
  subtitle?: string;
}

export interface StarEdge {
  source: string;
  target: string;
  relation: "domain" | "wikilink" | "anchor" | "agent";
}

interface SimNode extends StarNode {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
}

const NODE_COLORS: Record<StarNode["kind"], string> = {
  domain: "#0f766e",
  note: "#10b981",
  fact: "#4f46e5",
  task: "#d97706",
  agent: "#9333ea",
};

/**
 * Zero-dependency HTML5 Canvas Force-Directed Knowledge Star-Graph
 * with pan, wheel zoom, node dragging, 1-hop neighborhood spotlight, and click inspection.
 */
export class StarGraphController {
  private nodes: SimNode[] = [];
  private edges: StarEdge[] = [];
  private neighbors = new Map<string, Set<string>>();
  private hoveredId: string | null = null;
  private selectedId: string | null = null;
  private draggedNode: SimNode | null = null;
  private isPanning = false;
  private panStartX = 0;
  private panStartY = 0;
  private offsetX = 0;
  private offsetY = 0;
  private scale = 1;
  private rafId = 0;
  private cooling = 1.0;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    data: { nodes: StarNode[]; edges: StarEdge[] },
    private readonly onSelectNode: (node: StarNode | null) => void,
  ) {
    this.initGraph(data.nodes, data.edges);
    this.bindEvents();
    this.resize();
    this.startLoop();
  }

  private initGraph(rawNodes: StarNode[], rawEdges: StarEdge[]) {
    const count = Math.max(1, rawNodes.length);
    this.nodes = rawNodes.map((n, idx) => {
      const angle = (idx / count) * Math.PI * 2;
      const ring = n.kind === "domain" ? 95 : 190 + (idx % 5) * 28;
      const radius =
        n.kind === "domain"
          ? 12
          : n.kind === "agent"
            ? 9.5
            : Math.min(10, 5.5 + n.weight * 1.3);
      return {
        ...n,
        x: Math.cos(angle) * ring,
        y: Math.sin(angle) * ring,
        vx: 0,
        vy: 0,
        radius,
      };
    });

    const validIds = new Set(this.nodes.map((n) => n.id));
    this.edges = rawEdges.filter((e) => validIds.has(e.source) && validIds.has(e.target));
    this.neighbors.clear();
    for (const n of this.nodes) this.neighbors.set(n.id, new Set([n.id]));
    for (const e of this.edges) {
      this.neighbors.get(e.source)?.add(e.target);
      this.neighbors.get(e.target)?.add(e.source);
    }
    this.cooling = 1.0;
  }

  resetView() {
    this.offsetX = 0;
    this.offsetY = 0;
    this.scale = 1;
    this.cooling = Math.max(this.cooling, 0.35);
  }

  destroy() {
    cancelAnimationFrame(this.rafId);
  }

  private resize() {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(320, Math.floor(rect.width));
    const h = Math.max(360, Math.floor(rect.height));
    if (this.canvas.width !== w * dpr || this.canvas.height !== h * dpr) {
      this.canvas.width = w * dpr;
      this.canvas.height = h * dpr;
    }
  }

  private screenToWorld(clientX: number, clientY: number) {
    const rect = this.canvas.getBoundingClientRect();
    const cx = rect.width / 2 + this.offsetX;
    const cy = rect.height / 2 + this.offsetY;
    return {
      x: (clientX - rect.left - cx) / this.scale,
      y: (clientY - rect.top - cy) / this.scale,
    };
  }

  private hitTest(wx: number, wy: number): SimNode | null {
    for (let i = this.nodes.length - 1; i >= 0; i--) {
      const n = this.nodes[i];
      const dx = wx - n.x;
      const dy = wy - n.y;
      const r = n.radius + 5 / this.scale;
      if (dx * dx + dy * dy <= r * r) return n;
    }
    return null;
  }

  private bindEvents() {
    this.canvas.addEventListener("mousedown", (e) => {
      const pt = this.screenToWorld(e.clientX, e.clientY);
      const hit = this.hitTest(pt.x, pt.y);
      if (hit) {
        this.draggedNode = hit;
        this.selectedId = hit.id;
        this.cooling = Math.max(this.cooling, 0.3);
        this.onSelectNode(hit);
      } else {
        this.isPanning = true;
        this.panStartX = e.clientX - this.offsetX;
        this.panStartY = e.clientY - this.offsetY;
      }
    });

    window.addEventListener("mousemove", (e) => {
      if (this.draggedNode) {
        const pt = this.screenToWorld(e.clientX, e.clientY);
        this.draggedNode.x = pt.x;
        this.draggedNode.y = pt.y;
        this.draggedNode.vx = 0;
        this.draggedNode.vy = 0;
        this.cooling = Math.max(this.cooling, 0.2);
        return;
      }
      if (this.isPanning) {
        this.offsetX = e.clientX - this.panStartX;
        this.offsetY = e.clientY - this.panStartY;
        return;
      }
      const rect = this.canvas.getBoundingClientRect();
      if (
        e.clientX >= rect.left &&
        e.clientX <= rect.right &&
        e.clientY >= rect.top &&
        e.clientY <= rect.bottom
      ) {
        const pt = this.screenToWorld(e.clientX, e.clientY);
        const hit = this.hitTest(pt.x, pt.y);
        this.hoveredId = hit?.id ?? null;
        this.canvas.style.cursor = hit ? "pointer" : "grab";
      }
    });

    window.addEventListener("mouseup", () => {
      this.draggedNode = null;
      this.isPanning = false;
    });

    this.canvas.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.12 : 0.89;
        this.scale = Math.max(0.35, Math.min(2.8, this.scale * factor));
      },
      { passive: false },
    );
  }

  private stepPhysics() {
    if (this.cooling < 0.004) return;
    const byId = new Map(this.nodes.map((n) => [n.id, n]));

    // Repulsion
    for (let i = 0; i < this.nodes.length; i++) {
      const a = this.nodes[i];
      for (let j = i + 1; j < this.nodes.length; j++) {
        const b = this.nodes[j];
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        const distSq = Math.max(64, dx * dx + dy * dy);
        const force = (1650 * this.cooling) / distSq;
        const dist = Math.sqrt(distSq);
        dx /= dist;
        dy /= dist;
        a.vx -= dx * force;
        a.vy -= dy * force;
        b.vx += dx * force;
        b.vy += dy * force;
      }
    }

    // Spring attraction
    for (const edge of this.edges) {
      const s = byId.get(edge.source);
      const t = byId.get(edge.target);
      if (!s || !t) continue;
      const dx = t.x - s.x;
      const dy = t.y - s.y;
      const dist = Math.max(1, Math.sqrt(dx * dx + dy * dy));
      const ideal = edge.relation === "wikilink" ? 75 : edge.relation === "anchor" ? 85 : 105;
      const k = edge.relation === "wikilink" ? 0.045 : 0.025;
      const f = (dist - ideal) * k * this.cooling;
      const fx = (dx / dist) * f;
      const fy = (dy / dist) * f;
      s.vx += fx;
      s.vy += fy;
      t.vx -= fx;
      t.vy -= fy;
    }

    // Center gravity + integrate
    for (const n of this.nodes) {
      if (n === this.draggedNode) continue;
      n.vx -= n.x * 0.004 * this.cooling;
      n.vy -= n.y * 0.004 * this.cooling;
      n.vx *= 0.82;
      n.vy *= 0.82;
      n.x += n.vx;
      n.y += n.vy;
    }

    this.cooling *= 0.986;
  }

  private draw() {
    this.resize();
    const ctx = this.canvas.getContext("2d");
    if (!ctx) return;
    const dpr = window.devicePixelRatio || 1;
    const w = this.canvas.width / dpr;
    const h = this.canvas.height / dpr;

    const isDark = document.documentElement.dataset.theme === "dark" ||
      getComputedStyle(document.body).backgroundColor.match(/\d+/g)?.reduce((s, v) => s + Number(v), 0)! < 380;

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, w, h);

    // Subtle dot grid background
    ctx.fillStyle = isDark ? "rgba(148,163,184,0.12)" : "rgba(100,116,139,0.14)";
    const step = 26;
    for (let gx = (this.offsetX % step + step) % step; gx < w; gx += step) {
      for (let gy = (this.offsetY % step + step) % step; gy < h; gy += step) {
        ctx.fillRect(gx, gy, 1.2, 1.2);
      }
    }

    ctx.translate(w / 2 + this.offsetX, h / 2 + this.offsetY);
    ctx.scale(this.scale, this.scale);

    const focusId = this.hoveredId || this.selectedId;
    const activeSet = focusId ? this.neighbors.get(focusId) : null;
    const byId = new Map(this.nodes.map((n) => [n.id, n]));

    // Draw edges
    for (const e of this.edges) {
      const s = byId.get(e.source);
      const t = byId.get(e.target);
      if (!s || !t) continue;
      const highlighted = focusId && (e.source === focusId || e.target === focusId);
      const dimmed = activeSet && !highlighted;

      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(t.x, t.y);
      if (highlighted) {
        ctx.strokeStyle = e.relation === "wikilink" ? "#6366f1" : "#14b8a6";
        ctx.lineWidth = 2 / this.scale;
      } else {
        ctx.strokeStyle = isDark
          ? `rgba(148,163,184,${dimmed ? 0.08 : 0.24})`
          : `rgba(100,116,139,${dimmed ? 0.09 : 0.24})`;
        ctx.lineWidth = 1 / this.scale;
      }
      ctx.stroke();
    }

    // Draw nodes
    for (const n of this.nodes) {
      const dimmed = activeSet && !activeSet.has(n.id);
      const isFocus = n.id === focusId;
      const color = NODE_COLORS[n.kind] || "#0f766e";

      ctx.save();
      ctx.globalAlpha = dimmed ? 0.22 : 1;

      if (isFocus) {
        ctx.beginPath();
        ctx.arc(n.x, n.y, n.radius + 5, 0, Math.PI * 2);
        ctx.fillStyle = `${color}33`;
        ctx.fill();
      }

      ctx.beginPath();
      if (n.kind === "task") {
        // Diamond shape for tasks
        const r = n.radius + 1;
        ctx.moveTo(n.x, n.y - r);
        ctx.lineTo(n.x + r, n.y);
        ctx.lineTo(n.x, n.y + r);
        ctx.lineTo(n.x - r, n.y);
        ctx.closePath();
      } else {
        ctx.arc(n.x, n.y, n.radius, 0, Math.PI * 2);
      }
      ctx.fillStyle = color;
      ctx.fill();
      ctx.lineWidth = 1.5 / this.scale;
      ctx.strokeStyle = isDark ? "#0f172a" : "#ffffff";
      ctx.stroke();

      // Label on domains, agents, focused nodes, or zoomed in
      if (n.kind === "domain" || n.kind === "agent" || isFocus || this.scale >= 1.15) {
        ctx.font = `${n.kind === "domain" ? "600 11.5px" : "500 10.5px"} system-ui, sans-serif`;
        ctx.fillStyle = isDark ? "#e2e8f0" : "#1e293b";
        ctx.textAlign = "center";
        ctx.fillText(n.label, n.x, n.y + n.radius + 12);
      }

      ctx.restore();
    }

    ctx.restore();
  }

  private startLoop() {
    const tick = () => {
      this.stepPhysics();
      this.draw();
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }
}
