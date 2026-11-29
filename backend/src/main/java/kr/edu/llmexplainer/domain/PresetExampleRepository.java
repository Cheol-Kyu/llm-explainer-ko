package kr.edu.llmexplainer.domain;

import org.springframework.data.jpa.repository.*;
import java.util.*;

public interface PresetExampleRepository extends JpaRepository<PresetExample, Long> {
    List<PresetExample> findAllByOrderBySectionNoAscIdAsc();
}
