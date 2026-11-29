package kr.edu.llmexplainer.domain;

import jakarta.persistence.*;

import java.time.Instant;

@Entity
@Table(name = "blocked_word")
public class BlockedWord {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY) private Long id;
    @Column(nullable = false, unique = true, length = 40) private String word;
    @Column(name = "created_by", nullable = false, length = 40) private String createdBy;
    @Column(name = "created_at", nullable = false, insertable = false, updatable = false) private Instant createdAt;

    protected BlockedWord() {}

    public BlockedWord(String word, String createdBy) {
        this.word = word;
        this.createdBy = createdBy;
    }

    public Long getId() { return id; }
    public String getWord() { return word; }
    public String getCreatedBy() { return createdBy; }
    public Instant getCreatedAt() { return createdAt; }
    public void setWord(String word) { this.word = word; }
}
