package kr.edu.llmexplainer.domain;

import org.springframework.data.jpa.repository.*;
import java.util.*;

public interface LoadStatRepository extends JpaRepository<LoadStat, LoadStat.Key> {
    List<LoadStat> findAllByOrderByStatDateDescDeviceTierAsc();
}
