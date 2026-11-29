-- LLM 작동 원리 탐험기 스키마 (PROMPT 6-3). 학생 개인정보(실명·이메일·전화번호) 없음.
-- 추가: student_session.token (학생 세션 식별용 무작위 토큰, ADR-015)

CREATE TABLE class_room (
    id               BIGINT AUTO_INCREMENT PRIMARY KEY,
    code             VARCHAR(8)   NOT NULL UNIQUE,
    name             VARCHAR(60)  NOT NULL,
    teacher_pin_hash VARCHAR(100) NOT NULL,
    run_mode         ENUM('AUTO','PRESET','RULE') NOT NULL DEFAULT 'AUTO',
    fixed_seed       BIGINT NULL,
    visible_sections JSON NULL,
    created_at       DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE student_session (
    id         BIGINT AUTO_INCREMENT PRIMARY KEY,
    class_id   BIGINT      NOT NULL,
    nickname   VARCHAR(20) NOT NULL,
    token      VARCHAR(43) NOT NULL UNIQUE,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    CONSTRAINT fk_session_class FOREIGN KEY (class_id) REFERENCES class_room (id) ON DELETE CASCADE,
    INDEX idx_session_class (class_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE activity (
    id          BIGINT AUTO_INCREMENT PRIMARY KEY,
    section_no  INT          NOT NULL,
    code        VARCHAR(20)  NOT NULL UNIQUE,
    title       VARCHAR(100) NOT NULL,
    prompt_text TEXT         NOT NULL,
    answer_type ENUM('TEXT','CHOICE','JSON') NOT NULL,
    sort_order  INT          NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE activity_response (
    id           BIGINT AUTO_INCREMENT PRIMARY KEY,
    session_id   BIGINT      NOT NULL,
    activity_id  BIGINT      NOT NULL,
    answer_text  TEXT        NULL,
    payload_json JSON        NULL,
    run_mode     ENUM('LIVE','PRESET','RULE') NULL,
    created_at   DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    CONSTRAINT fk_resp_session FOREIGN KEY (session_id) REFERENCES student_session (id) ON DELETE CASCADE,
    CONSTRAINT fk_resp_activity FOREIGN KEY (activity_id) REFERENCES activity (id),
    INDEX idx_resp_session (session_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE preset_example (
    id                BIGINT AUTO_INCREMENT PRIMARY KEY,
    section_no        INT          NOT NULL,
    title             VARCHAR(100) NOT NULL,
    prompt            VARCHAR(200) NOT NULL,
    asset_path        VARCHAR(200) NOT NULL,
    recommended_heads JSON         NULL,
    model_version     VARCHAR(20)  NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE blocked_word (
    id         BIGINT AUTO_INCREMENT PRIMARY KEY,
    word       VARCHAR(40) NOT NULL UNIQUE,
    created_by VARCHAR(40) NOT NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE model_release (
    id            BIGINT AUTO_INCREMENT PRIMARY KEY,
    version       VARCHAR(20)  NOT NULL UNIQUE,
    manifest_path VARCHAR(200) NOT NULL,
    quant_method  VARCHAR(100) NOT NULL,
    size_bytes    BIGINT       NOT NULL,
    active        BOOLEAN      NOT NULL DEFAULT FALSE,
    released_at   DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- 집계값만 저장(개별 기록·입력 문장 없음)
CREATE TABLE load_stat (
    stat_date   DATE        NOT NULL,
    result      ENUM('OK','FAIL','SKIPPED') NOT NULL,
    device_tier VARCHAR(10) NOT NULL,            -- high|mid|low|unknown (앱에서 검사)
    avg_load_ms DOUBLE      NOT NULL,
    count       INT         NOT NULL,
    PRIMARY KEY (stat_date, result, device_tier)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
