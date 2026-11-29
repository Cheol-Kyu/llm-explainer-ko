package kr.edu.llmexplainer.domain;

import jakarta.persistence.*;

@Entity
@Table(name = "activity")
public class Activity {
    public enum AnswerType { TEXT, CHOICE, JSON }

    @Id @GeneratedValue(strategy = GenerationType.IDENTITY) private Long id;
    @Column(name = "section_no", nullable = false) private int sectionNo;
    @Column(nullable = false, unique = true) private String code;
    @Column(nullable = false) private String title;
    @Column(name = "prompt_text", nullable = false, columnDefinition = "TEXT") private String promptText;
    @Enumerated(EnumType.STRING) @Column(name = "answer_type", nullable = false) private AnswerType answerType;
    @Column(name = "sort_order", nullable = false) private int sortOrder;

    protected Activity() {}

    public Long getId() { return id; }
    public int getSectionNo() { return sectionNo; }
    public String getCode() { return code; }
    public String getTitle() { return title; }
    public String getPromptText() { return promptText; }
    public AnswerType getAnswerType() { return answerType; }
    public int getSortOrder() { return sortOrder; }
}
