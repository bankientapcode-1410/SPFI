package com.smartpc.modules.pcbuilder.repository;

import com.smartpc.modules.pcbuilder.entity.SavedBuild;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface SavedBuildRepository extends JpaRepository<SavedBuild, String> {

    List<SavedBuild> findByUserIdOrderBySlotNoAsc(String userId);

    Optional<SavedBuild> findByUserIdAndSlotNo(String userId, Integer slotNo);
}
