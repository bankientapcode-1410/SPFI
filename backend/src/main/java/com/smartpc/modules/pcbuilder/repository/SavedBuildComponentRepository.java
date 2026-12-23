package com.smartpc.modules.pcbuilder.repository;

import com.smartpc.modules.pcbuilder.entity.SavedBuildComponent;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.List;

@Repository
public interface SavedBuildComponentRepository extends JpaRepository<SavedBuildComponent, String> {

    List<SavedBuildComponent> findByProfileIdInOrderByProductIdAsc(Collection<String> profileIds);

    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("DELETE FROM SavedBuildComponent c WHERE c.profileId = :profileId")
    int deleteByProfileId(@Param("profileId") String profileId);
}
