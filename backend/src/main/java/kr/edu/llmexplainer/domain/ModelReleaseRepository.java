package kr.edu.llmexplainer.domain;

import org.springframework.data.jpa.repository.*;
import java.util.*;

public interface ModelReleaseRepository extends JpaRepository<ModelRelease, Long> {
    Optional<ModelRelease> findFirstByActiveTrueOrderByReleasedAtDesc();
}
