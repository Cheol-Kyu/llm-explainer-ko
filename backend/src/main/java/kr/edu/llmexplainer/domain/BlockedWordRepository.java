package kr.edu.llmexplainer.domain;

import org.springframework.data.jpa.repository.*;
import java.util.*;

public interface BlockedWordRepository extends JpaRepository<BlockedWord, Long> {
    List<BlockedWord> findAllByOrderByWordAsc();
    boolean existsByWord(String word);
}
