package kr.edu.llmexplainer.domain;

import jakarta.persistence.*;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.time.Instant;
import java.util.List;

@Entity
@Table(name = "class_room")
public class ClassRoom {
    public enum RunMode { AUTO, PRESET, RULE }

    @Id @GeneratedValue(strategy = GenerationType.IDENTITY) private Long id;
    @Column(nullable = false, unique = true, length = 8) private String code;
    @Column(nullable = false, length = 60) private String name;
    @Column(name = "teacher_pin_hash", nullable = false) private String teacherPinHash;
    @Enumerated(EnumType.STRING) @Column(name = "run_mode", nullable = false) private RunMode runMode = RunMode.AUTO;
    @Column(name = "fixed_seed") private Long fixedSeed;
    @JdbcTypeCode(SqlTypes.JSON) @Column(name = "visible_sections") private List<Integer> visibleSections;
    @Column(name = "created_at", nullable = false, insertable = false, updatable = false) private Instant createdAt;

    protected ClassRoom() {}

    public ClassRoom(String code, String name, String teacherPinHash) {
        this.code = code;
        this.name = name;
        this.teacherPinHash = teacherPinHash;
        this.visibleSections = List.of(1, 2, 3, 4, 5);
    }

    public Long getId() { return id; }
    public String getCode() { return code; }
    public String getName() { return name; }
    public String getTeacherPinHash() { return teacherPinHash; }
    public RunMode getRunMode() { return runMode; }
    public Long getFixedSeed() { return fixedSeed; }
    public List<Integer> getVisibleSections() { return visibleSections; }
    public Instant getCreatedAt() { return createdAt; }
    public void setRunMode(RunMode runMode) { this.runMode = runMode; }
    public void setFixedSeed(Long fixedSeed) { this.fixedSeed = fixedSeed; }
    public void setVisibleSections(List<Integer> visibleSections) { this.visibleSections = visibleSections; }
}
