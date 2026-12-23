package com.smartpc.modules.loyalty.repository;

import com.smartpc.modules.loyalty.entity.LoyaltyPointTransaction;
import com.smartpc.modules.loyalty.model.LoyaltyTxType;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

@Repository
public interface LoyaltyPointTransactionRepository extends JpaRepository<LoyaltyPointTransaction, String> {

    boolean existsByOrderIdAndTxType(String orderId, LoyaltyTxType txType);

    Page<LoyaltyPointTransaction> findByUserIdOrderByCreatedAtDesc(String userId, Pageable pageable);
}
