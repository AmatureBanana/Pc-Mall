package cn.zhuangjimao.catalog;

import cn.zhuangjimao.compatibility.CompatibilityService;
import cn.zhuangjimao.compatibility.CompatibilityStatus;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;
import java.util.EnumMap;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/** F02 quotation boundary: real HTTP and isolated MySQL; no saved guest configuration. */
class DiyWorkspaceTest {
    private static ConfigurableApplicationContext app;
    private static final ObjectMapper json = new ObjectMapper();

    @BeforeAll
    static void start() {
        app = ProductBrowserTest.start(System.getenv("TEST_DB_URL"),
                System.getenv("TEST_DB_USERNAME"), System.getenv("TEST_DB_PASSWORD"));
    }

    @AfterAll
    static void stop() { if (app != null) app.close(); }

    @Test
    void guestQuotesArbitraryOrderWithOneSalesUnitPerCategoryAndExactMoney() throws Exception {
        var response = ProductBrowserTest.get(app, "/api/diy/quote?revision=7&CPU=1&MEMORY=" + ProductBrowserTest.memoryModuleId(app));
        assertThat(response.statusCode()).isEqualTo(200);
        JsonNode quote = json.readTree(response.body()).path("data");
        assertThat(quote.path("revision").asInt()).isEqualTo(7);
        assertThat(quote.path("total").asText()).isEqualTo("1948.50");
        assertThat(quote.path("compatibility").asText()).isEqualTo("NOT_CHECKED");
        assertThat(quote.path("items").size()).isEqualTo(2);
        for (JsonNode item : quote.path("items")) {
            assertThat(item.path("state").asText()).isEqualTo("VALID");
            assertThat(item.path("quantity").asInt()).isEqualTo(1);
            assertThat(item.path("product").path("sku").asText()).isNotBlank();
        }
    }

    @Test
    void fourMemoryModulesQuoteFourSingleModulePrices() throws Exception {
        String query = "revision=12&MEMORY=" + ProductBrowserTest.memoryModuleId(app) + "&memoryQuantity=";
        var quote = read(query + "4");
        assertThat(quote.path("total").asText()).isEqualTo("1798.00");
        assertThat(quote.path("items").get(0).path("quantity").asInt()).isEqualTo(4);
        assertThat(ProductBrowserTest.get(app, "/api/diy/quote?" + query + "5").statusCode()).isEqualTo(400);
    }

    @Test
    void partialAndCompleteAssessmentsTrackCorePartsAndMemoryQuantity() throws Exception {
        long cpu = idForSku("INTEL-I5-14600K");
        long gpu = idForSku("NVIDIA-RTX4070SUPER-FE");
        String base = "revision=10&CPU=" + cpu + "&MOTHERBOARD=" + idForSku("ASUS-TUF-B760M-PLUS-WIFI")
                + "&MEMORY=" + ProductBrowserTest.memoryModuleId(app) + "&SSD=" + idForSku("SAMSUNG-MZ-V9P1T0BW")
                + "&CASE=" + idForSku("DEEPCOOL-CC560") + "&PSU=" + idForSku("CORSAIR-CP-9020295")
                + "&COOLER=" + idForSku("DEEPCOOL-AK400");
        String discrete = base + "&GPU=" + gpu;
        assertThat(read(discrete).has("assessment")).isFalse();
        var partial = read("revision=10&CPU=" + cpu + "&assessPerformance=1").path("assessment");
        assertThat(partial.path("scoringVersion").asText()).isEqualTo("unified-scene-v2");
        assertThat(partial.path("missingCoreParts").toString()).isEqualTo("[\"显卡\",\"内存\",\"硬盘\"]");
        assertThat(partial.path("recommendedScene").isNull()).isTrue();
        for (var scenario : RecommendationScenario.values()) {
            var score = partial.path("scenes").path(scenario.name());
            assertThat(score.path("score").asDouble()).isPositive();
            assertThat(score.path("ready").asBoolean()).isFalse();
        }

        var withGpu = read("revision=10&CPU=" + cpu + "&GPU=" + gpu + "&assessPerformance=1").path("assessment");
        assertThat(scene(withGpu, "GAMING").path("score").asDouble())
                .isGreaterThan(scene(partial, "GAMING").path("score").asDouble() + 20);

        var oneModule = read(discrete + "&assessPerformance=1").path("assessment");
        var twoModules = read(discrete + "&assessPerformance=1&memoryQuantity=2").path("assessment");
        assertThat(oneModule.path("missingCoreParts").isEmpty()).isTrue();
        for (var scenario : new String[]{"OFFICE", "CREATION"}) {
            assertThat(scene(oneModule, scenario).path("components").path("memory").asText()).isEqualTo("80.00");
            assertThat(scene(twoModules, scenario).path("components").path("memory").asText()).isEqualTo("100.00");
            assertThat(scene(twoModules, scenario).path("score").asDouble())
                    .isGreaterThan(scene(oneModule, scenario).path("score").asDouble());
        }

        var office = read(base + "&assessPerformance=1&integratedGraphicsCpuId=" + cpu).path("assessment");
        assertThat(scene(office, "OFFICE").path("score")).isEqualTo(scene(oneModule, "OFFICE").path("score"));
        assertThat(scene(office, "OFFICE").path("components").has("gpu")).isFalse();
        for (var scenario : new String[]{"GAMING", "CREATION"}) {
            assertThat(scene(office, scenario).path("components").path("gpu").asText()).isEqualTo("25.00");
            assertThat(scene(office, scenario).path("advice").asText()).contains("搭配独立显卡");
        }
        var officeWithoutGraphics = read(base + "&assessPerformance=1").path("assessment");
        assertThat(scene(officeWithoutGraphics, "OFFICE").path("ready").asBoolean()).isTrue();
        assertThat(scene(officeWithoutGraphics, "GAMING").path("ready").asBoolean()).isFalse();
        assertThat(ProductBrowserTest.get(app, "/api/diy/quote?" + discrete
                + "&assessPerformance=1&integratedGraphicsCpuId=" + cpu).statusCode()).isEqualTo(400);
        assertThat(ProductBrowserTest.get(app, "/api/diy/quote?" + base
                + "&assessPerformance=1&integratedGraphicsCpuId=" + gpu).statusCode()).isEqualTo(400);

        long withoutIntegratedGraphics = idForSku("INTEL-I5-14600KF");
        var missing = read(base.replace("&CPU=" + cpu + "&", "&CPU=" + withoutIntegratedGraphics + "&")
                + "&assessPerformance=1&integratedGraphicsCpuId=" + withoutIntegratedGraphics).path("assessment");
        assertThat(missing.path("missingCoreParts").get(0).asText()).isEqualTo("显卡");
        assertThat(scene(missing, "GAMING").path("components").path("gpu").asText()).isEqualTo("0.00");

        var db = app.getBean(JdbcTemplate.class);
        String original = db.queryForObject("SELECT parameters FROM product_specifications WHERE product_id=?", String.class, cpu);
        String originalReference = db.queryForObject("SELECT reference_data FROM product_performance WHERE product_id=?", String.class, cpu);
        long incompatibleCpu = idForSku("AMD-R7-7800X3D");
        var incompatible = read(discrete.replace("&CPU=" + cpu + "&", "&CPU=" + incompatibleCpu + "&") + "&assessPerformance=1");
        assertThat(incompatible.path("total").isTextual()).isTrue();
        assertThat(scene(incompatible.path("assessment"), "OFFICE").path("score").asDouble()).isPositive();
        var selections = new EnumMap<HardwareCategory, Long>(HardwareCategory.class);
        for (var item : incompatible.path("items")) {
            selections.put(HardwareCategory.valueOf(item.path("category").asText()), item.path("productId").asLong());
        }
        assertThat(app.getBean(CompatibilityService.class).check(10, selections, null, 1).status())
                .isEqualTo(CompatibilityStatus.INCOMPATIBLE);
        try {
            var withoutSingleCore = json.createArrayNode();
            for (var parameter : json.readTree(original)) {
                if (!parameter.path("code").asText().equals("geekbench7SingleCore")) withoutSingleCore.add(parameter);
            }
            db.update("UPDATE product_specifications SET parameters=? WHERE product_id=?", withoutSingleCore.toString(), cpu);
            var blenderFallback = read(discrete + "&assessPerformance=1").path("assessment");
            assertThat(blenderFallback.path("estimated").asBoolean()).isFalse();
            assertThat(scene(blenderFallback, "OFFICE").path("components").path("cpu"))
                    .isEqualTo(scene(blenderFallback, "GAMING").path("components").path("cpu"));

            db.update("UPDATE product_performance SET reference_data=JSON_SET(reference_data,'$.valid',false) WHERE product_id=?", cpu);
            var estimated = read(discrete + "&assessPerformance=1").path("assessment");
            assertThat(estimated.path("estimated").asBoolean()).isTrue();
            assertThat(estimated.path("estimatedParts").get(0).asText()).isEqualTo("CPU");
            assertThat(scene(estimated, "OFFICE").path("components").path("cpu").asText()).isEqualTo("43.75");
        } finally {
            db.update("UPDATE product_performance SET reference_data=? WHERE product_id=?", originalReference, cpu);
            db.update("UPDATE product_specifications SET parameters=? WHERE product_id=?", original, cpu);
        }
    }

    private static JsonNode scene(JsonNode assessment, String scenario) {
        return assessment.path("scenes").path(scenario);
    }

    @Test
    void fullScoreHasNoUpgradeAdvice() throws Exception {
        long cpu = idForSku("INTEL-I5-14600K");
        long gpu = idForSku("NVIDIA-RTX4070SUPER-FE");
        var db = app.getBean(JdbcTemplate.class);
        String cpuSpec = db.queryForObject("SELECT parameters FROM product_specifications WHERE product_id=?", String.class, cpu);
        String gpuReference = db.queryForObject("SELECT reference_data FROM product_performance WHERE product_id=?", String.class, gpu);
        try {
            var parameters = json.readTree(cpuSpec);
            for (var field : parameters) {
                var code = field.path("code").asText();
                if (code.equals("geekbench7SingleCore")) ((com.fasterxml.jackson.databind.node.ObjectNode) field).put("value", 3200);
                if (code.equals("geekbench7MultiCore")) ((com.fasterxml.jackson.databind.node.ObjectNode) field).put("value", 25000);
            }
            db.update("UPDATE product_specifications SET parameters=? WHERE product_id=?", parameters.toString(), cpu);
            db.update("UPDATE product_performance SET reference_data=JSON_SET(reference_data,'$.rawScore','8000') WHERE product_id=?", gpu);
            var assessment = read("revision=13&assessPerformance=1&CPU=" + cpu + "&GPU=" + gpu
                    + "&MEMORY=" + ProductBrowserTest.memoryModuleId(app) + "&memoryQuantity=2&SSD=" + idForSku("SAMSUNG-MZ-V9P1T0BW"))
                    .path("assessment");
            for (var scenario : RecommendationScenario.values()) {
                var score = scene(assessment, scenario.name());
                assertThat(score.path("score").asText()).isEqualTo("100.00");
                assertThat(score.path("level").asText()).isEqualTo("性能充沛");
                assertThat(score.path("advice").isNull()).isTrue();
            }
        } finally {
            db.update("UPDATE product_performance SET reference_data=? WHERE product_id=?", gpuReference, gpu);
            db.update("UPDATE product_specifications SET parameters=? WHERE product_id=?", cpuSpec, cpu);
        }
    }
    @Test
    void rejectsDuplicateCategoriesQuantitiesClientPricesAndInvalidReferences() throws Exception {
        for (String query : new String[]{"", "revision=-1", "revision=1&CPU=1&CPU=2", "revision=1&ALL=1",
                "revision=1&CPU=0", "revision=1&CPU=abc", "revision=1&CPU=9007199254740992",
                "revision=1&quantity=2", "revision=1&price=0", "revision=1&revision=2"}) {
            var response = ProductBrowserTest.get(app, "/api/diy/quote?" + query);
            assertThat(response.statusCode()).as(query).isEqualTo(400);
            assertThat(json.readTree(response.body()).path("code").asText()).isEqualTo("INVALID_CONFIGURATION");
        }
        var empty = read("revision=8");
        assertThat(empty.path("total").asText()).isEqualTo("0.00");
        assertThat(empty.path("items").size()).isZero();
    }

    @Test
    void missingOrWrongCategorySelectionsRemainVisibleAndPreventAFullQuote() throws Exception {
        var quote = read("revision=9&CPU=7&CASE=9007199254740991&MEMORY=" + ProductBrowserTest.memoryModuleId(app));
        assertThat(quote.path("total").isNull()).isTrue();
        assertThat(quote.path("validSubtotal").asText()).isEqualTo("449.50");
        assertThat(quote.path("items").size()).isEqualTo(3);
        assertThat(quote.path("items").findValuesAsText("state"))
                .containsExactlyInAnyOrder("CATEGORY_MISMATCH", "NOT_FOUND", "VALID");
    }

    @Test
    void freshQuoteReflectsPriceStockAndSaleChangesWithoutCachingOrLosingReferences() throws Exception {
        // Database operations are fixture setup only; assertions use the public quotation API.
        var db = app.getBean(JdbcTemplate.class);
        String sku = "t09_" + UUID.randomUUID();
        db.update("""
            INSERT INTO products(sku,name,category,brand,model,summary,image_url,price,stock,status,source_url,price_note,data_version)
            SELECT ?,name,category,brand,model,summary,image_url,100.10,1,status,source_url,price_note,data_version
            FROM products WHERE id=1
            """, sku);
        long id = db.queryForObject("SELECT id FROM products WHERE sku=?", Long.class, sku);
        try {
            String query = "revision=11&CPU=" + id;
            assertThat(read(query).path("total").asText()).isEqualTo("100.10");
            db.update("UPDATE products SET price=123.45,revision=revision+1 WHERE id=?", id);
            assertThat(read(query).path("total").asText()).isEqualTo("123.45");
            db.update("UPDATE products SET stock=0 WHERE id=?", id);
            var stock = read(query);
            assertThat(stock.path("total").isNull()).isTrue();
            assertThat(stock.path("items").get(0).path("state").asText()).isEqualTo("OUT_OF_STOCK");
            db.update("UPDATE products SET stock=1,status='OFF_SALE' WHERE id=?", id);
            var offSale = read(query);
            assertThat(offSale.path("items").get(0).path("productId").asLong()).isEqualTo(id);
            assertThat(offSale.path("items").get(0).path("state").asText()).isEqualTo("OFF_SALE");
            assertThat(offSale.path("total").isNull()).isTrue();
            assertThat(offSale.path("validSubtotal").asText()).isEqualTo("0.00");
        } finally { db.update("DELETE FROM products WHERE id=? AND sku=?", id, sku); }
    }

    private JsonNode read(String query) throws Exception {
        var response = ProductBrowserTest.get(app, "/api/diy/quote?" + query);
        assertThat(response.statusCode()).as(response.body()).isEqualTo(200);
        assertThat(response.headers().firstValue("Cache-Control").orElse("")).contains("no-store");
        return json.readTree(response.body()).path("data");
    }

    private long idForSku(String sku) {
        return app.getBean(JdbcTemplate.class).queryForObject("SELECT id FROM products WHERE sku=?", Long.class, sku);
    }
}
