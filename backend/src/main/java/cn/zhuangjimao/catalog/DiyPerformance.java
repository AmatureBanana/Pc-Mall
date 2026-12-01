package cn.zhuangjimao.catalog;

import com.fasterxml.jackson.annotation.JsonFormat;
import com.fasterxml.jackson.annotation.JsonInclude;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;

@Service
class DiyPerformance {
    private final SceneScoring scoring;

    DiyPerformance(SceneScoring scoring) { this.scoring = scoring; }

    Assessment assess(List<DiyQuotation.Item> items, boolean integrated) throws Exception {
        return scoring.assessWorkspace(items, integrated);
    }

    @JsonInclude(JsonInclude.Include.ALWAYS)
    record Assessment(String scoringVersion, boolean estimated, List<String> estimatedParts, List<String> missingCoreParts,
                      String recommendedScene, Map<RecommendationScenario, Scene> scenes) {}

    @JsonInclude(JsonInclude.Include.ALWAYS)
    record Scene(@JsonFormat(shape = JsonFormat.Shape.STRING) BigDecimal score, String level, boolean ready,
                 String advice, Components components) {}

    @JsonInclude(JsonInclude.Include.NON_NULL)
    record Components(@JsonFormat(shape = JsonFormat.Shape.STRING) BigDecimal cpu,
                      @JsonFormat(shape = JsonFormat.Shape.STRING) BigDecimal gpu,
                      @JsonFormat(shape = JsonFormat.Shape.STRING) BigDecimal memory,
                      @JsonFormat(shape = JsonFormat.Shape.STRING) BigDecimal ssd) {}
}
