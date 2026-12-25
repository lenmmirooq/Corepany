export interface RawEntityItem {
  name: string;
  type: "GitHub Release" | "Company Product";
  launched: string;        // "YYYY-MM"
  discontinued: string | null;
}
//main script :
export interface SimNode {
  id: string;
  name: string;
  type: "GitHub Release" | "Company Product";
  launchYear: number;
  sunsetYear: number | null; // Scheduled or historical sunset year
  status: "active" | "discontinued";
  isProjected: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  orbitRadius: number;
  radius: number;
  reason?: string;
}

export interface DiscontinuedRecord {
  name: string;
  type: string;
  launched: string;
  discontinued: string;
  lifespan_years: number;
  reason: string;
}

const SUNSET_REASONS = [
  "Superseded by next-gen architecture",
  "End of long-term support window",
  "Market consolidation & restructuring",
  "Deprecated due to dependency decay",
  "Merged into core platform"
];

export class CorepanyVisualizer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private entityName = "Corepany";
  private nodes: SimNode[] = [];
  private manifest: DiscontinuedRecord[] = [];

  private currentYear = 2026.0;
  private maxProjectionYear = 2046.0; // +20 Years
  private presentYear = 2026.0;
  private isPlaying = true;
  private speed = 0.04; // Years per frame

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d")!;
    this.resize();
    window.addEventListener("resize", () => this.resize());
    requestAnimationFrame(() => this.loop());
  }

  private resize(): void {
    this.canvas.width = this.canvas.parentElement?.clientWidth || window.innerWidth;
    this.canvas.height = this.canvas.parentElement?.clientHeight || window.innerHeight;
  }

  private parseYear(ym: string): number {
    const [y, m] = ym.split("-").map(Number);
    return y + (m ? (m - 1) / 12 : 0);
  }

  private formatYearMonth(decimalYear: number): string {
    const y = Math.floor(decimalYear);
    const m = Math.min(12, Math.max(1, Math.floor((decimalYear - y) * 12) + 1));
    return `${y}-${String(m).padStart(2, "0")}`;
  }

  public loadEntity(entity:_string,_items:_RawEntityItem[]): void {
    this.entityName = entity;
    this.nodes = [];
    this.manifest = [];

    let earliestYear = this.presentYear - 2;

    items.forEach((item, idx) => {
      const launchY = this.parseYear(item.launched);
      if (launchY  n.launchYear), this.presentYear - 1);
    this.currentYear = Math.floor(minYear);
    this.manifest = [];
    for (const node of this.nodes) {
      node.status = "active";
      node.reason = undefined;
    }
  }

  public getDiscontinuedManifest(): DiscontinuedRecord[] {
    return this.manifest;
  }

  private updatePhysics(): void {
    const cx = this.canvas.width / 2;
    const cy = this.canvas.height / 2;
    const graveyardRadius = Math.min(cx, cy) * 0.82;

    if (this.isPlaying && this.currentYear < this.maxProjectionYear) {
      this.currentYear += this.speed;
    }

    for (const node of this.nodes) {
      if (this.currentYear < node.launchYear) continue;

      // Check for Sunset / Discontinuation trigger
      if (node.status === "active" && node.sunsetYear !== null && this.currentYear >= node.sunsetYear) {
        node.status = "discontinued";
        node.reason = SUNSET_REASONS[Math.floor(Math.random() * SUNSET_REASONS.length)];

        this.manifest.push({
          name: node.name,
          type: node.type,
          launched: this.formatYearMonth(node.launchYear),
          discontinued: this.formatYearMonth(node.sunsetYear),
          lifespan_years: Number((node.sunsetYear - node.launchYear).toFixed(1)),
          reason: node.reason
        });
      }

      // Orbit active nodes near core; drift discontinued nodes to Graveyard Ring
      node.angle += node.status === "active" ? 0.008 : 0.002;
      const targetRadius = node.status === "active" ? node.orbitRadius : graveyardRadius;

      const tx = cx + Math.cos(node.angle) * targetRadius;
      const ty = cy + Math.sin(node.angle) * targetRadius;

      node.vx = (tx - node.x) * 0.06;
      node.vy = (ty - node.y) * 0.06;
      node.x += node.vx;
      node.y += node.vy;
    }
  }

  private draw(): void {
    const { width, height } = this.canvas;
    const cx = width / 2;
    const cy = height / 2;
    const isFuture = this.currentYear > this.presentYear;

    // Background shift when entering Future Projection Era
    this.ctx.fillStyle = isFuture ? "#0a0e1a" : "#0d1117";
    this.ctx.fillRect(0, 0, width, height);

    // Outer Graveyard Ring
    const graveyardRadius = Math.min(cx, cy) * 0.82;
    this.ctx.beginPath();
    this.ctx.arc(cx, cy, graveyardRadius, 0, Math.PI * 2);
    this.ctx.strokeStyle = "rgba(220, 53, 69, 0.25)";
    this.ctx.setLineDash([6, 6]);
    this.ctx.stroke();
    this.ctx.setLineDash([]);

    this.ctx.fillStyle = "rgba(220, 53, 69, 0.6)";
    this.ctx.font = "12px monospace";
    this.ctx.fillText("SUNSET / GRAVEYARD ORBIT", cx - 80, cy - graveyardRadius - 8);

    // Draw Nodes & Tethers
    for (const node of this.nodes) {
      if (this.currentYear  this.loop());
  }
}
