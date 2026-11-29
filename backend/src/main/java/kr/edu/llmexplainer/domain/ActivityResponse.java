package kr.edu.llmexplainer.domain;

import jakarta.persistence.*;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.time.Instant;

@Entity
@Table(name = "activity_response")
public class ActivityResponse {
    public enum RunMode { LIVE, PRESET, RULE }

    @Id @GeneratedValue(strategy = GenerationType.IDENTITY) private Long id;
    @ManyToOne(fetch = FetchType.LAZY, optional = false) @JoinColumn(name = "session_id") private StudentSession session;
    @ManyToOne(fetch = FetchType.LAZY, optional = false) @JoinColumn(name = "activity_id") private Activity activity;
    @Column(name = "answer_text", columnDefinition = "TEXT") private String answerText;
    @JdbcTypeCode(SqlTypes.JSON) @Column(name = "payload_json") private String payloadJson;
    @Enumerated(EnumType.STRING) @Column(name = "run_mode") private RunMode runMode;
    @Column(name = "created_at", nullable = false, insertable = false, updatable = false) private Instant createdAt;

    protected ActivityResponse() {}

    public ActivityResponse(StudentSession session, Activity activity, String answerText, String payloadJson, RunMode runMode) {
        this.session = session;
        this.activity = activity;
        this.answerText = answerText;
        this.payloadJson = payloadJson;
        this.runMode = runMode;
    }

    public Long getId() { return id; }
    public StudentSession getSession() { return session; }
    public Activity getActivity() { return activity; }
    public String getAnswerText() { return answerText; }
    public String getPayloadJson() { return payloadJson; }
    public RunMode getRunMode() { return runMode; }
    public Instant getCreatedAt() { return createdAt; }
}
