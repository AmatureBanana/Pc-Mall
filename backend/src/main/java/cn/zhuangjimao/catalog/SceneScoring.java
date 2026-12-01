package cn.zhuangjimao.catalog;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.EnumMap;
import java.util.EnumSet;
import java.util.List;
import java.util.Map;

import static cn.zhuangjimao.catalog.HardwareCategory.*;
import static cn.zhuangjimao.catalog.HardwareParameters.*;

/** Shared component scores and weighted totals for recommendations and the DIY workspace. */
@Service
class SceneScoring {
    private static final int[] SINGLE_NODES = {0, 1800, 2400, 3200};
    private static final int[] MULTI_NODES = {0, 6500, 15000, 25000};
    private static final int[] CPU_SCORES = {0, 40, 75, 100};
    private static final BigDecimal HIGH = BigDecimal.valueOf(85);
    private static final BigDecimal INTEGRATED_GPU = new BigDecimal("25.000000");
    private static final List<HardwareCategory> CORE = List.of(CPU, GPU, MEMORY, SSD);
    private static final Map<HardwareCategory, String> LABELS = Map.of(CPU, "CPU", GPU, "显卡", MEMORY, "内存", SSD, "硬盘");

    private final ProductMapper products;
    private final PerformanceReferences references;
    private final ObjectMapper json;

    SceneScoring(ProductMapper products, PerformanceReferences references, ObjectMapper json) {
        this.products = products;
        this.references = references;
        this.json = json;
    }

    PartScore scorePart(RecommendationScenario scenario, HardwareCategory category, Product product,
                        JsonNode parameters, int quantity, boolean strict) throws Exception {
        return scorePart(scenario, category, parameters, quantity, strict, reference(category, product));
    }

    private PerformanceReferences.Score reference(HardwareCategory category, Product product) throws Exception {
        return category == CPU || category == GPU ? references.read(product.id()) : null;
    }

    private PartScore scorePart(RecommendationScenario scenario, HardwareCategory category, JsonNode parameters,
                                int quantity, boolean strict, PerformanceReferences.Score reference) {
        if (parameters == null || !parameters.isArray()) parameters = json.createArrayNode();
        if (category == MEMORY || category == SSD) {
            var capacity = category == MEMORY ? sourcedNumber(parameters, MEMORY, "totalCapacity", "GB")
                    : sourcedSsdCapacity(parameters);
            if (capacity == null) return null;
            var total = capacity.multiply(BigDecimal.valueOf(quantity));
            return new PartScore(RecommendationRules.capacity(category, total), total, false);
        }
        if (category != CPU && category != GPU) return measured(BigDecimal.ZERO);
        if (strict && reference != null && ("INVALID".equals(reference.state()) || "STALE".equals(reference.state())))
            return null;
        if (category == CPU) {
            var single = sourcedNumber(parameters, CPU, "geekbench7SingleCore", "分");
            var multi = sourcedNumber(parameters, CPU, "geekbench7MultiCore", "分");
            if (single != null && multi != null) {
                var singleScore = RecommendationRules.interpolate(single, SINGLE_NODES, CPU_SCORES);
                var multiScore = RecommendationRules.interpolate(multi, MULTI_NODES, CPU_SCORES);
                var weight = BigDecimal.valueOf(scenario.singleCoreWeight, 2);
                return measured(singleScore.multiply(weight).add(multiScore.multiply(BigDecimal.ONE.subtract(weight)))
                        .setScale(6, RoundingMode.HALF_UP));
            }
        }
        if (reference != null && "VALID".equals(reference.state())) return measured(reference.score());
        if (strict) return null;
        var spec = category == CPU ? sourcedNumber(parameters, CPU, "cores", "核")
                : sourcedNumber(parameters, GPU, "vram", "GB");
        if (spec == null) return null;
        var estimate = CatalogScoreEstimate.scaledScore(spec, 32, 6);
        return new PartScore(estimate, estimate, true);
    }

    DiyPerformance.Assessment assessWorkspace(List<DiyQuotation.Item> items, boolean integrated) throws Exception {
        var selected = EnumSet.noneOf(HardwareCategory.class);
        var estimated = EnumSet.noneOf(HardwareCategory.class);
        var scores = new EnumMap<RecommendationScenario, Map<HardwareCategory, BigDecimal>>(RecommendationScenario.class);
        for (var scenario : RecommendationScenario.values()) scores.put(scenario, new EnumMap<>(HardwareCategory.class));
        boolean usingIntegratedGraphics = false;
        for (var item : items) {
            var category = item.category();
            if (!CORE.contains(category) || !"VALID".equals(item.state())) continue;
            selected.add(category);
            var spec = products.findSpecification(item.productId());
            var parameters = spec == null ? json.createArrayNode() : json.readTree(spec.parameters());
            if (category == CPU && integrated) {
                var graphics = sourcedField(parameters, "integratedGraphics", CPU);
                usingIntegratedGraphics = graphics != null && graphics.path("value").asBoolean();
            }
            var reference = reference(category, item.product());
            for (var scenario : RecommendationScenario.values()) {
                var part = scorePart(scenario, category, parameters, item.quantity(), false, reference);
                if (part == null) continue;
                scores.get(scenario).put(category, part.score());
                if (part.estimated()) estimated.add(category);
            }
        }
        if (selected.isEmpty()) return null;
        if (usingIntegratedGraphics) selected.add(GPU);
        var scenes = new EnumMap<RecommendationScenario, DiyPerformance.Scene>(RecommendationScenario.class);
        for (var scenario : RecommendationScenario.values()) {
            var components = scores.get(scenario);
            if (usingIntegratedGraphics && scenario.requiresGpu()) components.put(GPU, INTEGRATED_GPU);
            scenes.put(scenario, assessScene(scenario, components, selected, usingIntegratedGraphics));
        }
        return new DiyPerformance.Assessment("unified-scene-v2", !estimated.isEmpty(),
                CORE.stream().filter(estimated::contains).map(LABELS::get).toList(),
                CORE.stream().filter(category -> !selected.contains(category)).map(LABELS::get).toList(),
                recommendedScene(scenes), scenes);
    }

    private static DiyPerformance.Scene assessScene(RecommendationScenario scenario, Map<HardwareCategory, BigDecimal> scores,
                                                    EnumSet<HardwareCategory> selected, boolean integrated) {
        var required = CORE.stream().filter(category -> category != GPU || scenario.requiresGpu()).toList();
        boolean ready = selected.containsAll(required);
        BigDecimal total = BigDecimal.ZERO;
        HardwareCategory lowest = null;
        BigDecimal lowestScore = HIGH;
        for (var category : required) {
            var score = scores.get(category);
            if (score == null) continue;
            total = total.add(scenario.contribution(category, score));
            if (score.compareTo(lowestScore) < 0) {
                lowest = category;
                lowestScore = score;
            }
        }
        total = displayScore(total);
        var components = new DiyPerformance.Components(component(scores, CPU),
                scenario.requiresGpu() ? component(scores, GPU) : null, component(scores, MEMORY), component(scores, SSD));
        var advice = ready && total.compareTo(HIGH) < 0 ? advice(scenario, lowest, integrated) : null;
        return new DiyPerformance.Scene(total, level(total, ready), ready, advice, components);
    }

    private static String level(BigDecimal score, boolean ready) {
        if (score.compareTo(HIGH) >= 0) return "性能充沛";
        if (score.compareTo(BigDecimal.valueOf(70)) >= 0) return "流畅推荐";
        if (score.compareTo(BigDecimal.valueOf(50)) >= 0) return "基础可用";
        return ready ? "起步配置" : "待补齐核心配件";
    }

    private static String advice(RecommendationScenario scenario, HardwareCategory lowest, boolean integrated) {
        if (integrated && scenario.requiresGpu()) return scenario == RecommendationScenario.GAMING
                ? "搭配独立显卡可大幅提升游戏体验" : "搭配独立显卡可明显加快视频剪辑与渲染速度";
        if (lowest == null) return null;
        return switch (lowest) {
            case CPU -> "升级更高性能的 CPU 可进一步提升表现";
            case GPU -> "升级更高档位的独立显卡提升最明显";
            case MEMORY -> "增加内存容量（如升至 32 GB）更利于多任务与大项目";
            case SSD -> "换用更大容量的固态硬盘（如 1 TB）更省心";
            default -> throw new IllegalArgumentException("仅核心配件参与评分");
        };
    }

    private static String recommendedScene(Map<RecommendationScenario, DiyPerformance.Scene> scenes) {
        if (qualifies(scenes.get(RecommendationScenario.CREATION), 75)) return RecommendationScenario.CREATION.name();
        if (qualifies(scenes.get(RecommendationScenario.GAMING), 70)) return RecommendationScenario.GAMING.name();
        var office = scenes.get(RecommendationScenario.OFFICE);
        if (qualifies(office, 60)) return RecommendationScenario.OFFICE.name();
        return office.ready() ? "BELOW_OFFICE" : null;
    }

    private static boolean qualifies(DiyPerformance.Scene scene, int minimum) {
        return scene.ready() && scene.score().compareTo(BigDecimal.valueOf(minimum)) >= 0;
    }

    private static BigDecimal component(Map<HardwareCategory, BigDecimal> scores, HardwareCategory category) {
        return displayScore(scores.getOrDefault(category, BigDecimal.ZERO));
    }

    static BigDecimal displayScore(BigDecimal score) {
        return score.setScale(2, RoundingMode.HALF_UP);
    }

    private static PartScore measured(BigDecimal score) {
        return new PartScore(score, score, false);
    }

    record PartScore(BigDecimal score, BigDecimal eligibilityValue, boolean estimated) {}
}
