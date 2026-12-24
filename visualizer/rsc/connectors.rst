use std::f32::consts::PI;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum EntityKind {
    GitHubRelease,
    CompanyProduct,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ConnectorState {
    /// Entity has not launched yet at the current timeline timestamp
    Pending,
    /// Entity is active and connected to the organization root
    Active,
    /// Entity is approaching its projected disappearance (4–20 yr window)
    FadingOut,
    /// Entity has been discontinued; line becomes dashed/ghosted for recap
    Discontinued,
}

#[derive(Debug, Clone, Copy)]
pub struct Point2D {
    pub x: f32,
    pub y: f32,
}

#[derive(Debug, Clone)]
pub struct ReleaseNode {
    pub id: u64,
    pub kind: EntityKind,
    pub position: Point2D,
    pub launch_year: f32,
    /// `None` if permanent; `Some(year)` when randomly scheduled to disappear
    pub disappear_year: Option<f32>,
}

#[derive(Debug, Clone)]
pub struct ConnectorLine {
    pub target_id: u64,
    pub state: ConnectorState,
    pub start: Point2D,
    pub control: Point2D,
    pub end: Point2D,
    /// RGBA color values normalized between 0.0 and 1.0
    pub color: [f32; 4],
    pub stroke_width: f32,
    pub dashed: bool,
}

impl ConnectorLine {
    /// Evaluates a point along the quadratic Bezier curve for `t` in [0.0, 1.0].
    pub fn sample_point(&self, t: f32) -> Point2D {
        let u = 1.0 - t;
        let tt = t * t;
        let uu = u * u;

        Point2D {
            x: uu * self.start.x + 2.0 * u * t * self.control.x + tt * self.end.x,
            y: uu * self.start.y + 2.0 * u * t * self.control.y + tt * self.end.y,
        }
    }

    /// Tessellates the curve into line segment vertices `[x0, y0, x1, y1, ...]`
    /// for HTML5 Canvas or WebGL `GL_LINES` rendering.
    pub fn to_vertices(&self, segments: usize) -> Vec<f32> {
        let steps = segments.max(2);
        let mut vertices = Vec::with_capacity(steps * 4);
        let mut prev = self.sample_point(0.0);

        for i in 1..=steps {
            // Skip every other segment when rendering discontinued dashed lines
            let t = i as f32 / steps as f32;
            let curr = self.sample_point(t);

            if !self.dashed || i % 2 == 1 {
                vertices.push(prev.x);
                vertices.push(prev.y);
                vertices.push(curr.x);
                vertices.push(curr.y);
            }
            prev = curr;
        }

        vertices
    }
}

/// Builds all connector lines from the central company/org hub to each release or product
/// at a given `current_year` on the timeline.
pub fn build_connectors(
    hub: Point2D,
    nodes: &[ReleaseNode],
    current_year: f32,
    curve_bend: f32,
) -> Vec<ConnectorLine> {
    const FADE_WINDOW_YEARS: f32 = 1.5;

    nodes
        .iter()
        .filter_map(|node| {
            if current_year < node.launch_year {
                return None;
            }

            let (state, alpha, dashed) = match node.disappear_year {
                Some(end_yr) if current_year >= end_yr => {
                    (ConnectorState::Discontinued, 0.25, true)
                }
                Some(end_yr) if current_year >= end_yr - FADE_WINDOW_YEARS => {
                    let remaining = (end_yr - current_year) / FADE_WINDOW_YEARS;
                    (ConnectorState::FadingOut, 0.35 + 0.65 * remaining, false)
                }
                _ => (ConnectorState::Active, 0.9, false),
            };

            // Base palette: Cyan/Teal for GitHub releases, Amber/Coral for Company products
            let mut color = match node.kind {
                EntityKind::GitHubRelease => [0.22, 0.78, 0.96, alpha],
                EntityKind::CompanyProduct => [0.98, 0.55, 0.24, alpha],
            };

            // Desaturate slightly when discontinued for the recap view
            if state == ConnectorState::Discontinued {
                color[0] *= 0.7;
                color[1] *= 0.7;
                color[2] *= 0.7;
            }

            let control = compute_control_point(hub, node.position, curve_bend);

            Some(ConnectorLine {
                target_id: node.id,
                state,
                start: hub,
                control,
                end: node.position,
                color,
                stroke_width: if state == ConnectorState::Discontinued { 1.25 } else { 2.25 },
                dashed,
            })
        })
        .collect()
}

/// Calculates an offset midpoint perpendicular to the hub-to-node vector
/// so radial branches arc cleanly without overlapping.
fn compute_control_point(start: Point2D, end: Point2D, bend: f32) -> Point2D {
    let mid_x = (start.x + end.x) * 0.5;
    let mid_y = (start.y + end.y) * 0.5;

    let dx = end.x - start.x;
    let dy = end.y - start.y;
    let angle = dy.atan2(dx) + (PI * 0.5);

    Point2D {
        x: mid_x + angle.cos() * bend,
        y: mid_y + angle.sin() * bend,
    }
}
