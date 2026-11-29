package kr.edu.llmexplainer.domain;

import jakarta.persistence.*;

import java.io.Serializable;
import java.time.LocalDate;
import java.util.Objects;

/** 모델 로딩 집계(날짜·결과·기기 등급별 평균 시간과 횟수). 개별 기록은 저장하지 않는다. */
@Entity
@Table(name = "load_stat")
@IdClass(LoadStat.Key.class)
public class LoadStat {
    public enum Result { OK, FAIL, SKIPPED }

    @Id @Column(name = "stat_date") private LocalDate statDate;
    @Id @Enumerated(EnumType.STRING) private Result result;
    @Id @Column(name = "device_tier") private String deviceTier;
    @Column(name = "avg_load_ms", nullable = false) private double avgLoadMs;
    @Column(nullable = false) private int count;

    protected LoadStat() {}

    public LoadStat(LocalDate statDate, Result result, String deviceTier) {
        this.statDate = statDate;
        this.result = result;
        this.deviceTier = deviceTier;
    }

    public void add(double loadMs) {
        avgLoadMs = (avgLoadMs * count + loadMs) / (count + 1);
        count++;
    }

    public LocalDate getStatDate() { return statDate; }
    public Result getResult() { return result; }
    public String getDeviceTier() { return deviceTier; }
    public double getAvgLoadMs() { return avgLoadMs; }
    public int getCount() { return count; }

    public static class Key implements Serializable {
        private LocalDate statDate;
        private Result result;
        private String deviceTier;

        public Key() {}

        public Key(LocalDate d, Result r, String t) { statDate = d; result = r; deviceTier = t; }

        @Override public boolean equals(Object o) {
            return o instanceof Key k && Objects.equals(statDate, k.statDate) && result == k.result && Objects.equals(deviceTier, k.deviceTier);
        }
        @Override public int hashCode() { return Objects.hash(statDate, result, deviceTier); }
    }
}
