package kr.edu.llmexplainer.domain;

import jakarta.persistence.*;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.util.List;
import java.util.Map;

@Entity
@Table(name = "preset_example")
public class PresetExample {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY) private Long id;
    @Column(name = "section_no", nullable = false) private int sectionNo;
    @Column(nullable = false) private String title;
    @Column(nullable = false) private String prompt;
    @Column(name = "asset_path", nullable = false) private String assetPath;
    @JdbcTypeCode(SqlTypes.JSON) @Column(name = "recommended_heads") private List<Map<String, Integer>> recommendedHeads;
    @Column(name = "model_version", nullable = false) private String modelVersion;

    protected PresetExample() {}

    public Long getId() { return id; }
    public int getSectionNo() { return sectionNo; }
    public String getTitle() { return title; }
    public String getPrompt() { return prompt; }
    public String getAssetPath() { return assetPath; }
    public List<Map<String, Integer>> getRecommendedHeads() { return recommendedHeads; }
    public String getModelVersion() { return modelVersion; }
}
