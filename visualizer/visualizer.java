import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

public class CorepanyTimeline {

    public enum Status {
        UNRELEASED,
        ACTIVE,
        ARCHIVED,
        DISCONTINUED // Projected disappearance 4-20 years in the future
    }

    public record ReleaseEvent(
            String tag,
            String name,
            Instant publishedAt,
            boolean prerelease,
            Instant discontinuedAt // Null unless projected to vanish
    ) {
        public boolean isVisibleAt(Instant pointInTime) {
            if (pointInTime.isBefore(publishedAt)) return false;
            return discontinuedAt == null || pointInTime.isBefore(discontinuedAt);
        }
    }

    public static final class ProductNode {
        public final long id;
        public final String name;
        public final String language;
        public final int stars;
        public final boolean originallyArchived;
        public final Instant createdAt;
        public final Instant lastActiveAt;
        public final List<ReleaseEvent> releases;
        public Instant projectedSunsetAt; // Null if it survives the simulation

        public ProductNode(long id, String name, String language, int stars,
                           boolean originallyArchived, Instant createdAt,
                           Instant lastActiveAt, List<ReleaseEvent> releases) {
            this.id = id;
            this.name = name;
            this.language = language;
            this.stars = stars;
            this.originallyArchived = originallyArchived;
            this.createdAt = createdAt;
            this.lastActiveAt = lastActiveAt;
            this.releases = new ArrayList<>(releases);
        }

        public Status statusAt(Instant pointInTime) {
            if (pointInTime.isBefore(createdAt)) {
                return Status.UNRELEASED;
            }
            if (projectedSunsetAt != null && !pointInTime.isBefore(projectedSunsetAt)) {
                return Status.DISCONTINUED;
            }
            if (originallyArchived && !pointInTime.isBefore(lastActiveAt)) {
                return Status.ARCHIVED;
            }
            return Status.ACTIVE;
        }
    }

    public record DiscontinuedClipEvent(
            Instant timestamp,
            String itemType, // "PRODUCT" or "RELEASE"
            String productName,
            String detail,
            String reason
    ) {}

    public record TimelineSnapshot(
            Instant cursorTime,
            int activeProducts,
            int archivedProducts,
            int discontinuedProducts,
            int activeReleases,
            List<ProductNode> visibleProducts
    ) {}

    private final String entityName;
    private final Instant foundedAt;
    private final Instant scanTime;
    private final List<ProductNode> products = new ArrayList<>();
    private final List<DiscontinuedClipEvent> sunsetLog = new ArrayList<>();

    public CorepanyTimeline(String entityName, Instant foundedAt, Instant scanTime, List<ProductNode> products) {
        this.entityName = entityName;
        this.foundedAt = foundedAt;
        this.scanTime = scanTime;
        this.products.addAll(products);
        this.products.sort(Comparator.comparing(p -> p.createdAt));
    }

    /**
     * Simulates 4 to 20 years into the future from scanTime, randomly discontinuing
     * products and individual releases based on inactivity, star count, and random decay.
     */
    public void simulateFutureProjection(int horizonYears, long seed) {
        int clampedYears = Math.max(4, Math.min(20, horizonYears));
        Random rng = new Random(seed);
        sunsetLog.clear();

        long horizonDays = clampedYears * 365L;

        for (ProductNode product : products) {
            product.projectedSunsetAt = null;

            // Higher stars slightly reduce disappearance probability; archived repos vanish sooner
            double baseRisk = product.originallyArchived ? 0.85 : 0.45;
            double starShield = Math.min(0.30, Math.log10(Math.max(1, product.stars)) * 0.06);
            double disappearanceChance = Math.max(0.15, baseRisk - starShield);

            if (rng.nextDouble() < disappearanceChance) {
                // Disappear between year 4 (or earlier if already archived) and horizonYears
                long minOffsetDays = product.originallyArchived ? 365L : (4L * 365L);
                if (minOffsetDays >= horizonDays) minOffsetDays = horizonDays / 2;

                long randomDays = minOffsetDays + (long) (rng.nextDouble() * (horizonDays - minOffsetDays));
                Instant sunsetTime = scanTime.plus(randomDays, ChronoUnit.DAYS);
                product.projectedSunsetAt = sunsetTime;

                String reason = product.originallyArchived
                        ? "Archived legacy project deprecated"
                        : "Superseded or end-of-life sunset";

                sunsetLog.add(new DiscontinuedClipEvent(
                        sunsetTime, "PRODUCT", product.name, product.language, reason
                ));
            }

            // Simulate individual release deprecations even if the parent product survives
            List<ReleaseEvent> updatedReleases = new ArrayList<>();
            for (ReleaseEvent rel : product.releases) {
                Instant relSunset = null;
                if (product.projectedSunsetAt != null) {
                    relSunset = product.projectedSunsetAt;
                } else if (rng.nextDouble() < 0.35) {
                    long minDays = 4L * 365L;
                    long offset = minDays + (long) (rng.nextDouble() * Math.max(1, horizonDays - minDays));
                    relSunset = scanTime.plus(offset, ChronoUnit.DAYS);

                    sunsetLog.add(new DiscontinuedClipEvent(
                            relSunset, "RELEASE", product.name, rel.tag(), "Version retired / yanked"
                    ));
                }
                updatedReleases.add(new ReleaseEvent(
                        rel.tag(), rel.name(), rel.publishedAt(), rel.prerelease(), relSunset
                ));
            }
            product.releases.clear();
            product.releases.addAll(updatedReleases);
        }

        sunsetLog.sort(Comparator.comparing(DiscontinuedClipEvent::timestamp));
    }

    /**
     * Scrubs the timeline to any past or future Instant and returns the exact state.
     */
    public TimelineSnapshot seek(Instant cursorTime) {
        int active = 0;
        int archived = 0;
        int discontinued = 0;
        int activeReleases = 0;
        List<ProductNode> visible = new ArrayList<>();

        for (ProductNode p : products) {
            Status status = p.statusAt(cursorTime);
            switch (status) {
                case ACTIVE -> {
                    active++;
                    visible.add(p);
                }
                case ARCHIVED -> {
                    archived++;
                    visible.add(p);
                }
                case DISCONTINUED -> discontinued++;
                case UNRELEASED -> {}
            }

            if (status == Status.ACTIVE || status == Status.ARCHIVED) {
                for (ReleaseEvent r : p.releases) {
                    if (r.isVisibleAt(cursorTime)) {
                        activeReleases++;
                    }
                }
            }
        }

        return new TimelineSnapshot(cursorTime, active, archived, discontinued, activeReleases, visible);
    }

    /**
     * Returns all discontinued products and releases ordered chronologically for video clip generation.
     */
    public List<DiscontinuedClipEvent> getDiscontinuedRecapEvents() {
        return Collections.unmodifiableList(sunsetLog);
    }

    /**
     * Lightweight parser for the JSON payload produced by corepany_scanner.php.
     */
    public static CorepanyTimeline fromScannerJson(String json) {
        String entityName = extractString(json, "\"name\"\\s*:\\s*\"([^\"]+)\"", "UnknownOrg");
        Instant foundedAt = Instant.parse(extractString(json, "\"founded_or_joined\"\\s*:\\s*\"([^\"]+)\"", "2015-01-01T00:00:00Z"));
        Instant scanTime = Instant.parse(extractString(json, "\"scanned_at\"\\s*:\\s*\"([^\"]+)\"", Instant.now().toString()));

        List<ProductNode> parsedProducts = new ArrayList<>();
        Pattern prodBlock = Pattern.compile("\\{\\s*\"id\"\\s*:\\s*(\\d+).*?\"url\"\\s*:\\s*\"[^\"]+\"\\s*\\}", Pattern.DOTALL);
        Matcher m = prodBlock.matcher(json);

        while (m.find()) {
            String block = m.group(0);
            long id = Long.parseLong(extractString(block, "\"id\"\\s*:\\s*(\\d+)", "0"));
            String name = extractString(block, "\"name\"\\s*:\\s*\"([^\"]+)\"", "Unnamed");
            String lang = extractString(block, "\"language\"\\s*:\\s*\"([^\"]+)\"", "Unknown");
            int stars = Integer.parseInt(extractString(block, "\"stars\"\\s*:\\s*(\\d+)", "0"));
            boolean archived = Boolean.parseBoolean(extractString(block, "\"archived\"\\s*:\\s*(true|false)", "false"));
            Instant created = Instant.ofEpochSecond(Long.parseLong(extractString(block, "\"created_ts\"\\s*:\\s*(\\d+)", "0")));
            Instant lastActive = Instant.ofEpochSecond(Long.parseLong(extractString(block, "\"last_active_ts\"\\s*:\\s*(\\d+)", "0")));

            List<ReleaseEvent> releases = new ArrayList<>();
            Pattern relPattern = Pattern.compile("\\{\\s*\"tag\"\\s*:\\s*\"([^\"]+)\".*?\"timestamp\"\\s*:\\s*(\\d+).*?\"prerelease\"\\s*:\\s*(true|false)\\s*\\}", Pattern.DOTALL);
            Matcher rm = relPattern.matcher(block);
            while (rm.find()) {
                releases.add(new ReleaseEvent(
                        rm.group(1),
                        rm.group(1),
                        Instant.ofEpochSecond(Long.parseLong(rm.group(2))),
Boolean.parseBoolean(rm.group(3)),
null
));
}
parsedProducts.add(new ProductNode(id, name, lang, stars, archived, created, lastActive, releases));
}
return new CorepanyTimeline(entityName, foundedAt, scanTime, parsedProducts);
}
private static String extractString(String source, String regex, String fallback) {
Matcher m = Pattern.compile(regex).matcher(source);
return m.find() ? m.group(1) : fallback;
}
// --- Demo Execution ---
public static void main(String[] args) {
Instant founded = Instant.parse("2016-01-01T00:00:00Z");
Instant now = Instant.parse("2026-12-24T00:00:00Z");
List sampleProducts = List.of(
new ProductNode(1, "CoreEngine", "Rust", 4200, false,
Instant.parse("2017-03-10T00:00:00Z"), Instant.parse("2026-12-01T00:00:00Z"),
List.of(
new ReleaseEvent("v1.0.0", "Initial", Instant.parse("2018-01-15T00:00:00Z"), false, null),
new ReleaseEvent("v2.0.0", "NextGen", Instant.parse("2022-06-20T00:00:00Z"), false, null)
)),
new ProductNode(2, "LegacyCLI", "Go", 310, true,
Instant.parse("2016-08-05T00:00:00Z"), Instant.parse("2021-11-12T00:00:00Z"),
List.of(
new ReleaseEvent("v0.9.0", "Beta", Instant.parse("2017-02-01T00:00:00Z"), true, null)
)),
new ProductNode(3, "CloudSync", "TypeScript", 1500, false,
Instant.parse("2020-05-19T00:00:00Z"), Instant.parse("2026-10-14T00:00:00Z"),
List.of(
new ReleaseEvent("v1.2.0", "Stable", Instant.parse("2021-09-01T00:00:00Z"), false, null)
))
);
CorepanyTimeline timeline = new CorepanyTimeline("Corepany Labs", founded, now, sampleProducts);
// Project 15 years into the future (up to 2041)
timeline.simulateFutureProjection(15, 20261224L);
System.out.println("=== TIMELINE SCRUBBER ===");
for (int year = 2017; year <= 2041; year += 4) {
Instant cursor = LocalDate.of(year, 6, 1).atStartOfDay().toInstant(ZoneOffset.UTC);
TimelineSnapshot snap = timeline.seek(cursor);
System.out.printf("Year %d -> Active: %d | Archived: %d | Discontinued: %d | Live Releases: %d%n",
year, snap.activeProducts(), snap.archivedProducts(),
snap.discontinuedProducts(), snap.activeReleases());
}
System.out.println("\n=== DISCONTINUED RECAP CLIP QUEUE ===");
for (DiscontinuedClipEvent event : timeline.getDiscontinuedRecapEvents()) {
System.out.printf("[%s] %-7s | %-12s (%s) -> %s%n",
event.timestamp().toString().substring(0, 10),
event.itemType(), event.productName(), event.detail(), event.reason());
}
}
}
