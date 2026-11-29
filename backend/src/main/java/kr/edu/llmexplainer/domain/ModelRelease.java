package kr.edu.llmexplainer.domain;

import jakarta.persistence.*;

import java.time.Instant;

@Entity
@Table(name = "model_release")
public class ModelRelease {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY) private Long id;
    @Column(nullable = false, unique = true) private String version;
    @Column(name = "manifest_path", nullable = false) private String manifestPath;
    @Column(name = "quant_method", nullable = false) private String quantMethod;
    @Column(name = "size_bytes", nullable = false) private long sizeBytes;
    @Column(nullable = false) private boolean active;
    @Column(name = "released_at", nullable = false, insertable = false, updatable = false) private Instant releasedAt;

    protected ModelRelease() {}

    public String getVersion() { return version; }
    public String getManifestPath() { return manifestPath; }
    public String getQuantMethod() { return quantMethod; }
    public long getSizeBytes() { return sizeBytes; }
    public boolean isActive() { return active; }
}
