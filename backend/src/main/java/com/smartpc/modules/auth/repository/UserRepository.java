package com.smartpc.modules.auth.repository;

import com.smartpc.modules.auth.entity.AuthProvider;
import com.smartpc.modules.auth.entity.User;
import com.smartpc.modules.auth.entity.UserRole;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.Optional;

@Repository
public interface UserRepository extends JpaRepository<User, String>, JpaSpecificationExecutor<User> {

    Optional<User> findByEmailIgnoreCase(String email);

    @Query("SELECT u.userId FROM User u WHERE u.email = :email")
    Optional<String> findIdByEmail(@Param("email") String email);

    boolean existsByEmailIgnoreCase(String email);

    Optional<User> findByAuthProviderAndProviderId(AuthProvider authProvider, String providerId);

    long countByRoleAndIsActiveTrue(UserRole role);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT u FROM User u WHERE u.userId = :userId")
    Optional<User> findByIdForUpdate(@Param("userId") String userId);
}
