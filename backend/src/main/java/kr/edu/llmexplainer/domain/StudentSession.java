package kr.edu.llmexplainer.domain;

import jakarta.persistence.*;

import java.time.Instant;

/** 학생 세션: 학급 코드 + 닉네임만 저장한다(실명·이메일·전화번호 없음). */
@Entity
@Table(name = "student_session")
public class StudentSession {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY) private Long id;
    @ManyToOne(fetch = FetchType.LAZY, optional = false) @JoinColumn(name = "class_id") private ClassRoom classRoom;
    @Column(nullable = false, length = 20) private String nickname;
    @Column(nullable = false, unique = true, length = 43) private String token;
    @Column(name = "created_at", nullable = false, insertable = false, updatable = false) private Instant createdAt;

    protected StudentSession() {}

    public StudentSession(ClassRoom classRoom, String nickname, String token) {
        this.classRoom = classRoom;
        this.nickname = nickname;
        this.token = token;
    }

    public Long getId() { return id; }
    public ClassRoom getClassRoom() { return classRoom; }
    public String getNickname() { return nickname; }
    public String getToken() { return token; }
}
