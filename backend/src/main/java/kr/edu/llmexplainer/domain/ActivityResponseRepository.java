package kr.edu.llmexplainer.domain;

import org.springframework.data.jpa.repository.*;
import java.util.*;

public interface ActivityResponseRepository extends JpaRepository<ActivityResponse, Long> {
    @EntityGraph(attributePaths = {"session", "activity"}) List<ActivityResponse> findBySessionClassRoomIdOrderByCreatedAtAsc(Long classId);
}
